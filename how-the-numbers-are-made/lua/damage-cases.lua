-- Makes random hits and asks the game's own damage code for the answer. The tests compare the calculator with these.

DC = require("scripts/utilities/attack/damage_calculation")
function refs(names)
  local TA = { "unarmored", "armored", "resistant", "berserker", "super_armor", "disgustingly_resilient" }
  local ST = {
    "damage",
    "melee_damage",
    "ranged_damage",
    "melee_heavy_damage",
    "power_level_modifier",
    "melee_power_level_modifier",
    "ranged_power_level_modifier",
    "rending_multiplier",
    "critical_strike_damage",
    "weakspot_damage",
    "melee_weakspot_damage",
    "ranged_weakspot_damage",
    "finesse_modifier_bonus",
    "armored_damage",
    "super_armor_damage",
    "critical_strike_rending_multiplier",
    "first_target_melee_damage_modifier",
    "critical_strike_weakspot_damage",
  }
  math.randomseed(7)
  local o = {}
  for _, wn in ipairs(names) do
    local t = WT[wn]
    local bs = {}
    for k in pairs(t.base_stats or {}) do
      bs[#bs + 1] = { name = k, value = 0.8 }
    end
    local tw = TW.calculate_lerp_values(t, bs, {}, {}, {})
    local part_charged = part_charged_shots(t.actions, TW.create(tw, t).charge or {})
    for an, a in pairs(t.actions) do
      local p, rng, pl = a.damage_profile, false, a.power_level
      local f = a.fire_configuration
      if a.kind == "push" then
        p = nil
      end
      if f then
        local h = f.hit_scan_template or f.shotshell
        if h and h.damage then
          p = h.damage.impact.damage_profile
          rng = true
          pl = h.power_level or a.power_level
        end
      end
      if type(p) == "table" and p.targets then
        for k = 1, 3 do
          local ti = math.random(1, 3)
          local sb = {}
          for _, s in ipairs(ST) do
            if math.random() < 0.4 then
              sb[s] = 1 + math.random(1, 50) / 100
            end
          end
          local arm = math.random(1, 6)
          local cr, wk = math.random() < 0.5, math.random() < 0.5
          local far = rng and math.random() < 0.5
          local d = tw.damage[an]
          local lv = d and (d[p.name] or d) or {}
          local tl = lv.targets
          lv.current_target_settings_lerp_values = tl and (tl[ti] or tl.default_target) or {}
          local at = rng and "ranged" or "melee"
          -- calculate(profile,type,ts,lerp,zone,power,charge,breed,ob,ab,crit,weak,shield,back,flank,dropoff,attack_type,asb,tsb,abe,tbe,ap,the,tte,armor,...)
          local BN = {
            "renegade_executor",
            "chaos_ogryn_executor",
            "chaos_ogryn_bulwark",
            "chaos_poxwalker",
            "renegade_gunner",
            "chaos_plague_ogryn",
            "cultist_berzerker",
          }
          BRD = BR[BN[math.random(1, #BN)]]
          ZONE = wk and "head" or "torso"
          for _, s in ipairs({ "damage_vs_elites", "damage_vs_ogryn_and_monsters", "damage_vs_horde" }) do
            if math.random() < 0.3 then
              sb[s] = 1.2
            end
          end
          local st = {
            stag = math.random() < 0.4 and math.random(1, 3) or 0,
            burn = math.random() < 0.3,
            bleed = math.random() < 0.3,
            elec = math.random() < 0.3,
            tox = math.random() < 0.3,
            supp = math.random() < 0.3,
          }
          st.side = math.random() < 0.4 and (rng and "flank" or "back") or nil
          TSB = {}
          if math.random() < 0.5 then
            TSB.rending_multiplier = 1 + math.random(1, 40) * 0.025
          end
          if math.random() < 0.4 then
            TSB.damage_taken_multiplier = 1.05 ^ math.random(1, 6)
          end
          if math.random() < 0.3 then
            TSB.damage_taken_modifier = 1.15
          end
          if math.random() < 0.3 then
            TSB.melee_damage_taken_modifier = 1.15
          end
          for _, s in ipairs({
            "damage_vs_staggered",
            "damage_vs_medium_staggered",
            "damage_vs_heavy_staggered",
            "damage_vs_burning",
            "damage_vs_bleeding",
            "damage_vs_electrocuted",
            "damage_vs_suppressed",
            "rending_vs_staggered_multiplier",
            "melee_rending_vs_staggered_multiplier",
            "rending_vs_burning_multiplier",
            "rending_vs_electrocuted_multiplier",
            "backstab_damage",
            "flanking_damage",
            "backstab_rending_multiplier",
            "melee_weakspot_damage_vs_bleeding",
            "melee_weakspot_damage_vs_toxin_status",
            "damage_vs_ogryn",
            "damage_vs_chaos_plague_ogryn",
          }) do
            if math.random() < 0.3 then
              sb[s] = 1 + math.random(1, 50) / 100
            end
          end
          local KW = {
            burning = st.burn or nil,
            bleeding = st.bleed or nil,
            electrocuted = st.elec or nil,
            toxin = st.tox or nil,
          }
          TBE = {
            has_keyword = function(_, k)
              return KW[k] or false
            end,
            keywords = function()
              return KW
            end,
          }
          ST_ = st
          local ok, v = pcall(
            DC.calculate,
            unpack(
              ARGS(
                p,
                DP.target_settings(p, ti),
                lv,
                pl or 500,
                cr,
                wk,
                (rng and (far and 1 or 0)) or (a.kind == "weapon_shout" and p.ranges and 0) or nil,
                at,
                sb,
                TA[arm],
                ti,
                part_charged[an] or 1
              ),
              1,
              NARG
            )
          )
          if ok then
            o[#o + 1] = {
              b = BRD.name,
              w = wn,
              a = an,
              ti = ti,
              sb = sb,
              arm = arm,
              c = cr,
              k = wk,
              far = far or nil,
              v = v,
              st = st,
              tsb = TSB,
            }
          else
            ERR["ref"] = v
          end
        end
      end
    end
  end
  return o
end
