-- What Maelstrom, Havoc, the Mortis Trials and Expeditions change, for their tabs.
-- Only the parts that are in play: read_game.py lists which circumstances are live.

local CIRCUMSTANCES = require("scripts/settings/circumstance/circumstance_templates")
local MUTATORS = require("scripts/settings/mutator/mutator_templates")
local BUFFS = require("scripts/settings/buff/buff_templates")
local STAT_TYPES = require("scripts/settings/buff/buff_settings").stat_buff_types

local function effects(list)
  local out = {}
  for stat, value in pairs(list or {}) do
    if type(value) == "number" then
      out[#out + 1] = { s = stat, v = value, ty = STAT_TYPES[stat] }
    end
  end
  table.sort(out, function(a, b)
    return a.s < b.s
  end)
  return #out > 0 and out or nil
end

-- A buff that fills up over time or with stacks: the game moves from min to max.
local function lerped(list)
  local out = {}
  for stat, range in pairs(list or {}) do
    if type(range) == "table" and type(range.max) == "number" then
      out[#out + 1] = { s = stat, v = range.max, from = range.min, ty = STAT_TYPES[stat] }
    end
  end
  table.sort(out, function(a, b)
    return a.s < b.s
  end)
  return #out > 0 and out or nil
end

local function circumstance(id)
  local c = CIRCUMSTANCES[id]
  if not c then
    ERR["mode circumstance:" .. id] = "missing"
    return nil
  end
  local ui = c.ui or {}
  return {
    id = id,
    n = ui.display_name and PYLOC(ui.display_name) or nil,
    d = ui.description and PYLOC(ui.description) or nil,
    muts = c.mutators or {},
  }
end

local function mutator_text(id)
  local m = MUTATORS[id]
  local ui = m and m.ui or {}
  return { n = ui.display_name and PYLOC(ui.display_name) or nil, d = ui.description and PYLOC(ui.description) or nil }
end

-- A mutator gives its buffs only once it is switched on, and only "activate_on_load" ones are.
-- The rest load and do nothing that needs switching on (scripts/managers/mutator/mutator_manager.lua).
local function is_switched_on(id)
  local m = MUTATORS[id]
  return m and m.activate_on_load == true or false
end

function mode_maelstrom(ids)
  local out = { missions = {}, switched_on = {} }
  for _, id in ipairs(ids) do
    local c = circumstance(id)
    if c then
      out.missions[#out.missions + 1] = c
      for _, m in ipairs(c.muts) do
        out.switched_on[m] = is_switched_on(m)
      end
    end
  end
  return out
end

function mode_havoc(circumstance_ids)
  local out = { circumstances = {}, switched_on = {} }
  for _, id in ipairs(circumstance_ids) do
    local c = circumstance(id)
    if c then
      out.circumstances[#out.circumstances + 1] = c
      for _, m in ipairs(c.muts) do
        out.switched_on[m] = is_switched_on(m)
      end
    end
  end
  -- From rank 16 and 30 the Fading Light lets specialists turn into weaker Monstrosities.
  local function weak(id)
    return MUTATORS[id].init_modify_pacing.specials_monster_spawn_config
  end
  local first, second = weak("havoc_mutator_monster_specials_01"), weak("havoc_mutator_monster_specials_02")
  out.weak_monsters = { first.health_modifiers, second.health_modifiers }
  out.weak_chance = { first.chance_to_spawn_monster, second.chance_to_spawn_monster }
  return out
end

-- The lines of a function's own source, read back from its file.
local FILE_LINES = {}
local function function_text(f)
  local info = debug.getinfo(f, "S")
  local path = info and info.source and info.source:match("^@(.+)$")
  if not path then
    return ""
  end
  if not FILE_LINES[path] then
    local lines, file = {}, io.open(SRC .. path .. ".lua", "rb")
    if file then
      for line in file:read("*a"):gmatch("([^\n]*)\n?") do
        lines[#lines + 1] = line
      end
      file:close()
    end
    FILE_LINES[path] = lines
  end
  local out = {}
  for i = info.linedefined, info.lastlinedefined do
    out[#out + 1] = FILE_LINES[path][i]
  end
  return table.concat(out, "\n")
end

-- Many bonuses hand out a second buff when something happens ("..._effect", "melee kills grant ranged damage").
-- Their functions name it, so read them and follow every buff they add, one level down.
-- A buff added through the hit enemy's buff extension lands on the enemy (tb).
local function added_buffs(template)
  local out = {}
  for _, value in pairs(template) do
    if type(value) == "function" then
      local text = function_text(value)
      for id in text:gmatch('add_[%w_]*buff[%w_]*%([^%)\n]-"([%w_]+)"') do
        if BUFFS[id] then
          -- Given to whoever was hit: an enemy, or an ally (those don't count for your own build).
          local to_enemy = text:find("hit_unit") or text:find("attacked_unit") or text:find("target_unit")
          local to_ally = text:find("ally_unit")
          out[id] = { tb = to_enemy and not to_ally or nil, ally = to_ally and true or nil }
        end
      end
    end
  end
  return out
end

-- Every Mortis Trials bonus a player can be offered, with what it changes.
function mode_mortis()
  local ALLOWED = require("scripts/managers/mission_buffs/mission_buffs_allowed_buffs")
  local DATA = require("scripts/settings/buff/hordes_buffs/hordes_buffs_data")
  local PARSER = require("scripts/ui/constant_elements/elements/mission_buffs/utilities/mission_buffs_parser")
  local found, order = {}, {}

  local function note(id, where)
    if not found[id] then
      found[id] = { id = id, where = {} }
      order[#order + 1] = id
    end
    local w = found[id].where
    w[#w + 1] = where
  end

  for family, f in pairs(ALLOWED.buff_families) do
    for _, list in ipairs({ f.priority_buffs or {}, f.buffs or {} }) do
      for _, id in ipairs(list) do
        note(id, { fam = family })
      end
    end
  end
  for class, groups in pairs(ALLOWED.legendary_buffs) do
    if class == "generic" then
      for _, id in ipairs(groups) do
        note(id, { leg = true })
      end
    else
      for _, id in ipairs(groups.generic or {}) do
        note(id, { leg = true, cls = class })
      end
      for kind, by_ability in pairs(groups) do
        if kind ~= "generic" then
          for ability, list in pairs(by_ability) do
            for _, id in ipairs(list) do
              note(id, { leg = true, cls = class, ab = ability })
            end
          end
        end
      end
    end
  end

  local families = {}
  for _, family in ipairs(ALLOWED.available_family_builds) do
    local d = DATA["hordes_family_" .. family]
    families[#families + 1] = { id = family, n = d and PYLOC(d.title) or family }
  end

  local buffs = {}
  for _, id in ipairs(order) do
    local data, template = DATA[id], BUFFS[id]
    if not data or not template then
      ERR["mortis:" .. id] = "missing"
    else
      local ok, text = pcall(PARSER.get_formated_buff_description, data)
      local entry = found[id]
      entry.n = PYLOC(data.title)
      entry.d = ok and text or nil
      entry.fx = effects(template.stat_buffs)
      -- Only on while something is true, or for a while after something happens.
      entry.sw = effects(template.conditional_stat_buffs) or effects(template.proc_stat_buffs)
      entry.lerp = lerped(template.lerped_stat_buffs)
      -- The buffs it hands out. Each is only up for a while or under a condition, so they go under "going right now".
      -- One that stacks up (several kills, say) builds from nothing to its full stacks.
      -- One shared through coherency counts once: one stack per player who has the bonus.
      local sub = {}
      for sub_id, how in pairs(added_buffs(template)) do
        local t = BUFFS[sub_id]
        -- An enemy debuff's stacks come from several players, so one player's counts once.
        local stacks = (not t.coherency_id and not how.tb and t.max_stacks or 1)
        local list = how.ally and {} or effects(t.stat_buffs) or effects(t.conditional_stat_buffs) or effects(t.proc_stat_buffs) or {}
        for _, e in ipairs(list) do
          e.sub = sub_id
          e.tb = how.tb or nil
          if stacks > 1 then
            e.v = e.v * stacks
            e.from = 0
            e.stk = stacks
          end
          sub[#sub + 1] = e
        end
      end
      table.sort(sub, function(a, b)
        return a.sub .. a.s < b.sub .. b.s
      end)
      entry.sub = #sub > 0 and sub or nil
      buffs[#buffs + 1] = entry
    end
  end
  table.sort(buffs, function(a, b)
    return a.id < b.id
  end)
  return { families = families, buffs = buffs }
end

-- The Expedition modifiers that come up on the map.
-- Which of them a run gets comes from Fatshark's servers, so every one in the file is listed.
function mode_expedition()
  local out = { circumstances = {}, modifiers = {}, switched_on = {} }
  local seen = {}
  local ids = {}
  for id in pairs(require("scripts/settings/circumstance/templates/expeditions_circumstance_template")) do
    ids[#ids + 1] = id
  end
  table.sort(ids)
  for _, id in ipairs(ids) do
    local c = circumstance(id)
    if c then
      out.circumstances[#out.circumstances + 1] = c
      for _, m in ipairs(c.muts) do
        out.switched_on[m] = is_switched_on(m)
        local t = mutator_text(m)
        if t.n and not seen[m] then
          seen[m] = true
          out.modifiers[#out.modifiers + 1] = { id = m, n = t.n, d = t.d }
        end
      end
    end
  end
  table.sort(out.modifiers, function(a, b)
    return a.id < b.id
  end)
  return out
end
