// The two weapon cards on the Build page: damage, crit, cleave, ammo and reload.

function weaponCard(hand) {
  const weapon = equipped(hand);
  if (!weapon) return "";

  const dumped = weapon.stats.find(stat => stat.k === build[hand].d);
  const isCharged = Object.values(weapon.acts).some(action => action.cd);
  return card(
    escapeHtml(weaponName(weapon)) + weaponBugMark(weapon),
    weaponBugNotes(weapon) +
      table(["Damage", "In-game card", "With your build"], cardDamageRows(hand)) +
      table(["", ""], weaponFacts(hand)) +
      note(`The first number matches the card in the game. The second adds your talents, blessings and perks that work on any
        enemy. Bonuses that come and go in a fight (stacking damage, Strength on a charge and so on) only show here once
        you switch them on under <b>Your buffs</b> below. Damage I deal has the rest. ${isCharged ? "Charged attacks are shown at full charge. " : ""}${
          dumped ? `Counted with ${escapeHtml(dumped.n)} at 60.` : "No dump stat picked, so all five stats count as 80."
        }`),
  );
}

function cardLabel({ a: action, n: name }) {
  if (/shoot_hip|^action_shoot$/.test(action)) return "Hipfire";
  if (/zoom/.test(action)) return /charged/.test(action) ? "Aimed, charged" : "Aimed";
  return /brace/.test(action) ? "Braced" : name;
}

// The number on the in-game card, then the same number raised by your build.
function cardDamageRows(hand) {
  const weapon = equipped(hand);
  const always = totalStats(weapon.slot, false);
  const switched = totalStats(weapon.slot, true);

  return (weapon.card || []).map(line => {
    const label = escapeHtml(cardLabel(line));
    const profile = weapon.acts[line.a]?.p?.[0];
    if (!profile) return [label, whole(line.v), "–"];

    const isGunshot = GUNSHOT_KINDS.has(profile.l) || profile.l === "hit";
    const hit = {
      ranged: weapon.slot === "ranged" && isGunshot,
      explosion: isBlast(profile.l),
      attackType: OWN_ATTACK_TYPE[weapon.acts[line.a].k],
    };
    const bare = hitDamage(profile, 1, UNARMOURED, {}, hit);

    // Perks against unarmoured enemies don't belong on a number that's about any enemy.
    const raised = stats => {
      const buffed = hitDamage(profile, 1, UNARMOURED, { ...stats, unarmored_damage: 1 }, hit);
      return whole(line.v * (bare ? buffed / bare : 1));
    };
    return [label, whole(line.v), `<b>${withSwitches(raised(always), raised(switched))}</b>`];
  });
}

function weaponFacts(hand) {
  const weapon = equipped(hand);
  const always = totalStats(weapon.slot, false);
  const switched = totalStats(weapon.slot, true);
  const facts = [];
  const add = (name, show) => facts.push([name, withSwitches(show(always), show(switched))]);

  add("<b>Crit chance</b>", stats => percent(critChance(stats, weapon)));
  if (weapon.slot === "melee") addMeleeFacts(weapon, add);
  else addShotCleave(weapon, add);
  const hasCharge = addChargeTimes(weapon, add);
  if (weapon.slot === "ranged") {
    if (!hasCharge) addFireRate(weapon, add);
    addAmmo(weapon, add);
    addReload(weapon, add);
    if (weapon.vents) addHeat(weapon, add, facts);
  }
  return facts;
}

const poxwalkerMass = () => enemyMass(enemiesById.chaos_poxwalker);
const poxwalkersHit = (attack, stats, weapon) =>
  whole(enemiesHit(attack.swings[0].profile, stats, poxwalkerMass(), weapon));

function addMeleeFacts(weapon, add) {
  const combos = attacksOf(weapon).filter(attack => attack.isCombo);
  add("Attack speed", stats => percent(attackSpeed(stats, weapon)));

  for (const combo of combos.filter(attack => !attack.isPowered)) {
    const time = combo.swings.reduce((total, swing) => total + swing.time, 0);
    const label = combo.label.replace(" combo", " attacks") + " per second";
    add(label, stats => oneDecimal((combo.swings.length / time) * attackSpeed(stats, weapon)));
  }
  for (const combo of combos) {
    const label = escapeHtml(combo.label.replace(" combo", "").toLowerCase());
    add(`<b>Cleave</b>, Poxwalkers per ${label.replace(/ swing$/, "")} swing`, stats => poxwalkersHit(combo, stats, weapon));
  }
}

function addShotCleave(weapon, add) {
  const isShotgun = attack => attack.swings[0].profile.pel;
  const shot = attacksOf(weapon).find(attack => attack.kind === "shot" && !isShotgun(attack));
  if (shot) add("<b>Cleave</b>, Poxwalkers per shot", stats => poxwalkersHit(shot, stats, weapon));
}

function addChargeTimes(weapon, add) {
  const chargeActions = {}; // charge time -> the first action that takes that long
  for (const [name, action] of Object.entries(weapon.acts)) {
    if (action.cd) chargeActions[action.cd] ??= name;
  }

  const charges = Object.entries(chargeActions);
  for (const [time, name] of charges) {
    let which = "";
    if (charges.length > 1) {
      which = escapeHtml(
        readableName(name)
          .replace(/^Charge /, "")
          .toLowerCase(),
      );
      if (/direct/.test(name)) which = "quick shot";
      if (name === "action_charge") which = "full";
      which = ", " + which;
    }
    add(`<b>Charge time</b>${which}`, stats => seconds(time * multiplier(stats, "charge_up_time")));
  }
  return charges.length > 0;
}

function addFireRate(weapon, add) {
  const times = attacksOf(weapon)
    .filter(attack => attack.ranged && attack.swings[0].time)
    .map(attack => attack.swings[0].time);
  if (times.length) add("Shots per second", stats => oneDecimal(attackSpeed(stats, weapon) / Math.min(...times)));
}

// Same rounding as the game: a bigger clip rounds up, reserve ammo rounds down.
function addAmmo(weapon, add) {
  const clip = Math.floor(weapon.clip + 1e-6);
  const reserve = Math.floor(weapon.res + 1e-6);
  if (weapon.clip) add("Clip", stats => whole(Math.ceil(clip * multiplier(stats, "clip_size_modifier") - 1e-6)));
  if (weapon.res) {
    add("Reserve ammo", stats => whole(Math.floor(reserve * multiplier(stats, "ammo_reserve_capacity") + 1e-6)));
  }
}

function addHeat(weapon, add, facts) {
  for (const [action, which] of [
    ["action_shoot", "quick"],
    ["action_shoot_charged", "fully charged"],
  ]) {
    const swing = { action, critChance: critOf(weapon.acts[action]) };
    add(`<b>Shots to overheat</b>, ${which}`, stats => shotsBeforeVenting(weapon, swing, stats));
  }
  const burn = fullVentBurn(weapon.vents);
  facts.push(["A full vent burns you for", `${whole(burn * weapon.vents.tm)} toughness, or ${whole(burn)} health`]);
}

function addReload(weapon, add) {
  const actions = Object.values(weapon.acts);
  const speed = stats => multiplier(stats, "reload_speed");
  const magazine = actions.find(action => action.k === "reload_state");
  const singleRound =
    actions.find(
      action => action.rf?.[0] && action.k === "reload_shotgun" && action !== weapon.acts.action_start_reload,
    ) || weapon.acts.action_reload_loop;

  if (magazine && weapon.rl) {
    add("<b>Reload</b>, until it's loaded", stats => seconds(weapon.rl / magazine.ts / speed(stats)));
  } else if (singleRound && singleRound.tt < MAX_REAL_DURATION) {
    const unit = weapon.id.includes("stub") ? "round" : "shell";
    add(`<b>Reload</b>, each ${unit}`, stats => seconds(singleRound.tt / singleRound.ts / speed(stats)));
  }
}
