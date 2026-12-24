// Turns a weapon's actions into attacks with timing, and works out damage per second.

// Attacks whose damage counts as a gunshot.
const GUNSHOT_KINDS = new Set(["shot", "special shell", "beam", "flame"]);
const isBlast = kind => /blast/.test(kind || "");

// Anything longer than this is a placeholder in the game data, not a real duration.
const MAX_REAL_DURATION = 50;
const realDuration = seconds => seconds && seconds < MAX_REAL_DURATION;

const attackCache = new WeakMap();

// Every attack a weapon has. Each one is a list of swings: { action, profile, time, critChance }.
function attacksOf(weapon) {
  if (!attackCache.has(weapon)) {
    const combos = weapon.slot === "melee" ? meleeCombos(weapon) : [];
    attackCache.set(weapon, [...combos, ...singleAttacks(weapon)]);
  }
  return attackCache.get(weapon);
}

function meleeCombos(weapon) {
  const combos = [];
  for (const [input, label] of [
    ["light_attack", "Light combo"],
    ["heavy_attack", "Heavy combo"],
  ]) {
    const steps = comboSteps(weapon.acts, input);
    if (!steps.length) continue;

    const withProfile = kind =>
      steps.map(({ profiles, ...step }) => ({
        ...step,
        profile: profiles.find(p => p.l === kind) || profiles.find(p => p.l === "hit") || profiles[0],
      }));

    combos.push({ label, isCombo: true, swings: withProfile("hit") });
    if (steps.some(step => step.profiles.some(p => p.l === "powered"))) {
      combos.push({ label: label + ", powered", isCombo: true, isPowered: true, swings: withProfile("powered") });
    }
  }
  return combos;
}

// Follows windup -> attack -> next windup until it loops, and returns the part that repeats.
function comboSteps(actions, input) {
  const steps = [];
  const windups = [];
  let windup = firstWindup(actions, input);

  while (windup && !windups.includes(windup) && actions[windup]) {
    windups.push(windup);
    const [attackName, releaseTime] = actions[windup].c[input] || [];
    const attack = actions[attackName];
    if (!attack || !attack.c.start_attack || !attack.p.length) break;

    const [nextWindup, chainTime] = attack.c.start_attack;
    steps.push({
      action: attackName,
      time: releaseTime / actions[windup].ts + chainTime / attack.ts,
      profiles: attack.p,
      critChance: attack.cc || 0,
    });
    windup = nextWindup;
  }

  const loopStart = windups.indexOf(windup);
  return loopStart > 0 && loopStart < steps.length ? steps.slice(loopStart) : steps;
}

function firstWindup(actions, input) {
  const windups = Object.keys(actions)
    .filter(name => actions[name].c[input])
    .sort();
  const plain = windups.filter(name => !/special|sprint|push|combo/.test(name));
  const pickFrom = names =>
    names.find(name => actions[name].si === "start_attack") || names.find(name => /start/.test(name));
  return pickFrom(plain) || pickFrom(windups);
}

function singleAttacks(weapon) {
  const attacks = [];
  for (const [name, action] of Object.entries(weapon.acts)) {
    // Later profiles with the same label belong to the same attack.
    const profiles = action.p.filter((p, index) => action.p.findIndex(other => other.l === p.l) === index);

    for (const profile of profiles) {
      const kind = profile.l;
      const count = profile.cnt ? ` ×${profile.cnt}` : "";
      attacks.push({
        label: readableName(name) + (kind === "hit" || kind === "shot" ? "" : ` · ${kind}${count}`),
        kind,
        isSingle: true,
        ranged: GUNSHOT_KINDS.has(kind),
        explosion: isBlast(kind),
        swings: [{ action: name, profile, critChance: action.cc || 0, time: shotTime(weapon, name, kind) }],
      });
    }
  }
  return attacks;
}

// Seconds from one shot to the next, or null if this isn't something you repeat.
function shotTime(weapon, name, kind) {
  const action = weapon.acts[name];
  const isShot =
    GUNSHOT_KINDS.has(kind) || kind === "projectile" || kind === "blast" || (kind === "hit" && action.k !== "sweep");
  if (weapon.slot !== "ranged" || !isShot || kind === "beam") return null;

  const isAutomatic = action.fr && !action.ms;
  const charge = Object.values(weapon.acts).find(
    other => other.cd && Object.values(other.c).some(([next]) => next === name),
  );
  if (charge) return isAutomatic ? null : chargedShotTime(weapon.acts, action, charge, name);
  if (isAutomatic) return action.fr;

  const shotsPerPull = action.ms || 1;
  const repeat = ["shoot_pressed", "zoom_shoot", "shoot"]
    .map(input => action.c[input])
    .find(chain => chain?.[0] === name);
  if (repeat) return Math.max(repeat[1], (action.fr || 0) * shotsPerPull) / action.ts / shotsPerPull;
  return realDuration(action.tt) ? action.tt / action.ts : null;
}

function chargedShotTime(actions, action, charge, name) {
  const [, release] = Object.values(charge.c).find(([next]) => next === name);
  const backToCharge = Object.values(action.c)
    .filter(([next]) => actions[next]?.cd)
    .map(([, time]) => time);

  let recovery = realDuration(action.tt) ? action.tt : 0;
  if (backToCharge.length) recovery = Math.min(...backToCharge) || action.tt || 0;

  const total = Math.max(charge.cd, release) + recovery;
  return total > MAX_REAL_DURATION ? null : total;
}

/* ---- Speed, crit and cleave ---- */

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function critChance(stats, weapon, attackCrit = 0) {
  const slotCrit = stats[weapon.slot + "_critical_strike_chance"] || 0;
  return clamp(currentClass().base.crit + (stats.critical_strike_chance || 0) + slotCrit + attackCrit, 0, 1);
}

const attackSpeed = (stats, weapon) => 1 + bonus(stats, "attack_speed") + bonus(stats, weapon.slot + "_attack_speed");

// How many enemies one swing or shot goes through. Tougher enemies use up more of its cleave.
function enemiesHit(profile, stats, enemyMass, weapon) {
  const slotStat =
    weapon.slot === "melee" ? "max_melee_hit_mass_attack_modifier" : "ranged_max_hit_mass_attack_modifier";
  const cleave = 1 + bonus(stats, "max_hit_mass_attack_modifier") + bonus(stats, slotStat);
  return Math.max(1, Math.ceil(((profile.hm || 0.1) * cleave) / enemyMass - 1e-6));
}

// Average damage per second of repeating one attack, or null if it can't be repeated.
function damagePerSecond(weapon, attack, stats, armour, hit = {}, crowd = 1, enemyMass = 1) {
  let damage = 0;
  let time = 0;

  for (const { profile, critChance: attackCrit, time: swingTime } of attack.swings) {
    const targets = isBlast(attack.kind) ? crowd : Math.min(crowd, enemiesHit(profile, stats, enemyMass, weapon));
    const crit = critChance(stats, weapon, attackCrit);

    for (let target = 1; target <= targets; target++) {
      const details = { ...hit, ranged: attack.ranged, explosion: attack.explosion };
      const normalHit = hitDamage(profile, target, armour, stats, { ...details, crit: false });
      const critHit = hitDamage(profile, target, armour, stats, { ...details, crit: true });
      damage += (1 - crit) * normalHit + crit * critHit;
    }
    time += swingTime || 0;
  }
  return time ? (damage / time) * attackSpeed(stats, weapon) : null;
}
