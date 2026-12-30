-- Reads weapons, talents, blessings and enemies through the game's own code.

WT = require("scripts/settings/equipment/weapon_templates/weapon_templates")
TW = require("scripts/extension_systems/weapon/utilities/weapon_tweak_templates")
BT = require("scripts/settings/buff/buff_templates")
DPT = require("scripts/settings/damage/damage_profile_templates")
DP = require("scripts/utilities/attack/damage_profile")
PLS = require("scripts/settings/damage/power_level_settings")
BS = require("scripts/settings/buff/buff_settings")
BR = require("scripts/settings/breed/breeds")
MDS = require("scripts/settings/difficulty/minion_difficulty_settings")
AT = require("scripts/settings/ability/archetype_talents/archetype_talents")
AR = require("scripts/settings/archetype/archetypes")
TR = require("scripts/settings/equipment/weapon_traits/weapon_trait_templates")
WS = require("scripts/utilities/attack/weakspot")
local TA = { "unarmored", "armored", "resistant", "berserker", "super_armor", "disgustingly_resilient" }
ScriptUnit = {
  has_extension = function()
    return nil
  end,
  extension = function()
    return nil
  end,
}
BLACKBOARDS = {}
ALIVE = {}
local function esc(s)
  return '"' .. s:gsub('[%c"\\]', function(c)
    return string.format("\\u%04x", c:byte())
  end) .. '"'
end
function J(v)
  local t = type(v)
  if t == "number" then
    if v ~= v or v == math.huge then
      return "9999"
    end
    return string.format("%.5g", v)
  elseif t == "boolean" then
    return tostring(v)
  elseif t == "string" then
    return esc(v)
  elseif t ~= "table" or rawget(v, "__stub") then
    return "null"
  end
  if #v > 0 then
    local r = {}
    for i = 1, #v do
      r[i] = J(v[i])
    end
    return "[" .. table.concat(r, ",") .. "]"
  end
  local r = {}
  for k, x in pairs(v) do
    r[#r + 1] = esc(tostring(k)) .. ":" .. J(x)
  end
  return "{" .. table.concat(r, ",") .. "}"
end
local function isn(x)
  return type(x) == "number" and x or nil
end
local STAGGER = require("scripts/settings/damage/stagger_settings")

-- What an attack does to an enemy's balance, apart from its strength.
local function stagger_rules(p, lv)
  local function rolled(field)
    if type(p[field]) ~= "table" then
      return p[field]
    end
    return DP.lerp_damage_profile_entry(p[field], DP.lerp_value_from_path(lv, field))
  end
  return {
    kind = p.stagger_category,
    always = p.stagger_override,
    push = p.is_push and true or nil,
    pierces = p.ignore_stagger_reduction and true or nil,
    carry = rolled("accumulative_stagger_strength_multiplier"),
    extraTime = rolled("stagger_duration_modifier"),
    optIn = p.opt_in_stagger_duration_multiplier and true or nil,
    resist = isn(p.stagger_resistance_modifier),
    resistHead = isn(p.weakspot_stagger_resistance_modifier),
    never = p.no_stagger_breed_tags,
    longer = isn(p.duration_scale_bonus),
    shield = isn(p.shield_multiplier),
    throughShield = p.ignore_shield and true or nil,
  }
end

local BREED_ACTIONS = require("scripts/settings/breed/breed_actions")

-- Enemies are harder to stagger in the middle of some attacks. This is the hardest it gets, for each kind of stagger.
local function balance_mid_attack(id)
  local hardest = {}
  local function raise(kind, reduction)
    hardest[kind] = math.max(hardest[kind] or 0, reduction)
  end
  for name, action in pairs(BREED_ACTIONS[id] or {}) do
    if type(action) == "table" and (name:find("attack") or name:find("shoot")) then
      for kind, reduction in pairs(action.stagger_type_reduction or {}) do
        raise(kind, reduction)
      end
      if action.stagger_reduction then
        raise("any", action.stagger_reduction)
      end
    end
  end
  return next(hardest) and hardest or nil
end

-- How easily an enemy loses its balance.
local function balance(b)
  local thresholds = {}
  for kind, default in pairs(STAGGER.default_stagger_thresholds) do
    thresholds[kind] = b.stagger_thresholds and b.stagger_thresholds[kind] or default
  end
  return {
    at = thresholds,
    lasts = b.stagger_durations,
    resist = b.stagger_resistance,
    melee = b.stagger_reduction,
    ranged = b.stagger_reduction_ranged,
    head = b.weakspot_stagger_reduction,
    carry = b.ignore_stagger_accumulation and 0 or b.accumulative_stagger_multiplier,
    carryHead = b.only_accumulate_stagger_on_weakspot and true or nil,
    tougher = b.reverse_stagger_count and true or nil,
    pushed = b.always_stagger_on_melee_push and true or nil,
    decay = b.stagger_pool_decay_time,
    delay = b.stagger_pool_decay_delay,
    midAttack = balance_mid_attack(b.name),
    immune = b.stagger_immune_times,
  }
end

-- one attack profile, resolved at the given stat rolls
-- Some guns pierce armour better the more charged the shot is. That's only for damage, not stagger.
-- ranged is true for shots, or "near" for blasts and shouts that get weaker with distance, which keeps their full strength.
function prof(p, lv, pl, ranged, charge)
  lv = lv or {}
  pl = pl or 500
  local o = {
    n = p.name,
    t = {},
    st = p.melee_attack_strength,
    sp = p.weapon_special and true or nil,
    bb = isn(p.backstab_bonus),
    ncf = p.no_finesse_boost and true or nil,
    ncc = p.no_crit_boost and true or nil,
    car = p.count_as_ranged_attack and true or nil,
    ih = p.ignore_hitzone_multiplier and true or p.ignore_hitzone_multipliers_breed_tags or nil,
  }
  o.sg = stagger_rules(p, lv)
  local tg = p.targets or {}
  -- The last one has to be the default target, because it stands in for every enemy after it.
  local listed = #tg
  for i in pairs(lv.targets or {}) do
    listed = math.max(listed, isn(i) or 0)
  end
  local n = math.max(listed + 1, 4)
  for i = 1, n do
    local ts = DP.target_settings(p, i)
    if not ts then
      break
    end
    local tl = lv.targets
    lv.current_target_settings_lerp_values = tl and (tl[i] or tl.default_target) or {}
    local e = { a = {}, c = {} }
    local plm = 1
    if ts.power_level_multiplier then
      plm = DP.lerp_damage_profile_entry(
        ts.power_level_multiplier,
        DP.lerp_value_from_path(lv, "targets", 1, "power_level_multiplier")
      )
    end
    local function D(d)
      return (DP.power_distribution_from_power_level(pl * plm, "attack", p, ts, false, d, "unarmored", lv)) / 10000 * 20
    end
    if ranged then
      e.d = D(0)
      if ranged ~= "near" then
        e.f = D(1)
        e.af = {}
        e.cf = {}
      end
    else
      e.d = D(nil)
    end
    local function impact(d)
      return DP.power_distribution_from_power_level(pl * plm, "impact", p, ts, false, d, "unarmored", lv) / 10000 * 20
    end
    e.i = impact(ranged and 0 or nil)
    e.ia = {}
    e.ic = {}
    for j, a in ipairs(TA) do
      e.ia[j] = DP.armor_damage_modifier("impact", p, ts, lv, a, false, ranged and 0 or nil)
      e.ic[j] = DP.armor_damage_modifier("impact", p, ts, lv, a, true, ranged and 0 or nil)
    end
    for j, a in ipairs(TA) do
      e.a[j] = DP.armor_damage_modifier("attack", p, ts, lv, a, false, ranged and 0 or nil, false, charge)
      e.c[j] = DP.armor_damage_modifier("attack", p, ts, lv, a, true, ranged and 0 or nil, false, charge)
      if e.af then
        e.af[j] = DP.armor_damage_modifier("attack", p, ts, lv, a, false, 1, false, charge)
        e.cf[j] = DP.armor_damage_modifier("attack", p, ts, lv, a, true, 1, false, charge)
      end
    end
    e.fb = {}
    e.fn = {}
    for j, a in ipairs(TA) do
      e.fb[j] = (ts.finesse_boost and ts.finesse_boost[a]) or PLS.default_finesse_boost_amount[a]
      e.fn[j] = (ts.finesse_boost_no_base_damage and ts.finesse_boost_no_base_damage[a])
        or PLS.default_finesse_boost_no_base_damage_amount[a]
    end
    e.cb = ts.crit_boost or p.crit_boost or PLS.default_crit_boost_amount
    e.cv = ts.boost_curve or PLS.boost_curves.default
    local ok, m = pcall(DP.boost_curve_multiplier, ts, "boost_curve_multiplier_finesse", lv)
    e.cm = ok and m or 0.5
    o.t[i] = e
  end
  local ok, hm = pcall(DP.max_hit_mass, p, pl, nil, lv, false, nil, "melee")
  o.hm = ok and hm or nil
  return o
end
-- Quick plasma shots go off before the charge is full. Returns how charged each such shot is, by action name.
function part_charged_shots(actions, charge_templates)
  local levels = {}
  for _, a in pairs(actions) do
    local charge = a.charge_template and charge_templates[a.charge_template]
    if charge and charge.fully_charged_charge_level and charge.charge_duration then
      local shot = (a.allowed_chain_actions or {}).charged_enough
      if shot then
        levels[shot.action_name] = charge.fully_charged_charge_level
      end
    end
  end
  return levels
end

local TICKS_PER_SECOND = 52
-- Heat from each shot and charge, for guns you have to vent.
local function add_heat(x, a, charge, charge_level)
  if a.kind == "overload_charge" then
    local top = charge.fully_charged_charge_level or 1
    local start = charge.min_charge or 0
    x.cd = charge.charge_duration * (top - start) / (1 - start)
    -- The game notices a full charge one clock tick late, and the gun keeps heating until then.
    local noticed_after = (math.ceil(x.cd * TICKS_PER_SECOND) + 1) / TICKS_PER_SECOND
    x.heat = charge.overheat_percent * math.min(noticed_after / charge.charge_duration, 1)
    x.hold = top == 1 and charge.full_charge_overheat_percent or nil
  elseif a.kind == "shoot_hit_scan" then
    x.heat = charge.overheat_percent * charge_level
  end
end

-- How a gun cools off, and what venting does to you.
local function cooling(t)
  local o = t.overheat_configuration
  local vents = false
  for _, a in pairs(t.actions) do
    vents = vents or a.kind == "vent_overheat"
  end
  if not o or not vents then
    return nil
  end
  local burn = o.vent_damage_profile
  local function damage(power)
    return prof(burn, nil, power).t[1].d
  end
  return {
    time = o.vent_duration,
    every = o.vent_interval,
    safe = o.thresholds.low,
    weakest = damage(o.vent_power_level[1]),
    strongest = damage(o.vent_power_level[2]),
    tm = burn.toughness_multiplier,
    reload = t.reload_template[t.reload_template.states[1]].functionality.clear_overheat,
  }
end

-- Some shots explode inside the enemy they hit. Returns each blast with its label, and the armours that set it off.
local function blasts_inside_enemy(damage)
  local impact, found = damage.impact, {}
  local when_stopped = impact.hitmass_consumed_explosion
  if when_stopped then
    found[1] = { label = "blast", template = when_stopped.stop_explosion_template }
    found[2] = { label = "blast on a kill", template = when_stopped.kill_explosion_template }
  end
  local by_armour, armours, template = impact.armor_explosion, {}, nil
  for i, armour in ipairs(by_armour and TA or {}) do
    if by_armour[armour] then
      template = by_armour[armour]
      armours[#armours + 1] = i - 1
    end
  end
  if template then
    found[#found + 1] = { label = "blast", template = template, armours = armours }
  end
  return found
end

-- Weapon specials that only power up the next swing. The others stay on until you turn them off.
-- The state the game checks before it allows an attack: standing still, everything ready, special on or off.
local function standing_ready(special_on)
  return {
    inventory_slot_component = { special_active = special_on, num_special_charges = 100, max_num_special_charges = 100 },
    movement_state_component = { method = "idle" },
    weapon_action_component = { special_active_at_start = special_on, current_action_name = "none", time_scale = 1 },
    unit_data_extension = {
      archetype = function()
        return { name = "veteran" }
      end,
    },
    weapon_extension = { last_sweep_action_t = -100 },
    ability_extension = {
      has_enough_ability_resource = function()
        return true
      end,
    },
    buff_extension = {
      has_buff_using_buff_template = function()
        return false
      end,
    },
  }
end

UNSURE_FOLLOW_UPS = {}
-- What an input leads to. When there's a list, the game takes the first one that's allowed.
local function follow_up(options, actions, special_on)
  if options.action_name then
    return options
  end
  for _, option in ipairs(options) do
    local target = actions[option.action_name]
    local allowed = target and target.action_condition_func
    if not allowed then
      return option
    end
    local ok, answer = pcall(allowed, target, standing_ready(special_on), nil, 0, 0)
    if not ok then
      UNSURE_FOLLOW_UPS[#UNSURE_FOLLOW_UPS + 1] = option.action_name .. ": " .. tostring(answer)
    elseif answer then
      return option
    end
  end
end

-- Specials you can switch on again before every swing, with nothing to wait for.
local REPOWERABLE_SPECIALS = {
  WeaponSpecialDeactivateAfterNumActivations = true,
  WeaponSpecialExplodeOnImpact = true,
  WeaponSpecialSelfDisorientation = true,
  WeaponSpecialShovels = true,
  WeaponSpecialWarpChargedAttacks = true,
}

-- Seconds you can't act after a powered Thunder Hammer hit.
local function self_stun(action, weapon)
  if weapon.weapon_special_class ~= "WeaponSpecialSelfDisorientation" then
    return nil
  end
  local kind = action.disorientation_type or weapon.weapon_special_tweak_data.disorientation_type
  return kind
    and require("scripts/settings/damage/disorientation_settings").disorientation_templates[kind].stun.stun_duration
end

ONE_SWING_SPECIALS = {
  WeaponSpecialDeactivateAfterNumActivations = true,
  WeaponSpecialExplodeOnImpact = true,
  WeaponSpecialExplodeOnImpactCooldown = true,
  WeaponSpecialSelfDisorientation = true,
  WeaponSpecialShovels = true,
  WeaponSpecialWarpChargedAttacks = true,
}

ERR = {}
function weapon(name, roll, dump)
  local W = weapon0(name, roll, dump)
  if W and cardof then
    local ok, c = pcall(cardof, name, roll, dump)
    if ok then
      W.card = c.p
    else
      ERR[name .. "#card"] = c
    end
  end
  return W
end
function weapon0(name, roll, dump)
  local t = WT[name]
  if type(t) ~= "table" or not t.actions then
    return nil
  end
  local bs = {}
  for k in pairs(t.base_stats or {}) do
    bs[#bs + 1] = { name = k, value = (dump and t.base_stats[k].display_name == dump) and 0.6 or roll }
  end
  local ok, tw = pcall(TW.calculate_lerp_values, t, bs, {}, {}, {})
  if not ok then
    ERR[name] = tw
    tw = { damage = {}, explosion = {} }
  end
  local okc, cr = pcall(TW.create, tw, t)
  if not okc then
    ERR[name .. "#create"] = cr
    cr = {}
  end
  local W = { acts = {}, ch = {}, stats = {} }
  for _, a in pairs(t.actions) do
    if a.parry_block then
      W.bu = "parry"
    elseif (a.block_unblockable or a.block_goes_brrr) and W.bu ~= "parry" then
      W.bu = "shield"
    end
  end
  for k, v in pairs(t.base_stats or {}) do
    W.stats[#W.stats + 1] = { k = v.display_name, n = PYLOC(v.display_name or "") or v.display_name }
  end
  table.sort(W.stats, function(a, b)
    return tostring(a.n) .. tostring(a.k) < tostring(b.n) .. tostring(b.k)
  end)
  local function H(a)
    local h = cr.weapon_handling and a.weapon_handling_template and cr.weapon_handling[a.weapon_handling_template]
    return h or {}
  end
  local function lerpfor(an, p)
    local d = tw.damage and tw.damage[an]
    return d and (d[p.name] or d) or {}
  end
  local part_charged = part_charged_shots(t.actions, cr.charge or {})
  W.vents = cooling(t)
  W.oneSwing = ONE_SWING_SPECIALS[t.weapon_special_class]
  W.repower = REPOWERABLE_SPECIALS[t.weapon_special_class]
  W.staysOn = t.weapon_special_class == "WeaponSpecialActivateToggle" or nil
  local special = t.weapon_special_tweak_data or {}
  if t.weapon_special_class == "WeaponSpecialExplodeOnImpactCooldown" then
    W.specialCooldown = special.cooldown + special.active_duration
  end
  -- Charges the special spends, and how they come back (weapon_special_cooldown_charges.lua): one every cooldown,
  -- starting cooldown + active_duration after the last one was spent.
  if t.weapon_special_class == "WeaponSpecialCooldownCharges" then
    -- gap: each special swing's start condition also wants this long since the last one started. It sits inside a Lua
    -- function, so it's copied by hand from powersword_p3_m1.lua (last_sweep_action_t + 0.55), the only weapon like this.
    W.charges = { most = special.max_num_charges, use = special.num_charges_to_consume_on_activation, every = special.cooldown, wait = special.active_duration, gap = 0.55 }
  end
  -- Force Greatsword wind slash: kills add charges; the special spends them all on one slash down a long, thin cone
  -- that hits everything in it. More charges, stronger slash (force_sword_2h_p1_buff_templates.lua).
  local slash = special.slash_settings
  if slash then
    W.slash = { range = slash.range, cone = slash.dot_check, most = special.max_charges, drain = special.charge_remove_time, levels = {} }
    for _, th in ipairs(special.thresholds) do
      local p = slash.levels[th.name].damage_profile
      W.slash.levels[#W.slash.levels + 1] = { at = th.threshold, full = p.ranges.min, p = prof(p, {}, slash.power_level or 500, "near") }
    end
  end
  for an, a in pairs(t.actions) do
    local charge_level = part_charged[an] or 1
    local x = { k = a.kind, p = {}, si = type(a.start_input) == "string" and a.start_input or nil }
    local h = H(a)
    x.ts = isn(h.time_scale) or 1
    x.tt = isn(a.total_time)
    if type(h.critical_strike) == "table" then
      x.cc = isn(h.critical_strike.chance_modifier)
    end
    if type(h.fire_rate) == "table" then
      x.fr = isn(h.fire_rate.auto_fire_time)
        or (type(h.fire_rate.auto_fire_time) == "table" and isn(h.fire_rate.auto_fire_time[#h.fire_rate.auto_fire_time]))
        or nil
      x.fd = isn(h.fire_rate.fire_delay)
      x.ms = isn(h.fire_rate.max_shots)
    end
    x.cost = a.activate_special and isn(a.ability_resource_cost) or nil
    x.ammo = isn(a.ammunition_usage)
    if a.ammunition_usage_min and a.ammunition_usage_max then
      x.ammo =
        math.floor(a.ammunition_usage_min + (a.ammunition_usage_max - a.ammunition_usage_min) * charge_level + 0.5)
    end
    local ct = cr.charge and a.charge_template and cr.charge[a.charge_template]
    if ct and tostring(a.kind):find("charge") then
      x.cd = isn(ct.charge_duration)
    end
    if a.kind == "charge" then
      x.cd = isn(a.total_time)
    end
    if ct and name:find("^forcestaff") then
      x.peril = isn(ct.warp_charge_percent) -- per cast, or for charging all the way up
    end
    if ct and W.vents then
      add_heat(x, a, ct, charge_level)
    end
    x.ds = isn(a.damage_window_start)
    x.de = isn(a.damage_window_end)
    x.mh = isn(a.minimum_hold_time) -- how long a block (or other held action) lasts at least once started
    local function add(lbl, p, extra, ranged, pl)
      if type(p) ~= "table" or not p.targets then
        return
      end
      local ok, r = pcall(prof, p, lerpfor(an, p), (pl or a.power_level or 500) * charge_level, ranged, charge_level)
      if not ok then
        ERR[an .. ":" .. tostring(p.name)] = r
        return
      end
      r.l = lbl
      for k, v in pairs(extra or {}) do
        r[k] = v
      end
      x.p[#x.p + 1] = r
    end
    local function add_edge(lbl, blast, extra)
      add(lbl, blast.damage_profile, extra, blast.damage_falloff and "near")
    end
    if a.kind == "push" then
      add("push", a.inner_damage_profile)
    else
      local shout = a.kind == "weapon_shout" and a.damage_profile
      add("hit", a.damage_profile, nil, shout and shout.ranges and "near")
    end
    add("powered", a.damage_profile_special_active)
    -- Some weapons hit harder with the hit that stops the swing.
    local normal, powered = a.damage_profile, a.damage_profile_special_active
    local stop, powered_stop = a.damage_profile_on_abort, a.damage_profile_special_active_on_abort
    if stop and stop ~= normal then
      add("stopping hit", stop)
    end
    if powered_stop and powered_stop ~= powered then
      add("powered stopping hit", powered_stop)
      x.stopsOn = a.force_abort_breed_tags_special_active
    end
    local blast = (a.weapon_special_tweak_data or special).explosion_template
    if a.damage_profile_special_active and blast then
      add("power blast", blast.close_damage_profile, nil, nil, blast.static_power_level)
    end
    x.stun = a.damage_profile_special_active and self_stun(a, t)
    -- Blitzes use the same kind of action but have no burst, so only the staff matches this.
    if a.kind == "chain_lightning" and a.damage_profile and a.stop_time then
      local small_hits = BT[a.target_buff]
      add("spark", small_hits.interval_attack_damage_profile)
      x.lightning = {
        lasts = a.stop_time[#a.stop_time],
        every = (small_hits.interval[1] + small_hits.interval[2]) / 2,
        jumps = a.chain_settings.max_jumps,
        rolls = {},
      }
      -- The game rolls each target's damage between two limits, so this keeps the middle.
      for i, roll in ipairs(a.damage_profile.random_damage) do
        x.lightning.rolls[i] = (roll.min + roll.max) / 2
      end
    end
    for _, k in ipairs({ "hit_stickyness_settings", "hit_stickyness_settings_special_active" }) do
      local s = a[k]
      if type(s) == "table" and type(s.damage) == "table" then
        add(
          k:find("special") and "rev tick" or "stick tick",
          s.damage.damage_profile,
          { cnt = isn(s.damage.instances), dur = isn(s.duration), always = s.always_sticky or nil },
          nil,
          PLS.default_power_level
        )
        add(k:find("special") and "rev finish" or "stick finish", s.damage.last_damage_profile, nil, nil, PLS.default_power_level)
      end
    end
    local fcs = {}
    if a.fire_configuration then
      fcs[1] = a.fire_configuration
    end
    for _, f in ipairs(type(a.fire_configurations) == "table" and a.fire_configurations or {}) do
      fcs[#fcs + 1] = f
    end
    for _, f in ipairs(fcs) do
      local function dmg(lbl, h)
        if type(h) ~= "table" or type(h.damage) ~= "table" then
          return
        end
        local im = h.damage.impact
        if type(im) == "table" then
          add(lbl, im.damage_profile, { pel = isn(h.num_pellets) }, true, isn(h.power_level))
          local ex = im.explosion_template
          if type(ex) == "table" then
            add(lbl .. " blast", ex.close_damage_profile)
            add_edge(lbl .. " blast edge", ex)
          end
        end
        for _, blast in ipairs(type(im) == "table" and blasts_inside_enemy(h.damage) or {}) do
          local extra = { armours = blast.armours, arm = h.damage.explosion_arming_distance }
          local close, edge = blast.template.close_damage_profile, blast.template.damage_profile
          -- Some bolts only have a harmless puff when they stop in someone.
          if prof(close).t[1].d > 0 then
            add(lbl .. " " .. blast.label, close, extra)
            if edge ~= close then
              add_edge(lbl .. " " .. blast.label .. " edge", blast.template, extra)
            end
          end
        end
        local pe = h.damage.penetration
        if type(pe) == "table" and type(pe.exit_explosion_template) == "table" then
          add_edge(lbl .. " exit blast", pe.exit_explosion_template)
        end
      end
      dmg("shot", f.hit_scan_template)
      if a.kind == "shoot_pellets" then
        dmg("shot", f.shotshell)
        dmg("special shell", f.shotshell_special)
      end
      if type(f.projectile) == "table" then
        local pd = f.projectile.damage
        if type(pd) == "table" then
          if type(pd.impact) == "table" then
            add("projectile", pd.impact.damage_profile, nil, nil, isn(pd.impact.power_level))
            if type(pd.impact.explosion_template) == "table" then
              add("blast", pd.impact.explosion_template.close_damage_profile)
              add_edge("blast edge", pd.impact.explosion_template)
            end
          end
          if type(pd.fuse) == "table" and type(pd.fuse.explosion_template) == "table" then
            add("blast", pd.fuse.explosion_template.close_damage_profile)
            add_edge("blast edge", pd.fuse.explosion_template)
          end
        end
      end
      if type(f.beam_template) == "table" and type(f.beam_template.damage) == "table" then
        add("beam", f.beam_template.damage.impact.damage_profile, nil, true)
      end
      -- One action only works while the special is on, so it always gets the stronger flame and costs more ammo.
      local special_flame = an:find("_special$") and f.flamer_gas_template_special
      local flame = special_flame or f.flamer_gas_template
      if special_flame then
        x.ammo = isn(a.ammunition_usage_special)
      end
      if type(flame) == "table" and type(flame.damage) == "table" and type(flame.damage.impact) == "table" then
        add("flame", flame.damage.impact.damage_profile, nil, true)
      end
    end
    -- What the gun fires instead while its special is on.
    local second_mode = a.fire_special_configuration and a.fire_special_configuration.hit_scan_template
    if second_mode then
      add("special shot", second_mode.damage.impact.damage_profile, nil, true, second_mode.power_level)
    end
    if type(a.projectile_template) == "table" and a.kind == "spawn_projectile" and not an:find("grenade_ability") then
      local pd = a.projectile_template.damage
      if pd and pd.impact then
        add("projectile", pd.impact.damage_profile)
        local e = pd.impact.explosion_template
        if type(e) == "table" then
          add("blast", e.close_damage_profile)
          add_edge("blast edge", e)
        end
      end
    end
    if a.kind == "weapon_throw" then
      add("throw", a.projectile_template.damage.impact.damage_profile, nil, true)
      x.ds = a.fire_time
    end
    x.burnStacks = isn(a.additional_stacks_on_proc)
    if type(a.explosion_template) == "table" and a.kind ~= "overload_explosion" then
      add("blast", a.explosion_template.close_damage_profile)
      add_edge("blast edge", a.explosion_template)
    end
    -- Where each input leads, and (in x.on) what's different while the special is on.
    x.c = {}
    for input, options in pairs(a.allowed_chain_actions or {}) do
      if type(options) == "table" then
        local off = follow_up(options, t.actions, false)
        local on = follow_up(options, t.actions, true)
        if off then
          x.c[input] = { off.action_name, isn(off.chain_time) or 0 }
        end
        if on and on ~= off then
          x.on = x.on or {}
          x.on[input] = { on.action_name, isn(on.chain_time) or 0 }
        end
      end
    end
    if a.toggle_special_on_during_sweep then
      x.turns = "on"
    elseif a.toggle_special_off_during_sweep then
      x.turns = "off"
    end
    -- Swings that use up a special charge as they start (the Mechanicus Power Sword's special swings).
    if a.activate_special_during_sweep and t.weapon_special_class == "WeaponSpecialCooldownCharges" then
      x.spends = true
    end
    W.acts[an] = x
  end
  local function first(tbl)
    if type(tbl) ~= "table" then
      return
    end
    return tbl
  end
  local am = cr.ammo and cr.ammo[t.ammo_template]
  if am then
    local cl = am.ammunition_clips or am.ammunition_clip
    if type(cl) == "table" then
      local s = 0
      for _, v in pairs(cl) do
        v = isn(v) or 0
        s = s + (am.force_even_numbers and math.round_to_closest_multiple(v, 2) or v)
      end
      cl = s
    end
    local rs = am.ammunition_reserve
    if type(rs) == "table" then
      rs = rs[1]
    end
    W.clip = isn(cl)
    W.res = isn(rs)
  end
  -- How long you have to hold the button for a heavy.
  local heavy = (t.action_inputs or {}).heavy_attack
  W.hold = heavy and isn(heavy.input_sequence[1].duration)
  local dg = cr.dodge and cr.dodge[t.dodge_template]
  if dg then
    W.dodge = { isn(dg.diminishing_return_start), isn(dg.distance_scale), isn(dg.diminishing_return_limit) }
  end
  local st = cr.stamina and cr.stamina[t.stamina_template]
  if st then
    W.stam = isn(st.stamina_modifier)
    W.sprint = isn(st.sprint_cost_per_second)
    W.push = isn(st.push_cost)
  end
  for _, a in pairs(t.actions) do
    if type(a.kind) == "string" and a.kind:find("vent_warp_charge") then
      W.vent = true
    end
  end
  local wg = cr.warp_charge and cr.warp_charge[t.warp_charge_template]
  if wg then
    W.wc = {
      vd = isn(wg.vent_duration_modifier),
      ad = isn(wg.auto_vent_duration_modifier),
      dl = isn(wg.auto_vent_delay_modifier),
    }
  end
  local tg = cr.toughness and cr.toughness[t.toughness_template]
  if tg then
    W.tr = isn(tg.regeneration_speed_modifier and tg.regeneration_speed_modifier.still)
    W.td = isn(tg.regeneration_delay_modifier)
  end
  do
    local seen, I = {}, {}
    local function deb(id, mx, how)
      local b = BT[id]
      if type(b) ~= "table" or type(b.stat_buffs) ~= "table" or seen[id] then
        return
      end
      seen[id] = true
      for s, v in pairs(b.stat_buffs) do
        if s == "rending_multiplier" or s:find("^damage_taken") then
          I[#I + 1] = {
            s = s,
            v = (s == "rending_multiplier") and v or v,
            m = math.min(mx or 99, b.max_stacks_cap or b.max_stacks or 1),
            d = isn(b.duration),
            how = how,
            b = id,
            ty = BS.stat_buff_types and BS.stat_buff_types[s] or nil,
          }
        end
      end
    end
    local HOW = {
      phosphor_rending_on_ranged = "any shot that hits",
      combatsword_p2_weapon_special_debuff = "special attack hits",
      ogryn_pick_axe_weapon_special_debuff = "special attack hits",
    }
    for _, n in ipairs(t.buffs and t.buffs.on_equip or {}) do
      local darts = BT[n]
      if type(darts) == "table" and rawget(darts, "special_disabled_hit_debuffs") then
        W.poison = {
          tick = darts.special_disabled_hit_debuffs[1],
          stacks = darts.number_of_dots,
          specialStacks = darts.number_of_dots_special,
          critStacks = darts.extra_dots_crit,
          weakspotStacks = darts.extra_dots_weakspots,
        }
        -- With the special on, a poisoned enemy can also blow up when it dies.
        local on_death = BT[darts.special_enabled_hit_debuffs[2]]
        local blast = type(on_death) == "table" and rawget(on_death, "explosion_template")
        local profile = blast and blast.close_damage_profile
        if profile then
          W.poison.deathBlast = {
            close = prof(profile, {}, blast.static_power_level),
            edge = prof(blast.damage_profile, {}, blast.static_power_level, true),
          }
        end
      end
      local b = BT[n]
      -- The mace burns more the more charge it holds.
      local per_charge = type(b) == "table" and rawget(b, "modifier_per_charge")
      if per_charge then
        W.charge = {
          tick = b.target_buff_data.internal_buff_name,
          most = b.target_buff_data.max_stacks,
          stacks = math.floor(special.max_charges * per_charge),
          full = special.max_charges,
          perHit = special.hit_num_charges_to_add,
        }
      end
      if type(b) == "table" then
        local d = b.target_buff_data
        if d and d.internal_buff_name then
          deb(d.internal_buff_name, d.max_stacks, HOW[n] or "hits")
        end
        for _, x in ipairs(b.special_enabled_hit_debuffs or {}) do
          deb(x, nil, "hits with the special on")
        end
      end
    end
    for _, a in pairs(t.actions) do
      local f = type(a) == "table" and a.fire_configuration
      local h = type(f) == "table" and f.shotshell_special
      local i = type(h) == "table" and h.damage and h.damage.impact
      if i and i.buff_to_add then
        deb(i.buff_to_add, i.max_stacks, "special shell hits")
      end
    end
    if #I > 0 then
      W.inb = I
    end
    -- A special that blesses the weapon gives you these for a while.
    for _, action in pairs(t.actions) do
      local blessing = type(action.buff_to_add) == "string" and BT[action.buff_to_add]
      if blessing and blessing.conditional_stat_buffs then
        W.blessed = {}
        for stat, value in pairs(blessing.conditional_stat_buffs) do
          local kind = BS.stat_buff_types and BS.stat_buff_types[stat]
          W.blessed[#W.blessed + 1] = { s = stat, v = value, b = action.buff_to_add, ty = kind, k = "cond" }
        end
        table.sort(W.blessed, function(a, b)
          return a.s < b.s
        end)
      end
    end
    -- Bonuses built into the weapon that come and go: holding a charged attack, right after a block, special charges.
    local O = {}
    local function own(id, stats, steps, kind, how)
      for stat, value in pairs(stats) do
        O[#O + 1] = {
          b = id,
          s = stat,
          v = value,
          m = steps,
          k = kind,
          how = how,
          ty = BS.stat_buff_types and BS.stat_buff_types[stat] or nil,
        }
      end
    end
    -- Once a windup has gone past its latest chain time, it adds a step every proc_time_interval (0.25 s if not set).
    local every = 0.25
    for _, a in pairs(t.actions) do
      if type(a) == "table" and a.kind == "windup" and type(a.proc_time_interval) == "number" then
        every = math.min(every, a.proc_time_interval)
      end
    end
    for _, n in ipairs(t.buffs and t.buffs.on_equip or {}) do
      local b = BT[n]
      local child = type(b) == "table" and type(b.child_buff_template) == "string" and BT[b.child_buff_template]
      if child and n:find("windup") and type(child.conditional_stat_buffs) == "table" then
        -- The parent always keeps one child stack, which stack_offset = -1 cancels, so a full charge is max_stacks steps.
        local held
        if n:find("sprint") then
          held = "a Heavy started while sprinting"
        elseif n:find("special") then
          held = "a Heavy with the special on"
        else
          held = "a charged attack"
        end
        local how = string.format("holding %s after it's ready, a step every %s s", held, every)
        own(n, child.conditional_stat_buffs, child.max_stacks, "stack", how)
      elseif type(b) == "table" and n:find("on_block") and type(b.proc_stat_buffs) == "table" then
        own(n, b.proc_stat_buffs, 1, "proc", string.format("for %s s after you block", b.active_duration))
      elseif type(b) == "table" and type(rawget(b, "melee_power_level_modifier_per_charge")) == "number" then
        local per = { melee_power_level_modifier = b.melee_power_level_modifier_per_charge }
        own(n, per, special.max_charges or 1, "stack", "each special charge you hold")
        O[#O].perCharge = true
      elseif n == "power_maul_shock_hit" then
        -- A hit that staggers at full damage puts shock_effect on the enemy: the electrocuted keyword, nothing else.
        local how = string.format("hits that stagger at full damage electrocute for %s s", BT.shock_effect.duration)
        own(n, { electrocutes = 1 }, 1, "cond", how)
        O[#O].ty = "value"
      elseif n == "powermaul_always_shock_hit" then
        local shock = BT[b.target_buff_data.internal_buff_name]
        own(n, { electrocutes = 1 }, 1, "cond", string.format("every melee hit electrocutes for %s s", shock.duration))
        O[#O].ty = "value"
      elseif type(b) == "table" and type(b.conditional_stat_buffs) == "table" and n:find("electrocuted") then
        own(n, b.conditional_stat_buffs, 1, "cond", "during its swings")
      elseif type(b) == "table" and n:find("shield_plant") and type(b.conditional_stat_buffs) == "table" then
        own(n, b.conditional_stat_buffs, 1, "cond", "with the shield planted (special on)")
      end
    end
    -- A special shell whose debuff carries the electrocuted keyword (the Exterminator Mk III's stun shell).
    for _, a in pairs(t.actions) do
      local f = type(a) == "table" and a.fire_configuration
      local h = type(f) == "table" and f.shotshell_special
      local i = type(h) == "table" and h.damage and h.damage.impact
      local d = i and type(i.buff_to_add) == "string" and BT[i.buff_to_add]
      if type(d) == "table" and not seen[i.buff_to_add .. "_own"] then
        for _, keyword in ipairs(d.keywords or {}) do
          if keyword == "electrocuted" then
            seen[i.buff_to_add .. "_own"] = true
            own(i.buff_to_add, { electrocutes = 1 }, 1, "cond", string.format("special shell hits electrocute for %s s", d.duration))
            O[#O].ty = "value"
          end
        end
      end
    end
    if #O > 0 then
      table.sort(O, function(a, b)
        return a.b .. a.s < b.b .. b.s
      end)
      W.own = O
    end
  end
  local rl = t.reload_template
  if type(rl) == "table" and type(rl.states) == "table" and rl[rl.states[1]] then
    local f = rl[rl.states[1]].functionality
    W.rl = isn(f and f.refill_ammunition) or isn(f and f.clear_overheat)
  end
  for an, a in pairs(t.actions) do
    if a.kind == "reload_shotgun" and type(a.reload_settings) == "table" then
      W.acts[an].rf = { isn(a.reload_settings.refill_amount), isn(a.reload_settings.refill_at_time) }
    end
  end
  for _, k in ipairs(t.keywords or {}) do
    W.kw = (W.kw and W.kw .. " " or "") .. tostring(k)
  end
  return W
end
local FIELDS = {
  stat_buffs = "on",
  conditional_stat_buffs = "cond",
  proc_stat_buffs = "proc",
  lerped_stat_buffs = "scale",
  stepped_stat_buffs = "scale",
  conditional_lerped_stat_buffs = "scale",
  off_cooldown_stat_buffs = "cond",
  meta_stat_buffs = "scale",
}
FNAME = {}
for _, m in ipairs({
  "scripts/settings/buff/helper_functions/check_proc_functions",
  "scripts/settings/buff/helper_functions/conditional_functions",
}) do
  local ok, T = pcall(require, m)
  if ok and type(T) == "table" then
    for k, f in pairs(T) do
      if type(f) == "function" then
        FNAME[f] = k
      end
    end
  else
    ERR["hid:" .. m] = "missing"
  end
end
STEPERR = {}
function buff(name, ov, lab)
  local b = BT[name]
  if type(b) ~= "table" then
    return {}
  end
  local r = {}
  -- same rule as Buff._calculate_stat_buffs: a blessing's rank replaces the value of a stat the effect already has; it never adds a second one
  local function get(k)
    if ov and ov[k] ~= nil then
      return ov[k]
    end
    return rawget(b, k)
  end
  local ovs = ov and type(ov.stat_buffs) == "table" and ov.stat_buffs or {}
  local child = rawget(b, "child_buff_template")
  if child and not BT[child] then
    child = nil
  end
  local ms = isn(get("max_stacks"))
  if type(b.min_max_step_func) == "function" then
    local ok, _, mx = pcall(b.min_max_step_func, {}, { template = b, template_override_data = ov })
    if ok and isn(mx) then
      ms = mx
    else
      STEPERR[name] = tostring(_):sub(1, 120)
    end
  end -- builds up with heat, ammo, peril and so on
  local held = FNAME and FNAME[b.conditional_stat_buffs_func] == "is_item_slot_wielded" -- "while holding this weapon" is always true for that weapon
  for f, kind in pairs(FIELDS) do
    if f == "conditional_stat_buffs" and held then
      kind = "on"
    end
    local sb
    if f == "stat_buffs" then
      sb = rawget(b, f)
    else
      sb = get(f)
    end
    if type(sb) == "table" then
      if f == "stepped_stat_buffs" then
        sb = sb[#sb] or sb
      end
      for s, v in pairs(sb) do
        if type(v) == "table" then
          -- A curio's main stat rolls between min and max, and the best curio has it at 80%, like a maxed weapon's
          -- stats (gadget_buff_templates.lua: health 5-25% shows +21%, toughness 5-20% shows +17%).
          if name:match("^gadget_innate") and isn(v.min) and isn(v.max) then
            v = math.floor((v.min + (v.max - v.min) * 0.8) * 100 + 0.5) / 100
          else
            v = isn(v.max) or isn(v[#v])
          end
        end
        if isn(v) and f ~= "stepped_stat_buffs" and isn(ovs[s]) then
          v = ovs[s]
        end
        if isn(v) then
          r[#r + 1] = {
            s = s,
            v = v,
            k = b.bonus_step_func and "stack" or kind == "on" and (((ms or 1) > 1 and not child) and "stack" or ((get("duration") or lab) and "proc"))
              or kind,
            m = ms,
            b = lab or name,
            d = isn(get("active_duration")) or isn(get("duration")),
            tb = (b.target == "target" or nil),
            ty = BS.stat_buff_types[s],
          }
        end
      end
    end
  end
  -- Limbsplitter's kind: one set of stats that is on, then off for a while after a hit (weapon_trait_proc_conditional_switch_buff).
  -- The first set is the "on" one (base_weapon_trait_buff_templates.lua, power_bonus_on_first_attack); cd is how long it stays off.
  local switch = get("conditional_switch_stat_buffs")
  if type(switch) == "table" and type(switch[1]) == "table" then
    for s, v in pairs(switch[1]) do
      if isn(v) then
        r[#r + 1] = { s = s, v = v, k = "proc", m = 1, b = lab or name, cd = isn(get("no_power_duration")), ty = BS.stat_buff_types[s] }
      end
    end
  end
  -- Blessings like Thunderous and Skullcrusher put a buff on the enemy they hit (target_buff_data, added by
  -- _add_debuff_on_hit_proc). Its stats are the enemy's, so they are marked tb; it stacks up to the enemy buff's own limit.
  local tbd = rawget(b, "target_buff_data")
  if type(tbd) == "table" and tbd.internal_buff_name and BT[tbd.internal_buff_name] and not lab then
    local deb = BT[tbd.internal_buff_name]
    local own = ov and type(ov.target_buff_data) == "table" and ov.target_buff_data or {}
    local most = isn(rawget(deb, "max_stacks_cap")) or isn(rawget(deb, "max_stacks")) or 1
    if isn(tbd.max_stacks) then
      most = math.min(most, tbd.max_stacks)
    end
    for _, e in ipairs(buff(tbd.internal_buff_name, nil, tbd.internal_buff_name)) do
      e.tb = true
      e.k = "stack"
      e.m = most
      e.d = isn(rawget(deb, "duration"))
      e.ps = isn(own.num_stacks_on_proc) or isn(tbd.num_stacks_on_proc)
      r[#r + 1] = e
    end
  end
  if child and not lab then
    local cb = buff(child, ov, name)
    for i = #r, 1, -1 do
      for _, e in ipairs(cb) do
        if r[i].s == e.s and r[i].v == e.v then
          table.remove(r, i)
          break
        end
      end
    end
    for _, e in ipairs(cb) do
      r[#r + 1] = e
    end
  end
  return r
end
-- the rules behind an effect: what sets it off, how long, how often, how it stacks. Read from the game code, never typed in.
local function fnames(f, o, d)
  if type(f) == "table" and d < 4 then
    for _, x in pairs(f) do
      fnames(x, o, d + 1)
    end
  elseif type(f) == "function" and d < 4 then
    if FNAME[f] then
      o[FNAME[f]] = true
    else
      for i = 1, 20 do
        local n, v = debug.getupvalue(f, i)
        if not n then
          break
        end
        if type(v) == "function" and FNAME[v] then
          o[FNAME[v]] = true
        elseif type(v) == "table" and (n == "conditions" or n == "functions" or n == "arg") then
          fnames(v, o, d + 1)
        end
      end
    end
  end
end
local function keysof(t)
  local r = {}
  for k in pairs(t) do
    r[#r + 1] = tostring(k)
  end
  table.sort(r)
  return #r > 0 and r or nil
end
function hid(name, ov)
  local b = BT[name]
  if type(b) ~= "table" then
    return nil
  end
  local function get(k)
    if ov and ov[k] ~= nil then
      return ov[k]
    end
    return rawget(b, k)
  end
  local h = {}
  local ev = get("proc_events")
  if type(ev) == "table" then
    h.ev = {}
    for k, v in pairs(ev) do
      h.ev[#h.ev + 1] = { n = tostring(k), c = isn(v) }
    end
    table.sort(h.ev, function(a, c)
      return a.n < c.n
    end)
  end
  local ck, cf = {}, {}
  fnames(b.check_proc_func, ck, 0)
  fnames(b.specific_check_proc_funcs, ck, 0)
  fnames(b.conditional_stat_buffs_func, cf, 0)
  fnames(b.conditional_proc_func, cf, 0)
  fnames(b.conditional_keywords_func, cf, 0)
  h.ck = keysof(ck)
  h.cf = keysof(cf)
  h.dur = isn(get("active_duration")) or isn(get("duration"))
  h.cd = isn(get("cooldown_duration"))
  h.ms = isn(get("max_stacks"))
  h.rf = rawget(b, "refresh_duration_on_stack") and true or nil
  h.cdur = isn(get("child_duration"))
  h.tgt = b.target == "target" and true or nil
  h.iv = isn(get("interval"))
  local kw = {}
  for _, k in pairs(type(b.keywords) == "table" and b.keywords or {}) do
    kw[tostring(k)] = true
  end
  for _, k in pairs(type(b.conditional_keywords) == "table" and b.conditional_keywords or {}) do
    kw[tostring(k)] = true
  end
  h.kw = keysof(kw)
  h.e = buff(name, ov)
  for _, q in ipairs(h.e) do
    q.b = nil
  end
  h.ch = type(b.child_buff_template) == "string" and b.child_buff_template or nil
  if not (h.ev or h.ck or h.cf or h.dur or h.cd or h.kw or h.iv or (h.ms or 1) > 1 or #h.e > 0) then
    return nil
  end
  return h
end
local function strs(t, o, d)
  if d > 7 or type(t) ~= "table" then
    return
  end
  for k, v in pairs(t) do
    if type(v) == "string" and rawget(BT, v) then
      o[v] = true
    elseif type(v) == "table" and k ~= "player_ability" then
      strs(v, o, d + 1)
    end
  end
end
Managers = { localization = {
  localize = function(_, k, _, fv)
    return FMT(k, fv)
  end,
} }
function FMT(k, fv)
  local s = PYLOC(k) or ""
  if fv then
    s = s:gsub("{([^}:]+):?[^}]*}", function(k)
      k = k:gsub("%%s$", "")
      if fv[k] ~= nil then
        return tostring(fv[k])
      end
    end)
  end
  return s
end
Localize = function(k, _, fv)
  return FMT(k, fv)
end
TLP = require("scripts/ui/views/talent_builder_view/utilities/talent_layout_parser")
TVP = require("scripts/utilities/trait_value_parser")
-- Fills in a talent's name, text, effects and hidden details.
local function describe_talent(e, cls, id)
  local T = AT[cls] and AT[cls][id]
  if not T then
    return
  end
  e.t = id
  local ok, s = pcall(TLP.talent_title, T, 1)
  e.n = ok and s or PYLOC(tostring(T.display_name))
  local ok2, s2 = pcall(TLP.talent_description, T, 1)
  if ok2 then
    e.ds = s2
  else
    ERR[cls .. ":" .. id] = s2
    e.ds = PYLOC(tostring(T.description))
  end
  local bn = {}
  strs(T, bn, 0)
  for q in pairs(bn) do
    if BS.stat_buff_types[q] then
      bn[q] = nil
    end
  end
  e.b = {} -- a stat's name in the talent text isn't a buff
  for b in pairs(bn) do
    -- The game swaps in the first of these numbers for a talent you've picked once.
    for _, q in ipairs(buff(b, (BT[b].talent_overrides or {})[1])) do
      e.b[#e.b + 1] = q
    end
  end
  e.h = {}
  local ns = keysof(bn) or {}
  for _, b in ipairs(ns) do
    local x = hid(b)
    if x then
      e.h[#e.h + 1] = x
    end
  end
end

-- What a class has before it takes any talents. The starting aura and abilities go away once you pick another.
function built_in(cls)
  local list = {}
  for id, slot in pairs(AR[cls].base_talents or {}) do
    local T = AT[cls][id]
    local e = {}
    describe_talent(e, cls, id)
    if T.coherency then
      e.until_you_take = "aura"
    elseif slot.target_slot == "slot_combat_ability" then
      e.until_you_take = "ability"
    elseif slot.target_slot == "slot_grenade_ability" then
      e.until_you_take = "tactical"
    end
    -- A few have no title in the game, only a working name like "Helping Hand - what it does".
    if not e.n or e.n == "" then
      e.n = tostring(T.name):match("^(.-) %- ") or T.name
    end
    -- Thick Skin lists its dodge bonus twice: during the dodge and just after it. They never overlap.
    local while_active = {}
    for _, effect in ipairs(e.b) do
      if effect.k == "cond" then
        while_active[effect.s .. effect.v] = true
      end
    end
    for i = #e.b, 1, -1 do
      if e.b[i].k == "proc" and while_active[e.b[i].s .. e.b[i].v] then
        table.remove(e.b, i)
      end
    end
    -- The Sister's empty ability slots have placeholder text, so they're left out.
    if not id:find("_dummy_") then
      list[#list + 1] = e
    end
  end
  table.sort(list, function(a, b)
    return a.t < b.t
  end)
  return list
end
function talents(cls, spec)
  local ar = AR[cls]
  local pth = ar.talent_layout_file_path
  if spec then
    pth = ar.specialization_talent_layout_file_path
  end
  if not pth then
    return nil
  end
  local lay = require(pth)
  local out = {
    nodes = {},
    pts = isn(ar.talent_points) or isn(lay.talent_points) or 30,
    ver = lay.version,
    name = PYLOC(ar.archetype_name),
  }
  for i, n in ipairs(lay.nodes) do
    local e = {
      id = n.widget_name,
      x = n.x,
      y = n.y,
      ty = n.type,
      par = n.parents,
      ch = n.children,
      cost = n.cost,
      max = n.max_points,
      grp = n.group_name,
      ex = n.requirements and n.requirements.exclusive_group,
      inc = n.requirements and n.requirements.incompatible_talent,
      q = n.requirements and isn(n.requirements.min_points_spent),
    }
    if type(e.ex) ~= "string" or e.ex == "" then
      e.ex = nil
    end
    if type(e.inc) ~= "string" or e.inc == "" then
      e.inc = nil
    end
    if type(e.grp) ~= "string" then
      e.grp = nil
    end
    describe_talent(e, cls, n.talent)
    out.nodes[#out.nodes + 1] = e
  end
  return out
end
function trait(tr, desc)
  local T = rawget(TR, tr)
  if not T then
    return nil
  end
  local r = { b = {}, h = {} }
  local lv = 4
  local roll = tr:match("^gadget_innate") and 0.8 or 1 -- the best curio's main stat is at 80%, see buff()
  local ok, s = pcall(TVP.trait_description, { description = desc, trait = tr }, lv, roll)
  if ok then
    r.ds = s
  else
    ERR["trait:" .. tr] = s
    r.ds = PYLOC(desc)
  end
  for b, tiers in pairs(T.buffs or {}) do
    local ov = type(tiers) == "table" and (tiers[4] or tiers[#tiers]) or nil
    for _, q in ipairs(buff(b, ov)) do
      r.b[#r.b + 1] = q
    end
    local x = hid(b, ov)
    if x then
      local c = x.ch and hid(x.ch)
      if c then
        x.dur = x.dur or c.dur
        x.rf = x.rf or c.rf
        x.ms = (c.ms or 1) > 1 and c.ms or x.ms
      end
      r.h[#r.h + 1] = x
    end
  end
  return r
end
function breeds()
  local o = {}
  for n, b in pairs(BR) do
    local h = MDS.health[n]
    if type(h) == "table" and b.armor_type and type(b.tags) == "table" and b.tags.minion then
      local tg = {}
      for k, v in pairs(b.tags) do
        if v then
          tg[#tg + 1] = k
        end
      end
      local oz = {}
      for z, a in pairs(b.hitzone_armor_override or {}) do
        if type(a) == "string" then
          oz[z] = a
        end
      end
      local hw = b.hit_zone_weakspot_types and b.hit_zone_weakspot_types.head
      local f = {}
      if hw then
        for _, x in ipairs({ 0.1, 0.25, 0.5, 0.75, 1 }) do
          local ok, v = pcall(WS.finesse_boost_modifier, b, "head", x)
          f[#f + 1] = ok and v or x
        end
      end
      local hm = b.hit_mass
      if type(hm) == "table" then
        hm = hm[5]
      end
      o[#o + 1] = {
        id = n,
        n = PYLOC(b.display_name or ""),
        hp = h,
        a = b.armor_type,
        oz = oz,
        tg = tg,
        hm = isn(hm),
        hw = hw,
        f = f,
        hz = type(b.hitzone_damage_multiplier) == "table" and (function()
          local H = b.hitzone_damage_multiplier
          local D = H.default or {}
          local function g(k, z)
            return isn((H[k] or D)[z] or D[z])
          end
          return {
            m = g("melee", "head"),
            r = g("ranged", "head"),
            d = isn(D.head),
            mb = g("melee", "torso"),
            rb = g("ranged", "torso"),
            db = isn(D.torso),
          }
        end)() or nil,
        boss = b.is_boss and true or nil,
        balance = balance(b),
      }
    end
  end
  return o
end

PA2 = require("scripts/settings/ability/player_abilities/player_abilities")
function abil(cls)
  local PA = require("scripts/settings/ability/player_abilities/player_abilities")
  local ar = AR[cls]
  local o = {}
  local lay = require(ar.talent_layout_file_path)
  local function add(id, sl, base)
    local T = AT[cls][id]
    local a = T and T.player_ability and T.player_ability.ability
    if not a then
      return
    end
    local c = a.resource_cost_per_charge
    o[#o + 1] = {
      t = id,
      n = PYLOC(tostring(T.display_name)),
      sl = sl,
      base = base,
      cost = isn(c),
      max = isn(a.max_charges),
      sb = a.stat_buff,
      use = isn(a.resource_cost_per_use),
      pool = isn(a.max_resource),
      rg = isn(a.resource_regen_per_second),
      pause = a.pause_resource_regen_settings and true or nil,
      dummy = id:find("dummy") and true or nil,
    }
  end
  for id, d in pairs(ar.base_talents or {}) do
    local s = d.target_slot
    if s == "slot_combat_ability" then
      add(id, "c", true)
    elseif s == "slot_grenade_ability" then
      add(id, "g", true)
    end
  end
  for _, n in ipairs(lay.nodes) do
    local ty = n.type or ""
    if ty:find("^ability") then
      add(n.talent, "c")
    elseif ty:find("^tactical") then
      add(n.talent, "g")
    end
  end
  return o
end
function timers()
  local TS = require("scripts/settings/talent/talent_settings")
  local v = TS.veteran_2.offensive_1_3
  local a = TS.adamant.disable_companion
  local sy = PA2.broker_ability_syringe.resource_cost_per_charge
  local d = TS.dauntless
  local w = AR.psyker.warp_charge
  local wc = {}
  for k, x in pairs(w) do
    if isn(x) then
      wc[k] = x
    end
  end
  local aura = BT.psyker_aura_ability_cooldown.stat_buffs.combat_ability_resource_cost_per_use_modifier
  local hs = BT.dauntless_keystone_increased_ability_resource_regen_health_scaling
  local function st(n)
    local b = BT[n]
    return { v = b.stat_buffs.combat_ability_resource_regen_modifier, m = b.max_stacks, d = b.duration }
  end
  return {
    frag = v.frag_time,
    krak = v.krak_time,
    smoke = v.smoke_time,
    lw = a.grenade_blitz_replenish_time,
    lwm = a.mine_blitz_replenish_time,
    sy = { sy.min, sy.max },
    aura = aura,
    wc = wc,
    pen = { hs.resource_regen_modifier_base, hs.increased_resource_regen_modifier },
    ard = st("dauntless_passive_melee_kills_increase_ability_resource_restored_stack"),
    apo = st("dauntless_passive_elite_and_special_ranged_kills_increase_ability_resource_restored_stack"),
  }
end
function arch(cls)
  local a = AR[cls]
  local t = a.toughness
  return {
    hp = isn(a.health),
    tough = isn(t.max),
    crit = isn(a.base_critical_strike_chance),
    wounds = nil,
    regen = isn(t.regeneration_speed.still),
    sta = isn(a.stamina.base_stamina),
    sreg = isn(a.stamina.regeneration_per_second),
    sdel = isn(a.stamina.regeneration_delay),
    tdel = isn(t.regeneration_delay),
    mk = isn(t.recovery_percentages and t.recovery_percentages.melee_kill),
    dodge = isn(t.state_damage_modifiers.dodging),
    slide = isn(t.state_damage_modifiers.sliding),
    spill = isn(t.melee_spillover_modifier),
  }
end
function threats()
  local BAC = require("scripts/settings/breed/breed_actions")
  local PW = MDS.power_level
  local o = {}
  local function add(b, lbl, p, ty, pl, ex)
    if type(p) ~= "table" or rawget(p, "targets") == nil then
      return
    end
    local ts = DP.target_settings(p, 1)
    local lv = { current_target_settings_lerp_values = {} }
    local rng = p.power_distribution_ranged and 0 or nil
    local ok, d = pcall(function()
      return DP.power_distribution_from_power_level(500, "attack", p, ts, false, rng, "player", lv)
        / 10000
        * 20
        * DP.armor_damage_modifier("attack", p, ts, lv, "player", false, rng, false, nil)
        / 500
    end)
    if not ok then
      ERR["threat:" .. b .. ":" .. tostring(p.name)] = d
      return
    end
    local e = {
      b = b,
      n = PYLOC(BR[b] and BR[b].display_name or "") or b,
      l = lbl,
      p = p.name,
      ty = ty,
      d = d,
      pl = pl,
      tm = isn(p.toughness_multiplier),
      mtm = isn(p.melee_toughness_multiplier),
      sp = isn(p.toughness_factor_spillover_modifier),
      ig = p.ignore_toughness == true or nil,
      ov = type(p.on_depleted_toughness_function_override_name) == "string"
          and p.on_depleted_toughness_function_override_name
        or nil,
      perm = isn(p.permanent_damage_ratio),
      unb = p.unblockable and true or nil,
    }
    for k, v in pairs(ex or {}) do
      e[k] = v
    end
    o[#o + 1] = e
  end
  local function mean(t)
    local n, c = 0, 0
    if type(t) == "table" then
      for _, v in pairs(t) do
        if type(v) == "number" then
          n = n + v
          c = c + 1
        end
      end
    end
    return c > 0 and n / c or nil
  end
  local function timing(a)
    local dur = mean(a.attack_anim_durations)
    local n, c = 0, 0
    for _, v in pairs(type(a.attack_anim_damage_timings) == "table" and a.attack_anim_damage_timings or {}) do
      n = n + (type(v) == "table" and #v or 1)
      c = c + 1
    end
    return { dur = dur, hits = c > 0 and n / c or nil }
  end
  local function shots(a)
    local function V(t)
      if type(t) == "number" then
        return { t }
      end
      if type(t) ~= "table" then
        return nil
      end
      local r = {}
      for i, v in ipairs(t) do
        r[i] = type(v) == "table" and mean(v) or isn(v)
      end
      if #r >= 5 then
        return r
      end
      return { mean(t) }
    end
    return { tps = V(a.time_per_shot), ns = V(a.num_shots), cd = V(a.shoot_cooldown) }
  end
  for b, acts in pairs(BAC) do
    local br = BR[b]
    if
      type(acts) == "table"
      and br
      and br.power_level_type
      and type(br.tags) == "table"
      and br.tags.minion
      and not br.tags.companion
    then
      local function P(k)
        local t = br.power_level_type
        local key = type(t) == "table" and (t[k] or t.melee) or t
        return PW[key], key
      end
      for an, a in pairs(acts) do
        if type(a) == "table" and an ~= "smash_obstacle" then
          local pm = type(a.power_level_type) == "string" and PW[a.power_level_type] or P("melee")
          add(b, an, a.damage_profile, "melee", pm, timing(a))
          if type(a.attack_override_damage_data) == "table" then
            for _, l in pairs(a.attack_override_damage_data) do
              if type(l) == "table" then
                for _, q in ipairs(l) do
                  add(b, an .. " heavy", q.override_damage_profile, "melee", pm)
                end
              end
            end
          end
          local st = a.shoot_template
          if
            type(st) == "table"
            and type(st.hit_scan_template) == "table"
            and type(st.hit_scan_template.damage) == "table"
          then
            add(b, an, st.hit_scan_template.damage.impact.damage_profile, "ranged", (P("ranged")), shots(a))
          end
          local x = a.explosion_template
          if type(x) == "table" and b == "chaos_poxwalker_bomber" then
            add(b, "explosion (point blank)", x.close_damage_profile, "explosion", pm)
            add(b, "explosion (edge)", x.damage_profile, "explosion", pm)
          end
        end
      end
    end
  end
  for _, h in ipairs({
    { "renegade_grenadier_in_fire_liquid", "Bomber fire pool" },
    { "renegade_flamer_in_fire_liquid", "Scab flamer fire pool" },
    { "cultist_flamer_in_fire_liquid", "Dreg flamer fire pool" },
    { "in_toxic_gas", "Toxic gas (pox gas circumstance)" },
    { "left_toxic_gas", "Toxic gas, lingering after you leave" },
    -- The goo a blighted enemy leaves when it dies (Expedition Blight, havoc_mutator_local_settings.lua). Standing in it, not dodging.
    { "cm_habs_tree_in_slime", "Blight goo (Expedition Blight)", "mutator_corrupted_enemies" },
  }) do
    local b = BT[h[1]]
    if b then
      add(h[1], h[2], b.damage_template, "tick", b.power_level.player or b.power_level.default, {
        n = h[2],
        iv = type(b.interval) == "table" and b.interval[1] or b.interval,
        sc = b.power_level_scale_per_tick,
        hz = true,
        md = h[3],
      })
    else
      ERR["hazard:" .. h[1]] = "missing"
    end
  end
  local DPT_ALL = require("scripts/settings/damage/damage_profile_templates")
  -- Expedition weather that hurts you. md names the modifier that brings it, so it only shows with that one.
  local storm = "mutator_exp_dummy_lightning_storm"
  local storm_name = PYLOC("loc_expeditions_modifier_environment_lightning_storm") or "Lightning storm"
  local lightning = require("scripts/settings/damage/explosion_templates").lightning_strike_impact
  if lightning then
    local power = { lightning.static_power_level }
    -- Without damage_falloff the game passes no dropoff (weapon_system.lua), so the ranged numbers go unused.
    local function no_dropoff(profile)
      local copy = {}
      for k, v in pairs(profile) do
        copy[k] = v
      end
      if not lightning.damage_falloff then
        copy.power_distribution_ranged = nil
      end
      return copy
    end
    add("exp_lightning", "struck (centre)", no_dropoff(lightning.close_damage_profile), "explosion", power, { n = storm_name, md = storm })
    add("exp_lightning", "struck (edge)", no_dropoff(lightning.damage_profile), "explosion", power, { n = storm_name, md = storm })
  else
    ERR["hazard:lightning_strike_impact"] = "missing"
  end
  -- The flies poison you for a while. Their power is a local inside interval_func, so it's read from the text.
  local dot = require("scripts/settings/buff/expedition_buff_templates").expedition_nurgle_flies_dot
  local file = io.open(SRC .. "scripts/settings/buff/expedition_buff_templates.lua", "rb")
  local code = file and file:read("*a") or ""
  if file then
    file:close()
  end
  local flies_profile = code:match("expedition_nurgle_flies_dot.-DamageProfileTemplates%.([%w_]+)")
  local flies_power = tonumber(code:match("expedition_nurgle_flies_dot.-local power_level = ([%d.]+)"))
  if not (dot and flies_profile and flies_power) then
    ERR["hazard:expedition_nurgle_flies_dot"] = "not found"
  end
  add("exp_flies", "swarmed", DPT_ALL[flies_profile or ""], "tick", { flies_power }, {
    n = PYLOC("loc_expeditions_modifier_environment_necro_flies") or "Flies",
    iv = dot and dot.interval,
    hz = true,
    md = "mutator_exp_dummy_nurgle_flies",
  })
  return o
end
function havoc()
  local HS = require("scripts/settings/havoc_settings")
  local HC = require("scripts/settings/havoc/havoc_modifier_config")
  local o = {}
  for r = 1, #HC do
    local e = { r = r, ch = r <= 10 and 3 or r <= 20 and 4 or 5, lv = {} }
    for name, tier in pairs(HC[r]) do
      e.lv[name] = tier
      local t = (HS.modifier_templates[name] or {})[tier]
      if t then
        for k, v in pairs(t) do
          if type(v) == "number" and type(k) == "string" then
            e[k] = v
          elseif type(v) == "string" and BT[v] then
            for s, x in pairs(BT[v].stat_buffs or {}) do
              e[k:find("minion") and ("en_" .. k:match("^(%a+)") .. "_" .. s) or ("pl_" .. s)] = x
            end
          end
        end
      else
        ERR["havoc:" .. name] = tier
      end
    end
    o[r] = e
  end
  return o
end
function verify(wname, an, idx, ti, armor, crit, weak, sb) end

-- Debuffs that make an enemy take more damage from the whole team.
function debf(id)
  local b = BT[id]
  local r = {}
  if type(b) == "table" then
    for s, v in pairs(b.stat_buffs or {}) do
      if s:find("damage_taken") and type(v) == "number" then
        r[#r + 1] =
          { s = s, v = v, m = type(b.max_stacks) == "number" and b.max_stacks or 1, ty = BS.stat_buff_types[s] }
      end
    end
  end
  return r
end

-- Which staggers each kind of attack can cause, weakest first.
function stagger_settings()
  return { kinds = STAGGER.stagger_categories, impact = STAGGER.stagger_impact_comparison }
end

-- Some missions make common enemies much harder to stagger.
function tougher_balance()
  local overrides = require("scripts/settings/mutator/templates/mutator_stagger_overrides_templates")
  return overrides.mutator_higher_stagger_thresholds.stagger_overrides.stagger_thresholds
end

-- Every attack with a stagger of its own on these weapons.
local function staggering_attacks(names)
  local found = {}
  for _, id in ipairs(names) do
    local weapon = WT[id]
    local bars = {}
    for bar in pairs(weapon.base_stats or {}) do
      bars[#bars + 1] = { name = bar, value = 0.8 }
    end
    local rolls = TW.calculate_lerp_values(weapon, bars, {}, {}, {}).damage
    for action_name, action in pairs(weapon.actions) do
      local fire = action.fire_configuration
      local shot = fire and fire.hit_scan_template
      local profile, kind = action.damage_profile, "melee"
      if action.kind == "push" then
        profile, kind = action.inner_damage_profile, "push"
      elseif shot and shot.damage and action.kind == "shoot_hit_scan" and not action.charge_template then
        profile, kind = shot.damage.impact.damage_profile, "ranged"
      end
      if type(profile) == "table" and profile.targets and profile.stagger_category then
        local roll = rolls[action_name]
        found[#found + 1] = {
          weapon = id,
          action = action_name,
          profile = profile,
          kind = kind,
          near = kind == "ranged" or (action.kind == "weapon_shout" and profile.ranges ~= nil),
          power = shot and shot.power_level or action.power_level or 500,
          rolls = roll and (roll[profile.name] or roll) or {},
        }
      end
    end
  end
  table.sort(found, function(a, b)
    return a.weapon .. a.action < b.weapon .. b.action
  end)
  return found
end

-- Random hits with the game's own stagger answers, for the tests.
function stagger_cases(weapons, enemies, count)
  local calculate = require("scripts/utilities/attack/stagger_calculation").calculate
  local armours = { "unarmored", "armored", "resistant", "berserker", "super_armor", "disgustingly_resilient" }
  local bonuses = {
    melee = { "melee_impact_modifier", "melee_weakspot_impact_modifier", "melee_power_level_modifier" },
    push = { "push_impact_modifier" },
    ranged = { "ranged_impact_modifier", "ranged_power_level_modifier" },
  }
  local always = { "impact_modifier", "power_level_modifier" }
  local attacks, cases = staggering_attacks(weapons), {}

  math.randomseed(23)
  for _ = 1, count do
    local attack, enemy = attacks[math.random(#attacks)], enemies[math.random(#enemies)]
    local stats = {}
    for _, list in ipairs({ always, bonuses[attack.kind] }) do
      for _, stat in ipairs(list) do
        if math.random() < 0.4 then
          stats[stat] = 1 + math.random(1, 100) / 100
        end
      end
    end
    if math.random() < 0.3 then
      stats.stagger_weakspot_reduction_modifier = math.random(1, 9) / 10
    end
    local case = {
      balance = true,
      weapon = attack.weapon,
      action = attack.action,
      kind = attack.kind,
      enemy = enemy,
      armour = math.random(1, 6),
      weakspot = math.random() < 0.4,
      crit = math.random() < 0.3,
      count = math.random(0, 3),
      pool = math.random() < 0.5 and math.random(1, 40) or 0,
      stats = stats,
    }
    local rolls, profile = attack.rolls, attack.profile
    local targets = rolls.targets
    rolls.current_target_settings_lerp_values = targets and (targets[1] or targets.default_target) or {}
    local stagger, _, length, _, strength = calculate(
      profile,
      DP.target_settings(profile, 1),
      rolls,
      attack.power,
      1,
      BR[enemy],
      case.crit,
      false,
      false,
      case.weakspot,
      attack.near and 0 or nil,
      nil,
      case.count,
      attack.kind,
      armours[case.armour],
      nil,
      case.pool,
      {},
      stats
    )
    case.stagger, case.length, case.strength = stagger, length, strength
    cases[#cases + 1] = case
  end
  return cases
end
