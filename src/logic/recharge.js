// How long abilities, blitzes, Faith and Peril take to come back.

const TIMERS = GAME.timers;

const SHARED_SKULLS = ["cryptic_flamethrower", "cryptic_servo_skull_inject_ally"];

// How many seconds a grenade or skull stays around once it's out, if it does.
function blitzLasts(id) {
  if (id === "cryptic_grenade_ability_force_field" && hasTalent("cryptic_force_field_duration_increase")) {
    return GAME.lasts.cryptic_force_field_duration_increase;
  }
  // Grenade Tinkerer: smoke lasts twice as long.
  const longer = id === "veteran_smoke_grenade" && hasTalent("veteran_improved_grenades") ? 2 : 1;
  return GAME.lasts[id] * longer || null;
}

// The abilities (slot "c") or blitzes (slot "g") this build ends up with.
function chosenAbilities(slot) {
  const nodeTypes = Object.fromEntries(takenTalents().map(node => [node.t, node.ty]));
  const options = (currentClass().abil || []).filter(ability => ability.sl === slot);
  const taken = options.filter(ability => nodeTypes[ability.t]);

  // Sisters can carry more than one.
  if (build.cls === "dauntless") return taken;

  // Both extra Servo-Skulls work side by side and share their charges.
  const skulls = taken.filter(ability => SHARED_SKULLS.includes(ability.t));
  if (skulls.length > 1) return skulls;

  const upgraded = taken.filter(ability => /modifier/.test(nodeTypes[ability.t]));
  const chosen = upgraded.at(-1) || taken.at(-1) || options.find(ability => ability.base);
  return chosen ? [chosen] : [];
}

// { charges, time }: how many you hold, and seconds for one to come back (null if it never does by itself).
function abilityRecharge(ability, useSwitches) {
  const stats = totalStats(null, useSwitches);
  const isBlitz = ability.sl === "g";
  const prefix = isBlitz ? "grenade_ability_resource_" : "combat_ability_resource_";

  const costMultiplier = multiplier(stats, prefix + "cost_per_use_modifier");
  const cost = ((ability.cost || 0) + (stats[prefix + "flat_cost_per_use"] || 0)) * costMultiplier;
  const regen =
    (ability.rg || 0) * multiplier(stats, prefix + "regen_modifier") * multiplier(stats, prefix + "regen_multiplier");
  const charges = (ability.max || 0) + ((ability.sb && stats[ability.sb]) || 0);

  if (ability.cost) return { charges, time: cost / regen };
  return { charges, time: isBlitz ? grenadeTimer(ability.t) : null };
}

// Two talents give grenades back on a fixed timer.
function grenadeTimer(blitz) {
  if (hasTalent("veteran_replenish_grenades")) {
    if (/krak/.test(blitz)) return TIMERS.krak;
    return /smoke/.test(blitz) ? TIMERS.smoke : TIMERS.frag;
  }
  if (hasTalent("adamant_disable_companion")) return /mine/.test(blitz) ? TIMERS.lwm : TIMERS.lw;
  return null;
}

// Hive Scum's own stimm: the more you put in it, the longer it takes.
function stimmRecharge() {
  const { stim } = currentClass();
  const points = stim ? pointsSpent(stim, build.stim) : 0;
  if (!points) return null;
  const [shortest, longest] = TIMERS.sy;
  return Math.ceil(shortest + (longest - shortest) * clamp((points - 1) / (stim.pts - 1), 0, 1));
}

/* ---- Faith (Sister Novitiate) ---- */

function faithStats(useSwitches) {
  const stats = totalStats(null, useSwitches);
  const prefix = "combat_ability_resource_";
  return {
    max: 100 + (stats[prefix + "max_resource"] || 0),
    regen: multiplier(stats, prefix + "regen_modifier") * multiplier(stats, prefix + "regen_multiplier"),
    cost: multiplier(stats, prefix + "cost_per_use_modifier") * multiplier(stats, prefix + "cost_per_use_multiplier"),
  };
}

/* ---- Peril (Psyker) ---- */

// Seconds to quell from this much Peril (0 to 1) down to nothing, holding this weapon.
function quellSeconds(item, stats, peril) {
  const rules = TIMERS.wc;
  const havoc = currentDifficulty();
  const havocSlowdown = (havoc.r && havoc.pl_vent_warp_charge_speed) || 1;
  return (
    (rules.vent_duration *
      (rules.min_vent_time_fraction + (1 - rules.min_vent_time_fraction) * peril) *
      (item.wc?.vd ?? 1) *
      multiplier(stats, "vent_warp_charge_speed") *
      havocSlowdown) /
    multiplier(stats, "vent_warp_charge_multiplier")
  );
}

// Peril from one staff cast, charging included.
function perilPerCast(weapon, swing, stats) {
  const cast = (weapon.acts[swing.action].peril || 0) * multiplier(stats, "warp_charge_immediate_amount");
  const action = weapon.acts[swing.action];
  // A charged stream pays for its charge once, over all its hits.
  const shared = action.k === "flamer_gas" && action.fr ? streamHits(action) : 1;
  const charging =
    ((chargeBefore(weapon, swing.action)?.peril || 0) / shared) * multiplier(stats, "warp_charge_over_time_amount");
  return (cast + charging) * multiplier(stats, "warp_charge_amount");
}

function perilStats(item, slot, useSwitches) {
  const rules = TIMERS.wc;
  const stats = totalStats(slot, useSwitches);
  const own = item.wc || {}; // the weapon's own Peril settings

  const quellTime = peril => quellSeconds(item, stats, peril);

  // Peril drains by itself at a different speed above each threshold.
  const drainTime = rules.auto_vent_duration * (own.ad ?? 0.75);
  const drainSpeed = multiplier(stats, "warp_charge_dissipation_multiplier");
  const { critical_threshold: critical, high_threshold: high, low_threshold: low } = rules;
  const fullDrain =
    drainTime *
    ((1 - critical) / (rules.critical_threshold_decay_rate * drainSpeed) +
      (critical - high) / (rules.high_threshold_decay_rate * drainSpeed) +
      (high - low) / (rules.low_threshold_decay_rate * drainSpeed) +
      low);

  return {
    quellFull: item.vent ? quellTime(1) : null,
    quellHalf: item.vent ? quellTime(0.5) : null,
    drainDelay: rules.auto_vent_delay * (own.dl ?? 1),
    drainFull: fullDrain,
    drainPerSecond: (100 / drainTime) * rules.high_threshold_decay_rate * drainSpeed,
    perilBuilt: multiplier(stats, "warp_charge_amount"),
  };
}
