// "Cheat sheet": every weapon the class can use, with scores, blessings and perks.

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

  // The real number one in each column, even if your class can't use it.
  const everyWeapon = GAME.weapons.filter(weapon => weapon.slot === slot);
  const bestAt = name => everyWeapon.reduce((a, b) => (rating(b).raw[name] > rating(a).raw[name] ? b : a));
  const bestRow = [
    "<b>Best in the game</b><br>any class",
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
      weapon in the game, other classes' included, so a 10 means nothing beats it by more than about 5%. Each score is that weapon at its best: built for exactly that armour, with its best perks, blessings
      and special mode, every bonus running. <b>Hover a score to see the build.</b>`)}
    ${note(`Unarmoured and Infested are a horde on the difficulty you picked, with half your swings on heads. The rest are one enemy, all headshots. Mobility is dodges times how far
      they go. Carapace burst is the best single body hit, with no perks or blessings.${isRanged ? " Reloading counts." : " Stamina is what the weapon adds to your class's own."}`)}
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
