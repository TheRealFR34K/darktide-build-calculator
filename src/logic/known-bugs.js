// Talents and blessings that don't do what their text says, found by Keet: https://cogmaxxing.github.io/bugs.html
// Only the ones we could also find in the game's code are here. None were tested in the game by us.
// The details stay on Keet's page, so these only say which kind each one is.

const BUGGED_TALENTS = [
  "zealot_resist_death_fire",
  "psyker_empowered_grenades_passive_improved",
  "psyker_shield_stun_passive",
  "cryptic_toughness_on_damage_taken",
  "dauntless_passive_burn_on_melee_hit",
  "dauntless_ability_holy_grenade_smoke",
  "dauntless_passive_sanctification_toughness_damage_taken",
  "dauntless_keystone_auto_chastise",
  "adamant_charge",
  "cryptic_grenade_ability_arc_grenade", // first arcs read breed.breed_tags, which no enemy has, so Elites aren't preferred. Found by FR34K.
];

const TEXT_IS_OFF = [
  "veteran_continous_hits_apply_rending",
  "veteran_combat_ability_coherency_outlines",
  "veteran_toughness_bonus_leaving_invisibility",
  "veteran_increased_weakspot_power_after_combat_ability",
  "veteran_increased_close_damage_after_combat_ability",
  "veteran_replenish_toughness_and_boost_allies",
  "veteran_snipers_focus_toughness_bonus",
  "zealot_bolstering_prayer",
  "zealot_ally_damage_taken_reduced",
  "psyker_ability_increase_brain_burst_speed",
  "psyker_smite_on_hit",
  "psyker_spread_warpfire_on_kill",
  "psyker_empowered_ability",
  "psyker_warpfire_generate_souls",
  "psyker_killing_enemy_with_warpfire_boosts",
  "ogryn_multi_hits_grant_reload_speed",
  "ogryn_carapace_armor",
  "ogryn_revenge_damage",
  "ogryn_melee_attacks_give_mtdr",
  "adamant_grenade_improved",
  "adamant_shock_mine",
  "adamant_hitting_multiple_gives_tdr",
  "adamant_drone_debuff_talent",
  "adamant_dog_applies_brittleness",
  "adamant_staggered_enemies_deal_less_damage",
  "broker_passive_restore_toughness_on_close_ranged_kill",
  "broker_passive_replenish_toughness_on_ranged_toughness_damage",
  "broker_ability_punk_rage",
  "broker_keystone_vultures_mark_dodge_on_ranged_crit",
  "broker_ability_punk_rage_sub_3",
  "broker_ability_punk_rage_sub_4",
  "cryptic_ammo_aura",
  "dauntless_ability_prayer",
  "dauntless_ability_syringe_cleanse",
  "veteran_smoke_grenade",
  "zealot_flame_grenade",
  "zealot_increased_duration",
  "zealot_shared_fanatic_rage",
  "zealot_uninterruptible_no_slow_heavies",
  "zealot_bled_enemies_take_more_damage",
  "psyker_chain_lightning_improved_target_buff",
  "psyker_new_mark_passive",
  "psyker_toughness_on_melee",
  "ogryn_carapace_armor_trigger_on_zero_stacks",
  "ogryn_leadbelcher_cooldown_reduction",
  "ogryn_taunt_shout",
  "ogryn_taunt_staggers_reduce_cooldown",
  "adamant_staggers_reduce_damage_taken",
  "adamant_execution_order_permastack",
  "dauntless_passive_unkillable_revive",
  "dauntless_passive_double_tag_taunt",
  "dauntless_ability_prayer_bubble",
  "dauntless_passive_power_level_and_damage_reduction_on_corruption_heal",
];

// The same for blessings, by the end of their id. One entry can cover a blessing on every weapon that has it.
const BUGGED_BLESSINGS = [
  "chainsword_2h_p2_rending_vs_staggered",
  "chainsword_2h_p2_bleed_on_activated_hit",
  "powermaul_p1_block_has_chance_to_stun",
  "powermaul_p1_staggering_hits_has_chance_to_stun",
  "powermaul_p2_block_has_chance_to_stun",
  "powermaul_shield_p1_block_has_chance_to_stun",
  "ogryn_thumper_p2_power_bonus_on_continuous_fire",
  "ogryn_thumper_p2_explosion_radius_bonus_on_continuous_fire",
  "ogryn_thumper_p3_power_bonus_on_continuous_fire",
  "ogryn_thumper_p3_toughness_on_continuous_fire",
];

const BLESSING_TEXT_IS_OFF = [
  "forcesword_2h_p1_warp_charge_power_bonus",
  "_reduce_fixed_overheat_amount_parent",
  "_power_bonus_on_first_attack",
  "_suppression_on_close_kill",
  "ogryn_gauntlet_p1_crit_chance_bonus_on_melee_kills",
  "_stagger_count_bonus_damage",
  "plasmagun_p1_crit_chance_scaled_on_heat",
  "_chained_weakspot_hits_increases_crit_chance",
  "_power_scales_with_clip_percentage",
  "crossbow_p1_power_bonus_on_continuous_fire",
  "forcestaff_p2_power_bonus_on_continuous_fire",
  "ogryn_heavystubber_p2_toughness_on_continuous_fire",
  "flamer_p1_ammo_from_reserve_on_crit",
  "flamer_pistol_p1_ammo_from_reserve_on_crit",
  "galvanic_rifle_p1_chained_weakspot_hits_increases_power",
  "stubrevolver_p1_chained_weakspot_hits_increases_power",
  "ogryn_thumper_p1_pass_past_armor_on_weapon_special",
  "ogryn_thumper_p2_pass_past_armor_on_weapon_special",
  "ogryn_thumper_p3_pass_past_armor_on_weapon_special",
  "ogryn_thumper_p2_weakspot_projectile_hit_increases_reload_speed",
];

// The part of Keet's page for each class.
const KEET_SECTIONS = {
  veteran: "veteran",
  zealot: "zealot",
  psyker: "psyker",
  ogryn: "ogryn",
  adamant: "arbitrator",
  broker: "hive-scum",
  cryptic: "skitarius",
  dauntless: "sister-novitiate",
};

const KEET_BUG_PAGE = "https://cogmaxxing.github.io/bugs.html";
const KEET_WEAPONS_SECTION = "weapons-and-the-game";

function knownBlessingBug(blessingId) {
  const listed = endings => endings.some(ending => (blessingId || "").endsWith(ending));
  if (listed(BUGGED_BLESSINGS)) return "bug";
  return listed(BLESSING_TEXT_IS_OFF) ? "text" : null;
}

// "bug", "text" or null.
function knownBug(talentId) {
  if (BUGGED_TALENTS.includes(talentId)) return "bug";
  return TEXT_IS_OFF.includes(talentId) ? "text" : null;
}

// Weapons that don't do what the game shows, from Keet's page (or found by us and listed there). Only the ones whose code we
// read ourselves are here. `ids` matches a whole family (dual_stubpistols_p1) or one mark (lasgun_p2_m2). `card` is the anchor
// of Keet's card, or null until there is one.
const BUGGED_WEAPONS = [
  {
    ids: ["dual_stubpistols_p1"],
    kind: "bug",
    what: "Unarmoured headshots and crits are weaker than intended: the game's damage table lists Unarmoured twice and keeps the lower value. Confirmed in game: 635 instead of 735 on a headshot.",
    credit: "FR34K",
    card: "dual-stub-pistols-weakspots-on-unarmoured",
  },
  {
    ids: ["galvanic_rifle_p1"],
    kind: "bug",
    what: "Critical shots don't get their extra damage and stagger against armour: the bonus sits in a spot the game never reads. Confirmed in game.",
    credit: "Keet",
    card: "galvanic-rifle-the-critical-bonus-against-armor",
  },
  {
    ids: ["meltagun_p1"],
    kind: "bug",
    what: "Stability changes nothing: none of its recoil or spread values are the kind the Stability bar can scale.",
    credit: "Keet",
    card: "meltagun-stability",
  },
  {
    ids: ["meltagun_p1"],
    kind: "bug",
    what: "Climbing a ledge in the 0.2 s between pressing a braced shot and the shot leaves the gun stuck until you swap weapons.",
    credit: "Keet",
    card: "meltagun-braced-shot-cut-by-a-climb",
  },
  {
    ids: ["combatsword_shield_p1"],
    kind: "bug",
    what: "The Weapon Special blocks melee attacks only, never bullets. The Shock Maul and Slab Shield specials block both.",
    credit: "Keet",
    card: "novitiate-blade-and-shield-bullets",
  },
  {
    ids: ["transonic_sword_transonic_knife_p1"],
    kind: "bug",
    what: "With the special on, light attacks do less to Flak than intended: they ask the game for a damage value it doesn't have. Confirmed in game.",
    credit: "Keet",
    card: "paired-transonic-blades-flak-armour",
  },
  {
    ids: ["chainsword_2h_p2"],
    kind: "bug",
    what: "Starting a sprint while charging the special stops the charge from building, losing up to +50% Strength.",
    credit: "Keet",
    card: "penitent-eviscerator-a-sprint-during-the-special-charge",
  },
  {
    ids: ["shotgun_p1", "shotgun_p3", "shotgun_p4"],
    kind: "bug",
    what: "Hip shots don't follow the Stability and Mobility bars for spread: they keep the value of a bar at 50%. The difference is small.",
    credit: "Keet",
    card: "combat-huntsman-s-and-exterminator-shotguns-stability-and-mobility",
  },
  {
    ids: ["lasgun_p2_m2", "lasgun_p2_m3"],
    kind: "bug",
    what: "Stability doesn't reduce sway while an aimed shot charges (on the Mk IIIa it does).",
    credit: "Keet",
    card: "helbore-lasgun-mk-v-and-mk-iv-stability",
  },
  {
    ids: ["powersword_2h_p1", "powersword_p2"],
    kind: "bug",
    what: "A powered attack adds less Heat than the game's settings say: the per-attack Heat value is never used. This one works in your favour.",
    credit: "Keet",
    card: "relic-blade-and-power-falchion-heat-of-a-powered-attack",
  },
  {
    ids: ["powermaul_p1", "powersword_2h_p1", "ogryn_powermaul_slabshield_p1"],
    kind: "bug",
    what: "During some Heavy windups (on the Relic Blade, the one started while sprinting), Weapon Special does nothing and restarts the Heavy's timer. Confirmed in game on a Shock Maul.",
    credit: "Keet",
    card: "shock-mauls-relic-blades-and-slab-shields-weapon-special-during-a-heavy-attack",
  },
  {
    ids: ["shotgun_p1_m1"],
    kind: "bug",
    what: "The special shell's headshots on Unarmoured are weaker than intended for the first three enemies hit: the bonus sits where the game doesn't read it. Confirmed in game.",
    credit: "Keet",
    card: "zarona-mk-vi-combat-shotgun-the-special-shell-and-weakspots",
  },
];

// Every listed bug of a weapon, by its mark or its family.
const knownWeaponBugs = weapon =>
  weapon ? BUGGED_WEAPONS.filter(entry => entry.ids.includes(weapon.id) || entry.ids.includes(weapon.fam)) : [];

// "bug", "text" or null: red wins.
function knownWeaponBug(weapon) {
  const kinds = knownWeaponBugs(weapon).map(entry => entry.kind);
  if (kinds.includes("bug")) return "bug";
  return kinds.includes("text") ? "text" : null;
}
