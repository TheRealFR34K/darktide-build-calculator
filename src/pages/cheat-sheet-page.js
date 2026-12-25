// "Cheat sheet": every weapon the class can use, with scores, blessings and perks.

const HORDE_SCORING = `<b>Unarmoured and Infested</b> are damage per second into a horde on the difficulty you picked, with half
  your hits on heads.`;
const OTHER_COLUMNS =
  "Every weapon gets its best mode, so specials, parries, push attacks and bashes can only raise a score. " +
  "Mobility is dodges times how far they go. Carapace burst is the best single body hit, with no perks or blessings.";
const MELEE_SCORING = `${HORDE_SCORING} <b>The rest</b> are one tough enemy: you dodge its attack with your special ready, then
  land what you can on its head before the next one. ${OTHER_COLUMNS} Stamina is what the weapon adds to your class's own.`;
const RANGED_SCORING = `${HORDE_SCORING} <b>The rest</b> are damage per second into one enemy's head. Reloading counts.
  ${OTHER_COLUMNS}`;

const SCORE_MEANINGS = [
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
      <p><b>A 5 isn't bad.</b> It's half of the very best, and a weapon with 5s everywhere is a jack of all trades. Check the
        top row of the table too: if your class's best is a 6, a 5 is a great pick.</p>
    </div>`;
}

function cheatSheetPage() {
  const { slot, sort, search } = view;
  const isRanged = slot === "ranged";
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
  const weapons = weaponsFor(slot, build.cls)
    .sort((a, b) => rating(b).score[sort] - rating(a).score[sort] || rating(b).raw[sort] - rating(a).raw[sort])
    .filter(matches);

  // Your class's number one in each column, whatever you're searching for.
  const classWeapons = weaponsFor(slot, build.cls);
  const bestAt = name => classWeapons.reduce((a, b) => (rating(b).raw[name] > rating(a).raw[name] ? b : a));
  const bestRow = [
    `<b>Best in the game</b><br>${escapeHtml(currentClass().name)}`,
    ...RATING_NAMES.map(name => `<small>${escapeHtml(weaponName(bestAt(name)))}</small>`),
    ...["", "", "", ""],
  ];

  const rows = weapons.map(weapon => [
    `<b>${escapeHtml(weapon.family)}</b><br>${escapeHtml(`${weapon.pattern || ""} ${weapon.mark || ""}`)}`,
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
      <label>Best at ${dropdown(
        "v.sort",
        optionList(
          RATING_NAMES.map(name => [name, name]),
          sort,
        ),
      )}</label>
      <input type="search" placeholder="Find a weapon or blessing" value="${escapeHtml(search)}" data-setting="search">
    </div>
    ${note(`${weapons.length} ${slot} weapons ${escapeHtml(currentClass().name)} can equip, scored 1 to 10 against every ${slot}
      weapon in the game, other classes' included. A 10 means nothing beats it by more than about 5%. Each score is that
      weapon's damage at its best: built for exactly that armour, with its best perks, blessings and special mode, every bonus
      running. <b>Hover or tap a score to see the build.</b>`)}
    ${note(isRanged ? RANGED_SCORING : MELEE_SCORING)}
    ${scoreGuide()}
    ${table(["Weapon", ...RATING_NAMES, "Dodges", "Carapace burst", isRanged ? "Clip / reserve" : "Stamina", ""], [bestRow, ...rows])}
    ${blessingLists(weapons)}
    ${perkList(`<b>${isRanged ? "Ranged" : "Melee"} perks</b>`, slot)}
    ${perkList("<b>Curio perks</b> (same for every class)", "gadget")}`;
}

// The build behind a score, shown when you hover over it.
function peakText(peak) {
  if (!peak?.attack) return "";
  const names = list => list.map(upgrade => upgrade.name).join(", ");
  return `${peak.attack.label}\nBlessings: ${names(peak.blessings)}\nPerks: ${names(peak.perks)}`;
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
        gameText(blessing.ds) + hiddenDetails(blessing),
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
