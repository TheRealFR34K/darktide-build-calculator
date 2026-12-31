"""Reads every number the calculator uses out of Darktide's code and writes game.json.

    python read_game.py <data folder> <Darktide-Source-Code folder>

The data folder needs the item list and English text taken from an installed copy of the game.
Those aren't included here, so this is mostly for reading.
"""

import json
import pickle
import re
import subprocess
import sys
from pathlib import Path

import released
import sandbox

HERE = Path(__file__).parent
CLASSES = ["veteran", "zealot", "psyker", "ogryn", "adamant", "broker", "cryptic", "dauntless"]
ROLL = 0.8  # a maxed weapon has its stats at 80%

# Debuffs on an enemy that raise everyone's damage: class, talent, buff.
TEAM_DEBUFFS = [
    ("veteran", "veteran_improved_tag", "veteran_improved_tag_debuff"),
    ("psyker", "psyker_discharge_damage_debuff", "psyker_discharge_damage_debuff"),
    (
        "psyker",
        "psyker_chain_lightning_improved_target_buff",
        "psyker_protectorate_spread_chain_lightning_interval_improved",
    ),
    ("zealot", "zealot_bled_enemies_take_more_damage", "zealot_bled_enemies_take_more_damage_effect"),
    ("ogryn", "ogryn_targets_recieve_damage_taken_increase_debuff", "ogryn_recieve_damage_taken_increase_debuff"),
    ("ogryn", "ogryn_staggering_increases_damage", "ogryn_staggering_damage_taken_increase"),
    ("ogryn", "ogryn_taunt_damage_taken_increase", "ogryn_taunt_increased_damage_taken_buff"),
    ("adamant", "adamant_staggering_enemies_take_more_damage", "adamant_staggering_enemies_take_more_damage"),
    ("adamant", "adamant_area_buff_drone", "adamant_drone_enemy_debuff"),
    (
        "broker",
        "broker_passive_toxin_infected_enemies_take_increased_damage",
        "broker_passive_toxin_infected_enemies_take_increased_damage_debuff",
    ),
    ("cryptic", None, "cryptic_servo_skull_debuff"),
    ("cryptic", "cryptic_overload_keystone_bigger_explosion", "cryptic_overload_keystone_increase_damage_taken_debuff"),
]

# The grenade or projectile behind each blitz that deals damage by itself.
GRENADES = {
    "veteran_frag_grenade": "frag_grenade",
    "veteran_krak_grenade": "krak_grenade",
    "zealot_flame_grenade": "fire_grenade",
    "zealot_throwing_knives": "zealot_throwing_knives",
    "psyker_grenade_throwing_knives": "psyker_throwing_knives",
    "ogryn_grenade_box": "ogryn_grenade_box",
    "ogryn_box_explodes": "ogryn_grenade_box_cluster",
    "ogryn_grenade_frag": "ogryn_grenade_frag",
    "ogryn_grenade_friend_rock": "ogryn_grenade_friend_rock",
    "adamant_grenade": "adamant_grenade",
    "adamant_grenade_improved": "adamant_grenade",
    "broker_blitz_missile_launcher": "broker_missile",
    "broker_blitz_tox_grenade": "tox_grenade",
}
WORTH_SHOWING = 10  # a grenade bumping into someone does 2 damage, which only adds clutter

# What the random test hits pass to the game's damage function, by its parameter names.
DAMAGE_ARGUMENTS = {
    "charge_level": "ch",
    "breed_or_nil": "BRD", "hit_zone_name": "ZONE", "damage_profile": "p", "target_settings": "ts",
    "lerp_values": "lv", "power_level": "pl", "is_critical_strike": "cr", "hit_weakspot": "wk",
    "dropoff_scalar": "dr", "attack_type": "at", "attacker_stat_buffs": "sb", "target_stat_buffs": "TSB",
    "target_buff_extension": "TBE", "armor_type": "arm", "target_index": "ti", "hit_shield": "false",
    "is_backstab": "ST_.side=='back'", "is_flanking": "ST_.side=='flank'", "target_stagger_count": "0",
    "stagger_count": "0", "num_triggered_staggers": "ST_.stag>0 and 1 or 0",
    "is_attacked_unit_suppressed": "ST_.supp", "auto_completed_action": "false",
    "damage_type": "DT_", "stagger_impact": "ST_.stag", "distance": "dr==1 and 60 or 0",
}  # fmt: skip


def text_id(key):
    """The game stores its text under the top half of a MurmurHash64A of the text's name."""
    mask, mult = (1 << 64) - 1, 0xC6A4A7935BD1E995
    data = key.encode()
    value = len(data) * mult & mask
    whole = len(data) // 8 * 8
    for i in range(0, whole, 8):
        part = int.from_bytes(data[i : i + 8], "little") * mult & mask
        part = (part ^ part >> 47) * mult & mask
        value = (value ^ part) * mult & mask
    if data[whole:]:
        value = (value ^ int.from_bytes(data[whole:], "little")) * mult & mask
    value = (value ^ value >> 47) * mult & mask
    return (value ^ value >> 47) >> 32


class Game:
    """Calls the functions in lua/read-game.lua and turns their answers into Python."""

    def __init__(self, source, texts):
        self.source = source
        self.texts = texts
        self.lua = sandbox.start(source)
        self.globals = self.lua.globals()
        self.globals.PYLOC = lambda key: (self.text(str(key)) or "").encode("utf-8").decode("latin-1") or None
        sandbox.run(self.lua, "read-game.lua")
        sandbox.run(self.lua, "weapon-card.lua")
        sandbox.run(self.lua, "ticks-and-grenades.lua")
        sandbox.run(self.lua, "mission-modifiers.lua")
        sandbox.run(self.lua, "game-modes.lua")

    def text(self, key):
        return self.texts.get(text_id(key))

    def ask(self, function, *args):
        answer = self.globals[function](*args)
        return None if answer is None else self.convert(answer)

    def convert(self, value):
        return json.loads(self.globals.J(value).encode("latin-1").decode("utf-8", "replace"))

    def errors(self):
        return dict(self.globals.ERR.items())


def flatten(value, path=()):
    if isinstance(value, (dict, list)):
        for key, item in value.items() if isinstance(value, dict) else enumerate(value):
            yield from flatten(item, path + (key,))
    else:
        yield path, value


def dump_stat_changes(game, template, weapon):
    """What changes when one stat sits at 60 and the other four at 80."""
    normal = dict(flatten(weapon))
    changes = {}
    for stat in weapon["stats"]:
        dumped = dict(flatten(game.ask("weapon", template, ROLL, stat["k"])))
        assert dumped.keys() == normal.keys(), (template, stat)
        changed = {}
        for path, value in dumped.items():
            if value != normal[path]:
                changed.setdefault("/".join(map(str, path[:-1])), {})[path[-1]] = value
        changes[stat["k"]] = changed
    return changes


# These have their own blessings, even though they share the Kickback's name in the files.
BLESSING_FAMILIES = {"ogryn_thumper_p1_m2": "ogryn_thumper_p2", "ogryn_thumper_p1_m3": "ogryn_thumper_p3"}


def read_weapons(game, weapons):
    found = []
    for item in weapons:
        weapon = game.ask("weapon", item["tmpl"], ROLL)
        if weapon is None:
            print("no template", item["tmpl"])
            continue
        assert len({stat["k"] for stat in weapon["stats"]}) == len(weapon["stats"]) == 5, (item["id"], weapon["stats"])
        weapon["dump"] = dump_stat_changes(game, item["tmpl"], weapon)
        weapon.update({key: item[key] for key in ("id", "fam", "slot", "cls", "family", "pattern", "mark")})
        found.append(weapon)
    return found


def read_blessings_and_perks(game, traits, weapons):
    """The item list has leftovers nobody can get, so which weapon gets which blessing comes from blessing-lists.json.
    That file is the list Hadron shows, saved from the running game."""
    families = sorted({weapon["fam"] for weapon in weapons})
    lists = json.loads((HERE / "blessing-lists.json").read_text(encoding="utf-8"))
    blessings = {family: [] for family in families}

    for family in families:
        for path in lists.get(family) or blessings_by_item_tag(traits, family):
            item = traits[path]
            blessing = game.ask("trait", item["trait"], item["description"] or "")
            if blessing is None:
                continue
            blessing["n"] = game.text(item["display_name"] or "") or path.split("/")[-1].replace("_", " ")
            blessing["id"] = item["trait"]
            blessings[family].append(blessing)

    live_switches = {switch for weapon in weapons for switch in released.release_switches(weapon["flags"])}
    perks = []
    for path, item in traits.items():
        flags = item.get("feature_flags")
        if item["item_type"] != "PERK" or not flags or not released.release_switches(flags) <= live_switches:
            continue
        perk = game.ask("trait", item["trait"], item["description"] or "")
        if perk is not None:
            perks.append({**perk, "id": item["trait"], "g": path.split("/")[3]})
    return blessings, perks


def blessings_by_item_tag(traits, family):
    """A guess for new weapons that aren't in blessing-lists.json yet."""
    print(f"{family} isn't in blessing-lists.json, so its blessings are a guess")
    return [
        path
        for path, item in traits.items()
        if item["item_type"] == "TRAIT" and family in (item.get("weapon_type_restriction") or [])
    ]


def read_classes(game):
    classes = {}
    for name in CLASSES:
        classes[name] = game.ask("talents", name)
        classes[name]["base"] = game.ask("arch", name)
        classes[name]["built"] = game.ask("built_in", name) or []
        classes[name]["stim"] = game.ask("talents", name, True) or None
        classes[name]["abil"] = game.ask("abil", name) or []
    return classes


REGEN = "combat_ability_resource_regen_modifier"
CHASTISE_STATS = {
    "auto_chastise_faith_gen": [REGEN],
    "auto_chastise_abilities": [
        "combat_ability_resource_cost_per_use_modifier",
        "combat_ability_resource_consumed_multiplier",
        "grenade_ability_resource_cost_per_use_modifier",
    ],
    "auto_chastise_damage_taken_faith": ["damage_taken_percentage_absorbed_by_combat_ability_resource"],
    "auto_chastise": ["melee_power_level_modifier", "movement_speed"],
}


def fix_sister_talents(tree, timers):
    """The Sister's keystones keep all their effects in one shared buff. This gives each talent only its own part."""

    def faith_regen(talent, source, kind, max_stacks):
        return [
            {
                "s": REGEN,
                "v": source["v"],
                "m": max_stacks,
                "d": source["d"],
                "k": kind,
                "b": talent,
                "ty": "additive_multiplier",
            }
        ]

    for node in tree["nodes"]:
        talent = node.get("t") or ""
        effects = node.get("b") or []
        effects = list(effects.values()) if isinstance(effects, dict) else effects
        name = talent.replace("dauntless_keystone_", "")

        if "auto_chastise" in name:
            own_stats = CHASTISE_STATS.get(name, [])
            effects = [
                effect
                for effect in effects
                if effect["s"] != "combat_ability_resource_regen_multiplier"
                and (effect["b"] != "dauntless_keystone_auto_chastise" or name == "auto_chastise")
                and (effect["b"] != "dauntless_keystone_auto_chastise_stack" or effect["s"] in own_stats)
            ]
        elif name == "radiance_linger":
            effects = []
        elif "radiance" in name:
            shared = "dauntless_keystone_radiance_stack"
            is_main = name == "radiance"
            effects = [e for e in effects if e["b"] != shared or is_main != (e["s"] == "damage_vs_burning")]
            for effect in effects:
                if effect["b"] == shared:
                    effect["m"] = 25 if effect["k"] == "stack" else effect.get("m")
                    if effect["s"] == "damage_taken_multiplier":
                        effect["v"] = 0.75
        elif name == "increased_ability_resource_regen_health_scaling":
            low, high = timers["pen"]
            effects = [dict(effects[0], v=low), dict(effects[0], v=round(high - low, 4), k="scale")]
        elif talent == "dauntless_passive_melee_kills_increase_ability_resource_restored":
            effects = faith_regen(talent, timers["ard"], "stack", timers["ard"]["m"])
        elif talent == "dauntless_passive_elite_and_special_ranged_kills_increase_ability_resource_restored":
            effects = faith_regen(talent, timers["apo"], "proc", 1)
        node["b"] = effects


def read_team_debuffs(game, classes):
    debuffs = []
    for class_id, talent, buff in TEAM_DEBUFFS:

        def gives_debuff(node):
            if talent is None:
                return "Servo-Skull" in str(node.get("n"))
            is_drone = buff == "adamant_drone_enemy_debuff" and node.get("n") == "Nuncio-Aquila"
            return node.get("t") == talent or is_drone

        nodes = [node for node in classes[class_id]["nodes"] if gives_debuff(node)]
        effects = game.ask("debf", buff) or []
        if nodes and effects:
            name = nodes[0]["n"] if talent else "Servo-Skull"
            debuffs.append({"c": class_id, "n": name, "id": buff, "e": effects})
        else:
            print("DEBUFF MISSING", class_id, talent, buff)
    return debuffs


def pick(value, keys):
    return {key: item for key, item in (value or {}).items() if key in keys}


def read_blitz(game):
    """Stamina, dodges and toughness regen while holding a blitz. A grenade is the same as empty hands."""
    keys = ("stam", "dodge", "tr", "td", "sprint")
    blitz = {name: pick(game.ask("weapon", name, 0.5), keys) for name in ("unarmed", "frag_grenade", "psyker_smite")}
    assert blitz.pop("unarmed") == blitz["frag_grenade"]
    return blitz


def read_grenades(game):
    grenades = {}
    for talent, name in GRENADES.items():
        found = game.ask("grenade", name)
        parts = [part for part in found["p"] if part["t"][0]["d"] >= WORTH_SHOWING]
        if name == "ogryn_grenade_box_cluster":
            bomblets = game.ask("grenade", "ogryn_grenade_box_cluster_grenade")["p"]
            parts += [{**part, "l": "each bomblet, " + part["l"]} for part in bomblets if "blast" in part["l"]]
        grenades[talent] = {"p": parts, "boss": found.get("boss")}
    grenades["zealot_flame_grenade"]["pool"] = game.ask("fire_pool")
    grenades["cryptic_flamethrower"] = {"p": [], "boss": None, "flame": game.ask("skull_flame")}
    return grenades


def tick_cases(game, grenades):
    """The game's own answers for bleed, burn and blasts. Uses the setup from damage_cases()."""
    blasts = {
        talent + str(index): game.lua.table(index, part["n"], part["pw"])
        for talent, grenade in grenades.items()
        for index, part in enumerate(grenade["p"])
        if "blast" in part["l"]
    }
    cases = []
    for case in game.ask("tick_cases", game.lua.table_from(blasts)):
        for key in ("sb", "tsb"):
            case[key] = case[key] if isinstance(case[key], dict) else {}
        if "grenade" in case:
            case["grenade"] = case["grenade"][: -len(str(case["part"]))]
        cases.append(case)
    return cases


def read_marks(game, marks):
    return [{**{k: v for k, v in mark.items() if k != "key"}, "n": game.text(mark["key"])} for mark in marks]


def read_event(game, event_id):
    """The live event, or None when there isn't one. Change it in in-play.json."""
    if event_id is None:
        return None
    if event_id != "saints_grudge":
        sys.exit(f"I don't know the event {event_id}. Set live_event to null in in-play.json to leave it out.")
    event = game.ask("event_saints_grudge")
    folder = Path(game.source) / "scripts/managers/mutator/mutators/mutator_gameplay"
    code = (folder / "mutator_gameplay_live_event_saints_grudge.lua").read_text(encoding="utf-8-sig")
    return {
        "n": game.text("loc_saints_grudge_name"),
        "marks": read_marks(game, event["marks"]),
        "brackets": [[bracket["threshold"], bracket["multiplier"]] for bracket in event["brackets"]],
        "bosses": re.findall(r'"(\w+)"', re.search(r"local BOSS_POOL = \{(.*?)\}", code, re.S)[1]),
        "bossHealth": float(re.search(r"OPTIONAL_HEALTH_MODIFIER = ([\d.]+)", code)[1]),
        "shrine": game.ask("buff_effects", "live_event_saints_grudge_shrine_buff"),
        "circle": game.ask("buff_effects", "live_event_saints_grudge_in_area_buff"),
    }


def stats_the_calculator_reads():
    """Stat names the calculator's own code uses, so a mode's bonus is only called counted when it really is."""
    code = "\n".join(path.read_text(encoding="utf-8") for path in (HERE.parent / "src" / "logic").glob("*.js"))
    known = set(re.findall(r"\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b", code))
    known |= set(re.findall(r'"([a-z][a-z0-9]*)"', code))  # one-word stats such as "damage"
    # Names the code puts together: a slot or armour in front of the rest ("melee" + "_attack_speed").
    armours = re.findall(r'"([a-z_]+)"', re.search(r"const ARMOUR_IDS = \[([^\]]*)\]", code).group(1))
    endings = set(re.findall(r'\+ "(_[a-z_]+)"', code)) | set(re.findall(r"`\$\{[^}]*\}(_[a-z_]+)`", code))
    for front in ["melee", "ranged", *armours]:
        known |= {front + ending for ending in endings}
    return known


def mark_counted(effects, known):
    for effect in effects or []:
        stat = effect["s"]
        effect["c"] = stat in known or bool(re.fullmatch(r"damage_taken_by_\w+_multiplier", stat))


def read_modes(game, in_play):
    """What the Maelstrom, Havoc, Mortis Trials and Expedition tabs offer."""
    known = stats_the_calculator_reads()
    mortis = game.ask("mode_mortis")
    for buff in mortis["buffs"]:
        for kind in ("fx", "sw", "lerp", "sub"):
            mark_counted(buff.get(kind), known)
        buff["d"] = re.sub(r"\{#[^}]*\}", "", buff.get("d") or "")  # colour tags
    source = Path(game.source) / "scripts"
    shoot = (source / "extension_systems/behavior/nodes/actions/bt_shoot_action.lua").read_text(encoding="utf-8-sig")
    havoc_code = (source / "utilities/havoc.lua").read_text(encoding="utf-8-sig")
    fading = re.search(r"havoc_rank >= (\d+) and havoc_rank <= (\d+) then.*?havoc_rank >= (\d+) then", havoc_code, re.S)
    havoc = game.ask("mode_havoc", game.lua.table(*in_play["havoc_circumstances"]))
    havoc["fading"] = [int(fading[1]), int(fading[3])]
    havoc["auricShots"] = float(re.search(r"is_auric\(\) then\s+cooldown = cooldown \* ([\d.]+)", shoot)[1])
    return {
        "maelstrom": game.ask("mode_maelstrom", game.lua.table(*in_play["maelstrom_missions"])),
        "havoc": havoc,
        "mortis": mortis,
        "expedition": game.ask("mode_expedition"),
    }


def game_version(source):
    log = subprocess.run(["git", "-C", source, "log", "-1", "--format=%s"], capture_output=True, text=True).stdout
    return (re.findall(r"\d+\.\d+\.\d+", log) or [""])[0]


def damage_cases(game, templates):
    """Random hits with the game's own answers, in the format the tests use."""
    code = (Path(game.source) / "scripts/utilities/attack/damage_calculation.lua").read_text(encoding="utf-8-sig")
    parameters = re.search(r"DamageCalculation.calculate = function \((.*?)\)", code)[1].split(", ")
    setters = " ".join(f"r[{i}]={DAMAGE_ARGUMENTS.get(name, 'nil')};" for i, name in enumerate(parameters, 1))
    sandbox.run(game.lua, "damage-cases.lua")
    game.lua.execute(
        f"NARG={len(parameters)}; function ARGS(p,ts,lv,pl,cr,wk,dr,at,sb,arm,ti,ch) local r={{}}; {setters} return r end"
    )

    armours = ["unarmored", "armored", "resistant", "berserker", "super_armor", "disgustingly_resilient"]
    as_dict = lambda value: value if isinstance(value, dict) else {}
    cases = []
    for hit in game.ask("refs", game.lua.table(*sorted(templates))):
        # This launcher fires a projectile, so its leftover direct hit is never used.
        if (hit["w"], hit["a"]) == ("ogryn_thumper_p1_m2", "action_shoot_hip"):
            continue
        state = {key: value for key, value in hit["st"].items() if value and key != "stag"}
        if hit["st"].get("stag"):
            state["stagger"] = hit["st"]["stag"]
        cases.append({
            "weapon": hit["w"], "action": hit["a"], "targetIndex": hit["ti"], "armour": armours[hit["arm"] - 1],
            "enemy": hit["b"], "crit": hit["c"], "weakspot": hit["k"], "far": bool(hit.get("far")),
            "stats": as_dict(hit["sb"]), "onEnemy": as_dict(hit["tsb"]), "state": state, "expected": hit["v"],
        })  # fmt: skip
    return cases


def main(data, source):
    game = Game(source, pickle.loads((data / "strings.pkl").read_bytes()))
    traits = released.read_json(data / "traits_items.json")
    weapons, unconfirmed = released.split_weapons(released.read_json(data / "weplist.json"), data)
    for weapon in weapons:
        weapon["fam"] = BLESSING_FAMILIES.get(weapon["id"], weapon["fam"])

    blessings, perks = read_blessings_and_perks(game, traits, weapons)
    classes = read_classes(game)
    timers = game.ask("timers")
    fix_sister_talents(classes["dauntless"], timers)

    all_enemies = game.ask("breeds")
    in_play = released.read_json(HERE / "in-play.json")
    known = released.known_enemies(data)
    shown = known - set(in_play["hidden_enemies"])
    unknown = {enemy["id"] for enemy in all_enemies} - known

    result = {
        "weapons": read_weapons(game, weapons),
        "fams": blessings,
        "classes": classes,
        "breeds": [enemy for enemy in all_enemies if enemy["id"] in shown],
        "perks": perks,
        "timers": timers,
        "psyblitz": {
            name: pick(game.ask("weapon", name, ROLL), ("vent", "wc"))
            for name in ("psyker_smite", "psyker_throwing_knives", "psyker_chain_lightning")
        },
        "blitz": read_blitz(game),
        "threats": [
            attack
            for attack in game.ask("threats")
            if attack["b"] not in unknown and attack["b"] not in in_play["hidden_enemies"]
        ],
        "havoc": game.ask("havoc"),
        "debuffs": read_team_debuffs(game, classes),
        "ticks": game.ask("ticks"),
        "grenades": read_grenades(game),
        "abilities": game.ask("ability_parts"),
        "lasts": game.ask("blitz_lasts"),
        "bosses": game.ask("bosses"),
        "maelstrom": game.ask("maelstrom"),
        "rotten": game.ask("rotten_armour"),
        "stagger": {**game.ask("stagger_settings"), "tougher": game.ask("tougher_balance")},
        "marks": read_marks(game, game.ask("blight_marks")),
        "event": read_event(game, in_play["live_event"]),
        "modes": read_modes(game, in_play),
        "ver": game_version(source),
    }
    hidden = [["weapon", w["id"], f"{w['pattern']} {w['mark']} {w['family']}"] for w in unconfirmed]
    hidden += [["enemy", e["id"], e["n"]] for e in all_enemies if e["id"] in unknown and e.get("n")]
    cases = damage_cases(game, {weapon["tmpl"] for weapon in weapons})
    result["ticks"] = sorted(result["ticks"], key=lambda tick: tick["n"])
    ticking = tick_cases(game, result["grenades"])
    staggering = game.ask(
        "stagger_cases",
        game.lua.table(*sorted(weapon["tmpl"] for weapon in weapons)),
        game.lua.table(*sorted(enemy["id"] for enemy in result["breeds"] if enemy["balance"].get("lasts"))),
        2000,
    )

    errors = game.errors()
    for name, error in list(errors.items())[:25]:
        print("  ", name, str(error)[:170].replace("\n", " | "))
    print(
        "version",
        result["ver"],
        "weapons",
        len(result["weapons"]),
        "enemies",
        len(result["breeds"]),
        "test hits",
        len(cases) + len(ticking) + len(staggering),
    )
    if errors:
        sys.exit(f"{len(errors)} errors")

    def save(name, text):
        (data / name).write_text(text, encoding="utf-8", newline="\n")

    save("game.json", json.dumps(result, ensure_ascii=False))
    save("hidden.json", json.dumps(hidden, ensure_ascii=False))
    save("damage-cases.json", "[\n" + ",\n".join(map(json.dumps, cases + ticking + staggering)) + "\n]\n")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(Path(sys.argv[1]), sys.argv[2])
