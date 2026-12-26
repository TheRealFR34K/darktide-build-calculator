// Damage over time (bleed, burn, Soulblaze, toxin) and grenades.

const tickOptions = hit => ({ ...hit, tick: true, ranged: false, explosion: false, crit: false, weakspot: false });

// Share of full power a number of stacks gives. Most start slow and speed up, so stacks are worth more together.
function stackPower(tick, stacks) {
  const share = clamp(stacks / tick.m, 0, 1);
  return tick.even ? share : share * share * (3 - 2 * share);
}

function tickDamage(tick, stacks, armour, stats, hit = {}) {
  // Some talents raise a tick's power (toxin's, for example), which works like having more of it on the enemy.
  const extraPower = asList(tick.p.psb).reduce((total, stat) => total + bonus(stats, stat), 1);
  return hitDamage(tick.p, 1, armour, stats, {
    ...tickOptions(hit),
    powerShare: stackPower(tick, stacks) * extraPower,
  });
}

// Total if you put the stacks on once and leave it. It ticks at full strength until the timer ends,
// then loses one stack per tick.
function wholeTickDamage(tick, stacks, armour, stats, hit = {}) {
  const burnsLonger = tick.id === "bleed" || !tick.burns ? 1 : multiplier(stats, "burning_duration");
  const duration = tick.dur * burnsLonger;
  const fullTicks = Math.ceil(duration / tick.every - 1e-6);

  let total = fullTicks * tickDamage(tick, stacks, armour, stats, hit);
  for (let left = stacks - 1; left > 0; left--) total += tickDamage(tick, left, armour, stats, hit);
  return { total, seconds: (fullTicks + stacks - 1) * tick.every };
}

/* ---- Grenades ---- */

const isBoss = enemy => GAME.bosses.includes(enemy.id);

// The damage parts of the blitz on this build, or null if it doesn't do damage by itself.
function chosenGrenade() {
  const [blitz] = chosenAbilities("g");
  const grenade = blitz && GAME.grenades[blitz.t];
  if (!grenade) return null;
  const talent = takenTalents().find(node => node.t === blitz.t);
  return { ...grenade, name: gameText(talent?.n || blitz.n), blitz };
}

function grenadeDamage(grenade, part, enemy, armour, stats, hit = {}) {
  const isBlastPart = part.l.includes("blast");
  const powerShare = isBlastPart && grenade.boss && isBoss(enemy) ? grenade.boss : 1;
  return hitDamage(part, 1, armour, stats, { ...hit, ranged: !isBlastPart, explosion: isBlastPart, powerShare });
}

// The Purgator Servo-Skull. It attacks by itself, so your own bonuses don't count, only what's on the enemy.
function skullFlameDamage(flame, armour, stats, hit = {}) {
  const skullStats = { onEnemy: stats.onEnemy };
  const burn = GAME.ticks.find(tick => tick.id === flame.burn);
  const flameHit = hitDamage(flame.p, 1, armour, skullStats, { ...hit, ranged: true, far: false, crit: false, weakspot: false });
  const burnTick = stacks => tickDamage(burn, stacks, armour, skullStats, hit);

  let total = 0;
  let next = 0;
  for (let time = flame.times[0]; time <= flame.dur; time += flame.times[Math.min(++next, flame.times.length - 1)]) {
    total += flameHit;
  }
  for (let time = flame.rate + burn.every; time <= flame.dur; time += burn.every) {
    total += burnTick(Math.min(flame.max, flame.add * Math.floor(time / flame.rate)));
  }
  return { hit: flameHit, perSecond: flameHit / flame.times.at(-1), burnPerSecond: burnTick(flame.max) / burn.every, total };
}

// One average tick of the fire an Immolation Grenade leaves.
function firePoolDamage(pool, armour, stats, hit = {}) {
  const power = forChallenge(pool.pl, currentDifficulty().ch);
  return hitDamage(pool.p, 1, armour, stats, { ...tickOptions(hit), powerShare: power / pool.p.pw });
}
