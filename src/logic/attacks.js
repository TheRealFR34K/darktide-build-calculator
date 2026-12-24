// Turns a weapon's actions into attacks with timing, and works out damage per second.

// Attacks whose damage counts as a gunshot.
const GUNSHOT_KINDS = new Set(["shot", "special shell", "beam", "flame", "lightning"]);
const isBlast = kind => /blast/.test(kind || "");

// Anything longer than this is a placeholder in the game data, not a real duration.
const MAX_REAL_DURATION = 50;
const realDuration = seconds => seconds && seconds < MAX_REAL_DURATION;

// A Meltagun beam should hit every tick of the game's clock (52 a second), but rounding in the clock makes it skip some.
// This is the average. One beam can land anywhere from about 55% to 100% of its hits.
const BEAM_HITS_PER_SECOND = 48;
const BEAM_WINDDOWN = "action_shoot_braced_winddown";
const BEAM_CRITS_IN_A_ROW = 5;

const attackCache = new WeakMap();

// Every attack a weapon has. Each one is a list of swings: { action, profile, time, critChance }.
function attacksOf(weapon) {
  if (!attackCache.has(weapon)) {
    const combos = weapon.slot === "melee" ? meleeCombos(weapon) : [];
    attackCache.set(weapon, [...combos, ...singleAttacks(weapon)]);
  }
  return attackCache.get(weapon);
}

function meleeCombos(weapon) {
  const combos = [];
  for (const [input, label] of [
    ["light_attack", "Light combo"],
    ["heavy_attack", "Heavy combo"],
  ]) {
    const steps = comboSteps(weapon.acts, input);
    if (!steps.length) continue;

    const withProfile = kind =>
      steps.map(({ profiles, ...step }) => ({
        ...step,
        profile: profiles.find(p => p.l === kind) || profiles.find(p => p.l === "hit") || profiles[0],
      }));

    combos.push({ label, isCombo: true, swings: withProfile("hit") });
    if (steps.some(step => step.profiles.some(p => p.l === "powered"))) {
      combos.push({ label: label + ", powered", isCombo: true, isPowered: true, swings: withProfile("powered") });
    }
  }
  return combos;
}

// Follows windup -> attack -> next windup until it loops, and returns the part that repeats.
function comboSteps(actions, input) {
  const steps = [];
  const windups = [];
  let windup = firstWindup(actions, input);

  while (windup && !windups.includes(windup) && actions[windup]) {
    windups.push(windup);
    const [attackName, releaseTime] = actions[windup].c[input] || [];
    const attack = actions[attackName];
    if (!attack || !attack.c.start_attack || !attack.p.length) break;

    const [nextWindup, chainTime] = attack.c.start_attack;
    steps.push({
      action: attackName,
      time: releaseTime / actions[windup].ts + chainTime / attack.ts,
      profiles: attack.p,
      critChance: attack.cc || 0,
    });
    windup = nextWindup;
  }

  const loopStart = windups.indexOf(windup);
  return loopStart > 0 && loopStart < steps.length ? steps.slice(loopStart) : steps;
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

function singleAttacks(weapon) {
  const attacks = [];
  for (const [name, action] of Object.entries(weapon.acts)) {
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
        label: readableName(name) + (kind === "hit" || kind === "shot" ? "" : ` · ${kind}${count}`),
        kind,
        isSingle: true,
        ranged: GUNSHOT_KINDS.has(kind),
        explosion: isBlast(kind),
        swings: [
          {
            action: name,
            profile,
            blast: profiles.find(other => other.l === kind + " blast"),
            critChance: action.cc || 0,
            time: shotTime(weapon, name, kind),
            charge: chargeBefore(weapon, name)?.cd,
          },
        ],
      });
    }
  }
  return attacks;
}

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
        critChance: beam.cc || 0,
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

  const isAutomatic = action.fr && !action.ms;
  const charge = chargeBefore(weapon, name);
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
function enemiesHit(profile, stats, enemyMass, weapon) {
  const slotStat =
    weapon.slot === "melee" ? "max_melee_hit_mass_attack_modifier" : "ranged_max_hit_mass_attack_modifier";
  const cleave = 1 + bonus(stats, "max_hit_mass_attack_modifier") + bonus(stats, slotStat);
  return Math.max(1, Math.ceil(((profile.hm || 0.1) * cleave) / enemyMass - 1e-6));
}

// Whether a shot's own explosion goes off in the enemy it hits.
function explodesInEnemy({ profile, blast }, stats, armour, enemyMass, weapon) {
  if (!blast) return false;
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
  const reload = Object.values(acts).find(action => action.k === "reload_state");
  if (!reload || !weapon.clip) return null;
  const readyAgain = Math.min(...["shoot", "shoot_pressed", "zoom"].map(input => reload.c[input]?.[1] || reload.tt));
  return Math.max(readyAgain, weapon.rl || 0) / reload.ts / speed;
}

// Damage per second once reloads and venting are counted, or null if the attack doesn't use the clip.
function damageWithReloads(weapon, attack, stats, perSecond) {
  const [swing] = attack.swings;
  const ammo = weapon.acts[swing.action].ammo;
  const reload = ammo && perSecond ? reloadTime(weapon, stats) : null;
  if (!reload) return null;

  const shots = Math.max(1, Math.ceil(clipSize(weapon, stats) / ammo - 1e-6));
  const shooting = (shots * secondsPerSwing(swing, stats)) / attackSpeed(stats, weapon);
  return (perSecond * shooting) / (shooting + reload + ventingTime(weapon, swing, stats, shots));
}

// Average damage per second of repeating one attack, or null if it can't be repeated.
function damagePerSecond(weapon, attack, stats, armour, hit = {}, crowd = 1, enemyMass = 1) {
  let damage = 0;
  let time = 0;

  for (const swing of attack.swings) {
    const { profile, critChance: attackCrit, hits = 1, sparks } = swing;
    const { lightning } = weapon.acts[swing.action];
    let targets = isBlast(attack.kind) ? crowd : Math.min(crowd, enemiesHit(profile, stats, enemyMass, weapon));
    if (lightning) targets = Math.min(crowd, 1 + lightning.jumps);
    const chance = critChance(stats, weapon, attackCrit);
    const crit = attack.kind === "beam" ? beamCritShare(chance) : chance;

    for (let target = 1; target <= targets; target++) {
      const details = { ...hit, ranged: attack.ranged, explosion: attack.explosion };
      const normalHit = hitDamage(profile, target, armour, stats, { ...details, crit: false });
      const critHit = hitDamage(profile, target, armour, stats, { ...details, crit: true });
      const roll = lightning ? lightning.rolls[target - 1] : 1;
      damage += hits * roll * ((1 - crit) * normalHit + crit * critHit);
      if (sparks) damage += sparks.hits * hitDamage(sparks.profile, 1, armour, stats, { ...details, crit: false });
    }
    if (explodesInEnemy(swing, stats, armour, enemyMass, weapon)) {
      const blastHit = { ...hit, ranged: false, explosion: true, weakspot: false, crit: false };
      damage += hitDamage(swing.blast, 1, armour, stats, { ...blastHit, hitzone: hit.blastHitzone ?? 1 });
    }
    time += secondsPerSwing(swing, stats);
  }
  return time ? (damage / time) * attackSpeed(stats, weapon) : null;
}
