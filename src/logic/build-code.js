// Packs a build into a short code for sharing and for the /build mod.
//
// The game's chat box only holds 200 characters, so names are sent as short hashes.
// shortHash() and the layout must stay the same as in the mod (mod/slash_build), or codes stop working.
//
//   GUS1.class.talents.stimm.melee.ranged.curio.curio.curio.!checksum.name

const CODE_VERSION = "GUS1";
const CODE_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const NOTHING = "~~~";
const TALENTS_PER_LETTER = 6;

function shortHash(text, length) {
  let hash = 0;
  for (const character of text) hash = (hash * 131 + character.charCodeAt(0)) % 16777213;

  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_LETTERS[hash % 64];
    hash = Math.floor(hash / 64);
  }
  return code;
}

const hashOrNothing = id => (id ? shortHash(id, 3) : NOTHING);
const sortedNodeIds = tree => tree.nodes.map(node => node.id).sort();

// One bit per talent, six to a letter. The hash in front catches codes made for a different tree.
function packTree(tree, taken) {
  const ids = sortedNodeIds(tree);
  const letters = Array(Math.ceil(ids.length / TALENTS_PER_LETTER)).fill(0);
  ids.forEach((id, index) => {
    if (taken.includes(id)) letters[Math.floor(index / TALENTS_PER_LETTER)] |= 1 << (index % TALENTS_PER_LETTER);
  });
  return shortHash(ids.join(""), 3) + letters.map(value => CODE_LETTERS[value]).join("");
}

function unpackTree(tree, code) {
  const ids = sortedNodeIds(tree);
  if (code.slice(0, 3) !== shortHash(ids.join(""), 3)) return null;
  return ids.filter((id, index) => {
    const letter = code[3 + Math.floor(index / TALENTS_PER_LETTER)];
    return (CODE_LETTERS.indexOf(letter) >> (index % TALENTS_PER_LETTER)) & 1;
  });
}

function packWeapon({ id, d: dumpStat, b: blessings, p: perks }) {
  const parts = [...perks, ...blessings];
  if (id && dumpStat) parts.push(dumpStat);
  return (id ? shortHash(id, 4) : NOTHING + "~") + parts.map(hashOrNothing).join("");
}

function makeBuildCode(source) {
  const tree = GAME.classes[source.cls];
  const body = [
    CODE_VERSION,
    source.cls,
    packTree(tree, source.tal),
    tree.stim && source.stim.length ? packTree(tree.stim, source.stim) : "",
    packWeapon(source.m),
    packWeapon(source.r),
    ...source.cur.map(curio => curio.t.padEnd(3, "~") + curio.p.map(hashOrNothing).join("")),
  ].join(".");

  const name = source.name.trim().replace(/\s+/g, "_").replace(/\W/g, "").slice(0, 24);
  return `${body}.!${shortHash(body, 3)}.${name}`;
}

// Returns a build, or null if the code is damaged or from a different version of the game.
function readBuildCode(code) {
  const match = code.match(/(GUS1\..*?)\.!(...)\.?(\w*)/);
  if (!match) return readOldBuildCode(code);

  const [, body, checksum, name] = match;
  const [, classId, talents, stimm, melee, ranged, ...curios] = body.split(".");
  const tree = GAME.classes[classId];
  if (shortHash(body, 3) !== checksum || !tree) return null;

  const taken = unpackTree(tree, talents);
  if (!taken) return null;

  return {
    ...emptyBuild(classId),
    name: name.replace(/_/g, " "),
    tal: taken,
    stim: (tree.stim && stimm && unpackTree(tree.stim, stimm)) || [],
    m: unpackWeapon(melee, "melee"),
    r: unpackWeapon(ranged, "ranged"),
    cur: curios.map(curio => ({
      t: curio.slice(0, 3).replace(/~/g, ""),
      p: splitHashes(curio.slice(3)).map(hash => findByHash(perksFor("gadget_common"), hash)),
    })),
  };
}

const splitHashes = text => text.match(/.{3}/g) || [];
const findByHash = (options, hash) => options.find(option => shortHash(option.id, 3) === hash)?.id || "";

function unpackWeapon(code, slot) {
  const weapon = GAME.weapons.find(option => shortHash(option.id, 4) === code.slice(0, 4));
  const [perk1, perk2, blessing1, blessing2, dumpStat] = splitHashes(code.slice(4));
  const dumped = dumpStat && weapon?.stats.find(stat => shortHash(stat.k, 3) === dumpStat);
  return {
    id: weapon?.id || "",
    d: dumped?.k || "",
    p: [perk1, perk2].map(hash => findByHash(perksFor(slot), hash)),
    b: [blessing1, blessing2].map(hash => findByHash(blessingsFor(weapon), hash)),
  };
}

// The first codes were just the whole build as base64.
const readOldBuildCode = code => JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
