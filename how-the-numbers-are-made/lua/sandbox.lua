-- Lets the game's Lua files load outside the game. Anything the engine would normally provide becomes a harmless stand-in.

MISSING = {}

-- Lua normally walks tables in a random order. Sorting the keys makes every run give exactly the same result.
local function sort_keys(a, b)
  if type(a) == type(b) and (type(a) == "number" or type(a) == "string") then
    return a < b
  end
  return type(a) < type(b)
end

function pairs(t)
  local keys = {}
  for key in next, t do
    keys[#keys + 1] = key
  end
  table.sort(keys, sort_keys)
  local i = 0
  return function()
    i = i + 1
    while keys[i] ~= nil and rawget(t, keys[i]) == nil do
      i = i + 1
    end
    if keys[i] ~= nil then
      return keys[i], rawget(t, keys[i])
    end
  end
end
local function stub(name)
  local t = {}
  return setmetatable(t, {
    __index = function(s, k)
      local v = stub(name .. "." .. tostring(k))
      rawset(s, k, v)
      return v
    end,
    __call = function()
      return stub(name .. "()")
    end,
    __tostring = function()
      return "stub:" .. name
    end,
    __add = function()
      return 0
    end,
    __sub = function()
      return 0
    end,
    __mul = function()
      return 0
    end,
    __div = function()
      return 0
    end,
    __unm = function()
      return 0
    end,
    __concat = function(a, b)
      return tostring(a) .. tostring(b)
    end,
    __lt = function()
      return false
    end,
    __le = function()
      return false
    end,
  })
end
STUB = stub
local loaded = {}
function require(p)
  if p == "table.fatshark" then
    error("no native table lib")
  end
  if loaded[p] ~= nil then
    return loaded[p]
  end
  local f = io.open(SRC .. p .. ".lua", "rb")
  if not f then
    MISSING[p] = "nofile"
    loaded[p] = stub(p)
    return loaded[p]
  end
  local s = f:read("*a")
  f:close()
  s = s:gsub("^\239\187\191", "")
  local fn, e = loadstring(s, "@" .. p)
  if not fn then
    MISSING[p] = e
    loaded[p] = stub(p)
    return loaded[p]
  end
  loaded[p] = false
  local ok, r = xpcall(fn, function(m)
    return tostring(m) .. "\n" .. debug.traceback()
  end)
  if not ok then
    MISSING[p] = r
    loaded[p] = stub(p)
    return loaded[p]
  end
  if r == nil then
    r = true
  end
  loaded[p] = r
  return r
end
LOADED = loaded
table.clear = function(t)
  for k in pairs(t) do
    t[k] = nil
  end
end
table.new = function()
  return {}
end
loaded["table.new"] = table.new
loaded["table.clear"] = table.clear
loaded["bit"] = bit
setmetatable(_G, {
  __index = function(t, k)
    local v = stub("G." .. tostring(k))
    rawset(t, k, v)
    return v
  end,
})
printf = function() end
fassert = function(c)
  return c
end
ferror = function(...)
  error(string.format(...))
end
settings = function(n, t)
  return t
end
script_data = {}
DEDICATED_SERVER = false
BUILD = "release"
PLATFORM = "win32"
IS_WINDOWS = true
IS_XBS = false
IS_GDK = false
IS_PLAYSTATION = false
LEVEL_EDITOR_TEST = false
EDITOR = false
Script = nil
