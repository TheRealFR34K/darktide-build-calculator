// Runs the calculator and its tests in Node, with nothing to install: node tests/run.js

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

// The page only needs somewhere to put its HTML.
const fakeElement = () => ({ innerHTML: "", textContent: "", scrollLeft: 0, scrollTop: 0 });
const fakeDocument = { querySelector: fakeElement, addEventListener() {} };

const sandbox = vm.createContext({ console, structuredClone, atob, escape, document: fakeDocument, localStorage: {} });
const page = read("index.html");
// The calculator is the first <script>; the visit counter after it needs a real browser.
const start = page.indexOf("<script>") + "<script>".length;
const script = page.slice(start, page.indexOf("</script>", start));
vm.runInContext(script, sandbox, { filename: "index.html" });
vm.runInContext(read("tests/tests.js"), sandbox, { filename: "tests/tests.js" });

const cases = JSON.parse(read("tests/damage-cases.json"));
sandbox.damageCases = cases;
const problems = vm.runInContext("runTests(damageCases)", sandbox);

for (const problem of problems.slice(0, 20)) console.log("FAILED  " + problem);
console.log(
  problems.length
    ? `${problems.length} problems`
    : `All tests passed, including ${cases.length} hits compared with the game.`,
);
process.exit(problems.length ? 1 : 0);
