// The Build page: pick your gear, and see everything that isn't about one specific enemy.

function buildPage() {
  const pickers = [weaponPicker("m"), weaponPicker("r"), curioPicker()];
  const results = [
    youCard(),
    build.cls === "dauntless" ? faithCard() : rechargeCard(),
    abilityBox(),
    build.cls === "psyker" ? perilCard() : "",
    holdingCard(),
    resistanceCard(),
    teammatesCard(),
    weaponCard("m"),
    weaponCard("r"),
  ];
  return `
    ${startHere()}
    ${jargonLegend("showBuildLegend")}
    <div class="pack">${[glanceCard(), ...pickers, ...results, buffSwitches()].join("")}</div>
    ${breakdownCard()}`;
}

// Always there, one line. With nothing picked yet it also says how to open a build someone shared.
const startHere = () =>
  `<p class="havoc-note"><b>Start here:</b> pick your class and weapons, take talents on the Talents tab, then read
    <b>Your build at a glance</b>. The Cheat sheet compares every weapon.${
      build.m.id || build.r.id ? "" : " Got a build code from someone? Press Paste code."
    }</p>`;

/* ---- At a glance ---- */

const GLANCE_ARMOURS = SCORE_NAMES; // U, I, F hordes, then the six single enemies
// The Build page spells the horde scores out: not everyone reads the cheat sheet's U, I, F key.
const HORDE_LABELS = { U: "Unarmoured hordes", I: "Infested hordes", F: "Flak hordes" };
const scoreLabel = name => term(name, HORDE_LABELS[name] || name);

// For each armour, the better of your two weapons with everything you picked (the With build scores), then the
// survival numbers from the You card.
function glanceCard() {
  const hands = HANDS.filter(equipped);
  if (!hands.length) return "";
  const title = "Your build at a glance";
  if (hands.some(hand => !ratingsOrWait(slotOf(hand)))) return card(title, `<p class="scores">Working out scores...</p>`);

  const weapons = hands.map(hand => ({
    hand,
    score: onDifficulty(SCORED_ON, () => buildScores(hand)),
    speeds: killSpeeds(lastBuildRating[hand].raw),
  }));
  const rows = GLANCE_ARMOURS.map(name => {
    const shown = shownScore(name); // the cheat sheet's "Body shots" switch picks which set
    const isBetter = (a, b) => b.score[name] > a.score[name] || (b.score[name] === a.score[name] && b.speeds[shown] > a.speeds[shown]);
    const best = weapons.reduce((a, b) => (isBetter(a, b) ? b : a));
    return [
      scoreLabel(name),
      `${scoreBadge(best.score[name])} <small class="kill">${killText(shown, best.speeds[shown])}</small>`,
      `<small>${escapeHtml(weaponName(equipped(best.hand)))}</small>`,
    ];
  });

  const always = playerDefence(false);
  const switched = playerDefence(true);
  const row = (name, show) => [name, withSwitches(show(always), show(switched))];
  return card(
    title,
    note(`Your best weapon against each armour, with your whole build, on the cheat sheet's fixed cut-offs (${term("Havoc 40")}${view.bodyShots ? ", body shots, as picked on the Cheat sheet" : ""}).`) +
      `<table class="glance">${rows.map(cells => `<tr>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</table>` +
      table(
        ["", ""],
        [
          row(term("Toughness"), you => whole(you.toughness)),
          row("Health", you => whole(you.health)),
          row("Damage taken", you => percent(generalDamageTaken(you.stats))),
        ],
      ),
  );
}

/* ---- Picking gear ---- */

function weaponPicker(hand) {
  const slot = slotOf(hand);
  const chosen = build[hand];
  const weapon = equipped(hand);
  const options = weaponsFor(slot, build.cls);
  const families = [...new Set(options.map(choice => choice.family))];

  const groups = families.map(family => {
    const marks = options.filter(choice => choice.family === family);
    return `<optgroup label="${escapeHtml(family)}">
      ${marks.map(mark => weaponOption(mark, chosen.id)).join("")}
    </optgroup>`;
  });
  const picker = `<select class="weapon-select" data-field="${hand}.id">
      <button><selectedcontent></selectedcontent></button>
      ${option("", "Pick a weapon", chosen.id)}${groups.join("")}
    </select>`;
  return card(
    slot === "melee" ? "Melee" : "Ranged",
    picker + (weapon ? weaponBugNotes(weapon) + weaponOptions(hand, weapon) : ""),
  );
}

function weaponOptions(hand, weapon) {
  const chosen = build[hand];
  const perks = perksFor(weapon.slot);

  return `
    ${weaponScores(hand, weapon)}
    ${dumpStatPicker(hand, weapon)}
    ${[0, 1].map(index => blessingPicker(hand, weapon, index)).join("")}
    ${[0, 1].map(index => perkPicker(hand, perks, index)).join("")}
    ${perkDetails(chosen.p.map(id => perks.find(perk => perk.id === id)))}`;
}

// The cheat sheet's scores, then the same ones with everything you picked. Arrows show what your build changed.
function weaponScores(hand, weapon) {
  const ratings = ratingsOrWait(weapon.slot);
  if (!ratings) return `<p class="scores">Working out scores...</p>`;
  const saved = ratings[weapon.id].score;
  const base = Object.fromEntries(RATING_NAMES.map(name => [name, saved[shownScore(name)]]));
  const built = onDifficulty(SCORED_ON, () => buildScores(hand));
  const names = Object.keys(built);

  const change = name => {
    const difference = built[name] - base[name];
    if (!difference) return "";
    const isUp = difference > 0;
    return ` <small class="${isUp ? "raised" : "lowered"}">${isUp ? "▲" : "▼"}${Math.abs(difference)}</small>`;
  };
  const row = (title, cells) => `<tr><th>${title}</th>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`;
  // One table, six columns so it still fits a phone: each horde score sits right above its armour's single enemy
  // (U over Unarmoured, I over Infested, F over Flak).
  const singles = names.filter(name => !HORDE_NAMES.includes(name));
  const hordeOver = single => HORDE_NAMES.find(horde => HORDE_LABELS[horde].startsWith(single + " "));
  const hordeCells = show => singles.map(single => (hordeOver(single) ? show(hordeOver(single)) : ""));
  return `
    <div class="score-box">
      <table class="score-rows">
        ${row("", hordeCells(horde => term(horde, HORDE_LABELS[horde].replace(" ", "<br>")))).replace("<tr>", '<tr class="score-head">')}
        ${row("Base", hordeCells(horde => scoreBadge(base[horde])))}
        ${row("With build", hordeCells(horde => scoreBadge(built[horde]) + change(horde)))}
        ${row("", singles.map(name => term(name))).replace("<tr>", '<tr class="score-head">')}
        ${row("Base", singles.map(name => scoreBadge(base[name])))}
        ${row("With build", singles.map(name => scoreBadge(built[name]) + change(name)))}
      </table>
    </div>
    <p class="scores">${term("Mobility")} ${scoreBadge(base.Mobility)}</p>
    ${weapon.slot === "melee" ? bestCombos(lastBuildRating[hand]?.attacks) : ""}
    ${note(`Base is the cheat sheet's score: the weapon with no perks or blessings. With build adds your own perks,
      blessings, dump stat, curios and talents, so it can go past 10. Both are always on ${term("Havoc 40")}. Bonuses that come and go count for how often they'd really be up.`)}
    ${weapon.slot === "melee" ? viewSwitch("perfectParries", "Count perfect parries") : ""}
    ${NO_SPECIAL_COMBOS.has(weapon.id) ? greatswordChargedSwitch() : ""}`;
}

// The combo behind each With build score, hordes and single enemies apart. Columns that share a combo share a line,
// and a run of the same hit is shortened ("heavy, heavy, heavy" reads "heavy x3").
const shortCombo = label =>
  label.replace(/\b(\w+)((?:, \1(?=,|$))+)(?=,|$)/gi, (run, hit, rest) => `${hit} x${rest.split(",").length}`);
function bestCombos(attacks) {
  if (!attacks) return "";
  const group = (title, names) => {
    const byCombo = new Map();
    for (const name of names) if (attacks[name]) byCombo.set(attacks[name], [...(byCombo.get(attacks[name]) || []), name]);
    if (!byCombo.size) return "";
    const lines = [...byCombo].map(
      ([label, columns]) => `<li>${escapeHtml(shortCombo(label))} <small>(${columns.map(scoreLabel).join(", ")})</small></li>`,
    );
    return `<p class="best-combo"><b>${title}</b></p><ul class="best-combo">${lines.join("")}</ul>`;
  };
  return group("Best horde combos", HORDE_NAMES) + group("Best single-target combos", SINGLE_NAMES);
}

// Only under a Blaze Force Greatsword. Its special needs kills banked first, so plain scores never open with it.
const greatswordChargedSwitch = () =>
  `<div>${viewSwitch("greatswordCharged", "Blaze Force Greatsword charged")}</div>` +
  note("You've banked kills and open single enemies with the charged swing. Hordes already count the wind slash from " +
    "the kills you bank there; on single enemies the slash's own damage isn't counted yet.");

function dumpStatPicker(hand, weapon) {
  const dumped = build[hand].d;
  const options =
    option("", "Pick the stat you're dumping", dumped) +
    weapon.stats.map(stat => option(stat.k, stat.n, dumped)).join("");
  const summary = dumped
    ? weapon.stats.map(stat => `${escapeHtml(stat.n)} ${stat.k === dumped ? "<b>60</b>" : "80"}`).join(", ")
    : "Nothing picked yet, so this counts all five stats at 80. No real roll does that.";
  return `<label>${term("Dump stat")}${dropdown(hand + ".d", options)}</label>${note(summary)}`;
}

// Same as a blessing: a circle for weapons with a listed bug.
function weaponOption(weapon, chosen) {
  const kind = knownWeaponBug(weapon);
  if (!kind) return option(weapon.id, weaponName(weapon), chosen);
  return `<option value="${escapeHtml(weapon.id)}" class="flagged ${kind}"${weapon.id === chosen ? " selected" : ""}>${escapeHtml(weaponName(weapon))} <span class="bug-mark ${kind}">!</span></option>`;
}

// Newer browsers draw the circle inside the list. Older ones keep only the text, so there the whole line gets the colour.
function blessingOption(blessing, chosen) {
  const kind = knownBlessingBug(blessing.id);
  if (!kind) return option(blessing.id, blessing.n, chosen);
  return `<option value="${escapeHtml(blessing.id)}" class="flagged ${kind}"${blessing.id === chosen ? " selected" : ""}>${escapeHtml(blessing.n)} <span class="bug-mark ${kind}">!</span></option>`;
}

function blessingPicker(hand, weapon, index) {
  const chosen = build[hand].b;
  const all = blessingsFor(weapon);
  const options = all.filter(blessing => blessing.id !== chosen[1 - index]);
  const picked = all.find(blessing => blessing.id === chosen[index]);
  return `
    <label>Blessing ${index + 1}<select class="blessing-select" data-field="${hand}.b.${index}">
      <button><selectedcontent></selectedcontent></button>
      ${option("", "None", "")}${options.map(blessing => blessingOption(blessing, chosen[index])).join("")}
    </select></label>
    ${note(gameText(picked?.ds))}
    ${blessingBug(picked)}
    ${hiddenDetails(picked)}`;
}

function perkPicker(hand, perks, index) {
  const chosen = build[hand].p;
  const options = perks.filter(perk => perk.id !== chosen[1 - index]);
  return `<label>Perk ${index + 1}${dropdown(
    `${hand}.p.${index}`,
    option("", "None", "") + options.map(perk => option(perk.id, perk.ds, chosen[index])).join(""),
  )}</label>`;
}

function curioPicker() {
  const perks = perksFor("gadget");
  const types = Object.entries(CURIOS).map(([id, type]) => [id, type.name]);

  const curios = build.cur.map((curio, index) => {
    const type = dropdown(`cur.${index}.t`, option("", "Empty", curio.t) + optionList(types, curio.t));
    const perkPickers = [0, 1, 2].map(slot =>
      dropdown(
        `cur.${index}.p.${slot}`,
        option("", "No perk", curio.p[slot]) + perks.map(perk => option(perk.id, perk.ds, curio.p[slot])).join(""),
      ),
    );
    return `<div class="curio">${type}${perkPickers.join("")}</div>`;
  });

  const usedPerks = [...new Set(build.cur.flatMap(curio => curio.p))].map(id => perks.find(perk => perk.id === id));
  return card("Curios", curios.join("") + perkDetails(usedPerks));
}

/* ---- You ---- */

function youCard() {
  const always = playerDefence(false);
  const switched = playerDefence(true);
  const row = (name, show) => [name, show(always), show(switched)];

  const weaponRow = (hand, name, show) => {
    const weapon = equipped(hand);
    return [name, ...[false, true].map(useSwitches => show(totalStats(weapon.slot, useSwitches), weapon))];
  };
  const armed = HANDS.filter(equipped);
  const handName = hand => (hand === "m" ? "Melee" : "Ranged");

  return card(
    "You, on " + escapeHtml(currentDifficulty().n),
    table(
      ["", "Without buffs", "With your buffs"],
      [
        row(term("Toughness"), you => whole(you.toughness)),
        row("Health", you => whole(you.health)),
        row("Damage taken", you => percent(generalDamageTaken(you.stats))),
        row(term("Toughness damage taken"), you =>
          percent(
            multiplier(you.stats, "toughness_damage_taken_multiplier") *
              multiplier(you.stats, "toughness_damage_taken_modifier"),
          ),
        ),
        row(term("Toughness gained back"), you => percent(multiplier(you.stats, "toughness_replenish_modifier"))),
        ...armed.map(hand =>
          weaponRow(hand, handName(hand) + " crit", (stats, weapon) => percent(critChance(stats, weapon))),
        ),
        ...armed.map(hand =>
          weaponRow(hand, handName(hand) + " speed", (stats, weapon) => percent(attackSpeed(stats, weapon))),
        ),
        row(build.cls === "dauntless" ? "Faith regen" : "Ability regen", you =>
          percent(multiplier(you.stats, "combat_ability_resource_regen_modifier")),
        ),
      ],
    ),
  );
}

/* ---- What you're holding ---- */

function holdingCard() {
  const items = heldItems();
  const row = (name, show) => [name, ...items.map(item => withSwitches(show(item.always), show(item.switched)))];
  const perSecond = value => (value ? oneDecimal(value) + " / s" : "none");
  const regenRow = (name, allies, inMelee) => row(name, held => perSecond(held.toughnessRegen(allies, inMelee)));

  const hasDog = ownDogCounts();
  const dogCounts = hasDog ? [1, 2, 3, 4] : [1, 2, 3];

  return card(
    "What you're holding",
    table(
      ["", ...items.map(item => item.name)],
      [
        row("<b>Total stamina</b>", held => oneDecimal(held.stamina)),
        row("Stamina regen", held => oneDecimal(held.staminaRegen) + " / s"),
        row("Starts refilling after", held => upToTwoDecimals(held.staminaDelay) + " s"),
        row("Empty to full", held => oneDecimal(held.staminaRefill) + " s"),
        row(`<b>${term("Good dodges")} in a row</b>`, held => whole(held.dodges)),
        row("Dodge distance", held => percent(held.dodgeDistance)),
        regenRow("<b>Toughness regen</b>, alone", 0),
        ...(hasDog ? [regenRow("Just you and your dog", 1)] : []),
        regenRow("1 ally close", 1),
        regenRow("2 allies close", 2),
        regenRow("3 allies close", 3),
        ...dogCounts.map(dogs => regenRow(`3 allies + ${dogs} dog${dogs > 1 ? "s" : ""}`, 3 + dogs)),
        regenRow("3 allies, enemies on you", 3, true),
        row("Starts regenerating after", held => upToTwoDecimals(held.toughnessDelay) + " s"),
      ],
    ) +
      note(`Toughness only comes back by itself when nothing is on you in melee, unless a talent says otherwise.
        The ally rows don't count any dogs. Each dog close by counts like a teammate, unless its Arbitrator took
        Ruthless Efficiency, Breaking Dissent or Lone Wolf. ${hasDog ? "Your own dog is one of the 4. " : ""}Kills and
        talents are on the Toughness tab. Past the good dodges, each one gets shorter.`),
  );
}

/* ---- Damage resistance ---- */

const RESISTANCE_NAMES = {
  ogryn_damage_taken_multiplier: "Ogryns",
  monster_damage_taken_multiplier: "Bosses",
  captain_damage_taken_multiplier: "Captains",
  melee_damage_taken_multiplier: "All melee",
  ranged_damage_taken_multiplier: "All ranged",
  warp_damage_taken_multiplier: "Warp",
  damage_taken_from_toxic_gas_multiplier: "Toxic gas",
};
const CORRUPTION_NAMES = {
  corruption_taken_multiplier: "Corruption",
  corruption_taken_grimoire_multiplier: "Grimoire corruption",
};

const isChanged = value => Math.abs(value - 1) > 1e-6;
const generalDamageTaken = stats =>
  multiplier(stats, "damage_taken_multiplier") * multiplier(stats, "damage_taken_modifier");

// Lists { name, taken, total } for each resistance the build has. total also counts general damage reduction.
function resistances(useSwitches) {
  const stats = totalStats(null, useSwitches);
  const general = generalDamageTaken(stats);
  const found = [];
  const add = (name, stat, extra = general) => {
    const taken = multiplier(stats, stat);
    if (isChanged(taken)) found.push({ name, taken, total: taken * extra });
  };

  // One curio perk can cover several enemies, so it's listed once under the perk's own name.
  const covered = new Set();
  for (const perk of perksFor("gadget")) {
    const resistance = perk.b.find(buff => buff.s.startsWith("damage_taken_by_"));
    if (!resistance) continue;
    perk.b.forEach(buff => covered.add(buff.s));
    add(perk.ds.match(/\(([^)]+)\)/)?.[1] || "?", resistance.s);
  }

  for (const stat of Object.keys(stats)) {
    const enemy = enemiesById[stat.match(/^damage_taken_by_(.+)_multiplier$/)?.[1]];
    if (enemy && !covered.has(stat)) add(enemy.n, stat);
  }
  for (const [stat, name] of Object.entries(RESISTANCE_NAMES)) add(name, stat);
  for (const [stat, name] of Object.entries(CORRUPTION_NAMES)) add(name, stat, 1);
  return { found, general };
}

function resistanceCard() {
  const always = resistances(false);
  const switched = resistances(true);
  if (!switched.found.length) {
    return card("Damage resistance", note("Nothing yet. Pick a resistance on a curio and the total shows up here."));
  }

  const describe = taken => (taken > 1.0005 ? `+${percent(taken - 1)} more` : `${percent(1 - taken)} less`);
  const rows = switched.found.map(({ name, taken, total }) => {
    const before = always.found.find(other => other.name === name)?.taken ?? 1;
    return [`<b>${name === "Corruption" ? term(name) : escapeHtml(name)}</b>`, withSwitches(describe(before), describe(taken)), `<b>${describe(total)}</b>`];
  });
  const general = isChanged(switched.general) ? ` (${describe(switched.general)} from everything)` : "";

  return card(
    "Damage resistance",
    table(["From", "Specific resistance", "With everything on"], rows) +
      note(`Same-type resistances multiply, so three 20% ones make 49%, not 60%. The last column adds your general damage
        reduction${general}. Damage your toughness takes can be cut further, see "Toughness damage taken".`),
  );
}

/* ---- Teammates and moving ---- */

function teammatesCard() {
  const REVIVE_SECONDS = 3;
  const NET_SECONDS = 1;
  const always = totalStats(null, false);
  const switched = totalStats(null, true);
  const row = (name, show) => [name, withSwitches(show(always), show(switched))];
  const percentRow = (name, stat) => row(name, stats => percent(multiplier(stats, stat)));
  const helpTime = base => stats => (base / multiplier(stats, "revive_speed_modifier")).toFixed(2) + " s";

  return card(
    "Teammates and moving",
    table(
      ["", ""],
      [
        row("<b>Revive, rescue or pull up a teammate</b>", helpTime(REVIVE_SECONDS)),
        row("Cut someone out of a net", helpTime(NET_SECONDS)),
        row(term("Wounds", "Max wounds"), stats => whole(maxWounds(stats))),
        percentRow("Block cost", "block_cost_multiplier"),
        percentRow("Sprint stamina cost", "sprinting_cost_multiplier"),
        percentRow("All stamina costs", "stamina_cost_multiplier"),
        percentRow("Movement speed", "movement_speed"),
        percentRow(term("Coherency", "Coherency size"), "coherency_radius_modifier"),
      ],
    ),
  );
}

/* ---- Buff switches ---- */

function buffSwitches() {
  const switches = [];
  const unlisted = [];

  for (const source of buffSources()) {
    if (!source.b.length && source.ds) unlisted.push(source.n);
    const groups = Object.groupBy(
      source.b.filter(buff => !isAlwaysOn(buff)),
      buff => switchKey(source, buff),
    );
    for (const [key, buffs] of Object.entries(groups)) switches.push(buffSwitch(key, source.n, buffs));
  }

  const missing = unlisted.length
    ? `<details><summary>${unlisted.length} effects the numbers don't include</summary>
        ${note(`These are real, but they aren't a simple stat, so read them yourself: ${unlisted.map(escapeHtml).join(", ")}.`)}
      </details>`
    : "";

  return card(
    "Your buffs",
    `${note("These come and go in a fight, so switch on the ones you'd really have running. Bonuses that never turn off are already counted.")}
    <p><button data-action="all-off">All off</button> <button data-action="all-on">Everything maxed</button></p>
    ${switches.join("") || note("Nothing here yet. Pick talents and blessings first.")}
    ${missing}`,
  );
}

function buffSwitch(key, name, buffs) {
  const maxStacks = Math.max(1, ...buffs.map(buff => buff.m || 1));
  const stacks = build.on[key] || 0;

  const describe = ({ s: stat, v: value, ty: type, k: kind, m: max }) => {
    if (stat === "electrocutes") return "your hits electrocute, so bonuses against electrocuted enemies count";
    const sign = value > 0 ? "+" : "";
    let amount = sign + percent(value);
    if (type === "multiplicative_multiplier") amount = "×" + Number(value).toFixed(2);
    else if (type === "value" && Math.abs(value) >= 1) amount = sign + value;
    const upTo = kind === "scale" && max > 1 ? " up to " : " ";
    return escapeHtml(readableName(stat).toLowerCase()) + upTo + amount;
  };

  const slider = `<input type="range" min="0" max="${maxStacks}" value="${stacks}" data-stacks="${escapeHtml(key)}">
    <i>${stacks}/${maxStacks}</i>`;
  return `
    <div class="switch${stacks ? " on" : ""}">
      <label>
        <input type="checkbox" data-switch="${escapeHtml(key)}" data-max="${maxStacks}" ${stacks ? "checked" : ""}>
        <b>${escapeHtml(name)}</b>
      </label>
      ${maxStacks > 1 ? slider : ""}
      <small>${buffs.map(describe).join(", ")}</small>
    </div>`;
}
