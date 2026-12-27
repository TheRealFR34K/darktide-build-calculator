// Havoc modifiers, Blight Marks and the live event.

const onHavoc = () => !!currentDifficulty().r;
const onMaelstrom = () => !!currentDifficulty().maelstrom;
// Event missions are on the normal mission board, not in the Mortis Trials or an Expedition.
const canHaveEvent = () => !!GAME.event && isNormalDifficulty() && !activeMode();
const onEventMission = () => canHaveEvent() && view.event;

// Shrine buffs you get on event missions.
function addEventBonuses(stats) {
  if (!onEventMission()) return;
  for (const buff of GAME.event.shrine) addBuff(stats, buff, view.shrines);
  if (view.inCircle) for (const buff of GAME.event.circle) addBuff(stats, buff, 1);
}

/* ---- Blight Marks ---- */

const isMarkable = enemy => isBoss(enemy) || enemy.tg.includes("captain") || enemy.tg.includes("cultist_captain");

// Marks this enemy can have here that change your damage. Havoc starts using them at rank 16.
function possibleMarks(enemy) {
  if (onEventMission()) return GAME.event.marks;
  const areOn = onMaelstrom() || currentDifficulty().r >= 16;
  if (!areOn || !isMarkable(enemy)) return [];
  return GAME.marks.filter(mark => !mark.only || mark.only.includes(enemy.id));
}

const activeMarks = enemy => possibleMarks(enemy).filter(mark => view.marks[mark.id]);

function addMarks(stats, enemy) {
  for (const mark of activeMarks(enemy)) {
    if (mark.taken)
      stats.onEnemy.damage_taken_multiplier = multiplier(stats.onEnemy, "damage_taken_multiplier") * mark.taken;
    if (mark.ranged) stats.ranged_damage = multiplier(stats, "ranged_damage") + mark.ranged;
  }
}

// Marks that work on single hits instead of on stats.
function markEffectsOnHits(enemy) {
  const marks = activeMarks(enemy);
  return {
    noCrits: marks.some(mark => mark.nocrit),
    deflects: marks.find(mark => mark.deflects)?.deflects || 0,
    ...(isShrineBoss(enemy)
      ? { brackets: GAME.event.brackets, maxHealth: enemyHealth(enemy) * GAME.event.bossHealth }
      : {}),
  };
}

/* ---- The event's shrine boss ---- */

const canBeShrineBoss = enemy => onEventMission() && GAME.event.bosses.includes(enemy.id);
const isShrineBoss = enemy => canBeShrineBoss(enemy) && view.shrineBoss;

// The bigger the hit, the more of it is ignored. brackets is a list of [share of max health, how much still counts].
function softenBigHit(damage, maxHealth, brackets) {
  const share = damage / maxHealth;
  if (share <= brackets[0][0]) return damage;

  let counted = brackets[0][0];
  brackets.forEach(([from, rate], index) => {
    const to = Math.min(brackets[index + 1]?.[0] ?? Infinity, share);
    if (to > from) counted += (to - from) * rate;
  });
  return counted * maxHealth;
}

/* ---- Rotten Armour ---- */

// Picked on the Havoc or Expeditions tab.
const canBeRotten = enemy => hasRottenArmour() && GAME.rotten.who.includes(enemy.id);
const isRotten = enemy => canBeRotten(enemy) && view.rotten;

// Rotten enemies take a quarter of your damage at full health and more as they get weaker.
const rottenRate = healthShare => GAME.rotten.stages.findLast(([from]) => healthShare <= from)[1];

// How much tougher that makes them overall, for time to kill.
function rottenToughness() {
  const { stages } = GAME.rotten;
  return stages.reduce((total, [from, rate], index) => total + (from - (stages[index + 1]?.[0] ?? 0)) / rate, 0);
}

function hitsToKill(damage, health, rotten = false) {
  if (!(damage > 0)) return Infinity;
  if (!rotten) return Math.ceil(health / damage - 1e-9);
  let hits = 0;
  for (let left = health; left > 0; hits++) left -= damage * rottenRate(left / health);
  return hits;
}
