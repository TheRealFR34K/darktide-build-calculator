// Whether a hit staggers an enemy, how hard, and for how long. Follows the game's own stagger rules.

// How strong each kind of stagger is, as shown on the page.
const STAGGER_LEVELS = ["None", "Light", "Medium", "Heavy", "Huge"];
const staggerLevel = kind => (kind === "sticky" ? 1 : GAME.stagger.impact[kind] || 0);

// A hit that doesn't stagger still wears the enemy down. That fades unless you keep hitting.
const CARRIED_OVER = 0.5;
const FADE_DELAY = 0.2;
const FADE_TIME = 1;
const FULL_FORCE = 5;

// Some missions make common enemies much harder to stagger.
// Picked on the Maelstrom tab. Havoc loads a list like it from rank 16, but the game never reads that one (see MODE_BUGS).
const isTougher = enemy => onMaelstrom() && isPicked("maelstrom", "hardStagger") && !!GAME.stagger.tougher[enemy.id];

// Stagger only looks at an enemy's main armour, even when you hit its head.
const bodyArmour = enemy => ARMOUR_IDS.indexOf(enemy.a);

// Some bosses ignore every normal kind of stagger, and so do the ritualists of Heinous Rituals.
const canStagger = enemy =>
  !cantStaggerHere(enemy) && !!enemy.balance.lasts && ["light", "medium", "heavy"].some(kind => enemy.balance.at[kind] >= 0);

// The Beast of Nurgle only acts out an explosion stagger (bt_minion_conditions.lua:1500-1505). A heavy one only makes it
// spit out a player it swallowed (1507-1523). Any other stagger still counts in the game (num_triggered_staggers, so
// bonuses against staggered enemies work), but the Beast keeps going. Found by Keet, Hive Tools 3.11.0.
const ONLY_PLAYS = { chaos_beast_of_nurgle: ["explosion"] };
const ignoresStagger = (enemy, kind) => !!ONLY_PLAYS[enemy.id] && !ONLY_PLAYS[enemy.id].includes(kind);

const thresholdFor = (enemy, kind) =>
  (isTougher(enemy) ? GAME.stagger.tougher[enemy.id][kind] : null) ?? enemy.balance.at[kind];

/**
 * hit: kind ("melee", "push", "ranged" or "explosion"), crit, weakspot, burning, midAttack,
 *      count (how many times it was already hit while staggered) and pool (what's left from earlier hits).
 * Returns the kind of stagger (null for none), its strength, and what the hit leaves behind.
 */
function staggerFrom(profile, target, enemy, armour, stats, hit) {
  const rules = profile.sg;
  const { count = 0, pool = 0 } = hit;
  const impact = profile.t[Math.min(target, profile.t.length) - 1];
  const bonuses = impactBonuses(stats, armour, hit);

  let strength = impact.i * powerMultiplier(stats, attackType(profile, hit), hit) * bonuses;
  strength *= enemy.balance.tougher ? 1 / clamp(1 + count * 0.25, 1, 4) : clamp((1 + count) / 1.5, 1, 2.5);

  const armourMultiplier = (hit.crit ? impact.ic : impact.ia)[armour];
  const resisted = staggerReduction(rules, enemy.balance, stats, hit);
  const total = strength * armourMultiplier + pool - 0.5 * resisted;
  const result = {
    kind: null,
    total,
    bonuses,
    strength: strength * armourMultiplier,
    left: strength * armourMultiplier,
  };

  const levels = levelsOf(rules, enemy, hit).map(level => ({
    ...level,
    // How many times stronger the hit would have to be to get there.
    needs: Math.max((resisted - pool) / strength, (level.at + 0.5 * resisted - pool) / (strength * armourMultiplier)),
  }));
  result.levels = levels;
  if (resisted > strength + pool) return result;

  // The strongest one it reaches. A kind that needs less than an earlier one never counts.
  let reached = null;
  for (const level of levels) {
    if (level.at > (reached?.at || 0) && level.at < total) reached = level;
  }
  const isExempt = rules.never?.some(tag => enemy.tg.includes(tag));
  if (!reached || isExempt) {
    result.left *= armourMultiplier; // the game counts armour twice here
    return result;
  }

  result.kind = rules.always || reached.kind;
  result.force = Math.min((total - reached.at) / enemy.balance.resist / FULL_FORCE, 1);
  return result;
}

const attackType = (profile, hit) => ({
  melee: hit.kind === "melee",
  ranged: hit.kind === "ranged",
  heavy: hit.kind === "melee" && profile.st === "heavy",
});

function impactBonuses(stats, armour, hit) {
  let total = 1 + bonus(stats, "impact_modifier") + bonus(stats, hit.kind + "_impact_modifier");
  if (hit.kind === "melee" && hit.weakspot) total += bonus(stats, "melee_weakspot_impact_modifier");
  if (hit.crit && armour === CARAPACE) total += bonus(stats, "super_armor_crit_impact_modifier");
  return total + bonus(stats.onEnemy || {}, "impact_modifier");
}

// What the enemy shrugs off before the hit counts at all.
function staggerReduction(rules, balance, stats, hit) {
  if (rules.pierces) return hit.weakspot ? Math.min(balance.head || 0, 0) : 0;

  const midAttack = hit.midAttack ? (balance.midAttack?.[rules.kind] ?? balance.midAttack?.any) : null;
  const reduction = midAttack ?? (hit.kind === "ranged" ? balance.ranged : null) ?? balance.melee;
  if (reduction == null) return 0;
  if (balance.head && hit.weakspot) return balance.head;

  let share = rules.push || hit.weakspot ? 0.5 : 1;
  if (hit.weakspot) share *= multiplier(stats, "stagger_weakspot_reduction_modifier");
  if (hit.burning) share *= multiplier(stats, "stagger_burning_reduction_modifier");
  if (hit.burning && hit.kind === "melee") share *= multiplier(stats, "melee_stagger_burning_reduction_modifier");
  return reduction * share;
}

// The staggers this attack can cause on this enemy, and the strength each one takes.
function levelsOf(rules, enemy, hit) {
  const resistance = enemy.balance.resist * ((hit.weakspot && rules.resistHead) || rules.resist || 1);
  return GAME.stagger.kinds[rules.kind]
    .map(kind => ({ kind, at: thresholdFor(enemy, kind) }))
    .filter(level => level.at >= 0)
    .map(level => ({ ...level, at: level.at * resistance }));
}

// The game varies this by up to 0.125 of the base time either way. This is the middle.
function staggerSeconds(profile, result, enemy, stats) {
  const rules = profile.sg;
  const longer = rules.optIn ? "opt_in_stagger_duration_multiplier" : "stagger_duration_multiplier";
  const base = enemy.balance.lasts[result.kind] * multiplier(stats, longer) + (rules.extraTime || 0);
  return base * (0.75 + 0.5 * (result.force ?? 0.5) + (rules.longer || 0));
}

/* ---- Several hits in a row ---- */

const freshBalance = () => ({
  pool: 0,
  lastHit: -Infinity,
  count: 0,
  kind: null,
  until: -Infinity,
  immuneUntil: -Infinity,
});

const isStaggeredAt = (balance, time) => balance.kind !== null && time < balance.until;

// Lands one hit at a moment in time and updates the enemy's balance. Returns the stagger it caused, if any.
function hitBalance(balance, time, { profile, target = 1, enemy, armour, stats, hit }) {
  if (!isStaggeredAt(balance, time)) Object.assign(balance, { kind: null, count: 0 });

  const { decay = FADE_TIME, delay = FADE_DELAY } = enemy.balance;
  const fadedFor = Math.max(0, time - balance.lastHit - delay);
  const pool = balance.pool * (1 - Math.min(fadedFor / decay, 1));
  balance.lastHit = time;

  const result = staggerFrom(profile, target, enemy, armour, stats, { ...hit, pool, count: balance.count });
  const alwaysWorks = enemy.balance.pushed && profile.sg.push && profile.sg.kind === "melee";
  if (!result.kind && alwaysWorks) Object.assign(result, { kind: "light", force: 0.5 });

  if (!result.kind) {
    balance.pool = pool + result.left * carriedOver(profile, enemy, hit);
    return { ...result, worked: false };
  }

  balance.pool = 0;
  balance.count++;
  const isStronger = balance.kind && GAME.stagger.impact[result.kind] > GAME.stagger.impact[balance.kind];
  if (time < balance.immuneUntil && !isStronger && !alwaysWorks) return { ...result, worked: false, isImmune: true };

  const lasts = staggerSeconds(profile, result, enemy, stats);
  const immuneFor = enemy.balance.immune?.[result.kind] || 0;
  Object.assign(balance, { kind: result.kind, until: time + lasts, immuneUntil: time + immuneFor });
  return { ...result, worked: true, lasts, ignored: ignoresStagger(enemy, result.kind) };
}

function carriedOver(profile, enemy, hit) {
  if (enemy.balance.carryHead && !hit.weakspot) return 0;
  return (profile.sg.carry ?? CARRIED_OVER) * (enemy.balance.carry ?? 1);
}

// How many of the same attack in a row it takes to stagger, or null if it never does.
function hitsToStagger(attack, secondsApart, pellets) {
  const MOST_HITS = 30;
  const balance = freshBalance();
  for (let hits = 1; hits <= MOST_HITS; hits++) {
    for (let pellet = 0; pellet < pellets; pellet++) {
      if (hitBalance(balance, (hits - 1) * secondsApart, attack).worked) return hits;
    }
  }
  return null;
}

// Pellets land together, so each one adds to the last. Returns the strongest stagger they cause.
function staggerOfShot(attack, pellets) {
  const balance = freshBalance();
  let best = null;
  for (let pellet = 0; pellet < pellets; pellet++) {
    const result = hitBalance(balance, 0, attack);
    if (!best || result.worked) best = result;
  }
  return best;
}
