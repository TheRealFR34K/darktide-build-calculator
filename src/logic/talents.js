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

// The Sister has two slots for Acts of Faith, in place of an ability and a blitz.
const ACT_OF_FAITH = "ability_choice";
const MOST_ACTS_OF_FAITH = 2;

// Says which talent you'd have to drop to take this one, or "" if none of yours are in the way.
function whyBlocked(tree, taken, node) {
  if (node.ty === "start" || taken.includes(node.id)) return "";
  const others = tree.nodes.filter(other => taken.includes(other.id));

  for (const other of others) {
    const sameGroup = node.ex && other.ex === node.ex;
    const incompatible = (node.inc && other.t === node.inc) || (other.inc && other.inc === node.t);
    if (sameGroup || incompatible) return `Can't go with ${other.n}. Drop that first`;
  }

  const acts = others.filter(other => other.ty === ACT_OF_FAITH);
  if (node.ty === ACT_OF_FAITH && acts.length >= MOST_ACTS_OF_FAITH) {
    return `You can only have two Acts of Faith. Drop ${acts.map(act => act.n).join(" or ")} first`;
  }
  return "";
}

// Drops whatever breaks those rules, for builds saved or shared before they were checked. The first pick stays.
function dropBlocked(tree, taken) {
  const nodes = nodesById(tree);
  const allowed = [];
  for (const id of taken) if (nodes[id] && !whyBlocked(tree, allowed, nodes[id])) allowed.push(id);
  return dropUnreachable(tree, allowed);
}

// Says why a talent can't be taken, or "" if it can.
function whyLocked(tree, taken, node) {
  if (node.ty === "start" || taken.includes(node.id)) return "";
  const blocked = whyBlocked(tree, taken, node);
  if (blocked) return blocked;

  const nodes = nodesById(tree);
  const connected = node.par.some(id => nodes[id] && (nodes[id].ty === "start" || taken.includes(id)));
  if (!connected) return "Not connected yet";
  if (pointsSpent(tree, taken) + (node.cost || 0) > tree.pts) return "Out of points";
  if (node.q && pointsSpent(tree, taken) < node.q) return `Needs ${node.q} points spent first`;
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
