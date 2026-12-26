// Talents that don't do what their text says, found by Keet: https://cogmaxxing.github.io/bugs.html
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

// "bug", "text" or null.
function knownBug(talentId) {
  if (BUGGED_TALENTS.includes(talentId)) return "bug";
  return TEXT_IS_OFF.includes(talentId) ? "text" : null;
}
