// The 1 to 10 weapon scores. These are this calculator's own ranking, not the game's.
// Each score is the weapon built for exactly that armour (see peak.js), with 80% stats and no talents.
// Bonuses count for as much of the time as they'd really be running (see uptime.js).

const RATING_NAMES = ["Unarmoured", "Infested", "Flak", "Maniac", "Carapace", "Unyielding", "Mobility"];

// Attacks you'd actually repeat. Powered, revved and folded attacks show up in "burst" instead.
function isMainAttack(weapon, attack) {
  if (weapon.slot === "melee") return attack.isCombo;
  if (attack.kind === "hit") return /chain|shoot/.test(attack.label);
  return attack.swings[0].time && attack.kind !== "push" && !/edge|exit/.test(attack.kind);
}

function isBurstAttack(weapon, attack) {
  if (attack.isPowered) return true;
  if (weapon.slot !== "melee" || attack.kind === "push") return false;
  return /rev finish|rev tick|powered|stick/.test(attack.kind || "") || /special|blast/i.test(attack.label);
}

// A gun's burst: one full clip into a Havoc 40 Crusher (Carapace all over), no perks, blessings or crits.
// Guns with a special shot (the Stakethrower's blessed bolt, a shotgun's special shell) open the clip with one of
// those, and the rest of the clip is plain shots.
const shotDamage = (weapon, attack) =>
  attack.swings.reduce(
    (total, swing) => total + swingResult(weapon, attack, swing, {}, CARAPACE, { critShare: 0 }).damage,
    0,
  );

function clipIntoCarapace(weapon, attack, special) {
  const [first] = attack.swings;
  const { ammo, peril } = weapon.acts[first.action];
  if (!peril && (!weapon.clip || !ammo)) return 0;
  const perShot = shotDamage(weapon, attack);
  // Staffs have no clip: a Psyker with no build casts from 0 to 100% Peril, the same count as the damage per second uses.
  const shots = peril
    ? Math.ceil(1 / perilPerCast(weapon, first, {}) - 1e-6)
    : Math.ceil(clipSize(weapon, {}) / ammo - 1e-6);
  if (special && shots > 1)
    return shotDamage(weapon, special) + builtInDot(weapon, special, 1) + perShot * (shots - 1) + builtInDot(weapon, attack, shots - 1);
  return perShot * shots + builtInDot(weapon, attack, shots);
}

// What a weapon's own poison or fire does to a Carapace body once the hits stop, left to run out.
// Only what's built into the weapon: blessings and talents don't count here.
const KNIVES_THROWN = 3;
// Sanctification (the "holy" debuff, weapon_buff_templates.lua): one tick a second, each taking a stack off, so 8 stacks
// is 8 ticks. A tick runs at power 2.5% of the enemy's health, at most 200, and every armour takes all of it.
// Below power 200 the game's damage is power x 500 / 500 (damage_profile.lua), so a tick does its power in damage.
// It depends on health, so it's measured on a Havoc 40 Crusher. Like every burst, the Crusher never dies and keeps its
// full health, so every tick lands at full strength until the stacks run out.
const HOLY_FROM_BOLT = 8; // crossbow_special_bolt: holy = 8
function sanctification(stacks) {
  const health = healthNow(enemiesById.chaos_ogryn_executor);
  return stacks * Math.min(200, health * 0.025) * multiplier({}, "burning_damage");
}
// Burn shells: 0.45 burn a pellet, at most 6 a shell (shotgun_burninating_special in shotgun_shotshell_templates.lua).
// 18 pellets all landing up close gives the 6.
const BURN_SHELLS = { shotgun_p1_m3: 6 };
// The Dual Shivs' thrown knives poison: 4 stacks a hit, more on weak spots and crits, which the burst doesn't count
// (dual_shivs_p1_throwing_knives_poison in weapon_buff_templates.lua).
const SHIV_POISON = { tick: "neurotoxin_interval_buff3", stacks: 4 };

function builtInDot(weapon, attack, hits) {
  let found = null;
  if (weapon.id.startsWith("dual_shivs") && attack.kind === "throw") {
    const tick = GAME.ticks.find(option => option.id === SHIV_POISON.tick);
    found = { tick, stacks: Math.min(tick.m, SHIV_POISON.stacks * hits) };
  } else if (attack.kind === "special shot" && weapon.id.startsWith("crossbow")) {
    return sanctification(HOLY_FROM_BOLT);
  } else if (weapon.id.startsWith("phosphor") && hits > 0) {
    found = { tick: GAME.ticks.find(option => option.id === "phosphor_burn"), stacks: 1 };
  } else if (attack.kind === "special shell" && BURN_SHELLS[weapon.id]) {
    found = { tick: GAME.ticks.find(option => option.id === "flamer_assault"), stacks: BURN_SHELLS[weapon.id] };
  } else if (weapon.poison) {
    const tick = GAME.ticks.find(option => option.id === weapon.poison.tick);
    const perHit = isPoisonMode(attack) ? weapon.poison.specialStacks : weapon.poison.stacks;
    found = { tick, stacks: Math.min(tick.m, perHit * hits) };
  } else if (attack.kind === "flame") {
    found = ownFire(weapon);
  } else if (weapon.charge && weapon.slot === "melee") {
    const tick = fireOf(weapon);
    found = { tick, stacks: Math.min(weapon.charge.most, weapon.charge.stacks * hits) };
  }
  if (!found || !found.tick || !found.stacks) return 0;
  return wholeTickDamage(found.tick, found.stacks, CARAPACE, {}).total;
}

function rateWeapon(weapon, roll = cheatSheetRoll) {
  weapon = roll(weapon);
  const attacks = attacksOf(weapon);
  const main = attacks.filter(attack => isMainAttack(weapon, attack));

  const burstHits =
    weapon.slot === "melee"
      ? attacks
          .filter(attack => isBurstAttack(weapon, attack))
          .flatMap(attack =>
            attack.swings.map(swing => {
              // Thrown knives: three throws at the one target, then their poison runs out.
              const hits = attack.kind === "throw" ? KNIVES_THROWN : 1;
              return hits * hitDamage(swing.profile, 1, CARAPACE, {}) + builtInDot(weapon, attack, hits);
            }),
          )
      : main
          .filter(attack => !/^special/.test(attack.kind))
          .map(attack => clipIntoCarapace(weapon, attack, main.find(other => /^special/.test(other.kind) && other.label.startsWith(attack.label))));

  const [dodges, dodgeDistance] = weapon.dodge || [0, 0];
  const peaks = Object.fromEntries(rivals().map(rival => [rival.name, bestBuildAgainst(weapon, main, rival)]));
  const raw = Object.fromEntries(Object.entries(peaks).map(([name, peak]) => [name, peak.damage]));
  raw.Mobility = weapon.dodge ? (dodges || 1) * (dodgeDistance || 1) : 0;
  return {
    raw,
    peaks,
    score: {},
    burst: Math.max(0, ...burstHits),
  };
}

// slot, class crit and horde toughness -> weapon id -> { raw, peaks, score, burst }
// Starts with the scores tests/make-ratings.js saved, so they show at once instead of being worked out on every visit.
const ratingCache = { ...SAVED_RATINGS };

// Every score is on Havoc 40, whatever difficulty you picked: on easy ones hordes fall over to anything, so half the
// weapons look great.
const SCORED_ON = "h40";

// The modifiers picked on the mode tabs are left out too, so scores stay the same whatever is picked there.
function onDifficulty(id, run) {
  const picked = build.diff;
  const wasPaused = modesPaused;
  build.diff = id;
  modesPaused = true;
  try {
    return run();
  } finally {
    build.diff = picked;
    modesPaused = wasPaused;
  }
}

// Every melee or ranged weapon's scores for your class, on the current difficulty.
function weaponRatings(slot) {
  return (ratingCache[ratingKey(slot)] ??= rateEveryWeapon(slot));
}

const areRatingsReady = slot => !!ratingCache[ratingKey(slot)];

function ratingKey(slot) {
  const horde = rivals().map(rival => [rival.mass, rival.health]);
  return JSON.stringify([slot, currentClass().base.crit, build.cls === "psyker", horde, slot === "melee" && view.perfectParries]);
}

// Flak is mostly elites, but Scab and Dreg Bruisers come in hordes, and Moebian 21st puts armour on every Groaner and Poxwalker.
// So it is half one tough enemy, half hordes (FR34K, Dec 29 2026). How the halves split between enemies is a guess.
const FLAK_PARTS = { "Flak elite": 7, Vanguard: 2, "Scab horde": 3, "Dreg horde": 3, "Groaner horde": 3 }; // half one tough enemy, half hordes

// A Scab Vanguard is Flak behind a Carapace shield with its own health (renegade_vanguard_shield_template.lua).
const VANGUARD_SHIELD = 700 / (700 + 1675);

// Each part is compared with the best weapon at it, because damage in one opening and damage per second don't add up.
function flakBlend(raw, ratings) {
  const shares = Object.values(FLAK_PARTS).reduce((total, share) => total + share);
  return Object.entries(FLAK_PARTS).reduce((total, [part, share]) => {
    const against = name => raw[name] / Math.max(...ratings.map(rating => rating.raw[name]));
    const amount =
      part === "Vanguard"
        ? VANGUARD_SHIELD * against("Carapace") + (1 - VANGUARD_SHIELD) * against("Flak elite")
        : against(part);
    return total + (share / shares) * amount;
  }, 0);
}

function rateEveryWeapon(slot) {
  const weapons = GAME.weapons.filter(weapon => weapon.slot === slot);
  const ratings = Object.fromEntries(weapons.map(weapon => [weapon.id, rateWeapon(weapon)]));
  const all = Object.values(ratings);
  for (const { raw } of all) raw["Flak elite"] = raw.Flak;
  for (const { raw } of all) raw.Flak = flakBlend(raw, all);
  for (const name of RATING_NAMES) scoreAgainstBest(all, name);
  return ratings;
}

// 10 is the best there is, or within 5% of it. 5 is about half as good as the best.
function scoreAgainstBest(ratings, name, rivals = ratings) {
  const best = Math.max(...rivals.map(rating => rating.raw[name]));
  for (const rating of ratings) {
    rating.score[name] = Math.min(10, Math.max(1, Math.round((10 * rating.raw[name]) / best)));
  }
}

/* ---- Ignoring the meta: these win so much that they drag everyone else's scores down ---- */

const META_FAMILIES = { melee: "Duelling Sword", ranged: "Meltagun" };
const isMeta = weapon => weapon.family === META_FAMILIES[weapon.slot];

const withoutMetaCache = new WeakMap();

// The same ratings, scored against the best weapon that isn't meta.
function scoredWithoutMeta(ratings) {
  if (!withoutMetaCache.has(ratings)) {
    const copies = Object.fromEntries(
      Object.entries(ratings).map(([id, rating]) => [id, { ...rating, raw: { ...rating.raw }, score: {} }]),
    );
    const others = Object.keys(copies).filter(id => !isMeta(baseWeapons[id]));
    const fair = others.map(id => copies[id]);
    for (const { raw } of Object.values(copies)) raw.Flak = flakBlend(raw, fair);
    for (const name of RATING_NAMES) {
      scoreAgainstBest(Object.values(copies), name, fair);
    }
    withoutMetaCache.set(ratings, copies);
  }
  return withoutMetaCache.get(ratings);
}
