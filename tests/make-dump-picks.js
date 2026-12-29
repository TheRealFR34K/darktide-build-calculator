// Picks, for every weapon, which bar to leave at 60% so its cheat sheet scores lose the least: a real maxed roll.
// node tests/make-dump-picks.js   write data/dump-picks.json (then node tests/make-ratings.js and python make.py)
// Each roll is compared with the same weapon at 80% on every bar, column by column, and the average loss decides.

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

const picks = JSON.parse(vm.runInContext(`(() => {
  build = emptyBuild("veteran");
  const columns = rating => ({ ...rating.raw, burst: rating.burst });
  const picks = {};
  onDifficulty(SCORED_ON, () => {
    for (const weapon of GAME.weapons) {
      const options = Object.keys(weapon.dump || {});
      if (!options.length) continue;
      const full = columns(rateWeapon(weapon, same => same));
      let best = null;
      for (const stat of options) {
        const rolled = columns(rateWeapon(weapon, base => withDumpStat(base, stat)));
        const kept = Object.keys(full).filter(name => full[name] > 0).map(name => Math.min(1, rolled[name] / full[name]));
        const average = kept.reduce((total, share) => total + share, 0) / (kept.length || 1);
        // On a tie, the bar that changes the fewest numbers, so a bar the scores happen to miss (the Falchion's Damage
        // only feeds unpowered swings) isn't dumped. A bar that changes nothing here isn't tracked at all (heat), so it
        // doesn't win ties.
        const changes = Object.keys(weapon.dump[stat] || {}).length || Infinity;
        const better = !best || average > best.average + 1e-9 || (Math.abs(average - best.average) <= 1e-9 && changes < best.changes);
        if (better) best = { stat, average, changes };
      }
      picks[weapon.id] = best.stat;
    }
  });
  return JSON.stringify(picks);
})()`, sandbox));

fs.writeFileSync(path.join(root, "data", "dump-picks.json"), JSON.stringify(picks, null, 1) + "\n");
const counts = {};
for (const stat of Object.values(picks)) counts[stat] = (counts[stat] || 0) + 1;
console.log(`Wrote data/dump-picks.json (${Object.keys(picks).length} weapons)`);
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([stat, n]) => `${n} ${stat.replace("loc_stats_display_", "")}`).join(", "));
