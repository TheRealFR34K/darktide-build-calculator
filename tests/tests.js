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
  testVeryTankyBuild(check);

  build = emptyBuild("veteran");
  return problems;
}

const useBuild = (classId, changes = {}) => {
  build = { ...emptyBuild(classId), ...changes };
  applyDumpStats();
};
const talentId = talent => currentClass().nodes.find(node => node.t === talent).id;

// Each case is a random hit, with the damage the game's own code gave for it.
function testDamageFormula(cases, check) {
  for (const test of cases) {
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

    // With nothing else on the build, both columns of the weapon card should match.
    useBuild(classId, { [hand]: { ...emptyWeapon(), id: weapon.id } });
    for (const [name, onCard, withBuild] of cardDamageRows(hand)) {
      check(withBuild.replace(/<[^>]*>/g, "") === onCard, `${label} ${name} changes with an empty build`);
    }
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

  for (const name of Object.keys(READY_MADE)) {
    const missing = loadReadyMade(name);
    if (missing.length) problems.push(`${name} build: can't find ${missing.join(", ")}`);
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

// Draws every page for every class, empty and with everything on, looking for broken text.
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
  for (const attacker of Object.keys(attacksByEnemy)) {
    view.attacker = attacker;
    check(damageTakenPage().includes("400+"), `${attacker}: no result for a build it can't down`);
  }
  base.hp = normalHealth;
  view.attacker = "Crusher";
}
