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
function withDumpStat(weapon, stat) {
  const changes = weapon.dump[stat];
  if (!changes) return weapon;

  const copy = structuredClone({ ...weapon, dump: null });
  copy.dump = weapon.dump;
  for (const [path, values] of Object.entries(changes)) {
    const target = path ? path.split("/").reduce((part, key) => part[key], copy) : copy;
    Object.assign(target, values);
  }
  return copy;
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
  build.tal = dropUnreachable(currentClass(), build.tal || []);
  build.stim = stim ? dropUnreachable(stim, build.stim || []) : [];
  return true;
}
