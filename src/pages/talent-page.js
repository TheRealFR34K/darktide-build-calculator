// The talent tree, and Hive Scum's stimm lab, which works the same way.

const treeFor = isStimm => (isStimm ? currentClass().stim : currentClass());
const takenIn = isStimm => (isStimm ? build.stim : build.tal);

function talentPage(isStimm) {
  const tree = treeFor(isStimm);
  const taken = takenIn(isStimm);
  const place = treeLayout(tree, isStimm ? 1.15 : 0.82);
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
    else if (whyLocked(tree, taken, node)) state = " locked";
    const name = node.ty === "start" ? "Start" : node.n;
    return `<button class="node ty-${escapeHtml(node.ty)}${state}" style="left:${x - 45}px;top:${y - 20}px"
      data-node="${escapeHtml(node.id)}" data-stimm="${isStimm ? 1 : 0}">${escapeHtml(name)}</button>`;
  });

  return `
    <div class="bar">
      <b>${pointsSpent(tree, taken)} / ${tree.pts} points</b>
      <button data-action="${isStimm ? "clear-stimm" : "clear-talents"}">Clear</button>
      <span class="note">Click to take or drop. Hover or tap for the details.</span>
    </div>
    ${isStimm ? "" : classIconics()}
    <div id="talent-details">Point at a talent to read it.</div>
    <div class="talent-tree">
      <div style="position:relative;width:${place.width}px;height:${place.height}px">
        <svg width="${place.width}" height="${place.height}">${lines.join("")}</svg>
        ${buttons.join("")}
      </div>
    </div>`;
}

// What the class gets for free. The starting aura and abilities drop off once you pick another.
function classIconics() {
  const active = builtInTalents();
  const items = currentClass().built.map(talent => {
    const replaced = active.includes(talent) ? "" : " <em>(replaced by one you picked)</em>";
    return `<li><b>${gameText(talent.n)}</b>${replaced}<br>${gameText(talent.ds)}${hiddenDetails(talent)}</li>`;
  });
  return `<details class="class-iconics" open>
    <summary>Class Iconic: what every ${escapeHtml(currentClass().name)} gets for free</summary>
    <ul>${items.join("")}</ul>
  </details>`;
}

// Room for one talent box with a three-line name, and a gap. Matches .node in style.css.
const NODE_SPACE = { width: 96, height: 52 };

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
    <b>${gameText(node.n)}</b> <small>${escapeHtml(readableName(node.ty || ""))}</small><br>
    ${gameText(node.ds)}
    ${details ? `<br><small>Hidden details, from the game code</small>${details}` : ""}
    ${locked ? `<br><em>${escapeHtml(locked)}</em>` : ""}`;
}
