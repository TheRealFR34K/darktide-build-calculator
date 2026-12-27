// Draws the page and reacts to clicks. Everything redraws from "build" and "view" after each change.

// What you're looking at. None of this is part of the build.
const view = {
  tab: "build",

  // What's picked on the Maelstrom, Havoc, Mortis Trials and Expedition tabs (logic/modes.js), and a note after picks get cleared.
  modes: { maelstrom: {}, havoc: {}, mortis: {}, expedition: {} },
  modeNote: "",

  // Event missions
  event: false,
  shrines: 0,
  inCircle: false,

  // Damage I deal
  enemy: "chaos_ogryn_executor",
  aim: "head",
  far: 0,
  stagger: 0,
  side: "front",
  brittleness: 0,
  states: {},
  abilityActive: false,
  debuffs: {},
  weakBoss: false,
  rotten: false,
  shrineBoss: false,
  marks: {},
  showHits: false,
  tickStacks: {},

  // Enemy stagger
  midAttack: false,
  showExtraStagger: false,
  combo: ["light", "light", "heavy"],

  // Enemy damage on me
  attacker: "Crusher",
  attack: null,
  countBy: "hits",
  hits: 1,
  seconds: 5,
  accuracy: 100,
  movement: "stand",
  startToughness: 100,
  recklessAttacker: false,

  // Toughness: how often each source happens
  recovery: {},

  // Cheat sheet
  slot: "melee",
  sort: "Infested",
  worstFirst: false,
  ignoreMeta: false,
  perfectParries: false,
  search: "",
};

const PAGES = {
  build: { name: "Build", draw: buildPage },
  talents: { name: "Talents", draw: () => talentPage(false) },
  stim: { name: "Stim lab", draw: () => talentPage(true), isShown: () => !!currentClass().stim },
  dealt: { name: "Damage I deal", draw: damageDealtPage },
  taken: { name: "Enemy damage on me", draw: damageTakenPage },
  stagger: { name: "Enemy stagger", draw: staggerPage },
  back: { name: "Toughness", draw: toughnessPage },
  maelstrom: { name: "Maelstrom", draw: maelstromPage, mode: "maelstrom" },
  havoc: { name: "Havoc", draw: havocPage, mode: "havoc" },
  mortis: { name: "Mortis Trials", draw: mortisPage, mode: "mortis" },
  expedition: { name: "Expeditions", draw: expeditionPage, mode: "expedition" },
  sheet: { name: "Cheat sheet", draw: cheatSheetPage },
};
const isPageShown = page => !page.isShown || page.isShown();

/* ---- Saved builds, kept in this browser only ---- */

const savedBuilds = {
  read() {
    try {
      return JSON.parse(localStorage.dtBuilds || "{}");
    } catch {
      return {};
    }
  },
  write(builds) {
    try {
      localStorage.dtBuilds = JSON.stringify(builds);
    } catch {
      // Private windows can block saving. saveBuild() checks and tells you.
    }
  },
};

// Starred weapons on the cheat sheet. The copy in memory is for windows that can't save.
const favouriteWeapons = {
  list: null,
  read() {
    if (this.list) return this.list;
    try {
      const saved = JSON.parse(localStorage.dtFavourites || "[]");
      this.list = Array.isArray(saved) ? saved : [];
    } catch {
      this.list = [];
    }
    return this.list;
  },
  toggle(id) {
    const list = this.read();
    this.list = list.includes(id) ? list.filter(other => other !== id) : [...list, id];
    try {
      localStorage.dtFavourites = JSON.stringify(this.list);
    } catch {
      // Still works until the page closes.
    }
  },
};

function rememberCurrentBuild() {
  try {
    localStorage.dtLast = JSON.stringify(build);
  } catch {
    // Not worth interrupting anyone over.
  }
}

/* ---- Drawing ---- */

// Trying every build takes a second or two, so pages show up first and get their scores right after.
function ratingsOrWait(slot) {
  const ready = () => onDifficulty(SCORED_ON, () => areRatingsReady(slot));
  const ratings = () => onDifficulty(SCORED_ON, () => weaponRatings(slot));
  if (ready()) return view.ignoreMeta ? scoredWithoutMeta(ratings()) : ratings();
  setTimeout(() => {
    if (ready()) return;
    ratings();
    draw();
  }, 30);
  return null;
}

function draw() {
  applyDumpStats();
  dropLockedModes();
  if (!isPageShown(PAGES[view.tab])) view.tab = "build";

  const oldTree = find(".talent-tree");
  const scroll = oldTree && { left: oldTree.scrollLeft, top: oldTree.scrollTop };

  find("#top").innerHTML = header();
  find("#main").innerHTML = PAGES[view.tab].draw();

  const tree = find(".talent-tree");
  if (tree && scroll) Object.assign(tree, { scrollLeft: scroll.left, scrollTop: scroll.top });
  else if (tree) tree.scrollLeft = (tree.scrollWidth - tree.clientWidth) / 2;
  rememberCurrentBuild();
}

function header() {
  const classes = CLASS_IDS.map(id => [id, GAME.classes[id].name]);
  const difficulties = DIFFICULTIES.map(difficulty => [difficulty.id, difficulty.n]);
  const readyMade = Object.keys(READY_MADE).map(name => ["p:" + name, name]);
  const saved = Object.keys(savedBuilds.read()).map(name => ["s:" + name, name]);
  const buildMenu = `${option("", "Load a build", "")}
    <optgroup label="Ready-made">${optionList(readyMade)}</optgroup>
    <optgroup label="Yours">${optionList(saved)}</optgroup>`;

  // A mode's tab is greyed out on difficulties it doesn't have, and says why.
  const tabButton = (id, page) => {
    const locked = page.mode ? modeLock(page.mode) : "";
    const classes = [view.tab === id && "on", page.mode && "mode-tab", locked && "locked", activeMode() === page.mode && "live"];
    const lockedBits = locked ? ` disabled title="${escapeHtml(locked)}"` : "";
    return `<button data-tab="${id}" class="${classes.filter(Boolean).join(" ")}"${lockedBits}>${page.name}</button>`;
  };
  const tabs = Object.entries(PAGES)
    .filter(([, page]) => isPageShown(page))
    .map(([id, page]) => tabButton(id, page));

  return `
    <h1>FR34K's Darktide Build Calculator
      <small class="version">${GAME.ver ? `for Darktide ${escapeHtml(GAME.ver)}` : ""}</small></h1>
    <div class="bar">
      <label>Class ${dropdown("cls", optionList(classes, build.cls))}</label>
      <label>Difficulty ${dropdown("diff", optionList(difficulties, build.diff))}</label>
      ${missionSwitches()}
      <label>Build <input type="text" value="${escapeHtml(build.name)}" data-field="name" placeholder="Name it"></label>
      <button data-action="save">Save</button>
      ${dropdown("load", buildMenu)}
      <button data-action="delete">Delete</button>
      <button data-action="copy">Copy code</button>
      <button data-action="paste">Paste code</button>
      <button data-action="new">New</button>
      <span id="message"></span>
    </div>
    <nav>${tabs.join("")}</nav>
    ${modeBanner()}`;
}

const viewSwitch = (setting, text) =>
  `<label><input type="checkbox" data-toggle="${setting}" ${view[setting] ? "checked" : ""}> ${text}</label>`;

// The live event's switches. Maelstrom, Havoc, the Mortis Trials and Expeditions have their own tabs.
function missionSwitches() {
  if (!canHaveEvent()) return "";
  const eventSwitch = viewSwitch("event", `Event: ${escapeHtml(GAME.event.n)}`);
  if (!view.event) return eventSwitch;
  const shrines = [0, 1, 2, 3].map(count => [String(count), String(count)]);
  return `${eventSwitch}
    <label>Shrines defended ${dropdown("v.shrines", optionList(shrines, String(view.shrines)))}</label>
    ${viewSwitch("inCircle", "Inside a shrine's circle")}`;
}

function showMessage(text) {
  const box = find("#message");
  if (box) box.textContent = text;
}

/* ---- Changing things ---- */

function changeClass(classId) {
  build = { ...emptyBuild(classId), diff: build.diff, cur: build.cur };
}

function loadFromMenu(choice) {
  const name = choice.slice(2);
  if (choice.startsWith("p:")) loadReadyMade(name);
  else if (choice) loadBuild(savedBuilds.read()[name]);
}

function changeWeapon(hand, id) {
  build[hand] = { ...emptyWeapon(), id, p: build[hand].p };
}

// field is a path such as "cur.0.p.2".
function setBuildField(field, value) {
  const keys = field.split(".");
  const last = keys.pop();
  const parent = keys.reduce((part, key) => part[key], build);
  parent[last] = value;
}

function changeField(field, value) {
  if (field === "cls") changeClass(value);
  else if (field === "load") loadFromMenu(value);
  else if (field === "m.id" || field === "r.id") changeWeapon(field[0], value);
  else if (field === "v.shrines") view.shrines = Number(value);
  else if (field.startsWith("v.")) view[field.slice(2)] = value;
  else setBuildField(field, value);
}

function changeSetting(input) {
  const { setting } = input.dataset;
  if (setting === "search") view.search = input.value;
  else view[setting] = clamp(Number(input.value) || 0, Number(input.min) || 0, Number(input.max) || 1e9);
}

document.addEventListener("change", ({ target }) => {
  const {
    field,
    setting,
    state,
    brittleness,
    debuff,
    debuffStacks,
    switch: buff,
    stacks,
    recovery,
    toggle,
    tick,
    mark,
    modePick,
    modeShare,
  } = target.dataset;
  const number = Number(target.value) || 0;
  const stacksIfChecked = target.checked ? Number(target.dataset.max) : 0;

  if (field) changeField(field, target.value);
  else if (setting) changeSetting(target);
  else if (state) view.states[state] = target.checked;
  else if (toggle) view[toggle] = target.checked;
  else if (mark) view.marks[mark] = target.checked;
  else if (modePick) pickModeFrom(modePick, target.checked);
  else if (modeShare) pickModeFrom(modeShare + "|share", Number(target.value));
  else if (tick) view.tickStacks[tick] = number;
  else if (brittleness) view.brittleness = number;
  else if (debuff) view.debuffs[debuff] = stacksIfChecked;
  else if (debuffStacks) view.debuffs[debuffStacks] = number;
  else if (buff) build.on[buff] = stacksIfChecked;
  else if (stacks) build.on[stacks] = number;
  else if (recovery) view.recovery[recovery] = Math.max(0, number);
  else return;
  draw();
});

// "mortis|hordes_buff_x" or "mortis|hordes_buff_x|on": the mode, then what's picked on its tab.
function pickModeFrom(key, value) {
  const [kind, ...rest] = key.split("|");
  pickModifier(kind, rest.join("|"), value);
}

/* ---- Buttons ---- */

function saveBuild() {
  const name = build.name.trim();
  if (!name) return showMessage("Name it first.");
  savedBuilds.write({ ...savedBuilds.read(), [name]: build });
  draw();
  showMessage(savedBuilds.read()[name] ? "Saved." : "Your browser blocked saving. Use Copy code instead.");
}

function deleteBuild() {
  const builds = savedBuilds.read();
  if (!builds[build.name]) return showMessage("That build isn't saved.");
  if (!confirm(`Delete "${build.name}"?`)) return;
  delete builds[build.name];
  savedBuilds.write(builds);
  draw();
  showMessage("Deleted.");
}

async function copyCode() {
  const code = makeBuildCode(build);
  try {
    await navigator.clipboard.writeText(code);
    showMessage("Copied. In game: /build, a space, then paste.");
  } catch {
    prompt("Copy this:", code);
  }
}

function pasteCode() {
  const code = prompt("Paste a build code. In game, /build export (from the /build mod) copies your equipped build as one:");
  if (!code) return;
  let worked = false;
  try {
    // A code has no difficulty in it, so the one you're on stays.
    const pasted = readBuildCode(code);
    if (pasted) pasted.diff = build.diff;
    worked = loadBuild(pasted);
  } catch {
    // Not a build code at all.
  }
  draw();
  showMessage(worked ? "Loaded." : "That code didn't work.");
}

function maxAllBuffs() {
  for (const source of buffSources()) {
    for (const buff of source.b) {
      if (isAlwaysOn(buff)) continue;
      const key = switchKey(source, buff);
      build.on[key] = Math.max(build.on[key] || 0, buff.m || 1);
    }
  }
}

// These change something and then need a redraw.
const REDRAW_ACTIONS = {
  new: () => (build = emptyBuild(build.cls)),
  "clear-talents": () => (build.tal = []),
  "modes-off": clearModes,
  "clear-stimm": () => (build.stim = []),
  "all-off": () => (build.on = {}),
  "all-on": maxAllBuffs,
  "combo-undo": () => view.combo.pop(),
  "combo-clear": () => (view.combo = []),
};
const OTHER_ACTIONS = { save: saveBuild, delete: deleteBuild, copy: copyCode, paste: pasteCode };

function clickTalent(nodeId, isStimm) {
  clearTimeout(restTimer);
  const tree = treeFor(isStimm);
  const node = tree.nodes.find(option => option.id === nodeId);
  build[isStimm ? "stim" : "tal"] = toggleTalent(tree, takenIn(isStimm), node);
  if (node.ty !== "start") draw();
  showTalentDetails(nodeId, isStimm);
}

function useWeapon(id) {
  changeWeapon(handOf(baseWeapons[id]), id);
  view.tab = "build";
  draw();
}

// Phones can't hover, so tapping a score shows its build under the weapon's name. Tapping it again hides it.
function showScoreBuild(score) {
  const cell = score.closest("tr").cells[0];
  const shown = find(".score-build", cell);
  const text = `${score.closest("td").dataset.label}: ${score.title}`;
  shown?.remove();
  if (shown?.textContent === text) return;
  const details = document.createElement("small");
  details.className = "score-build";
  details.textContent = text;
  cell.append(details);
}

document.addEventListener("click", ({ target }) => {
  const score = target.closest("td .score");
  if (score?.title) showScoreBuild(score);
  const button = target.closest("button");
  if (!button) return;
  const { tab, weapon, node, stimm, action, combo, sort, star } = button.dataset;

  if (tab) {
    view.tab = tab;
    draw();
  } else if (weapon) {
    useWeapon(weapon);
  } else if (star) {
    favouriteWeapons.toggle(star);
    draw();
  } else if (sort) {
    view.worstFirst = sort === view.sort && !view.worstFirst;
    view.sort = sort;
    draw();
  } else if (combo) {
    view.combo.push(combo);
    draw();
  } else if (node) {
    clickTalent(node, stimm === "1");
  } else if (REDRAW_ACTIONS[action]) {
    REDRAW_ACTIONS[action]();
    draw();
  } else {
    OTHER_ACTIONS[action]?.();
  }
});

const showNode = node => showTalentDetails(node.dataset.node, node.dataset.stimm === "1");

document.addEventListener("focusin", ({ target }) => {
  const node = target.closest?.(".node");
  if (node) showNode(node);
});

// A marked talent has a link in the box above the tree. Passing over other talents on the way to it mustn't
// change the box, so then you have to rest on one for a moment.
const REST_MS = 400;
let restTimer;

document.addEventListener("mouseover", ({ target }) => {
  clearTimeout(restTimer);
  const node = target.closest?.(".node");
  if (!node) return;
  if (find("#talent-details .bug-tag")) restTimer = setTimeout(showNode, REST_MS, node);
  else showNode(node);
});

/* ---- Start ---- */

try {
  loadBuild(JSON.parse(localStorage.dtLast || "null"));
} catch {
  // Nothing saved, or the browser blocks storage.
}
// Keeps a folded section the way you left it when the page redraws.
document.addEventListener(
  "toggle",
  ({ target }) => {
    if (target.dataset?.remember) view[target.dataset.remember] = target.open;
  },
  true,
);

draw();
