-- What Havoc, Blight Marks and the live event change.

local MUTATORS = require("scripts/settings/havoc/havoc_mutator_local_settings")
local MARKS = require("scripts/settings/boss/grudge_marks/grudge_marks_settings").buffs

-- Rotten Armour: tougher at full health, weaker the closer it is to dying.
function rotten_armour()
  local rotten = MUTATORS.mutator_havoc_rotten_armor
  local buffs = require("scripts/settings/buff/havoc_modifier_buff_templates")
  local who, stages = {}, {}
  for breed, chance in pairs(rotten.breed_chances) do
    if chance > 0 then
      who[#who + 1] = breed
    end
  end
  table.sort(who)
  for i, health in ipairs(rotten.buff_settings.damage_thresholds) do
    local buff = buffs[rotten.buff_settings.damage_reduction_template_names[i]]
    stages[i] = { health, buff.stat_buffs.melee_damage_taken_multiplier }
  end
  return { who = who, stages = stages }
end

-- Only the marks that change how much damage you do.
function blight_marks()
  local link, flesh, pack =
    MARKS.grudge_mark_sacrificial_link, MARKS.grudge_mark_shared_flesh, MARKS.grudge_mark_houndmaster_pack_alpha
  return {
    {
      id = "link",
      key = "loc_grudge_marks_sacrificial_link",
      taken = link.damage_taken_multiplier,
      when = "while linked",
    },
    {
      id = "flies",
      key = "loc_grudge_marks_rotflies_aura",
      ranged = MARKS.grudge_mark_rotflies_aura_debuff.ranged_damage,
      when = "while you're in it",
    },
    {
      id = "flesh",
      key = "loc_grudge_marks_shared_flesh",
      taken = flesh.damage_taken_multiplier,
      when = "while the twins see each other",
      only = { "renegade_twin_captain", "renegade_twin_captain_two" },
    },
    {
      id = "pack",
      key = "loc_grudge_marks_houndmaster_pack_alpha",
      taken = 1 - pack.damage_reduction_per_hound * pack.max_hounds_counted,
      when = "with " .. pack.max_hounds_counted .. " hounds alive",
      only = { "chaos_ogryn_houndmaster" },
    },
  }
end

function event_saints_grudge()
  local reckless = MARKS.live_event_grudge_mark_reckless_buff
  return {
    marks = {
      {
        id = "reckless",
        key = "loc_live_event_grudge_mark_reckless",
        taken = reckless.damage_taken_multiplier,
        deals = reckless.damage,
      },
      {
        id = "resistant",
        key = "loc_live_event_grudge_mark_resistant",
        taken = MARKS.live_event_grudge_mark_resistant_buff.damage_taken_multiplier,
      },
      {
        id = "deflective",
        key = "loc_live_event_grudge_mark_deflective",
        deflects = MARKS.live_event_grudge_mark_deflective_buff.random_damage_immunity_chance,
      },
      { id = "jinxed", key = "loc_live_event_grudge_mark_jinxed", nocrit = true },
    },
    brackets = require("scripts/settings/damage/damage_bracket_settings").brackets_by_keyword.saints_grudge_boss_damage_brackets,
  }
end

-- A buff's stats, in the same shape as a talent's.
function buff_effects(id)
  local buff = require("scripts/settings/buff/buff_templates")[id]
  local types = require("scripts/settings/buff/buff_settings").stat_buff_types
  local effects = {}
  for stat, value in pairs(buff.stat_buffs) do
    effects[#effects + 1] = { s = stat, v = value, m = buff.max_stacks, ty = types[stat] }
  end
  table.sort(effects, function(a, b)
    return a.s < b.s
  end)
  return effects
end
