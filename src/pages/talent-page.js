// The talent tree, and Hive Scum's stimm lab, which works the same way.

const treeFor = isStimm => (isStimm ? currentClass().stim : currentClass());
const takenIn = isStimm => (isStimm ? build.stim : build.tal);

// The game's own talent icons (TALENT_ICONS, from data/talent-icons.json). With them the tree sits at the game's
// exact positions; without them (file removed) it falls back to name boxes spread out so the names fit.
const iconFor = (node, isStimm) =>
  TALENT_ICONS.icons[TALENT_ICONS.nodes[isStimm ? "broker_stimm" : build.cls]?.[node.id]];
const treeHasIcons = (tree, isStimm) => tree.nodes.some(node => iconFor(node, isStimm));
const ICON_TREE_SCALE = 0.7;
// Icon size in the game's own units, before ICON_TREE_SCALE.
const ICON_SIZE = { stat: 50, start: 56, keystone: 80, ability: 74, ability_choice: 74, tactical: 74, aura: 74 };
const iconSize = node => (ICON_SIZE[node.ty] ?? 62) * ICON_TREE_SCALE;

function talentPage(isStimm) {
  const tree = treeFor(isStimm);
  const taken = takenIn(isStimm);
  const withIcons = treeHasIcons(tree, isStimm);
  const place = withIcons ? iconTreeLayout(tree) : treeLayout(tree, isStimm ? 1.15 : 0.82);
  const nodes = nodesById(tree);
  const isTaken = node => node.ty === "start" || taken.includes(node.id);

  const lines = tree.nodes.flatMap(node =>
    node.ch
      .filter(id => nodes[id])
      .map(id => {
        const from = place.position(node);
        const to = place.position(nodes[id]);
        const isLit = isTaken(node) && taken.includes(id);
        return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" class="${isLit ? "on" : ""}"></line>`;
      }),
  );

  const buttons = tree.nodes.map(node => {
    const { x, y } = place.position(node);
    let state = "";
    if (isTaken(node)) state = " on";
    else if (whyBlocked(tree, taken, node)) state = " locked blocked";
    else if (whyLocked(tree, taken, node)) state = " locked";
    const name = node.ty === "start" ? "Start" : node.n;
    const bug = knownBug(node.t);
    if (bug) state += " flagged " + bug;
    const icon = withIcons && iconFor(node, isStimm);
    if (withIcons) {
      const size = iconSize(node);
      const inside = icon ? `<img src="data:image/webp;base64,${icon}" alt="">` : node.ty === "start" ? "Start" : "";
      return `<button class="node icon ty-${escapeHtml(node.ty)}${state}" aria-label="${escapeHtml(name)}"
        style="left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px"
        data-node="${escapeHtml(node.id)}" data-stimm="${isStimm ? 1 : 0}">${inside}</button>${bugBadge(node, bug, x + size / 2 - 8, y - size / 2 - 8)}`;
    }
    return `<button class="node ty-${escapeHtml(node.ty)}${state}" style="left:${x - 45}px;top:${y - 20}px"
      data-node="${escapeHtml(node.id)}" data-stimm="${isStimm ? 1 : 0}">${escapeHtml(name)}</button>${bugBadge(node, bug, x + 37, y - 28)}`;
  });

  return `
    <div class="bar">
      <b>${pointsSpent(tree, taken)} / ${tree.pts} points</b>
      <button data-action="${isStimm ? "clear-stimm" : "clear-talents"}">Clear</button>
      <span class="note">Click to take or drop. Hover or tap for the details. ${withIcons ? "A red dashed ring" : "Crossed out"} means it can't go with something you have. <b class="bug-mark">!</b> means it doesn't do what it says. ${keetPageLink(KEET_SECTIONS[build.cls], "Keet's bug list for this class")}</span>
    </div>
    ${isStimm ? "" : loadoutBox() + buggedBox()}
    <div id="talent-details" role="tooltip"></div>
    <div class="talent-tree${withIcons ? " with-icons" : ""}">
      <div style="position:relative;width:${place.width}px;height:${place.height}px">
        <svg width="${place.width}" height="${place.height}">${lines.join("")}</svg>
        ${buttons.join("")}
      </div>
    </div>
    ${withIcons ? `<p class="note icon-credit">Talent icons © Fatshark / Games Workshop.</p>` : ""}`;
}

// The "!" on a bugged talent: a link of its own to Keet's write-up (the talent's own card if it has one).
function bugBadge(node, bug, left, top) {
  if (!bug) return "";
  const section = talentNotes(node.t)[0]?.card ?? KEET_SECTIONS[build.cls];
  const what = bug === "bug" ? "Bugged" : "Text is off";
  return `<a class="node-bug ${bug}" href="${KEET_BUG_PAGE}#${section}" target="_blank" rel="noopener"
    style="left:${left}px;top:${top}px" title="${what}: open Keet's page" aria-label="${what}: ${escapeHtml(node.n)}, open Keet's page">!</a>`;
}

const bugTag = talentId => bugWord(knownBug(talentId));
const keetLink = () => keetPageLink(KEET_SECTIONS[build.cls]);

// The talents you have that don't do what they say. Keet's page has the details.
function buggedBox() {
  const flagged = [...builtInTalents(), ...takenTalents()].filter(talent => knownBug(talent.t));
  if (!flagged.length) return "";
  const list = flagged
    .map(talent => {
      // One marker per talent: the game-wide notes go inside the same pop-up instead of a second "!".
      const notes = talentNotes(talent.t).map(entry => `${escapeHtml(entry.what)} ${keetPageLink(entry.card, "Details on Keet's page")}.`);
      return `<li>${gameText(talent.n)} ${bugTip(knownBug(talent.t), [...notes, `Found by Keet. ${keetLink()}.`].join("<br>"))}</li>`;
    })
    .join("");
  return `<section class="bugged">
    <h3>Not working as described in your build</h3>
    <ul>${list}</ul>
    <p>Found by Keet. ${keetLink()}. We checked these in the game's code, not in the game.</p>
  </section>`;
}

// The game-wide bugs that touch this talent, each with a link to its own card.
const talentNoteText = talentId =>
  talentNotes(talentId)
    .map(entry => `<br><small>${bugWord(entry.kind)} ${escapeHtml(entry.what)} ${keetPageLink(entry.card, "Details on Keet's page")}.</small>`)
    .join("");

// What the box above the tree shows. The Sister picks two Acts of Faith in place of a blitz and an ability.
const LOADOUT_SLOTS = [
  ["Blitz", "tactical"],
  ["Aura", "aura"],
  ["Ability", "ability"],
  ["Acts of Faith", "ability_choice"],
  ["Keystone", "keystone"],
];

// What fills each slot right now: your picks, or what the class starts with until you pick. Then its upgrades.
function currentLoadout() {
  const { nodes, built } = currentClass();
  const taken = takenTalents();
  return LOADOUT_SLOTS.filter(([, type]) => [...nodes, ...built].some(t => t.ty === type || t.until_you_take === type)).map(
    ([name, type]) => {
      const picked = taken.filter(node => node.ty === type);
      const free = builtInTalents().filter(talent => talent.until_you_take === type);
      return { name, talents: picked.length ? picked : free, upgrades: taken.filter(n => n.ty === type + "_modifier") };
    },
  );
}

// Kept short, because pointing at a talent in the tree shows everything about it.
function loadoutBox() {
  const describe = talent => `<b>${gameText(talent.n)}</b><br>${gameText(talent.ds)}`;
  const slots = currentLoadout().map(({ name, talents, upgrades }) => {
    const main = talents.map(talent => `<div>${describe(talent)}</div>`).join("") || "<div><em>None picked yet</em></div>";
    const names = upgrades.map(upgrade => gameText(upgrade.n)).join(", ");
    return `<section><h3>${name}</h3>${names ? `<p>With ${names}</p>` : ""}${main}</section>`;
  });
  const passives = currentClass().built.filter(talent => !talent.until_you_take);
  if (passives.length) {
    const list = passives.map(talent => `<div>${describe(talent)}</div>`).join("");
    slots.push(`<section class="always-on"><h3>Always on for every ${escapeHtml(currentClass().name)}</h3>${list}</section>`);
  }
  return `<details class="loadout" open>
    <summary>Your current loadout</summary>
    <div class="loadout-slots">${slots.join("")}</div>
  </details>`;
}

// Room for one talent box with a three-line name, and a gap. Matches .node in style.css.
const NODE_SPACE = { width: 106, height: 64 };

// The game's talents sit closer together than our boxes are wide, so the tree gets stretched until none touch.
// Taller is better than wider, because you already scroll down.
function stretchToFit(nodes, scale) {
  const pairs = nodes.flatMap((a, index) =>
    nodes.slice(index + 1).map(b => ({ x: Math.abs(a.x - b.x), y: Math.abs(a.y - b.y) })),
  );
  const fits = (across, down) =>
    pairs.every(({ x, y }) => x * across >= NODE_SPACE.width || y * down >= NODE_SPACE.height);
  const tallest = scale * 1.25;
  for (let across = scale; across < scale * 3; across += 0.02) {
    for (let down = scale; down <= tallest; down += 0.02) if (fits(across, down)) return { across, down };
  }
  return { across: scale, down: scale };
}

// The game's own positions, 1:1, just shrunk: icons are small enough that nothing needs spreading out.
function iconTreeLayout(tree) {
  const xs = tree.nodes.map(node => node.x);
  const ys = tree.nodes.map(node => node.y);
  const edge = 50;
  const left = Math.min(...xs) - edge;
  const top = Math.min(...ys) - edge;
  return {
    width: (Math.max(...xs) - left + edge) * ICON_TREE_SCALE,
    height: (Math.max(...ys) - top + edge) * ICON_TREE_SCALE,
    position: node => ({ x: (node.x - left) * ICON_TREE_SCALE, y: (node.y - top) * ICON_TREE_SCALE }),
  };
}

// Fits the game's own node positions onto the page.
function treeLayout(tree, scale) {
  const { across, down } = stretchToFit(tree.nodes, scale);
  const xs = tree.nodes.map(node => node.x);
  const ys = tree.nodes.map(node => node.y);
  const left = Math.min(...xs) - 60;
  const top = Math.min(...ys) - 50;
  return {
    width: (Math.max(...xs) - left + 150) * across,
    height: (Math.max(...ys) - top + 90) * down,
    position: node => ({ x: (node.x - left) * across + 45, y: (node.y - top) * down + 20 }),
  };
}

function showTalentDetails(nodeId, isStimm) {
  const tree = treeFor(isStimm);
  const node = tree.nodes.find(option => option.id === nodeId);
  const locked = whyLocked(tree, takenIn(isStimm), node);
  const details = hiddenDetails(node);

  const box = find("#talent-details");
  if (!box) return;
  box.innerHTML = `
    <b>${gameText(node.n)}</b> <small>${escapeHtml(readableName(node.ty || ""))}</small> ${bugTag(node.t)}<br>
    ${gameText(node.ds)}
    ${knownClassBug(node.t) ? `<br><small>Found by Keet. ${keetLink()}.</small>` : ""}
    ${talentNoteText(node.t)}${talentNotes(node.t).length && !knownClassBug(node.t) ? `<br><small>Found by Keet.</small>` : ""}
    ${details ? `<br><small>Hidden details, from the game code</small>${details}` : ""}
    ${locked ? `<br><em>${escapeHtml(locked)}</em>` : ""}`;
}
