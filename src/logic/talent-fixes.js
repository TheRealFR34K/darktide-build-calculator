// Talents whose raw numbers in the game's files aren't what you get.
//
// Some are stored as 100% and scaled down by a function while you play. Others share one buff with their keystone,
// so the export lists the keystone's whole bonus on every upgrade. Each talent here gets only what it really adds.
//
// "stack": v for each stack. "scale": v is the full bonus at m stacks, and fewer stacks give part of it.

const adds = (s, v, k, m, extra) => ({ s, v, k, m, ty: "additive_multiplier", ...extra });
const multiplies = (s, v, k, m, extra) => ({ s, v, k, m, ty: "multiplicative_multiplier", ...extra });
const flatBonus = (s, v, k, m, extra) => ({ s, v, k, m, ty: "value", ...extra });

const precisionBonus = stacks => [
  adds("damage", 0.01, "stack", stacks),
  adds("critical_strike_damage", 0.02, "stack", stacks),
  adds("weakspot_damage", 0.025, "stack", stacks),
];

// These aren't real stats. kills.js reads them to know what each hit puts on the enemy while the switch is on.
const onHit = (what, v, extra) => flatBonus(what + "_hit", v, "proc", 1, extra);

const TALENT_FIXES = {
  // Veteran
  veteran_combat_ability_elite_and_special_outlines: [
    adds("ranged_damage", 0.25, "cond", 1),
    adds("ranged_weakspot_damage", 0.25, "cond", 1),
    adds("ranged_impact_modifier", 0.5, "cond", 1),
  ],
  veteran_combat_ability_revive_nearby_allies: [], // the cost and radius changes are only named in its files, never used
  veteran_snipers_focus: [
    adds("ranged_finesse_modifier_bonus", 0.075, "stack", 10),
    adds("reload_speed", 0.01, "stack", 10),
  ],
  veteran_reload_speed_on_elite_kill: [adds("reload_speed", 0.3, "proc", 1)],
  veteran_improved_tag: [multiplies("damage_taken_multiplier", 1.05, "stack", 4)],
  veteran_improved_tag_more_damage: [multiplies("damage_taken_multiplier", 1.05, "stack", 2)],

  // Zealot
  zealot_more_damage_when_low_on_stamina: [
    adds("melee_damage", 0.2, "scale", undefined, { b: "zealot_more_power_when_low_on_stamina" }),
  ],
  zealot_crits_reduce_toughness_damage: [multiplies("toughness_damage_taken_multiplier", 0.6, "proc", 1, { d: 4 })],
  zealot_weakspot_damage_reduction: [multiplies("damage_taken_multiplier", 0.85, "proc", 1, { d: 4 })],
  zealot_ally_damage_taken_reduced: [multiplies("damage_taken_multiplier", 0.4, "proc", 1, { d: 4 })],
  zealot_hits_grant_stacking_damage: [adds("melee_damage", 0.04, "stack", 5, { d: 5 })],
  zealot_stacking_melee_damage_after_dodge: [adds("melee_damage", 0.05, "stack", 3, { d: 8 })],
  zealot_bled_enemies_take_more_damage: [multiplies("damage_taken_multiplier", 1.15, "proc", 1, { d: 5 })],
  zealot_elite_kills_empowers: [adds("damage", 0.1, "proc", 1, { d: 5 })],
  zealot_weapon_special_damage: [adds("melee_damage", 0.2, "proc", 1, { d: 5 })],
  zealot_fanatic_rage_improved: [flatBonus("critical_strike_chance", 0.1, "proc", 1, { d: 8 })],
  zealot_resist_death_fire: [onHit("burn_on_melee", 3), onHit("burn_on_ranged", 1)],
  zealot_fanatic_rage: [flatBonus("critical_strike_chance", 0.15, "proc", 1, { d: 8 })],

  // Psyker
  // 4% damage and 8% less peril for each Warp Charge. You hold 4, or 6 with Warp Battery (see talentBuffs in stats.js).
  psyker_passive_souls_from_elite_kills: [adds("damage", 0.24, "scale", 6, { b: "psyker_souls_increase_damage" })],
  psyker_reduced_warp_charge_cost_and_venting_speed: [multiplies("warp_charge_amount", 0.52, "scale", 6)],
  psyker_throwing_knives_cast_speed: [
    adds("grenade_ability_resource_regen_modifier", 0.3, "on", undefined, { b: "psyker_reduced_throwing_knife_cooldown" }),
  ],
  psyker_kills_stack_other_weapon_damage: [
    adds("damage", 0.05, "stack", 5, { d: 10, b: "psyker_cycle_stacking_non_warp_damage" }),
    adds("warp_damage", -0.05, "stack", 5, { d: 10, b: "psyker_cycle_stacking_non_warp_damage" }),
    adds("warp_damage", 0.05, "stack", 5, { d: 10, b: "psyker_cycle_stacking_warp_damage" }),
  ],
  psyker_discharge_damage_debuff: [multiplies("damage_taken_multiplier", 1.1, "proc", 1, { d: 8 })],
  psyker_new_mark_passive: [adds("movement_speed", 0.2, "proc", 1, { d: 2.5 }), ...precisionBonus(15)],
  psyker_mark_increased_max_stacks: precisionBonus(10),
  psyker_mark_increased_duration: [],

  // Ogryn
  ogryn_staggering_increases_damage: [adds("melee_damage_taken_modifier", 0.15, "proc", 1, { d: 5, tb: true })],
  ogryn_fully_charged_attacks_gain_damage_and_stagger: [
    adds("melee_damage", 0.3, "cond"),
    adds("melee_impact_modifier", 0.3, "cond"),
  ],
  ogryn_blo_wield_speed: [adds("ranged_attack_speed", 0.15, "scale", 1, { b: "ogryn_blo_fire_rate" })],
  ogryn_leadbelcher_no_ammo_chance: [adds("ranged_damage", 0.02, "stack", 10, { d: 10 })],
  ogryn_blo_ally_ranged_buffs: [adds("ranged_damage", 0.15, "proc", 1, { d: 8 })],
  ogryn_damage_taken_by_all_increases_strength_tdr: [
    adds("power_level_modifier", 0.02, "stack", 5, { d: 10 }),
    multiplies("toughness_damage_taken_multiplier", 0.85, "proc", 1, { d: 10, b: "defense_max" }),
  ],
  ogryn_multi_hits_grant_reload_speed: [adds("reload_speed", 0.15, "proc", 1)],
  ogryn_melee_attacks_give_mtdr: [multiplies("melee_damage_taken_multiplier", 0.96, "stack", 5)],
  ogryn_kills_grant_crit_chance: [flatBonus("critical_strike_chance", 0.02, "stack", 8, { d: 12 })],
  ogryn_revenge_damage: [adds("damage", 0.15, "proc", 1, { d: 5 })],
  ogryn_block_all_attacks: [adds("melee_damage", 0.2, "proc", 1)],
  ogryn_stacking_attack_speed: [adds("melee_attack_speed", 0.025, "stack", 5, { d: 5 })],
  ogryn_melee_improves_ranged: [adds("ranged_damage", 0.03, "stack", 5, { d: 10 })],
  ogryn_special_ammo_fire_shots: [onHit("burn_on_ranged", 4)],
  ogryn_carapace_armor: [
    adds("toughness_replenish_modifier", 0.03, "stack", 10),
    multiplies("toughness_damage_taken_multiplier", 0.97, "stack", 10),
  ],
  ogryn_carapace_armor_more_toughness: [adds("toughness_replenish_modifier", 0.025, "stack", 10)],
  ogryn_knocked_allies_grant_damage_reduction: [multiplies("damage_taken_multiplier", 0.4, "scale", 3)],
  ogryn_nearby_bleeds_reduce_damage_taken: [multiplies("damage_taken_multiplier", 0.7, "scale", 6)],
  ogryn_heavy_hitter_max_stacks_improves_toughness: [adds("toughness_melee_replenish", 0.15, "stack", 8)],
  ogryn_heavy_hitter_max_stacks_improves_attack_speed: [adds("attack_speed", 0.1, "proc", 1)],

  // Arbitrator
  adamant_terminus_warrant: [
    adds("melee_power_level_modifier", 0.1, "proc", 1, { d: 12, b: "melee_justice" }),
    multiplies("toughness_damage_taken_multiplier", 0.8, "proc", 1, { d: 12, b: "melee_justice" }),
    adds("ranged_power_level_modifier", 0.1, "proc", 1, { d: 12, b: "ranged_justice" }),
    adds("ranged_max_hit_mass_attack_modifier", 0.5, "proc", 1, { d: 12, b: "ranged_justice" }),
  ],
  adamant_terminus_warrant_improved_combined: [
    adds("melee_attack_speed", 0.1, "proc", 1, { d: 12 }),
    adds("ranged_attack_speed", 0.1, "proc", 1, { d: 12 }),
    flatBonus("critical_strike_chance", 0.1, "proc", 1, { d: 12 }),
  ],
  adamant_forceful: [
    adds("impact_modifier", 0.05, "stack", 10, { d: 5 }),
    multiplies("damage_taken_multiplier", 0.975, "stack", 10, { d: 5 }),
  ],
  adamant_staggers_reduce_damage_taken: [multiplies("damage_taken_multiplier", 0.97, "stack", 5, { d: 8 })],
  adamant_elite_special_kills_reload_speed: [adds("reload_speed", 0.2, "proc", 1)],
  adamant_pinning_dog_kills_buff_allies: [multiplies("toughness_damage_taken_multiplier", 0.8, "proc", 1, { d: 5 })],
  adamant_forceful_ability_damage: [adds("power_level_modifier", 0.025, "stack", 10, { d: 12 })],
  adamant_stance_elite_kills_stack_damage: [adds("damage", 0.075, "stack", 6, { d: 12 })],
  adamant_charge: [adds("damage", 0.25, "proc", 1, { d: 6 }), adds("impact_modifier", 0.5, "proc", 1, { d: 6 })],
  adamant_stance: [
    adds("power_level_modifier", 0.2, "proc", 1, { d: 10 }),
    multiplies("damage_taken_multiplier", 0.3, "proc", 1, { d: 10 }),
  ],
  adamant_drone_buff_talent: [
    adds("attack_speed", 0.1, "proc", 1, { d: 20 }),
    multiplies("toughness_damage_taken_multiplier", 0.7, "proc", 1, { d: 20 }),
  ],
  adamant_stacking_weakspot_strength: [adds("weakspot_power_level_modifier", 0.02, "stack", 8, { d: 10 })],
  adamant_pinning_dog_bonus_moving_towards: [
    adds("damage", 0.1, "proc", 1, { d: 5 }),
    adds("movement_speed", 0.1, "proc", 1, { d: 5 }),
  ],
  adamant_crit_chance_on_kill: [flatBonus("critical_strike_chance", 0.02, "stack", 8, { d: 10 })],
  adamant_pinning_dog_elite_damage: [
    adds("damage_vs_elites", 0.15, "proc", 1, { d: 8 }),
    adds("damage_vs_specials", 0.15, "proc", 1, { d: 8 }),
  ],
  adamant_stacking_damage: [adds("damage", 0.02, "stack", 5, { d: 5 })],
  adamant_staggering_enemies_take_more_damage: [
    adds("melee_damage_taken_modifier", 0.15, "proc", 1, { d: 5, tb: true }),
  ],

  // Hive Scum
  broker_passive_reload_speed_on_close_kill: [adds("reload_speed", 0.3, "proc", 1, { d: 8 })],
  broker_passive_ramping_backstabs: [adds("melee_power_level_modifier", 0.1, "stack", 5)],
  broker_keystone_vultures_mark_on_kill: [
    adds("ranged_damage", 0.05, "stack", 3, { d: 8 }),
    flatBonus("ranged_critical_strike_chance", 0.05, "stack", 3, { d: 8 }),
    adds("movement_speed", 0.05, "stack", 3, { d: 8 }),
  ],
  broker_passive_damage_on_reload: [adds("ranged_damage", 0.02, "stack", 11, { d: 7 })],
  broker_passive_crit_grants_damage: [adds("melee_damage", 0.005, "stack", 30)],
  broker_passive_melee_damage_carry_over: [],
  broker_passive_damage_after_toxined_enemies: [adds("damage", 0.05, "stack", 3)],
  broker_passive_dr_damage_tradeoff_on_stamina: [
    multiplies("damage_taken_multiplier", 0.8, "scale", 10, { b: "stamina_left" }),
    adds("melee_damage", 0.2, "scale", 10, { b: "stamina_spent" }),
  ],
  broker_keystone_adrenaline_junkie: [
    adds("melee_attack_speed", 0.1, "proc", 1, { d: 10 }),
    adds("melee_damage", 0.25, "proc", 1, { d: 10 }),
  ],
  broker_keystone_adrenaline_junkie_sub_3: [],
  broker_keystone_adrenaline_junkie_sub_4: [],
  broker_keystone_adrenaline_junkie_sub_5: [],
  broker_keystone_chemical_dependency: [adds("combat_ability_resource_regen_modifier", 0.1, "stack", 3)],
  broker_keystone_chemical_dependency_sub_1: [flatBonus("critical_strike_chance", 0.05, "stack", 3)],
  broker_keystone_chemical_dependency_sub_2: [multiplies("toughness_damage_taken_multiplier", 0.95, "stack", 3)],
  broker_keystone_chemical_dependency_sub_3: [],
  broker_ability_punk_rage: [
    adds("melee_power_level_modifier", 0.35, "proc", 1, { d: 10 }),
    adds("melee_attack_speed", 0.2, "proc", 1, { d: 10 }),
    multiplies("damage_taken_multiplier", 0.75, "proc", 1, { d: 10 }),
  ],
  broker_ability_punk_rage_sub_1: [adds("melee_heavy_rending_multiplier", 0.25, "cond", 1)],
  broker_ability_punk_rage_sub_2: [
    adds("max_hit_mass_attack_modifier", 0.5, "cond", 1),
    adds("max_hit_mass_impact_modifier", 0.5, "cond", 1),
    adds("melee_power_level_modifier", 0.025, "stack", 10),
  ],
  broker_ability_punk_rage_sub_4: [],
  broker_ability_focus_improved: [
    adds("sprint_movement_speed", 0.2, "proc", 1, { d: 10 }),
    multiplies("sprinting_cost_multiplier", 0, "proc", 1, { d: 10 }),
  ],
  broker_ability_focus_sub_2: [
    adds("ranged_rending_multiplier", 0.15, "cond", 1),
    adds("ranged_damage", 0.03, "stack", 5),
  ],
  broker_ability_focus_sub_3: [],

  // Skitarius. The charges go up to 3, and their toughness resistance adds up: 10% + 2.5% each.
  cryptic_dissector: [
    adds("damage", 0.025, "stack", 6),
    multiplies("toughness_damage_taken_multiplier", 0.85, "scale", 6),
  ],
  cryptic_dissector_crit_attack_speed: [
    flatBonus("critical_strike_chance", 0.015, "stack", 6),
    adds("melee_attack_speed", 0.015, "stack", 6),
  ],
  cryptic_overload_keystone_permastack: [
    adds("damage", 0.15, "proc", 1, { b: "8_overloads" }),
    multiplies("toughness_damage_taken_multiplier", 0.8, "proc", 1, { b: "16_overloads" }),
  ],
  cryptic_stacking_tdr: [multiplies("toughness_damage_taken_multiplier", 0.85, "scale", 6, { d: 5 })],
  cryptic_electrocution_applies_brittleness: [
    adds("rending_multiplier", 0.025, "stack", 16, { d: 5, b: "rending_debuff", tb: true }),
  ],
  cryptic_stamina_increases_damage: [adds("damage", 0.15, "proc", 1, { d: 4 })],
  cryptic_elite_kills_damage: [adds("damage", 0.05, "stack", 4, { d: 15 })],
  cryptic_redline_strength: [adds("power_level_modifier", 0.05, "stack", 5, { d: 10 })],
  cryptic_redline: [flatBonus("ability_extra_charges", 1, "on")],
  cryptic_redline_rending: [adds("rending_multiplier", 0.15, "cond", undefined, { b: "cryptic_redline" })],
  cryptic_hybrid_damage: [
    adds("ranged_damage", 0.03, "stack", 5, { d: 8, b: "melee_kills" }),
    adds("melee_damage", 0.03, "stack", 5, { d: 8, b: "ranged_kills" }),
  ],
  cryptic_melee_attacks_give_melee_attack_speed: [adds("melee_attack_speed", 0.025, "stack", 5, { d: 3 })],
  cryptic_stacking_melee_damage: [adds("damage", 0.03, "stack", 5, { d: 8 })],
  cryptic_next_hit_all_damage_on_dodge: [
    adds("melee_damage", 0.15, "proc", 1),
    adds("ranged_damage", 0.15, "proc", 1),
  ],
  cryptic_precision_stance_damage_on_elite_kill: [adds("damage", 0.05, "stack", 5, { d: 10 })],
  cryptic_chordclaw: [adds("melee_damage", 0.3, "proc", 1), adds("melee_rending_multiplier", 0.5, "proc", 1)],
  cryptic_tdr_based_on_charge: [
    multiplies("toughness_damage_taken_multiplier", 0.9, "on"),
    multiplies("toughness_damage_taken_multiplier", 0.825 / 0.9, "scale", 3),
  ],
  cryptic_damage_vs_electrocuted_scaling_on_charge: [
    adds("damage_vs_electrocuted", 0.1, "on"),
    adds("damage_vs_electrocuted", 0.05, "stack", 3),
  ],

  // Sister
  dauntless_passive_aoe_push_and_attack_speed_on_resource_consumption: [
    adds("attack_speed", 0.1, "proc", 1, { d: 6 }),
    adds("movement_speed", 0.05, "proc", 1, { d: 6 }),
  ],
  dauntless_passive_toughness_boost: [
    multiplies("toughness_damage_taken_multiplier", 0.85, "scale", undefined, {
      d: 5,
      b: "dauntless_passive_toughness_and_tdr",
    }),
  ],
  dauntless_passive_ranged_specials_and_elite_kills_give_tdr: [
    multiplies("toughness_damage_taken_multiplier", 0.8, "scale", 20),
  ],
  dauntless_keystone_auto_chastise_abilities: ["combat", "grenade"].map(ability =>
    adds(`${ability}_ability_resource_cost_per_use_modifier`, -0.01, "stack", 12, {
      d: 5,
      b: "dauntless_keystone_auto_chastise_stack",
    }),
  ),
  dauntless_passive_damage_on_melee_multi_hit: [adds("damage", 0.15, "proc", 1, { d: 4 })],
  dauntless_passive_heavy_attacks_increases_heavy_attacks_damage: [
    adds("melee_heavy_power_level_modifier", 0.03, "stack", 4, { d: 5 }),
  ],
  dauntless_passive_strength_on_ability_used: [adds("power_level_modifier", 0.1, "proc", 1, { d: 10 })],
  dauntless_passive_ally_ranged_on_ability: [
    adds("damage", 0.15, "proc", 1, { d: 10 }),
    adds("movement_speed", 0.05, "proc", 1, { d: 10 }),
  ],
  dauntless_passive_rending_on_weakspot_hit: [adds("melee_rending_multiplier", 0.04, "stack", 3, { d: 4 })],
  dauntless_passive_melee_hits_dmg: [adds("melee_damage", 0.03, "stack", 5, { d: 8 })],
  dauntless_passive_power_level_and_damage_reduction_on_corruption_heal: [
    adds("power_level_modifier", 0.1, "proc", 1, { d: 10, b: "healing" }),
    multiplies("damage_taken_multiplier", 0.9, "proc", 1, { d: 10, b: "suffering" }),
  ],
  dauntless_passive_ranged_holy_debuff: [onHit("sanctification_on_ranged", 4, { d: 8 })],
  dauntless_ability_prayer_holy: [onHit("sanctification_on_any", 2, { d: 10 })],
  dauntless_passive_allies_get_toughness_replenishment_and_corruption_resistance: [
    adds("toughness_replenish_modifier", 0.2, "on"),
    multiplies("corruption_taken_multiplier", 0.8, "on"),
  ],
  dauntless_passive_melee_faith_scaling: [
    adds("damage", 0.15, "scale", 10, { b: "faith_left" }),
    multiplies("damage_taken_multiplier", 0.85, "scale", 10, { b: "faith_spent" }),
  ],
  dauntless_passive_reduced_damage_taken_based_on_current_ability_resource: [
    multiplies("damage_taken_multiplier", 0.8, "scale", 10),
  ],
  dauntless_passive_sanctification_defense: [multiplies("toughness_damage_taken_multiplier", 0.85, "scale", 5)],
  dauntless_passive_attack_speed_based_on_faith: [adds("attack_speed", 0.025, "stack", 5)],
};

// Hallowed Blade needs to know if the sword is blessed.
for (const weapon of GAME.weapons) {
  const [blessed] = weapon.blessed || [];
  if (blessed?.b === "melee_power_bonus_on_bless") weapon.blessed.push(flatBonus("blessed_blade", 1, "cond", 1, { b: blessed.b }));
}

for (const { nodes, built } of Object.values(GAME.classes)) {
  for (const talent of [...nodes, ...built]) {
    if (TALENT_FIXES[talent.t]) talent.b = TALENT_FIXES[talent.t].map(buff => ({ b: talent.t, ...buff }));
    for (const buff of asList(talent.b)) {
      // You can hold more of these, but only one works at a time.
      if (buff.b === "psyker_empowered_grenades_passive_visual_buff") buff.m = 1;
      if (buff.b !== "dauntless_keystone_radiance_stack") continue;
      // Radiance is stored with one more stack than you can have.
      buff.m = 25;
      if (buff.k === "cond") buff.k = "stack";
    }
  }
}
