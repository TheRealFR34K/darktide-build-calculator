// "Cheat sheet": every weapon the class can use, with scores, blessings and perks.

const HORDE_SCORING = `<b>Unarmoured and Infested</b> are damage per second into a Havoc 40 horde, whatever difficulty you picked, with half
  your hits on heads. <b>Flak</b> is three quarters one tough enemy, Vanguards and their Carapace shields included, and one quarter hordes of Scab Bruisers, Dreg Bruisers and Armoured Groaners.`;
const REAL_FIGHTS = `Everyone gets the same guesses: ${percent(USUAL.headshots)} headshots on tough enemies, a dodge every
  ${EVERY.dodge} seconds, a block every ${EVERY.block}, and time lost to moving. Each blessing's share comes from what sets it
  off, how long it lasts and how fast the weapon hits.`;
const OTHER_COLUMNS =
  "Every weapon gets its best mode, so specials, parries, push attacks and bashes can only raise a score. " +
  "Mobility is dodges times how far they go. Carapace burst is the best single body hit, with no perks or blessings.";
const MELEE_SCORING = `${HORDE_SCORING} <b>The rest</b> are one tough enemy: you dodge its attack with your special ready, then
  land what you can before the next one. ${REAL_FIGHTS} ${OTHER_COLUMNS} Stamina is what the weapon adds to your class's own.`;
const RANGED_SCORING = `${HORDE_SCORING} <b>The rest</b> are damage per second into one enemy. Reloading counts, staffs have to
  quell at 100% Peril,
  and a Meltagun has to sweep its beam from one enemy to the next.
  ${REAL_FIGHTS} ${OTHER_COLUMNS}`;

const SCORE_MEANINGS = [
  [["11+"], "Fucking obliteration. Only your own build can do this, under With build on the Build tab."],
  [[8, 9, 10], "One of the best in the game at this."],
  [[5, 6, 7], "Solid. You can count on it."],
  [[3, 4], "Gets by. Have a backup plan."],
  [[1, 2], "Wrong tool. Use your other weapon or your blitz."],
];

// Shows what each score means, for anyone new.
function scoreGuide() {
  const bars = Array.from({ length: 10 }, (_, index) => {
    const score = index + 1;
    return `<div><small>${score * 10}%</small><i style="height: ${score * 6}px"></i>${scoreBadge(score)}</div>`;
  });
  const meanings = SCORE_MEANINGS.map(
    ([scores, text]) => `<li>${scores.map(score => scoreBadge(score)).join(" ")} ${text}</li>`,
  );
  return `
    <div class="card score-guide">
      <h2>What the scores mean</h2>
      <div class="score-bars">${bars.join("")}</div>
      ${note(`Each bar is roughly how much damage the weapon does compared with the best one in the game. Mobility compares
        dodging instead.`)}
      <ul>${meanings.join("")}</ul>
      <p><b>A 5 isn't bad.</b> It's half of the very best, and a weapon with 5s everywhere is a jack of all trades. Click
        a heading to see the best your class can use: if that's a 6, a 5 is a great pick.</p>
    </div>`;
}

// What each heading sorts by. When two weapons tie on a score, the exact damage behind it decides.
const SORTS = {
  ...Object.fromEntries(RATING_NAMES.map(name => [name, (weapon, rating) => [rating.score[name], rating.raw[name]]])),
  Dodges: weapon => [Math.floor((weapon.dodge?.[0] || 0) + 1e-6)],
  "Carapace burst": (weapon, rating) => [rating.burst],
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
  return `<button class="sort ${direction}" data-sort="${escapeHtml(name)}" title="${title}">${escapeHtml(name)}</button>`;
}

function starButton(weapon, isOn) {
  const title = isOn ? "Remove from favourites" : "Favourite: keep it at the top";
  return `<button class="star ${isOn ? "on" : ""}" data-star="${escapeHtml(weapon.id)}" title="${title}"
    aria-pressed="${isOn}">${isOn ? "★" : "☆"}</button>`;
}

function cheatSheetPage() {
  const { slot, search } = view;
  const isRanged = slot === "ranged";
  const columns = [...RATING_NAMES, "Dodges", "Carapace burst", isRanged ? "Clip / reserve" : "Stamina"];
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
    ...RATING_NAMES.map(name => scoreBadge(rating(weapon).score[name], peakText(rating(weapon).peaks[name]))),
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
      <span class="note">Leaves out all Duelling Swords and the Meltagun, so the other scores are less skewed.</span>
      ${isRanged ? "" : `${viewSwitch("perfectParries", "Count perfect parries")}
      <span class="note">Scores the Duelling Swords and Devil's Claws as if you parry every attack, instead of about 1 in 3.</span>`}
    </div>
    <p class="havoc-note"><b>These scores are for Havoc 40, the hardest the game gets.</b> They show at a glance what holds
      up there and what doesn't. On lower difficulties, especially against hordes, a weapon with a 2 might do just fine.</p>
    ${note(`${weapons.length} ${slot} weapons ${escapeHtml(currentClass().name)} can equip, scored 1 to 10 against every ${slot}
      weapon in the game, other classes' included${view.ignoreMeta ? `, except the ${META_FAMILIES[slot]}` : ""}. A 10 means nothing beats it by more than about 5%. Each score is that
      weapon built for exactly that armour, with its best perks, blessings and special mode. Bonuses only count for as much
      of the time as they'd really be running. <b>Hover or tap a score to see the build, and click a
      heading to sort by it. Star a weapon to keep it at the top.</b>`)}
    ${note(isRanged ? RANGED_SCORING : MELEE_SCORING)}
    ${scoreGuide()}
    <div class="sortable">${table(["Weapon", ...columns.map(name => sortHeading(name, sort)), ""], rows)}</div>
    ${blessingLists(weapons)}
    ${perkList(`<b>${isRanged ? "Ranged" : "Melee"} perks</b>`, slot)}
    ${perkList("<b>Curio perks</b> (same for every class)", "gadget")}`;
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
