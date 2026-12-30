// The 1 to 10 weapon scores. These are this calculator's own scale, not the game's.
// Each score is how fast the bare weapon (no perks, blessings or talents, a real maxed roll) kills a Havoc 40 enemy of
// that armour with its best attack or combo (see peak.js), put on fixed bands (SCORE_BANDS), so it never depends on
// how good other weapons are. Bonuses count for as much of the time as they'd really be running (see uptime.js).

const RATING_NAMES = ["Unarmoured", "Infested", "Flak", "Maniac", "Carapace", "Unyielding", "Mobility"];

// Attacks you'd actually repeat. Powered, revved and folded attacks show up in "burst" instead.
function isMainAttack(weapon, attack) {
  if (weapon.slot === "melee") return attack.isCombo;
  if (attack.kind === "hit") return /chain|shoot/.test(attack.label);
  return attack.swings[0].time && attack.kind !== "push" && !/edge|exit/.test(attack.kind);
}

function isBurstAttack(weapon, attack) {
  if (attack.isPowered) return true;
  if (weapon.slot !== "melee" || attack.kind === "push") return false;
  return /rev finish|rev tick|powered|stick/.test(attack.kind || "") || /special|blast/i.test(attack.label);
}

// A gun's burst: one full clip into a Havoc 40 Crusher (Carapace all over), no perks, blessings or crits.
// Guns with a special shot (the Stakethrower's blessed bolt, a shotgun's special shell) open the clip with one of
// those, and the rest of the clip is plain shots.
const shotDamage = (weapon, attack) =>
  attack.swings.reduce(
    (total, swing) => total + swingResult(weapon, attack, swing, {}, CARAPACE, { critShare: 0 }).damage,
    0,
  );

function clipIntoCarapace(weapon, attack, special) {
  const [first] = attack.swings;
  const { ammo, peril } = weapon.acts[first.action];
  if (!peril && (!weapon.clip || !ammo)) return 0;
  const perShot = shotDamage(weapon, attack);
  // Staffs have no clip: a Psyker with no build casts from 0 to 100% Peril, the same count as the damage per second uses.
  const shots = peril
    ? Math.ceil(1 / perilPerCast(weapon, first, {}) - 1e-6)
    : Math.ceil(clipSize(weapon, {}) / ammo - 1e-6);
  if (special && shots > 1)
    return shotDamage(weapon, special) + builtInDot(weapon, special, 1) + perShot * (shots - 1) + builtInDot(weapon, attack, shots - 1);
  return perShot * shots + builtInDot(weapon, attack, shots);
}

// What a weapon's own poison or fire does to a Carapace body once the hits stop, left to run out.
// Only what's built into the weapon: blessings and talents don't count here.
const KNIVES_THROWN = 3;
// Sanctification (the "holy" debuff, weapon_buff_templates.lua): one tick a second, each taking a stack off, so 8 stacks
// is 8 ticks. A tick runs at power 2.5% of the enemy's health, at most 200, and every armour takes all of it.
// Below power 200 the game's damage is power x 500 / 500 (damage_profile.lua), so a tick does its power in damage.
// It depends on health, so it's measured on a Havoc 40 Crusher. Like every burst, the Crusher never dies and keeps its
// full health, so every tick lands at full strength until the stacks run out.
const HOLY_FROM_BOLT = 8; // crossbow_special_bolt: holy = 8
function sanctification(stacks) {
  const health = healthNow(enemiesById.chaos_ogryn_executor);
  return stacks * Math.min(200, health * 0.025) * multiplier({}, "burning_damage");
}
// Burn shells: 0.45 burn a pellet, at most 6 a shell (shotgun_burninating_special in shotgun_shotshell_templates.lua).
// 18 pellets all landing up close gives the 6.
const BURN_SHELLS = { shotgun_p1_m3: 6 };
// The Dual Shivs' thrown knives poison: 4 stacks a hit, more on weak spots and crits, which the burst doesn't count
// (dual_shivs_p1_throwing_knives_poison in weapon_buff_templates.lua).
const SHIV_POISON = { tick: "neurotoxin_interval_buff3", stacks: 4 };

function builtInDot(weapon, attack, hits) {
  let found = null;
  if (weapon.id.startsWith("dual_shivs") && attack.kind === "throw") {
    const tick = GAME.ticks.find(option => option.id === SHIV_POISON.tick);
    found = { tick, stacks: Math.min(tick.m, SHIV_POISON.stacks * hits) };
  } else if (attack.kind === "special shot" && weapon.id.startsWith("crossbow")) {
    return sanctification(HOLY_FROM_BOLT);
  } else if (weapon.id.startsWith("phosphor") && hits > 0) {
    found = { tick: GAME.ticks.find(option => option.id === "phosphor_burn"), stacks: 1 };
  } else if (attack.kind === "special shell" && BURN_SHELLS[weapon.id]) {
    found = { tick: GAME.ticks.find(option => option.id === "flamer_assault"), stacks: BURN_SHELLS[weapon.id] };
  } else if (weapon.poison) {
    const tick = GAME.ticks.find(option => option.id === weapon.poison.tick);
    const perHit = isPoisonMode(attack) ? weapon.poison.specialStacks : weapon.poison.stacks;
    found = { tick, stacks: Math.min(tick.m, perHit * hits) };
  } else if (attack.kind === "flame") {
    found = ownFire(weapon);
  } else if (weapon.charge && weapon.slot === "melee") {
    const tick = fireOf(weapon);
    found = { tick, stacks: Math.min(weapon.charge.most, weapon.charge.stacks * hits) };
  }
  if (!found || !found.tick || !found.stacks) return 0;
  return wholeTickDamage(found.tick, found.stacks, CARAPACE, {}).total;
}

function rateWeapon(weapon, roll = cheatSheetRoll) {
  weapon = roll(weapon);
  const attacks = attacksOf(weapon);
  const main = attacks.filter(attack => isMainAttack(weapon, attack));

  const burstHits =
    weapon.slot === "melee"
      ? attacks
          .filter(attack => isBurstAttack(weapon, attack))
          .flatMap(attack =>
            attack.swings.map(swing => {
              // Thrown knives: three throws at the one target, then their poison runs out.
              const hits = attack.kind === "throw" ? KNIVES_THROWN : 1;
              return hits * hitDamage(swing.profile, 1, CARAPACE, {}) + builtInDot(weapon, attack, hits);
            }),
          )
      : main
          .filter(attack => !/^special/.test(attack.kind))
          .map(attack => clipIntoCarapace(weapon, attack, main.find(other => /^special/.test(other.kind) && other.label.startsWith(attack.label))));

  const [dodges, dodgeDistance] = weapon.dodge || [0, 0];
  const peaks = Object.fromEntries(rivals().map(rival => [rival.name, bestBuildAgainst(weapon, main, rival)]));
  const raw = Object.fromEntries(Object.entries(peaks).map(([name, peak]) => [name, peak.damage]));
  raw.Mobility = weapon.dodge ? (dodges || 1) * (dodgeDistance || 1) : 0;
  return {
    raw,
    peaks,
    score: {},
    burst: Math.max(0, ...burstHits),
  };
}

// slot, class crit and horde toughness -> weapon id -> { raw, peaks, score, burst }
// Starts with the scores tests/make-ratings.js saved, so they show at once instead of being worked out on every visit.
const ratingCache = { ...SAVED_RATINGS };

// Every score is on Havoc 40, whatever difficulty you picked: on easy ones hordes fall over to anything, so half the
// weapons look great.
const SCORED_ON = "h40";

// The modifiers picked on the mode tabs are left out too, so scores stay the same whatever is picked there.
function onDifficulty(id, run) {
  const picked = build.diff;
  const wasPaused = modesPaused;
  build.diff = id;
  modesPaused = true;
  try {
    return run();
  } finally {
    build.diff = picked;
    modesPaused = wasPaused;
  }
}

// Every melee or ranged weapon's scores for your class, on the current difficulty.
function weaponRatings(slot) {
  return (ratingCache[ratingKey(slot)] ??= rateEveryWeapon(slot));
}

const areRatingsReady = slot => !!ratingCache[ratingKey(slot)];

function ratingKey(slot) {
  const horde = rivals().map(rival => [rival.mass, rival.health]);
  const { crit, sreg, sdel } = currentClass().base;
  // Stamina decides which pushes can go in a melee combo (pushesKeepUp).
  const stamina = slot === "melee" ? [sreg, sdel] : [];
  return JSON.stringify([slot, crit, build.cls === "psyker", horde, slot === "melee" && view.perfectParries, ...stamina]);
}

// Flak is mostly elites, but Scab and Dreg Bruisers come in hordes, and Moebian 21st puts armour on every Groaner and Poxwalker.
// So it is half one tough enemy, half hordes (FR34K, Dec 29 2026). How the halves split between enemies is a guess.
const FLAK_PARTS = { "Flak elite": 7, Vanguard: 2, "Scab horde": 3, "Dreg horde": 3, "Groaner horde": 3 }; // half one tough enemy, half hordes

/* ---- Scores are measured against enemies, not against other weapons ---- */

// The Havoc 40 enemy each score is measured on. Hordes are a pack of HORDE_SIZE of them (peak.js rivals); the rest are one.
const SCORE_TARGETS = {
  Unarmoured: "chaos_newly_infected",
  Infested: "chaos_poxwalker",
  "Groaner horde": "chaos_armored_infected",
  "Scab horde": "renegade_melee",
  "Dreg horde": "cultist_melee",
  "Flak elite": "renegade_berzerker",
  Vanguard: "renegade_vanguard",
  Maniac: "cultist_berzerker",
  Carapace: "chaos_ogryn_executor",
  Unyielding: "chaos_plague_ogryn",
};
const HORDE_PARTS = ["Unarmoured", "Infested", "Groaner horde", "Scab horde", "Dreg horde"];

// A Scab Vanguard is Flak behind a Carapace shield with its own health (renegade_vanguard_shield_template.lua): you break
// the shield at your Carapace speed, then kill it at your Flak elite speed.
const VANGUARD_SHIELD_HEALTH = 700;

// Havoc 40 health from the game's breed data (survival.js enemyHealth). Not healthNow: the damage page's "spawned as a
// specialist" switch mustn't change the cheat sheet.
const targetHealthCache = {};
const scoreTargetHealth = name =>
  (targetHealthCache[name] ??= onDifficulty(SCORED_ON, () => enemyHealth(enemiesById[SCORE_TARGETS[name]])));

// How fast a weapon kills, as kills a second. For hordes that is damage a second over one enemy's health: each hit's
// damage past the health it hits is already left out (attacks.js swingResult), but a hit that only finishes an enemy off
// still counts in full, so it runs a little high. For one tough enemy it is 1 / seconds to kill it.
function killSpeeds(raw) {
  const speeds = {};
  for (const name of Object.keys(SCORE_TARGETS)) {
    if (name === "Vanguard") continue;
    const damage = name === "Flak elite" ? raw["Flak elite"] ?? raw.Flak : raw[name];
    speeds[name] = damage > 0 ? damage / scoreTargetHealth(name) : 0;
  }
  const flak = raw["Flak elite"] ?? raw.Flak;
  speeds.Vanguard =
    raw.Carapace > 0 && flak > 0 ? 1 / (VANGUARD_SHIELD_HEALTH / raw.Carapace + scoreTargetHealth("Vanguard") / flak) : 0;
  return speeds;
}

// Fixed bands, set Dec 30 2026 from the 2.2 bare spreads: [what scores 10, what scores 1]. Hordes in enemies killed a
// second, the rest in seconds to kill one, Mobility in dodges x distance. They were picked so that about the top 5% of
// weapons that aren't Duelling Swords, Meltaguns or Latrine Shovels get a 10 and the middle one gets about 5 or 6. They
// are never worked out again from the weapons, so a new or meta weapon can't push anyone else's score down.
const SCORE_BANDS = {
  melee: {
    Unarmoured: [3.3, 1.1],
    Infested: [2.7, 0.75],
    "Groaner horde": [1.5, 0.47],
    "Scab horde": [1.6, 0.5],
    "Dreg horde": [2.2, 0.58],
    "Flak elite": [3.9, 9.9],
    Vanguard: [2.7, 7.6],
    Maniac: [3, 8.3],
    Carapace: [15, 40],
    Unyielding: [75, 290],
    Mobility: [5.4, 2.3],
  },
  ranged: {
    Unarmoured: [8.6, 0.8],
    Infested: [5.5, 0.77],
    "Groaner horde": [3.8, 0.57],
    "Scab horde": [3.8, 0.58],
    "Dreg horde": [6.3, 0.63],
    "Flak elite": [2.3, 7],
    Vanguard: [2.5, 11],
    Maniac: [1.7, 4.2],
    Carapace: [15, 110],
    Unyielding: [64, 160],
    Mobility: [3.7, 2],
  },
};
const isTimed = name => !HORDE_PARTS.includes(name) && name !== "Mobility";

// A score with no rounding, on a log scale: each step is the same ratio faster. It can go past 10 or under 1.
function bandScore(slot, name, speed) {
  if (!(speed > 0)) return -Infinity;
  const [top, bottom] = SCORE_BANDS[slot][name];
  const [best, worst] = isTimed(name) ? [1 / top, 1 / bottom] : [top, bottom];
  return 1 + (9 * Math.log(speed / worst)) / Math.log(best / worst);
}

// The 1 to 10 scores for one weapon, from its own damage only. With canPass10 (the Build tab's With build) a score can
// go past 10, but never under 1.
function scoresFrom(slot, raw, canPass10 = false) {
  const speeds = { ...killSpeeds(raw), Mobility: raw.Mobility };
  const limit = value => Math.max(1, canPass10 ? value : Math.min(10, value));
  const exact = Object.fromEntries(Object.entries(speeds).map(([name, speed]) => [name, limit(bandScore(slot, name, speed))]));
  const shares = Object.values(FLAK_PARTS).reduce((total, share) => total + share);
  exact.Flak = Object.entries(FLAK_PARTS).reduce((total, [part, share]) => total + (share / shares) * exact[part], 0);
  const score = Object.fromEntries(RATING_NAMES.map(name => [name, Math.round(exact[name])]));
  return { score, exact };
}

// The number behind a score, for people: "3.5 s" to kill one, "1.8/s" for a horde.
function killText(name, speed) {
  if (!(speed > 0)) return "–";
  if (!isTimed(name)) return `${speed.toFixed(1)} kills/s`;
  const seconds = 1 / speed;
  return seconds < 10 ? `${seconds.toFixed(1)} s` : `${whole(seconds)} s`;
}

function rateEveryWeapon(slot) {
  const weapons = GAME.weapons.filter(weapon => weapon.slot === slot);
  const ratings = Object.fromEntries(weapons.map(weapon => [weapon.id, rateWeapon(weapon)]));
  for (const rating of Object.values(ratings)) {
    rating.raw["Flak elite"] = rating.raw.Flak;
    const { score, exact } = scoresFrom(slot, rating.raw);
    rating.score = score;
    rating.raw.Flak = exact.Flak; // the Flak blend, unrounded, so ties sort by it
  }
  return ratings;
}

/* ---- The meta: shown or hidden, never used to score anyone else ---- */

const META_FAMILIES = { melee: "Duelling Sword", ranged: "Meltagun" };
const isMeta = weapon => weapon.family === META_FAMILIES[weapon.slot];
