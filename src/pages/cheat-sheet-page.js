// "Cheat sheet": every weapon the class can use, with scores, blessings and perks.

function cheatSheetPage() {
  const { slot, sort, search } = view;
  const isRanged = slot === "ranged";
  const ratings = weaponRatings();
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

  const rows = weapons.map(weapon => [
    `<b>${escapeHtml(weapon.family)}</b><br>${escapeHtml(`${weapon.pattern || ""} ${weapon.mark || ""}`)}`,
    ...RATING_NAMES.map(name => scoreBadge(rating(weapon).score[name])),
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
    ${note(`${weapons.length} ${slot} weapons ${escapeHtml(currentClass().name)} can equip. The coloured scores go from 1 to 10
      against every ${slot} weapon in the game, bare, with no talents. Unarmoured and Infested are scored against a horde on
      the difficulty you picked, the rest against one enemy. Mobility is dodges times how far they go.`)}
    ${note(`Dodges is how many you get before they start getting shorter. Carapace burst is the best single hit from a powered,
      revved or special attack, which aren't in the scores.${isRanged ? "" : " Stamina is what the weapon adds to your class's own, for blocking, pushing and sprinting."}`)}
    ${table(["Weapon", ...RATING_NAMES, "Dodges", "Carapace burst", isRanged ? "Clip / reserve" : "Stamina", ""], rows)}
    ${blessingLists(weapons)}
    ${perkList(`<b>${isRanged ? "Ranged" : "Melee"} perks</b>`, slot)}
    ${perkList("<b>Curio perks</b> (same for every class)", "gadget")}`;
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
