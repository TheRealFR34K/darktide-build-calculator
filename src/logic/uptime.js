// How often a blessing is really running, so the cheat sheet doesn't treat every bonus as always on.
//
// Most blessings are set off by something (a hit, a kill, a dodge) and last a few seconds. How often that thing
// happens depends on the weapon, so each one is worked out from its own trigger, timer and stack limit.
// The numbers below are this calculator's own guesses at a good player in a normal fight. Every weapon gets the same ones.

const USUAL = {
  headshots: 1, // on one tough enemy every hit you aim lands on the head (FR34K, Dec 30 2026). Hordes use half.
  hordeHeadshots: 0.5,
  parries: 0.3, // of the attacks you could parry
  specialReady: 0.75, // openings where your special is already powered up
  swinging: { horde: 0.85, tough: 0.7 }, // the rest is dodging, blocking and moving
  staggered: { Flak: 0.5, Maniac: 0.5, Carapace: 0.25 },
  crowdAroundTough: 0.15, // swings at a tough enemy that also hit two others
  chainKept: 0.9, // chance that nothing breaks your chain before the next hit
  buildUp: { boss: 0.95, tough: 0.7 }, // brittleness, bleed and burn start from nothing on every new enemy
};

// Seconds between each of these.
const EVERY = { dodge: 5, block: 6, push: 6, special: 6, killNearTough: 4, eliteKill: 8, eliteKillInHorde: 15 };

// Blessings whose trigger isn't in the data. A number, or a function of the fight.
const SHARES = {
  // Only hits on staggered enemies add stacks, and they last 5 seconds.
  Skullcrusher: fight => (1 - Math.exp(-fight.hitsPerSecond * fight.staggered * 5)) * buildUpShare(fight),
  Thrust: fight => fight.heavies / 3, // only the first stage: charging longer costs more swings than it's worth
  Sunder: fight => (fight.isPowered ? 1 : 0),
  "Offensive Defence": 0.2,
  "Shield Warfare": 0.3,
  "Deadly Frequencies": fight => Math.max(0.4, Math.min(1, 2 * fight.specials)),
  Tenderiser: fight => Math.max(0.4, Math.min(1, 2 * fight.specials)),
  "Relentless Strikes": fight => (fight.isHorde ? 0.1 : null), // needs the same enemy
  "Opening Salvo": 0.25,
  "Sustained Fire": 0.6,
  "Punishing Salvo": 0.6,
  "Both Barrels": 0.5,
  Quickflame: 0.7,
  Surgical: 0.3,
  "Pinpointing target": 0.4,
  "Run 'n' Gun": 0.2,
  "Concentrated Fire": fight => averageStacksHeld(fight.heads, 5) / 5,
  Headhunter: 0.4,
  Scattershot: fight => (fight.isHorde ? 0.5 : 0.2),
  "Full Bore": fight => (fight.isHorde ? 0.3 : 0.6),
  "Perfect Strike": 1, // already only counts on crits
  // These need your other weapon, or a special you'd stop shooting for.
  Disruptive: 0.25,
  Expansive: 0.25,
  "Punishing Fire": 0.25,
  "Point Blank": 0.25,
  "Explosive Offensive": 0.25,
};

// If each stack has this chance of still being there when the next one comes, how many you hold on average.
function averageStacksHeld(chance, most) {
  let total = 0;
  for (let stack = 1; stack <= most; stack++) total += chance ** stack;
  return total;
}

const fightCache = new WeakMap();

// What the fight looks like with this attack: how fast it hits, what it hits, and how often it kills.
function fightOf(weapon, attack, rival) {
  if (!fightCache.has(attack)) fightCache.set(attack, new WeakMap());
  const byRival = fightCache.get(attack);
  const { crit } = currentClass().base;
  if (byRival.get(rival)?.classCrit !== crit) {
    byRival.set(rival, { ...readFight(weapon, attack, rival), classCrit: crit, shares: new Map() });
  }
  return byRival.get(rival);
}

function readFight(weapon, attack, rival) {
  const { swings } = attack;
  const shareOf = test => swings.filter(test).length / swings.length;
  const isHorde = rival.crowd > 1;
  const seconds = swings.reduce((total, swing) => total + (swing.time || 0), 0) / swings.length || 1;
  const swinging = USUAL.swinging[isHorde ? "horde" : "tough"];
  const targets = Math.min(rival.crowd, enemiesHit(swings[0].profile, {}, isHorde ? rival.mass : 1, weapon));

  const fight = {
    isHorde,
    isBoss: !!rival.tags?.includes("monster"),
    isMelee: weapon.slot === "melee",
    isPowered: !!attack.isPowered,
    hitsPerSecond: swinging / seconds,
    seconds,
    // Body shots ("I'm not that cocky") put every hit on the torso. Guns in a horde aim down a line of heads.
    heads: rival.shots === "bodies" ? 0 : isHorde && weapon.slot === "melee" ? USUAL.hordeHeadshots : USUAL.headshots,
    crits: swings.reduce((total, swing) => total + critChance({}, weapon, swing.critChance), 0) / swings.length,
    heavies: shareOf(swing => swing.profile.st === "heavy"),
    specials: shareOf(swing => /special/.test(swing.action)),
    pushes: /push/i.test(attack.label || ""),
    staggered: USUAL.staggered[rival.score ?? rival.name] || 0,
    multiHits: isHorde ? (targets >= 3 ? 1 : 0) : targets >= 3 ? USUAL.crowdAroundTough : 0,
    oneShots: 0.5,
    killsPerSecond: 1 / EVERY.killNearTough,
  };
  if (isHorde) {
    // Perks and blessings make it hit about half again as hard as it does bare.
    const hit = { versusEnemy: true, tags: rival.tags, ranged: attack.ranged, explosion: attack.explosion };
    const damage = 1.5 * hitDamage(swings[0].profile, 1, rival.armour, {}, hit) * (swings[0].hits || 1);
    const killed = Math.min(1, damage / rival.health);
    fight.killsPerSecond = fight.hitsPerSecond * targets * killed;
    fight.oneShots = killed >= 1 ? 1 : killed / 2;
  }
  return fight;
}

// How many times a second a blessing gets set off.
function triggersPerSecond({ events, checks }, fight) {
  const has = name => checks.includes(name);
  if (events.includes("on_successful_dodge")) return 1 / EVERY.dodge;
  if (events.includes("on_block") || events.includes("on_perfect_block")) return 1 / EVERY.block;
  if (events.includes("on_push_finish")) return fight.pushes ? fight.hitsPerSecond / 2 : 1 / EVERY.push;

  const isSpecial = checks.some(name => /special/.test(name) && !/elite/.test(name));
  const heads = checks.some(name => /on_weakspot/.test(name)) ? fight.heads : 1;
  const crits = checks.some(name => /crit/.test(name)) || events.includes("on_critical_strike") ? fight.crits : 1;

  if (events.includes("on_kill")) {
    if (has("on_elite_or_special_kill")) return 1 / (fight.isHorde ? EVERY.eliteKillInHorde : EVERY.eliteKill);
    const oneShots = has("on_one_hit_kill") ? fight.oneShots : 1;
    const close = has("on_ranged_close_kill") ? 0.5 : 1;
    const special = isSpecial ? Math.max(fight.specials, 0.15) : 1;
    const otherWeapon = !fight.isMelee && has("on_melee_kill") ? 0.25 : 1;
    return fight.killsPerSecond * heads * crits * oneShots * close * special * otherWeapon;
  }
  if (isSpecial) return Math.max(fight.hitsPerSecond * (fight.isPowered ? 1 : fight.specials), 1 / EVERY.special);

  const many = has("on_multiple_melee_hit") ? fight.multiHits : 1;
  const staggering = has("on_staggering_hit") || has("on_stagger_hit") ? 0.5 : 1;
  return fight.hitsPerSecond * heads * crits * many * staggering;
}

const TRIGGERS = /^on_(hit|kill|sweep_finish|shoot|critical_strike|successful_dodge|block|perfect_block|push_finish|explosion_hit)$/;

// The share of its full bonus a blessing gives on average, from 0 to 1.
function shareOfBonus(upgrade, buff, fight) {
  if (upgrade.isTalent) {
    const share = TALENT_SHARES[upgrade.talent]; // see build-ratings.js
    if (share != null) return typeof share === "function" ? share(fight, buff) : share;
  }
  if (buff.k === "on") return 1;
  const special = upgrade.isTalent ? null : SHARES[upgrade.name];
  const known = typeof special === "function" ? special(fight) : special;
  if (known != null) return known;

  const events = upgrade.trigger.events.filter(name => TRIGGERS.test(name));
  const { lasts } = upgrade.trigger;
  // Heat, peril, stamina and how much of the clip is gone are somewhere in the middle most of the time.
  if (!events.length || !lasts) return 0.5;

  let perSecond = triggersPerSecond({ events, checks: upgrade.trigger.checks }, fight);
  if (upgrade.trigger.hitsPerStack) perSecond /= upgrade.trigger.hitsPerStack;
  let chance = 1 - Math.exp(-perSecond * lasts);
  if (upgrade.trigger.isChain) chance *= USUAL.chainKept;
  const most = buff.m || 1;
  return averageStacksHeld(chance, most) / most;
}

const NEEDS_STAGGER = /_vs_staggered|stagger_count/;

function upgradeShare(upgrade, buff, fight) {
  if (!fight.shares.has(buff)) {
    const share = Math.max(0, Math.min(1, shareOfBonus(upgrade, buff, fight)));
    fight.shares.set(buff, NEEDS_STAGGER.test(buff.s) ? share * fight.staggered : share);
  }
  return fight.shares.get(buff);
}

const buildUpShare = fight => USUAL.buildUp[fight.isBoss ? "boss" : "tough"];

// Brittleness lasts 5 seconds and has to be put on every new enemy.
function brittlenessShare(upgrade, fight) {
  const { text } = upgrade;
  let perSecond = fight.hitsPerSecond;
  if (/special|energised|secondary mode/i.test(text)) {
    perSecond = Math.max(perSecond * (fight.isPowered ? 1 : fight.specials), 1 / EVERY.special);
  } else if (/weak ?spot/i.test(text)) {
    perSecond *= fight.heads;
  }
  return (1 - Math.exp(-perSecond * 5)) * buildUpShare(fight);
}

// Blessings that make your next attack a sure crit: the share of your attacks that get it.
function sureCrits(upgrade, fight) {
  if (/^Warp Slice$/.test(upgrade.name)) return fight.isPowered ? Math.min(1, fight.seconds / 15) : 0;
  if (!/\+100% Critical Chance (on your next|\(Next)/i.test(upgrade.text)) return 0;
  return Math.min(1, triggersPerSecond(upgrade.trigger, fight) / fight.hitsPerSecond);
}
