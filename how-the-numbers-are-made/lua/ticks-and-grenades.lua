-- Damage over time, grenades, and what Maelstrom missions change.

local TICKS = {
  { id = "bleed", name = "Bleed", profile = "bleeding" },
  { id = "flamer_assault", name = "Burn", profile = "burning" },
  { id = "warp_fire", name = "Soulblaze", profile = "warpfire" },
  { id = "phosphor_burn", name = "Phosphor burn", profile = "phosphor_burning" },
  { id = "neurotoxin_interval_buff3", name = "Chem Toxin", profile = "toxin_variant_3", even = true },
  { id = "neurotoxin_interval_buff2", name = "Chem Toxin (fast)", profile = "toxin_variant_2", even = true },
}

local function tick_profile(name)
  local p = require("scripts/settings/damage/damage_profile_templates")[name]
  local r = prof(p, {}, 500, false)
  r.sb = p.stat_buffs
  r.psb = p.power_stat_buffs
  return r
end

-- "even" ticks grow evenly with stacks. The others follow a curve that starts slow.
function ticks()
  local buffs = require("scripts/settings/buff/weapon_buff_templates")
  local found = {}
  for _, tick in ipairs(TICKS) do
    local b = buffs[tick.id]
    found[#found + 1] = {
      id = tick.id,
      n = tick.name,
      every = b.interval,
      dur = b.duration,
      m = b.max_stacks,
      even = tick.even,
      burns = tick.profile:find("burn") or tick.profile == "warpfire" or nil,
      p = tick_profile(tick.profile),
    }
    if tick.profile == "warpfire" then
      -- The game counts Soulblaze as warp damage because of its damage type, not its profile.
      local bonuses = { "warp_damage" }
      for _, stat in pairs(found[#found].p.sb or {}) do
        bonuses[#bonuses + 1] = stat
      end
      found[#found].p.sb = bonuses
    end
  end
  return found
end

local function blast(p, power, label)
  -- power is what the game passes to its damage code for this blast
  if type(p) ~= "table" or not p.targets then
    return nil
  end
  local r = prof(p, {}, power, false)
  r.l = label
  r.pw = power
  r.sb = p.stat_buffs
  r.psb = p.power_stat_buffs
  return r
end

-- Takes a weapon template's name, or a projectile's name for things that aren't held like a grenade.
function grenade(name)
  local t = WT[name]
  local projectile = type(t) == "table" and t.projectile_template
  if type(projectile) ~= "table" then
    projectile = require("scripts/settings/projectile/projectile_templates")[name]
  end
  if type(projectile) ~= "table" or type(projectile.damage) ~= "table" then
    return nil
  end
  local hits = {}
  local boss
  for _, stage in ipairs({ "impact", "fuse" }) do
    local d = projectile.damage[stage]
    if type(d) == "table" then
      hits[#hits + 1] = blast(d.damage_profile, d.power_level or 500, "impact")
      local e = d.explosion_template
      if type(e) == "table" then
        local power = e.static_power_level or 500
        hits[#hits + 1] = blast(e.close_damage_profile, power, "blast, up close")
        hits[#hits + 1] = blast(e.damage_profile, power, e.close_damage_profile and "blast, further out" or "blast")
        boss = e.boss_power_level_modifier or boss
      end
    end
  end
  return { p = hits, boss = boss, name = projectile.name }
end

-- The fire an Immolation Grenade leaves behind. Each tick is random, so this keeps the average.
function fire_pool()
  local b = require("scripts/settings/buff/liquid_area_buff_templates").flame_grenade_liquid_area
  return {
    every = (b.interval[1] + b.interval[2]) / 2,
    pl = b.power_level.default,
    dur = require("scripts/settings/liquid_area/liquid_area_templates").fire_grenade.life_time,
    p = blast(b.damage_template, 500, "fire pool tick"),
  }
end

-- The Purgator Servo-Skull's flamer, up close. Hits speed: a few quick ones, then the last time in the list on repeat.
function skull_flame()
  local action = require("scripts/settings/breed/breed_actions/companion/companion_servo_skull_actions").shoot_flames
  local gas = action.flamer_gas_template
  local r = prof(gas.damage.impact.damage_profile, {}, 500, true)
  r.l = "flame"
  r.pw = 500
  return {
    p = r,
    dur = action.duration,
    range = action.max_range,
    times = gas.damage_times,
    burn = gas.dot_buff_name,
    max = gas.burn_max_stacks,
    add = gas.stacks,
    rate = gas.dot_stack_application_rate,
  }
end

-- How many seconds each blitz stays around once it's out.
function blitz_lasts()
  local projectiles = require("scripts/settings/projectile/player_projectile_templates")
  local liquids = require("scripts/settings/liquid_area/liquid_area_templates")
  local cryptic = require("scripts/settings/talent/talent_settings_cryptic")
  local sister = require("scripts/settings/talent/talent_settings_dauntless")
  local function find(t, key)
    for k, v in pairs(t) do
      if k == key and type(v) == "table" then
        return v
      end
      local found = type(v) == "table" and find(v, key)
      if found then
        return found
      end
    end
  end
  return {
    veteran_smoke_grenade = projectiles.smoke_grenade.damage.fuse.spawn_unit.unit_template_parameters.duration,
    zealot_flame_grenade = liquids.fire_grenade.life_time,
    broker_blitz_tox_grenade = liquids.broker_tox_grenade.life_time,
    adamant_shock_mine = projectiles.shock_mine.damage.fuse.fuse_time,
    cryptic_flamethrower = skull_flame().dur,
    cryptic_grenade_ability_force_field = find(cryptic, "force_field").duration,
    cryptic_force_field_duration_increase = find(cryptic, "force_field").increased_duration,
    dauntless_ability_holy_grenade = find(sister, "holy_grenade").duration,
  }
end

function bosses()
  local found = {}
  for id, breed in pairs(BR) do
    if type(breed) == "table" and breed.is_boss then
      found[#found + 1] = id
    end
  end
  table.sort(found)
  return found
end

-- What the game's own damage code gives for ticks and blasts, for the tests.
function tick_cases(grenades)
  local cases = {}
  local buffs = require("scripts/settings/buff/weapon_buff_templates")
  local profiles = require("scripts/settings/damage/damage_profile_templates")
  local armours = { "unarmored", "armored", "resistant", "berserker", "super_armor", "disgustingly_resilient" }
  local stats =
    { "damage", "burning_damage", "warp_damage", "rending_multiplier", "frag_damage", "krak_damage", "armored_damage" }
  BRD, ZONE, ST_, TBE = BR.renegade_gunner, "torso", { stag = 0 }, nil
  math.randomseed(11)

  local function run(case, p, power, kind, damage_type)
    local sb = {}
    for _, stat in ipairs(stats) do
      if math.random() < 0.4 then
        sb[stat] = 1 + math.random(1, 50) / 100
      end
    end
    TSB = math.random() < 0.4 and { rending_multiplier = 1 + math.random(1, 40) * 0.025 } or {}
    DT_ = damage_type
    local arm = math.random(1, 6)
    local lv = { current_target_settings_lerp_values = {} }
    case.v = DC.calculate(
      unpack(ARGS(p, DP.target_settings(p, 1), lv, power, false, false, nil, kind, sb, armours[arm], 1), 1, NARG)
    )
    case.sb, case.tsb, case.arm = sb, TSB, arm
    cases[#cases + 1] = case
  end

  local types = { bleed = "bleeding", flamer_assault = "burning", warp_fire = "warpfire", phosphor_burn = "burning" }
  for _, tick in ipairs(TICKS) do
    local max = buffs[tick.id].max_stacks
    for _ = 1, 40 do
      local stacks = math.random(1, max)
      local share = stacks / max
      if not tick.even then
        share = share * share * (3 - 2 * share)
      end
      run({ tick = tick.id, stacks = stacks }, profiles[tick.profile], share * 500, "buff", types[tick.id] or "toxin")
    end
  end
  for id, profile in pairs(grenades) do
    for _ = 1, 10 do
      run({ grenade = id, part = profile[1] }, profiles[profile[2]], profile[3], "explosion", nil)
    end
  end
  return cases
end

function maelstrom()
  local buffs = require("scripts/settings/buff/mutator_buff_templates")
  local pacing = require("scripts/settings/mutator/templates/mutator_modify_pacing_templates")
  return {
    cooldown = buffs.mutator_player_cooldown_reduction.stat_buffs,
    grenades = buffs.mutator_player_enhanced_grenade_abilities.stat_buffs,
    blessed = buffs.mutator_minion_nurgle_blessing_tougher.stat_buffs,
    bosses = pacing.mutator_monster_specials.init_modify_pacing.specials_monster_spawn_config.health_modifiers,
  }
end
