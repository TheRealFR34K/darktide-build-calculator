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
  (view.abilityActive && abilityBonuses().some(({ talent, buffs }) => talent.n === debuff.n && buffs.some(landsOnEnemy))) ||
  buffSources().some(
    source =>
      source.n === debuff.n &&
      source.b.some(buff => !isAlwaysOn(buff) && /damage_taken/.test(buff.s) && build.on[switchKey(source, buff)]),
  );

// Your stats, plus the brittleness and team debuffs picked on this page.
function statsAgainstEnemy(slot, useSwitches, moment = null) {
  const stats = totalStats(slot, useSwitches, moment, enemiesById[view.enemy].tg);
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
  addMarks(stats, enemiesById[view.enemy]);
  if (isBlessed()) {
    for (const armour of ARMOUR_IDS) stats.onEnemy[armour + "_damage"] = BLESSED_DAMAGE;
  }
  return stats;
}

// Blessed enemies glow, take 35% less damage and soak up ten times the cleave. The game's code never blesses anyone
// (see MODE_BUGS), so this only shows when you tick "count it as the text says" on the Maelstrom tab.
const BLESSED_DAMAGE = 1 + GAME.maelstrom.blessed.unarmored_damage;
const isBlessed = () => view.blessed && isPicked("maelstrom", "blessing");
const canBeWeakBoss = enemy => canBeWeakMonster(enemy);

function healthNow(enemy) {
  let health = enemyHealth(enemy);
  if (canBeWeakBoss(enemy) && view.weakBoss) health *= weakMonsterHealth(enemy);
  if (isShrineBoss(enemy)) health *= GAME.event.bossHealth;
  return health;
}

// The body part you're aiming at can have its own armour, and Rotten Armour turns heads and limbs Infested.
function armourAt(enemy, isHead) {
  if (isHead && isRotten(enemy)) return INFESTED;
  return ARMOUR_IDS.indexOf((isHead && enemy.oz?.head) || enemy.a);
}

function damageDealtPage() {
  const enemy = enemiesById[view.enemy];
  const isHead = view.aim === "head";
  const target = {
    enemy,
    isHead,
    armour: armourAt(enemy, isHead),
    health: healthNow(enemy),
    mass: enemyMass(enemy) * (isBlessed() ? GAME.maelstrom.blessed.consumed_hit_mass_modifier : 1),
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
    ${abilityCard()}
    ${enemyStateCard()}
    <p class="headline">${escapeHtml(enemy.n)}: <b>${whole(target.health)}</b> health on
      ${escapeHtml(currentDifficulty().n)}, hitting <b>${ARMOUR_NAMES[target.armour]}</b>.</p>
    ${results}
    ${grenadeCard(target)}
    ${ticksCard(target)}
    ${
      weapons.length
        ? note(`Weapons are figured with your dump stat at 60% and the rest at 80%. If you haven't picked one, all five count
            as 80%. Sanctification you throw, whip or place isn't counted, only what your weapon hits add. Shotguns assume every pellet lands.
            Plasma Guns are vented to empty each time they fill up, and bolts are fired from far enough away to explode. Meltagun beams use the average number
            of hits, and lightning uses its average roll.`)
        : card("Nothing to show", "<p>Pick a weapon on the Build tab first.</p>")
    }`;
}

const listNames = talents => talents.map(talent => gameText(talent.n)).join(" and ");

function abilityCard() {
  const abilities = abilitiesOnBuild();
  if (!abilities.length) return "";
  const describe = ({ talent, first, after, from, until, buffs, growth }) => {
    const amounts = (growth?.buffs || buffs).map(buff => {
      if (/_hit$/.test(buff.s)) return `${buff.v} stack${buff.v === 1 ? "" : "s"} of ${buff.s.split("_")[0]} per ${buff.s.includes("melee") ? "melee " : buff.s.includes("ranged") ? "ranged " : ""}hit`;
      if (buff.s === "electrocutes") return "your hits electrocute";
      const isFlat = buff.ty === "value";
      return `${bonusName(buff.s)} ${bonusAmount({ stat: buff.s, isFlat }, isFlat || buff.ty === "multiplicative_multiplier" ? buff.v : 1 + buff.v)}`;
    });
    const when = [
      first && "first hit only",
      after && "after the first hit",
      growth ? `builds up over ${growth.seconds} s` : from && `from ${upToTwoDecimals(from)} s in`,
      until && `up to ${until} s`,
    ].filter(Boolean);
    return `<li><b>${gameText(talent.n)}:</b> ${amounts.join(", ")}${when.length ? ` <small>(${when.join(", ")})</small>` : ""}</li>`;
  };
  const bonuses = abilityBonuses();
  const list = bonuses.length
    ? `<ul>${bonuses.filter(({ growth }) => !growth || growth.step === 1).map(describe).join("")}</ul>`
    : note("Nothing here changes what your weapons do. Any damage the ability does by itself isn't counted.");
  return card(
    "Your ability",
    `<div class="bar">${viewSwitch("abilityActive", `<b>Ability active:</b> ${listNames(abilities)}`)}</div>
    ${view.abilityActive ? list : ""}`,
    "wide",
  );
}

function markSwitches(enemy) {
  const marks = possibleMarks(enemy);
  if (!marks.length) return "";
  const describe = mark =>
    [
      mark.taken && `takes ${percent(Math.abs(mark.taken - 1))} ${mark.taken < 1 ? "less" : "more"} damage`,
      mark.ranged && `your gun does ${percent(-mark.ranged)} less`,
      mark.deflects && `ignores ${percent(mark.deflects)} of shots and blasts`,
      mark.nocrit && "can't be crit",
      mark.when,
    ]
      .filter(Boolean)
      .join(" ");
  const boxes = marks.map(
    mark => `<label><input type="checkbox" data-mark="${mark.id}" ${view.marks[mark.id] ? "checked" : ""}>
      ${escapeHtml(mark.n)} <small>(${describe(mark)})</small></label>`,
  );
  return `<div class="bar"><b>Blight Marks</b> ${boxes.join("")}</div>`;
}

function enemyStateCard() {
  const enemy = enemiesById[view.enemy];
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
      ${isPicked("maelstrom", "blessing") ? viewSwitch("blessed", "Blessed by Nurgle (glowing)") : ""}
      ${canBeWeakBoss(enemy) ? viewSwitch("weakBoss", "Spawned as a specialist (40% health)") : ""}
      ${canBeRotten(enemy) ? viewSwitch("rotten", "Rotten Armour") : ""}
      ${canBeShrineBoss(enemy) ? viewSwitch("shrineBoss", "Shrine boss (+50% health, shrugs off huge hits)") : ""}
    </div>
    ${markSwitches(enemy)}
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

// Many attacks share the same numbers, so list those once.
function mergeSameRows(rows) {
  const groups = Object.values(Object.groupBy(rows, ([, ...numbers]) => numbers.join("|")));
  return groups.map(group => {
    const [[label, ...numbers]] = group;
    const others = group.slice(1).map(([name]) => name);
    if (!others.length) return [label, ...numbers];
    return [`${label} <small title="${others.join(", ")}">and ${others.length} more like it</small>`, ...numbers];
  });
}

function damageCard(weapon, { enemy, isHead, armour, health, mass }) {
  const CROWD = 6;
  const isGun = weapon.slot === "ranged";
  const always = statsAgainstEnemy(weapon.slot, false);
  // With the ability on, damage per second is while its bonuses are up. Kills follow them running out.
  const usesAbility = view.abilityActive && abilityBonuses().length > 0;
  const switched = statsAgainstEnemy(weapon.slot, true, usesAbility ? { peak: true } : null);
  const moments = usesAbility
    ? abilityMoments().map(moment => ({ ...moment, stats: statsAgainstEnemy(weapon.slot, true, moment) }))
    : [];
  const opening = moments.find(moment => moment.first)?.stats;
  // Pushes only show as single hits: nobody pushes for damage per second.
  const allAttacks = attacksOf(weapon);
  const attacks = allAttacks.filter(attack => attack.kind !== "push");
  const fromBehind = weapon.slot === "melee" ? "back" : "flank";

  const hitOn = attack => ({
    ...view.states,
    versusEnemy: true,
    enemyId: enemy.id,
    tags: enemy.tg,
    weakspot: isHead && !!enemy.hw,
    weakspotType: enemy.hw,
    hitzone: hitzoneMultiplier(enemy, isHead, attack),
    blastHitzone: hitzoneMultiplier(enemy, false, { explosion: true }),
    far: Number(view.far) > 0,
    side: view.side === "front" ? null : fromBehind,
    stagger: Number(view.stagger),
    ranged: attack.ranged,
    explosion: attack.explosion,
    ...markEffectsOnHits(enemy),
    onBody: { armour: armourAt(enemy, false), hitzone: hitzoneMultiplier(enemy, false, attack) },
    onHead: { armour: armourAt(enemy, true), hitzone: hitzoneMultiplier(enemy, true, attack), weakspot: !!enemy.hw },
  });

  const bodyArmour = ARMOUR_IDS.indexOf(enemy.a); // bleed and burn work on the body
  const perSecondRows = attacks
    .filter(attack => attack.isCombo || attack.swings[0].time)
    .map(attack => {
      const hit = hitOn(attack);
      const fightWith = stats => prepareFight(weapon, attack, stats, armour, hit, bodyArmour);
      const stretches = usesAbility ? moments.map(moment => ({ ...moment, fight: fightWith(moment.stats) })) : fightWith(switched);
      const kill = averageKill(stretches, health, isRotten(enemy) && !attack.explosion);
      const reached = Math.min(CROWD, enemiesHit(attack.swings[0].profile, switched, mass, weapon));
      const perSecond = (stats, crowd, enemyMass) =>
        damagePerSecond(weapon, attack, stats, armour, stats.electrocutes ? { ...hit, elec: true } : hit, crowd, enemyMass) +
        ticksPerSecond(fightWith(stats), health) * (crowd > 1 ? reached : 1);
      const damage = perSecond(switched, 1, mass);
      const withReloads = damageWithReloads(weapon, attack, switched, damage);
      return [
        escapeHtml(attack.label),
        whole(perSecond(always, 1, mass)),
        `<b>${whole(damage)}</b>`,
        kill ? oneDecimal(kill.seconds) + " s" : "–",
        attack.isCombo ? whole(perSecond(switched, CROWD, mass)) : "–",
        ...(isGun ? [withReloads == null ? "–" : `<b>${whole(withReloads)}</b>`] : []),
      ];
    });

  const isStaff = Object.values(weapon.acts).some(action => action.peril);
  const reloadColumn = weapon.vents ? "With reloads and venting" : isStaff ? "With quelling" : "With reloads";
  const singleHitRows = allAttacks
    .filter(attack => attack.isSingle && canHappenOn(attack, armour))
    .map(attack => {
      const { profile, hits = 1, target = 1, roll = 1, critChance: attackCrit } = attack.swings[0];
      const canCrit = hits === 1 && attackCrit !== NEVER_CRITS; // whole beams mix both; sparks, pushes, shouts and flings never crit
      // Some hits land somewhere else than you aim: pushes and flames on the body, a force sword's fling on the head.
      const aimed = aimedHit(weapon, attack.swings[0].action, hitOn(attack), armour);
      const hitWith = (stats, crit) =>
        roll * hitDamage(profile, target, aimed.armour, stats, { ...aimed.hit, elec: view.states.elec || !!stats.electrocutes, crit });
      const damageOf = crit => hitWith(switched, crit);
      const openingHit = opening && hits * hitWith(opening, canCrit && critChance(opening, weapon, attackCrit) >= 1);
      const damage = damageOf(false);
      const fightWith = stats => prepareFight(weapon, attack, stats, armour, hitOn(attack), bodyArmour);
      const fight = usesAbility ? moments.map(moment => ({ ...moment, fight: fightWith(moment.stats) })) : fightWith(switched);
      // Rotten Armour only stops melee hits and shots, not blasts.
      const kill = averageKill(fight, health, isRotten(enemy) && !attack.explosion);
      return [
        escapeHtml(attack.label),
        ...(opening ? [`<b>${whole(openingHit)}</b>`] : []),
        `<b>${whole(damage * hits)}</b>`,
        canCrit ? `${whole(damageOf(true))} <small>(${percent(critChance(switched, weapon, attackCrit))} chance)</small>` : "–",
        kill ? whole(kill.hits) : "never",
        weapon.slot === "melee" ? enemiesHit(profile, switched, mass, weapon) : "–",
      ];
    });

  const behindOnly = weapon.slot === "melee" ? /^backstab_/ : /^flanking_/;
  const missesBehind = view.side === "front" && Object.keys({ ...switched, ...opening }).some(stat => behindOnly.test(stat));

  const tickNames = [
    ...new Set(attacks.flatMap(attack => attack.swings.flatMap(swing => ticksFromHit(weapon, attack, swing, switched, hitOn(attack)).map(({ tick }) => tick.n)))),
  ];
  const brittle = build[weapon.slot === "melee" ? "m" : "r"].b
    .map(id => blessingsFor(weapon).find(blessing => blessing.id === id))
    .filter(blessing => blessing && brittlenessFrom(gameText(blessing.ds)));

  return card(
    weaponName(weapon),
    `${missesBehind ? `<p class="headline">You have bonuses for hitting from behind, and they aren't counted right now. Set <b>Hit from</b> to <b>Behind</b>.</p>` : ""}
    <h3>Damage per second</h3>
    ${table(["Attack", "Without buffs", usesAbility ? "With your buffs and ability" : "With your buffs", "Time to kill", `Into a crowd of ${CROWD}`, ...(isGun ? [reloadColumn] : [])], perSecondRows)}
    ${usesAbility ? note(`Damage per second is while your ability's bonuses last${opening ? ", without the special first hit" : ""}. Time and hits to kill start the moment you use it${opening ? ", with that first hit," : ""} and drop back to normal when each bonus runs out.`) : ""}
    ${tickNames.length ? note(`${tickNames.join(" and ")} from this weapon and your talents is counted in the damage and the kills, up to its stack limit.${weapon.charge ? " The mace counts as fully charged." : ""}`) : ""}
    ${brittle.map(({ n, ds }) => note(`${gameText(n)} can put up to ${percent(brittlenessFrom(gameText(ds)))} Brittleness on it. That isn't counted until you set the Brittleness slider.`)).join("")}
    ${isRotten(enemy) ? note("Rotten Armour is counted in the time and hits to kill. The damage is what you'd do without it.") : ""}
    <details ${view.showHits ? "open" : ""} data-remember="showHits">
      <summary>Every single hit</summary>
      ${table(["Attack", ...(opening ? ["First hit"] : []), opening ? "Hits after" : "Hit", "Crit", "Hits to kill", "Enemies per swing"], mergeSameRows(singleHitRows))}
      ${note(`Hits to kill is an average over many fights using each attack's own crit chance.`)}
    </details>`,
    "wide",
  );
}

// Some shots only explode in certain armour.
function canHappenOn(attack, armour) {
  const { armours } = attack.swings[0].profile;
  return !armours || armours.includes(armour);
}

/* ---- Grenades and damage over time ---- */

const hitOnEnemy = enemy => ({
  ...view.states,
  versusEnemy: true,
  enemyId: enemy.id,
  tags: enemy.tg,
  far: Number(view.far) > 0,
  stagger: Number(view.stagger),
  ...markEffectsOnHits(enemy),
});

function grenadeCard({ enemy, health }) {
  const grenade = chosenGrenade();
  if (!grenade) return "";

  const armour = ARMOUR_IDS.indexOf(enemy.a); // blasts and bumps land on the body
  const always = statsAgainstEnemy(null, false);
  const switched = statsAgainstEnemy(null, true);
  const hit = hitOnEnemy(enemy);
  if (grenade.flame) return skullFlameCard(grenade, { armour, health, always, switched, hit });

  const rows = grenade.p.map(part => {
    const damageOf = stats => grenadeDamage(grenade, part, enemy, armour, stats, hit);
    const damage = damageOf(switched);
    const label = part.l.includes("impact") ? "Direct hit" : part.l[0].toUpperCase() + part.l.slice(1);
    return [
      label,
      whole(damageOf(always)),
      `<b>${whole(damage)}</b>`,
      damage ? whole(Math.ceil(health / damage)) : "never",
    ];
  });
  if (grenade.pool) {
    const { pool } = grenade;
    const perSecond = stats => firePoolDamage(pool, armour, stats, hit) / pool.every;
    rows.push([
      `Standing in the fire, per second (lasts ${seconds(pool.dur)})`,
      whole(perSecond(always)),
      `<b>${whole(perSecond(switched))}</b>`,
      "–",
    ]);
  }
  return card(
    escapeHtml(grenade.name),
    table(["", "Without buffs", "With your buffs", "Number to kill"], rows) +
      note(`Body hits only.${grenade.boss ? ` Its blast is ${percent(1 - grenade.boss)} weaker on bosses, which is counted.` : ""}
        Fire and toxin it leaves on the enemy are in the table below.`),
    "wide",
  );
}

function skullFlameCard({ name, flame }, { armour, health, always, switched, hit }) {
  const before = skullFlameDamage(flame, armour, always, hit);
  const after = skullFlameDamage(flame, armour, switched, hit);
  const row = (label, key, kills = "–") => [label, whole(before[key]), `<b>${whole(after[key])}</b>`, kills];
  return card(
    escapeHtml(name),
    table(
      ["", "Without buffs", "With your buffs", "Uses to kill"],
      [
        row("Flame, each hit", "hit"),
        row("Flame, per second", "perSecond"),
        row(`Its burn at ${flame.max} stacks, per second`, "burnPerSecond"),
        row(`In the fire for all ${seconds(flame.dur)}`, "total", after.total ? whole(Math.ceil(health / after.total)) : "never"),
      ],
    ) +
      note(`<b>Lasts ${seconds(flame.dur)} from when you send it</b>, so flying there uses some up. Reaches ${flame.range} m.
        This is Focused Fire within 5 m. Dispersed Fire spins, so each enemy gets less. The skull is the one attacking, so your
        own damage bonuses don't count, only what makes the enemy take more. Not measured in game.`),
    "wide",
  );
}

// Which kinds of ticks your build mentions, so the rest can stay folded away.
const TICK_WORDS = {
  bleed: /\bbleed/i,
  flamer_assault: /\bburn/i,
  warp_fire: /soulblaze/i,
  phosphor_burn: /phosphor/i,
  neurotoxin_interval_buff3: /toxin/i,
};

function ticksCard({ enemy }) {
  const texts = buffSources().map(source => gameText(source.ds || ""));
  const weaponIds = HANDS.map(equipped)
    .filter(Boolean)
    .map(weapon => weapon.id)
    .join(" ");
  const builtIn = {
    flamer_assault: /flamer/,
    warp_fire: /forcestaff_p2/,
    phosphor_burn: /phosphor/,
    neurotoxin_interval_buff3: /needlepistol_p1_m1/,
    neurotoxin_interval_buff2: /needlepistol_p1_m2/,
  };
  const isUsed = tick => texts.some(text => TICK_WORDS[tick.id]?.test(text)) || !!builtIn[tick.id]?.test(weaponIds);

  const armour = ARMOUR_IDS.indexOf(enemy.a);
  const stats = statsAgainstEnemy(null, true);
  const hit = hitOnEnemy(enemy);
  const rowFor = tick => {
    const stacks = clamp(Number(view.tickStacks[tick.id]) || Math.min(8, tick.m), 1, tick.m);
    const damage = tickDamage(tick, stacks, armour, stats, hit);
    const left = wholeTickDamage(tick, stacks, armour, stats, hit);
    return [
      tick.n,
      `<input type="number" min="1" max="${tick.m}" value="${stacks}" data-tick="${tick.id}"> of ${tick.m}`,
      oneDecimal(damage),
      `<b>${whole(damage / tick.every)}</b>`,
      `${whole(left.total)} over ${seconds(left.seconds)}`,
    ];
  };
  const headings = ["", "Stacks on it", "Each tick", "Per second", "If you then leave it"];
  const used = GAME.ticks.filter(isUsed);
  const others = GAME.ticks.filter(tick => !isUsed(tick));

  return card(
    "Bleed, burn and toxin",
    (used.length ? table(headings, used.map(rowFor)) : "<p>Nothing on your build causes these.</p>") +
      `<details><summary>The other kinds</summary>${table(headings, others.map(rowFor))}</details>` +
      note(`Set how many stacks you keep on it. Except for toxin, the first few do very little and later ones add much more.
        Ticks can't crit or hit weakspots.`),
    "wide",
  );
}
