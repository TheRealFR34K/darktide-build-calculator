// Talent tree rules: what connects to what, and what you're allowed to take.
// "taken" is always a list of node ids.

const nodesById = tree => Object.fromEntries(tree.nodes.map(node => [node.id, node]));

const pointsSpent = (tree, taken) =>
  tree.nodes.reduce((total, node) => total + (taken.includes(node.id) ? node.cost || 0 : 0), 0);

// Keeps only the talents still connected to the start of the tree.
function dropUnreachable(tree, taken) {
  const nodes = nodesById(tree);
  const reached = new Set(tree.nodes.filter(node => node.ty === "start").map(node => node.id));

  let foundMore = true;
  while (foundMore) {
    foundMore = false;
    for (const id of taken) {
      if (nodes[id] && !reached.has(id) && nodes[id].par.some(parent => reached.has(parent))) {
        reached.add(id);
        foundMore = true;
      }
    }
  }
  return taken.filter(id => reached.has(id) && nodes[id].ty !== "start");
}

// Says why a talent can't be taken, or "" if it can.
function whyLocked(tree, taken, node) {
  if (node.ty === "start" || taken.includes(node.id)) return "";

  const nodes = nodesById(tree);
  const connected = node.par.some(id => nodes[id] && (nodes[id].ty === "start" || taken.includes(id)));
  if (!connected) return "Not connected yet";
  if (pointsSpent(tree, taken) + (node.cost || 0) > tree.pts) return "Out of points";
  if (node.q && pointsSpent(tree, taken) < node.q) return `Needs ${node.q} points spent first`;

  for (const id of taken) {
    const other = nodes[id];
    if (!other) continue;
    const sameGroup = node.ex && other.ex === node.ex;
    const incompatible = (node.inc && other.t === node.inc) || (other.inc && other.inc === node.t);
    if (sameGroup || incompatible) return `Can't go with ${other.n}`;
  }
  return "";
}

// Dropping a talent also drops everything that was only connected through it.
function toggleTalent(tree, taken, node) {
  if (node.ty === "start") return taken;
  if (taken.includes(node.id))
    return dropUnreachable(
      tree,
      taken.filter(id => id !== node.id),
    );
  return whyLocked(tree, taken, node) ? taken : [...taken, node.id];
}

const takenTalents = () => currentClass().nodes.filter(node => node.t && build.tal.includes(node.id));
// What the class has for free. Its starting aura and abilities are replaced once you take another.
function builtInTalents() {
  const takenTypes = new Set(takenTalents().map(node => node.ty));
  return currentClass().built.filter(talent => !takenTypes.has(talent.until_you_take));
}
const hasTalent = talent => takenTalents().some(node => node.t === talent);
