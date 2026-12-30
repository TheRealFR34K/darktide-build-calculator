// Build page cards for abilities, Faith and Peril.

const talentNote = talent => note(`<b>${gameText(talent.n)}</b>: ${gameText(talent.ds)}`);

const lastsNote = ability => {
  const time = blitzLasts(ability.t);
  return time ? `<br><small>Lasts ${seconds(time)}</small>` : "";
};

function rechargeCard() {
  const rows = [];
  let hasPause = false;

  for (const slot of ["c", "g"]) {
    const chosen = chosenAbilities(slot);
    if (chosen.length > 1 && chosen.every(ability => SHARED_SKULLS.includes(ability.t))) {
      const charges = rechargeRow(chosen[0], abilityRecharge(chosen[0], false), abilityRecharge(chosen[0], true))[1];
      const names = chosen.map(ability => `<b>${escapeHtml(ability.n)}</b>${lastsNote(ability)}`).join("<br>and ");
      rows.push([`${names}<br><small>They share these charges</small>`, charges, "no timer", "-"]);
      continue;
    }
    for (const ability of chosen) {
      const always = abilityRecharge(ability, false);
      if (ability.pool || (slot === "g" && !always.charges && !ability.cost)) continue;
      rows.push(rechargeRow(ability, always, abilityRecharge(ability, true)));
      hasPause ||= always.time != null && !!ability.pause;
    }
  }

  const stimmTime = stimmRecharge();
  if (stimmTime) {
    rows.push(["<b>Your stimm</b>", "1", seconds(stimmTime), "-"]);
    hasPause = true;
  }

  const pauseNote = hasPause ? " Some of these only start recharging once the effect ends." : "";
  return card(
    "Recharge times",
    table(["", "Charges", "One back", "All back"], rows) +
      note(`"No timer" means it only comes back from pickups or talents.${pauseNote}
        Time refunded by kills or hits isn't in the seconds.`) +
      relatedTalents(),
  );
}

function rechargeRow(ability, always, switched) {
  const talent = takenTalents().find(node => node.t === ability.t);
  const name = `<b>${escapeHtml(gameText(talent?.n || ability.n))}</b>${lastsNote(ability)}`;
  const charges = withSwitches(whole(always.charges), whole(switched.charges));
  if (always.time == null) return [name, charges, "no timer", "-"];

  const hasSeveral = always.charges > 1 || switched.charges > 1;
  const allBack = withSwitches(seconds(always.time * always.charges), seconds(switched.time * switched.charges));
  return [name, charges, withSwitches(seconds(always.time), seconds(switched.time)), hasSeveral ? allBack : "-"];
}

// Talents that give time or charges back in ways the seconds can't show.
function relatedTalents() {
  const givesBack = /(cooldown|replenish|restore|recharge|refund)/i;
  const isAboutAbilities =
    /(cooldown re|ability cooldown|remaining cooldown|cooldown of|\bgrenades?\b|kni(fe|ves)|\bcharges?\b)/i;
  const alreadyListed = [...chosenAbilities("c"), ...chosenAbilities("g")].map(ability => ability.t);

  const talents = takenTalents().filter(
    ({ t: id, ds: text }) =>
      givesBack.test(text || "") && isAboutAbilities.test(gameText(text)) && !alreadyListed.includes(id),
  );
  if (!talents.length) return "";
  return `<details>
    <summary>${talents.length} of your talents also affect this</summary>
    ${talents.map(talentNote).join("")}
  </details>`;
}

/* ---- Faith ---- */

const FAITH_REGEN_TALENTS = {
  dauntless_passive_melee_kills_increase_ability_resource_restored: "Melee kills",
  dauntless_passive_elite_and_special_ranged_kills_increase_ability_resource_restored:
    "Ranged elite or specialist kill",
  dauntless_passive_monster_faith: "Hitting elites, bosses or captains",
  dauntless_keystone_radiance: "Radiance",
  dauntless_keystone_auto_chastise_faith_gen: "Auto-Chastise stacks",
  dauntless_ability_banner_faith_return: "Someone hurt while your Icon is up",
  dauntless_keystone_spell_slinger_tranquility_mode: "Tranquility Mode",
  dauntless_keystone_increased_ability_resource_regen_health_scaling: "Path of the Penitent, almost dead",
};

function faithCard() {
  const always = faithStats(false);
  const switched = faithStats(true);
  const both = show => withSwitches(show(always), show(switched));
  const perSecond = value => value.toFixed(2) + " / s";

  const rows = [
    ["<b>Most Faith</b>", both(faith => whole(faith.max))],
    ["<b>Passive Faith regen</b>", both(faith => perSecond(faith.regen))],
    ["Empty to full", both(faith => seconds(faith.max / faith.regen))],
    ...chosenAbilities("c").map(ability => [
      `${escapeHtml(ability.n)}: costs ${both(faith => oneDecimal(ability.use * faith.cost))}${lastsNote(ability)}`,
      both(faith => seconds((ability.use * faith.cost) / faith.regen)) + " to earn back",
    ]),
  ];

  const givesFaith = /(restore \d+ faith|regenerate \d+% faith|replenish \d+% faith)/i;
  const flatFaith = takenTalents().filter(talent => givesFaith.test(gameText(talent.ds)));
  const autoChastise = hasTalent("dauntless_keystone_auto_chastise")
    ? " <b>Auto-Chastise: you get no Faith while holding a gun.</b>"
    : "";

  return card(
    "Faith",
    table(["", ""], rows) +
      faithBoosts(always.regen, perSecond) +
      note(`Kills don't hand you Faith directly. A few talents make it refill faster after kills or hits, and they show up
        here when you take them.${autoChastise}`) +
      flatFaith.map(talentNote).join(""),
  );
}

function faithBoosts(baseRegen, perSecond) {
  const rows = [];
  let total = baseRegen;

  for (const talent of takenTalents()) {
    const cause = FAITH_REGEN_TALENTS[talent.t];
    if (!cause) continue;
    for (const buff of talent.b) {
      if (buff.s !== "combat_ability_resource_regen_modifier" || isAlwaysOn(buff)) continue;
      const stacks = buff.k === "stack" ? buff.m || 1 : 1;
      const added = buff.v * stacks;
      total += added;
      const label = cause + (stacks > 1 ? ` (${stacks} stacks)` : "") + (buff.d ? `, ${buff.d} s` : "");
      rows.push([label, "+" + percent(added), perSecond(baseRegen + added)]);
    }
  }

  if (!rows.length) return "";
  if (rows.length > 1) rows.push(["<b>All of it at once</b>", "", `<b>${perSecond(total)}</b>`]);
  return table(["While this is up", "Adds", "Faith regen"], rows);
}

/* ---- Peril ---- */

function perilCard() {
  const blitz = chosenAbilities("g")[0] || {};
  const blitzItem =
    ["psyker_throwing_knives", "psyker_chain_lightning"].find(id => blitz.t?.includes(id.replace("psyker_", ""))) ||
    "psyker_smite";

  const items = [
    ["Melee", equipped("m"), "melee"],
    ["Gun", equipped("r"), "ranged"],
    [blitz.n || "Blitz", GAME.psyblitz[blitzItem], "blitz"],
  ]
    .filter(([, item]) => item)
    .map(([name, item, slot]) => ({
      name,
      always: perilStats(item, slot, false),
      switched: perilStats(item, slot, true),
    }));

  const row = (name, show) => [name, ...items.map(item => withSwitches(show(item.always), show(item.switched)))];
  const quellTime = value => (value == null ? "can't" : seconds(value));
  const havoc = currentDifficulty();
  const slowdown =
    havoc.r && havoc.pl_vent_warp_charge_speed
      ? ` This Havoc rank makes quelling take ${percent(havoc.pl_vent_warp_charge_speed - 1)} longer, and that's counted.`
      : "";

  return card(
    term("Peril"),
    table(
      ["Holding", ...items.map(item => escapeHtml(item.name))],
      [
        row("<b>Quell 100% to 0</b>", peril => quellTime(peril.quellFull)),
        row("Quell 50% to 0", peril => quellTime(peril.quellHalf)),
        row("<b>Drains by itself</b>, 100% to 0", peril => seconds(peril.drainFull)),
        row("Peril lost per second, 50 to 97%", peril => peril.drainPerSecond.toFixed(1) + "%"),
        row("Starts draining after", peril => seconds(peril.drainDelay)),
        row("Peril you build", peril => percent(peril.perilBuilt)),
      ],
    ) +
      note(`Quelling is holding the button. Draining is just waiting.${slowdown}`) +
      quellSources(),
  );
}

function quellSources() {
  const mentionsQuelling = item => /quell/i.test(gameText(item.ds));
  const blessings = HANDS.flatMap(hand =>
    blessingsFor(equipped(hand)).filter(option => build[hand].b.includes(option.id)),
  );
  const sources = [...takenTalents(), ...blessings].filter(mentionsQuelling);
  if (!sources.length) return "";
  return note("<b>Also quells or changes quelling on this build</b>") + sources.map(talentNote).join("");
}
