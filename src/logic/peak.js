// How good a weapon gets when you build it for one armour type:
// its best attack, best two perks and best two blessings, with every bonus running.
//
// Hordes are damage per second, and nobody lands every head there, so half the swings hit bodies.
// Melee against one tough enemy is about openings: you dodge an attack with your special ready, then land
// what you can on its head before the next one. Big slow hits that don't fit in the opening don't count.

// How many enemies a horde score lets one swing or shot reach. Cleave (or a gun's penetration) is the real limit for
// almost everything: only a few profiles go past 8 targets. ESTIMATES, not read from the game: the exported data has
// no swing reach, so how many packed enemies fit inside one sweep or blast is a guess (havoc40-enemy-mix.md, "Crowd
// size": about 12-15 for sweeps and blasts, one wave of about 36 for a shot going down a line).
const HORDE_SIZE = { melee: 12, ranged: 36 };

// How long each enemy's melee attacks take, by armour. Every enemy counts the same, however many attacks it has.
// Bosses (and mode-only copies of enemies) never count: the scores are measured on enemies you meet every mission.
const openingsByArmour = {};
for (const enemy of GAME.breeds) {
  if (GAME.bosses.includes(enemy.id) || enemy.tg.includes("mutator")) continue;
  const attacks = GAME.threats.filter(attack => attack.b === enemy.id && attack.ty === "melee" && attack.dur);
  const openings = (openingsByArmour[ARMOUR_IDS.indexOf(enemy.a)] ??= []);
  openings.push(...attacks.map(attack => ({ seconds: attack.dur, weight: 1 / attacks.length })));
}

// The Mutant has no melee attack, only its charge. Dodge it and it runs past for 2.1 s (charge_grab_miss,
// cultist_mutant_actions.lua:62-63, used at bt_mutant_charger_charge_action.lua:475), copied by hand. Hitting a wall
// stuns it for 3.5 s instead (wall_stun_time, line 52), but that needs a wall behind you, so it isn't counted.
// The Pox Hound has no melee attack either, only its pounce. Dodge it and it lands for 1.5 s (landing_duration,
// chaos_hound_actions.lua:35, used at bt_chaos_hound_leap_action.lua:782) before it runs off to pounce again.
// The Dreg Gunner needs nothing here: up close it swings its bayonet or stock (about 2.1 s each, in GAME.threats),
// and shooting is what it does from range, so the opening is one of those swings.
const OWN_OPENINGS = { cultist_mutant: [{ seconds: 2.1, weight: 1 }], chaos_hound: [{ seconds: 1.5, weight: 1 }] };

// A one-enemy score uses that enemy's own attacks (each the same weight); anything else uses everyone with its armour.
function openingsOf(rival) {
  const { enemy } = rival;
  if (!enemy) return openingsByArmour[rival.armour];
  if (OWN_OPENINGS[enemy.id]) return OWN_OPENINGS[enemy.id];
  const attacks = GAME.threats.filter(attack => attack.b === enemy.id && attack.ty === "melee" && attack.dur);
  return attacks.length ? attacks.map(attack => ({ seconds: attack.dur, weight: 1 / attacks.length })) : openingsByArmour[rival.armour];
}

// The enemies in each horde score, by HEAD armour, and how many of each (FR34K, Dec 30 2026). The shares are the rough
// ones from havoc40-enemy-mix.md section 7: Dreg and Scab rank-and-file both in, because the faction switches during a
// mission (roamer_pacing _update_faction_switch). Infested is the variant 5 main horde. They are inference, not code.
const HORDE_MIXES = {
  U: { cultist_assault: 40, renegade_melee: 25, chaos_armored_infected: 15, chaos_newly_infected: 20 },
  I: { chaos_poxwalker: 38, chaos_mutated_poxwalker: 36, chaos_lesser_mutated_poxwalker: 19 },
  F: { renegade_rifleman: 45, renegade_assault: 25, cultist_melee: 30 },
};
const HORDE_NAMES = Object.keys(HORDE_MIXES);
const HORDE_ARMOURS = { U: UNARMOURED, I: INFESTED, F: FLAK };
const headArmourOf = enemy => ARMOUR_IDS.indexOf(enemy.oz?.head || enemy.a);
const torsoArmourOf = enemy => ARMOUR_IDS.indexOf(enemy.oz?.torso || enemy.a);

// Body shots: the same enemies, grouped again by what their TORSO is (a Scab Bruiser's bare head is Unarmoured, its
// body Flak). Each keeps its share from above.
function hordeMix(name, shots) {
  if (shots !== "bodies") return HORDE_MIXES[name];
  const all = Object.assign({}, ...Object.values(HORDE_MIXES));
  return Object.fromEntries(Object.entries(all).filter(([id]) => torsoArmourOf(enemiesById[id]) === HORDE_ARMOURS[name]));
}

const bodyName = name => "body:" + name;
const SHOT_MODES = ["heads", "bodies"];

// Who each score is measured against. Hordes are a crowd of the mix above, the rest are one enemy.
// shots: "heads" (every aimed hit on the head; half of them in a melee horde) or "bodies" (every hit on the torso).
// High Havoc ranks make hordes tougher and harder to cut through, which changes who's best.
function rivals(slot = "melee", modes = SHOT_MODES) {
  const crowd = HORDE_SIZE[slot];
  const list = [];
  for (const shots of modes) {
    const named = name => (shots === "bodies" ? bodyName(name) : name);
    for (const name of HORDE_NAMES) {
      const mix = Object.entries(hordeMix(name, shots)).map(([id, weight]) => {
        const enemy = enemiesById[id];
        return {
          weight,
          rival: {
            crowd,
            mass: enemyMass(enemy),
            health: healthNow(enemy),
            tags: enemy.tg,
            armour: torsoArmourOf(enemy),
            headArmour: headArmourOf(enemy),
            shots,
          },
        };
      });
      // The mix's own fields are its biggest part's, for anything that looks at one enemy (uptime.js readFight).
      const biggest = mix.reduce((a, b) => (b.weight > a.weight ? b : a)).rival;
      list.push({ name: named(name), score: name, ...biggest, mix });
    }
    // One enemy: the toughest every-mission non-boss whose head (or torso, for body shots) is that armour
    // (ratings.js SCORE_TARGETS).
    for (const name of SINGLE_NAMES) {
      const enemy = enemiesById[SCORE_TARGETS[shots][name]];
      const armour = shots === "bodies" ? torsoArmourOf(enemy) : headArmourOf(enemy);
      const stagger = { Flak: 3, Maniac: 3, Carapace: 1 }[name];
      list.push({ name: named(name), score: name, armour, crowd: 1, mass: 1, tags: enemy.tg, enemy, shots, ...(stagger ? { stagger } : {}) });
    }
  }
  return list;
}

// A horde score: kills a second against the whole mix, with one attack. Each enemy takes its own time to kill, so the
// mix is a weighted harmonic mean: kills/s = total weight / sum of (weight / kills a second on that enemy).
function mixKills(rival, killsOn) {
  let weights = 0;
  let time = 0;
  for (const { weight, rival: part } of rival.mix) {
    const kills = killsOn(part);
    if (!(kills > 0)) return 0;
    weights += weight;
    time += weight / kills;
  }
  return weights / time;
}

/* ---- What a perk or blessing adds ---- */

// Some blessings don't change your stats, so what they do is read from their description.
const BRITTLE_STACKS = 16;
const BRITTLE_PER_STACK = 2.5;

function brittlenessFrom(text) {
  if (!/\d.*stack.*brittleness/i.test(text)) return 0;
  const perStack = Number(text.match(/([\d.]+)% Brittleness/i)?.[1] || BRITTLE_PER_STACK);
  const stacks = Number(
    text
      .match(/maximum of (\d+)|Stacks (\d+) times|(\d+) max stacks/i)
      ?.slice(1)
      .find(Boolean),
  );
  return ((stacks || BRITTLE_STACKS) * perStack) / 100;
}

const TICK_NAMES = {
  bleed: /\d+ Bleed Stack|stacks of bleed/i,
  flamer_assault: /\d+ Burn Stack/i,
  warp_fire: /of Soulblaze/i,
};

function ticksFrom(text) {
  const id = Object.keys(TICK_NAMES).find(name => TICK_NAMES[name].test(text));
  if (!id) return [];
  const tick = GAME.ticks.find(option => option.id === id);
  const limit = Number(text.match(/maximum of (\d+)/i)?.[1]) || tick.m;
  return [
    {
      tick,
      stacks: Math.min(limit, tick.m),
      onCrit: /on Critical Hit/i.test(text),
      onSpecial: /from Special/i.test(text),
    },
  ];
}

const upgradeCache = new WeakMap();

function upgradeOf(option) {
  if (!upgradeCache.has(option)) upgradeCache.set(option, readUpgrade(option));
  return upgradeCache.get(option);
}

function readUpgrade(option) {
  const text = gameText(option.ds).replace(/<[^>]*>/g, "");
  const isBlessing = !option.t;
  // Brittleness a blessing puts on the enemy (Thunderous, Can Opener...) and Limbsplitter's "first attack" bonus come from
  // the data. They have their own rules below, so they are taken out of the plain buffs.
  const own = asList(option.b);
  const brittle = isBlessing ? own.filter(buff => buff.tb && buff.s === "rending_multiplier") : [];
  const first = isBlessing ? own.find(buff => buff.cd) : null;
  const buffs = own.filter(buff => !brittle.includes(buff) && buff !== first);
  // Older data had no stats for Skullcrusher, so it was read from its text: 4 stacks a hit, 8 at most.
  if (
    !buffs.some(buff => buff.s === "damage_vs_staggered") &&
    /Stack\(s\) of \+10% Damage if already Staggered/i.test(text)
  ) {
    buffs.push({ s: "damage_vs_staggered", v: 0.1, m: 8, k: "stack", tb: true, ty: "additive_multiplier" });
  }
  const effects = asList(option.h);
  const trigger = {
    events: effects.flatMap(effect => (effect.ev || []).map(event => event.n)),
    checks: effects.flatMap(effect => effect.ck || []),
    lasts: Math.max(0, ...effects.map(effect => effect.dur || effect.cdur || 0), ...buffs.map(buff => buff.d || 0)),
    isChain: /chain|continuous/i.test(text),
    hitsPerStack: Number(text.match(/for every (\d+) Single Target Hits/i)?.[1]) || 0,
  };
  const firstAttack = text.match(/\+(\d+)% Strength on your First Attack every ([\d.]+) seconds/i);
  return {
    name: (option.n || option.ds).replace(/\{#.*?\}/g, ""),
    text,
    trigger,
    buffs,
    brittleness: brittle.length ? Math.max(...brittle.map(buff => buff.v * (buff.m || 1))) : brittlenessFrom(text),
    ticks: ticksFrom(text),
    // Brutal Momentum and Deathblow: headshot kills use up no cleave, for the first three each swing.
    freeKills: /Weakspot Kills also ignore/i.test(text) ? 3 : 0,
    // Limbsplitter: a bonus for one attack every few seconds.
    firstAttack: first
      ? { power: first.v, every: first.cd }
      : firstAttack && { power: firstAttack[1] / 100, every: Number(firstAttack[2]) },
  };
}

/* ---- Trying builds ---- */

// Free kills need a hit that kills outright, so an average bonus can fall just short of a kill you'd often get.
// For those, each blessing is either fully on or off, weighted by how often that happens.
function damageWith(weapon, attack, rival, upgrades) {
  if (rival.mix) return mixKills(rival, part => damageWith(weapon, attack, part, upgrades) / part.health);
  if (rival.crowd === 1 || !upgrades.some(upgrade => upgrade.freeKills)) {
    return damageAt(weapon, attack, rival, upgrades);
  }
  const fight = fightOf(weapon, attack, rival);
  let cases = [{ chance: 1, switched: new Map() }];
  for (const upgrade of upgrades) {
    const share = Math.max(0, ...upgrade.buffs.filter(isSometimesOn).map(buff => upgradeShare(upgrade, buff, fight)));
    // Talents always count as their average: trying each of them on and off would take forever.
    if (!share || share === 1 || upgrade.isTalent) continue;
    cases = cases.flatMap(({ chance, switched }) => [
      { chance: chance * share, switched: new Map([...switched, [upgrade, 1]]) },
      { chance: chance * (1 - share), switched: new Map([...switched, [upgrade, 0]]) },
    ]);
  }
  return cases.reduce(
    (total, { chance, switched }) => total + chance * damageAt(weapon, attack, rival, upgrades, switched),
    0,
  );
}

const isSometimesOn = buff => buff.k !== "on";

function damageAt(weapon, attack, rival, upgrades, switched) {
  const stats = { onEnemy: {} };
  const fight = fightOf(weapon, attack, rival);
  for (const upgrade of upgrades) {
    for (const buff of upgrade.buffs) {
      const forced = isSometimesOn(buff) ? switched?.get(upgrade) : undefined;
      const stacks = (buff.m || 1) * (forced ?? upgradeShare(upgrade, buff, fight));
      if (stacks) addBuff(landsOnEnemy(buff) ? stats.onEnemy : stats, buff, stacks);
    }
    const crits = sureCrits(upgrade, fight);
    if (crits) stats.critical_strike_chance = (stats.critical_strike_chance || 0) + crits;
  }
  for (const buff of weapon.blessed || []) addBuff(stats, buff, 1);
  const { swings } = attack;
  const averageSwing = swings.reduce((total, swing) => total + (swing.time || 0), 0) / swings.length;
  const brittleness = Math.max(
    0,
    ...upgrades.map(upgrade => upgrade.brittleness && upgrade.brittleness * brittlenessShare(upgrade, fight)),
  );
  if (brittleness) stats.onEnemy.rending_multiplier = (stats.onEnemy.rending_multiplier ?? 1) + brittleness;
  for (const { firstAttack } of upgrades) {
    if (!firstAttack) continue;
    const share = Math.min(1, averageSwing / firstAttack.every);
    stats.power_level_modifier = (stats.power_level_modifier ?? 1) + firstAttack.power * share;
  }

  // Bleed and burn from blessings and talents only count on tougher enemies. The weapon's own poison and fire count on
  // hordes too, for whatever the hits leave alive (see tickDamagePerSecond).
  const ticks =
    rival.crowd > 1 ? [] : upgrades.flatMap(upgrade => upgrade.ticks).filter(t => !t.onSpecial || attack.isPowered);
  if (attack.kind === "flame") ticks.push(ownFire(weapon));
  const { poison } = weapon;
  const poisonTick = poison && GAME.ticks.find(option => option.id === poison.tick);
  if (poison && (rival.crowd === 1 || !attack.ranged)) {
    const perHit = isPoisonMode(attack) ? poison.specialStacks : poison.stacks;
    const perSecond = ((perHit + poison.weakspotStacks) * attackSpeed(stats, weapon)) / averageSwing;
    ticks.push({ tick: poisonTick, stacks: averageStacks(perSecond, poisonTick.m, rival) });
  }
  if (weapon.charge) ticks.push(maceFire(weapon, stats, averageSwing, rival));
  // Burn shells (Combat Shotgun Mk IX's special): every shell adds burn.
  if (attack.kind === "special shell" && BURN_SHELLS[weapon.id]) {
    const burn = GAME.ticks.find(option => option.id === "flamer_assault");
    const perSecond = (BURN_SHELLS[weapon.id] * attackSpeed(stats, weapon)) / averageSwing;
    ticks.push({ tick: burn, stacks: averageStacks(perSecond, burn.m, rival) });
  }
  // Every Phosphor Pistol shot's blast burns what it hits. One stack at most, and each shot keeps it going.
  if (weapon.id.startsWith("phosphor"))
    ticks.push({ tick: GAME.ticks.find(option => option.id === "phosphor_burn"), stacks: 1 });
  const isOn = id => ticks.some(({ tick }) => tick.id === id);
  const hit = {
    versusEnemy: true,
    weakspot: true,
    tags: rival.tags,
    stagger: rival.stagger || 0,
    bleed: isOn("bleed"),
    burn: isOn("flamer_assault") || isOn("warp_fire"),
    enemyHealth: rival.health,
    freeKills: Math.max(0, ...upgrades.map(upgrade => upgrade.freeKills)),
    // For hits the game moves: pushes, shouts and flames always land on the body, a force sword's fling on the head.
    onBody: { armour: rival.armour },
    onHead: { armour: rival.headArmour ?? rival.armour },
  };
  // One enemy: its own head and body armour and multipliers from the game (some heads take more, the Scab Vanguard's
  // less). Body shots aim every hit at the torso; hits the game moves to the head (a force sword's fling) still go there.
  if (rival.enemy) {
    const { enemy } = rival;
    const onHead = { armour: headArmourOf(enemy), hitzone: hitzoneMultiplier(enemy, true, attack), weakspot: !!enemy.hw };
    const onBody = { armour: torsoArmourOf(enemy), hitzone: hitzoneMultiplier(enemy, false, attack) };
    const aimed = rival.shots === "bodies" ? { ...onBody, weakspot: false } : onHead;
    Object.assign(hit, {
      enemyId: enemy.id,
      weakspot: aimed.weakspot,
      weakspotType: enemy.hw,
      hitzone: aimed.hitzone,
      blastHitzone: hitzoneMultiplier(enemy, false, { explosion: true }),
      onBody,
      onHead,
    });
  }
  const mass =
    rival.mass * (stats.consumed_hit_mass_modifier ?? 1) * (stats.consumed_hit_mass_modifier_on_weakspot_hit ?? 1);

  // In a horde, poison or fire only matters for what the hit leaves alive: a gun that kills each enemy outright
  // gets nothing from it.
  let leftAlive = 1;
  if (rival.crowd > 1 && ticks.length && rival.health) {
    const perEnemy = swingResult(weapon, attack, swings[0], stats, rival.armour, { ...hit, freeKills: 0 }).damage / (swings[0].hits || 1);
    leftAlive = Math.max(0, Math.min(1, 1 - perEnemy / rival.health));
  }
  const tickDamagePerSecond = enemies => {
    let damage = 0;
    for (const { tick, stacks, onCrit } of ticks) {
      // If only crits put it on, it runs out between them.
      const critGap = averageSwing / attackSpeed(stats, weapon) / critChance(stats, weapon, swings[0].critChance);
      const uptime = onCrit ? Math.min(1, tick.dur / critGap) : 1;
      damage += (enemies * leftAlive * uptime * buildUpShare(fight) * tickDamage(tick, stacks, rival.armour, stats, hit)) / tick.every;
    }
    return damage;
  };

  if (weapon.slot === "melee" && rival.crowd === 1) {
    return damageInOpenings(weapon, attack, stats, rival, hit, fight.heads) + tickDamagePerSecond(1) + thrownPoison(weapon, attack, rival, stats, fight.heads);
  }

  const damageOn = (target, armour) => damagePerSecond(weapon, attack, stats, armour, target, rival.crowd, mass) || 0;
  const offHead = damageOn({ ...hit, weakspot: false, freeKills: 0 }, rival.armour);
  let damage = fight.heads * damageOn(hit, rival.headArmour ?? rival.armour) + (1 - fight.heads) * offHead;
  if (rival.crowd > 1 && poison && attack.ranged)
    damage = poisonedDamage(weapon, attack, stats, rival, poisonTick, damage);
  if (attack.isCharged) damage = damageWithMaceBlasts(weapon, attack, stats, rival, damage);
  if (weapon.slash && rival.crowd > 1) damage = damageWithWindSlash(weapon, attack, stats, rival, damage);
  if (weapon.slot === "ranged") damage = damageWithReloads(weapon, attack, stats, damage) ?? damage;

  if (attack.blessedBolts && rival.crowd === 1) damage += sanctificationPerSecond(weapon, attack, stats);

  // The Phosphor Pistol's blast burns everyone inside it, not just who the shot went through.
  let burning = Math.min(rival.crowd, enemiesHit(swings[0].profile, stats, mass, weapon));
  if (weapon.id.startsWith("phosphor")) burning = Math.max(burning, enemiesWithin(BLAST_SIZES[weapon.id].blast[0], rival.crowd));
  return damage + tickDamagePerSecond(burning);
}

// Blessed bolts put Sanctification on: it ticks once a second while stacks last, up to 20, on a Havoc 40 Crusher.
function sanctificationPerSecond(weapon, attack, stats) {
  const health = healthNow(enemiesById.chaos_ogryn_executor);
  const perTick = Math.min(200, health * 0.025) * multiplier(stats, "burning_damage");
  const clip = clipSize(weapon, stats);
  const cycle = (clip * attack.swings[0].time) / attackSpeed(stats, weapon) + reloadTime(weapon, stats);
  const ticks = Math.min(20, HOLY_FROM_BOLT * attack.blessedBolts);
  return perTick * Math.min(1, ticks / cycle);
}

const isPoisonMode = attack => attack.isPowered || attack.kind === "special shot";

// Elites and specials die while it's still building up. (Bosses would hold every stack, but no score is on a boss.)
const ELITE_LASTS = 3;
const isBossRival = rival => !!rival.tags?.includes("monster");

function averageStacks(perSecond, most, rival) {
  if (isBossRival(rival)) return most;
  const buildUp = Math.min(ELITE_LASTS, most / perSecond);
  return (perSecond * buildUp * (buildUp / 2) + most * (ELITE_LASTS - buildUp)) / ELITE_LASTS;
}

// How many of a horde stand within a metre of the one that blows up.
const CLOSE_NEIGHBOURS = 2;

// Needle Pistols against a crowd: one dart per enemy, and the poison finishes the job.
const DART_BLAST = 0.825;
function poisonedDamage(weapon, attack, stats, rival, tick, perSecond) {
  const { stacks, specialStacks, weakspotStacks } = weapon.poison;
  const landed = (isPoisonMode(attack) ? specialStacks : stacks) + weakspotStacks / 2;
  const seconds = secondsPerSwing(attack.swings[0], stats) / attackSpeed(stats, weapon);
  const { total } = wholeTickDamage(tick, Math.floor(landed), rival.armour, stats);
  let damage = Math.min(rival.health, perSecond * seconds + total);
  // With the special on, every dart blows up where it stops (needlepistol_dart_aoe, 0.825 m) and gives everyone in the
  // blast 1 more stack of poison (needlepistol_explosion_1). The blast's own hit is tiny and left out.
  if (isPoisonMode(attack) && rival.crowd > 1) {
    const neighbours = enemiesWithin(DART_BLAST, rival.crowd) - 1;
    damage += neighbours * Math.min(rival.health, wholeTickDamage(tick, 1, rival.armour, stats).total);
  }
  const deathBlast = isPoisonMode(attack) && weapon.poison.deathBlast;
  if (!deathBlast) return damage / seconds;

  // Full damage only reaches 1 metre. Past that it drops off quickly, so the rest take about half the edge's range.
  const blastHit = { versusEnemy: true, tags: rival.tags, explosion: true };
  const blast = (profile, far) =>
    Math.min(rival.health, hitDamage(profile, 1, rival.armour, stats, { ...blastHit, far }));
  const edge = (blast(deathBlast.edge, false) + blast(deathBlast.edge, true)) / 2;
  const splash = CLOSE_NEIGHBOURS * blast(deathBlast.close) + (Math.min(rival.crowd, BLAST_CROWD) - 1 - CLOSE_NEIGHBOURS) * edge;
  const killsPerDart = damage / rival.health;
  return (damage + killsPerDart * splash) / seconds;
}

/* ---- The Sister's mace: charge it up by hitting things, and it sets them on fire ---- */

const fireOf = weapon => GAME.ticks.find(option => option.id === weapon.charge.tick);

// Kept fully charged, every hit adds burn.
function maceFire(weapon, stats, averageSwing, rival) {
  const { stacks, most } = weapon.charge;
  const perSecond = (stacks * attackSpeed(stats, weapon)) / averageSwing;
  return { tick: fireOf(weapon), stacks: averageStacks(perSecond, most, rival) };
}

const blastsOf = weapon => Object.values(weapon.acts).filter(action => action.k === "weapon_shout");

// Hordes: swing until it's full, then spend it all on three blasts in a row.
function damageWithMaceBlasts(weapon, attack, stats, rival, perSecond) {
  const { full, perHit, most } = weapon.charge;
  const blasts = blastsOf(weapon);
  const hit = { versusEnemy: true, tags: rival.tags };
  const blastDamage = blasts.reduce((total, blast) => total + hitDamage(blast.p[0], 1, rival.armour, stats, hit), 0);
  const burnStacks = blasts.reduce((total, blast) => total + 1 + (blast.burnStacks || 0), 0);
  const { total: burn } = wholeTickDamage(fireOf(weapon), Math.min(most, burnStacks), rival.armour, stats);

  const seconds = attack.swings.reduce((total, swing) => total + swing.time, 0) / attackSpeed(stats, weapon);
  const chargePerLoop = attack.swings.length * perHit * (/Heavy/.test(attack.label) ? 2 : 1);
  const charging = (full / chargePerLoop) * seconds;
  const blasting = blasts.reduce(
    (total, blast) => total + (blast.c.special_action || blast.c.start_attack)[1] / blast.ts,
    0,
  );
  const perEnemy = Math.min(rival.health, blastDamage + burn);
  return (perSecond * charging + rival.crowd * perEnemy) / (charging + blasting);
}

// Force Greatsword wind slash (force_sword_2h_p1_buff_templates.lua): kills add charges, which drain one every
// `drain` seconds. The special spends them all, and the next swing sends one slash down a thin cone (dot_check) that
// hits every enemy in it, at full damage out to `full` metres. Hordes: swing until the charges reach a level, then
// activate and slash. Every level is tried and the best kept; a level the kills can't outpace the drain to reach is skipped.
function damageWithWindSlash(weapon, attack, stats, rival, perSecond) {
  const { slash } = weapon;
  const activate = weapon.acts.action_activate_special;
  const activating = activate.c.start_attack[1] / activate.ts;
  const swing = attack.swings.reduce((total, s) => total + s.time, 0) / attack.swings.length / attackSpeed(stats, weapon);
  const halfAngle = Math.acos(slash.cone);
  const hit = { versusEnemy: true, tags: rival.tags, ranged: true };
  const charging = perSecond / rival.health - 1 / slash.drain; // charges gained a second, net of the drain
  let best = perSecond;
  for (const level of slash.levels) {
    if (level.at > 0 && charging <= 0) continue;
    const enemies = Math.min(rival.crowd, 1 + Math.round(HORDE_DENSITY * level.full * level.full * halfAngle));
    const perEnemy = Math.min(rival.health, hitDamage(level.p, 1, rival.armour, stats, hit));
    const building = level.at > 0 ? level.at / charging : 0;
    const swinging = building + swing; // the slash rides on a normal swing
    best = Math.max(best, (perSecond * swinging + enemies * perEnemy) / (swinging + activating));
  }
  return best;
}

// Shivs: every elite or special you kill gives a throw back, so you can start on the next one with it.
// The Dual Shivs' opening throw poisons: 4 stacks, 2 more on a weak spot. Only the ticks that land while the enemy
// is still alive count: an elite lasts ELITE_LASTS seconds, a boss lives through all of it.
function thrownPoison(weapon, attack, rival, stats, heads) {
  if (!attack.opener || !weapon.id.startsWith("dual_shivs") || weapon.acts[attack.opener.action]?.k !== "weapon_throw") return 0;
  const tick = GAME.ticks.find(option => option.id === SHIV_POISON.tick);
  const stacks = Math.min(tick.m, SHIV_POISON.stacks + 2 * heads);
  const whole = wholeTickDamage(tick, stacks, rival.armour, stats);
  if (isBossRival(rival)) return whole.total / whole.seconds;
  const fullTicks = Math.ceil(tick.dur / tick.every - 1e-6);
  let damage = 0;
  for (let index = 1; index * tick.every <= ELITE_LASTS; index++) {
    const left = index <= fullTicks ? stacks : stacks - (index - fullTicks);
    if (left <= 0) break;
    damage += tickDamage(tick, left, rival.armour, stats);
  }
  return damage / ELITE_LASTS;
}

function openWithThrow(weapon, combo, rival) {
  const [name, action] = Object.entries(weapon.acts).find(([, option]) => option.k === "weapon_throw") || [];
  if (!action || isBossRival(rival)) return null;
  const opener = {
    action: name,
    profile: action.p[0],
    critChance: critOf(action),
    windup: 0,
    time: action.tt / action.ts,
  };
  return { ...combo, opener, label: `Throw, then ${combo.label.toLowerCase()}` };
}

/* ---- Openings ---- */

// Average damage per second over every opening an enemy with this armour gives you.
function damageInOpenings(weapon, attack, stats, rival, hit, heads = 1) {
  const amounts = new Map();
  const offHead = { ...hit, weakspot: false };
  const damageOf = (swing, charges) => {
    if (!amounts.has(swing)) amounts.set(swing, new Map());
    const byCharges = amounts.get(swing);
    if (!byCharges.has(charges)) {
      const held = charges === undefined ? swing : { ...swing, charges };
      const damageTo = target => swingResult(weapon, attack, held, stats, rival.armour, target).damage;
      byCharges.set(charges, heads * damageTo(hit) + (heads < 1 ? (1 - heads) * damageTo(offHead) : 0));
    }
    return byCharges.get(charges);
  };

  // Every opening is a fresh start, so it begins with the combo's first swings and not the part that repeats.
  const { opener, leadIn = [], swings } = attack;
  const fromTheTop = [...leadIn, ...swings];
  const openings = openingsOf(rival);
  const longest = Math.max(...openings.map(opening => opening.seconds));
  const opened = opener && [opener, ...fromTheTop];
  const hits = hitsInTime(weapon, stats, opened || fromTheTop, swings, longest);
  // You won't parry everything, or always have your special powered up in time.
  const specialReady = weapon.charged ? 1 : USUAL.specialReady; // ticking "charged" says it's ready
  const usual = opener?.isRiposte ? (view.perfectParries ? 1 : USUAL.parries) : opener?.isPowered ? specialReady : 1;
  const plainHits = (weapon.specialCooldown || usual < 1) && hitsInTime(weapon, stats, fromTheTop, swings, longest);

  const damageBy = (landed, seconds) =>
    landed.filter(({ freeAt }) => freeAt <= seconds).reduce((total, { swing, charges }) => total + damageOf(swing, charges), 0);

  let total = 0;
  let weights = 0;
  for (const { seconds, weight } of openings) {
    let damage = damageBy(hits, seconds);
    if (plainHits) {
      // You get an opening every second attack, which can be sooner than the special is back.
      const ready = usual * (weapon.specialCooldown ? Math.min(1, (2 * seconds) / weapon.specialCooldown) : 1);
      damage = ready * damage + (1 - ready) * damageBy(plainHits, seconds);
    }
    total += (weight * damage) / seconds;
    weights += weight;
  }
  return total / weights;
}

// Every hit you land in this many seconds, and when you're free to dodge again after it.
// Special charges are counted from full: a special swing needs one left, and has to wait a moment after the last one.
function hitsInTime(weapon, stats, firstRound, loop, seconds) {
  const speed = attackSpeed(stats, weapon);
  const hits = [];
  let start = 0;
  let held = weapon.charges?.most;
  let lastSpent = -Infinity;
  for (let index = 0; start < seconds; index++) {
    const swing = firstRound[index] || loop[(index - firstRound.length) % loop.length];
    if (spendsCharge(weapon, swing)) {
      if (held < weapon.charges.use) break;
      held -= weapon.charges.use;
      start = Math.max(start, lastSpent + weapon.charges.gap);
      lastSpent = start;
    }
    const landsAt = start + (swing.windup + hitDelay(weapon, swing)) / speed;
    const stuck = (swing.saw?.time || 0) + (swing.stun || 0);
    hits.push({ swing, freeAt: landsAt + stuck, charges: held });
    start += swing.time / speed + stuck;
  }
  return hits;
}

const hitDelay = (weapon, { action }) => (weapon.acts[action].ds || 0) / weapon.acts[action].ts;

// For specials that last one swing: open with a powered hit, then carry on with the normal combo.
function openWithSpecial(weapon, combo) {
  const special = comboStep(weapon, comboStart(weapon), "special");
  const input = combo.input.replace("_attack", "");
  const first = special && comboStep(weapon, special.state, input);
  if (!special?.step.powersUp || !first?.step.isPowered) return null;
  const opener = { ...poweredSwing(weapon, first.step), isPowered: true, time: first.step.windup + first.step.after };
  const label = `${combo.label}, powered first hit`;
  const rest = extraCombo(weapon, label, [input], first.state);
  return rest && { ...combo, ...rest, opener, isPowered: true, after: first.state };
}

// Flamers and the fire staff set things alight without any blessing.
function ownFire(weapon) {
  const tick = GAME.ticks.find(
    option => option.id === (weapon.id.startsWith("forcestaff") ? "warp_fire" : "flamer_assault"),
  );
  return { tick, stacks: FLAMES[weapon.id]?.most ?? tick.m };
}

// Parrying swords: parry the attack instead of dodging it, and the opening starts with the riposte.
function openWithRiposte(weapon, combo) {
  const parry = Object.values(weapon.acts).find(action => action.c.parry);
  if (!parry) return null;
  const psykerName = parry.c.parry[0] + "_psyker";
  const name = build.cls === "psyker" && weapon.acts[psykerName] ? psykerName : parry.c.parry[0];
  const riposte = weapon.acts[name];
  const opener = {
    isRiposte: true,
    action: name,
    profile: riposte.p[0],
    critChance: critOf(riposte),
    windup: 0,
    time: timeUntilNext(riposte, "start_attack"),
  };
  const label = `Parry riposte, then ${combo.label.toLowerCase()}`;
  const state = { windup: riposte.c.start_attack?.[0], last: name, isPowered: false };
  const rest = extraCombo(weapon, label, [combo.input.replace("_attack", "")], state);
  return rest && { ...combo, ...rest, opener, after: state };
}

/* ---- Every other way to use a melee weapon ---- */

const EXTRA_COMBOS = {
  "Special attacks": ["special"],
  "Special, light": ["special", "light"],
  "Special, heavy": ["special", "heavy"],
};

// Repeats some inputs until the weapon is back where it was. Returns the part that loops, and the swings before it.
// The intro is done once, before any of it.
// Pushes in the loop are checked against stamina here, unless laterStamina: then the mix keeps what's needed to check
// it for each class later (staminaLoop).
function extraCombo(weapon, label, inputs, start = comboStart(weapon), intro = [], laterStamina = false) {
  const rounds = [];
  const seen = [];
  const opening = [];
  let state = start;
  for (const input of intro) {
    const next = comboStep(weapon, state, input);
    if (!next) return null;
    opening.push(next.step);
    state = next.state;
  }
  while (!seen.includes(JSON.stringify(state))) {
    seen.push(JSON.stringify(state));
    const steps = [];
    for (const input of inputs) {
      const next = comboStep(weapon, state, input);
      // Specials you have to earn or wait for can't be repeated.
      if (!next || (next.step.powersUp && !weapon.repower)) return null;
      steps.push(next.step);
      state = next.state;
    }
    rounds.push(steps);
  }
  const loopStart = seen.indexOf(JSON.stringify(state));
  const before = [...opening, ...rounds.slice(0, loopStart).flat()];
  const loop = rounds.slice(loopStart).flat();
  // Pushes can only repeat for as long as stamina keeps up.
  const staminaLoop = loop.some(step => step.isPush) ? loop.map(({ before, isPush }) => ({ before, isPush })) : null;
  if (staminaLoop && !laterStamina && !pushesKeepUp(weapon, staminaLoop)) return null;

  // Steps that do no damage, like powering up, just make the next hit take longer.
  const swings = [];
  let waited = 0;
  for (const step of [...before, ...loop, ...loop]) {
    waited += step.before;
    if (!step.profile) continue;
    swings.push({ ...swingFrom(weapon, step), time: waited });
    waited = 0;
  }
  if (!swings.length) return null;
  const perLoop = loop.filter(step => step.profile).length;
  if (!perLoop) return null;
  const leadIn = countRecoveryAfter(swings).slice(0, swings.length - 2 * perLoop);
  const combo = { label, isCombo: true, leadIn, swings: countRecoveryAfter(swings.slice(-perLoop)) };
  return laterStamina && staminaLoop ? { ...combo, staminaLoop } : combo;
}

/* ---- Mixing lights, heavies, special attacks, blocks and pushes ---- */

const MIX_LENGTH = 5;

// What may come next. A push attack only right after a push, and a block never right before a push (a push already
// starts from a block) or another block.
function canFollow(last, input) {
  if (input === "follow") return last === "push";
  if (last === "block") return input !== "block" && input !== "push";
  return true;
}

// Every order of up to five inputs that isn't the same input over and over, or a shorter order repeated.
// It loops, so its last input has to be able to lead back into its first.
function mixedOrders(inputs) {
  let orders = [[]];
  const all = [];
  const repeatsShorter = order =>
    order.some((_, size) => size && order.length % size === 0 && order.every((input, index) => input === order[index % size]));
  for (let length = 1; length <= MIX_LENGTH; length++) {
    orders = orders.flatMap(order => inputs.filter(input => canFollow(order.at(-1), input)).map(input => [...order, input]));
    all.push(
      ...orders.filter(
        order =>
          new Set(order).size > 1 &&
          order[0] !== "follow" &&
          canFollow(order.at(-1), order[0]) &&
          !repeatsShorter(order),
      ),
    );
  }
  return all;
}

const mixCache = new WeakMap();

// Every mix from each place a fight can start: fresh, with the special on, or after a push attack, sprint attack,
// powered hit or parry.
// Only a Psyker's parries and each class's stamina change them, so the search is shared and only the pushes are
// checked again for each stamina.
function mixesOf(weapon) {
  if (!mixCache.has(weapon)) mixCache.set(weapon, {});
  const cached = mixCache.get(weapon);
  const all = (cached[build.cls === "psyker" ? "psyker" : "others"] ??= findMixes(weapon));
  const { sreg, sdel } = currentClass().base;
  const keepsUp = mix => !mix.staminaLoop || pushesKeepUp(weapon, mix.staminaLoop);
  return (cached[`${build.cls === "psyker"}|${sreg}|${sdel}`] ??= all.map(start => ({ ...start, mixes: start.mixes.filter(keepsUp) })));
}

function findMixes(weapon) {
  const fresh = comboStart(weapon);
  const special = comboStep(weapon, fresh, "special");
  const starts = [{ name: "", state: fresh }];
  starts.push({ name: "Push attack, then ", state: fresh, intro: ["push", "follow"], isOpening: true });
  if (special?.step.powersUp && !weapon.oneSwing) {
    starts.push({ name: "Special on: ", state: special.state, isPowered: true });
    const intro = ["push", "follow"];
    starts.push({ name: "Special on: push attack, then ", state: special.state, isPowered: true, intro, isOpening: true });
  }
  // Sprinting in: the Relic Blade and Blaze Force Greatsword have their own attacks from a sprint (the Relic Blade's
  // heavy is a stab). The sprint windup is only reached by sprinting, so it can start a fight once and never comes back
  // mid-combo: after it the game chains into the normal windups (action_melee_start_sprint in the weapon templates).
  if (weapon.acts.action_melee_start_sprint) {
    const sprinting = { windup: "action_melee_start_sprint", isPowered: false };
    for (const input of ["heavy", "light"]) {
      starts.push({ name: `Sprint ${input}, then `, state: sprinting, intro: [input], isOpening: true });
      if (special?.step.powersUp && !weapon.oneSwing) {
        const powered = { ...sprinting, last: special.state.last, isPowered: true };
        starts.push({ name: `Special on: sprint ${input}, then `, state: powered, isPowered: true, intro: [input], isOpening: true });
      }
    }
  }
  const lightCombo = { label: "Light combo", input: "light_attack" };
  const parry = openWithRiposte(weapon, lightCombo);
  if (parry) starts.push({ name: "Parry riposte, then ", state: parry.after, opener: parry.opener, isOpening: true });
  if (special?.step.powersUp && weapon.oneSwing) {
    for (const input of ["light", "heavy"]) {
      const powered = openWithSpecial(weapon, { label: "", input: `${input}_attack` });
      if (!powered) continue;
      const { opener, after } = powered;
      starts.push({ name: `Powered ${input}, then `, state: after, opener, isPowered: true, isOpening: true });
    }
  }

  const inputs = ["light", "heavy"];
  // One-swing specials you can power up again before every swing can go in the loop too (heavy, special, block...).
  if (special && (!special.step.powersUp || weapon.repower)) inputs.push("special");
  if (weapon.acts.action_block) inputs.push("block");
  if (weapon.push && weapon.acts.action_block?.c.push) inputs.push("push", "follow");
  return starts.map(({ name, state, intro, opener, isPowered, isOpening }) => {
    // After an opener, plain lights or heavies are worth a try too. Parries and powered hits already have those.
    const orders = [...(intro ? [["light"], ["heavy"]] : []), ...mixedOrders(inputs)];
    // Many orders end up as the same swings (a block where nothing needs cancelling, say): keep the shortest.
    const seen = new Set();
    const mixes = [];
    for (const order of orders) {
      const label = name + order.map(input => (input === "follow" ? "push attack" : input)).join(", ");
      const mix = extraCombo(weapon, label[0].toUpperCase() + label.slice(1), order, state, intro, true);
      if (!mix) continue;
      const swingsOf = list => list.map(swing => [swing.action, swing.time, swing.windup, swing.profile?.l, swing.isPowered]);
      const key = JSON.stringify([swingsOf(mix.leadIn), swingsOf(mix.swings)]);
      if (seen.has(key)) continue;
      seen.add(key);
      mixes.push(withCharges(weapon, { ...mix, ...(opener && { opener }), ...(isPowered && { isPowered }) }));
    }
    return { isOpening, mixes };
  });
}

// The best mix from each start. Only those get every perk and blessing tried on them.
// Bare, so it doesn't depend on the build: worked out once for each class, enemy and difficulty.
const bestMixCache = new WeakMap();

function bestMixes(weapon, rival) {
  if (!bestMixCache.has(weapon)) bestMixCache.set(weapon, new Map());
  const cache = bestMixCache.get(weapon);
  const { crit, sreg, sdel } = currentClass().base;
  const key = JSON.stringify([build.cls === "psyker", crit, sreg, sdel, view.perfectParries, rival]);
  if (!cache.has(key)) cache.set(key, findBestMixes(weapon, rival));
  return cache.get(key);
}

const loopKeys = new WeakMap();

function onePerLoop(mixes) {
  const seen = new Set();
  return mixes.filter(mix => {
    if (!loopKeys.has(mix)) {
      const parts = mix.swings.map(swing => [swing.action, swing.time, swing.windup, swing.profile?.l, swing.isPowered, swing.charges].join(","));
      loopKeys.set(mix, parts.map((_, index) => [...parts.slice(index), ...parts.slice(0, index)].join(";")).sort()[0]);
    }
    const key = loopKeys.get(mix);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function findBestMixes(weapon, rival) {
  return mixesOf(weapon)
    .filter(({ isOpening }) => rival.crowd === 1 || !isOpening)
    .map(({ mixes }) => {
      // A horde never stops coming, so a combo has to keep its charges up. Only the part that repeats counts there,
      // so combos that repeat the same swings from a different starting point are the same: one of each is enough.
      const usable = rival.crowd > 1 ? onePerLoop(mixes.filter(mix => !mix.runsOut)) : mixes;
      swingMemo = new Map();
      try {
        const damages = usable.map(mix => damageWith(weapon, mix, rival, []));
        return usable[damages.indexOf(Math.max(...damages))];
      } finally {
        swingMemo = null;
      }
    })
    .filter(Boolean);
}

function swingFrom(weapon, step) {
  if (step.isPowered) return poweredSwing(weapon, step);
  const { name: action, profile, critChance, windup } = step;
  const saw = sawOf(weapon.acts[action], false);
  return { action, profile, critChance, windup, saw, ...stoppingHit(weapon.acts[action], false) };
}

// Bashing or stabbing with a gun.
function gunMelee(weapon) {
  const swingActions = Object.entries(weapon.acts).filter(([, action]) => action.k === "sweep" && action.p.length);
  return swingActions.map(([name, action]) => {
    const windup = Object.values(weapon.acts).flatMap(from => (from.k === "windup" ? Object.values(from.c) : []));
    const held = windup.find(([next]) => next === name)?.[1] || 0;
    const time = held + (realDuration(action.tt) ? action.tt : 1) / action.ts;
    return {
      label: readableName(name),
      kind: "hit",
      swings: [{ action: name, profile: action.p[0], critChance: critOf(action), windup: held, time }],
    };
  });
}

// One clip of the Stakethrower: blessed bolts for as long as a full bar of Faith lasts, then plain ones.
function blessedClip(weapon, attacks) {
  const { cost } = blessingOf(weapon);
  const named = kind => attacks.find(attack => attack.kind === kind && /hip/.test(attack.swings[0].action));
  const [blessed, plain] = [named("special shot"), named("shot")];
  const { pool: faith, rg: regen } = GAME.classes.dauntless.abil[0];
  const seconds = weapon.clip * blessed.swings[0].time;
  const count = Math.min(weapon.clip, Math.floor((faith + regen * seconds) / cost));
  const bolts = Array.from({ length: weapon.clip }, (_, index) => (index < count ? blessed : plain).swings[0]);
  return { ...blessed, label: `${count} blessed bolts, then plain ones`, swings: bolts, blessedBolts: count };
}

function everyAttack(weapon, attacks, rival) {
  if (weapon.slot === "ranged") {
    const shots = blessingOf(weapon)
      ? [...attacks.filter(attack => attack.kind !== "special shot"), blessedClip(weapon, attacks)]
      : attacks;
    return [...shots, ...gunMelee(weapon)];
  }
  // Pushes in a loop only count when stamina keeps up with them (pushesKeepUp).
  const extras = Object.entries(EXTRA_COMBOS)
    .map(([label, inputs]) => extraCombo(weapon, label, inputs));
  extras.push(...bestMixes(weapon, rival));
  const plain = attacks.filter(attack => !attack.isPowered);
  if (rival.crowd > 1) {
    const withBlasts = combo => ({ ...combo, isCharged: true, label: `${combo.label}, blasts when charged` });
    return [...attacks, ...extras, ...(weapon.charge ? plain.map(withBlasts) : [])]
      .filter(Boolean)
      .map(attack => withCharges(weapon, attack))
      .filter(attack => !attack.runsOut);
  }
  const openers = plain.flatMap(combo => [
    openWithSpecial(weapon, combo),
    openWithRiposte(weapon, combo),
    openWithThrow(weapon, combo, rival),
  ]);
  return [...attacks, ...extras, ...openers].filter(Boolean).map(attack => withCharges(weapon, attack));
}

// Attacks this far behind with no perks or blessings never catch up, so they aren't worth trying everything on.
const BARE_WEAPONS = true;
const WORTH_TRYING = 0.6;
const FINALISTS = 3;

const pairsOf = list => list.flatMap((first, index) => list.slice(index + 1).map(second => [first, second]));

// How much of a blessing's full bonus got counted, to show next to its name.
function averageShare(upgrade, fight) {
  if (upgrade.brittleness) return brittlenessShare(upgrade, fight);
  const changing = upgrade.buffs.filter(buff => buff.k !== "on" || NEEDS_STAGGER.test(buff.s));
  const shares = (changing.length ? changing : upgrade.buffs).map(buff => upgradeShare(upgrade, buff, fight));
  return shares.length ? Math.max(...shares) : null;
}

// Picks the best perks, the best blessings to go with them, then the perks again to suit those. Returns { damage, attack, perks, blessings }.
function bestBuildAgainst(weapon, attacks, rival, bareOnly = BARE_WEAPONS) {
  let best = { damage: 0, perks: [], blessings: [] };
  const bare = everyAttack(weapon, attacks, rival).map(attack => ({
    attack,
    damage: damageWith(weapon, attack, rival, []),
  }));
  const bestBare = Math.max(...bare.map(({ damage }) => damage));
  const allPerks = perksFor(weapon.slot).map(upgradeOf);
  const allBlessings = blessingsFor(weapon).map(upgradeOf);
  const bestPair = (attack, options, others, howMany) => {
    const damageOf = upgrades => damageWith(weapon, attack, rival, upgrades);
    const alone = options
      .map(option => ({ option, damage: damageOf([...others, option]) }))
      .sort((a, b) => b.damage - a.damage);
    // Free kills only pay off once something else makes the axe kill in one hit, so always try those.
    const few = alone.filter(({ option }, index) => index < howMany || option.freeKills).map(({ option }) => option);
    return pairsOf(few)
      .map(pair => ({ pair, damage: damageOf([...others, ...pair]) }))
      .reduce((a, b) => (b.damage > a.damage ? b : a), { pair: few, damage: 0 });
  };

  // A quick look at every attack first. The best perks for an armour hardly change between attacks, so pick those once.
  const strongest = bare.find(({ damage }) => damage === bestBare)?.attack;
  if (!strongest) return best;
  // The cheat sheet scores the bare weapon (FR34K, Dec 29 2026): with no perks or blessings, so anything you add on the
  // Build tab can only raise a score.
  if (bareOnly) return { damage: bestBare, attack: strongest, perks: [], blessings: [], shares: [] };
  const usualPerks = bestPair(strongest, allPerks, [], 4).pair;
  const reached = bare
    .filter(({ damage }) => damage >= bestBare * WORTH_TRYING)
    .map(({ attack }) => ({ attack, damage: bestPair(attack, allBlessings, usualPerks, 4).damage }))
    .sort((a, b) => b.damage - a.damage);

  // Then every pair of blessings on the ones that did best, with the perks picked again to suit them.
  for (const { attack } of reached.slice(0, FINALISTS)) {
    const firstPerks = attack === strongest ? usualPerks : bestPair(attack, allPerks, [], 4).pair;
    const blessings = bestPair(attack, allBlessings, firstPerks, Infinity).pair;
    for (const perks of [firstPerks, bestPair(attack, allPerks, blessings, 4).pair]) {
      const damage = damageWith(weapon, attack, rival, [...perks, ...blessings]);
      if (damage > best.damage) best = { damage, attack, perks, blessings };
    }
  }
  if (best.attack) best.shares = best.blessings.map(blessing => averageShare(blessing, fightOf(weapon, best.attack, rival)));
  return best;
}
