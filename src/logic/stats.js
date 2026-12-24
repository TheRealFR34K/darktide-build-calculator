// Collects every buff on the build and adds them up the way the game does.

// Everything that gives a buff. "slot" limits a source to the weapon it's on.
function buffSources() {
  const sources = [];
  const add = (id, name, text, buffs, slot) => sources.push({ src: id, n: name, ds: text, b: asList(buffs), w: slot });

  for (const talent of builtInTalents()) add("t:" + talent.t, talent.n, talent.ds, talent.b);

  const { nodes, stim } = currentClass();
  for (const node of nodes) {
    if (node.t && build.tal.includes(node.id)) add("t:" + node.t, node.n, node.ds, node.b);
  }

  // A stimm only works after you use it, so nothing on it is always on.
  for (const node of stim?.nodes || []) {
    if (!node.t || !build.stim.includes(node.id)) continue;
    const buffs = node.b.map(buff => ({ ...buff, k: buff.k === "on" ? "proc" : buff.k }));
    add("s:" + node.t, "Stim: " + node.n, node.ds, buffs);
  }

  for (const hand of HANDS) addWeaponSources(hand, add);
  build.cur.forEach((curio, index) => addCurioSources(curio, index, add));
  return sources;
}

function addWeaponSources(hand, add) {
  const weapon = equipped(hand);
  if (!weapon) return;
  const slot = slotOf(hand);

  for (const effect of weapon.inb || []) {
    const buff = { s: effect.s, v: effect.v, m: effect.m, k: "stack", tb: true, b: effect.b, ty: effect.ty };
    add(`i${hand}:${effect.b}`, `${weapon.family}, built in (${effect.how})`, "", [buff]);
  }

  if (weapon.blessed) add(`b${hand}`, `${weapon.family}, blessed with its special`, "", weapon.blessed, slot);

  // The export marks "one stack per round fired" as 100 stacks. The clip is the real limit.
  const limitToClip = buff =>
    buff.m === 100 && weapon.clip ? { ...buff, m: Math.max(1, Math.ceil(weapon.clip) - 1) } : buff;

  for (const id of build[hand].b) {
    const blessing = blessingsFor(weapon).find(option => option.id === id);
    if (blessing) add(`${hand}:${id}`, blessing.n, blessing.ds, blessing.b.map(limitToClip), slot);
  }
  build[hand].p.forEach((id, index) => {
    const perk = perksFor(slot).find(option => option.id === id);
    if (perk) add(`${hand}p${index}:${id}`, perk.ds, "", perk.b, slot);
  });
}

function addCurioSources(curio, index, add) {
  const type = CURIOS[curio.t];
  if (type) {
    const isFlat = type.stat === "stamina_modifier" || type.stat === "extra_max_amount_of_wounds";
    const buff = { s: type.stat, v: type.value, k: "on", ty: isFlat ? "value" : "additive_multiplier" };
    add("c" + index, "Curio " + type.name, "", [buff]);
  }
  curio.p.forEach((id, perkIndex) => {
    const perk = perksFor("gadget").find(option => option.id === id);
    if (perk) add(`c${index}p${perkIndex}`, "Curio " + perk.ds, "", perk.b);
  });
}

const isAlwaysOn = buff => buff.k === "on";
const switchKey = (source, buff) => `${source.src}|${buff.b || ""}|${buff.k}`;

function addBuff(stats, buff, stacks) {
  const { s: stat, v: value, ty: type } = buff;
  if (type === "multiplicative_multiplier") {
    stats[stat] = (stats[stat] ?? 1) * Math.pow(value, stacks);
  } else {
    const start = type === "additive_multiplier" ? 1 : 0;
    stats[stat] = (stats[stat] ?? start) + value * stacks;
  }
}

// Debuffs you put on an enemy are kept apart from your own stats.
const landsOnEnemy = buff =>
  buff.tb || (buff.s === "damage_taken_multiplier" && buff.v > 1) || (buff.s === "damage_taken_modifier" && buff.v > 0);

// Adds up the build's stats while holding a weapon (null for either).
// useSwitches also counts the buffs that come and go, as set on the Build page.
// What lands on the enemy ends up in stats.onEnemy.
function totalStats(slot, useSwitches) {
  const stats = {};
  const onEnemy = {};

  for (const source of buffSources()) {
    if (source.w && slot && source.w !== slot) continue;
    for (const buff of source.b) {
      let stacks = 1;
      if (!isAlwaysOn(buff)) stacks = useSwitches ? build.on[switchKey(source, buff)] || 0 : 0;
      if (stacks) addBuff(landsOnEnemy(buff) ? onEnemy : stats, buff, stacks);
    }
  }

  addHavocPenalties(stats);
  addMaelstromBonuses(stats);
  addEventBonuses(stats);
  stats.onEnemy = onEnemy;
  return stats;
}

function addHavocPenalties(stats) {
  const havoc = currentDifficulty();
  if (!havoc.r) return;
  if (havoc.pl_toughness) stats.toughness = (stats.toughness || 0) + havoc.pl_toughness;
  stats.max_health_modifier = (stats.max_health_modifier ?? 1) + (havoc.pl_max_health_modifier || 0);
  stats.toughness_regen_rate_modifier =
    (stats.toughness_regen_rate_modifier ?? 1) + (havoc.pl_toughness_regen_rate_modifier || 0);
}

// Some Maelstrom missions help you out. Which ones are on is picked next to the difficulty.
function addMaelstromBonuses(stats) {
  if (!onMaelstrom()) return;
  if (view.maelstromCooldown) {
    const stat = "combat_ability_resource_cost_per_use_modifier";
    stats[stat] = (stats[stat] ?? 1) + GAME.maelstrom.cooldown[stat];
  }
  if (view.maelstromGrenades) {
    const stat = "extra_max_amount_of_grenades";
    stats[stat] = (stats[stat] ?? 0) + GAME.maelstrom.grenades[stat];
  }
}

// Most stats are multipliers that start at 1.
const multiplier = (stats, name) => stats[name] ?? 1;
const bonus = (stats, name) => (stats[name] ?? 1) - 1;
