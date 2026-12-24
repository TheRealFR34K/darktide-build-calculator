-- Works out the damage numbers the game shows on a weapon's card, using the game's own card code.

do
  local old = rawget(_G, "class")
  class = function(n)
    local c = {}
    c.__index = c
    c.new = function(self, ...)
      local o = setmetatable({}, c)
      if o.init then
        o:init(...)
      end
      return o
    end
    return c
  end
  LOADED["scripts/utilities/weapon_stats"] = nil
  WS = require("scripts/utilities/weapon_stats")
  class = old
end
local CWS
for i = 1, 60 do
  local n, v = debug.getupvalue(WS.init, i)
  if n == "_calculate_weapon_statistics" then
    CWS = v
  end
end
-- the game's own weapon card: the big attack numbers, before any talents, blessings or perks
function cardof(name, roll, dump)
  local t = WT[name]
  local bs = {}
  for k in pairs(t.base_stats or {}) do
    bs[#bs + 1] = { name = k, value = (dump and t.base_stats[k].display_name == dump) and 0.6 or roll }
  end
  local tw = TW.calculate_lerp_values(t, bs, {}, {}, {})
  local cr = TW.create(tw, t)
  local s = CWS(t, cr, tw.damage) or {}
  local r = {}
  for _, p in ipairs(s.power_stats or {}) do
    r[#r + 1] = {
      n = PYLOC(p.type_data.display_name) or p.type_data.display_name,
      a = p.type_data.action_name,
      v = math.floor((p.attack or 0) + 0.5),
    }
  end
  local ok, m = pcall(WS.calculate_stats, setmetatable({}, WS), t, cr, tw.damage)
  local e = ok and {} or { err = tostring(m):sub(1, 200) }
  if ok then
    for _, k in ipairs({ "rate_of_fire", "reload_time", "charge_duration", "ammo", "ammo_reserve" }) do
      e[k] = type(m[k]) == "number" and m[k] or nil
    end
  end
  return { p = r, m = e }
end
