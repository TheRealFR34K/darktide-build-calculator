// "Damage I deal": pick an enemy and what's wrong with it, and see every attack against it.

// stat matches the bonuses that care about each state, so ones your build can't use are faded.
const ENEMY_STATES = [
  { id: "burn", name: "Burning", stat: /_vs_burning/ },
  { id: "bleed", name: "Bleeding", stat: /_vs_bleeding/ },
  { id: "elec", name: "Electrocuted", stat: /_vs_electrocuted/ },
  { id: "tox", name: "Poisoned (Chem Toxin)", stat: /_vs_toxin/ },
  { id: "supp", name: "Suppressed", stat: /_vs_suppressed/ },
  { id: "fresh", name: "Above 75% health", stat: /_vs_healthy/, onlyIfUsed: true },
  { id: "busy", name: "Busy with a teammate", stat: /_vs_nonthreat/, onlyIfUsed: true },
];

// The game never stacks the same debuff twice, so skip a teammate's copy if yours is already on.
const isOwnDebuffOn = debuff =>
  buffSources().some(
    source =>
      source.n === debuff.n &&
      source.b.some(buff => !isAlwaysOn(buff) && /damage_taken/.test(buff.s) && build.on[switchKey(source, buff)]),
  );

// Your stats, plus the brittleness and team debuffs picked on this page.
function statsAgainstEnemy(slot, useSwitches) {
  const stats = totalStats(slot, useSwitches);
  if (Number(view.brittleness)) {
    stats.onEnemy.rending_multiplier = multiplier(stats.onEnemy, "rending_multiplier") + view.brittleness / 100;
  }
  for (const debuff of GAME.debuffs) {
    const stacks = Number(view.debuffs[debuff.id]) || 0;
    if (!stacks || isOwnDebuffOn(debuff)) continue;
    for (const { s: stat, v: value, ty: type } of debuff.e) {
      const current = multiplier(stats.onEnemy, stat);
      const isMultiplied = type === "multiplicative_multiplier";
      stats.onEnemy[stat] = isMultiplied ? current * Math.pow(value, stacks) : current + value * stacks;
    }
  }
  return stats;
}

function damageDealtPage() {
  const enemy = enemiesById[view.enemy];
  const isHead = view.aim === "head";
  const target = {
    enemy,
    isHead,
    armour: ARMOUR_IDS.indexOf((isHead && enemy.oz?.head) || enemy.a),
    health: enemyHealth(enemy),
    mass: enemyMass(enemy),
  };

  const weapons = HANDS.map(equipped).filter(Boolean);
  const results = weapons.map(weapon => damageCard(weapon, target)).join("");

  return `
    <div class="bar">
      <label>Enemy ${dropdown("v.enemy", optionList(targetEnemies, view.enemy))}</label>
      <label>Aim ${dropdown(
        "v.aim",
        optionList(
          [
            ["body", "Body"],
            ["head", "Head"],
          ],
          view.aim,
        ),
      )}</label>
      <label>Range ${dropdown(
        "v.far",
        optionList(
          [
            ["0", "Close"],
            ["1", "Far"],
          ],
          String(view.far),
        ),
      )}</label>
    </div>
    ${enemyStateCard()}
    <p class="headline">${escapeHtml(enemy.n)}: <b>${whole(target.health)}</b> health on
      ${escapeHtml(currentDifficulty().n)}, hitting <b>${ARMOUR_NAMES[target.armour]}</b>.</p>
    ${results}
    ${
      weapons.length
        ? note(`Weapons are figured with your dump stat at 60% and the rest at 80%. If you haven't picked one, all five count
            as 80%. Bleed, burn and other damage over time aren't added in, so weapons that lean on those hit harder than this
            says. Reloads and heat aren't counted, and shotguns assume every pellet lands. Meltagun beams and lightning staffs
            only show single ticks.`)
        : card("Nothing to show", "<p>Pick a weapon on the Build tab first.</p>")
    }`;
}

function enemyStateCard() {
  const statNames = HANDS.map(equipped)
    .filter(Boolean)
    .flatMap(weapon => Object.keys(totalStats(weapon.slot, true)));
  const isUsed = state => statNames.some(name => state.stat.test(name));

  const states = ENEMY_STATES.filter(state => isUsed(state) || !state.onlyIfUsed).map(
    state => `<label class="${isUsed(state) ? "" : "faded"}">
      <input type="checkbox" data-state="${state.id}" ${view.states[state.id] ? "checked" : ""}> ${state.name}</label>`,
  );
  const staggers = [
    ["0", "No"],
    ["1", "Lightly"],
    ["2", "Medium"],
    ["3", "Heavily"],
  ];
  const sides = [
    ["front", "The front"],
    ["back", "Behind"],
  ];
  const activeDebuffs = GAME.debuffs.filter(debuff => view.debuffs[debuff.id]).length;

  return card(
    "What's wrong with the enemy",
    `<div class="bar">
      <label>Staggered ${dropdown("v.stagger", optionList(staggers, String(view.stagger)))}</label>
      <label>Hit from ${dropdown("v.side", optionList(sides, view.side))}</label>
      ${states.join("")}
    </div>
    <div class="bar"><label>Brittleness
      <input type="range" min="0" max="100" step="2.5" value="${view.brittleness}" data-brittleness="1"> <b>${percent(view.brittleness / 100)}</b>
    </label></div>
    ${note(`Faded ones change nothing with your current build. Brittleness is what's on it from teammates, on top of any you
      switched on yourself.`)}
    <details ${activeDebuffs ? "open" : ""}>
      <summary>Marked or weakened by the team${activeDebuffs ? ` (${activeDebuffs} on)` : ""}</summary>
      ${GAME.debuffs.map(teamDebuffSwitch).join("")}
    </details>`,
    "wide",
  );
}

function teamDebuffSwitch(debuff) {
  const [effect] = debuff.e;
  const stacks = view.debuffs[debuff.id] || 0;
  const perStack = effect.ty === "multiplicative_multiplier" ? effect.v - 1 : effect.v;
  const isStacking = effect.m > 1;

  const slider = `<input type="range" min="0" max="${effect.m}" value="${stacks}" data-debuff-stacks="${debuff.id}">
    <i>${stacks}/${effect.m}</i>`;
  const text = [
    `${/^melee/.test(effect.s) ? "melee " : ""}damage taken +${percent(perStack)}`,
    isStacking ? " per stack, on the enemy you tag" : "",
    isOwnDebuffOn(debuff) ? ". Already on in your build, so it isn't counted twice" : "",
  ];
  return `
    <div class="switch${stacks ? " on" : ""}">
      <label>
        <input type="checkbox" data-debuff="${debuff.id}" data-max="1" ${stacks ? "checked" : ""}>
        <b>${escapeHtml(gameText(debuff.n))}</b> (${escapeHtml(GAME.classes[debuff.c].name)})
      </label>
      ${isStacking ? slider : ""}
      <small>${text.join("")}</small>
    </div>`;
}

function damageCard(weapon, { enemy, isHead, armour, health, mass }) {
  const CROWD = 6;
  const always = statsAgainstEnemy(weapon.slot, false);
  const switched = statsAgainstEnemy(weapon.slot, true);
  const attacks = attacksOf(weapon).filter(attack => attack.kind !== "push");
  const fromBehind = weapon.slot === "melee" ? "back" : "flank";

  const hitOn = attack => ({
    ...view.states,
    versusEnemy: true,
    enemyId: enemy.id,
    tags: enemy.tg,
    weakspot: isHead && !!enemy.hw,
    weakspotType: enemy.hw,
    hitzone: hitzoneMultiplier(enemy, isHead, attack),
    far: Number(view.far) > 0,
    side: view.side === "front" ? null : fromBehind,
    stagger: Number(view.stagger),
    ranged: attack.ranged,
    explosion: attack.explosion,
  });

  const perSecondRows = attacks
    .filter(attack => attack.isCombo || attack.swings[0].time)
    .map(attack => {
      const perSecond = (stats, ...crowd) => damagePerSecond(weapon, attack, stats, armour, hitOn(attack), ...crowd);
      const damage = perSecond(switched);
      return [
        escapeHtml(attack.label),
        whole(perSecond(always)),
        `<b>${whole(damage)}</b>`,
        damage ? oneDecimal(health / damage) + " s" : "–",
        attack.isCombo ? whole(perSecond(switched, CROWD, mass)) : "–",
      ];
    });

  const singleHitRows = attacks
    .filter(attack => attack.isSingle)
    .map(attack => {
      const { profile } = attack.swings[0];
      const damageOf = crit => hitDamage(profile, 1, armour, switched, { ...hitOn(attack), crit });
      const damage = damageOf(false);
      return [
        escapeHtml(attack.label),
        `<b>${whole(damage)}</b>`,
        whole(damageOf(true)),
        damage > 0 ? whole(Math.ceil(health / damage)) : "never",
        weapon.slot === "melee" ? enemiesHit(profile, switched, mass, weapon) : "–",
      ];
    });

  return card(
    weaponName(weapon),
    `<h3>Damage per second</h3>
    ${table(["Attack", "Always on", "With switches", "Time to kill", `Into a crowd of ${CROWD}`], perSecondRows)}
    <h3>Every single hit</h3>
    ${table(["Attack", "Hit", "Crit", "Hits to kill", "Enemies per swing"], singleHitRows)}`,
    "wide",
  );
}
