// The 1 to 10 weapon scores. These are this calculator's own scale, not the game's.
// Each score is how fast the bare weapon (no perks, blessings or talents, a real maxed roll) kills a Havoc 40 enemy of
// that armour with its best attack or combo (see peak.js), put on fixed bands (SCORE_BANDS), so it never depends on
// how good other weapons are. Bonuses count for as much of the time as they'd really be running (see uptime.js).

// The single-enemy scores and the horde scores (peak.js HORDE_MIXES), the order the cheat sheet shows them in.
const SINGLE_NAMES = ["Unarmoured", "Infested", "Flak", "Maniac", "Carapace", "Unyielding"];
const SCORE_NAMES = ["U", "I", "F", ...SINGLE_NAMES];
const RATING_NAMES = [...SCORE_NAMES, "Mobility"];

// Attacks you'd actually repeat.
function isMainAttack(weapon, attack) {
  if (weapon.slot === "melee") return attack.isCombo;
  if (attack.kind === "hit") return /chain|shoot/.test(attack.label);
  return attack.swings[0].time && attack.kind !== "push" && !/edge|exit/.test(attack.kind);
}

// Sanctification (the "holy" debuff, weapon_buff_templates.lua): one tick a second, each taking a stack off, so 8 stacks
// is 8 ticks. A tick runs at power 2.5% of the enemy's health, at most 200 (see peak.js sanctificationPerSecond).
const HOLY_FROM_BOLT = 8; // crossbow_special_bolt: holy = 8
// Burn shells: 0.45 burn a pellet, at most 6 a shell (shotgun_burninating_special in shotgun_shotshell_templates.lua).
// 18 pellets all landing up close gives the 6.
const BURN_SHELLS = { shotgun_p1_m3: 6 };
// The Dual Shivs' thrown knives poison: 4 stacks a hit, more on weak spots
// (dual_shivs_p1_throwing_knives_poison in weapon_buff_templates.lua).
const SHIV_POISON = { tick: "neurotoxin_interval_buff3", stacks: 4 };

// Every score twice: with every aimed hit on the head, and with every hit on the body ("body:" names, the cheat
// sheet's "Body shots" switch). Both are saved, so the switch flips at once.
function rateWeapon(weapon, roll = cheatSheetRoll) {
  weapon = roll(weapon);
  const main = attacksOf(weapon).filter(attack => isMainAttack(weapon, attack));
  const [dodges, dodgeDistance] = weapon.dodge || [0, 0];
  const peaks = Object.fromEntries(rivals(weapon.slot).map(rival => [rival.name, bestBuildAgainst(weapon, main, rival)]));
  const raw = Object.fromEntries(Object.entries(peaks).map(([name, peak]) => [name, peak.damage]));
  raw.Mobility = weapon.dodge ? (dodges || 1) * (dodgeDistance || 1) : 0;
  return { raw, peaks, score: {} };
}

// slot, class crit and horde toughness -> weapon id -> { raw, peaks, score }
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
  const horde = rivals(slot).flatMap(rival => rival.mix || []).map(({ rival }) => [rival.mass, rival.health]);
  const { crit, sreg, sdel } = currentClass().base;
  // Stamina decides which pushes can go in a melee combo (pushesKeepUp).
  const stamina = slot === "melee" ? [sreg, sdel] : [];
  return JSON.stringify([slot, crit, build.cls === "psyker", horde, slot === "melee" && view.perfectParries, ...stamina]);
}

/* ---- Scores are measured against enemies, not against other weapons ---- */

// The Havoc 40 enemy each single-enemy score is measured on: the toughest every-mission non-boss whose HEAD is that
// armour, by Havoc 40 health (FR34K, Dec 30 2026), or whose TORSO is, for body shots. Situational ones are left out:
// the Scab Radio Operator (Psykhanium only), Dreg Ritualist (one mission event), Poxwalker Spewer (a Havoc
// circumstance), mutator copies, captains and bosses. Ties go to the one you fight with a weapon: the Pox Hound, not the
// Poxburster, which blows up. tests.js checks every pick.
const SCORE_TARGETS = {
  heads: {
    Unarmoured: "cultist_gunner",
    Infested: "chaos_hound",
    Flak: "renegade_berzerker",
    Maniac: "cultist_mutant",
    Carapace: "chaos_ogryn_executor",
    Unyielding: "chaos_ogryn_bulwark",
  },
  bodies: {
    Unarmoured: "cultist_grenadier",
    Infested: "chaos_hound",
    Flak: "chaos_ogryn_gunner",
    Maniac: "cultist_mutant",
    Carapace: "chaos_ogryn_executor",
    Unyielding: "chaos_ogryn_bulwark",
  },
};
const SITUATIONAL = ["renegade_radio_operator", "cultist_ritualist", "chaos_poxwalker_spewer"];

const shotsOf = name => (name.startsWith("body:") ? "bodies" : "heads");
const plainName = name => name.replace(/^body:/, "");
const isHordeScore = name => HORDE_NAMES.includes(plainName(name));
const targetOf = name => SCORE_TARGETS[shotsOf(name)][plainName(name)];

// Havoc 40 health from the game's breed data (survival.js enemyHealth). Not healthNow: the damage page's "spawned as a
// specialist" switch mustn't change the cheat sheet.
const targetHealthCache = {};
const scoreTargetHealth = id => (targetHealthCache[id] ??= onDifficulty(SCORED_ON, () => enemyHealth(enemiesById[id])));

// How fast a weapon kills, as kills a second. A horde score is already kills a second (peak.js mixKills): damage a
// second over each enemy's health, so it runs a little high, since a hit that only finishes an enemy off still counts in
// full. For one tough enemy it is 1 / seconds to kill it.
function killSpeeds(raw) {
  const speeds = {};
  for (const shots of SHOT_MODES) {
    for (const name of SCORE_NAMES) {
      const key = shots === "bodies" ? bodyName(name) : name;
      const value = raw[key];
      speeds[key] = !(value > 0) ? 0 : isHordeScore(name) ? value : value / scoreTargetHealth(targetOf(key));
    }
  }
  return speeds;
}

// Fixed bands, set Dec 30 2026 from the 3.0 bare weapons with the U/I/F hordes and the six single enemies, heads and
// bodies each from their own spread, by the same rule as before: 10 at 0.95 x the 5th-best time, 1 where the middle
// weapon lands on 5.5, then x 1.07 (for hordes the same in seconds per kill). [what scores 10, what scores 1]. Hordes in
// enemies killed a second, the rest in seconds to kill one, Mobility in dodges x distance. Duelling Swords, Meltaguns and
// Latrine Shovels don't help set them. They are never worked out again from the weapons, so a new or meta weapon can't
// push anyone else's score down.
const SCORE_BANDS = {
  melee: {
    U: [2.2, 0.67],
    "body:U": [2.2, 0.75],
    I: [2.3, 0.7],
    "body:I": [1.8, 0.6],
    F: [2.5, 0.75],
    "body:F": [1.8, 0.51],
    Unarmoured: [1.6, 4.9],
    "body:Unarmoured": [0.97, 2.8],
    Infested: [0.57, 1.7],
    "body:Infested": [0.87, 2.9],
    Flak: [3.3, 8.9],
    "body:Flak": [8.5, 22],
    Maniac: [2, 5.3],
    "body:Maniac": [2.7, 11],
    Carapace: [14, 33],
    "body:Carapace": [20, 59],
    Unyielding: [4.9, 20],
    "body:Unyielding": [7.5, 29],
    Mobility: [5.4, 2.3],
  },
  ranged: {
    U: [5.7, 0.94],
    "body:U": [6.2, 0.64],
    I: [5.1, 0.93],
    "body:I": [4.5, 0.47],
    F: [6, 1.1],
    "body:F": [4, 0.56],
    Unarmoured: [1, 2.6],
    "body:Unarmoured": [0.99, 3.7],
    Infested: [1, 2.9],
    "body:Infested": [1.4, 6],
    Flak: [2.2, 6.4],
    "body:Flak": [5.6, 15],
    Maniac: [3.2, 7.6],
    "body:Maniac": [4.7, 13],
    Carapace: [15, 100],
    "body:Carapace": [20, 190],
    Unyielding: [4.4, 11],
    "body:Unyielding": [6.5, 14],
    Mobility: [3.7, 2],
  },
};
const isTimed = name => !isHordeScore(name) && name !== "Mobility";

// A score with no rounding, on a log scale: each step is the same ratio faster. It can go past 10 or under 1.
function bandScore(slot, name, speed) {
  if (!(speed > 0)) return -Infinity;
  const [top, bottom] = SCORE_BANDS[slot][name];
  const [best, worst] = isTimed(name) ? [1 / top, 1 / bottom] : [top, bottom];
  return 1 + (9 * Math.log(speed / worst)) / Math.log(best / worst);
}

// The 1 to 10 scores for one weapon, from its own damage only, heads and "body:" both. With canPass10 (the Build tab's
// With build) a score can go past 10, but never under 1.
function scoresFrom(slot, raw, canPass10 = false) {
  const speeds = { ...killSpeeds(raw), Mobility: raw.Mobility };
  const limit = value => Math.max(1, canPass10 ? value : Math.min(10, value));
  const exact = Object.fromEntries(
    Object.entries(speeds).filter(([name]) => SCORE_BANDS[slot][name]).map(([name, speed]) => [name, limit(bandScore(slot, name, speed))]),
  );
  const score = Object.fromEntries(Object.entries(exact).map(([name, value]) => [name, Math.round(value)]));
  return { score, exact };
}

// Which set the page shows: the "Body shots" switch picks the body: scores. Mobility is the same either way.
const shownScore = name => (view.bodyShots && name !== "Mobility" ? bodyName(name) : name);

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
  for (const rating of Object.values(ratings)) rating.score = scoresFrom(slot, rating.raw).score;
  return ratings;
}

