// Makes test builds for the /build export check: the build the calculator would code, plus the same build as the mod
// sees it in game (node names, trait names, the dump stat's display name). Prints JSON for tests/mod_export.py.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const fakeElement = () => ({ innerHTML: "", textContent: "", scrollLeft: 0, scrollTop: 0 });
const sandbox = vm.createContext({
  console,
  structuredClone,
  atob,
  escape,
  document: { querySelector: fakeElement, addEventListener() {} },
  localStorage: {},
});
const page = fs.readFileSync(path.join(root, "index.html"), "utf8");
const start = page.indexOf("<script>") + "<script>".length;
vm.runInContext(page.slice(start, page.indexOf("</script>", start)), sandbox);

const cases = vm.runInContext(
  `(() => {
  const names = tree => tree.nodes.map(node => node.id);
  // Every third talent and every second stimm node: the code doesn't check the tree is legal, only packs it.
  const some = (tree, step, offset) => tree.nodes.filter((node, i) => node.ty !== "start" && i % step === offset).map(node => node.id);
  // Key order differs between an empty weapon and a read one, so compare with sorted keys.
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
  const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  const out = [];
  Object.keys(GAME.classes).forEach((cls, index) => {
    const tree = GAME.classes[cls];
    const melee = GAME.weapons.filter(w => w.slot === "melee")[index * 7 % 40];
    const ranged = GAME.weapons.filter(w => w.slot === "ranged")[index * 5 % 40];
    const curioTypes = [["t17", "t16", "s3"], ["h21", "w1", "t15"], ["h19", "s3", "t17"]][index % 3];
    const gadget = perksFor("gadget");
    const build = {
      ...emptyBuild(cls),
      name: index % 2 ? "  My Test  build #" + index + " ! " : "",
      tal: some(tree, 3, index % 3),
      stim: tree.stim ? some(tree.stim, 2, 0) : [],
      m: { id: melee.id, d: melee.stats[index % melee.stats.length].k, p: perksFor("melee").slice(0, 2).map(p => p.id), b: blessingsFor(melee).slice(0, 2).map(b => b.id) },
      r: index === 3 ? emptyWeapon() : { id: ranged.id, d: index === 5 ? "" : ranged.stats[0].k, p: [perksFor("ranged")[index].id, ""], b: blessingsFor(ranged).slice(1, 3).map(b => b.id) },
      cur: curioTypes.map((t, c) => ({ t, p: gadget.slice(c, c + 3).map(p => p.id) })),
    };
    const code = makeBuildCode(build);
    const back = readBuildCode(code);
    const sameBack =
      back && back.cls === cls && back.tal.toSorted().join() === build.tal.toSorted().join() &&
      back.stim.toSorted().join() === build.stim.toSorted().join() &&
      same([back.m, back.r, back.cur], [build.m, build.r, build.cur]);
    const gear = w => (w.id ? { id: w.id, perks: w.p, blessings: w.b, dump: w.d } : null);
    out.push({
      cls,
      js: code,
      roundTrip: !!sameBack,
      game: {
        class: cls,
        tree: { names: names(tree), picked: build.tal },
        stim: tree.stim ? { names: names(tree.stim), picked: build.stim } : null,
        weapons: [gear(build.m), gear(build.r)],
        curios: build.cur.map(c => ({ kind: c.t, perks: c.p })),
        name: build.name,
      },
    });
  });
  return JSON.stringify(out);
})()`,
  sandbox,
);
process.stdout.write(cases);
