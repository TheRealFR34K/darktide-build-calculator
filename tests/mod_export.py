"""Checks that /build export in the mod writes the same code as the calculator's Copy code, byte for byte.

Run: python tests/mod_export.py
Needs node, and lupa (pip install lupa) for a Lua runtime. Set LUPA_PATH to a folder holding lupa if it isn't installed.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MOD = os.path.join(ROOT, "mod", "slash_build", "scripts", "mods", "slash_build", "slash_build.lua")

if os.environ.get("LUPA_PATH"):
    sys.path.insert(0, os.environ["LUPA_PATH"])

try:
    import lupa.luajit21 as lupa_runtime
except ImportError:
    try:
        import lupa.lua51 as lupa_runtime
    except ImportError:
        print("SKIPPED: lupa isn't installed, so the Lua side can't run.")
        sys.exit(2)

# The mod expects the game around it. Anything it touches at load time gets an empty stand-in.
STUBS = r"""
local function auto() return setmetatable({}, { __index = function (t, k) local v = auto(); rawset(t, k, v); return v end }) end
master_items = {}
fake_templates = {}
require = function (name)
  if name == "scripts/backend/master_items" then
    return { get_cached = function () return master_items end }
  elseif name == "scripts/utilities/weapon/weapon_template" then
    return { weapon_template_from_item = function (item) return fake_templates[item.name] end }
  end
  return auto()
end
local mod = { echo = function () end, info = function () end, localize = function (_, k) return k end, command = function () end, hook_safe = function () end }
CLASS = auto()
get_mod = function (name) if name == "slash_build" then return mod end end
table.sort = table.sort
return mod
"""


def lua_table(runtime, value):
    if isinstance(value, dict):
        t = runtime.table()
        for k, v in value.items():
            if v is not None:
                t[k] = lua_table(runtime, v)
        return t
    if isinstance(value, list):
        t = runtime.table()
        for i, v in enumerate(value, 1):
            if v is not None:
                t[i] = lua_table(runtime, v)
        return t
    return value


def main():
    cases = json.loads(subprocess.run(["node", os.path.join(HERE, "mod-export.js")], capture_output=True, text=True, check=True, encoding="utf-8").stdout)
    lua = lupa_runtime.LuaRuntime(unpack_returned_tuples=True, encoding="utf-8")
    mod = lua.execute(STUBS)
    with open(MOD, encoding="utf-8") as f:
        source = f.read()
    lua.execute(source)
    test = mod._test
    problems = []

    for case in cases:
        game = case["game"]
        picked = {}
        for key in ("tree", "stim"):
            if game[key]:
                game[key]["picked"] = {name: True for name in game[key]["picked"]}
        build = lua_table(lua, game)
        lua_code = test.write_code(build)
        if lua_code != case["js"]:
            problems.append(f"{case['cls']}: mod wrote {lua_code}, calculator wrote {case['js']}")
        if not case["roundTrip"]:
            problems.append(f"{case['cls']}: the calculator didn't read its own code back the same")
        if not test.read_code(lua_code):
            problems.append(f"{case['cls']}: the mod can't read the code it wrote")

    # Curio rolls go to the calculator's closest choice; the dump stat is the lowest roll.
    g = lua.globals()
    g.master_items["tough"] = lua_table(lua, {"trait": "gadget_innate_toughness_increase"})
    g.master_items["health"] = lua_table(lua, {"trait": "gadget_innate_health_increase"})
    g.master_items["stam"] = lua_table(lua, {"trait": "gadget_stamina_increase"})
    curio_checks = [("tough", 1.0, "t17"), ("tough", 0.74, "t16"), ("tough", 0.6, "t15"), ("tough", 0.0, "t15"),
                    ("health", 1.0, "h21"), ("health", 0.7, "h19"), ("health", 0.75, "h21"), ("stam", 0.3, "s3")]
    for trait, value, want in curio_checks:
        item = lua_table(lua, {"traits": [{"id": trait, "value": value}]})
        got = test.curio_kind(item)
        if got != want:
            problems.append(f"curio {trait} at {value}: got {got}, want {want}")
    if test.curio_kind(lua_table(lua, {"traits": []})) is not None:
        problems.append("an empty curio should give no kind")

    g.fake_templates["w"] = lua_table(lua, {"base_stats": {"a": {"display_name": "loc_a"}, "b": {"display_name": "loc_b"}, "c": {"display_name": "loc_c"}}})
    stat_checks = [([("a", 0.8), ("b", 0.6), ("c", 0.8)], "loc_b"), ([("a", 0.8), ("b", 0.8), ("c", 0.8)], "")]
    for stats, want in stat_checks:
        item = lua_table(lua, {"name": "w", "base_stats": [{"name": n, "value": v} for n, v in stats]})
        got = test.lowest_stat(item)
        if got != want:
            problems.append(f"dump stat for {stats}: got {got!r}, want {want!r}")

    for p in problems:
        print("FAILED  " + p)
    print(f"{len(problems)} problems" if problems else f"All {len(cases)} classes: the mod's export code matches the calculator's byte for byte, and both read it back.")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
