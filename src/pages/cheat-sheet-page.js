// "Cheat sheet": every weapon the class can use, with scores, blessings and perks.

const HORDE_SCORING = `<b>Unarmoured and Infested</b> are how many enemies a second you kill in a pack of ${HORDE_SIZE} Havoc 40 Groaners or
  Poxwalkers, whatever difficulty you picked, with half your hits on heads. That's damage a second divided by one enemy's
  health, so it runs a little high: a hit that only finishes an enemy off still counts in full. <b>Flak</b> mixes
  seconds to kill a Scab Rager, a Scab Vanguard (shield first, at your Carapace speed) and packs of Scab Bruisers, Dreg Bruisers and Armoured Groaners, about half and half. A weapon's own poison and fire count against every enemy, hordes included, for whatever its hits leave alive.`;
const REAL_FIGHTS = `Everyone gets the same guesses: ${percent(USUAL.headshots)} headshots on tough enemies, a dodge every
  ${EVERY.dodge} seconds, a block every ${EVERY.block}, and time lost to moving. Each blessing's share comes from what sets it
  off, how long it lasts and how fast the weapon hits.`;
const OTHER_COLUMNS =
  "Every weapon gets its best mode, so specials, parries, push attacks and bashes can only raise a score. " +
  "Mobility is dodges times how far they go. Carapace burst (special hit) is the best single revved, powered or special melee hit (for Dual Shivs, three thrown knives). Carapace burst (full clip) is a whole clip from a gun, before you reload. For a staff it's every cast from 0 to 100% Peril, on a Psyker with no talents. Both go into a Havoc 40 Crusher, which is Carapace all over, with no perks, blessings or crits, plus any poison, fire or Sanctification built into the weapon, left to run out. The Crusher never dies: damage keeps stacking past its health until the clip, hit or damage over time runs out.";
const MELEE_SCORING = `${HORDE_SCORING} <b>The rest</b> are seconds to kill one Havoc 40 enemy on your own: a Dreg Rager for
  Maniac, a Crusher for Carapace, a Plague Ogryn for Unyielding. You dodge its attack with your special ready, then
  land what you can before the next one. Melee tries every combo of up to five steps, block cancels included; pushes only
  repeat as long as your stamina keeps up, and the Mechanicus Power Sword counts the charges you hold at each hit, which a
  horde combo can't spend faster than they come back. ${REAL_FIGHTS} ${OTHER_COLUMNS} Stamina is what the weapon adds to your class's own.`;
const RANGED_SCORING = `${HORDE_SCORING} <b>The rest</b> are seconds to kill one Havoc 40 enemy on your own: a Dreg Rager for
  Maniac, a Crusher for Carapace, a Plague Ogryn for Unyielding. Reloading counts, staffs have to
  quell at 100% Peril,
  and a Meltagun has to sweep its beam from one enemy to the next. A shot that goes through enemies hits as many as the game lets it: a Havoc 40 horde is packed shoulder to shoulder, so a straight line still finds bodies. A shot that explodes (bolts, plasma, phosphor, needle darts with the special on) also hits everyone inside its blast, using the blast sizes from the game.
  ${REAL_FIGHTS} ${OTHER_COLUMNS}`;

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
  const what = {
    Unarmoured: "Groaners killed a second (pack of 8)",
    Infested: "Poxwalkers killed a second (pack of 8)",
    "Flak elite": "Flak: seconds to kill a Scab Rager",
    Vanguard: "Flak: seconds to kill a Scab Vanguard",
    "Scab horde": "Flak: Scab Bruisers killed a second",
    "Dreg horde": "Flak: Dreg Bruisers killed a second",
    "Groaner horde": "Flak: Armoured Groaners killed a second",
    Maniac: "Maniac: seconds to kill a Dreg Rager",
    Carapace: "Carapace: seconds to kill a Crusher",
    Unyielding: "Unyielding: seconds to kill a Plague Ogryn",
    Mobility: "Mobility: dodges x how far they go",
  };
  return Object.entries(what).map(([name, text]) => [text, at(name, 10), at(name, 5), at(name, 1)]);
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
        ${note(`Cut-offs set once from the 2.2 weapons: about the top 5% (not counting Duelling Swords, Meltaguns and Latrine
          Shovels) reach 10. Each step is the same amount faster. Your own build kills faster than these bare times.
          Scores aren't how a weapon plays: you still need to know its combos.`)}
      </div>
      <div>${table(["", "10", "5", "1"], bandRows(slot))}</div>
    </div>`;
}

// What each heading sorts by. When two weapons tie on a score, the exact damage behind it decides.
const SORTS = {
  ...Object.fromEntries(RATING_NAMES.map(name => [name, (weapon, rating) => [rating.score[name], rating.raw[name]]])),
  Dodges: weapon => [Math.floor((weapon.dodge?.[0] || 0) + 1e-6)],
  "Carapace burst (special hit)": (weapon, rating) => [rating.burst],
  "Carapace burst (full clip)": (weapon, rating) => [rating.burst],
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
  return text ? `<span class="tip">${button}<span class="tip-text">${escapeHtml(text)}</span></span>` : button;
}

function starButton(weapon, isOn) {
  const title = isOn ? "Remove from favourites" : "Favourite: keep it at the top";
  return `<button class="star ${isOn ? "on" : ""}" data-star="${escapeHtml(weapon.id)}" title="${title}"
    aria-pressed="${isOn}">${isOn ? "★" : "☆"}</button>`;
}

function cheatSheetPage() {
  const { slot, search } = view;
  const isRanged = slot === "ranged";
  const columns = [...RATING_NAMES, "Dodges", isRanged ? "Carapace burst (full clip)" : "Carapace burst (special hit)", isRanged ? "Clip / reserve" : "Stamina"];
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
    .filter(weapon => !view.ignoreMeta || !isMeta(weapon))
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
    rating(weapon).burst ? whole(rating(weapon).burst) : "–",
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
      ${viewSwitch("ignoreMeta", "Ignore meta")}
      <span class="note">Hides Duelling Swords and the Meltagun.</span>
      ${isRanged ? "" : `${viewSwitch("perfectParries", "Count perfect parries")}
      <span class="note">As if you parry every attack.</span>`}
    </div>
    <p class="havoc-note"><b>${term("Havoc 40")}, bare weapon.</b> Under each score: <b>kills/s</b> in a horde, or <b>seconds</b> to kill one enemy.
      Tap a score for the attack, a heading to sort, ☆ to pin.</p>
    ${jargonLegend("showSheetLegend")}
    <details class="card score-help" ${view.showScoreHelp ? "open" : ""} data-remember="showScoreHelp"><summary><b>How the scores work</b></summary>
      ${scoreGuide(slot)}
      <details class="fine-print" ${view.showFinePrint ? "open" : ""} data-remember="showFinePrint"><summary>Fine print</summary>
      ${note(`Each score is the bare weapon: no perks or blessings, a real maxed roll (four bars at 80%, and the 60% on
        whichever bar costs that weapon least), using its best attack or special mode for that armour. So any perk or
        blessing you add can only raise it. On lower difficulties, especially against hordes, a weapon with a 2 might do just fine.`)}
      ${note(isRanged ? RANGED_SCORING : MELEE_SCORING)}
      </details>
    </details>
    <div class="sortable">${table(["Weapon", ...columns.map(name => sortHeading(name, sort)), ""], rows)}</div>
    ${blessingLists(weapons)}
    ${perkList(`<b>${isRanged ? "Ranged" : "Melee"} perks</b>`, slot)}
    ${perkList("<b>Curio perks</b> (same for every class)", "gadget")}`;
}

// A score with the real kill speed under it. Flak shows the Scab Rager time; the hover has every part.
function scoreCell(rating, name) {
  const speeds = killSpeeds(rating.raw);
  const shown = name === "Flak" ? "Flak elite" : name;
  const small = name === "Mobility" ? "" : `<small class="kill">${killText(shown, speeds[shown])}</small>`;
  const parts =
    name === "Flak"
      ? "\n" + Object.keys(FLAK_PARTS).map(part => `${part}: ${killText(part, speeds[part])}`).join(", ")
      : "";
  return scoreBadge(rating.score[name], peakText(rating.peaks[name]) + parts) + small;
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
