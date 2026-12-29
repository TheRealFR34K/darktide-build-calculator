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
  "veteran_invisibility_on_combat_ability",
  "veteran_combat_ability_elite_and_special_outlines",
  "veteran_aura_gain_ammo_on_elite_kill_improved",
  "psyker_combat_ability_force_field",
  "ogryn_special_ammo",
  "ogryn_blo_wield_speed",
  "broker_passive_toxin_infected_enemies_take_increased_damage",
  "cryptic_electrocution_toughness",
  "cryptic_discharge_generates_arcs",
  "dauntless_ability_banner",
  "dauntless_ability_holy_grenade",
  "adamant_melee_weakspot_hits_count_as_stagger", // with Skullcrusher on the same enemy
  "cryptic_force_field_arcs", // its arcs pull enemies toward you, like Voltaic Arcs
  "dauntless_keystone_radiance_stamina_toughness_on_kill", // a kill with no death animation can be missed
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
  "zealot_stamina_cost_multiplier_aura", // the TAB screen names another talent
  "broker_blitz_flash_grenade_improved",
  "broker_passive_improved_dodges_at_full_stamina",
  "broker_passive_melee_crit_instakill",
  "broker_stimm_concentration_5b",
  "broker_stimm_concentration_5c",
  "cryptic_dissector_power",
  "adamant_multiple_hits_attack_speed",
  "dauntless_passive_damage_on_melee_multi_hit",
  "dauntless_keystone_radiance",
  "dauntless_ability_holy_grenade_condemning",
  "dauntless_passive_cleave_ranged_reload",
  "dauntless_ability_buff_drone",
  "veteran_combat_ability_stance",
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
  "ogryn_gauntlet_p1_chained_melee_hits_increases_power",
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
  "arc_rifle_p1_ammo_from_reserve_on_crit",
  "arc_rifle_p1_consecutive_hits_increases_ranged_power",
  "forcesword_2h_p1_vent_warp_charge_on_multiple_hits",
  "ogryn_club_p2_toughness_regen_on_weapon_special_elites",
  "_chained_hits_increases_power",
  "combatsword_p1_increase_stagger_per_hit_in_sweep",
  "autogun_p3_negate_stagger_reduction_on_weakspot",
  "crossbow_p1_negate_stagger_reduction_on_weakspot",
  "lasgun_p1_negate_stagger_reduction_on_weakspot",
  "lasgun_p2_negate_stagger_reduction_on_weakspot",
  "_power_bonus_on_hitting_single_enemy_with_all",
  "ogryn_gauntlet_p1_power_bonus_on_continuous_fire",
  "_heavy_chained_hits_increases_killing_blow_chance",
  "_target_hit_mass_reduction_on_weakspot_hits",
  "ogryn_thumper_p1_toughness_on_continuous_fire",
  "ogryn_rippergun_p1_toughness_on_continuous_fire",
  "bolter_p1_toughness_on_continuous_fire",
  "meltagun_p1_chance_to_explode_elites_on_kill",
  "powersword_p1_extended_activation_duration_on_chained_attacks",
  "_chained_weakspot_hits_increase_finesse_and_reduce_overheat",
  "ogryn_rippergun_p1_power_bonus_on_continuous_fire",
  "ogryn_rippergun_p1_stacking_crit_bonus_on_continuous_fire",
  "ogryn_thumper_p2_targets_receive_rending_debuff",
  "ogryn_gauntlet_p1_targets_receive_rending_debuff",
  "_crit_chance_on_hitting_multiple_with_one_shot",
  "_staggered_targets_receive_increased_damage_debuff",
  "_staggered_targets_receive_increased_stagger_debuff",
  "_consecutive_hits_increases_stagger",
  "forcestaff_p1_followup_shots_ranged_damage",
  "forcestaff_p3_followup_shots_ranged_damage",
  "_consecutive_melee_hits_same_target_increases_melee_power", // Relentless Strikes: hitting a second enemy wipes the stacks
  "forcestaff_p4_followup_shots_ranged_damage",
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

// Bugs of the whole game that show on some talents. Each says what the game code backs up and links its own card.
const TALENT_NOTES = [
  {
    ids: ["broker_blitz_missile_launcher"],
    kind: "text",
    what: "Its shots don't count in Blitzes Used at the end of a mission: the launcher takes its charge away without telling the statistics.",
    card: "blitzes-used-at-the-end-of-a-mission-not-the-boom-bringer",
  },
  {
    ids: ["veteran_combat_ability_revive_nearby_allies", "cryptic_servo_skull_inject_ally", "dauntless_ability_syringe"],
    kind: "text",
    what: "Allies raised this way don't count toward your Revives at the end of a mission: only a revive by hand sends the message the count reads.",
    card: "revives-at-the-end-of-a-mission-only-those-by-hand",
  },
  {
    ids: [
      "veteran_combat_ability_stagger_nearby_enemies",
      "psyker_combat_ability_shout",
      "psyker_shout_vent_warp_charge",
      "cryptic_discharge_base",
      "cryptic_discharge",
    ],
    kind: "bug",
    what: "Pressing it during the windup of a Heavy attack starts the windup over: let go of the attack button soon after and a light attack comes out. The game keeps the windup for seven other abilities only.",
    card: "combat-ability-during-the-windup-of-a-heavy-attack",
  },
  {
    ids: [
      "veteran_combat_ability_stagger_nearby_enemies",
      "psyker_shout_vent_warp_charge",
      "zealot_attack_speed_post_ability",
      "ogryn_charge",
    ],
    kind: "bug",
    what: "If a net, a Pox Hound or a stun gets you while you hold the key to aim it, the aim isn't cancelled: let go before you're free and it fires by itself when you are, spending its charge.",
    card: "combat-ability-held-while-something-disables-you",
  },
  {
    ids: ["psyker_combat_ability_force_field"],
    kind: "text",
    what: "Placed with your Blitz in hand, you go back to your last weapon, not to the Blitz. Until 1.12.5 you went back to the Blitz.",
    card: "telekine-shield-you-go-back-to-the-weapon-not-to-the-blitz",
  },
];

const talentNotes = talentId => TALENT_NOTES.filter(entry => entry.ids.includes(talentId));

// "bug", "text" or null: red wins.
function knownBug(talentId) {
  const kinds = talentNotes(talentId).map(entry => entry.kind);
  if (BUGGED_TALENTS.includes(talentId)) kinds.push("bug");
  if (TEXT_IS_OFF.includes(talentId)) kinds.push("text");
  if (kinds.includes("bug")) return "bug";
  return kinds.includes("text") ? "text" : null;
}

// "bug", "text" or null, from Keet's class list only (the game-wide notes above have their own cards).
function knownClassBug(talentId) {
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
    ids: ["powermaul_p2"],
    kind: "bug",
    what: "On an enemy that isn't electrocuted yet, the special attack's shock only lands about 5 times in 9: it can end before its one tick.",
    credit: "Keet",
    card: "arbites-shock-maul-the-shock-of-the-special-attack",
  },
  {
    ids: ["powersword_2h_p1"],
    kind: "text",
    what: "Holding a Heavy attack while sprinting gives +8% Damage a stack, not +8% Strength as the patch notes say, so stagger and cleave don't grow.",
    credit: "Keet",
    card: "relic-blade-a-heavy-attack-held-longer-during-a-sprint",
  },
  {
    ids: ["lasgun_p1_m2"],
    kind: "text",
    what: "Efficiency halves the Mk IIb's shot cost (2 rounds to 1), not cuts it by 66% like the text says. The other marks do what it says.",
    credit: "Keet",
    card: "infantry-lasgun-mk-iib-efficiency",
  },
  {
    ids: ["autogun_p2_m2", "stubrevolver_p1_m1", "boltpistol_p1"],
    kind: "bug",
    what: "Less precise crouched than standing still: the crouched spread is the bigger one.",
    credit: "Keet",
    card: "spread-less-precise-crouched-than-standing",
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

// Enemies that don't act as the game shows, from Keet's page. `pages` says where the mark shows: dealt (Damage I deal),
// taken (Enemy damage on me), stagger (Enemy stagger). None of these change the numbers.
const BUGGED_ENEMIES = [
  {
    ids: ["cultist_captain"],
    kind: "bug",
    what: "Not counted as a captain by several effects: a kill gives the Blaze Force Greatsword 1 charge (10 for a Scab Captain), the Improvised Shivs give no throw back, and Enhanced Desperado doesn't highlight him.",
    card: "admonition-champion-not-counted-as-a-captain",
    pages: ["dealt"],
  },
  {
    ids: ["cultist_captain"],
    kind: "bug",
    what: "Powered Heavy attacks of the Ironhelm Mk IV Thunder Hammer can go through him once their Cleave passes his Hit Mass, and then deal only the damage of a sweep, about a third. They always stop in a Scab Captain.",
    card: "admonition-champion-powered-hits-can-go-through-him",
    pages: ["dealt", "stagger"],
  },
  {
    ids: ["chaos_ogryn_houndmaster"],
    kind: "bug",
    what: "His blows count as electrocuting the Heretics they hit, for 10 s: your bonuses against electrocuted enemies work on them.",
    card: "pack-master-his-blows-electrocute-his-own-side",
    pages: ["dealt"],
  },
  {
    ids: ["chaos_ogryn_houndmaster"],
    kind: "bug",
    what: "An Ogryn who blocks his charge isn't pushed back at all, a human is: the Ogryn's push has a typo in its name. Confirmed in game.",
    card: "pack-master-the-charge-against-an-ogryn-who-blocks",
    pages: ["taken"],
  },
  {
    ids: ["renegade_flamer", "renegade_flamer_mutator", "cultist_flamer"],
    kind: "bug",
    what: "Shoot the tank and let it kill the Flamer 5 s later, and the kill is nobody's: no talent or blessing that waits for your kill gets it. Meanwhile it can still walk and attack.",
    card: "scab-flamer-and-dreg-tox-flamer-the-tank-that-explodes",
    pages: ["dealt"],
  },
  {
    ids: ["renegade_executor"],
    kind: "bug",
    what: "When you stand about 2 m higher, his overhead (can't be blocked) has the same movement and timing as his normal blow (can be). Dodge both.",
    card: "scab-mauler-when-you-stand-higher-two-blows-look-the-same",
    pages: ["taken"],
  },
];

const knownEnemyBugs = (enemyId, page) =>
  BUGGED_ENEMIES.filter(entry => entry.ids.includes(enemyId) && entry.pages.includes(page));

// "bug", "text" or null: red wins.
function knownEnemyBug(enemyId, page) {
  const kinds = knownEnemyBugs(enemyId, page).map(entry => entry.kind);
  if (kinds.includes("bug")) return "bug";
  return kinds.includes("text") ? "text" : null;
}

// Bugs of a whole kind of mission or of the stagger rules. They show beside the switch or the page they concern.
const MISSION_BUGS = {
  maelstromBonuses: {
    kind: "bug",
    what: "Since 1.13.0 the game never gives this bonus: the mission loads it but never switches it on, and only switched-on effects reach players. It changes nothing here, to match the game.",
    card: "maelstrom-three-effects-that-never-come",
  },
  nurgleBlessing: {
    kind: "bug",
    what: "Since 1.13.0 no enemy gets Nurgle's Blessing: the missions that list it load it but never switch it on. It changes nothing here, to match the game.",
    card: "maelstrom-three-effects-that-never-come",
  },
  havocStagger: {
    kind: "bug",
    what: "From rank 16 the code lists harder stagger thresholds for Havoc, but the game never reads them, so enemies stagger as in other missions. These numbers follow the game.",
    card: "havoc-the-resistance-to-stagger-of-the-high-ranks",
  },
  staggerBuildUp: {
    kind: "bug",
    what: "The stagger a hit leaves behind when it doesn't stagger counts the armour twice: against armour that halves your Impact, only half of what should stay is there. These numbers follow the game.",
    card: "stagger-build-up",
  },
};
