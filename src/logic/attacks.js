// Turns a weapon's actions into attacks with timing, and works out damage per second.

// Attacks whose damage counts as a gunshot.
const GUNSHOT_KINDS = new Set(["shot", "special shell", "special shot", "beam", "flame", "lightning", "throw"]);
const isBlast = kind => /blast/.test(kind || "");

// Where the game makes a hit land and whether it can crit, whatever you aim at.
// Pushes and shouts always hit the torso and never crit (push_attack.lua:92, action_weapon_shout.lua:188).
// Lightning hits the centre of mass and flames pick no hit zone, so neither finds a weakspot (chain_lightning.lua:501,
// flamer_action.lua:30). A force sword's fling picks the head, or another weakspot, and never crits (action_damage_target.lua:126-160).
const BODY_ONLY = new Set(["push", "weapon_shout", "flamer_gas", "flamer_gas_burst", "chain_lightning"]);
const HEAD_ONLY = new Set(["damage_target"]);
const NO_CRITS = new Set(["push", "weapon_shout", "damage_target"]);
const NEVER_CRITS = -1;
// The attack type the game gives these kinds instead of melee or ranged (see hitDamage).
const OWN_ATTACK_TYPE = { push: "push", weapon_shout: "none", damage_target: "ranged" };
const critOf = action => (NO_CRITS.has(action.k) ? NEVER_CRITS : action.cc || 0);

// hit.onBody and hit.onHead say what a body or head hit would be (armour, hitzone), for when the game moves the hit.
function aimedHit(weapon, actionName, hit, armour) {
  const kind = weapon.acts[actionName]?.k;
  if (OWN_ATTACK_TYPE[kind] && !hit.attackType) hit = { ...hit, attackType: OWN_ATTACK_TYPE[kind] };
  if (BODY_ONLY.has(kind) && hit.weakspot) {
    const body = hit.onBody || {};
    return { hit: { ...hit, weakspot: false, hitzone: body.hitzone ?? hit.hitzone }, armour: body.armour ?? armour };
  }
  if (HEAD_ONLY.has(kind) && !hit.weakspot) {
    const head = hit.onHead || {};
    const weakspot = head.weakspot ?? true;
    return { hit: { ...hit, weakspot, hitzone: head.hitzone ?? hit.hitzone }, armour: head.armour ?? armour };
  }
  return { hit, armour };
}

// Anything longer than this is a placeholder in the game data, not a real duration.
const MAX_REAL_DURATION = 50;
const realDuration = seconds => seconds && seconds < MAX_REAL_DURATION;

// A Meltagun beam should hit every tick of the game's clock (52 a second), but rounding in the clock makes it skip some.
// This is the average. One beam can land anywhere from about 55% to 100% of its hits.
const BEAM_HITS_PER_SECOND = 48;
const BEAM_WINDDOWN = "action_shoot_braced_winddown";
const BEAM_CRITS_IN_A_ROW = 5;
// Hits lost getting the beam onto the next enemy in a horde. Guesses: turning to one beside takes 3 hits (0.06 seconds), and half
// of them are right behind the last one, which costs nothing because the beam goes through bodies.
const BEAM_HITS_TO_NEXT = 0.5 * 3;

// A beam stops at the first enemy it touches, so in a horde you sweep: finish one, move to the next.
function sweptDamage(hits, perHit, enemyHealth) {
  const hitsPerEnemy = Math.ceil(enemyHealth / perHit) + BEAM_HITS_TO_NEXT;
  return (hits / hitsPerEnemy) * enemyHealth;
}

/* ---- Special charges (the Mechanicus Power Sword) ---- */

// Its special swings each spend a charge as they start, and every charge you still hold adds strength to every hit
// (melee_power_bonus_scaled_on_special_charges). Charges come back one every few seconds, but only once a few seconds
// have passed since the last one was spent (weapon_special_cooldown_charges.lua).
const spendsCharge = (weapon, swing) => !!weapon.charges && !!weapon.acts[swing.action]?.spends;

function withChargesHeld(weapon, stats, held) {
  const perCharge = (weapon.own || []).find(effect => effect.perCharge);
  if (!perCharge) return stats;
  const more = { ...stats };
  addBuff(more, perCharge, Math.min(held, perCharge.m));
  return more;
}

// Charges that come back in this many seconds after the last one was spent.
function chargesBack(weapon, seconds) {
  const { wait, every } = weapon.charges;
  return seconds < wait + every ? 0 : Math.floor((seconds - wait - every) / every + 1e-9) + 1;
}

// Marks how many charges you hold at each hit. A combo that repeats forever has to get back what it spends before it
// spends it again, or it's only good for a burst (runsOut), starting from full.
function withCharges(weapon, attack) {
  const { charges } = weapon;
  if (!charges || !attack.swings?.length) return attack;
  const loop = attack.swings;
  const starts = [];
  let time = 0;
  for (const swing of loop) {
    if (spendsCharge(weapon, swing)) starts.push(time);
    time += swing.time || 0;
  }
  const used = starts.length * charges.use;
  const runsOut = used > 0 && chargesBack(weapon, time - (starts.at(-1) - starts[0])) < used;
  let held = charges.most;
  const count = swing => {
    if (spendsCharge(weapon, swing)) held = Math.max(0, held - charges.use);
    return { ...swing, charges: held };
  };
  const opener = attack.opener && count(attack.opener);
  const leadIn = (attack.leadIn || []).map(count);
  if (!runsOut) held = charges.most;
  const swings = loop.map(count);
  return { ...attack, ...(opener && { opener }), leadIn, swings, ...(runsOut && { runsOut }) };
}

const attackCache = new WeakMap();

// Every attack a weapon has. Each one is a list of swings: { action, profile, time, critChance }.
function attacksOf(weapon) {
  if (!attackCache.has(weapon)) {
    const combos = weapon.slot === "melee" ? meleeCombos(weapon) : [];
    attackCache.set(weapon, [...combos, ...singleAttacks(weapon)].map(attack => withCharges(weapon, attack)));
  }
  return attackCache.get(weapon);
}

function meleeCombos(weapon) {
  const combos = [];
  for (const [input, label] of [
    ["light_attack", "Light combo"],
    ["heavy_attack", "Heavy combo"],
  ]) {
    const plain = comboSteps(weapon, input, false);
    if (!plain.loop.length) continue;

    const withProfile = (kind, steps) =>
      steps.map(({ profiles, ...step }) => ({
        ...step,
        profile: profiles.find(p => p.l === kind) || profiles.find(p => p.l === "hit") || profiles[0],
        blast: kind === "powered" ? profiles.find(p => p.l === POWER_BLAST) : undefined,
        ...stoppingHit(weapon.acts[step.action], kind === "powered"),
        saw: sawOf(weapon.acts[step.action], kind === "powered"),
      }));

    // The swings before a combo starts repeating are its lead-in.
    const bothParts = (kind, { leadIn, loop }) => ({
      leadIn: withProfile(kind, leadIn),
      swings: withProfile(kind, loop),
    });
    combos.push({ label, input, isCombo: true, ...bothParts("hit", plain) });
    if (NO_SPECIAL_COMBOS.has(weapon.id)) continue;
    const hasOwnInputs = !!weapon.acts.action_wield?.c.start_attack_special;
    const { leadIn, swings } = weapon.oneSwing
      ? repoweredSwings(weapon, input.replace("_attack", ""))
      : bothParts("powered", comboSteps(weapon, input, true, hasOwnInputs ? "_special" : ""));
    const normal = combos.at(-1);
    const isDifferent =
      swings.some((swing, index) => swing.profile !== normal.swings[index]?.profile) ||
      leadIn.some((swing, index) => swing.profile !== normal.leadIn[index]?.profile);
    if (swings.length && isDifferent) {
      const how = weapon.oneSwing ? ", powering up every swing" : ", special on";
      combos.push({ label: label + how, input, isCombo: true, isPowered: true, leadIn, swings });
    }
  }
  return combos;
}

// The sawing after a hit, for weapons that get stuck in: every tick, the last big one, and how long it takes.
function sawOf(action, isPowered) {
  const pick = label => action.p.find(profile => profile.l === label);
  const kind = isPowered && pick("rev tick") ? "rev" : "stick";
  const tick = pick(kind + " tick");
  if (!tick || !(isPowered || tick.always)) return null;
  return { tick, last: pick(kind + " finish") || tick, ticks: tick.cnt || 1, time: tick.dur };
}

// For specials that only last one swing: special, swing, special, swing, until it loops.
function repoweredSwings(weapon, input) {
  const none = { leadIn: [], swings: [] };
  if (!weapon.repower) return none;

  const swings = [];
  const seen = [];
  let state = comboStart(weapon);
  while (true) {
    const special = comboStep(weapon, state, "special");
    const swing = special && comboStep(weapon, special.state, input);
    if (!swing?.step.isPowered) return none;

    const next = { ...poweredSwing(weapon, swing.step), time: special.step.before + swing.step.before };
    // The very first swing has nothing to recover from, so its time comes from the second go.
    const loopStart = seen.indexOf(next.action);
    if (loopStart >= 0) {
      const loop = [next, ...swings.slice(loopStart + 1)];
      return { leadIn: countRecoveryAfter([...swings, next]).slice(0, loopStart), swings: countRecoveryAfter(loop) };
    }
    seen.push(next.action);
    swings.push(next);
    state = swing.state;
  }
}

const POWER_BLAST = "power blast"; // what mauls do on a powered hit

// Some weapons, mostly Thunder Hammers, have a harder hit for the enemy that stops the swing.
const STOPS_EVERY_SWING = CARAPACE;

function stoppingHit(action, isPowered) {
  const stop = action.p.find(p => p.l === (isPowered ? "powered stopping hit" : "stopping hit"));
  return stop ? { stop, stopsOn: (isPowered && action.stopsOn) || [] } : {};
}

const stopsSwing = (swing, armour, tags = []) =>
  armour === STOPS_EVERY_SWING || (swing.stopsOn || []).some(tag => tags.includes(tag));

const poweredSwing = (weapon, { name, profile, critChance, windup }) => ({
  action: name,
  profile,
  critChance,
  windup,
  blast: weapon.acts[name].p.find(p => p.l === POWER_BLAST),
  ...stoppingHit(weapon.acts[name], true),
  saw: sawOf(weapon.acts[name], true),
  stun: weapon.acts[name].stun,
});

// Combo steps know the time before each swing. This moves the recovery to the swing that caused it.
function countRecoveryAfter(swings) {
  return swings.map((swing, index) => {
    const next = swings[(index + 1) % swings.length];
    return { ...swing, time: swing.windup + next.time - next.windup };
  });
}

// Where an input leads. Some weapons chain differently while their special is on.
const followUp = (action, input, isSpecialOn) => (isSpecialOn && action?.on?.[input]) || action?.c[input];

// The game moves in steps, 52 a second, and an attack waits for the next step before it can start.
const STEPS_PER_SECOND = 52;
const inGameSteps = seconds => Math.ceil(seconds * STEPS_PER_SECOND - 1e-6) / STEPS_PER_SECOND;

// Time from pressing the button to the swing. A tap takes at least one step. A heavy has to be held first, for longer on slower weapons.
const QUICKEST_LIGHT = 1 / STEPS_PER_SECOND;
const releaseTime = (weapon, held, isHeavy) => Math.max(inGameSteps(held), isHeavy ? inGameSteps(weapon.hold) : QUICKEST_LIGHT);

// Follows windup -> attack -> next windup until it loops. Returns the part that repeats, and the swings before it.
// One sword has separate inputs for its special swings, which all end in "_special".
function comboSteps(weapon, plainInput, isSpecialOn, ending = "") {
  const actions = weapon.acts;
  const input = plainInput + ending;
  const steps = [];
  const windups = [];
  let windup = (isSpecialOn && actions.action_wield?.on?.start_attack?.[0]) || firstWindup(actions, input);

  while (windup && !windups.includes(windup) && actions[windup]) {
    windups.push(windup);
    const [attackName, heldFor] = actions[windup].c[input] || [];
    const attack = actions[attackName];
    const next = followUp(attack, "start_attack" + ending, isSpecialOn);
    if (!next || !attack.p.length) break;

    const [nextWindup, chainTime] = next;
    const released = releaseTime(weapon, heldFor / actions[windup].ts, plainInput === "heavy_attack");
    steps.push({
      action: attackName,
      windup: released,
      time: released + inGameSteps(chainTime / attack.ts),
      profiles: attack.p,
      critChance: critOf(attack),
    });
    windup = nextWindup;
  }

  const loopStart = windups.indexOf(windup);
  const repeats = loopStart > 0 && loopStart < steps.length;
  return repeats ? { leadIn: steps.slice(0, loopStart), loop: steps.slice(loopStart) } : { leadIn: [], loop: steps };
}

function firstWindup(actions, input) {
  const windups = Object.keys(actions)
    .filter(name => actions[name].c[input])
    .sort();
  const plain = windups.filter(name => !/special|sprint|push|combo/.test(name));
  const pickFrom = names =>
    names.find(name => actions[name].si === "start_attack") || names.find(name => /start/.test(name));
  return pickFrom(plain) || pickFrom(windups);
}

// The game calls these "special activation". The shield's flash only staggers, the mace's blast burns.
function attackName(name, action) {
  if (action.k === "weapon_shout") {
    if (!action.p[0].t[0].a.some(Boolean)) return "Shield flash";
    const number = name.match(/_(\d+)$/);
    return number ? `Blast ${number[1]}` : name.includes("pushfollow") ? "Push follow-up blast" : "Blast";
  }
  return readableName(name);
}

function singleAttacks(weapon) {
  const attacks = [];
  for (const [name, action] of Object.entries(weapon.acts)) {
    if (action.k === "block_windup") continue; // raising the shield before the flash
    if (action.lightning) {
      attacks.push(...lightningAttacks(weapon, name));
      continue;
    }
    // Later profiles with the same label belong to the same attack.
    const profiles = action.p.filter((p, index) => action.p.findIndex(other => other.l === p.l) === index);

    for (const profile of profiles) {
      const kind = profile.l;
      if (kind === "beam") {
        attacks.push(beamAttack(weapon, name, profile));
        continue;
      }
      const count = profile.cnt ? ` ×${profile.cnt}` : "";
      attacks.push({
        label: attackName(name, action) + (["hit", "shot", "throw", "push"].includes(kind) ? "" : ` · ${kind}${count}`),
        kind,
        isSingle: true,
        ranged: GUNSHOT_KINDS.has(kind),
        explosion: isBlast(kind),
        swings: [
          {
            action: name,
            profile,
            blast: profiles.find(other => other.l === kind + " blast"),
            blastEdge: profiles.find(other => other.l === kind + " blast edge"),
            killBlast: profiles.find(other => other.l === kind + " blast on a kill"),
            exitBlast: profiles.find(other => other.l === kind + " exit blast"),
            critChance: critOf(action),
            time: shotTime(weapon, name, kind),
            charge: chargeBefore(weapon, name)?.cd,
          },
        ],
      });
    }
  }
  return attacks;
}

// The Stakethrower pays Faith to bless its next bolt, before every one.
const blessingOf = weapon => Object.values(weapon.acts).find(action => action.cost);

// The action that charges up an attack, if it has one.
const chargeBefore = (weapon, name) =>
  Object.values(weapon.acts).find(action => action.cd && Object.values(action.c).some(([next]) => next === name));

// One whole beam, from charging up to winding down.
function beamAttack(weapon, name, profile) {
  const { acts } = weapon;
  const beam = acts[name];
  const charge = chargeBefore(weapon, name);
  const hits = Math.round(beam.tt * BEAM_HITS_PER_SECOND);
  return {
    label: `${/long/.test(name) ? "Aimed" : "Hipfire"}, full beam (about ${hits} hits)`,
    kind: "beam",
    isSingle: true,
    ranged: true,
    swings: [
      {
        action: name,
        profile,
        hits,
        critChance: critOf(beam),
        time: charge.cd + beam.tt + acts[BEAM_WINDDOWN].tt,
        charge: charge.cd,
      },
    ],
  };
}

// A charged lightning zap: a few sparks while it lasts, then one big burst that jumps to another enemy.
function lightningAttacks(weapon, name) {
  const { p: profiles, cc: critChance = 0, lightning } = weapon.acts[name];
  const charge = chargeBefore(weapon, name);
  const burst = profiles.find(profile => profile.l === "hit");
  const spark = profiles.find(profile => profile.l === "spark");
  const sparks = Math.round(lightning.lasts / lightning.every);

  const attack = (label, swing) => ({
    label,
    kind: "lightning",
    isSingle: true,
    ranged: true,
    swings: [{ action: name, critChance, ...swing }],
  });
  return [
    attack("Charged zap", {
      profile: burst,
      time: charge.cd + lightning.lasts,
      charge: charge.cd,
      sparks: { profile: spark, hits: sparks },
    }),
    attack("Charged zap, jump to a second enemy", { profile: burst, target: 2, roll: lightning.rolls[1] }),
    attack(`Charged zap, each of its ${sparks} sparks`, { profile: spark, critChance: -1 }),
  ];
}

// Seconds from one shot to the next, or null if this isn't something you repeat.
function shotTime(weapon, name, kind) {
  const action = weapon.acts[name];
  const isShot =
    GUNSHOT_KINDS.has(kind) || kind === "projectile" || kind === "blast" || (kind === "hit" && action.k !== "sweep");
  if (weapon.slot !== "ranged" || !isShot) return null;

  // Special shells are loaded one at a time, so every shot waits for the next one.
  const load = Object.values(weapon.acts).find(other => other.k === "ranged_load_special");
  const bless = blessingOf(weapon);
  if (kind === "special shot" && bless) return (action.c.special_action[1] + bless.tt) / action.ts;
  if (kind === "special shell" && load?.c.shoot_pressed && action.c.special_action) {
    return action.c.special_action[1] / action.ts + load.c.shoot_pressed[1] / load.ts;
  }

  const isAutomatic = action.fr && !action.ms;
  const charge = chargeBefore(weapon, name);
  // The Inferno Staff's charged flame: charge up, then a stream that hits every fire_time until the charge drains.
  // The charge-up is shared out over the stream's hits.
  if (charge && isAutomatic && action.k === "flamer_gas") {
    const hits = streamHits(action);
    return (charge.cd / charge.ts + hits * action.fr) / hits;
  }
  if (charge) return isAutomatic ? null : chargedShotTime(weapon.acts, action, charge, name);
  if (isAutomatic) return action.fr;

  const shotsPerPull = action.ms || 1;
  const repeat = ["shoot_pressed", "zoom_shoot", "shoot"]
    .map(input => action.c[input])
    .find(chain => chain?.[0] === name);
  if (repeat) {
    // Once an action is over you can fire again, even if its chain into the next shot comes later.
    const nextShot = realDuration(action.tt) ? Math.min(repeat[1], action.tt) : repeat[1];
    return Math.max(nextShot, (action.fr || 0) * shotsPerPull) / action.ts / shotsPerPull;
  }
  return realDuration(action.tt) ? action.tt / action.ts : null;
}

function chargedShotTime(actions, action, charge, name) {
  const [, release] = Object.values(charge.c).find(([next]) => next === name);
  const backToCharge = Object.values(action.c)
    .filter(([next]) => actions[next]?.cd)
    .map(([, time]) => time);

  let recovery = realDuration(action.tt) ? action.tt : 0;
  if (backToCharge.length) recovery = Math.min(...backToCharge) || action.tt || 0;

  const total = Math.max(charge.cd, release) + recovery;
  return total > MAX_REAL_DURATION ? null : total;
}

/* ---- Speed, crit and cleave ---- */

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function critChance(stats, weapon, attackCrit = 0) {
  if (attackCrit === NEVER_CRITS) return 0;
  const slotCrit = stats[weapon.slot + "_critical_strike_chance"] || 0;
  return clamp(currentClass().base.crit + (stats.critical_strike_chance || 0) + slotCrit + attackCrit, 0, 1);
}

// Once a beam crits, the next few hits crit too, so more of it crits than the chance says.
const beamCritShare = chance => (BEAM_CRITS_IN_A_ROW * chance) / (1 + (BEAM_CRITS_IN_A_ROW - 1) * chance);

// Seconds for one swing or shot. Faster charging only shortens the charge, not the rest of it.
function secondsPerSwing({ time, charge = 0 }, stats) {
  return time ? time - charge * (1 - multiplier(stats, "charge_up_time")) : 0;
}

const attackSpeed = (stats, weapon) => 1 + bonus(stats, "attack_speed") + bonus(stats, weapon.slot + "_attack_speed");

// How many enemies one swing or shot goes through. Tougher enemies use up more of its cleave.
// Strength raises cleave too: the game scales the cleave power level by the Strength stats before it turns it into hit
// mass (damage_profile.lua:40, power_level.lua:87-89), and hit mass grows in step with power (damage_profile.lua:92-94).
// It passes no weakspot and no target there, so weakspot Strength and the "vs aggroed" kinds don't count.
function enemiesHit(profile, stats, enemyMass, weapon) {
  const melee = weapon.slot === "melee";
  const slotStat = melee ? "max_melee_hit_mass_attack_modifier" : "ranged_max_hit_mass_attack_modifier";
  const cleave = 1 + bonus(stats, "max_hit_mass_attack_modifier") + bonus(stats, slotStat);
  const strength = powerMultiplier(stats, { melee, ranged: !melee, heavy: melee && profile.st === "heavy" }, {});
  return Math.max(1, Math.ceil(((profile.hm || 0.1) * strength * cleave) / enemyMass - 1e-6));
}

// Whether a shot's own explosion goes off in the enemy it hits.
function explodesInEnemy({ profile, blast }, stats, armour, enemyMass, weapon) {
  if (!blast) return false;
  if (blast.l === POWER_BLAST) return true;
  if (blast.armours) return blast.armours.includes(armour);
  return enemiesHit(profile, stats, enemyMass, weapon) === 1; // it stopped there
}

/* ---- Ammo and reloading ---- */

// Same rounding as the game: a bigger clip rounds up.
const clipSize = (weapon, stats) =>
  Math.ceil(Math.floor(weapon.clip + 1e-6) * multiplier(stats, "clip_size_modifier") - 1e-6);

// Seconds from starting to reload an empty gun until it can shoot again with a full clip.
function reloadTime(weapon, stats) {
  const { acts } = weapon;
  const speed = multiplier(stats, "reload_speed");
  const timeOf = action => action.tt / action.ts / speed;

  if (acts.action_reload_loop) {
    const start = acts.action_start_reload;
    const alreadyLoaded = start.rf?.[0] || 0;
    return timeOf(start) + (clipSize(weapon, stats) - alreadyLoaded) * timeOf(acts.action_reload_loop);
  }
  // Some guns also have a slower reload for while they're braced. You can let go of the brace first.
  const reload = acts.action_reload || Object.values(acts).find(action => action.k === "reload_state");
  if (!reload || !weapon.clip) return null;
  const readyAgain = Math.min(...["shoot", "shoot_pressed", "zoom"].map(input => reload.c[input]?.[1] || reload.tt));
  return Math.max(readyAgain, weapon.rl || 0) / reload.ts / speed;
}

const isLoadedByHand = (weapon, attack) =>
  attack.kind === "special shell" && Object.values(weapon.acts).some(action => action.k === "ranged_load_special");

// Damage per second once reloads, venting and quelling are counted, or null if the attack needs none of them.
function damageWithReloads(weapon, attack, stats, perSecond) {
  const [swing] = attack.swings;
  const { ammo, peril } = weapon.acts[swing.action];
  if (peril && perSecond) {
    // A staff casts until 100% Peril, then quells all of it. One more cast would blow you up.
    const casts = Math.ceil(1 / perilPerCast(weapon, swing, stats) - 1e-6);
    const casting = (casts * secondsPerSwing(swing, stats)) / attackSpeed(stats, weapon);
    return (perSecond * casting) / (casting + quellSeconds(weapon, stats, 1));
  }
  const reload = ammo && perSecond ? reloadTime(weapon, stats) : null;
  if (!reload || isLoadedByHand(weapon, attack)) return null;

  const shots = Math.max(1, Math.ceil(clipSize(weapon, stats) / ammo - 1e-6));
  const shooting = (shots * secondsPerSwing(swing, stats)) / attackSpeed(stats, weapon);
  return (perSecond * shooting) / (shooting + reload + ventingTime(weapon, swing, stats, shots));
}


// How fast a charged stream uses up its charge, a second (charge_cost in weapon_charge_templates.lua,
// forcestaff_p2_m1_flamer_gas: 0.2 to 0.4 by the weapon's stats). Not in the data, so the middle, like its charge time.
const STREAM_DRAIN = 0.3;
const streamHits = action => Math.max(1, Math.round(1 / STREAM_DRAIN / action.fr));

// Explosions hit everyone standing close enough. Radius and full-damage radius in metres, from the game's explosion
// templates (bolter_, plasma_rifle_, phosphor_pistol_ and needlepistol_explosion_templates.lua). Where a radius grows
// with charge or stats, the middle.
const BLAST_SIZES = {
  bolter_p1_m1: { blast: [3, 0.75] },
  bolter_p1_m2: { blast: [5, 1.8] },
  boltpistol_p1_m1: { blast: [3, 0.75] },
  boltpistol_p1_m2: { blast: [5, 1.75] },
  plasmagun_p1_m1: { blast: [3, 1.25], exit: [2.5, 0.5] },
  plasmagun_p1_m2: { blast: [5, 2.75], charged: [5.25, 3.3], exit: [4.5, 1.5] },
  phosphor_pistol_p1_m1: { blast: [1.1, 0.55] },
};
// How packed a horde is, in enemies a square metre. A guess: about a body's width apart.
const HORDE_DENSITY = 0.5;
// The most one blast can catch, melee or ranged: a guess like the horde sizes (peak.js HORDE_SIZE). A gun's horde is a
// line of about 36 for shots that go through, but a blast only reaches the packed bunch around where it goes off.
const BLAST_CROWD = 12;
const enemiesWithin = (radius, crowd) =>
  Math.min(crowd, BLAST_CROWD, 1 + Math.round(HORDE_DENSITY * Math.PI * radius * radius));

// One shot into a horde sets off one explosion: where it stops, where it kills, or, for a shot that goes all the way
// through (plasma), where it comes out. Full damage inside the close radius, falling off to the edge.
function hordeBlast(weapon, swing, stats, armour, hit, crowd, most, cleave, perEnemy) {
  const sizes = BLAST_SIZES[weapon.id];
  const goesThrough = swing.exitBlast && cleave >= crowd; // came out the far side instead of stopping in someone
  const profile = goesThrough ? swing.exitBlast : swing.blast || swing.killBlast;
  if (!profile) return 0;
  if (!goesThrough && !swing.blast && perEnemy < most) return 0; // only goes off on a kill
  const [radius, close] = goesThrough ? sizes.exit : (/charged/.test(swing.action) && sizes.charged) || sizes.blast;
  const blastHit = { ...hit, attackType: undefined, ranged: false, explosion: true, weakspot: false, crit: false };
  const near = Math.min(most, hitDamage(profile, 1, armour, stats, blastHit));
  const edgeProfile = goesThrough ? null : swing.blastEdge;
  // Past the close radius the game scales damage down to the edge: on average about halfway.
  const edge = edgeProfile
    ? Math.min(most, (hitDamage(edgeProfile, 1, armour, stats, blastHit) + hitDamage(edgeProfile, 1, armour, stats, { ...blastHit, far: true })) / 2)
    : near / 2;
  const everyone = enemiesWithin(radius, crowd);
  const inClose = Math.min(everyone, enemiesWithin(close, crowd));
  return inClose * near + (everyone - inClose) * edge;
}

// While the combo search compares hundreds of bare combos made of the same few swings against one enemy, everything
// but the swing stays the same, so each swing's damage is worked out once (see bestMixes).
let swingMemo = null;
const objectIds = new WeakMap();
let nextObjectId = 1;
const objectId = object => {
  if (!object || typeof object !== "object") return "";
  if (!objectIds.has(object)) objectIds.set(object, nextObjectId++);
  return objectIds.get(object);
};

const hitKeys = new WeakMap();
const hitKey = hit => {
  if (!hitKeys.has(hit)) hitKeys.set(hit, JSON.stringify(hit));
  return hitKeys.get(hit);
};

// Damage from one swing or shot, and any time spent sawing. Attack speed doesn't change how long sawing takes.
function swingResult(weapon, attack, swing, stats, armour, hit = {}, crowd = 1, enemyMass = 1) {
  if (!swingMemo) return workOutSwing(weapon, attack, swing, stats, armour, hit, crowd, enemyMass);
  const parts = [swing.profile, swing.stop, swing.blast, swing.killBlast, swing.exitBlast, swing.saw?.tick, swing.sparks];
  const key = [
    swing.action, ...parts.map(objectId), swing.critChance, swing.hits, swing.isThrown, swing.charges,
    attack.kind, attack.ranged, attack.explosion, armour, crowd, enemyMass, hitKey(hit),
  ].join("|");
  if (!swingMemo.has(key)) swingMemo.set(key, workOutSwing(weapon, attack, swing, stats, armour, hit, crowd, enemyMass));
  return swingMemo.get(key);
}

function workOutSwing(weapon, attack, swing, stats, armour, hit = {}, crowd = 1, enemyMass = 1) {
  if (swing.charges && weapon.charges) stats = withChargesHeld(weapon, stats, swing.charges);
  ({ hit, armour } = aimedHit(weapon, swing.action, hit, armour));
  const { profile, critChance: attackCrit, hits = 1, sparks } = swing;
  const { lightning } = weapon.acts[swing.action];
  const cleave = enemiesHit(profile, stats, enemyMass, weapon);
  let targets = isBlast(attack.kind) ? Math.min(crowd, BLAST_CROWD) : Math.min(crowd, cleave);
  if (lightning) targets = Math.min(crowd, 1 + lightning.jumps);
  const chance = critChance(stats, weapon, attackCrit);
  const crit = attackCrit === NEVER_CRITS ? 0 : (hit.critShare ?? (attack.kind === "beam" ? beamCritShare(chance) : chance));

  const most = hit.enemyHealth || Infinity; // damage past this is wasted
  const details = { ...hit, ranged: swing.isThrown || attack.ranged, explosion: attack.explosion };
  let freeKills = hit.freeKills || 0;
  let damage = 0;
  let sparkDamage = 0;

  for (let target = 1, enemies = 0; target <= targets && enemies < crowd; target++, enemies++) {
    const isStopped = swing.stop && (target >= cleave || stopsSwing(swing, armour, hit.tags));
    const landed = isStopped ? swing.stop : profile;
    const normalHit = hitDamage(landed, target, armour, stats, { ...details, crit: false });
    const critHit = hitDamage(landed, target, armour, stats, { ...details, crit: true });
    const roll = lightning ? lightning.rolls[target - 1] : 1;
    damage += hits * roll * ((1 - crit) * Math.min(normalHit, most) + crit * Math.min(critHit, most));
    // A free kill uses up no cleave, so the next enemy still takes the hit as if it was the first.
    if (freeKills > 0 && normalHit >= most) {
      freeKills--;
      target--;
    }
    if (sparks) sparkDamage += sparks.hits * hitDamage(sparks.profile, 1, armour, stats, { ...details, crit: false });
  }

  if (crowd > 1 && attack.ranged && !isBlast(attack.kind) && BLAST_SIZES[weapon.id]) {
    damage += hordeBlast(weapon, swing, stats, armour, hit, crowd, most, cleave, damage / Math.max(1, targets));
  } else if (explodesInEnemy(swing, stats, armour, enemyMass, weapon)) {
    const blastHit = { ...hit, attackType: undefined, ranged: false, explosion: true, weakspot: false, crit: false };
    const blast = hitDamage(swing.blast, 1, armour, stats, { ...blastHit, hitzone: hit.blastHitzone ?? 1 });
    // A maul's blast hits everyone around the first enemy.
    damage += Math.min(blast, most) * (swing.blast.l === POWER_BLAST ? Math.min(crowd, BLAST_CROWD) : 1);
  }
  if (attack.kind === "beam" && crowd > 1 && hit.enemyHealth) return { damage: sweptDamage(hits, damage / hits, most), sawing: 0 };
  damage = Math.min(damage, crowd * most) + sparkDamage;

  // Sawing stops the swing in the first enemy, so against a crowd it isn't worth it.
  if (crowd > 1 || !swing.saw) return { damage, sawing: 0 };
  const { saw } = swing;
  const sawHit = (part, isCrit) => hitDamage(part, 1, armour, stats, { ...hit, crit: isCrit });
  const average = part => (1 - crit) * sawHit(part, false) + crit * sawHit(part, true);
  return { damage: damage + (saw.ticks - 1) * average(saw.tick) + average(saw.last), sawing: saw.time };
}

// Average damage per second of repeating one attack, or null if it can't be repeated.
function damagePerSecond(weapon, attack, stats, armour, hit = {}, crowd = 1, enemyMass = 1) {
  let damage = 0;
  let time = 0;
  let sawing = 0;
  for (const swing of attack.swings) {
    const result = swingResult(weapon, attack, swing, stats, armour, hit, crowd, enemyMass);
    damage += result.damage;
    sawing += result.sawing;
    time += secondsPerSwing(swing, stats);
  }
  return time ? damage / (time / attackSpeed(stats, weapon) + sawing) : null;
}
