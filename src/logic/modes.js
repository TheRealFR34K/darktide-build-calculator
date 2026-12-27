// The Maelstrom, Havoc, Mortis Trials and Expedition tabs: the modifiers you pick there count on every other tab.
// Each mode only works on its own difficulties, and only one mode counts at a time.

const MODE_KINDS = ["maelstrom", "havoc", "mortis", "expedition"];
const MODE_NAMES = { maelstrom: "Maelstrom", havoc: "Havoc", mortis: "Mortis Trials", expedition: "Expeditions" };

// The Mortis Trials and Expeditions can't mix: picking one clears the other.
const EITHER_OR = { mortis: "expedition", expedition: "mortis" };

// Set while the cheat sheet's scores are worked out, so they stay on plain Havoc 40.
let modesPaused = false;

const isNormalDifficulty = () => !onHavoc() && !onMaelstrom();

// Why a mode's tab is locked on this difficulty, or "" when it's open.
function modeLock(kind) {
  if (kind === "maelstrom") return onMaelstrom() ? "" : "Pick Heresy Maelstrom or Auric Maelstrom to use Maelstrom.";
  if (kind === "havoc") return onHavoc() ? "" : "Pick a Havoc rank to use Havoc.";
  return isNormalDifficulty()
    ? ""
    : `Pick one of the five normal difficulties (no Maelstrom, no Havoc) to use the ${MODE_NAMES[kind]}.`;
}

const isModeOpen = kind => !modeLock(kind);
// Keys with a "|" are settings of a pick ("going right now", how built up), not picks of their own.
const hasPicks = kind => Object.entries(view.modes[kind]).some(([id, on]) => on && !id.includes("|"));

// What's picked on a mode's tab, and only while it counts.
const modePicks = kind => (!modesPaused && isModeOpen(kind) ? view.modes[kind] : {});
const isPicked = (kind, id) => !!modePicks(kind)[id];

// The mode whose modifiers count right now, or null.
const activeMode = () => (modesPaused ? null : MODE_KINDS.find(kind => isModeOpen(kind) && hasPicks(kind)) || null);

function pickModifier(kind, id, value) {
  const other = EITHER_OR[kind];
  if (other && value && hasPicks(other)) {
    view.modes[other] = {};
    view.modeNote = `${MODE_NAMES[other]} modifiers cleared: ${MODE_NAMES[kind]} picked.`;
  }
  view.modes[kind][id] = value;
  // Dropping a pick drops its settings too.
  if (!value && !id.includes("|")) {
    for (const key of Object.keys(view.modes[kind])) if (key === id || key.startsWith(id + "|")) delete view.modes[kind][key];
  }
}

function clearModes() {
  for (const kind of MODE_KINDS) view.modes[kind] = {};
}

// After the difficulty changes: anything it doesn't allow is switched off, with a note saying so.
function dropLockedModes() {
  for (const kind of MODE_KINDS) {
    if (hasPicks(kind) && !isModeOpen(kind)) {
      view.modes[kind] = {};
      view.modeNote = `${MODE_NAMES[kind]} modifiers switched off: ${currentDifficulty().n} doesn't have them.`;
    }
  }
}

/* ---- Maelstrom ---- */

// Weaker Monstrosities that spawn in place of specialists: the share of their health they get, or 0 when they can't.
function weakMonsterHealth(enemy) {
  if (onMaelstrom()) return isPicked("maelstrom", "monsters") ? GAME.maelstrom.bosses[enemy.id] || 0 : 0;
  if (!havocHasFadingLight()) return 0;
  const second = currentDifficulty().r >= HAVOC_MODE.fading[1];
  return HAVOC_MODE.weak_monsters[second ? 1 : 0][enemy.id] || 0;
}

const canBeWeakMonster = enemy => weakMonsterHealth(enemy) > 0;

/* ---- Havoc ---- */

const HAVOC_MODE = GAME.modes.havoc;

// From Havoc 16, "The Emperor's Fading Light" makes enemy gunners wait half as long between bursts.
const havocHasFadingLight = () => onHavoc() && currentDifficulty().r >= HAVOC_MODE.fading[0];
const havocShotPause = () => (!modesPaused && havocHasFadingLight() ? HAVOC_MODE.auricShots : 1);

// How many modifiers a Havoc mission of this rank rolls (utilities/havoc.lua), not counting a theme.
const havocModifierCount = rank => Math.min(Math.floor(rank / 5) + 1, 2);

/* ---- Rotten Armour: Havoc and Expeditions ---- */

const hasRottenArmour = () => isPicked("havoc", "mutator_havoc_rotten_armor") || isPicked("expedition", "rotten");

/* ---- Heinous Rituals: the ritualists can't be staggered at all ---- */

const RITUALIST = "chaos_mutator_ritualist";
const cantStaggerHere = enemy => enemy.id === RITUALIST && isPicked("havoc", "mutator_havoc_chaos_rituals");

/* ---- Mortis Trials ---- */

const MORTIS = GAME.modes.mortis;
const mortisBuff = id => MORTIS.buffs.find(buff => buff.id === id);
// Effects the calculator counts. A +0 (Unflinching's damage taken, for one) changes nothing, so it isn't one.
const changesSomething = effect => effect.v !== (effect.ty === "multiplicative_multiplier" ? 1 : 0);
const countedEffects = list => (list || []).filter(effect => effect.c && changesSomething(effect));
const isMortisCounted = buff => [buff.fx, buff.sw, buff.lerp, buff.sub].some(list => countedEffects(list).length);

// The buffs a bonus hands out (read from its own code). Most are only up for a while: "going right now".
// One that stacks up from kills builds from nothing to full: "built up". tb: it lands on the enemy.
const mortisMomentary = buff => [...countedEffects(buff.sw), ...countedEffects(buff.sub).filter(effect => !effect.stk)];
const mortisBuilding = buff => [...countedEffects(buff.lerp), ...countedEffects(buff.sub).filter(effect => effect.stk)];

// Who can be offered a bonus: everyone, or only one class, sometimes only with one blitz or ability.
const mortisClasses = buff => [...new Set(buff.where.map(place => place.cls || "all"))];
const isMortisForClass = (buff, classId) =>
  mortisClasses(buff).some(cls => cls === "all" || cls === classId);

// The share of a building bonus that's up, 0 to 1. Building bonuses start empty.
const mortisShare = id => modePicks("mortis")[id + "|share"] ?? 1;

function mortisEffects(buff) {
  const picks = modePicks("mortis");
  const asOn = effect => ({ s: effect.s, v: effect.v, ty: effect.ty, k: "on", ...(effect.tb ? { tb: true } : {}) });
  const effects = countedEffects(buff.fx).map(asOn);
  if (picks[buff.id + "|on"]) effects.push(...mortisMomentary(buff).map(asOn));
  const share = mortisShare(buff.id);
  for (const effect of mortisBuilding(buff)) {
    const from = effect.from ?? (effect.ty === "multiplicative_multiplier" ? 1 : 0);
    effects.push({ ...asOn(effect), v: from + (effect.v - from) * share });
  }
  return effects;
}

/* ---- Expeditions ---- */

const EXPEDITION = GAME.modes.expedition;

// The Expedition modifiers, by what the tab calls them, and the game modifiers behind each.
const EXPEDITION_MODIFIERS = [
  { id: "rotten", muts: ["mutator_rotten_armor", "exp_mutator_rotten_armor"] },
  { id: "blight", muts: ["mutator_corrupted_enemies"] },
  { id: "hounds", muts: ["exp_mutator_chaos_hounds"] },
  { id: "storm", muts: ["mutator_exp_dummy_lightning_storm"] },
  { id: "flies", muts: ["mutator_exp_dummy_nurgle_flies"] },
  { id: "vortex", muts: ["mutator_exp_dummy_sand_vortex"] },
];

const expeditionModifier = id => EXPEDITION_MODIFIERS.find(modifier => modifier.id === id);

/* ---- Enemy attacks that only come with a modifier ---- */

// An attack with "md" belongs to an Expedition modifier and only shows while it's picked.
function isThreatHere(attack) {
  if (!attack.md) return true;
  return EXPEDITION_MODIFIERS.some(modifier => modifier.muts.includes(attack.md) && isPicked("expedition", modifier.id));
}

/* ---- Your own stats ---- */

// Bonuses a mode gives you, written like any other buff source.
function addModeSources(add) {
  for (const buff of MORTIS.buffs) {
    if (!isPicked("mortis", buff.id) || !isMortisCounted(buff)) continue;
    add("mode:mortis:" + buff.id, "Mortis Trials: " + buff.n, buff.d, mortisEffects(buff));
  }
}

/* ---- Bugs in these modes, from Keet's page. We read the code behind each one, but didn't test them in game. ---- */

const MODE_BUGS = [
  {
    modes: ["maelstrom"],
    kind: "bug",
    what: "Enhanced Blitz, the 20% shorter ability cooldown and Nurgle's Blessing never arrive: since patch 1.13.0 a modifier has to be switched on, and these three never are.",
    card: "maelstrom-three-effects-that-never-come",
  },
  {
    modes: ["maelstrom"],
    kind: "bug",
    what: "The extra waves of Pox Hounds, Snipers, Mutants and Poxbursters are held back along with the normal hordes, so fewer come than the setting asks for.",
    card: "mission-modifiers-the-extra-waves-are-held-back",
  },
  {
    modes: ["havoc"],
    kind: "bug",
    what: "From rank 16, the harder-to-stagger list Havoc loads is never read: enemies keep their normal stagger thresholds. The calculator uses the normal ones too.",
    card: "havoc-the-resistance-to-stagger-of-the-high-ranks",
  },
  {
    modes: ["havoc", "expedition"],
    kind: "bug",
    what: "In Dreg missions on high difficulties, two of the big hordes can bring Scab Bruisers (Flak Armoured) and Scab Maulers in place of Dregs.",
    card: "scabs-in-the-hordes-of-a-dreg-mission",
  },
  {
    modes: ["mortis"],
    buff: "hordes_buff_auto_clip_fill_while_melee",
    kind: "bug",
    what: "Cutting a reload to take your melee weapon fills the magazine but leaves the reload half done.",
    card: "mortis-trials-the-bonus-coulda-swore-that-was-empty",
  },
  {
    modes: ["mortis"],
    buff: "hordes_buff_windup_is_uninterruptible",
    kind: "bug",
    what: "Does nothing on Heavy attacks that also block while they charge (the Novitiate Blades and some shield Heavies).",
    card: "mortis-trials-the-bonus-wind-up",
  },
];

const modeBugs = kind => MODE_BUGS.filter(bug => bug.modes.includes(kind));
const mortisBuffBugs = id => MODE_BUGS.filter(bug => bug.buff === id);
