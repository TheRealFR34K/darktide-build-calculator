// "Cheat sheet": every weapon the class can use, with scores, blessings and perks.

// Names come from the game, so a patch that renames an enemy changes the text too.
const enemyName = id => enemiesById[id].n;
const mixNames = (name, shots) => Object.keys(hordeMix(name, shots)).map(enemyName).join(", ");
const HORDE_KEY = "U = Unarmoured, I = Infested, F = Flak: hordes, enemies killed per second";
const killTimeNote = () =>
  view.bodyShots
    ? "Kill times: every hit to the body, bare weapon, on the toughest Havoc 40 enemy with that body armour (named above each column). Anything with less health dies faster."
    : "Kill times: every hit to the head, bare weapon, on the toughest Havoc 40 enemy with that head armour (named above each column). Anything with less health dies faster.";

function hordeScoring(slot) {
  const shots = view.bodyShots ? "bodies" : "heads";
  const how =
    slot === "melee"
      ? `You're packed in: a swing hits as many as its cleave lets it, up to ${HORDE_SIZE.melee}, and a blast catches up to
        ${BLAST_CROWD}. ${view.bodyShots ? "Every hit lands on a body." : "Half your hits land on heads."}`
      : `Guns: ${view.bodyShots ? "body shots" : "headshots"} into a packed horde. A shot goes through as many as the game lets
        it, up to ${HORDE_SIZE.ranged}, and a blast catches up to ${BLAST_CROWD}. Reloads count.`;
  return `<b>U, I and F</b> are hordes, in enemies killed a second: U = Unarmoured, I = Infested, F = Flak, by what their
    ${view.bodyShots ? "bodies" : "heads"} are. Each is the Havoc 40 mix, Dregs and Scabs both (missions switch between them):
    U is ${mixNames("U", shots)}; I is ${mixNames("I", shots)}; F is ${mixNames("F", shots)}. ${how} The crowd sizes are our
    estimate: the game data has no swing reach to count from. It's damage a second divided by each enemy's health, so it
    runs a little high: a hit that only finishes an enemy off still counts in full. A weapon's own poison and fire count
    too, for whatever its hits leave alive.`;
}

function singleScoring(slot) {
  const shots = view.bodyShots ? "bodies" : "heads";
  const targets = SINGLE_NAMES.map(name => `a ${enemyName(SCORE_TARGETS[shots][name])} for ${name}`).join(", ");
  const where = view.bodyShots ? "torso" : "head";
  const start = `<b>The rest</b> are seconds to kill one Havoc 40 enemy on your own: the toughest every-mission non-boss
    whose ${where} is that armour, so ${targets} (hit around its shield). Every hit you aim lands on the ${where}.`;
  if (slot === "ranged")
    return `${start} Reloading counts, staffs have to quell at 100% Peril, and a Meltagun has to sweep its beam from one
      enemy to the next.`;
  return `${start} You dodge its attack with your special ready, then land what you can before the next one: one of its
    own swings, or 1.5 s after a Pox Hound's dodged pounce and 2.1 s after a Mutant's dodged charge. Melee tries every
    combo of up to five steps, block cancels included; pushes only repeat as long as your stamina keeps up, and the
    Mechanicus Power Sword counts the charges you hold at each hit, which a horde combo can't spend faster than they come back.`;
}

const REAL_FIGHTS = `Everyone gets the same guesses: lightning, flames, blasts and poison can't headshot in the game, so they
  don't; a dodge every ${EVERY.dodge} seconds, a block every ${EVERY.block}, and time lost to moving. Each blessing's share
  comes from what sets it off, how long it lasts and how fast the weapon hits.`;
const OTHER_COLUMNS =
  "Every weapon gets its best mode, so specials, parries, push attacks and bashes can only raise a score. Mobility is dodges times how far they go.";
const scoringText = slot =>
  `${hordeScoring(slot)} ${singleScoring(slot)} ${REAL_FIGHTS} ${OTHER_COLUMNS}${slot === "melee" ? " Stamina is what the weapon adds to your class's own." : ""}`;

const SCORE_MEANINGS = [
  [["11+"], "Fucking obliteration. Only your own build can do this, under With build on the Build tab."],
  [[8, 9, 10], "One of the best in the game at this."],
  [[5, 6, 7], "Solid. You can count on it."],
  [[3, 4], "Gets by. Have a backup plan."],
  [[1, 2], "Wrong tool. Use your other weapon or your blitz."],
];

// What a 10, a 5 and a 1 take in each column, straight from the fixed bands.
function bandRows(slot) {
  const at = (name, score) => {
    const [top, bottom] = SCORE_BANDS[slot][name];
    const value = bottom * Math.pow(top / bottom, (score - 1) / 9);
    if (name === "Mobility") return value.toFixed(1);
    return isTimed(name) ? (value < 10 ? `${value.toFixed(1)} s` : `${whole(value)} s`) : `${value.toFixed(1)} kills/s`;
  };
  const shots = view.bodyShots ? "bodies" : "heads";
  const what = Object.fromEntries([
    ...HORDE_NAMES.map(name => [name, `${name}: ${{ U: "Unarmoured", I: "Infested", F: "Flak" }[name]} horde, kills a second`]),
    ...SINGLE_NAMES.map(name => [name, `${name}: seconds to kill a ${enemyName(SCORE_TARGETS[shots][name])}`]),
    ["Mobility", "Mobility: dodges x how far they go"],
  ]);
  return Object.entries(what).map(([name, text]) => [text, at(shownScore(name), 10), at(shownScore(name), 5), at(shownScore(name), 1)]);
}

// Shows what each score means, for anyone new.
function scoreGuide(slot) {
  const meanings = SCORE_MEANINGS.map(
    ([scores, text]) => `<li>${scores.map(score => scoreBadge(score)).join(" ")} ${text}</li>`,
  );
  return `
    <div class="score-guide">
      <div>
        <ul>${meanings.join("")}</ul>
        <p><b>What each score takes.</b> Fixed cut-offs, so a meta weapon can't drag anyone else down. A 5 is about the middle.</p>
        ${note(`Cut-offs set once from the 3.0 weapons: about the top 5% (not counting Duelling Swords, Meltaguns and Latrine
          Shovels) reach 10. Each step is the same amount faster. Your own build kills faster than these bare times.
          Scores aren't how a weapon plays: you still need to know its combos.`)}
      </div>
      <div>${table(["What it takes", ...[10, 5, 1].map(score => `Score ${scoreBadge(score)}`)], bandRows(slot))}</div>
    </div>`;
}

// What each heading sorts by. When two weapons tie on a score, the exact damage behind it decides.
const SORTS = {
  ...Object.fromEntries(RATING_NAMES.map(name => [name, (weapon, rating) => [rating.score[shownScore(name)], rating.raw[shownScore(name)]]])),
  Dodges: weapon => [Math.floor((weapon.dodge?.[0] || 0) + 1e-6)],
  Stamina: weapon => [weapon.stam || 0],
  "Clip / reserve": weapon => [Math.floor(weapon.clip + 1e-6), Math.floor(weapon.res + 1e-6)],
};

function compareLists(a, b) {
  const index = a.findIndex((value, i) => value !== b[i]);
  return index < 0 ? 0 : a[index] - b[index];
}

function sortHeading(name, sort) {
  const direction = name === sort ? (view.worstFirst ? "up" : "down") : "";
  const title = direction === "down" ? "Click for worst first" : "Click for best first";
  const button = `<button class="sort ${direction}" data-sort="${escapeHtml(name)}" title="${title}">${escapeHtml(name)}</button>`;
  // Hover or tap a heading to see what it means; the tap still sorts.
  const text = termText(name);
  const shown = text ? `<span class="tip">${button}<span class="tip-text">${escapeHtml(text)}</span></span>` : button;
  const target = SINGLE_NAMES.includes(name) ? enemyName(SCORE_TARGETS[view.bodyShots ? "bodies" : "heads"][name]) : HORDE_NAMES.includes(name) ? "Horde" : "";
  return target ? `<small class="ref">${escapeHtml(target)}</small> ${shown}` : shown;
}

function starButton(weapon, isOn) {
  const title = isOn ? "Remove from favourites" : "Favourite: keep it at the top";
  return `<button class="star ${isOn ? "on" : ""}" data-star="${escapeHtml(weapon.id)}" title="${title}"
    aria-pressed="${isOn}">${isOn ? "★" : "☆"}</button>`;
}

function cheatSheetPage() {
  const { slot, search } = view;
  const isRanged = slot === "ranged";
  const columns = [...RATING_NAMES, "Dodges", isRanged ? "Clip / reserve" : "Stamina"];
  const sort = columns.includes(view.sort) ? view.sort : columns[0];
  const ratings = ratingsOrWait(slot);
  if (!ratings) return note("Trying every weapon with every perk and blessing...");
  const rating = weapon => ratings[weapon.id];

  const matches = weapon => {
    const searchable =
      weaponName(weapon) +
      blessingsFor(weapon)
        .map(blessing => blessing.n)
        .join(" ");
    return searchable.toLowerCase().includes(search.toLowerCase());
  };
  // Favourites stay on top whatever you sort or search by, so you can compare other weapons with them.
  const favourites = favouriteWeapons.read();
  const isFavourite = weapon => favourites.includes(weapon.id);
  const weapons = weaponsFor(slot, build.cls)
    .sort((a, b) => {
      if (isFavourite(a) !== isFavourite(b)) return isFavourite(a) ? -1 : 1;
      const difference = compareLists(SORTS[sort](a, rating(a)), SORTS[sort](b, rating(b)));
      return view.worstFirst ? difference : -difference;
    })
    .filter(weapon => isFavourite(weapon) || matches(weapon));

  const rows = weapons.map(weapon => [
    `${starButton(weapon, isFavourite(weapon))}${cheatSheetRowName(weapon)}`,
    ...RATING_NAMES.map(name => scoreCell(rating(weapon), name)),
    weapon.dodge ? whole(Math.floor(weapon.dodge[0] + 1e-6)) : "–",
    isRanged
      ? `${whole(Math.floor(weapon.clip + 1e-6))} / ${whole(Math.floor(weapon.res + 1e-6))}`
      : `+${whole(weapon.stam)}`,
    `<button data-weapon="${escapeHtml(weapon.id)}">Use</button>`,
  ]);

  return `
    <div class="bar">
      ${dropdown(
        "v.slot",
        optionList(
          [
            ["melee", "Melee"],
            ["ranged", "Ranged"],
          ],
          slot,
        ),
      )}
      <input type="search" placeholder="Find a weapon or blessing" value="${escapeHtml(search)}" data-setting="search">
      ${isRanged ? "" : `${viewSwitch("perfectParries", "Count perfect parries")}
      <span class="note">As if you parry every attack.</span>`}
      ${viewSwitch("bodyShots", "Body shots (I'm not that cocky)")}
      <span class="note">Every hit on the body instead of the head.</span>
    </div>
    <p class="havoc-note"><b>${term("Havoc 40")}, bare weapon.</b> ${HORDE_KEY}. ${killTimeNote()}
      Tap a score for the attack, a heading to sort, ☆ to pin.</p>
    ${jargonLegend("showSheetLegend")}
    <details class="card score-help" ${view.showScoreHelp ? "open" : ""} data-remember="showScoreHelp"><summary><b>How the scores work</b></summary>
      ${scoreGuide(slot)}
      <details class="fine-print" ${view.showFinePrint ? "open" : ""} data-remember="showFinePrint"><summary>Fine print</summary>
      ${note(`Each score is the bare weapon: no perks or blessings, a real maxed roll (four bars at 80%, and the 60% on
        whichever bar costs that weapon least), using its best attack or special mode for that armour. So any perk or
        blessing you add can only raise it. On lower difficulties, especially against hordes, a weapon with a 2 might do just fine.`)}
      ${note(scoringText(slot))}
      </details>
    </details>
    <div class="sortable">${table(["Weapon", ...columns.map(name => sortHeading(name, sort)), ""], rows)}</div>
    ${blessingLists(weapons)}
    ${perkList(`<b>${isRanged ? "Ranged" : "Melee"} perks</b>`, slot)}
    ${perkList("<b>Curio perks</b> (same for every class)", "gadget")}`;
}

// A score with the real kill speed under it, from the shot mode the "Body shots" switch picks.
function scoreCell(rating, name) {
  const shown = shownScore(name);
  const small = name === "Mobility" ? "" : `<small class="kill">${killText(shown, killSpeeds(rating.raw)[shown])}</small>`;
  return scoreBadge(rating.score[shown], peakText(rating.peaks[shown])) + small;
}

// The build behind a score, shown when you hover over it.
function peakText(peak) {
  if (!peak?.attack) return "";
  const names = list => list.map(upgrade => upgrade.name).join(", ");
  const blessings = peak.blessings.map(({ name }, index) => {
    const share = peak.shares?.[index];
    return share == null || share > 0.98 ? name : `${name} (${whole(100 * share)}% of its full bonus)`;
  });
  return `${peak.attack.label}\nBlessings: ${blessings.join(", ")}\nPerks: ${names(peak.perks)}`;
}

function blessingLists(weapons) {
  const onePerFamily = weapons.filter(
    (weapon, index) => weapons.findIndex(other => other.fam === weapon.fam) === index,
  );
  return onePerFamily
    .map(weapon => {
      const blessings = blessingsFor(weapon);
      const rows = blessings.map(blessing => [
        `<b>${escapeHtml(blessing.n)}</b>`,
        gameText(blessing.ds) + blessingBug(blessing) + hiddenDetails(blessing),
      ]);
      return `<details class="card">
        <summary><b>${escapeHtml(weapon.family)}</b> blessings (${blessings.length})</summary>
        ${table(["Blessing", "At max level"], rows)}
      </details>`;
    })
    .join("");
}

const perkList = (title, kind) => `
  <details class="card"><summary>${title}</summary>
    ${perksFor(kind)
      .map(perk => `<div>${gameText(perk.ds)}${hiddenDetails(perk)}</div>`)
      .join("")}
  </details>`;

// A weapon's name in its cheat sheet row, with a circle if it has a listed bug.
const cheatSheetRowName = weapon =>
  `<b>${escapeHtml(weapon.family)}</b><br>${escapeHtml(`${weapon.pattern || ""} ${weapon.mark || ""}`)}${weaponBugMark(weapon)}`;
