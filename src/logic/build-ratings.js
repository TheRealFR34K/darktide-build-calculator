// The scores on the Build tab: like the cheat sheet's, but with the perks, blessings, dump stat, curios and talents
// you picked. They use the cheat sheet's fixed bands (ratings.js SCORE_BANDS), so they can go past 10.
//
// Bonuses that come and go count for their average, like on the cheat sheet (see uptime.js). What your ability does
// right after you use it isn't counted, and neither are stimms, or bleed and burn from talents.

// Talents whose average can't be worked out from their data. Guesses at a good player, like the ones in uptime.js.
// A number, or a function of the fight and the buff.
const afterHeavy = fight => (fight.heavies ? 0.9 : 0.1);
const onlyGuns = share => fight => (fight.isMelee ? 0 : share);
const TALENT_SHARES = {
  veteran_weapon_switch_passive: (fight, buff) =>
    ({ melee_attack_speed: 0.5, ranged_critical_strike_chance: 0.01, ranged_attack_speed: 0.3 })[buff.s] ?? 0.3,
  veteran_bonus_crit_chance_on_ammo: 0.25,
  veteran_kill_grants_damage_to_other_slot: 0.4,
  veteran_reload_speed_on_elite_kill: 0.4,
  veteran_continous_hits_apply_rending: fight => (fight.isHorde ? 0 : 0.45),
  veteran_ally_kills_increase_damage: 0.3,
  veteran_snipers_focus_rending_bonus: 0.4,
  zealot_multi_hits_increase_damage: fight => (fight.isHorde ? 0.8 : 0.25),
  zealot_increase_ranged_close_damage: onlyGuns(0.6),
  zealot_fanatic_rage: 0.5,
  zealot_push_attacks_attack_speed: fight => (fight.pushes ? 0.9 : 0.2),
  zealot_weapon_special_damage: fight => Math.max(0.15, fight.specials),
  zealot_crits_apply_bleed: fight => (fight.isHorde ? 0.3 : 0.6),
  zealot_offensive_vs_many: fight => (fight.isHorde ? 0.8 : 0.3),
  zealot_quickness_passive: 0.5,
  ogryn_more_hits_more_damage: fight => (fight.isHorde ? 0.5 : 0.15),
  ogryn_fully_charged_attacks_gain_damage_and_stagger: fight => fight.heavies * 0.4,
  ogryn_leadbelcher_no_ammo_chance: fight => (fight.isHorde ? 0.8 : 0.4),
  ogryn_reloading_grants_damage: 0.4,
  ogryn_multi_hits_grant_reload_speed: 0.3,
  ogryn_charge_trample: 0.15,
  ogryn_protect_allies: 0.15,
  ogryn_block_all_attacks: 0.2,
  ogryn_melee_damage_after_heavy: afterHeavy,
  ogryn_blo_wield_speed: 0.4,
  ogryn_heavy_hitter_cleave: 0.8,
  ogryn_heavy_hitter_max_stacks_improves_attack_speed: 0.7,
  ogryn_ranged_improves_melee: 0.3,
  ogryn_melee_improves_ranged: 0.3,
  adamant_damage_after_reloading: 0.4,
  adamant_elite_special_kills_reload_speed: 0.4,
  adamant_multiple_hits_attack_speed: fight => fight.multiHits * 0.9,
  adamant_forceful_offensive: 0.4,
  adamant_forceful_ability_damage: 0.25,
  adamant_stance_elite_kills_stack_damage: 0.2,
  adamant_cleave_after_push: 0.3,
  adamant_heavy_attacks_increase_damage: afterHeavy,
  adamant_execution_order_crit: 0.4,
  adamant_execution_order_rending: 0.4,
  adamant_execution_order_permastack: 0.4,
  adamant_pinning_dog_bonus_moving_towards: 0.4,
  adamant_first_melee_hit_increased_damage: fight => (fight.isHorde ? 0.3 : 1),
  adamant_pinning_dog_elite_damage: 0.3,
  adamant_terminus_warrant_improved_combined: 0.3,
  adamant_ranged_damage_on_melee_stagger: 0.2,
  broker_passive_close_range_damage_on_dodge: onlyGuns(0.45),
  broker_passive_close_ranged_damage: onlyGuns(0.7),
  broker_passive_stamina_grants_atk_speed: 0.13,
  broker_passive_ramping_backstabs: 0.1,
  broker_passive_reload_speed_on_close_kill: onlyGuns(0.6),
  broker_keystone_adrenaline_junkie: 0.4,
  broker_keystone_vultures_mark_on_kill: 0.4,
  broker_passive_dr_damage_tradeoff_on_stamina: 0.4,
  broker_ability_focus_sub_2: 0.2,
  cryptic_dissector: 0.7,
  cryptic_dissector_crit_attack_speed: 0.7,
  cryptic_pushing_grants_cleave: 0.3,
  cryptic_stacking_ranged_damage: 0.15,
  cryptic_elite_kills_damage: 0.4,
  cryptic_electrocution_applies_brittleness: 0, // depends on what else you electrocute with
  cryptic_afflicted_increased_damage: 0.4,
  cryptic_hybrid_damage: 0.4,
  cryptic_next_hit_all_damage_on_dodge: 0.15,
  cryptic_precision_stance_damage_on_elite_kill: 0.15,
  dauntless_keystone_spell_slinger: 0.4,
  dauntless_keystone_spell_slinger_improved_attack_mode: 0.4,
  dauntless_keystone_radiance: 0.3,
  dauntless_keystone_radiance_attack_speed: 0.3,
  dauntless_keystone_auto_chastise: 0.5,
  dauntless_keystone_auto_chastise_rending: 0.6,
  dauntless_ability_whip_allies: 0, // allies only
  dauntless_passive_power_level_and_damage_reduction_on_corruption_heal: 0.1,
};

function talentUpgrade(talent) {
  const kept = keptSwitches(talent.t);
  const buffs = talentBuffs(talent).filter(buff => !kept || isAlwaysOn(buff) || kept.includes(buff.s));
  return { ...readUpgrade({ ...talent, ds: talent.ds || "", b: buffs }), ticks: [], brittleness: 0, freeKills: 0, firstAttack: null, isTalent: true, talent: talent.t };
}

function curioUpgrades() {
  const upgrades = [];
  const add = (id, name, text, buffs) =>
    upgrades.push({ ...readUpgrade({ n: name, ds: text, b: asList(buffs) }), isTalent: true });
  build.cur.forEach((curio, index) => addCurioSources(curio, index, add));
  return upgrades;
}

function pickedUpgrades(hand) {
  const weapon = equipped(hand);
  const blessings = blessingsFor(weapon).filter(blessing => build[hand].b.includes(blessing.id));
  const perks = perksFor(weapon.slot).filter(perk => build[hand].p.includes(perk.id));
  const talents = [...builtInTalents(), ...takenTalents()].map(talentUpgrade);
  return [...[...perks, ...blessings].map(upgradeOf), ...talents, ...curioUpgrades()].filter(
    upgrade => !upgrade.isTalent || upgrade.buffs.length,
  );
}

let lastBuildRating = {}; // hand -> { key, score, raw, attacks }

// Uses the same fixed bands as the cheat sheet, so your perks and blessings can only raise a score. Only the shot mode
// the cheat sheet's "Body shots" switch picks is worked out; the scores come back under the plain names either way.
function buildScores(hand) {
  const weapon = equipped(hand);
  // The other hand and the name don't change this hand's scores (tests/run.js checks), so a gun change keeps the melee scores.
  const charged = !!view.greatswordCharged && NO_SPECIAL_COMBOS.has(weapon.id);
  const key = JSON.stringify([{ ...build, [hand === "m" ? "r" : "m"]: null, name: null }, view.perfectParries, !!view.bodyShots, charged]);
  if (lastBuildRating[hand]?.key === key) return lastBuildRating[hand].score;

  const upgrades = pickedUpgrades(hand);
  const fighting = charged ? chargedGreatsword(weapon) : weapon;
  const main = attacksOf(fighting).filter(attack => isMainAttack(fighting, attack));
  const raw = {};
  const best = {}; // rival name -> the attack or combo behind its score, for the Build page's best combos
  for (const rival of rivals(weapon.slot, [view.bodyShots ? "bodies" : "heads"])) {
    raw[rival.name] = -Infinity;
    for (const attack of everyAttack(fighting, main, rival)) {
      const damage = damageWith(fighting, attack, rival, upgrades);
      if (damage > raw[rival.name]) [raw[rival.name], best[rival.name]] = [damage, attack.label];
    }
  }
  const { score: all } = scoresFrom(weapon.slot, raw, true);
  const score = Object.fromEntries(SCORE_NAMES.map(name => [name, all[shownScore(name)]]));
  const attacks = Object.fromEntries(SCORE_NAMES.map(name => [name, best[shownScore(name)]]));
  lastBuildRating[hand] = { key, score, raw, attacks };
  return score;
}
