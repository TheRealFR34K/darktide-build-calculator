// Stamina, dodges and toughness regen, which all depend on what you're holding.

// Arbitrator talents that swap out the aura that lets the dog count as a teammate, or remove the dog.
const NO_DOG_COHERENCY = [
  "adamant_wield_speed_aura",
  "adamant_reload_speed_aura",
  "adamant_damage_vs_staggered_aura",
  "adamant_disable_companion",
];
const ownDogCounts = () => build.cls === "adamant" && !NO_DOG_COHERENCY.some(hasTalent);

const usesBrainBurst = () =>
  build.cls === "psyker" &&
  !hasTalent("psyker_grenade_throwing_knives") &&
  !hasTalent("psyker_grenade_chain_lightning");

// What you can have in your hands: each weapon you picked, plus your blitz.
function heldItems() {
  const brainBurst = usesBrainBurst();
  return [
    { name: "Melee", slot: "melee", item: equipped("m") },
    { name: "Gun", slot: "ranged", item: equipped("r") },
    {
      name: brainBurst ? "Blitz (Brain Burst)" : "Blitz",
      slot: "blitz",
      item: GAME.blitz[brainBurst ? "psyker_smite" : "frag_grenade"],
    },
  ]
    .filter(held => held.item)
    .map(({ name, slot, item }) => ({
      name,
      always: handling(item, totalStats(slot, false)),
      switched: handling(item, totalStats(slot, true)),
    }));
}

function handling(item, stats) {
  const { base } = currentClass();
  const stamina = base.sta + (item.stam || 0) + (stats.stamina_modifier || 0);
  const staminaRegen =
    base.sreg *
    multiplier(stats, "stamina_regeneration_modifier") *
    multiplier(stats, "stamina_regeneration_multiplier");
  const staminaDelay = Math.max(0, base.sdel + (stats.stamina_regeneration_delay || 0));
  const [dodges, dodgeDistance] = item.dodge;

  return {
    stamina,
    staminaRegen,
    staminaDelay,
    staminaRefill: staminaDelay + stamina / staminaRegen,
    dodges: Math.floor(dodges + 1e-6) + Math.round(stats.extra_consecutive_dodges || 0),
    dodgeDistance: dodgeDistance * multiplier(stats, "dodge_distance_modifier"),
    toughnessDelay:
      base.tdel *
      (item.td ?? 1) *
      multiplier(stats, "toughness_regen_delay_modifier") *
      multiplier(stats, "toughness_regen_delay_multiplier"),
    toughnessRegen: (allies, inMelee = false) => toughnessRegen(item, stats, allies, inMelee),
  };
}

// Toughness per second with this many allies (or dogs) in coherency.
function toughnessRegen(item, stats, allies, inMelee) {
  let coherency = allies ? Math.min(2, 0.25 + allies * 0.25) : 0;
  if (hasTalent("zealot_always_in_coherency_improved")) coherency = Math.max(coherency, 0.75);
  else if (hasTalent("zealot_always_in_coherency")) coherency = Math.max(coherency, 0.5);

  // Regen stops with an enemy on you, unless a talent keeps some of it going.
  if (inMelee) {
    coherency *= Math.max(0, bonus(stats, "in_combat_toughness_coherency_regen_rate_multiplier"));
    if (!coherency) return 0;
  }

  return (
    currentClass().base.regen *
    (item.tr ?? 1) *
    multiplier(stats, "toughness_regen_rate_modifier") *
    multiplier(stats, "toughness_regen_rate_multiplier") *
    (coherency + (stats.toughness_extra_regen_rate || 0)) *
    multiplier(stats, "toughness_coherency_regen_rate_multiplier")
  );
}
