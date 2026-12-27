// Collects every buff on the build and adds them up the way the game does.

// The game hands these two auras' bonuses out through separate buffs, so they're missing from the talent's own data.
// You're always inside your own aura, so they're always on.
const AURA_BUFFS = {
  dauntless_aura_base_02: [{ s: "extra_max_amount_of_wounds", v: 1, k: "on", ty: "value" }],
  cryptic_ammo_aura: [{ s: "ammo_reserve_capacity", v: 0.15, k: "on", ty: "additive_multiplier" }],
};
const WARP_CHARGE_TALENTS = ["psyker_passive_souls_from_elite_kills", "psyker_reduced_warp_charge_cost_and_venting_speed"];

function talentBuffs(talent) {
  // The Purgator Servo-Skull's 2 extra charges need the Medicae one too, and are always there once you have both.
  if (talent.t === "cryptic_flamethrower") {
    return hasTalent("cryptic_servo_skull_inject_ally") ? asList(talent.b).map(buff => ({ ...buff, k: "on" })) : [];
  }
  const buffs = [...asList(talent.b), ...(AURA_BUFFS[talent.t] || [])];
  // Warp Charges give their full bonus at 6, and you can only hold 4 without Warp Battery.
  if (WARP_CHARGE_TALENTS.includes(talent.t) && !hasTalent("psyker_increased_max_souls")) {
    return buffs.map(buff => ({ ...buff, m: 4, v: buff.ty === "additive_multiplier" ? (buff.v * 4) / 6 : 1 + ((buff.v - 1) * 4) / 6 }));
  }
  // Maxed Out Chems raises every Dependency stack from 3 to 4.
  const moreStacks = /^broker_keystone_chemical/.test(talent.t) && hasTalent("broker_keystone_chemical_dependency_sub_3");
  return moreStacks ? buffs.map(buff => ({ ...buff, m: 4 })) : buffs;
}

// Everything that gives a buff. "slot" limits a source to the weapon it's on.
function buffSources() {
  const sources = [];
  const add = (id, name, text, buffs, slot) => sources.push({ src: id, n: name, ds: text, b: asList(buffs), w: slot });

  for (const talent of builtInTalents()) add("t:" + talent.t, talent.n, talent.ds, talentBuffs(talent));

  const { nodes, stim } = currentClass();
  for (const node of nodes) {
    if (node.t && build.tal.includes(node.id)) add("t:" + node.t, node.n, node.ds, talentBuffs(node));
  }

  // A stimm only works after you use it, so nothing on it is always on.
  for (const node of stim?.nodes || []) {
    if (!node.t || !build.stim.includes(node.id)) continue;
    const buffs = node.b.map(buff => ({ ...buff, k: buff.k === "on" ? "proc" : buff.k }));
    add("s:" + node.t, "Stim: " + node.n, node.ds, buffs);
  }

  for (const hand of HANDS) addWeaponSources(hand, add);
  build.cur.forEach((curio, index) => addCurioSources(curio, index, add));
  addModeSources(add);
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
  const { s: stat, ty: type } = buff;
  let value = buff.v;
  // These list the full bonus at max stacks, so fewer stacks give part of it.
  if (buff.k === "scale" && buff.m > 1) {
    const share = Math.min(1, stacks / buff.m);
    value = type === "multiplicative_multiplier" ? 1 + (value - 1) * share : value * share;
    stacks = 1;
  }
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
// moment is a point in time after using your ability, see ability.js. It takes the place of the ability's own switches.
function totalStats(slot, useSwitches, moment = null, enemyTags = []) {
  const stats = {};
  const onEnemy = {};

  for (const source of buffSources()) {
    if (source.w && slot && source.w !== slot) continue;
    const kept = moment && source.src.startsWith("t:") ? keptSwitches(source.src.slice(2)) : null;
    for (const buff of source.b) {
      if (kept && !isAlwaysOn(buff) && !kept.includes(buff.s)) continue;
      let stacks = 1;
      if (!isAlwaysOn(buff)) stacks = useSwitches ? build.on[switchKey(source, buff)] || 0 : 0;
      if (stacks) addBuff(landsOnEnemy(buff) ? onEnemy : stats, buff, stacks);
    }
  }

  if (moment) addAbilityBonuses(stats, onEnemy, moment, enemyTags);
  addHavocPenalties(stats);
  addMaelstromBonuses(stats);
  addEventBonuses(stats);
  addWoundResistance(stats);
  stats.onEnemy = onEnemy;
  return stats;
}

// From scripts/settings/difficulty/player_difficulty_settings.lua, by challenge. Havoc cuts your health, not your wounds.
const BASE_WOUNDS = [4, 3, 3, 2, 2];
const OGRYN_WOUNDS = [5, 4, 4, 3, 3];

function maxWounds(stats) {
  const wounds = build.cls === "ogryn" ? OGRYN_WOUNDS : BASE_WOUNDS;
  const base = wounds[Math.min(wounds.length, currentDifficulty().ch) - 1];
  return Math.max(1, base + (stats.extra_max_amount_of_wounds || 0));
}

// Blessed Constitution: 2.5% damage resistance for each wound you have, counting its own.
const RESISTANCE_PER_WOUND = 0.025;

function addWoundResistance(stats) {
  if (!hasTalent("dauntless_passive_wound_bonus")) return;
  stats.damage_taken_multiplier = (stats.damage_taken_multiplier ?? 1) * (1 - RESISTANCE_PER_WOUND * maxWounds(stats));
}

function addHavocPenalties(stats) {
  const havoc = currentDifficulty();
  if (!havoc.r) return;
  if (havoc.pl_toughness) stats.toughness = (stats.toughness || 0) + havoc.pl_toughness;
  stats.max_health_modifier = (stats.max_health_modifier ?? 1) + (havoc.pl_max_health_modifier || 0);
  stats.toughness_regen_rate_modifier =
    (stats.toughness_regen_rate_modifier ?? 1) + (havoc.pl_toughness_regen_rate_modifier || 0);
}

// Two Maelstrom bonuses the mission text promises. The code never hands them out (see MODE_BUGS), so they only count
// when you tick "count it as the text says" on the Maelstrom tab.
function addMaelstromBonuses(stats) {
  if (!onMaelstrom()) return;
  if (isPicked("maelstrom", "cooldown")) {
    const stat = "combat_ability_resource_cost_per_use_modifier";
    stats[stat] = (stats[stat] ?? 1) + GAME.maelstrom.cooldown[stat];
  }
  if (isPicked("maelstrom", "grenades")) {
    const stat = "extra_max_amount_of_grenades";
    stats[stat] = (stats[stat] ?? 0) + GAME.maelstrom.grenades[stat];
  }
}

// Most stats are multipliers that start at 1.
const multiplier = (stats, name) => stats[name] ?? 1;
const bonus = (stats, name) => (stats[name] ?? 1) - 1;
