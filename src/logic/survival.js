// Your health and toughness, and what enemy attacks do to them.
// Follows the player side of scripts/utilities/attack/damage_calculation.lua.

function playerDefence(useSwitches = true) {
  const stats = totalStats(null, useSwitches);
  const { base } = currentClass();
  const flatToughness = stats.toughness_bonus_flat || 0;

  const health =
    (base.hp + (stats.extra_max_health || 0)) *
    multiplier(stats, "max_health_multiplier") *
    multiplier(stats, "max_health_modifier");
  const toughness = (base.tough + (stats.toughness || 0)) * multiplier(stats, "toughness_bonus") + flatToughness;

  return { stats, health: Math.ceil(health - 1e-6), toughness: Math.max(1, toughness), flatToughness };
}

// How much of a hit gets through when it breaks your toughness. "current" is toughness damage already taken.
const SPILL_RULES = {
  spill_over: (current, max, damage) => Math.max(damage - (max - current), 0),
  block: () => 0,
  all_damage_spill_over: (current, max, damage) => damage,
  half_damage_spill_over: (current, max, damage) => damage * 0.5,
};

// Applies one hit to condition: { toughnessLost, health }.
// movement is "stand", "dodge" or "slide". strength scales hazards that ramp up.
function takeHit(player, attack, condition, movement, strength = 1) {
  const { stats, toughness: maxToughness } = player;
  const damage = incomingDamage(stats, attack, strength);

  let toughnessLost = 0;
  let healthLost = damage;
  if (!attack.ig && condition.toughnessLost < maxToughness) {
    const wanted = damage * toughnessDamageMultiplier(stats, attack, movement);
    toughnessLost = clamp(wanted, 0, maxToughness);
    if (attack.ty === "melee") {
      [toughnessLost, healthLost] = splitMeleeHit(player, attack, condition, damage, toughnessLost);
    } else {
      const breaks = condition.toughnessLost + toughnessLost >= maxToughness;
      const spill = SPILL_RULES[attack.ov] || SPILL_RULES.spill_over;
      healthLost = breaks ? spill(condition.toughnessLost, maxToughness, damage) : 0;
    }
  }

  healthLost = capHealthDamage(stats, attack, healthLost);
  condition.toughnessLost = Math.min(maxToughness, condition.toughnessLost + toughnessLost);
  condition.health -= healthLost;
  return damage;
}

function incomingDamage(stats, attack, strength) {
  const difficulty = currentDifficulty();
  const isMelee = attack.ty === "melee";
  const isRanged = attack.ty === "ranged";

  let damage = forChallenge(attack.pl, difficulty.ch) * attack.d * strength;
  if (isMelee && difficulty.r) damage *= 1 + (difficulty.melee_minion_power_level_modifier || 0);

  let modifier = multiplier(stats, "damage_taken_modifier");
  if (isMelee) modifier += bonus(stats, "melee_damage_taken_modifier");

  damage *= multiplier(stats, "damage_taken_multiplier") * modifier;
  if (isMelee) damage *= multiplier(stats, "melee_damage_taken_multiplier");
  if (isRanged) damage *= multiplier(stats, "ranged_damage_taken_multiplier");
  if (onEventMission() && view.recklessAttacker) {
    damage *= 1 + GAME.event.marks.find(mark => mark.id === "reckless").deals;
  }
  return damage * multiplier(stats, `damage_taken_by_${attack.b}_multiplier`);
}

function toughnessDamageMultiplier(stats, attack, movement) {
  const { base } = currentClass();
  const fromMovement = { dodge: base.dodge, slide: base.slide }[movement] ?? 1;

  let modifier = multiplier(stats, "toughness_damage_taken_modifier");
  let total = (fromMovement + (attack.tm || 1) - 1) * multiplier(stats, "toughness_damage_taken_multiplier");
  if (attack.ty === "melee" || attack.ty === "ranged") {
    modifier += bonus(stats, `${attack.ty}_toughness_damage_taken_modifier`);
    total *= multiplier(stats, `${attack.ty}_toughness_damage_taken_multiplier`);
  }
  return total * modifier;
}

// Melee always hurts your health a bit, and hurts it more the less toughness you have left.
function splitMeleeHit({ toughness, flatToughness }, attack, condition, damage, toughnessDamage) {
  const current = Math.max(condition.toughnessLost - flatToughness, 0);
  const toughnessLost = Math.min(toughnessDamage * (attack.mtm || 1), toughness);
  const spill = SPILL_RULES[attack.ov];

  const share = 1 - current / toughness;
  const isFull = share >= 1 && flatToughness > 0;
  const absorbed = Math.min(share * (isFull ? 1 : attack.sp || 1), 1) * (currentClass().base.spill || 1);

  const bleedThrough = spill ? Math.min(damage, toughness - current) : damage;
  let healthLost = bleedThrough * (1 - absorbed);
  if (spill && current + toughnessLost >= toughness) healthLost += spill(current, toughness, damage);
  return [toughnessLost, healthLost];
}

// A few talents limit how much health one hit can take.
function capHealthDamage(stats, attack, healthLost) {
  const tags = enemiesById[attack.b]?.tg || [];
  const caps = [""];
  if (tags.includes("ogryn")) caps.push("_from_ogryns");
  if (tags.includes("monster")) caps.push("_from_monsters");
  if (tags.includes("captain")) caps.push("_from_captains");

  for (const suffix of caps) {
    const cap = stats["max_health_damage_taken_per_hit" + suffix];
    if (cap > 0) healthLost = Math.min(healthLost, cap);
  }
  return healthLost;
}

// Hits needed to down you from full, and what's left after the first one.
function hitsToDown(attack, movement) {
  const MAX_HITS = 400;
  const player = playerDefence();
  const condition = { toughnessLost: 0, health: player.health };
  let afterFirst;

  for (let count = 1; count <= MAX_HITS; count++) {
    takeHit(player, attack, condition, movement, attack.hz ? hazardStrength(attack, count - 1) : 1);
    if (count === 1) {
      afterFirst = { toughness: player.toughness - condition.toughnessLost, health: Math.max(0, condition.health) };
    }
    if (condition.health <= 0) return { hits: count, afterFirst, player };
  }
  return { hits: Infinity, afterFirst, player };
}

/* ---- When each hit lands ---- */

const hazardStrength = (attack, tick) => (attack.sc ? attack.sc[Math.min(tick, attack.sc.length - 1)] : 1);

// Lists hits as [seconds, strength], up to a number of hits or a length of time.
// accuracy (0 to 1) only counts when going by time.
function hitSchedule(attack, { maxHits = Infinity, maxTime = Infinity, accuracy = 1 }) {
  const LIMIT = 1e4;
  const hits = [];
  const isFull = () => hits.length >= Math.min(maxHits, LIMIT);

  if (attack.hz) {
    for (let tick = 0; !isFull() && (tick + 1) * attack.iv <= maxTime; tick++) {
      hits.push([(tick + 1) * attack.iv, hazardStrength(attack, tick)]);
    }
    return hits;
  }
  if (!accuracy) return hits;

  // Misses are spread out evenly: at 50% accuracy, every second attack lands.
  let landed = 0;
  const attackAt = time => {
    landed += accuracy;
    if (landed >= 1 - 1e-9) {
      landed -= 1;
      hits.push([time, 1]);
    }
  };

  const isGun = attack.tps || attack.ns;
  let time = 0;
  while (!isFull() && time <= maxTime && time < LIMIT) {
    if (isGun) {
      const { shots, timePerShot, pause } = gunBurst(attack);
      for (let shot = 0; shot < shots && !isFull() && time <= maxTime; shot++) {
        attackAt(time);
        time += timePerShot;
      }
      time += pause;
    } else {
      time += swingTime(attack);
      if (time <= maxTime) attackAt(time);
    }
  }
  return hits;
}

function gunBurst(attack) {
  const difficulty = currentDifficulty();
  const blessedShots = view.blessedAttacker && isPicked("maelstrom", "blessing") ? GAME.maelstrom.blessed.minion_num_shots_modifier : 1;
  const lookUp = (list, fallback) => (list ? forChallenge(list, difficulty.ch) : fallback);
  return {
    shots: Math.max(
      1,
      Math.round(lookUp(attack.ns, 1) * (difficulty.en_ranged_minion_num_shots_modifier || 1) * blessedShots),
    ),
    timePerShot: lookUp(attack.tps, 0.5) / (1 + (difficulty.en_ranged_ranged_attack_speed || 0)),
    pause: lookUp(attack.cd, 2) * havocShotPause(),
  };
}

function swingTime(attack) {
  const speed = attack.ty === "melee" ? 1 + (currentDifficulty().en_melee_melee_attack_speed || 0) : 1;
  return (attack.dur || 2) / Math.max(1, attack.hits || 1) / speed;
}

/* ---- Enemies on this difficulty ---- */

function enemyHealth(enemy) {
  const havoc = currentDifficulty();
  const base = forChallenge(enemy.hp, havoc.ch);
  if (!havoc.r) return base;

  const raises = {
    elite: havoc.modify_elite_health,
    special: havoc.modify_special_health,
    interrupter: havoc.modify_special_health,
    monster: havoc.modify_monster_health,
    horde: havoc.modify_horde_health,
  };
  let total = 1;
  for (const [tag, raise] of Object.entries(raises)) {
    if (enemy.tg.includes(tag)) total += raise || 0;
  }
  return base * total;
}

function enemyMass(enemy) {
  const havoc = currentDifficulty();
  const isHavocHorde = havoc.r && enemy.tg.includes("horde");
  return (enemy.hm || 1) * (isHavocHorde ? 1 + (havoc.modify_horde_hit_mass || 0) : 1);
}

// Extra or reduced damage for the body part you're hitting.
function hitzoneMultiplier(enemy, isHead, attack) {
  const zones = enemy.hz;
  if (!zones) return 1;
  if (attack.explosion) return (isHead ? zones.d : zones.db) ?? 1;
  if (attack.ranged) return (isHead ? zones.r : zones.rb) ?? 1;
  return (isHead ? zones.m : zones.mb) ?? 1;
}

/* ---- Blocking "unblockable" attacks ---- */

const TALENTS_THAT_BLOCK_ANYTHING = {
  dauntless_passive_block_unblockables_with_ability_resource: "any normal block, for 10 Faith",
  ogryn_block_all_attacks: "a perfect block",
  adamant_forceful_stun_immune_and_block_all: "a perfect block, while at max Forceful stacks (and 3 s after)",
};

function waysToBlockAnything() {
  const ways = [];
  for (const weapon of HANDS.map(equipped)) {
    if (!weapon?.bu) continue;
    ways.push(weapon.family + (weapon.bu === "parry" ? ": its parry (weapon special)" : ": blocking with the shield"));
  }
  for (const talent of takenTalents()) {
    const how = TALENTS_THAT_BLOCK_ANYTHING[talent.t];
    if (how) ways.push(`${talent.n}: ${how}`);
  }
  return ways;
}

/* ---- Getting toughness back ---- */

// Finds "X% toughness" in descriptions, since the game doesn't list these as stats.
// Skips "above 75% Toughness", "up to 100% Toughness" and "+15% Toughness Replenishment": none of those give any back.
function toughnessSources() {
  const pattern =
    /(?<!(?:above|below|up to)\s+[\d.]*)(?<![\d.])([\d.]+)%\s*(?:of\s+)?(?:your\s+)?(?:max(?:imum)?\s+)?(?:missing\s+)?toughness(?!\s*(?:damage|regen|replenishment|replenished(?!\s+on)))/gi;
  const found = [
    { key: "base", name: "Melee kill (every class)", share: currentClass().base.mk || 0, text: "Built into the game" },
  ];
  for (const source of buffSources()) {
    const text = plainText(source.ds);
    [...text.matchAll(pattern)].forEach((match, index) => {
      found.push({ key: `${source.src}#${index}`, name: source.n, share: match[1] / 100, text });
    });
  }
  return found;
}
