// "Ability active" on the Damage I deal page: what using your ability does to your weapon hits.
//
// first: only the hit that ends it, like the one out of Shroudfield. after: everything but that hit.
// from and until are seconds since you used it. The bonuses are written at full strength.
// keep: stats that still go by the switches on the Build tab, because you have to earn them with kills.

const during = (until, ...buffs) => ({ until, buffs });
const firstHit = (...buffs) => ({ first: true, buffs });
const afterFirstHit = (until, ...buffs) => ({ after: true, until, buffs });

// A bonus that grows for as long as the ability runs, in five steps.
const growing = (seconds, until, ...buffs) =>
  [1, 2, 3, 4, 5].map(step => ({
    from: (seconds * step) / 5,
    until,
    growth: { step, seconds, buffs },
    buffs: buffs.map(buff => ({ ...buff, v: buff.v / 5 })),
  }));

const isExecutioner = () => hasTalent("veteran_combat_ability_ogryn_outlines");
const leavesStealth = () => hasTalent("zealot_stealth");

const ABILITY_BONUSES = {
  // Veteran. Infiltrate's 30% starts with the stealth and stays for 8 seconds after it.
  veteran_combat_ability_stance: () => [
    during(6, adds("ranged_damage", 0.15), adds("ranged_weakspot_damage", 0.15)),
  ],
  veteran_combat_ability_elite_and_special_outlines: () => [
    during(isExecutioner() ? 9 : 6, adds("ranged_damage", 0.25), adds("ranged_weakspot_damage", 0.25)),
  ],
  veteran_invisibility_on_combat_ability: () => [during(8, adds("damage", 0.3))],
  veteran_increased_weakspot_power_after_combat_ability: () => [during(10, adds("weakspot_power_level_modifier", 0.2))],
  veteran_increased_close_damage_after_combat_ability: () => [during(10, adds("damage_near", 0.15))],

  // Zealot. Shroudfield ends with the first hit.
  zealot_dash: () => [firstHit(adds("melee_damage", 0.25), flatBonus("melee_critical_strike_chance", 1))],
  zealot_attack_speed_post_ability: () => [
    firstHit(
      adds("melee_damage", 0.25),
      flatBonus("melee_critical_strike_chance", 1),
      adds("melee_rending_multiplier", 1),
    ),
    during(10, adds("attack_speed", 0.2)),
  ],
  zealot_stealth: () => [
    firstHit(
      flatBonus("critical_strike_chance", 1),
      adds("finesse_modifier_bonus", 1.5),
      adds("backstab_damage", 1.5),
      adds("flanking_damage", 1.5),
      adds("melee_rending_multiplier", 1),
    ),
  ],
  zealot_increased_duration: () => [afterFirstHit(5, adds("backstab_damage", 0.5))],
  zealot_channel_grants_damage: () => [during(10, adds("damage", 0.3))],
  zealot_resist_death_ability: () => {
    const buffs = [adds("attack_speed", 0.1), adds("damage", 0.1)];
    return [leavesStealth() ? afterFirstHit(4, ...buffs) : during(4, ...buffs)];
  },
  zealot_resist_death_fire: () => {
    if (!hasTalent("zealot_resist_death_ability")) return [];
    const buffs = [flatBonus("burn_on_melee_hit", 3), flatBonus("burn_on_ranged_hit", 1)];
    return [leavesStealth() ? afterFirstHit(4, ...buffs) : during(4, ...buffs)];
  },

  // Psyker
  psyker_combat_ability_stance: () => [
    during(null, adds("damage", 0.1), flatBonus("critical_strike_chance", 0.2), adds("weakspot_damage", 0.1)),
    ...growing(30, null, adds("damage", 0.3)),
  ],
  psyker_overcharge_weakspot_kill_bonuses: () => growing(30, null, adds("finesse_modifier_bonus", 0.3)),
  psyker_discharge_damage_debuff: () => [during(8, multiplies("damage_taken_multiplier", 1.1))],

  // Ogryn
  ogryn_charge: () => [during(5, adds("melee_attack_speed", 0.25))],
  ogryn_longer_charge: () => [during(5, adds("melee_attack_speed", 0.25))],
  ogryn_special_ammo: () => [during(12, adds("ranged_attack_speed", 0.25), adds("damage_near", 0.15))],
  ogryn_special_ammo_armor_pen: () => [
    during(12, adds("ranged_damage", 0.15), adds("ranged_rending_multiplier", 0.15)),
  ],
  ogryn_special_ammo_fire_shots: () => [during(12, flatBonus("burn_on_ranged_hit", 4))],
  ogryn_taunt_damage_taken_increase: () => [during(15, multiplies("damage_taken_multiplier", 1.2))],

  // Arbitrator
  adamant_area_buff_drone: () => [during(20, multiplies("damage_taken_multiplier", 1.15))],
  adamant_area_buff_drone_improved: () => [during(20, multiplies("damage_taken_multiplier", 1.15))],
  adamant_drone_buff_talent: () => [during(20, adds("attack_speed", 0.1))],
  adamant_charge: () => [during(6, adds("damage", 0.25))],
  adamant_stance: () => [during(10, adds("power_level_modifier", 0.2))],

  // Hive Scum. Hits keep Rampage going, so it's counted for 20 seconds.
  broker_ability_punk_rage: () => [
    during(20, adds("melee_power_level_modifier", 0.35), adds("melee_attack_speed", 0.2)),
  ],
  broker_ability_punk_rage_sub_1: () => [during(20, adds("melee_heavy_rending_multiplier", 0.25))],
  broker_ability_punk_rage_sub_2: () => [
    during(20, adds("max_hit_mass_attack_modifier", 0.5)),
    ...growing(10, 20, adds("melee_power_level_modifier", 0.25)),
  ],
  broker_ability_focus_sub_2: () => [{ ...during(10, adds("ranged_rending_multiplier", 0.15)), keep: ["ranged_damage"] }],

  // Skitarius. Counted as if you spent every charge. Advanced Combat Doctrines lasts as long as your charge does.
  cryptic_discharge: () => [{ ...afterFirstHit(15, flatBonus("electrocutes", 1)) }],
  cryptic_discharge_attack_speed_increase: () => [during(15, adds("attack_speed", 0.2))],
  cryptic_precision_stance_fire_rate_increased: () => [
    during(null, adds("ranged_attack_speed", 0.15)),
    { from: 4, until: null, buffs: [adds("ranged_attack_speed", 0.15)] },
  ],
  cryptic_precision_stance_crit_cleave: () => [
    during(null, flatBonus("ranged_critical_strike_chance", 0.15)),
    { from: 4, until: null, buffs: [flatBonus("ranged_critical_strike_chance", 0.15)] },
  ],
  cryptic_damage_on_ability: () => [during(10, adds("damage", 0.15))],
  cryptic_redline_strength: () => {
    const charges = ownTalents().some(talent => talent.t === "cryptic_redline_extra_max_stacks") ? 5 : 4;
    return [during(10, adds("power_level_modifier", 0.05 * charges))];
  },
  // The Chordclaw's bonuses are for its own strike, not your weapon.
  cryptic_chordclaw: () => [],

  // Sister
  dauntless_passive_aoe_push_and_attack_speed_on_resource_consumption: () => [during(6, adds("attack_speed", 0.1))],
  dauntless_passive_strength_on_ability_used: () => [during(10, adds("power_level_modifier", 0.1))],
  dauntless_passive_ally_ranged_on_ability: () => [during(10, adds("damage", 0.15))],
  dauntless_passive_ranged_holy_debuff: () => [during(8, flatBonus("sanctification_on_ranged_hit", 4))],
  dauntless_ability_prayer_holy: () => [during(10, flatBonus("sanctification_on_any_hit", 2))],
  dauntless_ability_banner_vs_monsters: () => [
    { ...during(30, multiplies("damage_taken_multiplier", 1.3)), only: /^(monster|captain|cultist_captain)$/ },
  ],
};

const ownTalents = () => [...builtInTalents(), ...takenTalents()];

// The abilities on the build. Sisters can carry more than one.
const abilitiesOnBuild = () =>
  ownTalents().filter(talent => /^ability(_choice)?$/.test(talent.ty) || talent.until_you_take === "ability");

// Everything your ability gives: [{ talent, first, after, from, until, buffs }].
function abilityBonuses() {
  if (!abilitiesOnBuild().length) return [];
  return ownTalents().flatMap(talent =>
    (ABILITY_BONUSES[talent.t]?.() || []).map(bonus => ({ from: 0, until: null, ...bonus, talent })),
  );
}

const keptSwitches = talent => ABILITY_BONUSES[talent]?.().flatMap(bonus => bonus.keep || []);

// moment is { first, time }, or { peak: true } for everything that keeps running, at its best.
function isRunning(bonus, moment, tags) {
  if (bonus.only && !(tags || []).some(tag => bonus.only.test(tag))) return false;
  if (moment.peak) return !bonus.first;
  if (bonus.first) return !!moment.first;
  if (bonus.after && moment.first) return false;
  return moment.time >= bonus.from && (bonus.until == null || moment.time < bonus.until);
}

function addAbilityBonuses(stats, onEnemy, moment, tags) {
  for (const bonus of abilityBonuses()) {
    if (!isRunning(bonus, moment, tags)) continue;
    for (const buff of bonus.buffs) addBuff(landsOnEnemy(buff) ? onEnemy : stats, buff, 1);
  }
}

// The stretches of a fight where your ability's bonuses stay the same.
function abilityMoments() {
  const bonuses = abilityBonuses();
  const changes = [...new Set(bonuses.flatMap(({ from, until }) => [from, until]).filter(Number))].sort((a, b) => a - b);
  const starts = [0, ...changes];
  const moments = starts.map((time, index) => ({ time, until: starts[index + 1] ?? Infinity }));
  const isFirstDifferent = bonuses.some(bonus => bonus.first || bonus.after);
  return isFirstDifferent ? [{ first: true, time: 0 }, ...moments] : moments;
}
