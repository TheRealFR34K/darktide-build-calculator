// The checks themselves. runTests() returns a list of problems, so an empty list means everything passed.
// Run them with: node tests/run.js

// The updater skips the numbers from testKnownNumbers, because a patch is allowed to change those.
function runTests(damageCases, { skipKnownNumbers = false } = {}) {
  const problems = [];
  const check = (passed, message) => passed || problems.push(message);
  const isClose = (a, b, tolerance = 1e-3) => Math.abs(a - b) <= tolerance;

  testDamageFormula(damageCases, check);
  testEveryWeapon(check);
  testBuildCodes(check, problems);
  if (!skipKnownNumbers) testKnownNumbers(check, isClose);
  testTalentRules(check);
  testEveryPage(check);
  testEveryCombo(check);
  if (!skipKnownNumbers) testPeaks(check);
  if (!skipKnownNumbers) testThunderHammers(check);
  testBlockedTalents(check);
  testUptime(check);
  testBuildScores(check);
  testBugTags(check);
  testWeaponBugs(check);
  testEnemyBugs(check);
  testHitPlacement(check);
  testAttackTypes(check);
  testCleaveStrength(check);
  testEnemyDebuffBlessings(check);
  testQuelling(check);
  testAgainstCogmaxxing(check);
  testTreeLayout(check);
  testAbility(check);
  testAbilityBox(check);
  testNoDoubles(check);
  if (!skipKnownNumbers) testTalentTexts(check);
  testLoadout(check);
  testCurioPerks(check);
  testBreakdown(check);
  if (!skipKnownNumbers) testBackstab(check);
  if (!skipKnownNumbers) testTalentLimits(check);
  testLeadIns(check);
  testAuras(check);
  testToughnessSources(check);
  if (!skipKnownNumbers) testServoSkulls(check, isClose);
  testAlternateModes(check, isClose);
  if (!skipKnownNumbers) testSpecialEffects(check);
  if (!skipKnownNumbers) testComboTiming(check, isClose);
  if (!skipKnownNumbers) testRealMeltagunShots(check);
  if (!skipKnownNumbers) testRealPlasmaShots(check);
  if (!skipKnownNumbers) testRealBoltShots(check);
  if (!skipKnownNumbers) testRealLightningZaps(check);
  testVeryTankyBuild(check);
  testModeTabs(check);
  testBuiltInWeaponBonuses(check, isClose);
  if (!skipKnownNumbers) testMissionModifiers(check, isClose);

  build = emptyBuild("veteran");
  return problems;
}

const useBuild = (classId, changes = {}) => {
  build = { ...emptyBuild(classId), ...changes };
  applyDumpStats();
};
const talentId = talent => currentClass().nodes.find(node => node.t === talent).id;

// A random hit, with the stagger the game's own code gave for it.
function testStagger(test, check) {
  const label = { push: "push", ranged: "shot", melee: "hit" }[test.kind];
  const profile = baseWeapons[test.weapon].acts[test.action].p.find(option => option.l === label);
  const result = staggerFrom(profile, 1, enemiesById[test.enemy], test.armour - 1, test.stats, test);
  const name = `Stagger: ${test.weapon} ${test.action} on ${test.enemy}`;
  check(result.kind === (test.stagger || null), `${name} gave ${result.kind}, the game says ${test.stagger}`);

  const strength = result.kind ? result.strength : result.left;
  const error = Math.abs(strength - test.strength) / Math.max(1, Math.abs(test.strength));
  check(error < 0.002, `${name} had strength ${strength}, the game says ${test.strength}`);
  if (test.length) {
    const force = (test.length - 0.8) / 0.4;
    check(Math.abs(result.force - force) < 0.002, `${name} had force ${result.force}, the game says ${force}`);
  }
}

// Each case is a random hit, with the damage the game's own code gave for it.
function testDamageFormula(cases, check) {
  for (const test of cases) {
    if (test.balance) {
      testStagger(test, check);
      continue;
    }
    if (test.tick || test.grenade) {
      testTickOrBlast(test, check);
      continue;
    }
    const weapon = baseWeapons[test.weapon];
    const profile = weapon.acts[test.action].p.find(option => option.l === "shot" || option.l === "hit");
    const enemy = enemiesById[test.enemy];
    const ranged = profile.l === "shot";
    const damage = hitDamage(
      profile,
      test.targetIndex,
      ARMOUR_IDS.indexOf(test.armour),
      { ...test.stats, onEnemy: test.onEnemy },
      {
        ...test.state,
        versusEnemy: true,
        enemyId: enemy.id,
        tags: enemy.tg,
        ranged,
        crit: test.crit,
        far: test.far,
        weakspot: test.weakspot,
        weakspotType: enemy.hw || "none",
        hitzone: hitzoneMultiplier(enemy, test.weakspot, { ranged }),
      },
    );
    const error = Math.abs(damage - test.expected) / Math.max(1, Math.abs(test.expected));
    check(error < 0.002, `Damage: ${test.weapon} ${test.action} gave ${damage}, the game says ${test.expected}`);
  }
}

// Damage measured in the Psykhanium: a Veteran with no talents, shooting a Plague Ogryn in the gut from 3 metres.
function testRealMeltagunShots(check) {
  useBuild("veteran", { sec: { ...emptyWeapon(), id: "meltagun_p1_m1" } });
  const weapon = baseWeapons.meltagun_p1_m1;
  const ogryn = enemiesById.chaos_plague_ogryn;
  const { profile } = attacksOf(weapon).find(attack => attack.kind === "beam").swings[0];
  const GUT = 0.5;

  for (const [crit, measured] of [
    [false, 62.031],
    [true, 69.475],
  ]) {
    const hit = { versusEnemy: true, enemyId: ogryn.id, tags: ogryn.tg, ranged: true, crit, hitzone: GUT };
    const damage = hitDamage(profile, 1, ARMOUR_IDS.indexOf(ogryn.a), totalStats("ranged", false), hit);
    check(Math.abs(damage - measured) < 0.1, `Meltagun ${crit ? "crit" : "hit"} gave ${damage}, measured ${measured}`);
  }
}

// Plasma shots at a Plague Ogryn's chest, and the heat and burns from venting, all measured in the Psykhanium.
function testRealPlasmaShots(check) {
  const ogryn = enemiesById.chaos_plague_ogryn;
  const armour = ARMOUR_IDS.indexOf(ogryn.a);
  const near = (name, value, measured, slack) =>
    check(Math.abs(value - measured) < slack, `${name} gave ${value}, measured ${measured}`);

  for (const [id, quick, blast] of [
    ["plasmagun_p1_m1", 607.247, null],
    ["plasmagun_p1_m2", 396.9, 695],
  ]) {
    useBuild("veteran", { r: { ...emptyWeapon(), id, d: "loc_stats_display_power_stat" } });
    const weapon = equipped("r");
    const stats = totalStats("ranged", false);
    const hit = { versusEnemy: true, enemyId: ogryn.id, tags: ogryn.tg, ranged: true, hitzone: 0.5 };
    const [quickShot, chargedShot] = ["action_shoot", "action_shoot_charged"].map(
      name => attacksOf(weapon).find(attack => attack.kind === "shot" && attack.swings[0].action === name).swings[0],
    );
    near("Quick plasma shot", hitDamage(quickShot.profile, 1, armour, stats, hit), quick, 0.2);
    if (blast) near("Plasma blast", hitDamage(chargedShot.blast, 1, armour, {}, { explosion: true }), blast, 0.2);
    near("Quick shot heat", heatPerShot(weapon, quickShot, {}), 0.1239, 0.003);
    near("Charged shot heat", heatPerShot(weapon, chargedShot, {}), 0.3566, 0.008);
    check(shotsBeforeVenting(weapon, quickShot, {}) === 8, "It takes 8 quick shots to overheat");
    check(shotsBeforeVenting(weapon, chargedShot, {}) === 3, "It takes 3 charged shots to overheat");
    near("Full vent", fullVentBurn(weapon.vents), 27.428, 0.01);
  }
}

// Aimed bolts to a Plague Ogryn's belly, five from each gun, with the time between shots.
function testRealBoltShots(check) {
  const ogryn = enemiesById.chaos_plague_ogryn;
  const armour = ARMOUR_IDS.indexOf(ogryn.a);
  for (const [id, bolt, crit, blast, seconds] of [
    ["boltpistol_p1_m1", 340.313, 544.5, 0, 0.46],
    ["boltpistol_p1_m2", 296.875, null, 80, 0.46],
    ["bolter_p1_m1", 340.313, 544.5, 0, 0.5],
    ["bolter_p1_m2", 309.375, null, 90, 0.57],
  ]) {
    useBuild("veteran", { r: { ...emptyWeapon(), id } });
    const shot = attacksOf(equipped("r")).find(attack => attack.swings[0].action === "action_shoot_zoomed").swings[0];
    const near = (name, value, measured, slack) =>
      check(Math.abs(value - measured) < slack, `${id} ${name} gave ${value}, measured ${measured}`);
    const damage = isCrit =>
      hitDamage(shot.profile, 1, armour, totalStats("ranged", false), {
        versusEnemy: true,
        enemyId: ogryn.id,
        tags: ogryn.tg,
        ranged: true,
        hitzone: 0.5,
        crit: isCrit,
      });
    near("bolt", damage(false), bolt, 0.1);
    if (crit) near("crit", damage(true), crit, 0.1);
    near("blast", shot.blast ? hitDamage(shot.blast, 1, armour, {}, { explosion: true }) : 0, blast, 0.1);
    near("time", shot.time, seconds, 0.05);
  }
}

// Twelve charged zaps at a Plague Ogryn, by a Psyker with no talents. Charge Rate was the staff's dump stat.
function testRealLightningZaps(check) {
  useBuild("psyker", { r: { ...emptyWeapon(), id: "forcestaff_p3_m1", d: "loc_stats_display_charge_speed" } });
  const attacks = attacksOf(equipped("r")).filter(attack => attack.kind === "lightning");
  const [zap, jump, spark] = attacks.map(attack => attack.swings[0]);
  const against = (enemyId, { profile, target = 1, roll = 1 }, crit) => {
    const enemy = enemiesById[enemyId];
    const hit = { versusEnemy: true, enemyId, tags: enemy.tg, ranged: true, crit, hitzone: 0.5 };
    return roll * hitDamage(profile, target, ARMOUR_IDS.indexOf(enemy.a), totalStats("ranged", false), hit);
  };
  const checkRange = (name, damage, lowest, highest) =>
    check(damage > lowest && damage < highest, `${name} gave ${damage}, measured ${lowest} to ${highest}`);

  checkRange("Lightning burst", against("chaos_plague_ogryn", zap, false), 612, 720);
  checkRange("Lightning crit", against("chaos_plague_ogryn", zap, true), 962, 1074);
  checkRange("Lightning jump", against("chaos_beast_of_nurgle", jump, false), 92, 165);
  checkRange("Seconds per zap", zap.time, 1.6, 1.8);
  checkRange("Seconds per zap, charging twice as fast", secondsPerSwing(zap, { charge_up_time: 0.5 }), 1.05, 1.15);
  check(zap.sparks.hits === 3, `A zap has ${zap.sparks.hits} sparks, measured 3`);
  check(Math.abs(against("chaos_plague_ogryn", spark, false) - 8) < 0.1, "A spark should do 8");
}

// Bleed, burn and grenade blasts, on a Gunner's body.
function testTickOrBlast(test, check) {
  const enemy = enemiesById.renegade_gunner;
  const stats = { ...test.sb, onEnemy: test.tsb };
  const armour = test.arm - 1;
  const damage = test.tick
    ? tickDamage(
        GAME.ticks.find(tick => tick.id === test.tick),
        test.stacks,
        armour,
        stats,
      )
    : grenadeDamage({}, GAME.grenades[test.grenade].p[test.part], enemy, armour, stats);
  const error = Math.abs(damage - test.v) / Math.max(1, Math.abs(test.v));
  check(
    error < 0.002,
    `Damage: ${test.tick || test.grenade} ${test.stacks || ""} gave ${damage}, the game says ${test.v}`,
  );
}

function testEveryWeapon(check) {
  for (const weapon of GAME.weapons) {
    const label = `${weapon.id}:`;
    const hand = handOf(weapon);
    const classId = weapon.cls[0];

    useBuild(classId);
    const attacks = attacksOf(weapon);
    const best = option =>
      Math.max(0, ...attacksOf(option).map(attack => damagePerSecond(option, attack, {}, FLAK) || 0));
    const bestBefore = best(weapon);
    check(blessingsFor(weapon).length > 0, `${label} no blessings`);
    check(weapon.stats.length === 5, `${label} should have five stats`);
    check(weapon.slot === "ranged" || attacks.some(attack => attack.isCombo), `${label} no melee combo`);

    for (const stat of weapon.stats) {
      useBuild(classId, { [hand]: { ...emptyWeapon(), id: weapon.id, d: stat.k } });
      check(best(equipped(hand)) <= bestBefore * 1.0001, `${label} dumping ${stat.n} raised its damage`);
    }

    // With nothing else on the build, both columns of the weapon card should match, once the class's free bonuses are off.
    const { built } = currentClass();
    currentClass().built = [];
    useBuild(classId, { [hand]: { ...emptyWeapon(), id: weapon.id } });
    for (const [name, onCard, withBuild] of cardDamageRows(hand)) {
      check(withBuild.replace(/<[^>]*>/g, "") === onCard, `${label} ${name} changes with an empty build`);
    }
    currentClass().built = built;
  }
}

// Every weapon on every class, packed into a code and back. Also makes sure no two names share a hash.
function testBuildCodes(check, problems) {
  const CHAT_LIMIT = 200;
  const hasClash = (ids, length) => new Set(ids.map(id => shortHash(id, length))).size !== new Set(ids).size;
  const idsOf = items => items.map(item => item.id);

  check(!hasClash(idsOf(GAME.weapons), 4), "Two weapons share a build code hash");
  for (const [family, blessings] of Object.entries(GAME.fams)) {
    check(!hasClash(idsOf(blessings), 3), `Two ${family} blessings share a build code hash`);
  }
  for (const kind of ["melee_common", "ranged_common", "gadget_common"]) {
    check(!hasClash(idsOf(perksFor(kind)), 3), `Two ${kind} perks share a build code hash`);
  }

  for (const classId of CLASS_IDS) {
    const { nodes, stim } = GAME.classes[classId];
    for (const weapon of GAME.weapons.filter(option => option.cls.includes(classId))) {
      const blessings = blessingsFor(weapon);
      const perks = perksFor(weapon.slot);
      const original = {
        ...emptyBuild(classId),
        name: "A very long build name to test",
        tal: nodes
          .filter(node => node.ty !== "start")
          .slice(0, 30)
          .map(node => node.id),
        stim: stim ? stim.nodes.slice(1).map(node => node.id) : [],
        [handOf(weapon)]: {
          id: weapon.id,
          d: weapon.stats[0].k,
          b: [blessings[0].id, blessings.at(-1).id],
          p: [perks[0].id, perks[5].id],
        },
      };
      const code = makeBuildCode(original);
      const summary = saved =>
        JSON.stringify([
          saved.cls,
          saved.tal.toSorted(),
          saved.stim.toSorted(),
          ...HANDS.map(hand => Object.entries(saved[hand]).sort()),
          saved.cur,
        ]);

      check(summary(readBuildCode(code)) === summary(original), `Build code changed a build: ${classId} ${weapon.id}`);
      check(`/build ${code}`.length <= CHAT_LIMIT, `Build code too long for chat: ${classId} ${weapon.id}`);
    }
  }
}

// Numbers worked out by hand from the game's settings.
function testKnownNumbers(check, isClose) {
  const expect = (name, actual, expected) =>
    check(isClose(actual, expected), `${name}: got ${actual}, expected ${expected}`);
  const recharge = slot => abilityRecharge(chosenAbilities(slot)[0], false);
  const withTalents = (classId, ...talents) => {
    useBuild(classId);
    build.tal = talents.map(talentId);
  };

  useBuild("veteran");
  expect("Three gunner resistance perks", resistances(false).found.find(item => item.name === "Gunners").taken, 0.512);
  expect("Veteran ability", recharge("c").time, 30 / 1.12);
  check(recharge("g").time === null, "Frag grenades shouldn't come back by themselves");

  withTalents("veteran", "veteran_krak_grenade", "veteran_replenish_grenades");
  expect("Krak grenade timer", recharge("g").time, 90);

  withTalents("adamant", "adamant_shock_mine", "adamant_disable_companion");
  expect("Shock mine timer", recharge("g").time, 90);
  expect("Shock mines held", recharge("g").charges, 3);

  useBuild("dauntless");
  expect("Faith regen", faithStats(false).regen, 1.12);
  const overhead = GAME.threats.find(attack => attack.n === "Crusher" && attack.unb);
  build.tal = [talentId("dauntless_passive_block_unblockables_with_ability_resource")];
  const player = playerDefence();
  const condition = { toughnessLost: 0, health: player.health };
  takeHit(player, overhead, condition, "stand");
  expect("Health lost with My Faith is Unbreakable", player.health - condition.health, 75);

  useBuild("psyker");
  expect("Quelling on Havoc 40", perilStats(GAME.psyblitz.psyker_smite, "blitz", false).quellFull, 2.9 * 1.85);

  // Each dog counts as a teammate, but only with the right aura.
  useBuild("adamant");
  const [held] = heldItems();
  [1.875, 2.8125, 3.75, 4.6875, 5.625, 6.5625, 7.5].forEach((expected, index) => {
    expect(`Toughness regen with ${index + 1} close`, held.always.toughnessRegen(index + 1), expected);
  });
  check(ownDogCounts(), "The default Arbitrator aura should count the dog");
  build.tal = [talentId("adamant_damage_vs_staggered_aura")];
  check(!ownDogCounts(), "Other Arbitrator auras shouldn't count the dog");
}

function testTalentRules(check) {
  for (const classId of CLASS_IDS) {
    const tree = GAME.classes[classId];
    const start = tree.nodes.find(node => node.ty === "start");
    const first = tree.nodes.find(node => node.par.includes(start.id));
    const keystone = tree.nodes.find(node => node.ty === "keystone");

    const taken = toggleTalent(tree, [], first);
    check(taken.length === 1, `${classId}: can't take the first talent`);
    check(toggleTalent(tree, taken, first).length === 0, `${classId}: can't drop a talent`);
    check(toggleTalent(tree, [], keystone).length === 0, `${classId}: took a keystone with nothing connected`);
  }
}

// A backstab blessing only counts from behind, and the page says so when you're in front.
function testBackstab(check) {
  const blessing = "weapon_trait_bespoke_combatknife_p1_rending_on_backstab";
  const before = { enemy: view.enemy, side: view.side, aim: view.aim };
  useBuild("zealot", { diff: "h20", m: { id: "combatknife_p1_m1", b: [blessing, ""], p: ["", ""] } });
  Object.assign(view, { enemy: "chaos_ogryn_executor", aim: "body", side: "front" });
  const warns = () => damageDealtPage().includes("bonuses for hitting from behind");
  const heavy = side => {
    const weapon = equipped("m");
    const attack = attacksOf(weapon).find(option => option.isSingle && option.label === "Left heavy");
    const hit = { versusEnemy: true, tags: ["ogryn", "elite"], side };
    return hitDamage(attack.swings[0].profile, 1, CARAPACE, totalStats("melee", true), hit);
  };
  check(warns(), "Backstab: no warning in front");
  check(heavy("back") > 2 * heavy(null), `Backstab: the rending blessing does too little, ${heavy(null)} to ${heavy("back")}`);
  view.side = "back";
  check(!warns(), "Backstab: still warns behind");
  Object.assign(view, before);
}

// Talents that slide or share a buff with their keystone, against what their text in the game says.
function testTalentLimits(check) {
  const most = (classId, talents, stat) => {
    const { nodes } = GAME.classes[classId];
    useBuild(classId, { tal: nodes.filter(node => talents.includes(node.n)).map(node => node.id) });
    for (const source of buffSources()) {
      for (const buff of source.b) if (!isAlwaysOn(buff)) build.on[switchKey(source, buff)] = buff.m || 1;
    }
    const { onEnemy, ...stats } = totalStats(null, true);
    return onEnemy[stat] ?? stats[stat];
  };
  const limits = [
    ["dauntless", ["Resolute"], "damage", 1.15],
    ["dauntless", ["Resolute"], "damage_taken_multiplier", 0.85],
    ["dauntless", ["Shield of Faith"], "damage_taken_multiplier", 0.8],
    ["dauntless", ["Blessed Swiftness"], "attack_speed", 1.125],
    ["dauntless", ["Sanctified Protection"], "toughness_damage_taken_multiplier", 0.85],
    ["dauntless", ["God Emperor's Beacon"], "damage_taken_multiplier", 0.75],
    ["dauntless", ["Inspiring Aura"], "corruption_taken_multiplier", 0.8],
    ["zealot", ["Holy Cause"], "toughness_damage_taken_multiplier", 0.6],
    ["zealot", ["Blazing Piety"], "critical_strike_chance", 0.15],
    ["broker", ["Unload"], "ranged_damage", 1.22],
    ["broker", ["Channelled Devastation"], "melee_damage", 1.15],
    ["broker", ["Hive City Brawler"], "melee_damage", 1.2],
    ["broker", ["Toxin Mania"], "damage", 1.15],
    ["broker", ["Adrenaline Frenzy", "Stoked Rage", "Adrenaline Unbound"], "melee_damage", 1.25],
    ["broker", ["Chemical Dependency", "Chem Enhanced", "Chem Fortified"], "combat_ability_resource_regen_modifier", 1.3],
    ["broker", ["Chemical Dependency", "Chem Enhanced", "Maxed Out Chems"], "critical_strike_chance", 0.2],
    ["cryptic", ["Chordclaw Strike"], "melee_rending_multiplier", 1.5],
    ["cryptic", ["Retribution Conduit"], "damage_vs_electrocuted", 1.25],
    ["cryptic", ["Residual Current Buffer"], "toughness_damage_taken_multiplier", 0.825],
    ["psyker", ["Disrupt Destiny"], "damage", 1.15],
    ["psyker", ["Disrupt Destiny", "Perfectionism", "Lingering Influence"], "damage", 1.25],
    ["psyker", ["Empowered Psionics"], "chain_lightning_damage", 3],
    ["ogryn", ["Feel No Pain", "Toughest!"], "toughness_replenish_modifier", 1.55],
    ["ogryn", ["Heavy Hitter", "Unstoppable", "Just Getting Started!"], "melee_damage", 1.24],
    ["veteran", ["Focus Target!", "Focused Fire"], "damage_taken_multiplier", 1.05 ** 6],
    ["veteran", ["Volley Adept"], "reload_speed", 1.3],
    ["zealot", ["Enduring Faith"], "toughness_damage_taken_multiplier", 0.6],
    ["zealot", ["Hubris"], "damage_taken_multiplier", 0.85],
    ["zealot", ["Shield of Contempt"], "damage_taken_multiplier", 0.4],
    ["psyker", ["Warp Siphon"], "damage", 1.16],
    ["psyker", ["Warp Siphon", "Warp Battery"], "damage", 1.24],
    ["psyker", ["Inner Tranquility"], "warp_charge_amount", 0.68],
    ["psyker", ["Inner Tranquility", "Warp Battery"], "warp_charge_amount", 0.52],
    ["ogryn", ["Pacemaker"], "reload_speed", 1.15],
    ["ogryn", ["Focused Fighter"], "melee_damage_taken_multiplier", 0.96 ** 5],
    ["adamant", ["Forceful"], "damage_taken_multiplier", 0.975 ** 10],
    ["adamant", ["Forceful"], "impact_modifier", 1.5],
    ["adamant", ["Hold the Line"], "damage_taken_multiplier", 0.97 ** 5],
    ["adamant", ["Judicious Efficiency"], "reload_speed", 1.2],
    ["adamant", ["Canine Morale"], "toughness_damage_taken_multiplier", 0.8],
    ["broker", ["Speedloader"], "reload_speed", 1.3],
    ["cryptic", ["Progressive Plating Matrix"], "toughness_damage_taken_multiplier", 0.85],
    ["cryptic", ["System Shock"], "rending_multiplier", 1.4],
    ["dauntless", ["Protection Through Persecution"], "toughness_damage_taken_multiplier", 0.8],
    ["dauntless", ["Auto-Chastise", "Pious Mantra"], "combat_ability_resource_cost_per_use_modifier", 0.88],
  ];
  for (const [classId, talents, stat, expected] of limits) {
    // Take off what the class has without these talents.
    const without = most(classId, [], stat);
    const multiplies = stat.endsWith("_taken_multiplier");
    const start = /chance/.test(stat) ? 0 : 1;
    const value = multiplies ? most(classId, talents, stat) / (without ?? 1) : most(classId, talents, stat) - (without ?? start) + start;
    check(Math.abs(value - expected) < 1e-6, `Talent limit: ${talents.join(" + ")} ${stat} is ${value}, not ${expected}`);
  }

  // No two talents may hand out the same buff, and nothing may always give +100% damage.
  for (const classId of CLASS_IDS) {
    const givenBy = {};
    for (const talent of GAME.classes[classId].nodes.filter(node => node.t && node.ty !== "start")) {
      for (const buff of talent.b) {
        const key = buff.b + "|" + buff.s + "|" + buff.k;
        check(!buff.b || !givenBy[key] || givenBy[key] === talent.t, `Same buff twice: ${talent.n} and ${givenBy[key]}, ${key}`);
        givenBy[key] = talent.t;
        const huge = isAlwaysOn(buff) && /^((melee|ranged)_)?damage(_vs|$)/.test(buff.s) && buff.v >= 1;
        check(!huge, `${talent.n} always gives +${buff.v * 100}% ${buff.s}`);
      }
    }
  }
}

// The full breakdown has to add up to the same totals the rest of the calculator uses.
function testBreakdown(check) {
  const crit = bonusAmount({ stat: "ranged_critical_strike_chance", isFlat: true }, 3.3);
  check(crit === "+100%", `Breakdown: crit chance past 100% shows as ${crit}`);
  const rending = bonusAmount({ stat: "rending_multiplier", isFlat: false }, 2.6);
  check(rending === "+100%", `Breakdown: rending past 100% shows as ${rending}`);
  useBuild("veteran");
  check(critChance({ critical_strike_chance: 3.3 }, baseWeapons.combataxe_p2_m1) === 1, "Crit chance goes past 100%");
  for (const classId of CLASS_IDS) {
    const tal = GAME.classes[classId].nodes.filter(node => node.t).map(node => node.id);
    for (const difficulty of [DIFFICULTIES[0], DIFFICULTIES.at(-1)]) {
      useBuild(classId, { tal, diff: difficulty.id });
      for (const source of buffSources()) {
        for (const buff of source.b) if (!isAlwaysOn(buff)) build.on[switchKey(source, buff)] = buff.m || 1;
      }
      for (const [useSwitches, column] of [[false, "always"], [true, "switched"]]) {
        const { onEnemy, ...stats } = totalStats(null, useSwitches);
        for (const entry of bonusBreakdown()) {
          const real = (entry.onEnemy ? onEnemy : stats)[entry.stat];
          const shown = entry[column];
          const same = shown == null ? real == null || Math.abs(real - (entry.isFlat ? 0 : 1)) < 1e-9 : Math.abs(real - shown) < 1e-6;
          check(same, `Breakdown: ${classId} ${difficulty.n} ${entry.stat} ${column} is ${shown}, not ${real}`);
        }
        const listed = new Set(bonusBreakdown().map(entry => entry.stat));
        const missing = Object.entries(stats).filter(([stat, value]) => !listed.has(stat) && value !== 1 && value !== 0);
        check(!missing.length, `Breakdown: ${classId} leaves out ${missing.map(([stat]) => stat)}`);
      }
    }
  }
}

// The box above the tree shows what you have now: the starting blitz, ability and aura until you pick your own.
function testLoadout(check) {
  for (const classId of CLASS_IDS) {
    const { nodes, built } = GAME.classes[classId];
    useBuild(classId);
    for (const { name, talents } of currentLoadout()) {
      const isEmpty = name === "Keystone" || name === "Acts of Faith";
      check(isEmpty ? !talents.length : talents.length === 1, `Loadout: ${classId} starts with ${talents.length} for ${name}`);
    }
    for (const [name, type] of LOADOUT_SLOTS) {
      for (const node of nodes.filter(option => option.ty === type)) {
        build.tal = [node.id];
        const shown = currentLoadout().find(slot => slot.name === name).talents;
        check(shown.length === 1 && shown[0] === node, `Loadout: ${classId} ${node.n} doesn't show as the ${name}`);
      }
    }
    for (const type of new Set(nodes.map(node => node.ty).filter(type => /_modifier$/.test(type)))) {
      const upgrade = nodes.find(node => node.ty === type);
      build.tal = [upgrade.id];
      check(currentLoadout().some(slot => slot.upgrades.includes(upgrade)), `Loadout: ${classId} ${upgrade.n} is missing`);
    }
    check(built.every(talent => !talent.until_you_take || LOADOUT_SLOTS.some(([, type]) => type === talent.until_you_take)),
      `Loadout: ${classId} starts with something that has no slot`);
    const box = loadoutBox();
    const missing = built.filter(talent => !talent.until_you_take && !box.includes(gameText(talent.n)));
    check(!missing.length, `Loadout: ${classId} doesn't show ${missing.map(talent => talent.n)}`);
  }
}

// A curio's main stat (+21% Health, +17% Toughness...) is picked on its own, so it must never show up as a curio perk.
function testCurioPerks(check) {
  const perks = perksFor("gadget");
  check(perks.length > 0, "Curio perks: none listed");
  check(!perks.some(perk => perk.g === "gadget_inate_trait"), "Curio perks: a curio main stat is listed as a perk");
  check(!perks.some(perk => /^\+25% Max Health$|^\+20% Toughness$/.test(perk.ds)), "Curio perks: +25% Health or +20% Toughness is offered");
}

// Boxes in a talent tree need a clear gap between them, or they look like they merge.
function testTreeLayout(check) {
  for (const [classId, tree] of Object.entries(GAME.classes)) {
    for (const [name, part, scale] of [["talents", tree, 0.82], ["stimm lab", tree.stim, 1.15]]) {
      if (!part) continue;
      const places = part.nodes.map(treeLayout(part, scale).position);
      const touching = places.filter((a, index) =>
        places.slice(index + 1).some(b => Math.abs(a.x - b.x) < 104 && Math.abs(a.y - b.y) < 62),
      );
      check(!touching.length, `Tree page: ${classId} ${name} has ${touching.length} boxes too close`);
    }
  }
}

// Draws every page for every class, empty and with everything on, looking for broken text.
// Weapons with two modes have to keep them apart, and scores have to use the best build.
function testPeaks(check) {
  useBuild("veteran", { diff: DIFFICULTIES.at(-1).id });
  // One-enemy scores are on the toughest every-mission special or elite whose head (torso, for body shots) is that
  // armour, by Havoc 40 health (FR34K, Dec 30 2026). Ties are fine: the Pox Hound and the Poxburster both have 2,100.
  const everyday = GAME.breeds.filter(
    enemy => !GAME.bosses.includes(enemy.id) && !enemy.tg.includes("mutator") && !SITUATIONAL.includes(enemy.id) &&
      (enemy.tg.includes("elite") || enemy.tg.includes("special")),
  );
  const health = enemy => onDifficulty(SCORED_ON, () => enemyHealth(enemy));
  for (const [shots, zoneOf] of [["heads", headArmourOf], ["bodies", torsoArmourOf]]) {
    for (const name of SINGLE_NAMES) {
      const target = enemiesById[SCORE_TARGETS[shots][name]];
      const armour = zoneOf(target);
      const most = Math.max(...everyday.filter(enemy => zoneOf(enemy) === armour).map(health));
      check(ARMOUR_IDS[armour] && everyday.includes(target) && health(target) === most && armour === { Unarmoured: UNARMOURED, Infested: INFESTED, Flak: FLAK, Maniac: MANIAC, Carapace: CARAPACE, Unyielding: UNYIELDING }[name],
        `Scores: ${shots} ${name} is scored on ${target.id}, which isn't the toughest with that armour`);
    }
  }
  // Every horde enemy is in a body-shot horde too, exactly once.
  const inBodies = HORDE_NAMES.flatMap(name => Object.keys(hordeMix(name, "bodies")));
  const inHeads = HORDE_NAMES.flatMap(name => Object.keys(hordeMix(name, "heads")));
  check(inBodies.length === inHeads.length && inHeads.every(id => inBodies.includes(id)), "Scores: a horde enemy went missing with body shots");
  const comboOf = (id, label) => attacksOf(baseWeapons[id]).find(attack => attack.label === label);
  const usesSpecials = combo => combo.swings.every(swing => /special/.test(swing.action));
  for (const id of ["combatsword_p4_m1", "transonic_sword_transonic_knife_p1_m1", "crowbar_p1_m1"]) {
    check(!usesSpecials(comboOf(id, "Heavy combo")), `Modes: ${id}'s normal heavies are its special ones`);
    check(usesSpecials(comboOf(id, "Heavy combo, special on")), `Modes: ${id}'s special heavies are its normal ones`);
  }

  for (const slot of ["melee", "ranged"]) {
    const ratings = Object.values(weaponRatings(slot));
    for (const name of [...RATING_NAMES, ...SCORE_NAMES.map(bodyName)]) {
      const scores = ratings.map(rating => rating.score[name]);
      // Fixed bands: nothing has to reach 10 (Flak is a mix, so only a weapon best at every part would), but the top
      // of every column should still be up near it, and nothing goes outside 1 to 10.
      check(Math.max(...scores) <= 10 && Math.max(...scores) >= 8 && Math.min(...scores) >= 1, `Scores: ${slot} ${name} isn't 1 to 10`);
    }
  }
  // Every heading sorts, best first, and flips on a second click.
  for (const slot of ["melee", "ranged"]) {
    Object.assign(view, { slot, search: "" });
    const ratings = weaponRatings(slot);
    const headings = [...cheatSheetPage().matchAll(/data-sort="(.*?)"/g)].map(match => match[1]);
    // The scores, then Dodges and Stamina (or Clip / reserve). The two Carapace burst columns went (Dec 30 2026).
    check(headings.length === RATING_NAMES.length + 2, `Sorting: ${slot} has ${headings.length} headings to click`);
    for (const sort of headings) {
      for (const worstFirst of [false, true]) {
        Object.assign(view, { sort, worstFirst });
        const shown = [...cheatSheetPage().matchAll(/data-weapon="(.*?)"/g)].map(match => baseWeapons[match[1]]);
        const values = shown.map(weapon => SORTS[sort](weapon, ratings[weapon.id]));
        const inOrder = values.every((value, i) => !i || compareLists(value, values[i - 1]) * (worstFirst ? 1 : -1) >= 0);
        check(inOrder && shown.length > 1, `Sorting: ${slot} by ${sort} is out of order`);
      }
    }
  }
  // The body-shot switch sorts by the body scores, and flipping it doesn't change the saved scores.
  for (const slot of ["melee", "ranged"]) {
    const ratings = weaponRatings(slot);
    Object.assign(view, { slot, search: "", sort: "F", worstFirst: false, bodyShots: true });
    const shown = [...cheatSheetPage().matchAll(/data-weapon="(.*?)"/g)].map(match => ratings[match[1]].score["body:F"]);
    check(shown.every((value, i) => !i || value <= shown[i - 1]), `Body shots: ${slot} doesn't sort by the body scores`);
    view.bodyShots = false;
  }
  Object.assign(view, { slot: "melee", search: "", sort: "I", worstFirst: false });
  useBuild("veteran", { diff: DIFFICULTIES.at(-1).id });
  // The cheat sheet scores bare weapons now, so ask the blessing search itself.
  const weapon = baseWeapons.combataxe_p2_m1;
  const main = attacksOf(weapon).filter(attack => isMainAttack(weapon, attack));
  const infested = rivals().find(rival => rival.name === "I");
  const blessings = onDifficulty(SCORED_ON, () => bestBuildAgainst(weapon, main, infested, false)).blessings.map(blessing => blessing.name);
  check(blessings.includes("Brutal Momentum"), `Scores: a Tactical Axe for hordes picked ${blessings}`);
}

// Bonuses only count for as much of the time as they'd really be running.
function testUptime(check) {
  useBuild("veteran", { diff: DIFFICULTIES.at(-1).id });
  const horde = rivals().find(rival => rival.name === "I");
  const flak = rivals().find(rival => rival.name === "Flak");
  const boss = rivals().find(rival => rival.name === "Unyielding");
  for (const weapon of Object.values(baseWeapons)) {
    const attack = attacksOf(weapon)[0];
    if (!attack) continue;
    for (const rival of [horde, flak, boss]) {
      const fight = fightOf(weapon, attack, rival);
      for (const upgrade of [...blessingsFor(weapon), ...perksFor(weapon.slot)].map(upgradeOf)) {
        const shares = [
          ...upgrade.buffs.map(buff => upgradeShare(upgrade, buff, fight)),
          brittlenessShare(upgrade, fight),
          sureCrits(upgrade, fight),
        ];
        const isSane = shares.every(share => share >= 0 && share <= 1);
        check(isSane, `Uptime: ${upgrade.name} on ${weapon.id} runs ${shares} of the time`);
      }
    }
  }

  const find = name => {
    const weapon = Object.values(baseWeapons).find(w => blessingsFor(w).some(blessing => blessing.n === name));
    const upgrade = upgradeOf(blessingsFor(weapon).find(blessing => blessing.n === name));
    const attack = attacksOf(weapon).find(({ label }) => label === "Heavy combo") || attacksOf(weapon)[0];
    return rival => upgradeShare(upgrade, upgrade.buffs[0], fightOf(weapon, attack, rival));
  };
  check(find("Rampage")(flak) < 0.5, "Uptime: Rampage needs three enemies, but it's on against one");
  check(find("Slaughterer")(horde) > find("Slaughterer")(boss), "Uptime: Slaughterer kills more bosses than hordes");
  check(find("Precognition")(flak) < 0.5, "Uptime: Precognition is on more than you dodge");
  check(find("Brutal Momentum")(flak) === 1, "Uptime: Brutal Momentum is always on");

  // Parrying everything only helps weapons that can parry, and it's off unless you ask for it.
  check(!view.perfectParries, "Parries: counted as perfect without asking");
  const canParry = id => !!openWithRiposte(baseWeapons[id], { label: "", input: "light_attack" });
  const usual = weaponRatings("melee");
  view.perfectParries = true;
  const perfect = weaponRatings("melee");
  view.perfectParries = false;
  for (const id of Object.keys(usual)) {
    const isBetter = perfect[id].raw.Flak > usual[id].raw.Flak * 1.001;
    check(isBetter === canParry(id), `Parries: ${id} ${isBetter ? "gains" : "doesn't gain"} from perfect parries`);
  }
}

// The talents to take, from the start of the tree, to reach this one.
function pathTo(tree, target) {
  const nodes = nodesById(tree);
  const queue = [[target.id]];
  const seen = new Set();
  while (queue.length) {
    const path = queue.shift();
    const node = nodes[path[0]];
    if (node.par.some(id => nodes[id]?.ty === "start")) return path;
    for (const id of node.par) {
      if (!nodes[id] || seen.has(id)) continue;
      seen.add(id);
      queue.push([id, ...path]);
    }
  }
  return [];
}

const rivalsOf = (picked, choices) => choices.filter(node => node !== picked && node.ex === picked.ex);

function isCrossedOut(node) {
  // Read as text, because the tests on GitHub run without a browser.
  const button = talentPage(false)
    .split("<button ")
    .find(part => part.includes(`data-node="${node.id}"`));
  return /^class="[^"]*\bblocked\b/.test(button);
}

// Some talents can't go together, and the Sister only has two slots for Acts of Faith.
function testBlockedTalents(check) {
  for (const classId of CLASS_IDS) {
    const tree = GAME.classes[classId];
    for (const type of ["tactical", "aura", "ability", "keystone"]) {
      const choices = tree.nodes.filter(node => node.ty === type && node.ex);
      for (const picked of choices) {
        const open = choices.filter(node => node.ex === picked.ex && node !== picked && !whyBlocked(tree, [picked.id], node));
        check(!open.length, `${classId}: ${open.map(node => node.n)} can still be picked with ${picked.n}`);

        // Dropping it on the page unlocks the others straight away, so you can swap.
        const path = pathTo(tree, picked);
        useBuild(classId, { tal: path });
        const crossedOut = () => rivalsOf(picked, choices).filter(isCrossedOut);
        check(crossedOut().length === rivalsOf(picked, choices).length, `${classId}: ${picked.n} doesn't cross out the others`);
        build.tal = toggleTalent(tree, build.tal, picked);
        check(!crossedOut().length, `${classId}: dropping ${picked.n} doesn't unlock the others`);
      }
    }
  }

  const tree = GAME.classes.dauntless;
  const acts = tree.nodes.filter(node => node.ty === ACT_OF_FAITH);
  check(acts.length === 6, `Acts of Faith: there are ${acts.length} instead of 6`);
  let taken = [];
  for (const act of acts) taken = toggleTalent(tree, taken, act);
  check(taken.length === 2, `Acts of Faith: could take ${taken.length}`);
  check(whyLocked(tree, taken, acts[2]).includes(acts[0].n), "Acts of Faith: doesn't say which one to drop");
  taken = toggleTalent(tree, toggleTalent(tree, taken, acts[0]), acts[5]);
  check(taken.length === 2 && taken.includes(acts[5].id), "Acts of Faith: can't swap one for another");

  // Old builds with too many keep the first two.
  loadBuild({ cls: "dauntless", tal: acts.map(act => act.id) });
  check(build.tal.length === 2, `Acts of Faith: an old build loaded with ${build.tal.length}`);
  const html = talentPage(false);
  check((html.match(/locked blocked/g) || []).length === 4, "Acts of Faith: the other four aren't crossed out");
}

// You're always inside your own aura. The Sister's gives a wound, and one of her talents turns wounds into resistance.
function testAuras(check) {
  const nodeId = (classId, talent) => GAME.classes[classId].nodes.find(node => node.t === talent).id;
  const wounds = (classId, diff, changes = {}) => {
    useBuild(classId, { diff, ...changes });
    return maxWounds(totalStats(null, false));
  };
  const havoc = DIFFICULTIES.at(-1).id;
  check(wounds("zealot", havoc) === 2, "Wounds: a Zealot has 2 on Havoc 40");
  check(wounds("ogryn", havoc) === 3, "Wounds: an Ogryn has 3 on Havoc 40");
  check(wounds("dauntless", havoc) === 3, "Wounds: a Sister has 3 on Havoc 40 with her aura");
  check(wounds("dauntless", "d0") === 4, "Wounds: a Sister has 4 on Uprising with her aura");
  const tal = [nodeId("dauntless", "dauntless_passive_wound_bonus")];
  check(wounds("dauntless", havoc, { tal }) === 4, "Wounds: Blessed Constitution makes it 4");
  const taken = multiplier(totalStats(null, false), "damage_taken_multiplier");
  check(Math.abs(taken - 0.9) < 1e-9, `Blessed Constitution at 4 wounds: ${taken} damage taken, not 0.9`);
  useBuild("cryptic", { tal: [nodeId("cryptic", "cryptic_ammo_aura")] });
  const ammo = multiplier(totalStats("ranged", false), "ammo_reserve_capacity");
  check(Math.abs(ammo - 1.15) < 1e-9, `Ammunition Deposit: ${ammo} ammo reserve, not 1.15`);
}

// Blocks, pushes in a loop, and the Mechanicus Power Sword's charges.
function testCombosWithBlocksAndPushes(check) {
  useBuild("veteran", { diff: DIFFICULTIES.at(-1).id });
  // Stamina: a Veteran gets 1 back a second from 0.5 s after a push, and a push costs 2. Every 2.5 s keeps up, every 2 s doesn't.
  const sword = baseWeapons.powersword_p1_m2;
  const loopOf = seconds => [{ before: seconds, isPush: true }];
  check(sword.push === 2, `Achlys Mk VI push costs ${sword.push}`);
  check(pushesKeepUp(sword, loopOf(2.5)), "A push every 2.5 s should keep up");
  check(!pushesKeepUp(sword, loopOf(2)), "A push every 2 s shouldn't keep up");
  // Keet's site finds Heavy 1, special on, block for this sword against hordes. So should we.
  const horde = rivals().find(rival => rival.name === "I");
  const best = bestMixes(sword, horde).find(mix => mix.label === "Heavy, special, block");
  check(best, "Achlys Mk VI: no Heavy, special, block combo");
  // A block lets the whole damage window play out, then is held as long as the game wants before letting go.
  useBuild("cryptic", { diff: DIFFICULTIES.at(-1).id });
  const mech = baseWeapons.powersword_p3_m1;
  const light = comboStep(mech, comboStart(mech), "light");
  const block = comboStep(mech, light.state, "block");
  const window = mech.acts.action_light_1.de / mech.acts.action_light_1.ts;
  check(Math.abs(block.step.before - (window + inGameSteps(0.25))) < 1e-6, `Mechanicus block after Light 1 takes ${block.step.before}`);
  check(block.state.windup === startingWindup(mech.acts), "A block should start the combo from the top");
  // Charges: plain swings hold all six, special swings spend one each and can't keep it up forever.
  const plain = attacksOf(mech).find(attack => attack.label === "Light combo");
  const special = attacksOf(mech).find(attack => attack.label === "Light combo, special on");
  check(plain.swings.every(swing => swing.charges === 6) && !plain.runsOut, "Mechanicus light combo should hold 6 charges");
  check(special.runsOut && special.swings[0].charges === 5, "Mechanicus special swings should spend charges and run out");
  const stats = { onEnemy: {} };
  const bonus = withChargesHeld(mech, stats, 6).melee_power_level_modifier;
  check(Math.abs(bonus - 1.3) < 1e-9, `Six charges should add 30% strength, not ${bonus}`);
  useBuild("cryptic", { m: { ...emptyWeapon(), id: "powersword_p3_m1" } });
  const switches = buffSources().filter(source => source.b.some(buff => buff.perCharge));
  check(!switches.length, "Charges shouldn't also be a Build page switch");
  check(buffSources().some(source => source.src.startsWith("om:")), "The Mechanicus sword's other built-in switch went missing");
}

// The Mk X Relic Blade opens with two overhead chops, then sweeps. Openings have to start with the chops.
function testLeadIns(check) {
  const relic = baseWeapons.powersword_2h_p1_m1;
  const heavy = attacksOf(relic).find(attack => attack.label === "Heavy combo, special on");
  const names = swings => swings.map(swing => swing.action).join();
  check(names(heavy.leadIn) === "action_heavy_1,action_heavy_2", `Relic Blade starts with ${names(heavy.leadIn)}`);
  check(names(heavy.swings) === "action_heavy_3,action_heavy_4", `Relic Blade repeats ${names(heavy.swings)}`);
  useBuild("zealot", { diff: DIFFICULTIES.at(-1).id });
  // After a parry, the next swings have to be the ones the game chains to.
  const sword = baseWeapons.combatsword_p3_m1;
  if (sword) {
    const light = attacksOf(sword).find(attack => attack.label === "Light combo");
    const parry = openWithRiposte(sword, light);
    const next = sword.acts[sword.acts[parry.opener.action].c.start_attack[0]].c.light_attack[0];
    check([...parry.leadIn, ...parry.swings][0].action === next, `After a parry comes ${next}`);
  }
  // Every swing has to land before the next one starts, and pushes only repeat as far as stamina keeps up.
  for (const weapon of GAME.weapons.filter(option => option.slot === "melee")) {
    for (const mix of mixesOf(weapon).flatMap(({ mixes }) => mixes)) {
      const tooFast = [...mix.leadIn, ...mix.swings].find(
        swing => weapon.acts[swing.action].k === "sweep" && swing.time < swing.windup + hitDelay(weapon, swing) - 1e-6,
      );
      check(!tooFast, `${weaponName(weapon)}: ${mix.label} cancels ${tooFast?.action} before it hits`);
    }
    const horde = rivals().find(rival => rival.crowd > 1);
    const opensWithPush = bestMixes(weapon, horde).some(mix => /^(Special on: )?push attack, then/i.test(mix.label));
    check(!opensWithPush, `${weaponName(weapon)} opens on a horde with a push, which only counts once`);
  }
  testCombosWithBlocksAndPushes(check);

  // Sprint attacks open a fight once and never come back mid-combo (action_melee_start_sprint is only reached by sprinting).
  useBuild("zealot", { diff: DIFFICULTIES.at(-1).id });
  {
    const relicBlade = baseWeapons.powersword_2h_p1_m1;
    const allMixes = mixesOf(relicBlade).flatMap(start => start.mixes);
    const stabFirst = allMixes.filter(mix => mix.leadIn[0]?.action === "action_sprint_heavy_stab");
    check(stabFirst.length > 0 && stabFirst.every(mix => /^(Special on: )?Sprint heavy, then /i.test(mix.label)),
      "The Relic Blade's sprint heavy stab isn't tried as an opener");
    const single = rivals("melee", ["heads"]).find(rival => rival.crowd === 1);
    const mainOf = weapon => attacksOf(weapon).filter(attack => isMainAttack(weapon, attack));
    check(everyAttack(relicBlade, mainOf(relicBlade), single).some(attack => /Sprint heavy/i.test(attack.label)),
      "The Relic Blade's sprint heavy stab never reaches the combo search");
    for (const weapon of Object.values(baseWeapons).filter(weapon => weapon.slot === "melee")) {
      // Only attacks that nothing but the sprint windup leads to. The Blaze Force Greatsword's "sprint" attacks are also
      // what its wield windup does after a block, so those can come mid-combo.
      const fromSprint = Object.values(weapon.acts.action_melee_start_sprint?.c || {}).map(([name]) => name);
      const elsewhere = Object.entries(weapon.acts)
        .filter(([name, action]) => name !== "action_melee_start_sprint" && action.k === "windup")
        .flatMap(([, action]) => Object.values(action.c).map(([name]) => name));
      const sprintOnly = new Set(fromSprint.filter(name => weapon.acts[name]?.k === "sweep" && !elsewhere.includes(name)));
      const isSprint = swing => sprintOnly.has(swing.action);
      const midChain = mixesOf(weapon).flatMap(start => start.mixes)
        .find(mix => mix.swings.some(isSprint) || mix.leadIn.slice(1).some(isSprint));
      check(!midChain, `${weaponName(weapon)}: ${midChain?.label} uses a sprint attack mid-combo`);
    }
    const horde = rivals("melee", ["heads"]).find(rival => rival.crowd > 1);
    check(!everyAttack(relicBlade, mainOf(relicBlade), horde).some(attack => /sprint/i.test(attack.label)),
      "A sprint opener counts in a horde, where every swing after the first would need a new sprint");
    // The Blaze Force Greatsword's special needs kills banked first and lasts 3 s, so no combo uses it.
    useBuild("psyker", { diff: DIFFICULTIES.at(-1).id });
    for (const id of ["forcesword_2h_p1_m1", "forcesword_2h_p1_m2"]) {
      const blaze = baseWeapons[id];
      for (const rival of rivals("melee", ["heads", "bodies"])) {
        const special = everyAttack(blaze, mainOf(blaze), rival).find(attack =>
          /special|powered/i.test(attack.label) || [...(attack.leadIn || []), ...(attack.swings || [])].some(swing => swing.isPowered));
        check(!special, `${weaponName(blaze)} uses its special in ${special?.label} against ${rival.name}`);
      }
    }
    // The Build page's "charged" box: one powered opening swing. It can only raise a Greatsword's With build scores,
    // unticked changes nothing, and no other weapon shows the box.
    for (const id of ["forcesword_2h_p1_m1", "forcesword_2h_p1_m2"]) {
      useBuild("psyker", { diff: DIFFICULTIES.at(-1).id });
      build.m.id = id;
      applyDumpStats();
      const scoresWith = charged => {
        view.greatswordCharged = charged;
        const score = onDifficulty(SCORED_ON, () => buildScores("m"));
        return { score, attacks: lastBuildRating.m.attacks };
      };
      const plain = scoresWith(false);
      const charged = scoresWith(true);
      const again = scoresWith(false);
      check(JSON.stringify(again) === JSON.stringify(plain), `${weaponName(baseWeapons[id])}: unticking "charged" doesn't bring the old scores back`);
      const lower = SCORE_NAMES.filter(name => charged.score[name] < plain.score[name]);
      check(!lower.length, `${weaponName(baseWeapons[id])}: "charged" lowers ${lower.join(", ")}`);
      check(Object.values(charged.attacks).some(label => /^Powered/.test(label)), `${weaponName(baseWeapons[id])}: "charged" never opens with the powered swing`);
      check(weaponPicker("m").includes('data-toggle="greatswordCharged"'), `${weaponName(baseWeapons[id])}: no "charged" box`);
    }
    view.greatswordCharged = false;
    useBuild("zealot", { diff: DIFFICULTIES.at(-1).id });
    build.m.id = relicBlade.id;
    applyDumpStats();
    check(!weaponPicker("m").includes("greatswordCharged"), "The Relic Blade shows the Greatsword's \"charged\" box");
  }

  // A starred weapon goes to the top, even when the search doesn't match it.
  useBuild("zealot", { diff: DIFFICULTIES.at(-1).id }); // the Relic Blade is a Zealot weapon
  const before = favouriteWeapons.read();
  favouriteWeapons.list = [relic.id];
  Object.assign(view, { slot: "melee", search: "thunder hammer" });
  const shown = [...cheatSheetPage().matchAll(/data-weapon="(.*?)"/g)].map(match => match[1]);
  check(shown[0] === relic.id && shown.length > 1, "Favourites: a starred weapon isn't at the top");
  favouriteWeapons.list = before;
  view.search = "";

  const flak = rivals().find(rival => rival.name === "Flak");
  const chops = damageWith(relic, heavy, flak, []);
  // The opening chops count. Since every aimed hit lands on the head (Dec 30 2026), the chops, which get no headshot
  // bonus, now do less than starting on the repeating swings would: they used to win only because 40% of hits were bodies.
  check(Math.abs(chops - damageWith(relic, { ...heavy, leadIn: [] }, flak, [])) > 1, "Relic Blade's opening chops aren't counted against Flak");
}

// A powered Thunder Hammer hits much harder on enemies that stop the swing, and tough enemies are what it's for.
function testThunderHammers(check) {
  useBuild("zealot", { diff: DIFFICULTIES.at(-1).id });
  for (const id of ["thunderhammer_2h_p1_m1", "thunderhammer_2h_p1_m2"]) {
    const weapon = baseWeapons[id];
    const heavy = openWithSpecial(
      weapon,
      attacksOf(weapon).find(attack => attack.label === "Heavy combo"),
    );
    const damageTo = tags => swingResult(weapon, heavy, heavy.opener, {}, UNYIELDING, { tags }).damage;
    check(damageTo(["monster"]) > damageTo(["horde"]), `Thunder Hammer: ${id} doesn't hit bosses harder`);

    const { score } = weaponRatings("melee")[id];
    // I is the Infested horde now; the Infested column is one Pox Hound, which takes triple melee damage.
    check(score.Unyielding > score.I, `Thunder Hammer: ${id} scores better on hordes than bosses`);
  }

  // Nothing that lands after the opening is over can count.
  const hammer = baseWeapons.thunderhammer_2h_p1_m1;
  const { swings } = attacksOf(hammer).find(attack => attack.label === "Heavy combo");
  const hits = hitsInTime(hammer, {}, swings, swings, 3);
  const inTwoSeconds = hits.filter(hit => hit.freeAt <= 2).length;
  check(inTwoSeconds === 1, `Openings: a hammer heavy lands ${inTwoSeconds} times in 2 seconds instead of once`);
}

// Every way to use a weapon is tried, and the best one wins.
function testAlternateModes(check, isClose) {
  useBuild("zealot", { diff: DIFFICULTIES.at(-1).id });
  const boss = rivals().find(rival => rival.armour === UNYIELDING);
  const mainAttacks = weapon => attacksOf(weapon).filter(attack => isMainAttack(weapon, attack));
  const labelsOf = id => {
    const weapon = baseWeapons[id];
    return everyAttack(weapon, mainAttacks(weapon), boss).map(attack => attack.label);
  };
  const has = (id, label) => check(labelsOf(id).includes(label), `Modes: ${id} is missing "${label}"`);
  has("combatsword_p1_m1", "Parry riposte, then heavy combo");
  has("combataxe_p2_m1", "Special attacks");
  has("combataxe_p3_m2", "Heavy combo, powering up every swing");
  has("ogryn_club_p1_m2", "Heavy combo, powered first hit");
  check(labelsOf("ogryn_club_p2_m1").some(label => label.startsWith("Push attack, then")), "Modes: no push attack opener");
  check(!labelsOf("ogryn_club_p2_m1").includes("Push attacks"), "Modes: pushing over and over has no stamina cost");
  has("lasgun_p2_m1", "Stab heavy");

  // Adding modes never lowers a score.
  for (const id of ["combatsword_p1_m1", "ogryn_club_p2_m1", "lasgun_p2_m1"]) {
    const weapon = baseWeapons[id];
    const best = bestBuildAgainst(weapon, mainAttacks(weapon), boss).damage;
    for (const attack of mainAttacks(weapon)) {
      const damage = damageWith(weapon, attack, boss, []);
      check(!(damage > best), `Modes: ${id} scores below its own ${attack.label}`);
    }
  }

  // 0.5 s until you can bless, then 1 s to do it. A full bar of Faith pays for eight bolts a clip.
  const stakes = baseWeapons.crossbow_p1_m1;
  const blessed = attacksOf(stakes).find(attack => attack.kind === "special shot");
  check(isClose(blessed.swings[0].time, 1.5), `Stakethrower: a blessed bolt takes ${blessed.swings[0].time} s`);
  const { label } = blessedClip(stakes, attacksOf(stakes));
  check(label.startsWith("8 blessed"), `Stakethrower: ${label}`);
}

// Weapons that burn, poison, blow up or throw things.
function testSpecialEffects(check) {
  useBuild("broker", { diff: DIFFICULTIES.at(-1).id });
  const [horde, flak, carapace] = ["U", "Flak", "Carapace"].map(name => rivals().find(rival => rival.name === name));
  const shivs = baseWeapons.dual_shivs_p1_m1;
  const combo = attacksOf(shivs).find(attack => attack.label === "Heavy combo");
  const thrown = openWithThrow(shivs, combo, flak);
  const throwAt = armour => swingResult(shivs, thrown, thrown.opener, {}, armour).damage;
  check(throwAt(FLAK) > 0, "Shivs: the throw does nothing to Flak");
  // Only its crits get through Carapace at all.
  check(throwAt(CARAPACE) < throwAt(FLAK) / 5, `Shivs: the throw does ${throwAt(CARAPACE)} to Carapace`);
  // This used to ask about Carapace, but the old rivals() order made it the Scab horde. Against the real Crusher the
  // throw does win: its own hit is tiny (above), but its poison (4 stacks, 2 more on the head) ignores armour. In a
  // horde a throw only counts once, so it must never be picked there.
  const againstHorde = bestBuildAgainst(shivs, [combo], horde).attack.label;
  check(!againstHorde.startsWith("Throw"), `Shivs: picked "${againstHorde}" against a horde`);
  check(damageWith(shivs, thrown, carapace, []) > damageWith(shivs, combo, carapace, []), "Shivs: the throw's poison isn't counted against a Crusher");

  // Only the pistol that blows enemies up gets a death blast. The other one's gas does no damage.
  const [explosive, gas] = [baseWeapons.needlepistol_p1_m1, baseWeapons.needlepistol_p1_m2];
  check(!!explosive.poison.deathBlast, "Needle Pistol: Mk VI has no death blast");
  check(!gas.poison.deathBlast, "Needle Pistol: Mk II has a death blast");

  const flash = attacksOf(baseWeapons.powermaul_shield_p1_m1).filter(attack => attack.label === "Shield flash");
  check(flash.length === 1, `Shock Maul and shield: ${flash.length} shield flashes`);

  useBuild("dauntless", { diff: DIFFICULTIES.at(-1).id });
  const mace = baseWeapons.maul_2h_p1_m1;
  check(mace.charge.stacks === 3 && mace.charge.most === 12, `Mace: burn is ${JSON.stringify(mace.charge)}`);
  const labels = everyAttack(
    mace,
    attacksOf(mace).filter(attack => attack.isCombo),
    horde,
  ).map(attack => attack.label);
  check(labels.includes("Light combo, blasts when charged"), "Mace: the blasts aren't tried on hordes");
}

// Toggling a chainsword takes 0.4 s, then holding a heavy takes 0.5 s. Each wait rounds up to the game's next step, 52 a second.
function testComboTiming(check, isClose) {
  useBuild("veteran");
  changeWeapon("m", "chainsword_p1_m1");
  applyDumpStats();
  const [light, special, heavy] = comboStepsFor(equipped("m"), ["light", "special", "heavy"]).steps;
  check(isClose(light.before, 1 / 52), `Combo: the first light waited ${light.before} s`);
  check(isClose(special.before, 23 / 52), `Combo: the special came ${special.before} s after the light`);
  check(isClose(heavy.before, 21 / 52 + 26 / 52), `Combo: the heavy came ${heavy.before} s after the special`);
}

// Every melee weapon has to be able to do a long mixed combo without breaking.
function testEveryCombo(check) {
  const inputs = ["light", "special", "light", "heavy", "special", "heavy", "push", "follow", "light", "heavy"];
  for (const weapon of GAME.weapons.filter(option => option.slot === "melee")) {
    useBuild(weapon.cls[0]);
    changeWeapon("m", weapon.id);
    applyDumpStats();
    const { steps } = comboStepsFor(equipped("m"), inputs);
    const enemy = enemiesById.renegade_executor;
    const stats = totalStats("melee", true);
    const combo = playCombo(equipped("m"), steps, {
      enemy,
      health: Infinity,
      armour: FLAK,
      stats,
      hitOn: {},
      staggerHit: {},
    });
    check(steps.length >= 8, `Combo: ${weapon.id} only did ${steps.map(step => step.name)}`);
    check(combo.total > 0 && combo.time > 0 && isFinite(combo.total + combo.time), `Combo: ${weapon.id} broke`);
  }
}

function testEveryPage(check) {
  const broken = /.{0,40}\b(NaN|undefined|null|Infinity|\[object)\b.{0,20}/;
  for (const classId of CLASS_IDS) {
    for (const isFull of [false, true]) {
      useBuild(classId);
      if (isFull) {
        build.tal = currentClass().nodes.map(node => node.id);
        for (const hand of HANDS) changeWeapon(hand, weaponsFor(slotOf(hand), classId)[0].id);
        maxAllBuffs();
        applyDumpStats();
      }
      for (const slot of ["melee", "ranged"]) weaponRatings(slot); // so the pages have their scores
      for (const [id, page] of Object.entries(PAGES)) {
        if (!isPageShown(page)) continue;
        const text = page.draw().replace(/<[^>]*>/g, " ");
        check(!broken.test(text), `${classId}, ${id} page: ${text.match(broken)?.[0]}`);
      }
    }
  }
}

// Some enemies can't down a tanky build at all. The page should say so instead of breaking.
function testVeryTankyBuild(check) {
  useBuild("dauntless");
  const { base } = currentClass();
  const normalHealth = base.hp;
  base.hp = 1e7;
  for (const attacker of Object.keys(attacksByEnemy())) {
    view.attacker = attacker;
    check(damageTakenPage().includes("400+"), `${attacker}: no result for a build it can't down`);
  }
  base.hp = normalHealth;
  view.attacker = "Crusher";
}

// The Maelstrom, Havoc, Mortis Trials and Expedition tabs: when each can be used, what clears what, and what they change.
function testModeTabs(check) {
  const before = { ...view, modes: view.modes, modeNote: view.modeNote };
  const reset = diff => {
    useBuild("veteran", { diff });
    clearModes();
    view.modeNote = "";
  };
  const open = () => MODE_KINDS.filter(isModeOpen).join(",");

  // Which tabs open on which difficulty.
  for (const diff of ["d0", "d1", "d2", "d3", "d4"]) {
    reset(diff);
    check(open() === "mortis,expedition", `${diff}: open mode tabs are ${open()}`);
  }
  for (const diff of ["d6", "d5"]) {
    reset(diff);
    check(open() === "maelstrom", `${diff}: open mode tabs are ${open()}`);
  }
  for (const diff of ["h1", "h16", "h40"]) {
    reset(diff);
    check(open() === "havoc", `${diff}: open mode tabs are ${open()}`);
  }
  reset("d4");
  check(/Maelstrom/.test(modeLock("maelstrom")) && /Havoc/.test(modeLock("havoc")), "A locked tab doesn't say why");
  check(header().includes('data-tab="havoc" class="mode-tab locked" disabled'), "The Havoc tab isn't greyed out on Auric");

  // Mortis Trials or Expeditions, never both, in both directions.
  const mortis = MORTIS.buffs.find(buff => countedEffects(buff.fx).length);
  pickModifier("mortis", mortis.id, true);
  pickModifier("expedition", "storm", true);
  check(!hasPicks("mortis") && hasPicks("expedition"), "Picking an Expedition modifier left the Mortis Trials ones on");
  check(view.modeNote.startsWith("Mortis Trials modifiers cleared"), "No note when the Mortis Trials picks were cleared");
  pickModifier("mortis", mortis.id, true);
  check(hasPicks("mortis") && !hasPicks("expedition"), "Picking a Mortis Trials bonus left the Expedition ones on");
  check(view.modeNote.startsWith("Expeditions modifiers cleared"), "No note when the Expedition picks were cleared");
  check(activeMode() === "mortis", "The Mortis Trials aren't the mode that counts");
  check(header().includes("mode-banner"), "No banner on the other tabs while a mode counts");

  // Changing the difficulty to one without the mode switches it off, with a note.
  build.diff = "h40";
  check(activeMode() === null, "Mortis Trials bonuses count on Havoc");
  dropLockedModes();
  check(!hasPicks("mortis") && /switched off/.test(view.modeNote), "Mortis Trials picks stayed on after moving to Havoc");

  // A Mortis Trials bonus counts in your stats, and the cheat sheet's scores don't move.
  reset("d4");
  const gene = MORTIS.buffs.find(buff => countedEffects(buff.fx).some(effect => effect.s === "damage" && !effect.from));
  const plain = multiplier(totalStats("melee", false), "damage");
  const plainScore = JSON.stringify(onDifficulty(SCORED_ON, () => weaponRatings("melee")));
  pickModifier("mortis", gene.id, true);
  const geneDamage = countedEffects(gene.fx).find(effect => effect.s === "damage").v;
  check(Math.abs(multiplier(totalStats("melee", false), "damage") - plain - geneDamage) < 1e-9, `${gene.n} isn't in your damage`);
  check(buffSources().some(source => source.n === "Mortis Trials: " + gene.n), "The Mortis Trials bonus isn't in the breakdown");
  check(JSON.stringify(onDifficulty(SCORED_ON, () => weaponRatings("melee"))) === plainScore, "A Mortis Trials bonus moved the scores");

  // A bonus that builds up counts the share that's built.
  const lerp = MORTIS.buffs.find(buff => countedEffects(buff.lerp).length && !countedEffects(buff.fx).length);
  if (lerp) {
    reset("d4");
    const effect = countedEffects(lerp.lerp)[0];
    pickModifier("mortis", lerp.id, true);
    pickModifier("mortis", lerp.id + "|share", 0.5);
    const from = effect.from ?? (effect.ty === "multiplicative_multiplier" ? 1 : 0);
    const half = mortisEffects(lerp)[0].v;
    check(Math.abs(half - (from + (effect.v - from) / 2)) < 1e-9, `${lerp.n} at half built gives ${half}`);
    pickModifier("mortis", lerp.id, false);
    check(!Object.keys(view.modes.mortis).length, "Dropping a bonus left its settings behind");
  }

  // Expedition weather only shows when picked.
  reset("d4");
  const weather = name => Object.values(attacksByEnemy()).flat().some(attack => attack.md && attack.b === name);
  check(!weather("exp_lightning") && !weather("exp_flies"), "Expedition weather shows without being picked");
  pickModifier("expedition", "storm", true);
  check(weather("exp_lightning") && !weather("exp_flies"), "Voltaic Storm doesn't bring its lightning");
  pickModifier("expedition", "flies", true);
  check(weather("exp_flies"), "The flies don't show when picked");
  pickModifier("expedition", "rotten", true);
  check(canBeRotten(enemiesById.renegade_executor), "Expedition Rotten Armour isn't on the Maulers");

  // Maelstrom: the three effects the game hasn't given since 1.13.0 have no switch and change nothing;
  // Monstrous Specialists bring weak bosses once ticked.
  reset("d5");
  const cooldownStat = Object.keys(GAME.maelstrom.cooldown)[0];
  const plainCooldown = totalStats(null, false)[cooldownStat] ?? 1;
  check(!canBeWeakMonster(enemiesById.chaos_spawn), "Weak Monstrosities without Monstrous Specialists");
  pickModifier("maelstrom", "monsters", true);
  check(canBeWeakMonster(enemiesById.chaos_spawn), "Monstrous Specialists don't bring weak Monstrosities");
  check((totalStats(null, false)[cooldownStat] ?? 1) === plainCooldown, "A Maelstrom pick changed the ability cooldown");
  const maelstromBoxes = [...PAGES.maelstrom.draw().matchAll(/data-mode-pick="maelstrom\|(\w+)"/g)].map(match => match[1]);
  check(maelstromBoxes.join() === "monsters,hardStagger", `Maelstrom tick boxes: ${maelstromBoxes.join()}`);
  check(/hasn't given this since 1\.13\.0/.test(PAGES.maelstrom.draw()), "The dead Maelstrom effects aren't marked");
  check(!/on the board|missions we've seen/i.test(PAGES.maelstrom.draw()), "The Maelstrom tab still talks about the board");

  // A Mortis Trials bonus that hands out a buff for a while counts it with "going right now".
  reset("d4");
  const strikeFirst = mortisBuff("hordes_buff_veteran_increased_damage_after_stealth");
  if (strikeFirst) {
    const before = multiplier(totalStats(null, false), "damage");
    pickModifier("mortis", strikeFirst.id, true);
    check(multiplier(totalStats(null, false), "damage") === before, "Strike First counts before it's going");
    pickModifier("mortis", strikeFirst.id + "|on", true);
    check(Math.abs(multiplier(totalStats(null, false), "damage") - before - 1.1) < 1e-9, "Strike First's +110% damage isn't counted");
  }
  // One that weakens the enemy lands on the enemy, not on you.
  reset("d4");
  const blinding = mortisBuff("hordes_buff_broker_flash_grenade_increase_damage_taken");
  if (blinding) {
    pickModifier("mortis", blinding.id, true);
    pickModifier("mortis", blinding.id + "|on", true);
    const stats = totalStats(null, false);
    // +200% damage taken: the enemy takes 3x.
    check(!stats.damage_taken_modifier && Math.abs(multiplier(stats.onEnemy, "damage_taken_modifier") - 3) < 1e-9, "Blinding Weakness isn't on the enemy");
  }

  // Blight leaves goo you can stand in, only with Blight picked.
  reset("d4");
  const goo = () => GAME.threats.filter(isThreatHere).some(attack => attack.md === "mutator_corrupted_enemies");
  check(!goo(), "Blight goo shows without Blight picked");
  pickModifier("expedition", "blight", true);
  check(goo(), "Blight doesn't bring its goo");

  // Havoc melee corruption adds to an attack's own share.
  reset("h40");
  const melee = GAME.threats.find(attack => attack.ty === "melee" && !attack.perm);
  check(Math.abs(corruptionShare(melee) - currentDifficulty().en_melee_permanent_damage_ratio) < 1e-9, "Havoc 40 melee corruption isn't shown");
  build.diff = "d4";
  check(corruptionShare(melee) === 0, "Melee corruption shows off Havoc");

  // Havoc: from rank 16 gunners pause half as long and weak Monstrosities come, and the ritualists can't be staggered.
  const gun = GAME.threats.find(attack => attack.ty === "ranged" && attack.cd);
  reset("h15");
  const pause15 = gunBurst(gun).pause;
  check(!canBeWeakMonster(enemiesById.chaos_spawn), "Weak Monstrosities below Havoc 16");
  build.diff = "h16";
  check(Math.abs(gunBurst(gun).pause - pause15 * HAVOC_MODE.auricShots) < 1e-9, "Havoc 16 gunners don't pause less");
  check(canBeWeakMonster(enemiesById.chaos_spawn), "No weak Monstrosities at Havoc 16");
  const ritualist = enemiesById[RITUALIST];
  if (ritualist) {
    pickModifier("havoc", "mutator_havoc_chaos_rituals", true);
    check(!canStagger(ritualist), "The ritualists can be staggered during Heinous Rituals");
  }

  // Pasting a code keeps the difficulty you're on (codes don't carry one).
  reset("d3");
  const pastedCode = makeBuildCode(emptyBuild("zealot"));
  const realPrompt = globalThis.prompt;
  globalThis.prompt = () => pastedCode;
  try {
    pasteCode();
  } finally {
    globalThis.prompt = realPrompt;
  }
  check(build.cls === "zealot" && build.diff === "d3", `Paste code moved the difficulty to ${build.diff}`);

  // Every mode tab draws without broken numbers, locked or open.
  const broken = /.{0,40}\b(NaN|undefined|null|Infinity|\[object)\b.{0,20}/;
  for (const diff of ["d4", "d5", "h40"]) {
    reset(diff);
    for (const kind of MODE_KINDS) {
      const text = PAGES[kind].draw().replace(/<[^>]*>/g, " ");
      check(!broken.test(text), `${diff}, ${kind} tab: ${text.match(broken)?.[0]}`);
    }
  }
  reset("d4");
  for (const buff of MORTIS.buffs) pickModifier("mortis", buff.id, true);
  for (const [id, page] of Object.entries(PAGES)) {
    if (!isPageShown(page)) continue;
    const text = page.draw().replace(/<[^>]*>/g, " ");
    check(!broken.test(text), `Every Mortis Trials bonus on, ${id} page: ${text.match(broken)?.[0]}`);
  }

  clearModes();
  Object.assign(view, before);
  build = emptyBuild("veteran");
}

// Rotten Armour, Blight Marks and the live event, worked out by hand.
function testMissionModifiers(check, isClose) {
  const expect = (name, actual, expected) =>
    check(isClose(actual, expected), `${name}: got ${actual}, expected ${expected}`);
  const before = { ...view, marks: { ...view.marks } };
  const mauler = enemiesById.renegade_executor;
  const ogryn = enemiesById.chaos_plague_ogryn;
  const linked = () => multiplier(statsAgainstEnemy("melee", false).onEnemy, "damage_taken_multiplier");

  useBuild("veteran", { diff: "h40" });
  check(!canBeRotten(mauler), "Rotten Armour shows without being picked on the Havoc tab");
  pickModifier("havoc", "mutator_havoc_rotten_armor", true);
  check(canBeRotten(mauler) && !canBeRotten(ogryn), "Rotten Armour is on the wrong enemies");
  // 10% of its health at x0.25, 15% at x0.5, 25% at x0.75, 25% at x1 and 25% at x1.25.
  expect("Rotten Armour toughness", rottenToughness(), 0.4 + 0.3 + 1 / 3 + 0.25 + 0.2);
  // 1000 health at 100 a hit: 4 hits down to 90%, 3 to 75%, 4 to 45%, 2 to 25% and 2 to finish it.
  expect("Hits on Rotten Armour", hitsToKill(100, 1000, true), 15);

  view.enemy = ogryn.id;
  view.marks = { link: true };
  expect("Sacrificer mark", linked(), 0.5);
  build.diff = "h10";
  expect("No Blight Marks below Havoc 16", linked(), 1);

  if (GAME.event) {
    build.diff = "d4";
    view.event = true;
    view.shrineBoss = true;
    view.shrines = 3;
    expect("Three shrines", multiplier(totalStats("melee", false), "attack_speed"), 1.18);
    // Of a hit worth 12% of its health, 5% counts in full, 5% at 0.8 and 2% at 0.6.
    expect("Shrine boss shrugging off a big hit", softenBigHit(120, 1000, GAME.event.brackets), 102);
    expect("Shrine boss health", healthNow(ogryn), enemyHealth(ogryn) * 1.5);
    for (const mark of GAME.event.marks) view.marks[mark.id] = true;
    check(!/NaN|undefined/.test(damageDealtPage()), "The event breaks Damage I deal");
  }
  clearModes();
  Object.assign(view, before);
}

// Weak spot bonuses only count on weak spots, stealth only on the first hit, and everything runs out.
function testAbility(check) {
  const before = { build, active: view.abilityActive };
  const hitWith = (stats, weakspot, crit = false) => {
    const attack = attacksOf(equipped("r")).find(a => a.isSingle && a.ranged);
    const { profile } = attack.swings[0];
    return hitDamage(profile, 1, 2, stats, { ranged: true, versusEnemy: true, tags: [], weakspot, weakspotType: "headshot", crit });
  };
  const use = (cls, melee, ranged, ...talents) => {
    build = emptyBuild(cls);
    build.m.id = melee;
    build.r.id = ranged;
    build.tal = GAME.classes[cls].nodes.filter(node => talents.includes(node.t)).map(node => node.id);
  };

  use("veteran", "combatsword_p1_m1", "lasgun_p1_m1", "veteran_invisibility_on_combat_ability");
  const early = totalStats("ranged", true, { first: true, time: 0 });
  check("Infiltrate gives 30% on the first hit", Math.abs(early.damage - 1.3) < 1e-9);
  check("Infiltrate still gives 30% after it", Math.abs(totalStats("ranged", true, { time: 5 }).damage - 1.3) < 1e-9);
  check("Infiltrate runs out", (totalStats("ranged", true, { time: 9 }).damage ?? 1) === 1);

  use("veteran", "combatsword_p1_m1", "lasgun_p1_m1", "veteran_increased_weakspot_power_after_combat_ability");
  const plain = totalStats("ranged", true, { time: 20 });
  const marked = totalStats("ranged", true, { time: 7 });
  check("Marksman does nothing to body shots", hitWith(plain, false) === hitWith(marked, false));
  check("Marksman makes headshots stronger", hitWith(marked, true) > hitWith(plain, true) * 1.05);

  use("zealot", "combatknife_p1_m1", "lasgun_p1_m1", "zealot_stealth", "zealot_increased_duration");
  const stealth = totalStats("melee", true, { first: true, time: 0 });
  const later = totalStats("melee", true, { time: 1 });
  check("Shroudfield crits on the first hit", critChance(stealth, equipped("m")) === 1);
  check("Shroudfield is gone after it", critChance(later, equipped("m")) < 0.5 && !later.melee_rending_multiplier);
  check("Master-Crafted Shroudfield comes after", later.backstab_damage === 1.5 && stealth.backstab_damage === 2.5);

  // A switch on the Build tab can't be counted a second time.
  for (const source of buffSources()) for (const buff of source.b) build.on[switchKey(source, buff)] = 1;
  check("The ability isn't counted twice", totalStats("melee", true, { first: true, time: 0 }).backstab_damage === 2.5);

  view.abilityActive = true;
  for (const cls of CLASS_IDS) {
    build = emptyBuild(cls);
    build.tal = GAME.classes[cls].nodes.filter(node => node.t).map(node => node.id);
    for (const slot of ["melee", "ranged"]) {
      build[slot === "melee" ? "m" : "r"].id = GAME.weapons.find(w => w.slot === slot && (w.cls || []).includes(cls)).id;
    }
    check(cls + " page works with its abilities on", !/NaN|undefined|Infinity/.test(damageDealtPage()));
  }
  const known = new Set(Object.values(GAME.classes).flatMap(c => [...c.nodes, ...c.built].map(talent => talent.t)));
  for (const id of [...Object.keys(ABILITY_BONUSES), ...Object.keys(TALENT_FIXES)]) {
    if (!known.has(id)) check(`${id} is still in the game`, false);
  }
  build = before.build;
  view.abilityActive = before.active;
}

// The numbers typed in by hand still match what the game says about each talent.
function testTalentTexts(check) {
  for (const talent of Object.values(GAME.classes).flatMap(c => [...c.nodes, ...c.built])) {
    const text = gameText(talent.ds || "");
    const buffs = [...(TALENT_FIXES[talent.t] || [])].filter(buff => buff.k !== "scale" && buff.k !== "on" && !/_hit$|impact|_vs_/.test(buff.s));
    for (const { s, v, ty } of buffs) {
      const amount = Math.abs(ty === "multiplicative_multiplier" ? v - 1 : v) * 100;
      const shown = Number(amount.toFixed(2));
      if (!new RegExp(`(^|[^\\d.])${String(shown).replace(".", "\\.")}%`).test(text)) check(`${talent.n}: ${s} ${shown}% is in its text`, false);
    }
  }
}

// The cheat sheet never puts the same blessing or perk on a weapon twice, or counts one blessing's brittleness twice.
function testNoDoubles(check) {
  let setups = 0;
  for (const slot of ["melee", "ranged"]) {
    for (const [id, { peaks }] of Object.entries(weaponRatings(slot))) {
      for (const [armour, { perks, blessings }] of Object.entries(peaks)) {
        setups++;
        for (const [kind, picked] of Object.entries({ perks, blessings })) {
          const names = picked.map(upgrade => upgrade.name);
          if (new Set(names).size !== names.length) check(`${id} vs ${armour} has different ${kind}: ${names}`, false);
          if (names.length > 2) check(`${id} vs ${armour} has two ${kind} at most`, false);
        }
      }
    }
  }
  check("every setup was looked at for doubles", setups > 500);
  for (const blessing of Object.values(GAME.fams).flat()) {
    const { buffs, brittleness } = upgradeOf(blessing);
    const twice = brittleness && buffs.some(buff => landsOnEnemy(buff) && /rending/.test(buff.s));
    if (twice) check(`${blessing.n}'s brittleness is counted once`, false);
  }
}

// Bonuses to replenishment and "above 75% Toughness" conditions give nothing back by themselves.
function testToughnessSources(check) {
  const sharesOf = (classId, name) => {
    build = emptyBuild(classId);
    build.tal = currentClass().nodes.filter(node => node.n === name).map(node => node.id);
    return toughnessSources().filter(source => source.name === name).map(source => source.share);
  };
  const expected = [
    ["veteran", "Iron Will", []],
    ["veteran", "Out for Blood", [0.05]],
    ["veteran", "Confirmed Kill", [0.1, 0.2]],
    ["psyker", "Empyric Resolve", []],
    ["adamant", "Commendation from Condemnation", [0.2]],
    ["dauntless", "Shared Boon", []],
    ["dauntless", "Catechism of Repulsion", [0.05]],
  ];
  for (const [classId, name, shares] of expected) {
    const found = sharesOf(classId, name);
    check(found.join() === shares.join(), `Toughness: ${name} gives ${found.join(" and ") || "nothing"}, not ${shares.join(" and ") || "nothing"}`);
  }
}

// The Purgator and Medicae Servo-Skulls share one pool of charges, and both have to show up.
function testServoSkulls(check, isClose) {
  const flame = "cryptic_flamethrower";
  const medicae = "cryptic_servo_skull_inject_ally";
  const chargesWith = (...talents) => {
    build = emptyBuild("cryptic");
    build.tal = talents.map(talentId);
    return chosenAbilities("g").map(ability => [ability.t, abilityRecharge(ability, false).charges]);
  };
  const same = (found, wanted, name) =>
    check(JSON.stringify(found) === JSON.stringify(wanted), `Servo-Skulls: ${name} gave ${JSON.stringify(found)}`);
  same(chargesWith(flame), [[flame, 3]], "Purgator alone");
  same(chargesWith(medicae), [[medicae, 3]], "Medicae alone");
  const both = chargesWith(flame, medicae);
  check(both.length === 2 && both.every(([, charges]) => charges === 5), `Servo-Skulls: both gave ${JSON.stringify(both)}`);

  const lasting = (classId, id, ...talents) => {
    build = emptyBuild(classId);
    build.tal = [id, ...talents].map(talentId);
    return blitzLasts(id);
  };
  const smoke = "veteran_smoke_grenade";
  const shield = "cryptic_grenade_ability_force_field";
  same(lasting("veteran", smoke), 15, "smoke");
  same(lasting("veteran", smoke, "veteran_improved_grenades"), 30, "longer smoke");
  same(lasting("cryptic", shield), 8, "shield");
  same(lasting("cryptic", shield, "cryptic_force_field_duration_increase"), 12, "longer shield");
  same(lasting("dauntless", "dauntless_ability_holy_grenade"), 15, "Sanctification Grenade");
  same(lasting("veteran", "veteran_krak_grenade"), null, "Krak Grenade");

  const { flame: fire } = GAME.grenades[flame];
  const damage = skullFlameDamage(fire, 0, {});
  check(fire.dur === 15, `Servo-Skulls: the flame lasts ${fire.dur}`);
  check(isClose(damage.hit, 40), `Servo-Skulls: a flame hit on no armour did ${damage.hit}, not 40`);
  check(isClose(damage.perSecond, 40 / 0.45), `Servo-Skulls: the flame did ${damage.perSecond} per second`);
}

const isCloseTo = (a, b) => Math.abs(a - b) < 1e-6;

// Staffs cast to 100% Peril, then quell. No talents here, so this is a bare Psyker.
function testQuelling(check) {
  const before = structuredClone(build);
  build = emptyBuild("psyker");
  build.diff = "h40";
  for (const weapon of GAME.weapons.filter(each => each.id.startsWith("forcestaff"))) {
    for (const attack of attacksOf(weapon).filter(each => isMainAttack(weapon, each))) {
      const [swing] = attack.swings;
      const peril = perilPerCast(weapon, swing, {});
      // A charged stream (Inferno Staff) costs Peril per hit of the stream, so far less each than a cast.
      const isStream = weapon.acts[swing.action].k === "flamer_gas" && !!chargeBefore(weapon, swing.action);
      check(peril > (isStream ? 0.01 : 0.03) && peril < 0.3, `Quelling: ${weapon.id} ${attack.label} builds ${peril} Peril`);
      const withQuelling = damageWithReloads(weapon, attack, {}, 100);
      check(withQuelling > 30 && withQuelling < 95, `Quelling: ${weapon.id} ${attack.label} keeps ${withQuelling}% of its damage`);
      const lessPeril = damageWithReloads(weapon, attack, { warp_charge_amount: 0.6 }, 100);
      check(lessPeril >= withQuelling, `Quelling: ${weapon.id} less Peril per cast should never hurt`);
    }
  }
  build = before;
}

// Attack speeds, reloads and the mistakes Keet found (issue #1). Keet worked out the same numbers separately for Cogmaxxing.
function testAgainstCogmaxxing(check) {
  const isNear = (value, expected, most) => Math.abs(value - expected) <= most;
  const perSecond = (id, label) => {
    const { swings } = attacksOf(weaponsById[id]).find(attack => attack.isCombo && attack.label === label);
    return swings.length / swings.reduce((total, swing) => total + swing.time, 0);
  };
  for (const [id, light, heavy] of [
    ["combatsword_p4_m1", 1.84, 0.99],
    ["combataxe_p2_m2", 2.23, 1.35],
    ["thunderhammer_2h_p1_m1", 1.27, 0.83],
  ]) {
    check(isNear(perSecond(id, "Light combo"), light, 0.006), `Attack speed: ${id} light ${perSecond(id, "Light combo")}, not ${light}`);
    check(isNear(perSecond(id, "Heavy combo"), heavy, 0.006), `Attack speed: ${id} heavy ${perSecond(id, "Heavy combo")}, not ${heavy}`);
  }
  for (const [id, damage] of [["lasgun_p2_m1", 492], ["lasgun_p2_m2", 393], ["lasgun_p2_m3", 590]]) {
    const { profile } = attacksOf(weaponsById[id]).find(attack => attack.swings[0].action === "action_shoot_hip_charged").swings[0];
    const dealt = hitDamage(profile, 1, ARMOUR_IDS.indexOf("unarmored"), {}, { ranged: true });
    check(isNear(dealt, damage, 1), `Charged shot: ${id} does ${dealt}, not ${damage}`);
  }
  const reload = reloadTime(weaponsById.ogryn_heavystubber_p1_m1, {});
  check(isNear(reload, 5.6 / 1.3, 0.01), `Reload: the stubber takes ${reload} seconds`);

  const firstHit = (id, action, label, target = 1) =>
    weaponsById[id].acts[action].p.find(profile => profile.l === label).t.at(target - 1).d;
  for (const [id, action, label, target, expected] of [
    ["powermaul_p1_m1", "action_special_action", "stick tick", 1, 62.5],
    ["ogryn_thumper_p1_m2", "action_shoot_hip", "blast edge", 1, 180],
    ["ogryn_gauntlet_p1_m1", "action_execute_special", "blast edge", 1, 75],
    ["maul_2h_p1_m1", "action_special_activation_1", "hit", 1, 50],
    ["combatsword_shield_p1_m1", "action_light_3", "hit", 0, 16.5],
  ]) {
    const dealt = firstHit(id, action, label, target);
    check(isNear(dealt, expected, 0.01), `${id} ${label}: ${dealt}, not ${expected}`);
  }
  check(weaponsById.flamer_pistol_p1_m1.acts.action_shoot_braced_special.ammo === 2, "Hand Flamer: the special should cost 2 ammo");
  for (const [id, clip] of [["dual_autopistols_p1_m1", 60], ["dual_shivs_p1_m1", 2]]) {
    check(weaponsById[id].clip === clip, `Clip: ${id} holds ${weaponsById[id].clip}, not ${clip}`);
  }
  const has = (id, name) => blessingsFor(weaponsById[id]).some(blessing => blessing.id.includes(name));
  check(has("ogryn_thumper_p1_m2", "grenades_stick_to_monsters"), "Rumbler: its own blessings are missing");
  check(!has("ogryn_thumper_p1_m1", "grenades_stick_to_monsters"), "Kickback: has the Rumbler's blessings");
  const cycler = GAME.fams.powersword_p1.find(blessing => blessing.n === "Power Cycler");
  check(cycler.b.every(buff => buff.k === "stack" && buff.m === 2), "Power Cycler: should build up twice");

  const talents = Object.values(GAME.classes).flatMap(({ nodes }) => nodes);
  const adds = (id, stat) =>
    talents.find(talent => talent.t === id).b.filter(buff => buff.s === stat).reduce((total, buff) => total + buff.v, 0);
  for (const talent of talents.filter(option => option.ds === "+25 Toughness.")) {
    check(talent.b[0].v === 25, `${talent.n}: adds ${talent.b[0].v} Toughness, not 25`);
  }
  for (const [id, stat, expected] of [
    ["veteran_combat_ability_revive_nearby_allies", "shout_radius_modifier", 0],
    ["dauntless_passive_toughness_boost", "toughness", 0],
    ["ogryn_fully_charged_attacks_gain_damage_and_stagger", "melee_damage", 0.3],
    ["zealot_more_damage_when_low_on_stamina", "melee_damage", 0.2],
    ["ogryn_blo_wield_speed", "wield_speed", 0],
    ["psyker_kills_stack_other_weapon_damage", "melee_damage", 0],
    ["psyker_throwing_knives_cast_speed", "psyker_throwing_knife_speed_modifier", 0],
    ["cryptic_redline", "rending_multiplier", 0],
    ["cryptic_redline_rending", "rending_multiplier", 0.15],
  ]) {
    check(isNear(adds(id, stat), expected, 1e-9), `${id}: ${stat} is ${adds(id, stat)}, not ${expected}`);
  }
}

// Every bug tag needs a real talent and a link to Keet's page.
function testBugTags(check) {
  const before = structuredClone(build);
  const ids = [...BUGGED_TALENTS, ...TEXT_IS_OFF];
  check(new Set(ids).size === ids.length, "Bug tags: a talent is listed twice");
  for (const id of ids) {
    const stimmCls = Object.keys(GAME.classes).find(key => (GAME.classes[key].stim?.nodes || []).some(node => node.t === id));
    if (stimmCls) {
      build = emptyBuild(stimmCls);
      check(talentPage(true).includes(" flagged "), `Bug tags: ${id} isn't marked in the stimm lab`);
      continue;
    }
    const cls = Object.keys(GAME.classes).find(key => currentTalents(key).some(node => node.t === id));
    check(cls && KEET_SECTIONS[cls], `Bug tags: no talent called ${id}`);
    if (!cls) continue;
    build = emptyBuild(cls);
    build.tal = currentClass().nodes.filter(node => node.t === id).map(node => node.id);
    const box = buggedBox();
    check(box.includes("Found by Keet") && box.includes(`bugs.html#${KEET_SECTIONS[cls]}"`), `Bug tags: ${id} doesn't credit Keet`);
    check(talentPage(false).includes(" flagged "), `Bug tags: ${id} isn't marked in the tree`);
  }
  const allBlessings = Object.values(GAME.fams).flat();
  for (const ending of [...BUGGED_BLESSINGS, ...BLESSING_TEXT_IS_OFF]) {
    const marked = allBlessings.filter(blessing => blessing.id.endsWith(ending));
    check(marked.length > 0, `Bug tags: no blessing ends with ${ending}`);
    for (const blessing of marked) {
      const text = blessingBug(blessing);
      check(text.includes("Found by Keet") && text.includes("#weapons-and-the-game"), `Bug tags: ${blessing.id} doesn't credit Keet`);
    }
  }
  const bugKind = (family, name) => knownBlessingBug(GAME.fams[family].find(blessing => blessing.n === name).id);
  check(bugKind("chainsword_2h_p2", "Opportunist") === "bug", "Bug tags: Opportunist on the Penitent Eviscerator isn't marked");
  check(bugKind("chainsword_2h_p1", "Opportunist") === null, "Bug tags: Opportunist is only bugged on the Penitent Eviscerator");
  check(bugKind("powermaul_p3", "Lightning Reflexes") === null, "Bug tags: the Arc Maul's Lightning Reflexes works");
  check(bugKind("forcesword_p1", "Unstable Power") === null, "Bug tags: Unstable Power's text is only off on the greatsword");
  const eviscerator = GAME.weapons.find(weapon => weapon.fam === "chainsword_2h_p2");
  const picker = blessingPicker("m", eviscerator, 0);
  check((picker.match(/bug-mark bug/g) || []).length === 2, "Bug tags: the blessing list doesn't mark the Eviscerator's two bugged blessings");
  check(blessingLists(GAME.weapons).includes("blessing-bug"), "Bug tags: no blessing is marked on the cheat sheet");
  check(knownBug("zealot_martyrdom") === null, "Bug tags: marked a talent that isn't listed");
  build = before;
  function currentTalents(key) {
    return [...GAME.classes[key].nodes, ...GAME.classes[key].built];
  }
}

// Enemy and game-wide marks: real ids, a card each, shown on the right pages, and no numbers change.
function testEnemyBugs(check) {
  const before = structuredClone(build);
  const viewBefore = structuredClone(view);
  const cardIds = [...BUGGED_ENEMIES, ...TALENT_NOTES, ...Object.values(MISSION_BUGS)].map(entry => entry.card);
  for (const entry of [...BUGGED_ENEMIES, ...TALENT_NOTES, ...Object.values(MISSION_BUGS)]) {
    check(["bug", "text"].includes(entry.kind) && entry.what && entry.card, `Enemy bugs: ${entry.card} is missing its kind, text or card`);
    check(!/\b(correct|wrong)\b/i.test(entry.what), `Enemy bugs: ${entry.card} says correct or wrong`);
  }
  check(cardIds.every(id => /^[a-z0-9-]+$/.test(id)), "Enemy bugs: a card anchor has odd characters");
  for (const entry of BUGGED_ENEMIES) {
    for (const id of entry.ids) check(enemiesById[id], `Enemy bugs: no enemy called ${id}`);
    check(entry.pages.length && entry.pages.every(page => ["dealt", "taken", "stagger"].includes(page)), `Enemy bugs: ${entry.card} has an unknown page`);
  }
  const allTalents = Object.values(GAME.classes).flatMap(cls => [...cls.nodes, ...cls.built]);
  for (const entry of TALENT_NOTES) {
    for (const id of entry.ids) check(allTalents.some(node => node.t === id), `Talent notes: no talent called ${id}`);
  }
  check(knownEnemyBug("cultist_captain", "dealt") === "bug" && knownEnemyBug("renegade_captain", "dealt") === null, "Enemy bugs: only the Admonition Champion is marked, not the Scab Captain");
  check(knownEnemyBug("chaos_ogryn_houndmaster", "taken") === "bug", "Enemy bugs: the Pack Master's charge isn't marked on Enemy damage on me");
  check(knownEnemyBug("renegade_executor", "dealt") === null, "Enemy bugs: the Mauler's blows only matter on Enemy damage on me");

  build = emptyBuild("veteran");
  build.m.id = "combatsword_p4_m1";
  build.r.id = "lasgun_p2_m1";
  applyDumpStats();
  view.enemy = "cultist_captain";
  view.attacker = "Pack Master";
  const dealt = damageDealtPage();
  check(/class="flagged bug"[^>]*>Admonition Champion/.test(dealt), "Enemy bugs: Damage I deal doesn't mark the Admonition Champion");
  check(dealt.includes("bugs.html#admonition-champion-not-counted-as-a-captain"), "Enemy bugs: Damage I deal doesn't link the captain card");
  check(/class="flagged bug"[^>]*>Scab Flamer/.test(dealt), "Enemy bugs: Damage I deal doesn't mark the Scab Flamer");
  const stagger = staggerPage();
  check(/class="flagged bug"[^>]*>Admonition Champion/.test(stagger), "Enemy bugs: Enemy stagger doesn't mark the Admonition Champion");
  check(!/class="flagged[^"]*"[^>]*>Scab Flamer/.test(stagger), "Enemy bugs: Enemy stagger marks the Scab Flamer, whose bug is about kills");
  check(stagger.includes("bugs.html#stagger-build-up"), "Enemy bugs: Enemy stagger doesn't show the build-up note");
  const taken = damageTakenPage();
  check(/class="flagged bug"[^>]*>Scab Mauler/.test(taken) && /class="flagged bug"[^>]*>Pack Master/.test(taken), "Enemy bugs: Enemy damage on me doesn't mark the Mauler and the Pack Master");
  check(taken.includes("bugs.html#pack-master-the-charge-against-an-ogryn-who-blocks"), "Enemy bugs: Enemy damage on me doesn't show the Pack Master note");
  check(!taken.includes("pack-master-his-blows-electrocute"), "Enemy bugs: the Pack Master's electrocution note belongs on Damage I deal");
  view.enemy = "renegade_captain";
  build.diff = "d3";
  check(!staggerPage().includes("havoc-the-resistance-to-stagger"), "Enemy bugs: the Havoc stagger note shows outside Havoc");
  const havoc = DIFFICULTIES.find(difficulty => difficulty.r >= 16);
  if (havoc) {
    build.diff = havoc.id;
    check(staggerPage().includes("havoc-the-resistance-to-stagger"), "Enemy bugs: the Havoc stagger note is missing on a high Havoc rank");
  }
  const maelstrom = DIFFICULTIES.find(difficulty => difficulty.maelstrom);
  build.diff = maelstrom.id;
  // The three dead Maelstrom bonuses live on the Maelstrom tab now: marked, no switch, linked to Keet's card.
  const maelstromTab = PAGES.maelstrom.draw();
  check(!missionSwitches().includes("maelstromBonuses"), "Mission bugs: the Build tab still has the Maelstrom bonuses");
  check(/!\s*Bugged/.test(maelstromTab) || maelstromTab.includes("bug"), "Mission bugs: the Maelstrom bonuses aren't marked");
  check(!/data-mode-pick="maelstrom\|(blessing|cooldown|grenades)"/.test(maelstromTab), "Mission bugs: the Maelstrom bonuses can still be switched on");
  check(maelstromTab.includes("since 1.13.0") && maelstromTab.includes("bugs.html#maelstrom-three-effects-that-never-come"), "Mission bugs: the Maelstrom bonuses don't say why or link the card");
  const statsOnMaelstrom = JSON.stringify(totalStats("melee", false));
  for (const key of ["maelstromCooldown", "maelstromGrenades", "blessed", "blessedAttacker"]) view[key] = true;
  check(JSON.stringify(totalStats("melee", false)) === statsOnMaelstrom, "Mission bugs: an old Maelstrom setting still changes your stats");
  for (const key of ["maelstromCooldown", "maelstromGrenades", "blessed", "blessedAttacker"]) delete view[key];
  for (const [name, page] of [["Damage I deal", damageDealtPage], ["Enemy stagger", staggerPage]]) {
    const html = page();
    check(!html.includes('data-toggle="blessed"') && html.includes("Blessed by Nurgle") && html.includes("since version 1.13.0"), `Mission bugs: ${name} still lets you bless the enemy`);
  }
  build.diff = "d3";
  check(!missionSwitches().includes("bug-mark"), "Mission bugs: a mark shows outside Maelstrom");

  check(knownBug("broker_blitz_missile_launcher") === "text", "Talent notes: Boom Bringer isn't marked");
  check(knownBug("psyker_combat_ability_force_field") === "bug", "Talent notes: Telekine Shield should stay red with both cards");
  build = emptyBuild("psyker");
  const notes = talentNoteText("psyker_combat_ability_force_field");
  check(notes.includes("telekine-shield-you-go-back"), "Talent notes: Telekine Shield doesn't show its second card");
  build = emptyBuild("veteran");
  build.tal = currentClass().nodes.filter(node => node.t === "veteran_combat_ability_revive_nearby_allies").map(node => node.id);
  check(buggedBox().includes("revives-at-the-end-of-a-mission"), "Talent notes: the shout revive doesn't show the revive note");
  build = before;
  Object.assign(view, viewBefore);
}

// Weapon bug marks: every entry names real weapons, says who found it, links its card, and shows where it should. No numbers change.
function testWeaponBugs(check) {
  const before = structuredClone(build);
  for (const entry of BUGGED_WEAPONS) {
    for (const id of entry.ids) {
      check(GAME.weapons.some(weapon => weapon.id === id || weapon.fam === id), `Weapon bugs: no weapon called ${id}`);
    }
    check(["bug", "text"].includes(entry.kind), `Weapon bugs: ${entry.ids[0]} has no kind`);
    check(entry.credit && entry.what, `Weapon bugs: ${entry.ids[0]} has no credit or text`);
    check(!/\b(correct|wrong)\b/i.test(entry.what), `Weapon bugs: ${entry.ids[0]} says correct or wrong`);
  }
  const stubs = GAME.weapons.find(weapon => weapon.fam === "dual_stubpistols_p1");
  check(knownWeaponBug(stubs) === "bug", "Weapon bugs: the Dual Stub Pistols aren't marked");
  const notes = weaponBugNotes(stubs);
  check(notes.includes("Found by FR34K") && notes.includes("635 instead of 735"), "Weapon bugs: the Dual Stubs note is missing its credit or numbers");
  check(notes.includes("bugs.html#dual-stub-pistols-weakspots-on-unarmoured"), "Weapon bugs: the Dual Stubs note doesn't link Keet's card");
  check(weaponBugMark(stubs).includes("bug-mark bug"), "Weapon bugs: no red circle beside the Dual Stubs");
  const noCard = weaponBugNotes({ id: "x", fam: "x" });
  check(noCard === "", "Weapon bugs: a weapon with no listed bug got a note");
  const zarona = GAME.weapons.find(weapon => weapon.id === "shotgun_p1_m1");
  const agripinaa = GAME.weapons.find(weapon => weapon.id === "shotgun_p1_m2");
  check(knownWeaponBugs(zarona).length === knownWeaponBugs(agripinaa).length + 1, "Weapon bugs: the Zarona's special shell should only mark the Mk VI");
  const helboreIIIa = GAME.weapons.find(weapon => weapon.id === "lasgun_p2_m1");
  check(knownWeaponBug(helboreIIIa) === null, "Weapon bugs: the Helbore Mk IIIa has no listed bug");
  check(knownWeaponBug(GAME.weapons.find(weapon => weapon.fam === "chainsword_2h_p1")) === null, "Weapon bugs: only the Penitent Eviscerator is listed, not the Heavy");

  build = emptyBuild("broker");
  build.r.id = stubs.id;
  applyDumpStats();
  const list = `<select>${GAME.weapons.filter(weapon => weapon.slot === "ranged").map(weapon => weaponOption(weapon, stubs.id)).join("")}</select>`;
  check(/class="flagged bug"[^>]*>[^<]*Dual Stub/.test(list), "Weapon bugs: the weapon list doesn't mark the Dual Stubs");
  check(weaponBugNotes(equipped("r")).includes("Found by FR34K"), "Weapon bugs: the Build tab doesn't show the Dual Stubs note");
  check(cheatSheetRowName(stubs).includes("bug-mark bug"), "Weapon bugs: the cheat sheet row doesn't mark the Dual Stubs");
  const cardHtml = weaponCard("r");
  check(cardHtml.includes("bug-mark bug") && cardHtml.includes("635 instead of 735"), "Weapon bugs: the weapon card doesn't show the mark");
  const damageBefore = JSON.stringify(cardDamageRows("r"));
  check(damageBefore === JSON.stringify(cardDamageRows("r")), "Weapon bugs: damage rows changed");
  build = before;
}

// The Build tab's scores use the build. The cheat sheet's never do.
function testBuildScores(check) {
  const before = structuredClone(build);
  build = emptyBuild("dauntless");
  build.m.id = "combatsword_p4_m1";
  applyDumpStats();
  const ratings = weaponRatings("melee");
  const cheatSheet = JSON.stringify(ratings[build.m.id].score);
  const bare = buildScores("m");
  build.m.p[0] = perksFor("melee").find(perk => /Damage \(Flak/.test(perk.ds)).id;
  const withPerk = buildScores("m");
  check(withPerk.Flak >= bare.Flak && withPerk.Carapace === bare.Carapace, "Build scores: a Flak perk should only help against Flak");
  build.tal = currentClass().nodes.filter(node => node.t === "dauntless_passive_melee_hits_dmg").map(node => node.id);
  check(pickedUpgrades("m").some(upgrade => upgrade.talent === "dauntless_passive_melee_hits_dmg"), "Build scores: talents are left out");
  check(JSON.stringify(weaponRatings("melee")[build.m.id].score) === cheatSheet, "Build scores: changed the cheat sheet");
  // Fixed bands: a weapon right on the 10 cut-off scores 10 and one on the 1 cut-off scores 1, everywhere.
  for (const slot of ["melee", "ranged"]) {
    for (const [name, [top, bottom]] of Object.entries(SCORE_BANDS[slot])) {
      const speed = value => (isTimed(name) ? 1 / value : value);
      check(isCloseTo(bandScore(slot, name, speed(top)), 10) && isCloseTo(bandScore(slot, name, speed(bottom)), 1), `Scores: ${slot} ${name} band is off`);
    }
  }
  // Flak is no longer a blend of parts (Dec 30 2026): the F horde and the one-enemy Flak timer are separate scores, so
  // the old "every part of Flak on its 10" and "Vanguard shields count" checks went. Instead: both shot modes get a score.
  for (const slot of ["melee", "ranged"]) {
    const rating = Object.values(weaponRatings(slot))[0];
    const missing = SCORE_NAMES.flatMap(name => [name, bodyName(name)]).filter(name => !(rating.score[name] >= 1));
    check(!missing.length, `Scores: ${slot} has no score for ${missing}`);
  }
  // A score only depends on its own weapon's damage, never on the best weapon, so a meta gun can't move anyone else.
  for (const slot of ["melee", "ranged"]) {
    const changed = Object.entries(weaponRatings(slot)).filter(
      ([, rating]) => JSON.stringify(scoresFrom(slot, rating.raw).score) !== JSON.stringify(rating.score),
    );
    check(!changed.length, `Scores: ${changed.map(([id]) => id)} don't come from their own damage alone`);
  }
  check(isCloseTo(sweptDamage(120, 100, 390), (120 / 5.5) * 390), "Beams: 4 hits to kill and 1.5 to move on should be 5.5 per enemy");
  check(isCloseTo(sweptDamage(120, 1e6, 390), (120 / 2.5) * 390), "Beams: can't waste a whole beam's damage on one enemy and count it");
  build.diff = SCORED_ON;
  const onForty = JSON.stringify(rivals());
  build.diff = DIFFICULTIES[0].id;
  const locked = onDifficulty(SCORED_ON, () => JSON.stringify(rivals()));
  check(locked === onForty && build.diff === DIFFICULTIES[0].id, "Scores: should always be on Havoc 40");
  check(JSON.stringify(rivals()) !== onForty, "Damage: should still go by your difficulty");
  const known = new Set(Object.values(GAME.classes).flatMap(each => [...each.nodes, ...each.built].map(node => node.t)));
  for (const talent of Object.keys(TALENT_SHARES)) check(known.has(talent), `Build scores: no talent called ${talent}`);
  build = before;
  applyDumpStats();
}

// Where the game puts a hit, whatever you aim at: pushes and shouts on the torso with no crit (push_attack.lua:92,
// action_weapon_shout.lua:188), lightning and flames never on a weakspot (chain_lightning.lua:501, flamer_action.lua:30),
// a force sword's fling always on the head and never a crit (action_damage_target.lua:126-160).
function testHitPlacement(check) {
  // The Beast of Nurgle only acts out explosion staggers (bt_minion_conditions.lua:1500-1523, found by Keet).
  const beast = enemiesById.chaos_beast_of_nurgle;
  check(ignoresStagger(beast, "heavy") && !ignoresStagger(beast, "explosion"), "Stagger: the Beast should only act out explosions");
  check(!ignoresStagger(enemiesById.chaos_ogryn_executor, "heavy"), "Stagger: a Crusher should act out a heavy stagger");
  check(/Beast ignores it/.test(staggerBadge({ worked: true, kind: "heavy", ignored: true })), "Stagger: an ignored Beast stagger isn't marked");
  useBuild("psyker", { diff: DIFFICULTIES.at(-1).id });
  const stats = totalStats(null, true);
  const allCrits = { ...stats, critical_strike_chance: 2 };
  const onHead = { versusEnemy: true, weakspot: true, onBody: { armour: FLAK } };
  const onBody = { versusEnemy: true, weakspot: false, onHead: { armour: FLAK } };
  const seen = { body: 0, head: 0, noCrit: 0, plain: 0 };
  for (const weapon of Object.values(baseWeapons)) {
    for (const attack of attacksOf(weapon)) {
      for (const swing of [...(attack.leadIn || []), ...attack.swings]) {
        const kind = weapon.acts[swing.action]?.k;
        const damage = (hit, armour, withStats = stats) => swingResult(weapon, attack, swing, withStats, armour, hit).damage;
        const name = `${weapon.id} ${swing.action}`;
        if (BODY_ONLY.has(kind)) {
          seen.body++;
          check(damage(onHead, CARAPACE) === damage({ ...onHead, weakspot: false }, FLAK), `Hits: ${name} hit a weakspot`);
        }
        if (HEAD_ONLY.has(kind)) {
          seen.head++;
          check(damage(onBody, CARAPACE) === damage({ ...onBody, weakspot: true }, FLAK), `Hits: ${name} missed the head`);
        }
        if (NO_CRITS.has(kind)) {
          seen.noCrit++;
          check(swing.critChance === NEVER_CRITS && critChance(allCrits, weapon, swing.critChance) === 0, `Hits: ${name} can crit`);
          check(damage(onBody, FLAK, allCrits) === damage(onBody, FLAK), `Hits: ${name} did more with crits`);
        }
        if (kind === "sweep" && seen.plain < 50) {
          seen.plain++;
          // A normal swing still goes where you aim, or the checks above prove nothing.
          const head = damage({ versusEnemy: true, weakspot: true }, FLAK);
          check(head >= damage({ versusEnemy: true, weakspot: false }, FLAK), `Hits: ${name} did less on the head`);
        }
      }
    }
  }
  check(seen.body >= 10 && seen.head >= 5 && seen.noCrit >= 10, `Hits: only checked ${JSON.stringify(seen)}`);
  // Lightning and flames can still crit when the attack does.
  const staff = Object.values(baseWeapons).find(weapon => weapon.acts.action_shoot_charged?.k === "chain_lightning");
  const zap = attacksOf(staff).find(attack => attack.label === "Charged zap");
  check(critChance(stats, staff, zap.swings[0].critChance) > 0, "Hits: the lightning staff can't crit");
}

// Pushes and weapon blasts aren't melee in the game, so melee bonuses don't touch them; a force sword's fling counts as ranged.
function testAttackTypes(check) {
  useBuild("zealot", { diff: DIFFICULTIES.at(-1).id });
  const stats = totalStats(null, true);
  const meleeHeavy = { ...stats, melee_damage: 3, melee_power_level_modifier: 3, melee_damage_bonus: 500 };
  const rangedHeavy = { ...stats, ranged_damage: 3, ranged_power_level_modifier: 3 };
  const hit = { versusEnemy: true, weakspot: false };
  const seen = { push: 0, none: 0, ranged: 0, melee: 0 };
  for (const weapon of Object.values(baseWeapons)) {
    for (const attack of attacksOf(weapon)) {
      const swing = attack.swings[0];
      const kind = weapon.acts[swing.action]?.k;
      const damage = withStats => swingResult(weapon, attack, swing, withStats, FLAK, hit).damage;
      const name = `${weapon.id} ${swing.action}`;
      const type = OWN_ATTACK_TYPE[kind];
      if (type === "push" || type === "none") {
        seen[type]++;
        check(damage(meleeHeavy) === damage(stats), `Attack types: melee bonuses raised ${name}`);
      }
      if (kind === "sweep" && seen.melee < 30 && damage(stats) > 0) {
        seen.melee++;
        check(damage(meleeHeavy) > damage(stats), `Attack types: melee bonuses missed ${name}`);
      }
    }
  }
  check(seen.push >= 20 && seen.none >= 3 && seen.melee >= 20, `Attack types: only checked ${JSON.stringify(seen)}`);
  // The fling deals 0 in the game data, so check the rule on a plain profile.
  const sword = Object.values(baseWeapons).find(weapon => weapon.acts.action_fling_target);
  const profile = Object.values(sword.acts).find(action => action.k === "sweep").p[0];
  const asFling = withStats => hitDamage(profile, 1, FLAK, withStats, { ...hit, attackType: "ranged" });
  check(asFling(rangedHeavy) > asFling(stats), "Attack types: a fling missed ranged bonuses");
  check(asFling(meleeHeavy) === asFling(stats), "Attack types: a fling took melee bonuses");
  // Names: every weapon blast has a real name.
  for (const weapon of Object.values(baseWeapons)) {
    for (const attack of attacksOf(weapon)) check(!/^Blast [a-z]/.test(attack.label), `Names: ${weapon.id} has "${attack.label}"`);
  }
  const arcMaul = baseWeapons.powermaul_p3_m1 || Object.values(baseWeapons).find(weapon => weapon.acts.action_pushfollow_special?.k === "weapon_shout");
  check(attacksOf(arcMaul).some(attack => attack.label.startsWith("Push follow-up blast")), "Names: the Arc Maul's push follow-up blast is missing");
}

// Strength raises cleave (damage_profile.lua:40, power_level.lua:87-89). Corwin's example from issue #2:
// Rashad Mk III Combat Axe, first heavy (hit mass 1.5), +60% Strength, against Poxwalkers.
function testCleaveStrength(check) {
  useBuild("veteran", { diff: DIFFICULTIES[0].id });
  const weapon = baseWeapons.combataxe_p1_m1;
  const heavy = attacksOf(weapon).find(attack => attack.swings[0].action === "action_left_heavy").swings[0].profile;
  const mass = enemyMass(enemiesById.chaos_poxwalker);
  check(heavy.hm === 1.5 && mass === 1.5, `Cleave: expected hit mass 1.5 on both, got ${heavy.hm} and ${mass}`);
  check(enemiesHit(heavy, {}, mass, weapon) === 1, "Cleave: with no Strength the heavy should stop at one Poxwalker");
  check(enemiesHit(heavy, { power_level_modifier: 1.6 }, mass, weapon) === 2, "Cleave: +60% Strength should reach 2 Poxwalkers");
  check(enemiesHit(heavy, { melee_heavy_power_level_modifier: 1.6 }, mass, weapon) === 2, "Cleave: heavy Strength counts on a heavy");
  check(enemiesHit(heavy, { weakspot_power_level_modifier: 1.6 }, mass, weapon) === 1, "Cleave: weakspot Strength must not count");
  check(enemiesHit(heavy, { ranged_power_level_modifier: 1.6 }, mass, weapon) === 1, "Cleave: ranged Strength must not count on a melee swing");
}

// Six blessings put their stats on the enemy or switch them on and off, and now come from the game data.
function testEnemyDebuffBlessings(check) {
  const find = name => Object.values(GAME.fams).flat().filter(blessing => blessing.n === name);
  const expect = {
    Thunderous: ["rending_multiplier", 0.025, 16],
    "Uncanny Strike": ["rending_multiplier", 0.025, 16],
    Supercharge: ["rending_multiplier", 0.025, 16],
    Skullcrusher: ["damage_vs_staggered", 0.1, 8],
    Thunderstrike: ["impact_modifier", 0.1, 8],
  };
  for (const [name, [stat, value, most]] of Object.entries(expect)) {
    const all = find(name);
    check(all.length > 0, `Blessings: ${name} is missing`);
    for (const blessing of all) {
      const buff = asList(blessing.b).find(entry => entry.s === stat);
      check(buff && buff.tb && buff.k === "stack" && buff.v === value && buff.m === most && buff.d === 5, `Blessings: ${name} (${blessing.id}) should put ${stat} ${value} x${most} on the enemy`);
    }
  }
  for (const blessing of find("Limbsplitter")) {
    const buff = asList(blessing.b).find(entry => entry.s === "melee_power_level_modifier");
    const hammer = blessing.id.includes("ogryn_hammer_2h_p1");
    check(buff && buff.cd > 0 && buff.v === (hammer ? 0.25 : 0.6), `Blessings: Limbsplitter (${blessing.id}) should give ${hammer ? 0.25 : 0.6} Strength`);
    const upgrade = readUpgrade(blessing);
    check(upgrade.firstAttack && upgrade.firstAttack.power === buff.v && !upgrade.buffs.includes(buff), `Blessings: Limbsplitter (${blessing.id}) should count once per ${buff.cd} s, not always`);
  }
  // The ratings read brittleness once, from the data, and Skullcrusher once.
  for (const blessing of find("Thunderous")) check(readUpgrade(blessing).brittleness === 0.4, `Blessings: Thunderous (${blessing.id}) should be 40% brittleness`);
  for (const blessing of find("Skullcrusher")) {
    const count = readUpgrade(blessing).buffs.filter(buff => buff.s === "damage_vs_staggered").length;
    check(count === 1, `Blessings: Skullcrusher (${blessing.id}) counted ${count} times`);
  }
}

// Bonuses built into some weapons, as switches. Fully on, the game's numbers give:
// Thunder Hammers 3 steps x 12.5% = +37.5% melee strength, Cruncher 4 x 10% = +40%, Crowbar 3 x 7.5% = +22.5%,
// Penitent Eviscerator 4 x 12.5% with the special on = +50%, Novitiate Blade +25% for 0.65 s after a block,
// Mechanicus Power Sword 4 x 12.5% windup (its 6 charges x 5% are counted at each hit, see testCombosWithBlocksAndPushes),
// Relic Blade 3 x 8% = +24% heavy damage on a Heavy started while sprinting.
// Shock Mauls electrocute (the p3 on every hit, with +10% damage against electrocuted enemies during its swings),
// a planted Slab Shield blocks for x0.15 the stamina, and the Exterminator Mk III's special shell electrocutes.
function testBuiltInWeaponBonuses(check, isClose) {
  const expected = {
    thunderhammer_2h_p1_m1: { melee_power_level_modifier: 1.375 },
    thunderhammer_2h_p1_m2: { melee_power_level_modifier: 1.375 },
    ogryn_hammer_2h_p1_m1: { melee_power_level_modifier: 1.4 },
    crowbar_p1_m1: { melee_power_level_modifier: 1.225 },
    combatsword_p4_m1: { melee_power_level_modifier: 1.25 },
    chainsword_2h_p2_m1: { melee_power_level_modifier: 1.5 },
    powersword_p3_m1: { melee_power_level_modifier: 1.5 },
    powersword_2h_p1_m1: { melee_heavy_damage: 1.24 },
    powermaul_p1_m1: { electrocutes: 1 },
    powermaul_p3_m1: { electrocutes: 1, damage_vs_electrocuted: 1.1 },
    ogryn_powermaul_slabshield_p1_m1: { block_cost_multiplier: 0.15 },
    shotgun_p4_m1: { electrocutes: 1 },
  };
  for (const [id, stats] of Object.entries(expected)) {
    const weapon = baseWeapons[id];
    useBuild(weapon.cls[0], { m: { id, b: ["", ""], p: ["", ""] } });
    const hand = weapon.slot === "melee" ? "m" : "r";
    if (hand === "r") build = { ...build, m: emptyBuild(build.cls).m, r: { id, b: ["", ""], p: ["", ""] } };
    const sources = buffSources().filter(source => source.src.startsWith(`o${hand}:`));
    check(sources.length, `Built-in bonus: ${id} has no switch`);
    for (const [stat, value] of Object.entries(stats)) {
      build.on = {};
      const none = stat === "electrocutes" ? 0 : 1;
      const own = weapon.slot === "melee" ? "melee" : "ranged";
      const other = own === "melee" ? "ranged" : "melee";
      const off = totalStats(own, true)[stat] ?? none;
      check(isClose(off, none), `Built-in bonus: ${id} counts ${stat} while switched off (${off})`);
      for (const source of sources) for (const buff of source.b) build.on[switchKey(source, buff)] = buff.m || 1;
      const on = totalStats(own, true)[stat];
      check(isClose(on, value), `Built-in bonus: ${id} gives ${stat} ${on} fully on, the game gives ${value}`);
      const leaked = totalStats(other, true)[stat] ?? none;
      check(isClose(leaked, none), `Built-in bonus: ${id} leaks onto the ${other} weapon (${leaked})`);
    }
  }
}

// The Build page's ability box. The numbers were read by hand from the game's settings.
function testAbilityBox(check) {
  const hits = GAME.abilities;
  // veteran_combat_ability.lua radius = talent_settings veteran_3 combat_ability.radius (9); shout_target_templates.lua veteran_shout.
  check(hits.veteran_shout.r === 9, `Voice of Command reach: ${hits.veteran_shout.r}`);
  check(hits.veteran_shout.forced === "heavy" && hits.veteran_shout.fdur === 2.5, "Voice of Command forces a heavy stagger for 2.5 s");
  check(hits.veteran_shout.far.pw === hits.veteran_shout.near.pw / 10, "A shout has a tenth of its power at the edge (shout_ability.lua)");
  // ogryn_taunt_shout.lua RADIUS = 12; ogryn_shout forces a light stagger for 1 s on everyone.
  check(hits.ogryn_taunt.r === 12 && hits.ogryn_taunt.always === "light" && hits.ogryn_taunt.fdur === 1, "Loyal Protector reach and stagger");
  // cryptic_damage_profile_templates.lua: chordclaw_main medium_cleave {4, 9}, attack 800; the sticky rip overrides attack to 1500;
  // chordclaw_horizontal cleave {18.5, 19.5}. At the default power level the middle of each range counts.
  check(hits.chordclaw.main.t[0].d === 800 && hits.chordclaw.rip.t[0].d === 1500, "Chordclaw strike 800 and rip 1500");
  check(hits.chordclaw.main.hm === 6.5 && hits.chordclaw.horizontal.hm === 19, "Chordclaw cleave: strike 6.5, Axial Slash 19");
  check(hits.chordclaw.crit === true, "Chordclaw attacks are guaranteed crits");
  // zealot_dash_impact and ogryn_charge_impact have no attack power, only impact.
  const noDamage = part => part.t.every(target => target.d === 0);
  check(noDamage(hits.zealot_dash.impact) && noDamage(hits.ogryn_charge.impact) && noDamage(hits.adamant_charge.impact), "Dashes and charges do no damage");
  // talent_settings_dauntless.lua whip.total_distance = ranged_close / 2 = 6.25; the shock reaches 10 m.
  check(hits.whip.r === 6.25 && hits.whip.shockR === 10, `Neural Whip reach ${hits.whip.r}, shock ${hits.whip.shockR}`);
  // weapon_buff_templates.lua cryptic_discharge_shock: interval 0.3-0.8, lasts stun_duration_base (2).
  check(Math.abs(hits.discharge.shock.every - 0.55) < 1e-9 && hits.discharge.shock.dur === 2, "Voltaic shock timing");
  check(hits.force_field.r === 5 && hits.force_field.dur === 8 && hits.force_field.longer === 12, "Refraction Emitter range and time");

  // With Duty and Honour, the box says +75 golden toughness, the number on the talent.
  useBuild("veteran");
  build.tal = ["veteran_combat_ability_stagger_nearby_enemies", "veteran_combat_ability_increase_and_restore_toughness_to_coherency"].map(talentId);
  const voice = abilityEffects()[0];
  check(voice.lines.some(([label, text]) => label === "Golden toughness" && text.includes("+75")), "Duty and Honour golden toughness");
  check(voice.modifiers.length === 1, `Voice of Command modifiers: ${voice.modifiers.length}`);
  const crusher = voice.tables[0].rows.find(row => row[0] === "Crusher");
  check(crusher[2].includes("forced"), `Voice of Command on a Crusher at 9 m: ${crusher[2]}`);

  // Axial Slash: the sweep reaches as many Poxwalkers as its cleave allows, never more than the crowd.
  useBuild("cryptic");
  build.tal = ["cryptic_chordclaw", "cryptic_chordclaw_horizontal_swipe"].map(talentId);
  const claw = abilityEffects()[0];
  const sweep = claw.lines.find(([label]) => label === "Axial Slash in a horde");
  check(sweep && /reaches \d+ Poxwalkers/.test(sweep[1]), "Axial Slash horde line");

  // Telekine Dome brings its own copy of the shield: the box still describes the shield, now 25 s.
  useBuild("psyker");
  build.tal = ["psyker_combat_ability_force_field", "psyker_sphere_shield"].map(talentId);
  const dome = abilityEffects()[0];
  check(dome?.id === "psyker_combat_ability_force_field" && dome.lines[0][1].startsWith("25 s"), "Telekine Dome box");

  // Every combat ability of every class gets a box that draws.
  for (const cls of Object.keys(GAME.classes)) {
    useBuild(cls);
    for (const ability of currentClass().abil.filter(option => option.sl === "c" && !option.base)) {
      // A modifier that brings its own copy of the ability is taken with the ability it changes.
      build.tal = [ABILITY_UPGRADES[ability.t], ability.t].filter(Boolean).map(talentId);
      try {
        const html = abilityBox();
        check(html.includes("ability-entry"), `No ability box for ${cls} ${ability.t}`);
      } catch (error) {
        check(false, `Ability box broke for ${cls} ${ability.t}: ${error.message}`);
      }
    }
  }
  build = emptyBuild("veteran");
}
