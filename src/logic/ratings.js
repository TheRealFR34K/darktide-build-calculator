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

const ratingCache = {}; // slot, class crit and horde toughness -> weapon id -> { raw, peaks, score, burst }

// Every melee or ranged weapon's scores for your class, on the difficulty you picked.
function weaponRatings(slot) {
  return (ratingCache[ratingKey(slot)] ??= rateEveryWeapon(slot));
}

const areRatingsReady = slot => !!ratingCache[ratingKey(slot)];

function ratingKey(slot) {
  const horde = rivals().map(rival => [rival.mass, rival.health]);
  return JSON.stringify([slot, currentClass().base.crit, build.cls === "psyker", horde, slot === "melee" && view.perfectParries]);
}

function rateEveryWeapon(slot) {
  const weapons = GAME.weapons.filter(weapon => weapon.slot === slot);
  const ratings = Object.fromEntries(weapons.map(weapon => [weapon.id, rateWeapon(weapon)]));
  for (const name of RATING_NAMES) scoreAgainstBest(Object.values(ratings), name);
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
    const copies = Object.fromEntries(Object.entries(ratings).map(([id, rating]) => [id, { ...rating, score: {} }]));
    const others = Object.keys(copies).filter(id => !isMeta(baseWeapons[id]));
    for (const name of RATING_NAMES) {
      scoreAgainstBest(
        Object.values(copies),
        name,
        others.map(id => copies[id]),
      );
    }
    withoutMetaCache.set(ratings, copies);
  }
  return withoutMetaCache.get(ratings);
}
