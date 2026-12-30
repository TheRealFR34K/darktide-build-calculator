// "Enemy damage on me": pick an enemy attack and see how long you last.

const attackKey = attack => [attack.b, attack.l, attack.p, attack.ty].join("|");

// Different enemies can share a name (Scab and Dreg versions, for example), so attacks are grouped by it.
// Weather from an Expedition modifier only shows while that modifier is picked.
const attacksByEnemy = () => Object.groupBy(GAME.threats.filter(isThreatHere), attack => attack.n);

// The enemy picked earlier, or the first one if it went away with its modifier.
function chosenAttacker() {
  const byEnemy = attacksByEnemy();
  return byEnemy[view.attacker] ? view.attacker : Object.keys(byEnemy).sort()[0];
}

function attackOptions(enemyName) {
  const attacks = attacksByEnemy()[enemyName];
  return attacks
    .filter((attack, index) => attacks.findIndex(other => other.l + other.p === attack.l + attack.p) === index)
    .sort((a, b) => b.d - a.d);
}

const enemyIdsNamed = name => [...new Set((attacksByEnemy()[name] || []).map(attack => attack.b))];

function attackLabel(attack) {
  if (attack.hz) return "Standing in it";
  return readableName(attack.l) + (attack.ty === "ranged" ? " (gun)" : "");
}

function damageTakenPage() {
  const options = attackOptions(chosenAttacker());
  const attack = options.find(choice => attackKey(choice) === view.attack) || options[0];

  const player = playerDefence();
  const result = simulateHits(player, attack);

  return `
    ${attackControls(attack, options)}
    ${enemyBugNotes(enemyIdsNamed(view.attacker), "taken")}
    <div class="grid">
      ${outcomeCard(player, attack, result)}
      ${card("Hit by hit", table(["#", "Time", "Damage before toughness", "Toughness left", "Health left"], result.rows))}
    </div>
    ${everyDifficulty(attack)}
    ${everyEnemy()}
    ${note("Both lists start from full toughness.")}
    ${note(`Hit timing is estimated from the enemy's attack animations. Getting toughness back between hits isn't counted here.
      Enemies hit exactly as hard on Auric as on Damnation, there are just more of them.`)}`;
}

function simulateHits(player, attack) {
  const MAX_ROWS = 40;
  const schedule = hitSchedule(
    attack,
    view.countBy === "hits" ? { maxHits: view.hits } : { maxTime: view.seconds, accuracy: view.accuracy / 100 },
  );
  const condition = { toughnessLost: player.toughness * (1 - view.startToughness / 100), health: player.health };
  const rows = [];
  let downedBy = null;

  for (const [index, [time, strength]] of schedule.entries()) {
    const damage = takeHit(player, attack, condition, view.movement, strength);
    const isDown = condition.health <= 0;
    if (rows.length < MAX_ROWS || isDown) {
      rows.push([
        index + 1,
        oneDecimal(time) + " s",
        whole(damage),
        whole(player.toughness - condition.toughnessLost),
        `<b>${whole(Math.max(0, condition.health))}</b>`,
      ]);
    }
    if (isDown) {
      downedBy = index + 1;
      break;
    }
  }
  return { rows, downedBy, condition, hitCount: schedule.length };
}

function attackControls(attack, options) {
  const numberInput = (label, setting, limits, suffix = "") =>
    `<label>${label} <input type="number" ${limits} value="${view[setting]}" data-setting="${setting}">${suffix}</label>`;

  const bySeconds =
    numberInput("Seconds", "seconds", 'min="0.5" max="120" step="0.5"') +
    (attack.hz ? "" : numberInput("Landing", "accuracy", 'min="0" max="100"', "%"));
  const names = Object.keys(attacksByEnemy()).sort();
  const attacks = options.map(choice => [attackKey(choice), attackLabel(choice)]);
  const countModes = [
    ["hits", "Number of hits"],
    ["seconds", "Seconds"],
  ];
  const movements = [
    ["stand", "Standing"],
    ["dodge", "Dodging"],
    ["slide", "Sliding"],
  ];

  return `<div class="bar">
    <label>Enemy ${enemyPicker(
      "v.attacker",
      names.map(name => [name, name, enemyIdsNamed(name)]),
      chosenAttacker(),
      "taken",
    )}</label>
    <label>Attack ${dropdown("v.attack", optionList(attacks, attackKey(attack)))}</label>
    <label>Count by ${dropdown("v.countBy", optionList(countModes, view.countBy))}</label>
    ${view.countBy === "hits" ? numberInput("Hits", "hits", 'min="1" max="500"') : bySeconds}
    <label>You're ${dropdown("v.movement", optionList(movements, view.movement))}</label>
    ${onHavoc() || attack.ty !== "ranged" ? "" : deadSwitch("Blessed by Nurgle", "nurgleBlessing")}
    ${onEventMission() ? viewSwitch("recklessAttacker", "Near an Aura of Recklessness") : ""}
    ${numberInput("Toughness at start", "startToughness", 'min="0" max="100"', "%")}
  </div>`;
}

function outcomeCard(player, attack, { downedBy, condition, hitCount }) {
  const survived = `You live through ${hitCount === 1 ? "it" : `all ${hitCount} hits`}`;
  const title = downedBy ? `Down after ${downedBy} ${downedBy === 1 ? "hit" : "hits"}` : survived;

  const bar = (className, name, left, max) => `
    <div class="bar-meter ${className}">
      <i style="width:${clamp((100 * left) / max, 0, 100)}%"></i>
      <span>${name} ${whole(left)} / ${whole(max)}</span>
    </div>`;
  const share = corruptionShare(attack);
  const corruption = share ? ` ${percent(share)} of the health it takes turns into corruption.` : "";

  return card(
    title,
    bar("toughness", "Toughness", player.toughness - condition.toughnessLost, player.toughness) +
      bar("health", "Health", Math.max(0, condition.health), player.health) +
      note(
        `On ${escapeHtml(currentDifficulty().n)}, with your buff switches as set on the Build tab.${blockAdvice(attack)}${corruption}`,
      ),
  );
}

// The part of health damage that turns into corruption (_calculate_health_damage_player in damage_taken_calculation.lua):
// the attack's own share, plus Havoc's melee corruption on the enemy, times your corruption resistance.
function corruptionShare(attack) {
  const stats = totalStats(null, true);
  const havoc = onHavoc() && attack.ty === "melee" ? currentDifficulty().en_melee_permanent_damage_ratio || 0 : 0;
  const ratio = clamp((attack.perm || 0) + havoc * (1 - (stats.permanent_damage_converter_resistance || 0)), 0, 1);
  return ratio * Math.max(0, stats.corruption_taken_multiplier ?? 1);
}

function blockAdvice(attack) {
  if (!attack.unb) return "";
  if (attack.ty !== "melee") return " <b>You can't block this one.</b>";
  const ways = waysToBlockAnything();
  return ways.length
    ? ` <b>A normal block won't stop this, but your build can:</b> ${ways.map(escapeHtml).join("; ")}.`
    : " <b>A normal block won't stop this, and nothing on this build can.</b> Dodge it.";
}

/* ---- The two comparison tables ---- */

const comparisonHeadings = first => [first, "Toughness after 1", "Health after 1", "Hits to down you"];

function comparisonRow(name, { hits, afterFirst, player }) {
  return [
    name,
    `${whole(afterFirst.toughness)} / ${whole(player.toughness)}`,
    `${whole(afterFirst.health)} / ${whole(player.health)}`,
    `<b>${isFinite(hits) ? hits : "400+"}</b>`,
  ];
}

function everyDifficulty(attack) {
  const chosen = build.diff;
  // Expedition weather only comes on the five normal difficulties.
  const difficulties = attack.md ? DIFFICULTIES.filter(difficulty => !difficulty.r && !difficulty.maelstrom) : DIFFICULTIES;
  const rows = difficulties.map(difficulty => {
    build.diff = difficulty.id;
    return comparisonRow(escapeHtml(difficulty.n), hitsToDown(attack, view.movement));
  });
  build.diff = chosen;

  return `<details class="card" ${view.showEveryDifficulty ? "open" : ""} data-remember="showEveryDifficulty">
    <summary><b>This attack on every difficulty</b>, Uprising to ${escapeHtml(difficulties.at(-1).n)}</summary>
    ${splitTable(comparisonHeadings("Difficulty"), rows)}
  </details>`;
}

function everyEnemy() {
  // Fewest hits to down you first, then whatever leaves you with the least after one.
  const danger = ({ hits, afterFirst }) => hits * 1e4 + afterFirst.toughness + afterFirst.health;

  const byEnemy = attacksByEnemy();
  const worstAttacks = Object.keys(byEnemy)
    .sort()
    .map(name =>
      byEnemy[name]
        .map(attack => ({ name, attack, result: hitsToDown(attack, view.movement) }))
        .reduce((worst, next) => (danger(next.result) < danger(worst.result) ? next : worst)),
    )
    .sort((a, b) => (danger(a.result) === danger(b.result) ? 0 : danger(a.result) - danger(b.result)));

  const rows = worstAttacks.map(({ name, attack, result }) => {
    const label = attack.hz ? "each tick" : escapeHtml(readableName(attack.l));
    return comparisonRow(`${escapeHtml(name)}<br><small>${label}</small>`, result);
  });
  return `<details class="card">
    <summary><b>Every enemy's worst attack</b> on ${escapeHtml(currentDifficulty().n)}, deadliest first</summary>
    ${table(comparisonHeadings("Enemy"), rows)}
  </details>`;
}
