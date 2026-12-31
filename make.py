"""Puts index.html together from src/ and data/. Needs only Python.

python make.py          write index.html
python make.py --check  fail if index.html isn't exactly what src/ and data/ produce
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
RATINGS = ROOT / "data" / "ratings.json"
DUMPS = ROOT / "data" / "dump-picks.json"
# Fatshark's talent icons, made by ../talent-icons/pack.py. Delete this file to take them all out again.
ICONS = ROOT / "data" / "talent-icons.json"

# Order matters: each file can use the ones before it.
SCRIPTS = [
    "logic/format.js",
    "logic/data.js",
    "logic/talent-fixes.js",
    "logic/known-bugs.js",
    "logic/modes.js",
    "logic/build.js",
    "logic/talents.js",
    "logic/stats.js",
    "logic/ability.js",
    "logic/damage.js",
    "logic/attacks.js",
    "logic/heat.js",
    "logic/stagger.js",
    "logic/combo.js",
    "logic/uptime.js",
    "logic/peak.js",
    "logic/ratings.js",
    "logic/build-ratings.js",
    "logic/survival.js",
    "logic/handling.js",
    "logic/recharge.js",
    "logic/ticks.js",
    "logic/mission.js",
    "logic/kills.js",
    "logic/ability-effects.js",
    "logic/build-code.js",
    "pages/html.js",
    "pages/hidden-details.js",
    "pages/terms.js",
    "pages/build-page.js",
    "pages/breakdown.js",
    "pages/recharge-cards.js",
    "pages/ability-box.js",
    "pages/weapon-cards.js",
    "pages/talent-page.js",
    "pages/damage-dealt-page.js",
    "pages/damage-taken-page.js",
    "pages/stagger-page.js",
    "pages/toughness-page.js",
    "pages/cheat-sheet-page.js",
    "pages/mode-pages.js",
    "app.js",
]


def read(path):
    return path.read_text(encoding="utf-8")


def make_page(data=ROOT / "data" / "game.json", extra_script=""):
    scripts = [f"/* ===== {name} ===== */\n{read(SRC / name)}" for name in SCRIPTS]
    parts = {
        "{{styles}}": read(SRC / "style.css"),
        "{{scripts}}": "\n".join(scripts) + extra_script,
        # "</" inside the data would end the <script> early.
        "{{data}}": read(data).strip().replace("</", "<\\/"),
        # The cheat sheet scores, worked out ahead of time by tests/make-ratings.js.
        "{{ratings}}": (read(RATINGS).strip() if RATINGS.exists() else "{}").replace("</", "<\\/"),
        "{{dumps}}": read(DUMPS).strip() if DUMPS.exists() else "{}",
        "{{icons}}": read(ICONS).strip() if ICONS.exists() else '{"icons":{},"nodes":{}}',
    }
    page = read(SRC / "page.html")
    for placeholder, content in parts.items():
        page = page.replace(placeholder, content)
    return page


if __name__ == "__main__":
    index = ROOT / "index.html"
    if "--check" in sys.argv:
        if read(index) != make_page():
            sys.exit("index.html does NOT match the source. Run: python make.py")
        print("index.html matches the source.")
    else:
        index.write_text(make_page(), encoding="utf-8", newline="\n")
        print("Wrote index.html")
