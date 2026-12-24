// The 1 to 10 weapon scores. These are this calculator's own ranking, not the game's.
// Weapons are compared bare: 80% stats, no talents, no blessings.

const RATING_NAMES = ["Horde", "Carapace", "Flak", "Boss", "Mobility"];

const HORDE_SIZE = 8;
const HAVOC_40_HORDE_MASS = 4.05;

const weaponRatings = {}; // weapon id -> { raw, score, burst }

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

function rateWeapon(weapon) {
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
      Horde: best(INFESTED, HORDE_SIZE, HAVOC_40_HORDE_MASS),
      Carapace: best(CARAPACE),
      Flak: best(FLAK),
      Boss: best(UNYIELDING),
      Mobility: weapon.dodge ? (dodges || 1) * (dodgeDistance || 1) : 0,
    },
    score: {},
    burst: Math.max(0, ...burstHits),
  };
}

for (const weapon of GAME.weapons) weaponRatings[weapon.id] = rateWeapon(weapon);

// A score is the weapon's place among every weapon of its slot, stretched to 1 to 10.
for (const slot of ["melee", "ranged"]) {
  const ratings = GAME.weapons.filter(weapon => weapon.slot === slot).map(weapon => weaponRatings[weapon.id]);
  for (const name of RATING_NAMES) {
    const ranked = ratings.map(rating => rating.raw[name]).sort((a, b) => a - b);
    for (const rating of ratings) {
      const place = ranked.findIndex(value => value >= rating.raw[name] - 1e-9);
      rating.score[name] = 1 + Math.round((9 * place) / (ranked.length - 1));
    }
  }
}
