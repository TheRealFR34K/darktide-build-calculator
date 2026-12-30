// The full breakdown at the bottom of the Build page: every bonus you have, its total, and what it comes from.

// What the difficulty, mission and event change about you, written like any other buff.
function missionSources() {
  const asBuffs = stats =>
    Object.entries(stats).map(([stat, value]) => {
      const isFlat = stat === "toughness" || stat.startsWith("extra_");
      return { s: stat, v: isFlat ? value : value - 1, k: "on", ty: isFlat ? "value" : "additive_multiplier" };
    });
  return [
    [currentDifficulty().n, addHavocPenalties],
    ["Event", addEventBonuses],
  ].map(([name, addTo]) => {
    const stats = {};
    addTo(stats);
    return { src: "mission:" + name, n: name, ds: "", b: asBuffs(stats) };
  });
}

function woundSource() {
  const stats = { extra_max_amount_of_wounds: totalStats(null, false).extra_max_amount_of_wounds };
  addWoundResistance(stats);
  const taken = stats.damage_taken_multiplier;
  const buff = { s: "damage_taken_multiplier", v: taken, k: "on", ty: "multiplicative_multiplier" };
  return taken ? [{ src: "wounds", n: "Blessed Constitution", ds: "", b: [buff] }] : [];
}

// The game's own names for some things aren't what players call them.
const PLAIN_WORDS = [
  [/combat_ability_resource_cost_per_use/, "ability_cooldown"],
  [/combat_ability_resource_regen/, "ability_regen"],
  [/combat_ability_max_resource/, "max_ability_resource"],
  [/super_armor_damage/, "damage_vs_Carapace"],
  [/unarmored_damage/, "damage_vs_Unarmoured"],
  [/armored_damage/, "damage_vs_Flak"],
  [/berserker_damage/, "damage_vs_Maniac"],
  [/resistant_damage/, "damage_vs_Unyielding"],
  [/disgustingly_resilient_damage/, "damage_vs_Infested"],
  [/max_hit_mass_attack/, "cleave"],
  [/max_hit_mass_impact/, "stagger_cleave"],
  [/power_level/, "strength"],
  [/warp_charge/, "peril"],
  [/finesse_modifier_bonus/, "finesse"],
  [/critical_strike/, "crit"],
];

function bonusName(stat) {
  const enemy = enemiesById[stat.match(/^damage_taken_by_(.+)_multiplier$/)?.[1]];
  if (enemy) return `Damage taken from ${enemy.n}`;
  const plain = PLAIN_WORDS.reduce((name, [from, to]) => name.replace(from, to), stat);
  return readableName(plain.replace(/_(multiplier|modifier)$/, ""));
}

const doesNothing = buff => buff.v === (buff.ty === "multiplicative_multiplier" ? 1 : 0);

// One entry per stat: { stat, slot, onEnemy, isFlat, always, switched, most, from }. most is with every buff maxed. Weapon perks and blessings only
// work on their own weapon, so they get their own entries.
function bonusBreakdown() {
  const found = new Map();
  for (const source of [...buffSources(), ...missionSources(), ...woundSource()]) {
    for (const buff of source.b) {
      if (doesNothing(buff)) continue;
      const onEnemy = landsOnEnemy(buff);
      const key = [source.w || "", onEnemy, buff.s].join("|");
      if (!found.has(key)) {
        const isFlat = !/multiplier$/.test(buff.ty);
        found.set(key, { stat: buff.s, slot: source.w, onEnemy, isFlat, always: {}, switched: {}, most: {}, from: {} });
      }
      const entry = found.get(key);
      const stacks = isAlwaysOn(buff) ? 1 : build.on[switchKey(source, buff)] || 0;
      if (isAlwaysOn(buff)) addBuff(entry.always, buff, 1);
      if (stacks) addBuff(entry.switched, buff, stacks);
      addBuff(entry.most, buff, isAlwaysOn(buff) ? 1 : buff.m || 1);
      (entry.from[source.n] ??= new Set()).add(source.src);
    }
  }
  return [...found.values()].map(entry => ({
    ...entry,
    always: entry.always[entry.stat],
    switched: entry.switched[entry.stat],
    most: entry.most[entry.stat],
    from: Object.entries(entry.from).map(([name, sources]) => name + (sources.size > 1 ? ` ×${sources.size}` : "")),
  }));
}

function bonusAmount({ stat, isFlat }, total) {
  if (total == null) return "–";
  let value = Math.round((isFlat ? total : total - 1) * 1e4) / 1e4;
  // The game stops crit chance and rending at 100%, so more than that is wasted. Nothing can drop by more than 100%.
  if (/chance|rending/.test(stat)) value = Math.min(1, value);
  if (!isFlat) value = Math.max(-1, value);
  const sign = value > 0 ? "+" : "";
  if (isFlat && /_rad$/.test(stat)) return sign + Math.round((value * 180) / Math.PI) + "°";
  if (isFlat && /delay|time|duration/.test(stat)) return sign + upToTwoDecimals(value) + " s";
  if (isFlat && !/chance/.test(stat) && (Math.abs(value) >= 1 || !/bonus|damage/.test(stat))) return sign + upToTwoDecimals(value);
  return sign + percent(value);
}

// Rending on the enemy is what the game calls Brittleness.
const rendingTerm = entry =>
  /rending/.test(entry.stat) && term(entry.onEnemy ? "Brittleness" : "Rending", escapeHtml(bonusName(entry.stat)));

function breakdownCard() {
  const where = { melee: "Melee weapon", ranged: "Ranged weapon" };
  const order = entry => (entry.onEnemy ? 3 : entry.slot === "ranged" ? 2 : entry.slot === "melee" ? 1 : 0);
  const rows = bonusBreakdown()
    .sort((a, b) => order(a) - order(b) || bonusName(a.stat).localeCompare(bonusName(b.stat)))
    .map(entry => {
      const only = [where[entry.slot], entry.onEnemy && "on the enemy"].filter(Boolean).join(", ");
      return [
        `<b>${rendingTerm(entry) || escapeHtml(bonusName(entry.stat))}</b>${only ? `<br><small>${only}</small>` : ""}`,
        bonusAmount(entry, entry.always),
        bonusAmount(entry, entry.switched),
        bonusAmount(entry, entry.most),
        entry.from.map(source => gameText(source)).join(", "),
      ];
    });

  const texts = buffSources()
    .filter(source => source.ds)
    .map(source => `<li><b>${gameText(source.n)}</b><br>${gameText(source.ds)}</li>`);

  return card(
    `Full breakdown: ${escapeHtml(currentClass().name)}`,
    note(`Every bonus you have and where it comes from. "Always on" never turns off. "With your buffs" adds the ones you
      switched on above, and "Everything maxed" is with all of them going at once, even ones that can't overlap. A dash means it isn't running. Crit chance and rending stop at 100%, like in the game.`) +
      table(["Bonus", "Always on", "With your buffs", "Everything maxed", "From"], rows) +
      `<details><summary>What every talent and blessing you have does (${texts.length})</summary>
        <ul class="everything">${texts.join("")}</ul>
      </details>`,
    "wide",
  );
}
