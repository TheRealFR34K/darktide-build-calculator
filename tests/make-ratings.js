// Works out the cheat sheet scores for every class once, so the page doesn't have to on every visit.
// node tests/make-ratings.js          write data/ratings.json (run python make.py after)
// node tests/make-ratings.js --check  fail if data/ratings.json isn't what the code works out now
// node tests/make-ratings.js --serial do it all in this one process (slow; the result is the same)
// --out=<file> writes (or checks) that file instead of data/ratings.json
// --only=<weaponId,...> works out just those weapons and puts them into the saved file, leaving every other weapon as
//   it is. Safe because the score bands are fixed: one weapon's numbers never change another's score. Run --check after.
// The scores don't depend on anyone's build: always Havoc 40, no talents, no mode picks (logic/ratings.js).
//
// Each class runs in its own child process (up to WORKERS at once), and the parent merges what they work out. A set's
// key isn't per class (classes with the same crit and stamina share one), so two workers can work out the same set:
// they always agree, and the parent keeps one. Keys are sorted before writing, so the file is the same as a serial run.

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { spawn } = require("child_process");

const root = path.join(__dirname, "..");
const WORKERS = Math.max(1, Math.min(8, os.cpus().length - 2));

function loadPage() {
  const fakeElement = () => ({ innerHTML: "", textContent: "", scrollLeft: 0, scrollTop: 0 });
  const sandbox = vm.createContext({
    console, structuredClone, atob, escape,
    document: { querySelector: fakeElement, addEventListener() {} },
    localStorage: {},
  });
  const page = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const start = page.indexOf("<script>") + "<script>".length;
  vm.runInContext(page.slice(start, page.indexOf("</script>", start)), sandbox, { filename: "index.html" });
  return sandbox;
}

// Slims a weapon's rating to what the page reads (cheat-sheet-page.js peakText): the full builds behind each score
// would be tens of MB. Page code, run inside the sandbox.
const SLIM = `
  const names = list => list.map(({ name }) => ({ name }));
  const slim = ({ raw, score, peaks }) => ({
    raw, score,
    peaks: Object.fromEntries(Object.entries(peaks).map(([rival, peak]) => [rival, peak.attack
      ? { damage: peak.damage, attack: { label: peak.attack.label }, perks: names(peak.perks), blessings: names(peak.blessings), shares: peak.shares }
      : peak])),
  });`;

// Runs each = (cls, parries) over every class, both parry settings, on Havoc 40.
const EVERY_SETTING = `(classes, each) => {
  const picked = { cls: build.cls, parries: view.perfectParries };
  for (const cls of classes ?? Object.keys(GAME.classes)) {
    build = emptyBuild(cls);
    for (const parries of [false, true]) {
      view.perfectParries = parries;
      onDifficulty(SCORED_ON, each);
    }
  }
  view.perfectParries = picked.parries;
}`;

// Every set for these classes. Returns { key: set }.
function workOut(sandbox, classes) {
  return JSON.parse(vm.runInContext(`(() => {
    for (const key of Object.keys(ratingCache)) delete ratingCache[key];
    (${EVERY_SETTING})(${JSON.stringify(classes)}, () => { weaponRatings("melee"); weaponRatings("ranged"); });
    ${SLIM}
    const slimSet = set => Object.fromEntries(Object.entries(set).map(([id, rating]) => [id, slim(rating)]));
    return JSON.stringify(Object.fromEntries(Object.keys(ratingCache).map(key => [key, slimSet(ratingCache[key])])));
  })()`, sandbox));
}

// Just these weapons, in every set they belong to. Returns { key: { weaponId: rating } }.
function workOutOnly(sandbox, ids) {
  return JSON.parse(vm.runInContext(`(() => {
    ${SLIM}
    const ids = ${JSON.stringify(ids)};
    const missing = ids.filter(id => !baseWeapons[id]);
    if (missing.length) throw new Error("no such weapon: " + missing.join(", "));
    const sets = {};
    (${EVERY_SETTING})(null, () => {
      for (const id of ids) {
        const weapon = baseWeapons[id];
        const rating = rateWeapon(weapon);
        rating.score = scoresFrom(weapon.slot, rating.raw).score;
        (sets[ratingKey(weapon.slot)] ??= {})[id] = slim(rating);
      }
    });
    return JSON.stringify(sets);
  })()`, sandbox));
}

const sortedJson = sets => JSON.stringify(Object.fromEntries(Object.keys(sets).sort().map(key => [key, sets[key]])));

// A worker: work out its classes and write them to the file it was given.
const workerArg = process.argv.find(arg => arg.startsWith("--worker="));
if (workerArg) {
  const [classes, out] = workerArg.slice("--worker=".length).split("|");
  fs.writeFileSync(out, JSON.stringify(workOut(loadPage(), classes.split(","))));
  process.exit(0);
}

function runWorker(cls, out) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--max-old-space-size=6144", __filename, `--worker=${cls}|${out}`], { stdio: "inherit" });
    child.on("exit", code => (code === 0 ? resolve() : reject(new Error(`worker for ${cls} stopped with code ${code}`))));
  });
}

async function workOutInParallel() {
  const classes = vm.runInContext("Object.keys(GAME.classes)", loadPage());
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ratings-"));
  const queue = classes.slice();
  const sets = {};
  const startNext = async () => {
    while (queue.length) {
      const cls = queue.shift();
      const out = path.join(folder, `${cls}.json`);
      await runWorker(cls, out);
      for (const [key, set] of Object.entries(JSON.parse(fs.readFileSync(out, "utf8")))) {
        const text = JSON.stringify(set);
        if (key in sets && JSON.stringify(sets[key]) !== text) throw new Error(`two workers disagree on ${key}`);
        sets[key] = set;
      }
      fs.unlinkSync(out);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(WORKERS, classes.length) }, startNext));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return sets;
}

async function main() {
  const outArg = process.argv.find(arg => arg.startsWith("--out="));
  const file = outArg ? path.resolve(outArg.slice("--out=".length)) : path.join(root, "data", "ratings.json");
  const onlyArg = process.argv.find(arg => arg.startsWith("--only="));
  if (onlyArg) {
    const ids = onlyArg.slice("--only=".length).split(",").filter(Boolean);
    const sets = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const [key, ratings] of Object.entries(workOutOnly(loadPage(), ids))) {
      if (!sets[key]) throw new Error(`the saved file has no set ${key}: run the full make-ratings instead`);
      Object.assign(sets[key], ratings); // a weapon already there keeps its place in the set
    }
    fs.writeFileSync(file, sortedJson(sets) + "\n");
    console.log(`Updated ${ids.length} weapons in ${path.relative(root, file)}. Run python make.py, then --check.`);
    return;
  }
  const sets = process.argv.includes("--serial") ? workOut(loadPage(), null) : await workOutInParallel();
  const fresh = sortedJson(sets);
  if (process.argv.includes("--check")) {
    const saved = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
    if (saved !== fresh) {
      console.log(`${path.relative(root, file)} is OUT OF DATE. Run: node tests/make-ratings.js, then python make.py`);
      process.exit(1);
    }
    console.log("Saved cheat sheet scores match the code.");
  } else {
    fs.writeFileSync(file, fresh + "\n");
    console.log(`Wrote ${path.relative(root, file)} (${Object.keys(sets).length} sets, ${(fresh.length / 1024).toFixed(0)} KB)`);
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
