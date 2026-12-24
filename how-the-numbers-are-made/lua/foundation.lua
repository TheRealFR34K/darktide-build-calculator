-- Loads the game's own basic helpers on top of the sandbox.

Script = {
  new_table = function()
    return {}
  end,
  new_array = function()
    return {}
  end,
  new_map = function()
    return {}
  end,
  type_name = function()
    return ""
  end,
}
Math = setmetatable({
  random = math.random,
  clamp = function(v, a, b)
    return math.max(a, math.min(b, v))
  end,
}, {
  __index = function(t, k)
    return math[k]
  end,
})
for _, p in ipairs({ "error", "class", "table", "math", "string" }) do
  require("scripts/foundation/utilities/" .. p)
end
settings = function(n, t)
  return t
end
