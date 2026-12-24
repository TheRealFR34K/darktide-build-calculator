"""Keeps unreleased content out of the calculator.

A weapon needs a real name, a class that can use it, a mastery track in the live game,
and no release switch that hasn't been confirmed. Enemies come from a list of ones people have met.
"""

import json
import re
import sqlite3


def read_json(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def release_switches(flags):
    return {flag for flag in flags or [] if flag.startswith("FEATURE_") and flag != "FEATURE_item_retained"}


def weapons_with_mastery(data):
    """Reads the live mastery tracks from the game's download cache, or the last saved list."""
    saved = data / "mastery.json"
    query = """select body from resources where url like '%tracks/category/mastery%'
               order by created_at desc"""
    try:
        cache = sqlite3.connect(data / "hc.db")
        body = cache.execute(query).fetchone()[0]
        cache.close()
        families = {track["data"]["pattern"] for track in json.loads(body)["tracks"]}
    except Exception:
        return set(read_json(saved))
    saved.write_text(json.dumps(sorted(families)))
    return families


def split_weapons(weapons, data):
    """Returns (released, unconfirmed). Placeholders are in neither."""
    confirmed = set(read_json(data / "confirmed_live.json", []))
    with_mastery = weapons_with_mastery(data)
    released, unconfirmed = [], []
    for weapon in weapons:
        has_name = weapon["family"] and not weapon["family"].startswith("*")
        has_mark = re.match(r"M(k|K) ?\w+", weapon["mark"] or "")
        if not (weapon["cls"] and weapon["tmpl"] and has_name and has_mark):
            continue
        needs_confirming = release_switches(weapon["flags"]) and weapon["id"] not in confirmed
        if weapon["fam"] in with_mastery and not needs_confirming:
            released.append(weapon)
        else:
            unconfirmed.append(weapon)
    return released, unconfirmed


def known_enemies(data):
    return set(read_json(data / "known_enemies.json"))
