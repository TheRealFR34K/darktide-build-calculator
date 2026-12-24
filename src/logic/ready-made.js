// Example builds for the "Load a build" menu, by the names shown in the game.

const READY_MADE = {
  Meatgrinder: {
    classId: "veteran",
    melee: {
      weapon: "chainsword_p1_m1",
      blessings: ["Savage Sweep", "Bloodletter"],
      damagePerks: ["armored", "super_armor"],
    },
    ranged: {
      weapon: "Quickdraw Stub Revolver|Mk IIa",
      blessings: ["Hand-Cannon", "Point Blank"],
      damagePerks: ["armored", "berserker"],
    },
    talents: [
      "Out for Blood",
      "Confirmed Kill",
      "One Motion",
      "Close Order Drill",
      "Smoke Grenade",
      "Demolition Stockpile",
      "Trench Fighter Drill",
      "Iron Will",
      "Superiority Complex",
      "Serrated Blade",
      "Catch a Breath",
      "Close and Kill",
      "Voice of Command",
      "Duty and Honour",
      "Only In Death Does Duty End",
      "Tactical Awareness",
      "Close Quarters Killzone",
      "Bring it Down!",
      "Rending Strikes",
      "Reciprocity",
      "Desperado",
      "Exploit Weakness",
      "Skirmisher",
      "Agile Engagement",
      "Weapons Specialist",
      "Invigorated",
      "On Your Toes",
    ],
  },
  Falchion: {
    classId: "veteran",
    melee: {
      weapon: "Power Falchion|Mk IIb",
      blessings: ["Energy Leakage", "Wrath"],
      damagePerks: ["armored", "super_armor"],
    },
    ranged: {
      weapon: "autogun_p1_m1",
      blessings: ["", ""],
      damagePerks: ["armored", "berserker"],
    },
    talents: [
      "Out for Blood",
      "Confirmed Kill",
      "One Motion",
      "Close Order Drill",
      "Krak Grenade",
      "Demolition Stockpile",
      "Trench Fighter Drill",
      "Iron Will",
      "Superiority Complex",
      "Serrated Blade",
      "Catch a Breath",
      "Fire Team",
      "Voice of Command",
      "Duty and Honour",
      "Tactical Awareness",
      "Bring it Down!",
      "Rending Strikes",
      "Demolition Team",
      "Reciprocity",
      "Desperado",
      "Exploit Weakness",
      "Skirmisher",
      "Agile Engagement",
      "Duck and Dive",
      "Weapons Specialist",
      "Invigorated",
      "On Your Toes",
    ],
  },
};

// Loads one. Returns the names it couldn't find, so a game update that renames something gets noticed.
function loadReadyMade(name) {
  const plan = READY_MADE[name];
  build = emptyBuild(plan.classId);
  build.name = name;

  const missing = [];
  build.tal = talentIdsByName(plan.talents, missing);
  fillStatNodes(currentClass(), build.tal);
  build.m = weaponByName(plan.melee, missing);
  build.r = weaponByName(plan.ranged, missing);
  return missing;
}

function talentIdsByName(names, missing) {
  const ids = [];
  for (const name of names) {
    const node = currentClass().nodes.find(
      option => option.ty !== "start" && option.n?.toLowerCase() === name.toLowerCase() && !ids.includes(option.id),
    );
    if (node) ids.push(node.id);
    else missing.push(name);
  }
  return ids;
}

// Spends the points left over on the small stat nodes under the aura.
function fillStatNodes(tree, taken) {
  const nodes = nodesById(tree);
  const isUnderAura = node =>
    node.par.some(id => taken.includes(id) && (nodes[id].ty === "aura" || nodes[id].ty === "stat"));

  for (let row = 0; row < 4; row++) {
    for (const node of tree.nodes) {
      const isFree = node.ty === "stat" && !taken.includes(node.id) && pointsSpent(tree, taken) < tree.pts;
      if (isFree && isUnderAura(node)) taken.push(node.id);
    }
  }
}

// plan.weapon is a weapon id, or "Family|Mark".
function weaponByName(plan, missing) {
  const [family, mark] = plan.weapon.split("|");
  const weapon =
    baseWeapons[plan.weapon] || GAME.weapons.find(option => option.family === family && option.mark === mark);
  if (!weapon) {
    missing.push(plan.weapon);
    return emptyWeapon();
  }

  const blessings = plan.blessings.map(name => {
    const blessing = blessingsFor(weapon).find(option => option.n === name);
    if (name && !blessing) missing.push(name);
    return blessing?.id || "";
  });
  const perks = plan.damagePerks.map(armour => {
    const perk = perksFor(weapon.slot).find(option => option.b.some(buff => buff.s === armour + "_damage"));
    return perk?.id || "";
  });
  return { id: weapon.id, d: "", b: blessings, p: perks };
}
