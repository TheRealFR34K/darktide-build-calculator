// Tidies up the game data and builds the lookup tables everything else uses.
// The short field names in GAME are explained in docs/data-format.md.

// Empty Lua tables are exported as {} even when they should be lists.
const asList = value => (Array.isArray(value) ? value : []);

for (const weapon of GAME.weapons) {
  for (const action of Object.values(weapon.acts)) {
    action.p = asList(action.p);
    action.c = action.c || {};
  }
}

for (const classData of Object.values(GAME.classes)) {
  for (const tree of [classData, classData.stim]) {
    if (!tree) continue;
    for (const node of tree.nodes) {
      node.par = asList(node.par);
      node.ch = asList(node.ch);
      node.b = asList(node.b);
    }
  }
}

for (const blessings of Object.values(GAME.fams)) {
  for (const blessing of blessings) blessing.b = asList(blessing.b);
}
for (const perk of GAME.perks) perk.b = asList(perk.b);
for (const enemy of GAME.breeds) enemy.tg = asList(enemy.tg);

const CLASS_IDS = ["veteran", "zealot", "psyker", "ogryn", "adamant", "broker", "cryptic", "dauntless"];

// Armour types, in the order damage profiles list them.
const ARMOUR_IDS = ["unarmored", "armored", "resistant", "berserker", "super_armor", "disgustingly_resilient"];
const ARMOUR_NAMES = ["Unarmoured", "Flak", "Unyielding", "Maniac", "Carapace", "Infested"];
const [UNARMOURED, FLAK, UNYIELDING, MANIAC, CARAPACE, INFESTED] = ARMOUR_IDS.keys();

const enemiesById = Object.fromEntries(GAME.breeds.map(enemy => [enemy.id, enemy]));

// Enemies you can pick on the "Damage I deal" page, as [id, name].
// Some enemies have a second version for special mission conditions. It's only listed if it's actually different.
const targetEnemies = GAME.breeds
  .filter(enemy => enemy.n && !enemy.tg.includes("companion") && !/valkyrie/.test(enemy.id))
  .filter((enemy, _, list) => {
    if (!enemy.id.includes("mutator")) return true;
    const isSame = other => other.n === enemy.n && other.a === enemy.a && String(other.hp) === String(enemy.hp);
    return !list.some(other => !other.id.includes("mutator") && isSame(other));
  })
  .map((enemy, _, list) => {
    const hasTwin = enemy.id.includes("mutator") && list.some(other => other !== enemy && other.n === enemy.n);
    return [enemy.id, enemy.n + (hasTwin ? " (special condition)" : "")];
  })
  .sort(([, a], [, b]) => a.localeCompare(b));

// "ch" is the challenge rating, which picks the column in the game's per-difficulty tables.
const DIFFICULTIES = [
  { id: "d0", n: "Uprising", ch: 2 },
  { id: "d1", n: "Malice", ch: 3 },
  { id: "d2", n: "Heresy", ch: 4 },
  { id: "d3", n: "Damnation", ch: 5 },
  { id: "d4", n: "Auric", ch: 5 },
  { id: "d6", n: "Heresy Maelstrom", ch: 4, maelstrom: true },
  { id: "d5", n: "Auric Maelstrom", ch: 5, maelstrom: true },
  ...GAME.havoc.map(rank => ({ id: "h" + rank.r, n: "Havoc " + rank.r, ...rank })),
];

const CURIOS = {
  t17: { name: "+17% Toughness", stat: "toughness_bonus", value: 0.17 },
  t16: { name: "+16% Toughness", stat: "toughness_bonus", value: 0.16 },
  t15: { name: "+15% Toughness", stat: "toughness_bonus", value: 0.15 },
  s3: { name: "+3 Stamina", stat: "stamina_modifier", value: 3 },
  h19: { name: "+19% Health", stat: "max_health_modifier", value: 0.19 },
  h21: { name: "+21% Health", stat: "max_health_modifier", value: 0.21 },
  w1: { name: "+1 Wound", stat: "extra_max_amount_of_wounds", value: 1 },
};

// Picks the entry for a challenge rating from a per-difficulty list. Short lists repeat their last value.
const forChallenge = (list, challenge) => list[Math.min(challenge, list.length) - 1];

const weaponName = weapon => `${weapon.pattern || ""} ${weapon.mark || ""} ${weapon.family}`.trim();

const weaponsFor = (slot, classId) =>
  GAME.weapons
    .filter(weapon => weapon.slot === slot && weapon.cls.includes(classId))
    .sort((a, b) => (a.family + a.mark).localeCompare(b.family + b.mark));

const blessingsFor = weapon => (weapon ? (GAME.fams[weapon.fam] || []).toSorted((a, b) => a.n.localeCompare(b.n)) : []);

// kind is "melee", "ranged" or "gadget" (the game's word for curios).
// A curio's main stat (the game's "gadget_inate_trait" group) is picked on its own, from CURIOS, so it is never a perk.
const perksFor = kind => GAME.perks.filter(perk => perk.g.startsWith(kind) && perk.g !== "gadget_inate_trait");
