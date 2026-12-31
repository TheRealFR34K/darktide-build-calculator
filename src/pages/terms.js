// One-line explanations for the game's own words, shown with tip() where the word appears. Not a glossary page:
// each one sits on the word it explains. The enemy lists come from the game's breed data, never typed in by hand.

const EXAMPLES_SHOWN = 5;

// Enemies with this armour, the scored one first. Named captains and bosses are left out of the list.
function armourExamples(armour, first) {
  const names = [];
  for (const enemy of GAME.breeds) {
    if (enemy.a !== armour || !enemy.n || /mutator|valkyrie/.test(enemy.id) || enemy.tg.includes("companion")) continue;
    if (enemy.tg.some(tag => /captain|lord/.test(tag)) || names.includes(enemy.n)) continue;
    names.push(enemy.n);
  }
  const firstName = enemiesById[first]?.n;
  if (names.includes(firstName)) {
    names.splice(names.indexOf(firstName), 1);
    names.unshift(firstName);
  }
  const more = names.length - EXAMPLES_SHOWN;
  return names.slice(0, EXAMPLES_SHOWN).join(", ") + (more > 0 ? ` and ${more} more` : "");
}

// "one Dreg Gunner (Dreg Tox Bomber with body shots)": who a single-enemy score is measured on, in both modes.
function scoredOn(name) {
  const [head, body] = ["heads", "bodies"].map(shots => enemiesById[SCORE_TARGETS[shots][name]].n);
  return head === body ? `one ${head}` : `one ${head} (a ${body} with body shots)`;
}
const hordeLine = name =>
  `A Havoc 40 horde, ${Object.keys(HORDE_MIXES[name]).map(id => enemiesById[id].n).join(", ")}, by head armour (with body shots, the ones whose bodies are ${{ U: "Unarmoured", I: "Infested", F: "Flak" }[name]}). Enemies killed a second.`;

// Only the Crusher is Carapace all over in the game data; a few others have Carapace parts (hit-zone overrides).
const CARAPACE_PARTS = [["renegade_executor", "head"], ["chaos_ogryn_bulwark", "shield"], ["renegade_berzerker", "chest"]];
function carapaceLine() {
  const list = armourExamples("super_armor", SCORE_TARGETS.heads.Carapace);
  const scored = enemiesById[SCORE_TARGETS.heads.Carapace].n;
  const parts = CARAPACE_PARTS.filter(([id]) => enemiesById[id]?.n).map(([id, part]) => `the ${enemiesById[id].n}'s ${part}`);
  const whole = list === scored ? `Only the ${scored} is covered in it` : list;
  return `${whole}${parts.length ? `, plus ${parts.join(", ")}` : ""}. Scored on ${scoredOn("Carapace")}.`;
}

let termTexts; // filled the first time, once GAME is ready
function termText(word) {
  termTexts ??= {
    U: `Unarmoured horde. ${hordeLine("U")}`,
    I: `Infested horde. ${hordeLine("I")}`,
    F: `Flak horde. ${hordeLine("F")}`,
    Unarmoured: `No armour. ${armourExamples("unarmored", SCORE_TARGETS.heads.Unarmoured)}. Scored on ${scoredOn("Unarmoured")}.`,
    Infested: `${armourExamples("disgustingly_resilient", SCORE_TARGETS.heads.Infested)}. Scored on ${scoredOn("Infested")}.`,
    Flak: `${armourExamples("armored", SCORE_TARGETS.heads.Flak)}. Scored on ${scoredOn("Flak")}.`,
    Maniac: `${armourExamples("berserker", SCORE_TARGETS.heads.Maniac)}. Scored on ${scoredOn("Maniac")}.`,
    Carapace: `${carapaceLine()} Rending helps against it.`,
    Unyielding: `${armourExamples("resistant", SCORE_TARGETS.heads.Unyielding)}. Scored on ${scoredOn("Unyielding")}.`,
    Mobility: "Our score: good dodges in a row times how far each one goes.",
    "kills/s": "Under a score: kills a second in a horde (higher is better), or seconds to kill one enemy (lower is better).",
    Dodges: "Good dodges in a row. Past that, each dodge gets shorter.",
    "Good dodges": "Dodges in a row at full length. Past that, each one gets shorter.",
    Impact: "How hard a hit staggers. Bigger enemies need more of it before they flinch.",
    Toughness: "The bar in front of your health. Hits take it first; melee gets more through to health the emptier it is. It refills when nothing is on you in melee, and from kills and talents.",
    "Toughness damage taken": "How much toughness each hit takes, against normal. Lower is better.",
    "Toughness gained back": "Scales all the toughness you get back from kills and talents.",
    Coherency: "Teammates close to you. Each one in range makes your toughness come back faster.",
    Corruption: "Health lost for good: medkits can't fix it, only medicae stations and a few talents. Grimoires and some enemy hits cause it.",
    Wounds: "How many times you can go down. Running out of health on your last one kills you outright.",
    Peril: "The Psyker's heat bar. Casts fill it, quelling empties it, and at 100% you explode.",
    "Dump stat": "A max roll has four stats at 80 and one at 60. Dump the one the weapon needs least.",
    Cleave: "How many enemies one hit goes through. Bigger enemies use up more of it, so this counts Poxwalkers.",
    Rending: "Cuts through armour: more damage on Flak, Maniac, Unyielding and Carapace, none on Unarmoured or Infested. Stops at 100%.",
    Brittleness: "Rending stuck on the enemy, from you or a teammate. It adds to every hit the enemy takes.",
    "Havoc 40": "The top Havoc rank. Every score is measured there, whatever difficulty you picked.",
    Stamina: "What the weapon adds to your class's own stamina.",
    "Clip / reserve": "Rounds in one clip / rounds you carry on top.",
  };
  return termTexts[word];
}

// The fold of the words above that aren't clear on their own, on the Build tab and the cheat sheet. Same text as the
// pop-ups, so the two never disagree.
const LEGEND_WORDS = ["U", "I", "F", "Unarmoured", "Infested", "Flak", "Maniac", "Carapace", "Unyielding", "kills/s", "Mobility", "Havoc 40",
  "Cleave", "Impact", "Rending", "Brittleness", "Dump stat", "Toughness", "Toughness damage taken", "Toughness gained back",
  "Coherency", "Good dodges", "Wounds", "Corruption", "Peril"];

function jargonLegend(rememberKey) {
  const words = LEGEND_WORDS.filter(word => word !== "Peril" || build.cls === "psyker");
  const items = words.map(word => `<div><dt>${escapeHtml(word)}</dt><dd>${escapeHtml(termText(word))}</dd></div>`);
  return `<details class="legend" ${view[rememberKey] ? "open" : ""} data-remember="${rememberKey}">
    <summary>What the words mean</summary><dl>${items.join("")}</dl></details>`;
}

// The word with a dotted line under it; hover, tap or tab to it for the explanation. shown: the text on the page, if
// it isn't the word itself.
const term = (word, shown = word) => {
  const text = termText(word);
  return text ? tip(shown, escapeHtml(text), "term") : shown;
};
