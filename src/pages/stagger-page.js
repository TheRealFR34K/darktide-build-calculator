// "Enemy stagger": what each attack does to an enemy's balance, and a combo builder for your melee weapon.

function staggerPage() {
  const enemy = enemiesById[view.enemy];
  const weapons = HANDS.map(equipped).filter(Boolean);
  if (!weapons.length) return card("Nothing to show", "<p>Pick a weapon on the Build tab first.</p>");

  const canBurn = weapons.some(
    weapon =>
      multiplier(staggerStats(weapon), "stagger_burning_reduction_modifier") !== 1 ||
      multiplier(staggerStats(weapon), "melee_stagger_burning_reduction_modifier") !== 1,
  );
  const aims = [
    ["body", "Body"],
    ["head", "Head"],
  ];
  const burnBox = `<label><input type="checkbox" data-state="burn" ${view.states.burn ? "checked" : ""}> Burning</label>`;
  const melee = equipped("m");

  return `
    <div class="bar">
      <label>Enemy ${enemyPicker("v.enemy", targetEnemies.map(([id, name]) => [id, name, [id]]), view.enemy, "stagger")}</label>
      <label>Aim ${dropdown("v.aim", optionList(aims, view.aim))}</label>
      ${enemy.balance.midAttack ? viewSwitch("midAttack", "In the middle of its toughest attack") : ""}
      ${canBurn ? burnBox : ""}
      ${onHavoc() ? "" : deadSwitch("Blessed by Nurgle (glowing)", "nurgleBlessing")}
    </div>
    ${enemyBugNotes([enemy.id], "stagger")}
    ${currentDifficulty().r >= 16 ? missionBugNote("havocStagger") : ""}
    ${staggerHeadline(enemy)}
    ${melee ? comboCard(melee, enemy) : ""}
    ${canStagger(enemy) ? weapons.map(weapon => staggerCard(weapon, enemy)).join("") : ""}
    ${note(`Counts your talents, blessings and the buffs you switched on. Times are the average, the game varies them a little.
      A shield in the way changes all of this, so hit past it. Captains can't be staggered until their shield is down.`)}
    ${missionBugNote("staggerBuildUp")}`;
}

function staggerHeadline(enemy) {
  const name = escapeHtml(enemy.n);
  if (cantStaggerHere(enemy)) return `<p class="headline">${name}: <b>can't be staggered</b> at all during Heinous Rituals.</p>`;
  if (!canStagger(enemy)) return `<p class="headline">${name}: <b>can't be staggered</b> by normal attacks.</p>`;

  const needs = ["light", "medium", "heavy"]
    .map(kind => [STAGGER_LEVELS[staggerLevel(kind)], thresholdFor(enemy, kind) * enemy.balance.resist])
    .filter(([, strength]) => strength >= 0)
    .map(([level, strength]) => `${level} <b>${upToTwoDecimals(strength)}</b>`);
  const beast = ONLY_PLAYS[enemy.id]
    ? note(`Only explosions really stagger it. Other staggers still count in the game (bonuses against staggered
        enemies work), but it keeps going, and a Heavy one only makes it spit out a swallowed player. Found by Keet, Hive Tools 3.11.0.`)
    : "";
  return `<p class="headline">${name}: strength needed from most melee hits: ${needs.join(", ")}.</p>${beast}`;
}

function staggerStats(weapon) {
  return statsAgainstEnemy(weapon.slot, true);
}

const staggerSituation = enemy => ({
  weakspot: view.aim === "head" && !!enemy.hw,
  burning: !!view.states.burn,
  midAttack: view.midAttack,
});

/* ---- Every attack ---- */

function staggerKind(weapon, attack) {
  if (attack.kind === "push") return "push";
  if (attack.explosion) return "explosion";
  return attack.ranged || (weapon.slot === "ranged" && attack.kind === "projectile") ? "ranged" : "melee";
}

// Seconds between two of the same attack, or null if it isn't something you repeat.
function secondsApart(weapon, attack, stats) {
  const [swing] = attack.swings;
  const speed = attackSpeed(stats, weapon);
  if (weapon.slot === "ranged") return swing.time ? secondsPerSwing(swing, stats) / speed : null;

  // For melee: the quickest way into the attack, plus recovering from it.
  const waysIn = Object.values(weapon.acts).flatMap(action =>
    Object.entries(action.c)
      .filter(([, [next]]) => next === swing.action)
      .map(([input, [, time]]) => releaseTime(weapon, time / action.ts, input.startsWith("heavy_attack"))),
  );
  const recovery = timeUntilNext(weapon.acts[swing.action], "start_attack");
  return waysIn.length && recovery ? (Math.min(...waysIn) + recovery) / speed : null;
}

// Revs, sticking hits and the outer edge of blasts go in their own list to keep the main one short.
const isExtraHit = attack => /stick|rev|edge/.test(attack.kind);

function staggerCard(weapon, enemy) {
  const stats = staggerStats(weapon);
  const rowsFor = attacks =>
    attacks.map(attack => {
      const { profile, target = 1 } = attack.swings[0];
      // Pushes, shouts and flames land on the body, a force sword's fling on the head.
      const aimed = { ...staggerSituation(enemy), onHead: { weakspot: !!enemy.hw } };
      const hit = { ...aimedHit(weapon, attack.swings[0].action, aimed, 0).hit, kind: staggerKind(weapon, attack) };
      const landed = { profile, target, enemy, armour: bodyArmour(enemy), stats, hit };
      const pellets = profile.pel || 1;
      const result = staggerOfShot(landed, pellets);
      const gap = secondsApart(weapon, attack, stats);
      const inARow = result.worked ? 1 : gap && hitsToStagger(landed, gap, pellets);
      return [
        attack.kind === "push" ? "Push" : escapeHtml(attack.label),
        staggerBadge(result),
        result.worked && !result.ignored ? `${oneDecimal(result.lasts)} s` : "–",
        inARow || (gap ? "never" : "–"),
        nextLevel(result),
      ];
    });

  const headings = ["Attack", "Stagger", "Lasts", "Hits in a row to stagger", "To go one higher"];
  const staggering = attacksOf(weapon).filter(
    attack => attack.isSingle && attack.swings[0].profile.sg?.kind && canHappenOn(attack, bodyArmour(enemy)),
  );
  const extras = staggering.filter(isExtraHit);
  const mainRows = mergeSameRows(rowsFor(staggering.filter(attack => !isExtraHit(attack))));
  const extraList = `<details ${view.showExtraStagger ? "open" : ""} data-remember="showExtraStagger">
    <summary>Revs, sticking hits and blast edges</summary>
    ${table(headings, mergeSameRows(rowsFor(extras)))}
  </details>`;
  return card(weaponName(weapon), table(headings, mainRows) + (extras.length ? extraList : ""));
}

const staggerBadge = result => {
  const level = result?.worked ? staggerLevel(result.kind) : 0;
  if (level && result.ignored) return `${STAGGER_LEVELS[level]} <small>(the game counts it, but the Beast ignores it)</small>`;
  const colour = level >= 3 ? "high" : level === 2 ? "medium" : "low";
  return level ? `<span class="score ${colour}">${STAGGER_LEVELS[level]}</span>` : "None";
};

// How much more impact the hit needs for the next kind of stagger.
function nextLevel(result) {
  const MOST_BONUS = 3; // nobody can stack more than +300%
  const current = result.worked ? staggerLevel(result.kind) : 0;
  const next = result.levels.find(level => staggerLevel(level.kind) > current && level.needs >= 1);
  if (!next) return "–";
  const extra = result.bonuses * (next.needs - 1);
  if (!(extra <= MOST_BONUS)) return "out of reach";
  return `+${Math.max(1, Math.ceil(extra * 100))}% impact for ${STAGGER_LEVELS[staggerLevel(next.kind)]}`;
}

/* ---- The combo builder ---- */

function comboCard(weapon, enemy) {
  const isHead = view.aim === "head";
  const stats = staggerStats(weapon);
  const armour = armourAt(enemy, isHead);
  const { steps, state } = comboStepsFor(weapon, view.combo);
  const combo = playCombo(weapon, steps, {
    enemy,
    health: healthNow(enemy),
    armour,
    stats,
    staggerHit: staggerSituation(enemy),
    hitOn: {
      ...view.states,
      versusEnemy: true,
      enemyId: enemy.id,
      tags: enemy.tg,
      weakspot: isHead && !!enemy.hw,
      weakspotType: enemy.hw,
      hitzone: hitzoneMultiplier(enemy, isHead, {}),
      ...markEffectsOnHits(enemy),
      onBody: { armour: armourAt(enemy, false), hitzone: hitzoneMultiplier(enemy, false, {}) },
      onHead: { armour: armourAt(enemy, true), hitzone: hitzoneMultiplier(enemy, true, {}), weakspot: !!enemy.hw },
    },
  });

  const buttons = Object.entries(COMBO_INPUTS).map(([input, label]) => {
    const isPossible = !!nextAction(weapon, state, input);
    return `<button data-combo="${input}" ${isPossible ? "" : "disabled"}>${label}</button>`;
  });
  const rows = combo.results.map((step, index) => [
    `${index + 1}. ${step.label}${step.isPowered ? " <small>powered</small>" : ""}`,
    `${step.at.toFixed(2)} s`,
    step.powersUp ? (step.turnsOff ? "turns off" : "powers up") : whole(step.damage),
    whole(step.total) + (combo.isKill && index === combo.results.length - 1 ? " <b>dead</b>" : ""),
    step.stagger ? comboStagger(step.stagger) : "–",
  ]);

  return card(
    `Combo with your ${escapeHtml(weapon.family)}`,
    `<div class="bar">
      ${buttons.join("")}
      <button data-action="combo-undo">Undo</button>
      <button data-action="combo-clear">Clear</button>
    </div>
    ${steps.length ? comboSummary(combo) + table(["Attack", "At", "Damage", "Total", "Stagger"], rows) : "<p>Click the attacks in the order you'd do them.</p>"}
    ${note("One enemy, every swing lands, and crits are averaged in. Push attack works right after a push.")}`,
    "wide",
  );
}

function comboSummary({ total, time, staggered, isKill }) {
  if (isKill) return `<p class="headline"><b>Dead</b> in <b>${oneDecimal(time)} s</b>.</p>`;
  return `<p class="headline"><b>${whole(total)}</b> damage in <b>${oneDecimal(time)} s</b>
    (${whole(total / time)} per second). It's staggered for <b>${percent(Math.min(staggered / time, 1))}</b> of that.</p>`;
}

function comboStagger(stagger) {
  if (stagger.worked && stagger.ignored) return staggerBadge(stagger);
  if (stagger.worked) return `${staggerBadge(stagger)} for ${oneDecimal(stagger.lasts)} s`;
  return stagger.isImmune ? "None <small>(still recovering from the last one)</small>" : "None";
}
