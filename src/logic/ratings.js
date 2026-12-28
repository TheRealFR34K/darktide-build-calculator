// The 1 to 10 weapon scores. These are this calculator's own ranking, not the game's.
// Each score is the weapon built for exactly that armour (see peak.js), with 80% stats and no talents.
// Bonuses count for as much of the time as they'd really be running (see uptime.js).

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
  return /rev finish|rev tick|powered|stick/.test(attack.kind || "") || /special/i.test(attack.label);
}

function rateWeapon(weapon) {
  const attacks = attacksOf(weapon);
  const main = attacks.filter(attack => isMainAttack(weapon, attack));

  const burstHits = attacks
    .filter(attack => isBurstAttack(weapon, attack))
    .flatMap(attack => attack.swings.map(swing => hitDamage(swing.profile, 1, CARAPACE, {})));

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
  return JSON.stringify([slot, currentClass().base.crit, build.cls === "psyker", horde, slot === "melee" && view.perfectParries]);
}

// Flak is mostly elites, but Scab and Dreg Bruisers come in hordes, and Moebian 21st puts armour on every Groaner and Poxwalker.
// So hordes count for a quarter of the score. How much each enemy counts is a guess.
const FLAK_PARTS = { "Flak elite": 7, Vanguard: 2, "Scab horde": 1, "Dreg horde": 1, "Groaner horde": 1 };

// A Scab Vanguard is Flak behind a Carapace shield with its own health (renegade_vanguard_shield_template.lua).
const VANGUARD_SHIELD = 700 / (700 + 1675);

// Each part is compared with the best weapon at it, because damage in one opening and damage per second don't add up.
function flakBlend(raw, ratings) {
  const shares = Object.values(FLAK_PARTS).reduce((total, share) => total + share);
  return Object.entries(FLAK_PARTS).reduce((total, [part, share]) => {
    const against = name => raw[name] / Math.max(...ratings.map(rating => rating.raw[name]));
    const amount =
      part === "Vanguard"
        ? VANGUARD_SHIELD * against("Carapace") + (1 - VANGUARD_SHIELD) * against("Flak elite")
        : against(part);
    return total + (share / shares) * amount;
  }, 0);
}

function rateEveryWeapon(slot) {
  const weapons = GAME.weapons.filter(weapon => weapon.slot === slot);
  const ratings = Object.fromEntries(weapons.map(weapon => [weapon.id, rateWeapon(weapon)]));
  const all = Object.values(ratings);
  for (const { raw } of all) raw["Flak elite"] = raw.Flak;
  for (const { raw } of all) raw.Flak = flakBlend(raw, all);
  for (const name of RATING_NAMES) scoreAgainstBest(all, name);
  return ratings;
}

// 10 is the best there is, or within 5% of it. 5 is about half as good as the best.
function scoreAgainstBest(ratings, name, rivals = ratings) {
  const best = Math.max(...rivals.map(rating => rating.raw[name]));
  for (const rating of ratings) {
    rating.score[name] = Math.min(10, Math.max(1, Math.round((10 * rating.raw[name]) / best)));
  }
}

/* ---- Ignoring the meta: these win so much that they drag everyone else's scores down ---- */

const META_FAMILIES = { melee: "Duelling Sword", ranged: "Meltagun" };
const isMeta = weapon => weapon.family === META_FAMILIES[weapon.slot];

const withoutMetaCache = new WeakMap();

// The same ratings, scored against the best weapon that isn't meta.
function scoredWithoutMeta(ratings) {
  if (!withoutMetaCache.has(ratings)) {
    const copies = Object.fromEntries(
      Object.entries(ratings).map(([id, rating]) => [id, { ...rating, raw: { ...rating.raw }, score: {} }]),
    );
    const others = Object.keys(copies).filter(id => !isMeta(baseWeapons[id]));
    const fair = others.map(id => copies[id]);
    for (const { raw } of Object.values(copies)) raw.Flak = flakBlend(raw, fair);
    for (const name of RATING_NAMES) {
      scoreAgainstBest(Object.values(copies), name, fair);
    }
    withoutMetaCache.set(ratings, copies);
  }
  return withoutMetaCache.get(ratings);
}
