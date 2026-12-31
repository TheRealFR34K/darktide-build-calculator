// What the combat ability on this build does, in the setting it's best in. The Build page's ability box shows it.
// Hits come from GAME.abilities (how-the-numbers-are-made/lua/ticks-and-grenades.lua, ability_parts), so every radius,
// power level and damage profile is the game's own. The damage itself goes through hitDamage and staggerFrom, like any
// weapon. Measured on the difficulty you picked, with the talents that are always on.

const ABILITY_HITS = GAME.abilities;

// One tough enemy of each kind, like the cheat sheet's single targets, plus the horde.
const ABILITY_TARGETS = [
  ["renegade_berzerker", "Scab Rager"],
  ["cultist_mutant", "Mutant"],
  ["chaos_ogryn_executor", "Crusher"],
  ["chaos_ogryn_bulwark", "Bulwark"],
  ["cultist_gunner", "Dreg Gunner"],
  ["chaos_hound", "Pox Hound"],
];
// About 93% of a Havoc 40 horde is Poxwalkers (darktide/havoc40-enemy-mix.md). A packed horde fits 12-15 in one sweep or
// blast there, so a sweep counts at most 15 of them.
const ABILITY_HORDE = "chaos_poxwalker";
const ABILITY_CROWD = 15;

// The game forces the stagger it says on everyone a shout reaches. These are the words for it.
const STAGGER_WORDS = {
  light: "Light",
  medium: "Medium",
  heavy: "Heavy",
  explosion: "Knocked down",
  killshot: "Flinch",
  sticky: "Held",
  blinding: "Blinded",
  light_ranged: "Light",
};
const staggerWord = kind => STAGGER_WORDS[kind] || (kind ? readableName(kind) : "None");

const abilityNode = id => currentClass().nodes.find(node => node.t === id);
const takenIds = () => new Set(takenTalents().map(node => node.t));

// The modifiers under an ability on the tree: the closest ability above each taken modifier is the one it changes.
function modifiersOf(abilityId) {
  const nodes = currentClass().nodes;
  const byId = Object.fromEntries(nodes.map(node => [node.id, node]));
  const isAbility = node => node && /^ability(_choice)?$/.test(node.ty);
  const owners = node => {
    const found = new Set();
    let layer = node.par || [];
    const seen = new Set();
    while (layer.length && !found.size) {
      const next = [];
      for (const id of layer) {
        if (seen.has(id)) continue;
        seen.add(id);
        const parent = byId[id];
        if (isAbility(parent)) found.add(parent.t);
        else if (parent) next.push(...(parent.par || []));
      }
      layer = next;
    }
    return found;
  };
  return takenTalents().filter(node => /ability(_choice)?_modifier/.test(node.ty) && owners(node).has(abilityId));
}

// Your stats with what the ability itself adds while it's out (the Chordclaw's own buff, say).
function abilityStats(extra = {}) {
  const stats = totalStats(null, false);
  // Stats are kept as multipliers that start at 1 (stats.js bonus()), so a +30% adds 0.3 to that.
  for (const [stat, value] of Object.entries(extra)) stats[stat] = (stats[stat] ?? 1) + value;
  return stats;
}

// One hit on one enemy. head: aimed at the head (only abilities you swing can be). kind: "melee" or "tick".
function abilityHit(profile, enemy, { head = false, crit = false, kind = "melee", target = 1, stats }) {
  const isTick = kind === "tick";
  const attack = { melee: !isTick };
  const hit = {
    versusEnemy: true,
    tags: enemy.tg,
    enemyId: enemy.id,
    crit,
    weakspot: head && !!enemy.hw,
    hitzone: head || !isTick ? hitzoneMultiplier(enemy, head, attack) : 1,
    ...(isTick ? { attackType: "buff" } : {}),
  };
  return hitDamage(profile, target, armourAt(enemy, head), stats, hit);
}

// How a shout or pulse leaves each enemy: the stagger its hit causes, or the one the game forces when the hit didn't.
function staggerByShout(profile, enemy, { forced = null, always = null, stats }) {
  if (!canStagger(enemy)) return "None";
  const result = staggerFrom(profile, 1, enemy, bodyArmour(enemy), stats, { kind: "shout" });
  if (always) return staggerWord(always);
  if (result.kind) return staggerWord(result.kind);
  return forced ? `${staggerWord(forced)} (forced)` : "None";
}

const enemyRows = () => [[ABILITY_HORDE, "Poxwalker"], ...ABILITY_TARGETS];

// Centre and edge of a shout, for the horde and the six single targets.
function shoutTable(shout, options = {}) {
  const stats = abilityStats();
  return enemyRows().map(([id, name]) => {
    const enemy = enemiesById[id];
    const at = profile => staggerByShout(profile, enemy, { forced: shout.forced, always: shout.always, stats, ...options });
    return [name, at(shout.near), at(shout.far)];
  });
}

/* ---- Damage on one tough enemy, and in a horde ---- */

function singleTargetRows(hits, { head = true, crit = false, stats }) {
  return ABILITY_TARGETS.map(([id, name]) => {
    const enemy = enemiesById[id];
    const health = enemyHealth(enemy);
    const damage = hits(enemy, { head, crit, stats });
    const uses = damage > 0 ? Math.ceil(health / damage) : null;
    return [name, whole(damage), uses ? `${whole(uses)} <small>of ${whole(health)}</small>` : "never"];
  });
}

// A sweep through a packed Poxwalker horde: how many it reaches and how many die. Damage drops with each target.
function sweepThroughHorde(profile, { crit = false, stats, extraTicks = null }) {
  const enemy = enemiesById[ABILITY_HORDE];
  const health = enemyHealth(enemy);
  const reached = Math.min(ABILITY_CROWD, enemiesHit(profile, stats, enemyMass(enemy), { slot: "melee" }));
  let killed = 0;
  for (let target = 1; target <= reached; target++) {
    const damage = abilityHit(profile, enemy, { head: true, crit, target, stats }) + (extraTicks ? extraTicks(enemy) : 0);
    if (damage >= health) killed++;
  }
  return { reached, killed, health };
}

// Total of a ticking debuff put on once: the stacks tick until it ends.
function stacksTotal(tickId, stacks, enemy, stats) {
  const tick = GAME.ticks.find(option => option.id === tickId);
  return wholeTickDamage(tick, stacks, bodyArmour(enemy), stats, { versusEnemy: true, tags: enemy.tg, enemyId: enemy.id }).total;
}

// An electrocution that ticks for its whole time.
function shockTotal(shock, enemy, stats) {
  const ticks = Math.floor(shock.dur / shock.every);
  return ticks * abilityHit(shock.p, enemy, { kind: "tick", stats });
}

/* ---- Each ability ---- */

// Every entry gives { lines: [[label, text]], tables: [{ title, headings, rows }], notes: [] }.
// Lines repeat the game's text only where code adds to it or the number changes with your build.
const ABILITY_EFFECTS = {
  veteran_combat_ability_stance: () => ({ lines: [] }),
  veteran_combat_ability_elite_and_special_outlines: has => ({
    lines: [["Lasts", has("veteran_combat_ability_ogryn_outlines") ? "9 s" : "6 s"]],
  }),
  veteran_invisibility_on_combat_ability: () => ({ lines: [] }),
  veteran_combat_ability_stagger_nearby_enemies: has => {
    const shout = ABILITY_HITS.veteran_shout;
    const lines = [["Reach", `${shout.r} m all around`]];
    if (has("veteran_combat_ability_increase_and_restore_toughness_to_coherency")) {
      lines.push(["Golden toughness", "+75 for 10 s, to you and allies in coherency. It goes over max toughness."]);
    }
    if (has("veteran_combat_ability_revive_nearby_allies")) lines.push(["Revives", `downed allies within ${shout.r} m`]);
    return {
      lines,
      tables: [{ title: "What it staggers", headings: ["Enemy", "Close", `At ${shout.r} m`], rows: shoutTable(shout) }],
      notes: [
        `Its push weakens toward the edge (a tenth of the power at ${shout.r} m). Anything it doesn't stagger gets a forced heavy
        stagger for ${seconds(shout.fdur)}. Enemies it does stagger only get that lighter stagger. No damage.`,
      ],
    };
  },

  zealot_dash: () => dash(),
  zealot_attack_speed_post_ability: () => dash(),
  zealot_stealth: has => ({ lines: [["Lasts", has("zealot_increased_duration") ? "5 s" : "3 s"]] }),
  zealot_bolstering_prayer: has => {
    const chorus = ABILITY_HITS.chorus;
    const pulses = Math.ceil((chorus.lasts - 0.5) / chorus.every);
    const stats = abilityStats();
    const rows = enemyRows().map(([id, name]) => {
      const enemy = enemiesById[id];
      const close = `${staggerWord("blinding")} (forced)`;
      const far = staggerByShout(chorus.near, enemy, { stats });
      return [name, close, far];
    });
    const lines = [
      ["Pulses", `${pulses}, every ${seconds(chorus.every)}, for ${seconds(chorus.lasts)}`],
      ["Reach", `${chorus.r} m, growing ${chorus.grow} m a second`],
      ["Golden toughness", "+15 a pulse, up to +75, for 10 s, to you and allies in coherency"],
      ["Toughness", "20% a pulse, plus 25% a second while channelling, to allies in coherency"],
    ];
    if (has("zealot_channel_grants_damage")) lines.push(["Damage", "+6% a pulse, up to +30%, for 10 s"]);
    if (has("zealot_channel_grants_toughness_damage_reduction")) lines.push(["Toughness damage taken", "-8% a pulse, up to -40%, for 10 s"]);
    return {
      lines,
      tables: [{ title: "What each pulse does", headings: ["Enemy", `Within ${chorus.forcedR} m`, `To ${chorus.r} m`], rows }],
      notes: [
        `Within ${chorus.forcedR} m everyone not already staggered is blinded for ${seconds(chorus.fdur)} (bosses every other pulse).
        Further out, ranged enemies are suppressed and melee ones are blinded once. No damage.`,
      ],
    };
  },

  psyker_combat_ability_shout: () => psykerShout(),
  psyker_shout_vent_warp_charge: () => psykerShout(),
  psyker_combat_ability_stance: () => ({ lines: [] }),
  psyker_combat_ability_force_field: has => ({
    lines: [["Lasts", has("psyker_sphere_shield") ? "25 s (dome)" : "17.5 s"]],
  }),

  ogryn_charge: () => charge("ogryn_charge"),
  ogryn_longer_charge: has => charge("ogryn_charge_long", has),
  ogryn_taunt_shout: () => {
    const shout = ABILITY_HITS.ogryn_taunt;
    return {
      lines: [
        ["Reach", `${shout.r} m all around`],
        ["Taunt", "15 s, cast again after 3 s and 6 s"],
      ],
      tables: [{ title: "What it staggers", headings: ["Enemy", "Close", `At ${shout.r} m`], rows: shoutTable(shout) }],
      notes: [`Everyone it reaches gets a forced light stagger for ${seconds(shout.fdur)}. No damage.`],
    };
  },
  ogryn_special_ammo: () => ({ lines: [] }),

  adamant_charge: has => {
    const charge = ABILITY_HITS.adamant_charge;
    return {
      lines: [
        ["Reach", `${has("adamant_charge_longer_distance") ? 7.5 : charge.dist} m forward, then ${charge.front} m in front`],
        ["Stopped by", "Elites, Specialists, Monstrosities and Captains"],
      ],
      notes: [
        `The bash knocks back what it runs into, and the blast in front forces a heavy stagger for ${seconds(charge.fdur)} on
        whatever it didn't stagger. No damage: the +25% Damage is for your attacks over the next 6 s.`,
      ],
    };
  },
  adamant_area_buff_drone: () => ({ lines: [] }),
  adamant_area_buff_drone_improved: () => ({ lines: [] }),
  adamant_stance: () => ({ lines: [] }),

  broker_ability_focus: () => ({ lines: [] }),
  broker_ability_focus_improved: () => ({ lines: [] }),
  broker_ability_stimm_field: has => ({
    lines: [["Lasts", has("broker_ability_stimm_field_sub_1") ? "5 s, effects linger 15 s" : "20 s"]],
  }),
  broker_ability_punk_rage: has => {
    if (!has("broker_ability_punk_rage_sub_3")) return { lines: [] };
    const shout = ABILITY_HITS.broker_shout;
    return {
      lines: [["Forge's Bellow", `${shout.r} m all around, when it starts and when it ends`]],
      tables: [{ title: "What the shout staggers", headings: ["Enemy", "Close", `At ${shout.r} m`], rows: shoutTable(shout) }],
      notes: [`Anything it doesn't stagger gets a forced heavy stagger for ${seconds(shout.fdur)}. No damage.`],
    };
  },

  cryptic_discharge_base: () => discharge(false),
  cryptic_discharge: () => discharge(true),
  cryptic_precision_stance: () => ({ lines: [] }),
  cryptic_chordclaw: has => chordclaw(has),

  dauntless_ability_whip: has => whip(has),
  dauntless_ability_buff_drone: () => ({ lines: [] }),
  dauntless_ability_prayer: () => ({ lines: [["Lasts", "5 s, 12.5 m around you"]] }),
  dauntless_ability_banner: has => {
    const lines = [["Golden toughness", "Toughness over your max is kept, up to +100, while in sight of the icon"]];
    if (!has("dauntless_ability_banner_shout")) return { lines };
    const shout = ABILITY_HITS.banner_shout;
    return {
      lines: [...lines, ["Pious Rebuke", `${shout.r} m around the icon, ${shout.stacks} Sanctification`]],
      tables: [{ title: "What placing it staggers", headings: ["Enemy", "Close", `At ${shout.r} m`], rows: shoutTable(shout) }],
      notes: [`Anything it doesn't stagger gets a forced heavy stagger for ${seconds(shout.fdur)}.`],
    };
  },
  dauntless_ability_holy_grenade: () => ({ lines: [] }),
  dauntless_ability_syringe: has => ({
    lines: [
      [
        "Golden health",
        `100 to the ally, 25 to you${has("dauntless_ability_syringe_group_heal") ? ", 25 to other allies within 5 m" : ""}.
        After 10 s it drops 1 every 0.5 s. The game calls it Gilded Health.`,
      ],
    ],
  }),
};

function dash() {
  const dash = ABILITY_HITS.zealot_dash;
  return {
    lines: [
      ["Reach", `${dash.dist} m, hitting enemies within ${dash.r} m of you on the way`],
      ["Stopped by", "Carapace and Unyielding enemies"],
    ],
    notes: [
      "The dash itself does no damage: it makes what it runs through flinch. The damage bonus is for your next melee hit.",
    ],
  };
}

function psykerShout() {
  const shout = ABILITY_HITS.psyker_shout;
  const stats = abilityStats();
  const rows = enemyRows().map(([id, name]) => {
    const enemy = enemiesById[id];
    return [name, staggerByShout(shout.near, enemy, { stats }), staggerByShout(shout.peril, enemy, { stats })];
  });
  return {
    lines: [["Reach", `${shout.r} m in a narrow cone in front`]],
    tables: [{ title: "What it staggers up close", headings: ["Enemy", "No Peril", "100% Peril"], rows }],
    notes: [
      `Peril when you shout makes it up to twice as strong. It weakens with distance, to a quarter at ${shout.r} m. No damage:
      the talent that gave it damage isn't on the tree.`,
    ],
  };
}

function charge(key, has = () => false) {
  const charge = ABILITY_HITS[key];
  const lines = [["Reach", `${charge.dist} m, knocking back what's within ${charge.r} m, then a ${charge.blastR} m blast`]];
  lines.push(["Stopped by", key === "ogryn_charge_long" ? "Monstrosities only" : "Carapace and Unyielding enemies"]);
  const tables = [];
  if (has("ogryn_charge_applies_bleed")) {
    const stats = abilityStats();
    tables.push({
      title: "Pulverise: 5 Bleed on each enemy hit",
      headings: ["Enemy", "Bleed damage", "Charges to kill"],
      rows: singleTargetRows(enemy => stacksTotal("bleed", 5, enemy, stats), { head: false, stats }),
    });
  }
  return {
    lines,
    tables,
    notes: [
      `It does no damage itself${key === "ogryn_charge_long" ? ", and its knockback ignores stagger immunity" : ""}.
      ${has("ogryn_charge_applies_bleed") ? "Only the Bleed hurts." : ""}`,
    ],
  };
}

function discharge(improved) {
  const discharge = ABILITY_HITS.discharge;
  const stats = abilityStats();
  const reach = improved ? `${discharge.emitterR} m` : `${discharge.r.join(" / ")} m for 1 / 2 / 3 charges`;
  const shockOn = enemy => shockTotal(discharge.shock, enemy, stats);
  const pox = enemiesById[ABILITY_HORDE];
  const poxShock = shockOn(pox);
  const poxHealth = enemyHealth(pox);
  return {
    lines: [
      ["Reach", `${reach} all around`],
      ["Electrocuted", `${seconds(discharge.shock.dur)}, a hit every ${seconds(discharge.shock.every)} on average`],
      ["Poxwalkers", `${whole(poxShock)} damage each of ${whole(poxHealth)} health: ${poxShock >= poxHealth ? "they die" : "none die"}`],
    ],
    tables: [
      {
        title: "Shock damage on one enemy",
        headings: ["Enemy", "Damage", "Uses to kill"],
        rows: singleTargetRows(enemy => shockOn(enemy), { head: false, stats }),
      },
    ],
    notes: ["Everyone in reach is stunned while electrocuted. The blast itself does no damage, only the shock does."],
  };
}

// The Chordclaw: one Powerful strike that rips once more into whatever stopped it, a wide sweep, or three quick stabs.
function chordclaw(has) {
  const claw = ABILITY_HITS.chordclaw;
  // Its buff while you hold it (cryptic_buff_templates.lua cryptic_chordclaw): the text gives +50% Rending, the code also
  // adds +30% Melee Damage. The Rending is 1 times a multiplier of 0.5 there, so the tree data shows it as 1.
  const stats = abilityStats({ melee_damage: 0.3, melee_rending_multiplier: 0.5 });
  const crit = !!claw.crit;
  const tables = [];
  const lines = [];
  const pox = enemiesById[ABILITY_HORDE];

  if (has("cryptic_chordclaw_horizontal_swipe")) {
    const horde = sweepThroughHorde(claw.horizontal, { crit, stats });
    lines.push(["Axial Slash in a horde", `reaches ${horde.reached} Poxwalkers, kills ${horde.killed} with one sweep`]);
    tables.push({
      title: "Axial Slash, on the head",
      headings: ["Enemy", "Damage", "Uses to kill"],
      rows: singleTargetRows((enemy, hit) => abilityHit(claw.horizontal, enemy, hit), { crit, stats }),
    });
  } else if (has("cryptic_chordclaw_quick_stab_combo")) {
    const stabs = (enemy, hit) =>
      3 * abilityHit(claw.stab, enemy, hit) + stacksTotal("bleed", 6, enemy, stats);
    tables.push({
      title: "Probing Strikes: 3 stabs on the head, plus 6 Bleed",
      headings: ["Enemy", "Damage", "Uses to kill"],
      rows: singleTargetRows(stabs, { crit, stats }),
    });
  }
  if (!has("cryptic_chordclaw_horizontal_swipe")) {
    // Elites and the like stop the strike, and it sticks in them for the rip. A horde sweep goes on until its cleave runs out.
    const strike = (enemy, hit) => abilityHit(claw.main, enemy, hit) + abilityHit(claw.rip, enemy, hit);
    const horde = sweepThroughHorde(claw.main, { crit, stats });
    lines.push(["Strike in a horde", `reaches ${horde.reached} Poxwalkers, kills ${horde.killed}`]);
    tables.push({
      title: `${has("cryptic_chordclaw_quick_stab_combo") ? "Held: " : ""}Strike and rip, on the head`,
      headings: ["Enemy", "Damage", "Uses to kill"],
      rows: singleTargetRows(strike, { crit, stats }),
    });
  }
  if (has("cryptic_chordclaw_consecutive_bonus")) lines.push(["Slice and Dice", "+20% for each use within 5 s, up to +60% (not counted here)"]);
  lines.push(["Hidden", "+30% Melee Damage while you hold it, on top of the text's Rending"]);
  return {
    lines,
    tables,
    notes: [
      `Every hit is a guaranteed crit (counted). ${
        has("cryptic_chordclaw_horizontal_swipe")
          ? "The sweep has no stop on Elites: it cuts until its cleave runs out."
          : "The strike sticks in Elites, Specialists, Monstrosities and Captains and rips once more; in a horde it keeps cutting until its cleave runs out."
      } Poxwalker health ${whole(enemyHealth(pox))}.`,
    ],
  };
}

function whip(has) {
  const whip = ABILITY_HITS.whip;
  const stats = abilityStats();
  const focused = has("dauntless_ability_whip_focused_attacks");
  const holy = has("dauntless_ability_whip_holy_debuff");
  const lash = focused ? whip.flay : whip.near;
  const after = enemy =>
    focused ? stacksTotal("bleed", 6, enemy, stats) : holy ? 0 : shockTotal(whip.shock, enemy, stats);
  const lashes = (enemy, hit) => abilityHit(lash, enemy, { ...hit, head: false }) + after(enemy);
  const pox = enemiesById[ABILITY_HORDE];
  const poxDamage = lashes(pox, { stats });
  const lines = [
    ["Reach", `${whip.r} m, in a ${focused ? "narrow line" : "wide arc"}. Full strength up close, a quarter at the tip.`],
    [
      "After the lash",
      focused
        ? "6 Bleed"
        : holy
          ? "8 Sanctification (not counted)"
          : `Electrocuted for ${seconds(whip.shock.dur)}. The shock reaches ${whip.shockR} m, past the lash, so everyone hit gets it.`,
    ],
    ["Poxwalkers", `${whole(poxDamage)} each of ${whole(enemyHealth(pox))} health, up close`],
  ];
  return {
    lines,
    tables: [
      {
        title: `One lash up close${focused ? " and its Bleed" : holy ? "" : " and its shock"}`,
        headings: ["Enemy", "Damage", "Lashes to kill"],
        rows: singleTargetRows(lashes, { head: false, stats }),
      },
    ],
    notes: ["It always lands on the body. Every enemy in its arc is hit at full strength, there's no cleave limit."],
  };
}

// The Skitarius force field is a Blitz, but it sits with the abilities here.
function forceFieldEffect(has) {
  const field = ABILITY_HITS.force_field;
  const stats = abilityStats();
  const longer = has("cryptic_force_field_duration_increase");
  const bursts = longer ? 3 : 2;
  const lines = [
    ["Blocks", "all ranged damage, for " + seconds(longer ? field.longer : field.dur) + ". Not melee."],
    ["Bursts", `${bursts}: ${longer ? "start, middle and end" : "start and end"}, electrocuting everyone within ${field.r} m`],
  ];
  if (has("cryptic_force_field_capacitance_restore")) lines.push(["Kinetic Repulsion", "2.5% Capacitance per absorbed attack, up to 75%"]);
  return {
    lines,
    tables: [
      {
        title: `Shock from all ${bursts} bursts`,
        headings: ["Enemy", "Damage", "Uses to kill"],
        rows: singleTargetRows(enemy => bursts * shockTotal(field.shock, enemy, stats), { head: false, stats }),
      },
    ],
    notes: [],
  };
}

// Some modifiers swap in their own copy of the ability (for its charges or cooldown). The box describes the one they change.
const ABILITY_UPGRADES = {
  zealot_additional_charge_of_ability: "zealot_attack_speed_post_ability",
  zealot_increased_duration: "zealot_stealth",
  psyker_shield_extra_charge: "psyker_combat_ability_force_field",
  psyker_sphere_shield: "psyker_combat_ability_force_field",
};

// Everything the box shows: one entry per ability on the build (Sisters can have several).
// Follows the difficulty picker, like Damage I deal: only the cheat sheet's scores are fixed on Havoc 40.
function abilityEffects() {
  return (() => {
    const taken = takenIds();
    const has = id => taken.has(id);
    const kindOf = ability => ABILITY_UPGRADES[ability.t] || ability.t;
    const shown = chosenAbilities("c").filter(ability => !ability.dummy && ABILITY_EFFECTS[kindOf(ability)]);
    const entries = shown.map(ability => {
      const id = kindOf(ability);
      const node = abilityNode(id);
      const base = node ? null : (currentClass().built || []).find(talent => talent.t === id);
      return {
        id,
        name: gameText(node?.n || base?.n || ability.n),
        text: node?.ds || base?.ds || "",
        modifiers: modifiersOf(id),
        recharge: abilityRecharge(ability, false),
        faith: build.cls === "dauntless" ? ability.use : null,
        ...ABILITY_EFFECTS[id](has),
      };
    });
    if (has("cryptic_grenade_ability_force_field")) {
      const node = abilityNode("cryptic_grenade_ability_force_field");
      const blitz = (currentClass().abil || []).find(ability => ability.t === node.t);
      entries.push({
        id: node.t,
        name: gameText(node.n),
        text: node.ds,
        blitz: true,
        modifiers: takenTalents().filter(talent => /^cryptic_force_field_/.test(talent.t)),
        recharge: blitz ? abilityRecharge(blitz, false) : null,
        ...forceFieldEffect(has),
      });
    }
    return entries;
  })();
}
