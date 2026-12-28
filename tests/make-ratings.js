// Works out the cheat sheet scores for every class once, so the page doesn't have to on every visit.
// node tests/make-ratings.js          write data/ratings.json (run python make.py after)
// node tests/make-ratings.js --check  fail if data/ratings.json isn't what the code works out now
// The scores don't depend on anyone's build: always Havoc 40, no talents, no mode picks (logic/ratings.js).

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const fakeElement = () => ({ innerHTML: "", textContent: "", scrollLeft: 0, scrollTop: 0 });
const sandbox = vm.createContext({
  console, structuredClone, atob, escape,
  document: { querySelector: fakeElement, addEventListener() {} },
  localStorage: {},
});
const page = fs.readFileSync(path.join(root, "index.html"), "utf8");
const start = page.indexOf("<script>") + "<script>".length;
vm.runInContext(page.slice(start, page.indexOf("</script>", start)), sandbox, { filename: "index.html" });

const fresh = vm.runInContext(`(() => {
  for (const key of Object.keys(ratingCache)) delete ratingCache[key];
  const picked = { cls: build.cls, parries: view.perfectParries };
  for (const cls of Object.keys(GAME.classes)) {
    build = emptyBuild(cls);
    for (const parries of [false, true]) {
      view.perfectParries = parries;
      onDifficulty(SCORED_ON, () => { weaponRatings("melee"); weaponRatings("ranged"); });
    }
  }
  view.perfectParries = picked.parries;
  // Only what the page reads (cheat-sheet-page.js peakText): the full builds behind each score would be tens of MB.
  const names = list => list.map(({ name }) => ({ name }));
  const slim = ({ raw, score, burst, peaks }) => ({
    raw, score, burst,
    peaks: Object.fromEntries(Object.entries(peaks).map(([rival, peak]) => [rival, peak.attack
      ? { damage: peak.damage, attack: { label: peak.attack.label }, perks: names(peak.perks), blessings: names(peak.blessings), shares: peak.shares }
      : peak])),
  });
  const slimSet = set => Object.fromEntries(Object.entries(set).map(([id, rating]) => [id, slim(rating)]));
  return JSON.stringify(Object.fromEntries(Object.keys(ratingCache).sort().map(key => [key, slimSet(ratingCache[key])])));
})()`, sandbox);

const file = path.join(root, "data", "ratings.json");
if (process.argv.includes("--check")) {
  const saved = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
  if (saved !== fresh) {
    console.log("data/ratings.json is OUT OF DATE. Run: node tests/make-ratings.js, then python make.py");
    process.exit(1);
  }
  console.log("Saved cheat sheet scores match the code.");
} else {
  fs.writeFileSync(file, fresh + "\n");
  console.log(`Wrote data/ratings.json (${Object.keys(JSON.parse(fresh)).length} sets, ${(fresh.length / 1024).toFixed(0)} KB)`);
}
