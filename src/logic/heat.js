// Plasma Gun heat: how many shots fit before you have to vent, and what venting costs you.

// From here the gun vents by itself instead of firing another quick shot.
const HEAT_LIMIT = 0.99;

function heatPerShot(weapon, swing, stats) {
  const critShare = critChance(stats, weapon, swing.critChance);
  const onCrit = multiplier(stats, "overheat_immediate_amount_critical_strike");
  const shot = weapon.acts[swing.action].heat * (1 - critShare + critShare * onCrit);
  return (chargeBefore(weapon, swing.action).heat + shot) * multiplier(stats, "overheat_amount");
}

const shotsBeforeVenting = (weapon, swing, stats) => Math.ceil(HEAT_LIMIT / heatPerShot(weapon, swing, stats) - 1e-6);

// Health lost to one full vent from 100% heat. It cools in steps, and each step burns while the gun is still hot.
function fullVentBurn({ time, every, safe, weakest, strongest }) {
  const steps = Math.round(time / every);
  let burn = 0;
  for (let step = 1; step < steps; step++) {
    const heat = 1 - step / steps;
    if (heat > safe) burn += weakest + ((strongest - weakest) * (heat - safe)) / (1 - safe);
  }
  return burn;
}

// Seconds spent venting while emptying one clip. The reload after it clears whatever heat is left.
function ventingTime(weapon, swing, stats, shots) {
  if (!weapon.vents) return 0;
  return Math.floor((shots - 1) / shotsBeforeVenting(weapon, swing, stats)) * weapon.vents.time;
}
