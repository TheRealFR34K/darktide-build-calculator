// The build being edited, and the weapons as that build has them.
//
// Saved builds and build codes use this same shape, so renaming a field breaks people's saves:
//   cls, diff   class and difficulty ids
//   tal, stim   ids of the talents taken
//   m, r        melee and ranged weapon: { id, d: dump stat, b: blessings, p: perks }
//   cur         three curios: { t: type, p: perks }
//   on          buff switches: how many stacks of each are on

const emptyWeapon = () => ({ id: "", d: "", b: ["", ""], p: ["", ""] });

const defaultCurio = type => ({
  t: type,
  p: ["gadget_cooldown_reduction", "gadget_damage_reduction_vs_gunners", "gadget_toughness_increase"],
});

const emptyBuild = classId => ({
  name: "",
  cls: classId,
  diff: "h40",
  tal: [],
  stim: [],
  m: emptyWeapon(),
  r: emptyWeapon(),
  cur: [defaultCurio("t17"), defaultCurio("t17"), defaultCurio("s3")],
  on: {},
});

let build = emptyBuild("veteran");

const HANDS = ["m", "r"];
const slotOf = hand => (hand === "m" ? "melee" : "ranged");
const handOf = weapon => (weapon.slot === "melee" ? "m" : "r");

const currentClass = () => GAME.classes[build.cls];
const currentDifficulty = () => DIFFICULTIES.find(difficulty => difficulty.id === build.diff) || DIFFICULTIES[3];

/* ---- Weapons, with the chosen dump stat applied ---- */

const baseWeapons = Object.fromEntries(GAME.weapons.map(weapon => [weapon.id, weapon]));
const weaponsById = { ...baseWeapons };
const equipped = hand => weaponsById[build[hand].id];

// Every weapon is exported with all five stats at 80%.
// weapon.dump[stat] lists the numbers that change when that stat is at 60% instead, by path.
// The same weapon with the same dump stat is the same copy each time, so what's worked out for it is kept.
const dumpedCopies = new WeakMap();

function withDumpStat(weapon, stat) {
  const changes = weapon.dump[stat];
  if (!changes) return weapon;
  if (!dumpedCopies.has(weapon)) dumpedCopies.set(weapon, {});
  return (dumpedCopies.get(weapon)[stat] ??= dumpedCopy(weapon, changes));
}

function dumpedCopy(weapon, changes) {
  const copy = structuredClone({ ...weapon, dump: null });
  copy.dump = weapon.dump;
  for (const [path, values] of Object.entries(changes)) {
    const target = path ? path.split("/").reduce((part, key) => part[key], copy) : copy;
    Object.assign(target, values);
  }
  return copy;
}

// The cheat sheet's weapon: every stat at 76% (FR34K, Dec 29 2026). That's the same total as a real maxed weapon,
// four bars at 80% and one at 60%. The game moves in a straight line between bar values, so 76% is a fifth of the way
// from each stat's 80% number to its 60% one, for all five stats at once.
const EVEN_BARS = 0.76;
const evenWeapons = {};
function atEvenBars(weapon) {
  if (!weapon.dump) return weapon;
  if (evenWeapons[weapon.id]) return evenWeapons[weapon.id];
  const share = (0.8 - EVEN_BARS) / (0.8 - 0.6);
  const copy = structuredClone({ ...weapon, dump: null });
  copy.dump = weapon.dump;
  const move = (target, key, at80, at60) => {
    if (typeof at60 === "number" && typeof at80 === "number") target[key] += share * (at60 - at80);
    else if (at60 && at80 && typeof at60 === "object" && typeof at80 === "object")
      for (const inner of Object.keys(at60)) if (inner in at80) move(target[key], inner, at80[inner], at60[inner]);
  };
  for (const changes of Object.values(weapon.dump)) {
    for (const [path, values] of Object.entries(changes || {})) {
      const original = path ? path.split("/").reduce((part, key) => part?.[key], weapon) : weapon;
      const target = path ? path.split("/").reduce((part, key) => part?.[key], copy) : copy;
      if (!original || !target) continue;
      for (const [key, at60] of Object.entries(values)) move(target, key, original[key], at60);
    }
  }
  return (evenWeapons[weapon.id] = copy);
}

// The cheat sheet's weapon: a real maxed roll, four bars at 80% and the 60% on whichever bar costs this weapon's scores
// the least (FR34K, Dec 29 2026). tests/make-dump-picks.js works out which, into data/dump-picks.json. A weapon with
// no pick yet gets every bar at 76%, the same total.
function cheatSheetRoll(weapon) {
  const pick = DUMP_PICKS[weapon.id];
  return pick ? withDumpStat(weapon, pick) : atEvenBars(weapon);
}

function applyDumpStats() {
  Object.assign(weaponsById, baseWeapons);
  for (const hand of HANDS) {
    const weapon = baseWeapons[build[hand].id];
    if (weapon && build[hand].d) weaponsById[weapon.id] = withDumpStat(weapon, build[hand].d);
  }
}

/* ---- Loading ---- */

// Loads a saved or pasted build, dropping anything that no longer exists or doesn't belong to the class.
function loadBuild(saved) {
  if (!saved || !GAME.classes[saved.cls]) return false;
  build = { ...emptyBuild(saved.cls), ...saved };

  for (const hand of HANDS) {
    const weapon = baseWeapons[build[hand]?.id];
    if (!weapon || !weapon.cls.includes(build.cls) || weapon.slot !== slotOf(hand)) {
      build[hand] = emptyWeapon();
    } else if (!weapon.stats.some(stat => stat.k === build[hand].d)) {
      build[hand].d = "";
    }
  }

  const { stim } = currentClass();
  build.tal = dropBlocked(currentClass(), build.tal || []);
  build.stim = stim ? dropBlocked(stim, build.stim || []) : [];
  return true;
}
