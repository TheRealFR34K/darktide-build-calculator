// How good a weapon gets when you build it for one armour type:
// its best attack, best two perks and best two blessings, with every bonus running.
// Single enemies get hit in the head. In a horde nobody lands every head, so half the swings hit bodies.

const HORDE_SIZE = 8;

// Who each score is measured against. Hordes are a crowd, the rest are one enemy.
// High Havoc ranks make hordes tougher and harder to cut through, which changes who's best.
function rivals() {
  const horde = id => {
    const enemy = enemiesById[id];
    return { crowd: HORDE_SIZE, mass: enemyMass(enemy), health: healthNow(enemy), tags: ["horde"] };
  };
  const single = tags => ({ crowd: 1, mass: 1, tags });
  return [
    { name: "Unarmoured", armour: UNARMOURED, ...horde("chaos_newly_infected") },
    { name: "Infested", armour: INFESTED, ...horde("chaos_poxwalker") },
    { name: "Flak", armour: FLAK, stagger: 3, ...single(["elite"]) },
    { name: "Maniac", armour: MANIAC, stagger: 3, ...single(["special"]) },
    { name: "Carapace", armour: CARAPACE, stagger: 1, ...single(["elite", "ogryn"]) },
    { name: "Unyielding", armour: UNYIELDING, ...single(["monster"]) },
  ];
}

/* ---- What a perk or blessing adds ---- */

// Some blessings don't change your stats, so what they do is read from their description.
const BRITTLE_STACKS = 16;
const BRITTLE_PER_STACK = 2.5;

function brittlenessFrom(text) {
  if (!/\d.*stack.*brittleness/i.test(text)) return 0;
  const perStack = Number(text.match(/([\d.]+)% Brittleness/i)?.[1] || BRITTLE_PER_STACK);
  const stacks = Number(
    text
      .match(/maximum of (\d+)|Stacks (\d+) times|(\d+) max stacks/i)
      ?.slice(1)
      .find(Boolean),
  );
  return ((stacks || BRITTLE_STACKS) * perStack) / 100;
}

const TICK_NAMES = {
  bleed: /\d+ Bleed Stack|stacks of bleed/i,
  flamer_assault: /\d+ Burn Stack/i,
  warp_fire: /of Soulblaze/i,
};

function ticksFrom(text) {
  const id = Object.keys(TICK_NAMES).find(name => TICK_NAMES[name].test(text));
  if (!id) return [];
  const tick = GAME.ticks.find(option => option.id === id);
  const limit = Number(text.match(/maximum of (\d+)/i)?.[1]) || tick.m;
  return [
    {
      tick,
      stacks: Math.min(limit, tick.m),
      onCrit: /on Critical Hit/i.test(text),
      onSpecial: /from Special/i.test(text),
    },
  ];
}

const upgradeCache = new WeakMap();

function upgradeOf(option) {
  if (!upgradeCache.has(option)) upgradeCache.set(option, readUpgrade(option));
  return upgradeCache.get(option);
}

function readUpgrade(option) {
  const text = gameText(option.ds).replace(/<[^>]*>/g, "");
  // Bonuses that build up and then reset are on for about half their stacks.
  const resets = /until your next|discharges|resets on reload/i.test(text);
  const buffs = option.b.map(buff => ({ ...buff, stacks: Math.ceil((buff.m || 1) * (resets ? 0.5 : 1)) }));
  const firstAttack = text.match(/\+(\d+)% Strength on your First Attack every ([\d.]+) seconds/i);
  return {
    name: (option.n || option.ds).replace(/\{#.*?\}/g, ""),
    buffs,
    brittleness: brittlenessFrom(text),
    ticks: ticksFrom(text),
    // Brutal Momentum and Deathblow: headshot kills use up no cleave, for the first three each swing.
    freeKills: /Weakspot Kills also ignore/i.test(text) ? 3 : 0,
    // Limbsplitter: a bonus for one attack every few seconds.
    firstAttack: firstAttack && { power: firstAttack[1] / 100, every: Number(firstAttack[2]) },
  };
}

/* ---- Trying builds ---- */

function damageWith(weapon, attack, rival, upgrades) {
  const stats = { onEnemy: {} };
  for (const { buffs } of upgrades) {
    for (const buff of buffs) addBuff(landsOnEnemy(buff) ? stats.onEnemy : stats, buff, buff.stacks);
  }
  for (const buff of weapon.blessed || []) addBuff(stats, buff, 1);
  const { swings } = attack;
  const averageSwing = swings.reduce((total, swing) => total + (swing.time || 0), 0) / swings.length;
  const brittleness = Math.max(0, ...upgrades.map(upgrade => upgrade.brittleness));
  if (brittleness) stats.onEnemy.rending_multiplier = (stats.onEnemy.rending_multiplier ?? 1) + brittleness;
  for (const { firstAttack } of upgrades) {
    if (!firstAttack) continue;
    const share = Math.min(1, averageSwing / firstAttack.every);
    stats.power_level_modifier = (stats.power_level_modifier ?? 1) + firstAttack.power * share;
  }

  // Horde enemies die before bleed or burn matters, so it only counts on tougher ones.
  const ticks =
    rival.crowd > 1 ? [] : upgrades.flatMap(upgrade => upgrade.ticks).filter(t => !t.onSpecial || attack.isPowered);
  if (attack.kind === "flame") ticks.push(ownFire(weapon));
  const isOn = id => ticks.some(({ tick }) => tick.id === id);
  const hit = {
    versusEnemy: true,
    weakspot: true,
    tags: rival.tags,
    stagger: rival.stagger || 0,
    bleed: isOn("bleed"),
    burn: isOn("flamer_assault") || isOn("warp_fire"),
    enemyHealth: rival.health,
    freeKills: Math.max(0, ...upgrades.map(upgrade => upgrade.freeKills)),
  };
  const mass =
    rival.mass * (stats.consumed_hit_mass_modifier ?? 1) * (stats.consumed_hit_mass_modifier_on_weakspot_hit ?? 1);

  const damageOn = target => damagePerSecond(weapon, attack, stats, rival.armour, target, rival.crowd, mass) || 0;
  let damage = damageOn(hit);
  if (rival.crowd > 1) damage = (damage + damageOn({ ...hit, weakspot: false, freeKills: 0 })) / 2;
  if (weapon.slot === "ranged") damage = damageWithReloads(weapon, attack, stats, damage) ?? damage;

  const enemies = Math.min(rival.crowd, enemiesHit(swings[0].profile, stats, mass, weapon));
  for (const { tick, stacks, onCrit } of ticks) {
    // If only crits put it on, it runs out between them.
    const critGap = averageSwing / attackSpeed(stats, weapon) / critChance(stats, weapon, swings[0].critChance);
    const uptime = onCrit ? Math.min(1, tick.dur / critGap) : 1;
    damage += (enemies * uptime * tickDamage(tick, stacks, rival.armour, stats, hit)) / tick.every;
  }
  return damage;
}

// Flamers and the fire staff set things alight without any blessing.
function ownFire(weapon) {
  const tick = GAME.ticks.find(
    option => option.id === (weapon.id.startsWith("forcestaff") ? "warp_fire" : "flamer_assault"),
  );
  return { tick, stacks: tick.m };
}

const pairsOf = list => list.flatMap((first, index) => list.slice(index + 1).map(second => [first, second]));

// Tries everything alone, then the best few together. Returns { damage, attack, perks, blessings }.
function bestBuildAgainst(weapon, attacks, rival) {
  let best = { damage: 0, perks: [], blessings: [] };
  for (const attack of attacks) {
    const damageOf = upgrades => damageWith(weapon, attack, rival, upgrades);
    const bestPair = (options, others) => {
      const alone = options
        .map(option => ({ option, damage: damageOf([...others, option]) }))
        .sort((a, b) => b.damage - a.damage);
      // Free kills only pay off once something else makes the axe kill in one hit, so always try those.
      const few = alone.filter(({ option }, index) => index < 4 || option.freeKills).map(({ option }) => option);
      return pairsOf(few)
        .map(pair => ({ pair, damage: damageOf([...others, ...pair]) }))
        .reduce((a, b) => (b.damage > a.damage ? b : a), { pair: few, damage: 0 }).pair;
    };
    const perks = bestPair(perksFor(weapon.slot).map(upgradeOf), []);
    const blessings = bestPair(blessingsFor(weapon).map(upgradeOf), perks);
    const damage = damageOf([...perks, ...blessings]);
    if (damage > best.damage) best = { damage, attack, perks, blessings };
  }
  return best;
}
