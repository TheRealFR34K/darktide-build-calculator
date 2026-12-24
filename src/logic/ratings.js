// The 1 to 10 weapon scores. These are this calculator's own ranking, not the game's.
// Weapons are compared bare: 80% stats, no talents, no blessings.

const RATING_NAMES = ["Unarmoured", "Infested", "Flak", "Maniac", "Carapace", "Unyielding", "Mobility"];

// Hordes are Unarmoured or Infested, so those two are scored against a crowd.
// High Havoc ranks make hordes soak up more cleave, which changes who's best.
const HORDE_SIZE = 8;
const GROANER = "chaos_newly_infected";
const POXWALKER = "chaos_poxwalker";

// Attacks you'd actually repeat. Powered, revved and folded attacks show up in "burst" instead.
function isMainAttack(weapon, attack) {
  if (weapon.slot === "melee") return attack.isCombo && !attack.isPowered;
  if (attack.kind === "hit") return /chain|shoot/.test(attack.label);
  return attack.swings[0].time && attack.kind !== "push" && !/edge|exit/.test(attack.kind);
}

function isBurstAttack(weapon, attack) {
  if (attack.isPowered) return true;
  if (weapon.slot !== "melee" || attack.kind === "push") return false;
  return /rev finish|rev tick|powered|stick/.test(attack.kind || "") || /special/i.test(attack.label);
}

function rateWeapon(weapon, masses) {
  const attacks = attacksOf(weapon);
  const main = attacks.filter(attack => isMainAttack(weapon, attack));
  const best = (armour, crowd, mass) =>
    Math.max(0, ...main.map(attack => damagePerSecond(weapon, attack, {}, armour, {}, crowd, mass) || 0));

  const burstHits = attacks
    .filter(attack => isBurstAttack(weapon, attack))
    .flatMap(attack => attack.swings.map(swing => hitDamage(swing.profile, 1, CARAPACE, {})));

  const [dodges, dodgeDistance] = weapon.dodge || [0, 0];
  return {
    raw: {
      Unarmoured: best(UNARMOURED, HORDE_SIZE, masses.groaner),
      Infested: best(INFESTED, HORDE_SIZE, masses.poxwalker),
      Flak: best(FLAK),
      Unyielding: best(UNYIELDING),
      Maniac: best(MANIAC),
      Carapace: best(CARAPACE),
      Mobility: weapon.dodge ? (dodges || 1) * (dodgeDistance || 1) : 0,
    },
    score: {},
    burst: Math.max(0, ...burstHits),
  };
}

const ratingCache = {}; // horde thickness -> weapon id -> { raw, score, burst }

// Every weapon's scores on the difficulty you picked.
function weaponRatings() {
  const masses = { groaner: enemyMass(enemiesById[GROANER]), poxwalker: enemyMass(enemiesById[POXWALKER]) };
  return (ratingCache[JSON.stringify(masses)] ??= rateEveryWeapon(masses));
}

function rateEveryWeapon(masses) {
  const ratings = {};
  for (const weapon of GAME.weapons) ratings[weapon.id] = rateWeapon(weapon, masses);
  for (const slot of ["melee", "ranged"]) {
    const sameSlot = GAME.weapons.filter(weapon => weapon.slot === slot).map(weapon => ratings[weapon.id]);
    for (const name of RATING_NAMES) scoreByPlace(sameSlot, name);
  }
  return ratings;
}

// A score is the weapon's place among every weapon of its slot, stretched to 1 to 10.
function scoreByPlace(ratings, name) {
  const ranked = ratings.map(rating => rating.raw[name]).sort((a, b) => a - b);
  for (const rating of ratings) {
    const place = ranked.findIndex(value => value >= rating.raw[name] - 1e-9);
    rating.score[name] = 1 + Math.round((9 * place) / (ranked.length - 1));
  }
}
