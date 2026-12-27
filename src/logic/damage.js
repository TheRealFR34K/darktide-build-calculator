// The game's damage formula for one hit.
// Follows scripts/utilities/attack/damage_calculation.lua, and tests/ checks it against that file's real output.

// Reads a point off a curve given as evenly spaced values.
function readCurve(curve, position) {
  const scaled = (curve.length - 1) * position;
  const index = Math.floor(scaled);
  const next = Math.min(index + 1, curve.length - 1);
  const blend = scaled - index;
  return curve[index] * (1 - blend) + curve[next] * blend;
}

// Some weakspots are worth less than a normal headshot.
const WEAKSPOT_RULES = {
  headshot: boost => boost,
  weakspot: boost => boost,
  protected: boost => boost - 0.5,
  protected_weakspot: boost => boost * 0.25,
  shield: () => 0,
  explosive_backpack: boost => boost,
  none: () => 1,
};

// The game's rending cap, and how much of it still counts once armour is fully pierced.
const MAX_RENDING = 1;
const OVERDAMAGE_RATE = 0.25;

/**
 * Damage of one hit.
 *
 * profile      the attack's damage profile
 * targetIndex  1 for the first enemy the swing or shot goes through, 2 for the second...
 * armour       index into ARMOUR_IDS
 * stats        from totalStats()
 * hit          ranged, explosion, crit, weakspot, weakspotType, far, side ("back" or "flank"),
 *              tags and enemyId (the enemy), hitzone (damage multiplier of the body part),
 *              stagger (0 to 3), and enemy states: burn, bleed, elec, tox, supp, fresh, busy.
 *              tick is true for bleed, burn and so on, and powerShare scales the attack's power.
 *              Marks and events add noCrits, deflects (chance to ignore shots and blasts), brackets and maxHealth.
 *              versusEnemy is false for plain numbers that aren't about a specific enemy.
 */
function hitDamage(profile, targetIndex, armour, stats, hit = {}) {
  if (hit.noCrits && hit.crit) hit = { ...hit, crit: false };
  const target = profile.t[Math.min(targetIndex, profile.t.length) - 1];
  const onEnemy = stats.onEnemy || {};
  const tags = hit.tags || [];

  // hit.attackType is set when the game gives an attack its own type: "push" (push_attack.lua:93), "none" for a weapon's
  // shout or blast (action_weapon_shout.lua:209 reads attack_type from the action, and none of them set it) and "ranged" for
  // a force sword's fling (action_damage_target.lua:160). Melee bonuses only apply to attack type melee (damage_calculation.lua:259).
  const type = hit.attackType;
  const ranged = type ? type === "ranged" : !!hit.ranged;
  const explosion = type ? false : !!hit.explosion;
  const attack = {
    ranged,
    explosion,
    melee: !type && !ranged && !explosion && !hit.tick,
    firstTarget: targetIndex === 1,
    special: !!profile.sp,
    warp: asList(profile.sb).includes("warp_damage"),
    countsAsRanged: ranged || !!profile.car,
  };
  attack.heavy = attack.melee && profile.st === "heavy";

  // Damage before armour
  const useFarDamage = hit.far && target.f != null;
  const power = (useFarDamage ? target.f : target.d) * powerMultiplier(stats, attack, hit) * (hit.powerShare ?? 1);
  const flatBonus = attack.melee ? stats.melee_damage_bonus || 0 : 0;
  const buffs =
    1 +
    attackBonuses(stats, attack) +
    profileBonuses(profile, stats) +
    (hit.versusEnemy ? enemyBonuses(stats, onEnemy, attack, hit, tags) : 0);
  const beforeArmour = power * buffs * damageTaken(onEnemy, attack) + flatBonus;

  // Armour and rending
  const useFarArmour = hit.far && target.af;
  const normalArmour = useFarArmour ? target.af : target.a;
  const critArmour = useFarArmour ? target.cf : target.c;
  const armourMultiplier = (hit.crit ? critArmour : normalArmour)[armour];
  const canRend = armour >= FLAK && armour <= CARAPACE;
  const rending = canRend ? Math.min(totalRending(stats, onEnemy, attack, hit), MAX_RENDING) : 0;
  const rendedMultiplier = applyRending(armourMultiplier, rending, canRend);

  let damage = beforeArmour * rendedMultiplier;
  const damageFromRending = beforeArmour * (rendedMultiplier - armourMultiplier);

  if (hit.crit || hit.weakspot) {
    damage += finesseDamage(profile, target, armour, stats, attack, hit, {
      damage,
      damageFromRending,
      power,
      flatBonus,
    });
  }

  if (hit.side === "back" && attack.melee) damage *= multiplier(stats, "backstab_damage") + (profile.bb || 0);
  if (hit.side === "flank" && attack.ranged) damage *= multiplier(stats, "flanking_damage");

  const armourStat = ARMOUR_IDS[armour] + "_damage";
  const hitzone = ignoresHitzone(profile, tags) ? 1 : (hit.hitzone ?? 1);
  damage *= hitzone * multiplier(stats, armourStat) * multiplier(onEnemy, armourStat);
  if (hit.deflects && (attack.ranged || attack.explosion)) damage *= 1 - hit.deflects;
  return hit.brackets ? softenBigHit(damage, hit.maxHealth, hit.brackets) : damage;
}

// profile.ih is true, or a list of the enemy types it applies to.
const ignoresHitzone = (profile, tags) =>
  profile.ih === true || (Array.isArray(profile.ih) && profile.ih.some(tag => tags.includes(tag)));

function powerMultiplier(stats, attack, hit) {
  let total = 1 + bonus(stats, "power_level_modifier");
  if (attack.melee) total += bonus(stats, "melee_power_level_modifier");
  if (attack.ranged) total += bonus(stats, "ranged_power_level_modifier");
  if (attack.heavy) total += bonus(stats, "melee_heavy_power_level_modifier");
  if (hit.weakspot) total += bonus(stats, "weakspot_power_level_modifier");
  if (hit.weakspot && attack.melee) total += bonus(stats, "melee_weakspot_power_modifier");
  return total;
}

// Bonuses only some attacks get, like burning damage or frag damage.
const profileBonuses = (profile, stats) => asList(profile.sb).reduce((total, stat) => total + bonus(stats, stat), 0);

// Damage bonuses that work on anything.
function attackBonuses(stats, attack) {
  let total = bonus(stats, "damage");
  if (attack.melee) total += bonus(stats, "melee_damage");
  if (attack.countsAsRanged) total += bonus(stats, "ranged_damage");
  if (attack.heavy) total += bonus(stats, "melee_heavy_damage");
  if (attack.melee && attack.firstTarget) total += bonus(stats, "first_target_melee_damage_modifier");
  if (attack.heavy && attack.firstTarget) total += bonus(stats, "first_target_heavy_melee_damage_modifier");
  if (attack.special) total += bonus(stats, "weapon_special_damage");
  return total;
}

// Damage bonuses that depend on the enemy, how far it is, and what state it's in.
function enemyBonuses(stats, onEnemy, attack, hit, tags) {
  let total = 0;
  const add = name => (total += bonus(stats, name));
  const ranged = attack.countsAsRanged;

  if (hit.far) {
    add("damage_far");
    if (ranged) add("ranged_damage_far");
  } else {
    add("damage_near");
    if (attack.melee) add("close_range_melee_damage_modifier");
    if (ranged) add("close_range_ranged_damage_modifier");
  }

  const isOgryn = tags.includes("ogryn");
  const isMonster = tags.includes("monster");
  if (tags.includes("elite")) {
    add("damage_vs_elites");
    if (ranged) add("ranged_damage_vs_elites");
    if (attack.heavy) add("melee_heavy_damage_vs_elites");
  }
  if (tags.includes("special")) add("damage_vs_specials");
  if (tags.includes("horde")) add("damage_vs_horde");
  if (isOgryn) {
    add("damage_vs_ogryn");
    if (ranged) add("ranged_damage_vs_ogryn");
  }
  if (isMonster) {
    add("damage_vs_monsters");
    if (ranged) add("ranged_damage_vs_monsters");
  }
  if (isOgryn || isMonster) add("damage_vs_ogryn_and_monsters");
  if (tags.includes("captain") || tags.includes("cultist_captain")) {
    add("damage_vs_captains");
    if (ranged) add("ranged_damage_vs_captains");
  }
  if (hit.enemyId) add("damage_vs_" + hit.enemyId);

  if (hit.burn) add("damage_vs_burning");
  if (hit.bleed) add("damage_vs_bleeding");
  if (hit.elec) add("damage_vs_electrocuted");
  if (hit.supp) add("damage_vs_suppressed");
  if (hit.fresh) add("damage_vs_healthy");
  if (hit.busy) add("damage_vs_nonthreat");

  if (hit.stagger >= 1) {
    add("stagger_count_damage"); // counted as staggered once
    add("damage_vs_staggered");
    total += bonus(onEnemy, "damage_vs_staggered");
  }
  if (hit.stagger >= 2) add("damage_vs_medium_staggered");
  if (hit.stagger >= 3) add("damage_vs_heavy_staggered");
  return total;
}

// Debuffs that make the enemy take more damage.
function damageTaken(onEnemy, attack) {
  let added = multiplier(onEnemy, "damage_taken_modifier");
  if (attack.melee) added += bonus(onEnemy, "melee_damage_taken_modifier");

  let total = multiplier(onEnemy, "damage_taken_multiplier") * added;
  if (attack.melee) total *= multiplier(onEnemy, "melee_damage_taken_multiplier");
  if (attack.countsAsRanged) total *= multiplier(onEnemy, "ranged_damage_taken_multiplier");
  return total;
}

function totalRending(stats, onEnemy, attack, hit) {
  // Rending on the enemy is what the game calls brittleness.
  let total = bonus(stats, "rending_multiplier") + bonus(onEnemy, "rending_multiplier");
  const add = name => (total += bonus(stats, name));

  if (attack.melee) add("melee_rending_multiplier");
  if (attack.heavy) add("melee_heavy_rending_multiplier");
  if (attack.countsAsRanged) add("ranged_rending_multiplier");
  if (attack.warp) add("warp_attacks_rending_multiplier");
  if (hit.crit) add("critical_strike_rending_multiplier");
  if (hit.crit && attack.countsAsRanged) add("ranged_critical_strike_rending_multiplier");
  if (hit.elec) add("rending_vs_electrocuted_multiplier");
  if (hit.burn) add("rending_vs_burning_multiplier");
  if (hit.side === "back" && attack.melee) add("backstab_rending_multiplier");
  if (hit.stagger >= 1) add("rending_vs_staggered_multiplier");
  if (hit.stagger >= 1 && attack.melee) add("melee_rending_vs_staggered_multiplier");
  if (hit.versusEnemy && !hit.far) add("close_range_rending_multiplier");
  return total;
}

// Rending first cancels out what armour takes away. Anything left over counts for a quarter.
function applyRending(armourMultiplier, rending, canRend) {
  const overdamage = canRend ? OVERDAMAGE_RATE : 0;
  if (armourMultiplier >= 1) return armourMultiplier + rending * overdamage;

  const lostToArmour = Math.max(1 - armourMultiplier, 0);
  if (rending > lostToArmour) return 1 + (rending - lostToArmour) * overdamage;
  return armourMultiplier + rending;
}

// The extra damage from crits and weakspots, which the game calls finesse.
function finesseDamage(profile, target, armour, stats, attack, hit, { damage, damageFromRending, power, flatBonus }) {
  let boost = 0;
  if (hit.weakspot && !profile.ncf) {
    boost = damage > 0 ? target.fb[armour] : target.fn[armour];
    const rule = WEAKSPOT_RULES[hit.weakspotType];
    if (rule) boost = rule(boost);
  }
  if (hit.crit && !profile.ncc) boost += target.cb;

  let base = power;
  if (attack.melee) {
    let meleeBonus = multiplier(stats, "melee_damage");
    if (attack.firstTarget) meleeBonus += bonus(stats, "first_target_melee_damage_modifier");
    if (attack.firstTarget && attack.heavy) meleeBonus += bonus(stats, "first_target_heavy_melee_damage_modifier");
    base = power * meleeBonus + flatBonus;
  }

  const minimum = base * 0.2;
  let extra = minimum;
  if (boost > 0) {
    extra = Math.max(damageFromRending, damage, minimum) * readCurve(target.cv, Math.min(boost, 1)) * target.cm;
  }
  return extra * finesseMultiplier(stats, attack, hit);
}

function finesseMultiplier(stats, attack, hit) {
  let total = 1 + bonus(stats, "finesse_modifier_bonus");
  const add = name => (total += bonus(stats, name));

  if (attack.melee) add("melee_finesse_modifier_bonus");
  if (attack.ranged) add("ranged_finesse_modifier_bonus");
  if (hit.versusEnemy && attack.ranged && !hit.far) add("finesse_close_range_modifier");

  if (hit.weakspot) {
    add("weakspot_damage");
    if (attack.ranged) add("ranged_weakspot_damage");
    if (attack.melee) {
      add("melee_weakspot_damage");
      if (hit.bleed) add("melee_weakspot_damage_vs_bleeding");
      if (hit.tox) add("melee_weakspot_damage_vs_toxin_status");
    }
  }
  if (hit.crit) {
    add("critical_strike_damage");
    if (attack.ranged) add("ranged_critical_strike_damage");
    if (attack.melee) add("melee_critical_strike_damage");
    if (hit.weakspot) add("critical_strike_weakspot_damage");
  }
  return total;
}
