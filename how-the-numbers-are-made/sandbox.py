"""Starts a Lua runtime that can load Darktide's Lua files outside the game."""

from pathlib import Path

import lupa.luajit21 as luajit

LUA = Path(__file__).resolve().parent / "lua"


def run(lua, name):
    lua.execute((LUA / name).read_text(encoding="utf-8"))


def start(source):
    """source: a copy of github.com/Aussiemon/Darktide-Source-Code"""
    lua = luajit.LuaRuntime(unpack_returned_tuples=True, encoding="latin-1")
    lua.globals().SRC = str(source).replace("\\", "/") + "/"
    run(lua, "sandbox.lua")
    run(lua, "foundation.lua")
    return lua
