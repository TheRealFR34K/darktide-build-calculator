// Strings your melee weapon's attacks together, following the chains the game allows.

const COMBO_INPUTS = { light: "Light", heavy: "Heavy", push: "Push", follow: "Push attack", special: "Special" };

const POWER_UP_KINDS = new Set(["toggle_special", "toggle_special_with_block", "activate_special"]);

const inputTime = (action, input) => (action.c[input] ? inGameSteps(action.c[input][1] / action.ts) : 0);

// What the game calls each input when it's cutting the last attack short.
const RECOVER_INTO = {
  light: "start_attack",
  heavy: "start_attack",
  push: "block",
  follow: "push_follow_up",
  special: "special_action",
};
const timeUntilNext = (action, input) =>
  action.c[input] ? inputTime(action, input) : inGameSteps((realDuration(action.tt) ? action.tt : 0) / action.ts);

const startingWindup = (actions, isSpecialOn = false) =>
  followUp(actions.action_wield, "start_attack", isSpecialOn)?.[0] || firstWindup(actions, "light_attack");

// Which action an input leads to from here, or null if the weapon can't do that now.
function nextAction(weapon, state, input) {
  const { acts } = weapon;
  const windup = acts[state.windup];
  const chainTo = name => followUp(acts[state.last] || acts.action_wield, name, state.isPowered)?.[0];
  switch (input) {
    case "light":
    case "heavy":
      return (windup?.c[`${input}_attack`] || windup?.c[`${input}_attack_special`])?.[0];
    case "push":
      return acts.action_block?.c.push?.[0];
    case "follow":
      return chainTo("push_follow_up");
    case "special": {
      const isUsable = name => {
        const kind = acts[name]?.k;
        const isAttack = kind === "sweep" && acts[name].p.length;
        const isWindup = kind === "windup" && !!acts[name].c.light_attack_special;
        return isAttack || isWindup || POWER_UP_KINDS.has(kind);
      };
      return [chainTo("special_action"), windup?.c.special_action?.[0]].find(isUsable) || null;
    }
  }
}

const comboStart = weapon => ({ windup: startingWindup(weapon.acts), last: null, isPowered: false });

// Does one input. Returns the step, and the state the weapon is in afterwards.
function comboStep(weapon, state, input) {
  const { acts } = weapon;
  let name = nextAction(weapon, state, input);
  if (!acts[name]) return null;

  // Seconds from the last attack until this one comes out: recovering, then holding a heavy or blocking.
  const last = acts[state.last];
  // Some specials are done partway through winding up a normal attack.
  const isFromWindup =
    input === "special" &&
    followUp(last || acts.action_wield, "special_action", state.isPowered)?.[0] !== name &&
    !!acts[state.windup];
  // The game lets you cancel some swings before they land, but then they don't hit anything.
  const landed = last?.k === "sweep" ? (last.ds || 0) / last.ts : 0;
  let before = last ? Math.max(landed, timeUntilNext(last, isFromWindup ? "start_attack" : RECOVER_INTO[input])) : 0;
  if (isFromWindup) before += inputTime(acts[state.windup], "special_action");
  let windupTime = 0;
  if (input === "light" || input === "heavy") {
    const windup = acts[state.windup];
    windupTime = releaseTime(weapon, inputTime(windup, `${input}_attack`) || inputTime(windup, `${input}_attack_special`), input === "heavy");
    before += windupTime;
  } else if (input === "push") {
    before += inputTime(acts.action_block, "push");
  }
  if (acts[name].k === "windup") {
    windupTime = inputTime(acts[name], "light_attack_special");
    before += windupTime;
    [name] = acts[name].c.light_attack_special;
  }

  const action = acts[name];
  const powersUp = POWER_UP_KINDS.has(action.k);
  const after = timeUntilNext(action, "start_attack");
  const pick = label => action.p.find(profile => profile.l === label);
  const isPowered = !powersUp && state.isPowered && (!!pick("powered") || /special/.test(name));
  let staysPowered = state.isPowered && !(isPowered && weapon.oneSwing);
  if (powersUp) staysPowered = !state.isPowered;
  if (action.turns) staysPowered = action.turns === "on";

  return {
    step: {
      name,
      label: COMBO_INPUTS[input],
      before,
      after,
      windup: windupTime,
      isPowered,
      powersUp,
      turnsOff: powersUp && state.isPowered,
      profile: powersUp ? null : (isPowered && pick("powered")) || action.p[0],
      ...stoppingHit(action, isPowered),
      isPush: action.k === "push",
      critChance: critOf(action),
    },
    state: {
      windup: followUp(action, "start_attack", staysPowered)?.[0] || startingWindup(acts, staysPowered),
      last: name,
      isPowered: staysPowered,
    },
  };
}

// Leaves out inputs this weapon can't do at that point.
function comboStepsFor(weapon, inputs) {
  const steps = [];
  let state = comboStart(weapon);
  for (const input of inputs) {
    const next = comboStep(weapon, state, input);
    if (!next) continue;
    steps.push(next.step);
    state = next.state;
  }
  return { steps, state };
}

// Plays the combo against one enemy, and stops when it's dead.
function playCombo(weapon, steps, { enemy, health, armour, stats, hitOn, staggerHit }) {
  const speed = attackSpeed(stats, weapon);
  const balance = freshBalance();
  let time = 0;
  let total = 0;
  let staggered = 0;

  const results = [];
  for (const step of steps) {
    time += step.before / speed;
    const at = time;
    let damage = 0;
    let stagger = null;

    if (step.profile) {
      const level = isStaggeredAt(balance, at) ? Math.min(staggerLevel(balance.kind), 3) : 0;
      // Pushes always land on the body, whatever you aim at.
      const aimed = aimedHit(weapon, step.name, { ...hitOn, stagger: level }, armour);
      const { hit } = aimed;
      const cleave = enemiesHit(step.profile, stats, enemyMass(enemy), weapon);
      const isStopped = step.stop && (cleave === 1 || stopsSwing(step, bodyArmour(enemy), enemy.tg));
      const landed = isStopped ? step.stop : step.profile;
      const chance = critChance(stats, weapon, step.critChance);
      damage =
        (1 - chance) * hitDamage(landed, 1, aimed.armour, stats, hit) +
        chance * hitDamage(landed, 1, aimed.armour, stats, { ...hit, crit: true });
      if (landed.sg?.kind && canStagger(enemy)) {
        const wasUntil = Math.max(balance.until, at);
        const kind = step.isPush ? "push" : "melee";
        const attack = { profile: landed, enemy, armour: bodyArmour(enemy), stats, hit: { ...staggerHit, kind, weakspot: hit.weakspot } };
        stagger = hitBalance(balance, at, attack);
        if (stagger.worked) staggered += Math.max(0, balance.until - wasUntil);
      }
    }
    total += damage;
    results.push({ ...step, at, damage, total, stagger });
    if (total >= health) return { results, total, time, staggered: 0, isKill: true };
  }
  if (steps.length) time += steps.at(-1).after / speed;
  const overrun = Math.max(0, balance.until - time);
  return { results, total, time, staggered: Math.max(0, staggered - overrun) };
}
