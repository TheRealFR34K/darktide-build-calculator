// The Maelstrom, Havoc, Mortis Trials and Expedition tabs. What's picked here counts on every other tab
// (see logic/modes.js). The cheat sheet's scores never use it.

const modeBox = (kind, id, text, checked = isPicked(kind, id)) =>
  `<label class="mode-pick"><input type="checkbox" data-mode-pick="${kind}|${id}" ${checked ? "checked" : ""}> ${text}</label>`;

const counted = yes => (yes ? `<span class="counted yes">In the numbers</span>` : `<span class="counted no">Not in the numbers</span>`);

function modeBugCards(kind, className = "wide") {
  const bugs = modeBugs(kind);
  if (!bugs.length) return "";
  const items = bugs.map(
    bug => `<li>${bugLabel(bug.kind)} ${escapeHtml(bug.what)} ${keetPageLink(bug.card, "Details on Keet's page")}.</li>`,
  );
  return card(
    `Known bugs in ${MODE_NAMES[kind]}`,
    `<ul class="mode-bugs">${items.join("")}</ul>` +
      note(`Found by Keet. We read the game's code behind each one, but didn't test them in game.`),
    className,
  );
}

// Shown at the top of a mode's tab when the difficulty doesn't allow it.
function lockedNotice(kind) {
  const why = modeLock(kind);
  return why ? `<p class="headline mode-locked"><b>Locked.</b> ${escapeHtml(why)}</p>` : "";
}

function modeIntro(kind, text) {
  const live = activeMode() === kind;
  return `${lockedNotice(kind)}
    <p class="headline">${text}</p>
    ${note(`What you pick here counts on every other tab: Build, Damage I deal, Enemy damage on me, Enemy stagger and Toughness.
      The cheat sheet's scores don't change. ${live ? `<button data-action="modes-off">Turn all ${MODE_NAMES[kind]} modifiers off</button>` : ""}`)}`;
}

/* ---- Maelstrom ---- */

// The Maelstrom modifiers that change a number, by the game's own names for them. Tick the ones your mission has.
const MAELSTROM_PICKS = [
  {
    id: "monsters",
    name: "Monstrous Specialists",
    what: () =>
      `Some specialists spawn as a weaker Beast of Nurgle, Plague Ogryn or Chaos Spawn with ${percent(GAME.maelstrom.bosses.chaos_spawn)} of the health.
      Once ticked, Damage I deal gets a switch for it on those three.`,
  },
  {
    id: "hardStagger",
    name: "Harder to stagger enemies",
    what: () => `Common enemies need a lot more strength to stagger. Enemy stagger counts it once ticked.`,
  },
];

// Three the mission text promises that the game hasn't handed out since patch 1.13.0 (see MODE_BUGS).
// The numbers follow the game as it plays now, so these have no switch.
const MAELSTROM_DEAD = [
  {
    name: "Nurgle's Blessing",
    what: () =>
      `The text says some enemies glow and get tougher: ${percent(-GAME.maelstrom.blessed.unarmored_damage)} less damage taken, no stagger,
      ten times the cleave, and gunners fire twice as many shots.`,
  },
  { name: "Ability cooldown 20% shorter", what: () => `The text promises a shorter combat ability cooldown.` },
  {
    name: "Enhanced Blitz",
    what: () => `The text promises ${GAME.maelstrom.grenades.extra_max_amount_of_grenades} more blitz charges.`,
  },
];

function maelstromPage() {
  const rows = MAELSTROM_PICKS.map(pick => [modeBox("maelstrom", pick.id, `<b>${pick.name}</b>`), pick.what(), counted(true)]);
  const dead = MAELSTROM_DEAD.map(effect => [
    `<b>${effect.name}</b> ${bugWord("bug")}`,
    `${effect.what()} <b>The game hasn't given this since 1.13.0.</b>`,
    counted(false),
  ]);
  return `
    ${modeIntro("maelstrom", `Maelstrom on ${escapeHtml(currentDifficulty().n)}: tick what your mission has.`)}
    <div class="grid">
      ${card("Modifiers that change numbers", table(["Modifier", "What it does", "Here"], rows, true), "wide")}
      ${card(
        "Promised, but never given",
        table(["Modifier", "What the text says", "Here"], dead, true) +
          note("The calculator shows the game as it plays right now, bugs included. When Fatshark fixes these, they'll get a switch."),
        "wide",
      )}
      ${modeBugCards("maelstrom")}
    </div>`;
}

/* ---- Havoc ---- */

function rottenArmourText() {
  const names = GAME.rotten.who.map(id => enemiesById[id]?.n || id).join(", ");
  return `These can spawn with Rotten Armour: ${names}. Damage I deal gets a switch for it on them.`;
}

const textOf = what => (typeof what === "function" ? what() : what);

// What each Havoc rank modifier changes, worked out from this rank's values. counted: whether the math uses it.
const HAVOC_RANK_TEXT = {
  reduce_health_and_wounds: h => [`Your health ${percent(h.pl_max_health_modifier || 0)}`, true],
  reduce_toughness: h => [`Your toughness ${h.pl_toughness || 0}`, true],
  reduce_toughness_regen: h => [`Toughness regeneration ${percent(h.pl_toughness_regen_rate_modifier || 0)}`, true],
  havoc_vent_speed_reduction: h => [`Quelling peril takes ${percent(upToTwoDecimals((h.pl_vent_warp_charge_speed || 1) - 1))} longer`, true],
  buff_elites: h => [`Elites +${percent(h.modify_elite_health || 0)} health`, true],
  buff_specials: h => [`Specialists +${percent(h.modify_special_health || 0)} health`, true],
  buff_monsters: h => [`Monstrosities +${percent(h.modify_monster_health || 0)} health, ${h.add_num_monsters || 0} more of them`, true],
  buff_horde: h => [`Hordes +${percent(h.modify_horde_health || 0)} health and +${percent(h.modify_horde_hit_mass || 0)} hit mass (harder to cleave)`, true],
  melee_minion_attack_speed: h => [`Melee enemies attack ${percent(h.en_melee_melee_attack_speed || 0)} faster`, true],
  ranged_minion_attack_speed: h => [
    `Gunners shoot ${percent(h.en_ranged_ranged_attack_speed || 0)} faster, ${upToTwoDecimals(h.en_ranged_minion_num_shots_modifier || 1)}× the shots per burst`,
    true,
  ],
  melee_minion_power_level_buff: h => [`Melee enemies hit ${percent(h.melee_minion_power_level_modifier || 0)} harder`, true],
  melee_minion_permanent_damage: h => [
    `${percent(h.en_melee_permanent_damage_ratio || 0)} more of melee damage turns into corruption. Enemy damage on me shows the share for each attack.`,
    true,
  ],
  ammo_pickup_modifier: h => [`Ammo pickups give ${percent(h.ammo_pickup_modifier || 1)} of normal`, false],
  more_elites: h => [`${percent(h.add_more_elites || 0)} more elites`, false],
  more_ogryns: h => [`${percent(h.add_more_ogryns || 0)} more Ogryns`, false],
  more_alive_specials: h => [`Up to ${h.add_max_alive_specials || 0} more specialists alive at once`, false],
  horde_spawn_rate_increase: h => [`Hordes come ${percent(upToTwoDecimals((h.horde_spawn_rate_modifier || 1) - 1))} more often`, false],
  terror_event_point_increase: h => [`Event waves ${percent(h.terror_event_point_modifier || 0)} bigger`, false],
};

// Havoc mission modifiers: whether they're in the numbers, what they do, and whether ticking one changes anything.
// The ones that only bring an enemy need no tick: pick that enemy on the damage tabs.
const HAVOC_CIRCUMSTANCE_TEXT = {
  mutator_havoc_rotten_armor: [true, () => rottenArmourText(), true],
  mutator_havoc_chaos_rituals: [true, "Ritualists summon Daemonhosts. The ritualists can't be staggered at all, and Enemy stagger shows that.", true],
  mutator_havoc_armored_infected: [true, "Poxwalkers and Groaners are replaced by Moebian 21st. Pick that enemy on the damage tabs."],
  mutator_havoc_poxwalker_spewers: [true, "Poxwalker Spewers join the hordes. Pick that enemy on the damage tabs."],
  darkness_01: [false, "The lights are out."],
  darkness_hunting_grounds_01: [false, "The lights are out and Pox Hound packs roam."],
  ventilation_purge_01: [false, "Visibility reduced."],
  ember_01_havoc: [false, "Packs of flamers and bombers, Scabs only."],
};

function havocPage() {
  const rank = currentDifficulty();
  if (!rank.r) return `${lockedNotice("havoc")}${modeBugCards("havoc")}`;

  const rankRows = Object.entries(rank.lv)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, level]) => {
      const [text, isCounted] = (HAVOC_RANK_TEXT[name] || (() => [readableName(name), false]))(rank);
      return [`<b>${escapeHtml(readableName(name))}</b><br><small>level ${level}</small>`, escapeHtml(text), counted(isCounted)];
    });

  const fadingRank = HAVOC_MODE.fading[0];
  const second = rank.r >= HAVOC_MODE.fading[1];
  const fading = havocHasFadingLight()
    ? [
        [
          "Weaker Monstrosities",
          `Specialists have a ${percent(HAVOC_MODE.weak_chance[second ? 1 : 0])} chance to spawn as a Beast of Nurgle, Plague Ogryn or Chaos Spawn with
            ${percent(HAVOC_MODE.weak_monsters[second ? 1 : 0].chaos_spawn)} of the health. Damage I deal gets a switch for it on those three.`,
          counted(true),
        ],
        ["Gunners fire more often", `Enemy gunners wait ${percent(HAVOC_MODE.auricShots)} as long between bursts. Counted when Enemy damage on me counts by seconds.`, counted(true)],
        ["Harder to stagger", `Loaded, but the game never reads it ${bugWord("bug")}. Enemies keep their normal stagger, and so does the calculator.`, counted(false)],
        ["More captains, the Twins, bigger hordes", "Spawns only.", counted(false)],
      ]
    : [];

  const circumstanceRows = HAVOC_MODE.circumstances
    .filter(circumstance => HAVOC_CIRCUMSTANCE_TEXT[circumstance.id])
    .map(circumstance => {
      const [isCounted, what, hasSwitch] = HAVOC_CIRCUMSTANCE_TEXT[circumstance.id];
      const name = `<b>${escapeHtml(circumstance.n)}</b>`;
      return [
        hasSwitch ? modeBox("havoc", circumstance.id, name) : name,
        `${escapeHtml(textOf(what))}<br><small>${gameText(circumstance.d)}</small>`,
        counted(isCounted),
      ];
    });

  return `
    ${modeIntro("havoc", `Havoc ${rank.r}: the rank's own modifiers are always on. Tick the mission modifiers your mission has.`)}
    <div class="grid">
      ${card(
        "Mission modifiers",
        table(["Modifier", "What it does", "Here"], circumstanceRows, true) +
          note(`A rank ${rank.r} mission rolls ${havocModifierCount(rank.r)}, and sometimes a theme (darkness, ventilation purge or inferno) on top.
            Tick the ones with a box when your mission has them.`),
        "wide",
      )}
      ${card(`Always on at Havoc ${rank.r}`, splitTable(["Modifier", "At this rank", "Here"], rankRows, true) + note("The levels come from the game's own table of ranks."), "wide")}
      <div class="wide grid pair">
        ${fading.length ? card(`The Emperor's Fading Light (from Havoc ${fadingRank})`, table(["Effect", "What it does", "Here"], fading, true)) : ""}
        ${modeBugCards("havoc", "")}
      </div>
    </div>`;
}

/* ---- Mortis Trials ---- */

function mortisRow(buff) {
  const picks = view.modes.mortis;
  const isOn = !!picks[buff.id];
  const bugs = mortisBuffBugs(buff.id)
    .map(bug => ` ${bugTip(bug.kind, `${escapeHtml(bug.what)} ${keetPageLink(bug.card, "Keet's card")}.`)}`)
    .join("");
  const extras = [];
  if (isOn && mortisMomentary(buff).length) {
    extras.push(
      `<label><input type="checkbox" data-mode-pick="mortis|${buff.id}|on" ${picks[buff.id + "|on"] ? "checked" : ""}> going right now</label>`,
    );
  }
  if (isOn && mortisBuilding(buff).length) {
    // Some build with each ally nearby (a third each), others with ammo or stamina.
    const shares = [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1].map(share => [String(share), percent(share)]);
    extras.push(
      `<label>built up <select data-mode-share="mortis|${buff.id}">${optionList(shares, String(mortisShare(buff.id)))}</select></label>`,
    );
  }
  return [
    modeBox("mortis", buff.id, `<b>${escapeHtml(buff.n)}</b>`, isOn) + bugs,
    gameText(buff.d) + (extras.length ? `<div class="bar">${extras.join("")}</div>` : ""),
  ];
}

function mortisPage() {
  const classId = build.cls;
  const usable = MORTIS.buffs.filter(isMortisCounted).filter(buff => isMortisForClass(buff, classId));
  const notCounted = MORTIS.buffs.filter(buff => !isMortisCounted(buff) && isMortisForClass(buff, classId));
  const inFamily = family => usable.filter(buff => buff.where.some(place => place.fam === family));
  const families = MORTIS.families
    .map(family => [family, inFamily(family.id)])
    .filter(([, buffs]) => buffs.length)
    .map(([family, buffs]) => card(`${escapeHtml(family.n)} bonuses`, table(["Bonus", "What it does"], buffs.map(mortisRow), true)));
  const legendary = usable.filter(buff => buff.where.some(place => place.leg));
  const forEveryone = legendary.filter(buff => buff.where.some(place => place.leg && !place.cls));
  const forClass = legendary.filter(buff => !forEveryone.includes(buff));
  const pickedCount = MORTIS.buffs.filter(buff => isPicked("mortis", buff.id)).length;
  const otherBugs = modeBugs("mortis").filter(bug => notCounted.some(buff => buff.id === bug.buff));

  return `
    ${modeIntro(
      "mortis",
      `Mortis Trials on ${escapeHtml(currentDifficulty().n)}: tick the bonuses you've taken. ${pickedCount ? `<b>${pickedCount} picked.</b>` : ""}`,
    )}
    ${note(`Only bonuses that change a number the calculator works out are listed. Ones that only work at certain moments have a "going right now" switch,
      and ones that build up have a "built up" choice. Class bonuses are for ${escapeHtml(currentClass().name)}; some only come with a certain blitz or ability.`)}
    <div class="grid">
      ${families.join("")}
      ${card("Legendary bonuses for everyone", table(["Bonus", "What it does"], forEveryone.map(mortisRow), true))}
      ${forClass.length ? card(`Legendary bonuses for ${escapeHtml(currentClass().name)}`, table(["Bonus", "What it does"], forClass.map(mortisRow), true)) : ""}
      ${card(
        `Not in the numbers (${notCounted.length})`,
        `<details><summary>Bonuses that set off explosions, shocks, fire, pickups or chances the calculator can't turn into a number</summary>
          <ul class="everything">${notCounted
            .map(buff => {
              const bugs = mortisBuffBugs(buff.id)
                .map(bug => ` ${bugTip(bug.kind, `${escapeHtml(bug.what)} ${keetPageLink(bug.card, "Keet's card")}.`)}`)
                .join("");
              return `<li><b>${escapeHtml(buff.n)}</b>${bugs}<br>${gameText(buff.d)}</li>`;
            })
            .join("")}</ul></details>`,
        "wide",
      )}
      ${otherBugs.length || modeBugs("mortis").length ? modeBugCards("mortis") : ""}
    </div>`;
}

/* ---- Expeditions ---- */

// Whether each is in the numbers, and what it does. Only the ones in the numbers get a tick box.
const EXPEDITION_TEXT = {
  rotten: [true, () => rottenArmourText()],
  storm: [true, "Lightning strikes near you. Enemy damage on me lists the strike, which goes straight through toughness."],
  flies: [true, "A swarm that chases you: 50% slower and poisoned for up to 15 s. Enemy damage on me lists the poison."],
  blight: [true, "Blighted enemies burst when they die, spreading the blight and leaving corruption goo. Enemy damage on me lists standing in the goo."],
  hounds: [false, "Pox Hound packs roam. Pick the Pox Hound on the damage tabs for its numbers."],
  vortex: [
    false,
    "Dust vortexes slow you by 30% and can grab you. While one holds you, and for 2 s after, enemy gunners almost always miss you. Enemy damage on me has a Landing % for that.",
  ],
};

function expeditionModifierName(modifier) {
  const found = EXPEDITION.modifiers.find(entry => modifier.muts.includes(entry.id));
  return found?.n || readableName(modifier.id);
}

function expeditionPage() {
  const rows = EXPEDITION_MODIFIERS.map(modifier => {
    const [isCounted, what] = EXPEDITION_TEXT[modifier.id];
    const found = EXPEDITION.modifiers.find(entry => modifier.muts.includes(entry.id));
    const name = `<b>${escapeHtml(expeditionModifierName(modifier))}</b>`;
    return [
      isCounted ? modeBox("expedition", modifier.id, name) : name,
      `${escapeHtml(textOf(what))}${found?.d ? `<br><small>${gameText(found.d)}</small>` : ""}`,
      counted(isCounted),
    ];
  });
  return `
    ${modeIntro("expedition", `Expedition on ${escapeHtml(currentDifficulty().n)}: tick the modifiers on your map.`)}
    <div class="grid">
      ${card(
        "Expedition modifiers",
        table(["Modifier", "What it does", "Here"], rows, true) +
          note(`Fatshark's servers pick which ones a run gets, so every one in the game's files is listed. Darkness, dawn, the timer,
            the shop and the map ones don't change hit numbers.`),
        "wide",
      )}
      ${modeBugCards("expedition")}
    </div>`;
}

/* ---- The bar under the tabs while a mode counts ---- */

function modeBanner() {
  const kind = activeMode();
  const message = view.modeNote ? `<p class="mode-note">${escapeHtml(view.modeNote)}</p>` : "";
  view.modeNote = "";
  if (!kind) return message;
  const count = Object.entries(view.modes[kind]).filter(([id, on]) => on && !id.includes("|")).length;
  return `${message}<div class="mode-banner">
    <b>${MODE_NAMES[kind]} modifiers on</b> (${count}): they count on every tab.
    <button data-tab="${kind}">Change</button> <button data-action="modes-off">Turn off</button>
  </div>`;
}
