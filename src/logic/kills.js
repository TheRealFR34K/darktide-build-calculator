// Plays out a fight: every hit rolls your crit chance and adds the bleed, burn or toxin your build gives,
// and those tick in between until the enemy drops.

const FIGHTS = 200; // how many fights an average is taken over
const MOST_HITS = 3000;

// Talents that put something on what you hit in melee. critStacks only come from crits.
const TICK_TALENTS = {
  veteran_hits_cause_bleed: { id: "bleed", stacks: 2 },
  zealot_crits_apply_bleed: { id: "bleed", critStacks: 2 },
  ogryn_heavy_bleeds: { id: "bleed", stacks: 1, heavyStacks: 4 },
  dauntless_passive_sanctification_melee_hits: { id: "holy", stacks: 2 },
  dauntless_passive_burn_on_melee_hit: { id: "flamer_assault", stacks: 1, most: 12 },
  broker_passive_melee_attacks_apply_toxin: { id: "neurotoxin_interval_buff3", critStacks: 1 },
};

// Sanctification takes 2.5% of the health that's left every second, 200 at most. More stacks only make it last longer.
const FULL_POWER = 500;
const EVERY_ARMOUR = ARMOUR_IDS.map(() => 1);
const holyTarget = { d: FULL_POWER, a: EVERY_ARMOUR, c: EVERY_ARMOUR, fb: [], fn: [], cv: [0, 0.3, 0.6, 0.8, 1], cb: 0, cm: 0 };
const SANCTIFICATION = {
  id: "holy",
  n: "Sanctification",
  dur: 1,
  every: 1,
  m: 20,
  share: 0.025,
  most: 200,
  p: { n: "holy", sb: ["burning_damage"], sg: { kind: "flamer" }, t: [holyTarget] },
};

// How fast a flame stacks burn, and its limit, on a weapon with its stats at 80%.
const FLAMES = {
  flamer_p1_m1: { every: 0.3, most: 17 },
  flamer_pistol_p1_m1: { every: 0.36, most: 16 },
  forcestaff_p2_m1: { every: 0.3, most: 17 },
};

const TICK_IDS = { bleed: "bleed", burn: "flamer_assault", soulblaze: "warp_fire", sanctification: "holy" };
const TICK_STATES = {
  bleed: "bleed",
  flamer_assault: "burn",
  warp_fire: "burn",
  phosphor_burn: "burn",
  holy: "burn",
  neurotoxin_interval_buff3: "tox",
  neurotoxin_interval_buff2: "tox",
};
const tickById = id => (id === "holy" ? SANCTIFICATION : GAME.ticks.find(tick => tick.id === id));

// The Force Greatsword's limit isn't in its text.
const tickLimit = (blessing, text, tick) =>
  Number(text.match(/maximum of (\d+)/i)?.[1]) || (/forcesword_2h/.test(blessing.id) ? 12 : tick.m);

function blessingTicks(blessing, attack, swing, isWeakspot, stats) {
  const text = gameText(blessing.ds).replace(/<[^>]*>/g, "");
  const found = text.match(/(\d+) (?:Stack(?:\(s\)|s)? of )?(Bleed|Burn|Soulblaze|Sanctification)\b/i);
  if (!found || /\(Enemies with/i.test(text)) return null;
  if (/from Special/i.test(text) && !(attack.isPowered || /special/i.test(swing.action))) return null;
  if (/non-Weak ?Spot/i.test(text) && isWeakspot) return null;
  if (/Weakspot Hits inflict/i.test(text) && !isWeakspot) return null;
  if (/Blessed Blade is active/i.test(text) && !stats.blessed_blade) return null;

  const tick = tickById(TICK_IDS[found[2].toLowerCase()]);
  const amount = { [/on Critical Hit/i.test(text) ? "critStacks" : "stacks"]: Number(found[1]) };
  return { tick, most: tickLimit(blessing, text, tick), ...amount };
}

// What one swing or shot puts on the enemy: [{ tick, stacks, critStacks, most }].
function ticksFromHit(weapon, attack, swing, stats, hit = {}) {
  const isWeakspot = !!hit.weakspot;
  const isMelee = weapon.slot === "melee" || /melee|bash|stab/i.test(attack.kind || "");
  const sources = [];

  if (isMelee) {
    for (const { t: talent } of takenTalents()) {
      const source = TICK_TALENTS[talent];
      if (!source) continue;
      const { id, stacks = 0, heavyStacks = stacks, critStacks = 0, most } = source;
      const tick = tickById(id);
      sources.push({ tick, stacks: swing.profile.st === "heavy" ? heavyStacks : stacks, critStacks, most: most || tick.m });
    }
  }
  const put = (id, stacks, most) => sources.push({ tick: tickById(id), stacks: stacks || 0, critStacks: 0, most });
  put("flamer_assault", stats[isMelee ? "burn_on_melee_hit" : "burn_on_ranged_hit"], build.cls === "zealot" ? 12 : 16);
  put("holy", stats.sanctification_on_any_hit, SANCTIFICATION.m);
  if (!isMelee && !hit.far && stats.sanctification_on_ranged_hit) {
    // 1 to 4 stacks, for up to a quarter of the clip in one shot.
    const share = (weapon.acts[swing.action]?.ammo || 1) / clipSize(weapon, stats);
    put("holy", Math.round(1 + 3 * Math.min(1, share / 0.25)), 12);
  }

  if (isMelee === (weapon.slot === "melee")) {
    const hand = weapon.slot === "melee" ? "m" : "r";
    for (const id of build[hand].b) {
      const blessing = blessingsFor(weapon).find(option => option.id === id);
      const source = blessing && blessingTicks(blessing, attack, swing, isWeakspot, stats);
      if (source) sources.push({ stacks: 0, critStacks: 0, ...source });
    }
    if (weapon.poison) {
      const { poison } = weapon;
      const tick = tickById(poison.tick);
      const stacks = (isPoisonMode(attack) ? poison.specialStacks : poison.stacks) + (isWeakspot ? poison.weakspotStacks : 0);
      sources.push({ tick, stacks, critStacks: poison.critStacks || 0, most: tick.m });
    }
    if (attack.kind === "flame") {
      const { every, most } = FLAMES[weapon.id] || { every: 0.3, most: 17 };
      put(ownFire(weapon).tick.id, (swing.time || every) / every, most);
    }
    if (/^phosphor/.test(weapon.id)) put("phosphor_burn", 1, 1);
    if (weapon.charge && !isBlast(attack.kind)) put(weapon.charge.tick, weapon.charge.stacks, weapon.charge.most);
  }
  return sources.filter(source => source.stacks || source.critStacks);
}

// The same rolls every time, so the numbers on the page don't jump around.
function steadyRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Everything about one attack that stays the same from fight to fight.
function prepareFight(weapon, attack, stats, armour, hit, bodyArmour = armour) {
  if (stats.electrocutes) hit = { ...hit, elec: true };
  const damageCache = new Map();
  const tickCache = new Map();

  const swings = attack.swings.map(swing => {
    const chance = critChance(stats, weapon, swing.critChance);
    const rolls = attack.kind !== "beam" && !swing.sparks && chance > 0 && chance < 1;
    return { swing, chance, rolls, sources: ticksFromHit(weapon, attack, swing, stats, hit) };
  });

  // statesKey is states.join(), passed in by runFight so it isn't rebuilt every hit.
  const damageOf = (index, isCrit, states, statesKey = states.join()) => {
    const key = index + "," + isCrit + "," + statesKey;
    if (!damageCache.has(key)) {
      const { swing, rolls } = swings[index];
      const details = { ...hit, ...Object.fromEntries(states.map(state => [state, true])) };
      if (rolls) details.critShare = isCrit ? 1 : 0;
      damageCache.set(key, swingResult(weapon, attack, swing, stats, armour, details));
    }
    return damageCache.get(key);
  };
  const tickOf = (tick, stacks, healthLeft) => {
    if (tick.share) {
      const power = Math.min(tick.most, healthLeft * tick.share);
      const atFullPower = tickOf({ ...tick, share: 0, m: 1, even: true }, 1);
      return (atFullPower * power) / FULL_POWER;
    }
    const key = tick.id + stacks;
    if (!tickCache.has(key)) tickCache.set(key, tickDamage(tick, stacks, bodyArmour, stats, { ...hit, weakspot: false, hitzone: 1 }));
    return tickCache.get(key);
  };
  const times = swings.map(({ swing }) => (secondsPerSwing(swing, stats) || 1) / attackSpeed(stats, weapon));
  const timeOf = index => times[index];
  const lasts = tick => tick.dur * (tick.id !== "bleed" && tick.burns ? multiplier(stats, "burning_duration") : 1);
  const hasTicks = swings.some(({ sources }) => sources.length);
  return { swings, damageOf, tickOf, timeOf, lasts, hasTicks };
}

// Your ability's bonuses run out, so a fight can be a list of stretches: { first, until, fight }. See abilityMoments().
function fightAt(stretches, hits, time) {
  if (!Array.isArray(stretches)) return stretches;
  return stretches.find(({ first, until }) => (first ? hits === 0 : time < until)).fight;
}

// Runs one fight until the health is gone, or for a set number of hits if health is Infinity.
function runFight(stretches, random, { health, mostHits, isRotten: rotten, typicalHealth }) {
  const active = new Map(); // tick id -> { tick, stacks, next, until }
  let left = health;
  let ticked = 0;
  let time = 0;
  let hits = 0;
  // The states only change when an effect goes on or comes off, so they're worked out again only then.
  let states = [];
  let statesKey = "";
  let statesChanged = false;

  while (hits < mostHits) {
    const fight = fightAt(stretches, hits, time);
    const index = hits % fight.swings.length;
    const { chance, rolls, sources } = fight.swings[index];
    if (statesChanged) {
      states = [...active.keys()].map(id => TICK_STATES[id]).filter(Boolean).sort();
      statesKey = states.join();
      statesChanged = false;
    }
    const isCrit = random() < chance;
    const { damage, sawing } = fight.damageOf(index, rolls && isCrit, states, statesKey);
    const landsAt = time + fight.timeOf(index) + sawing;

    // Whatever is on the enemy ticks while you wind up.
    while (active.size) {
      let next = null;
      for (const effect of active.values()) if (!next || effect.next < next.next) next = effect;
      if (next.next > landsAt) break;
      const amount = fight.tickOf(next.tick, next.stacks, health === Infinity ? typicalHealth : left);
      left -= amount;
      ticked += amount;
      if (left <= 0) return { hits, time: next.next, ticked };
      // Once the time runs out it loses a stack with every tick.
      if (next.next >= next.until - 1e-9) next.stacks--;
      next.next += next.tick.every;
      if (next.stacks <= 0) {
        active.delete(next.tick.id);
        statesChanged = true;
      }
    }

    time = landsAt;
    hits++;
    left -= rotten ? damage * rottenRate(left / health) : damage;
    if (left <= 0) return { hits, time, ticked };
    if (!(damage > 0)) continue; // only hits that hurt put anything on

    for (const { tick, stacks, critStacks, most } of sources) {
      const added = stacks + (isCrit ? critStacks : 0);
      if (!added) continue;
      if (!active.has(tick.id)) statesChanged = true;
      const effect = active.get(tick.id) || { tick, stacks: 0, next: time + tick.every };
      effect.stacks = Math.max(effect.stacks, Math.min(most, tick.m, effect.stacks + added));
      effect.until = time + fight.lasts(tick);
      active.set(tick.id, effect);
    }
  }
  return { hits, time, ticked, survived: true };
}

// Average hits and seconds to kill, or null if it never dies.
function averageKill(stretches, health, isRottenHit = false) {
  const random = steadyRandom(7);
  const first = runFight(stretches, random, { health, mostHits: MOST_HITS, isRotten: isRottenHit });
  if (first.survived) return null;
  const all = Array.isArray(stretches) ? stretches.map(({ fight }) => fight) : [stretches];
  const isRandom = all.some(({ swings }) => swings.some(({ rolls }) => rolls));
  const fights = isRandom ? Math.max(5, Math.min(FIGHTS, Math.ceil(8000 / first.hits))) : 1;
  let { hits, time } = first;
  for (let count = 1; count < fights; count++) {
    const result = runFight(stretches, random, { health, mostHits: MOST_HITS, isRotten: isRottenHit });
    hits += result.hits;
    time += result.time;
  }
  return { hits: hits / fights, seconds: time / fights };
}

// How much bleed, burn and toxin add per second if you keep hitting something that never dies.
// Sanctification depends on the health that's left, so that one goes by half health.
function ticksPerSecond(fight, health) {
  if (!fight.hasTicks) return 0;
  const { ticked, time } = runFight(fight, steadyRandom(7), { health: Infinity, mostHits: 600, typicalHealth: health / 2 });
  return ticked / time;
}
