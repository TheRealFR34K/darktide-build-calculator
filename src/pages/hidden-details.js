// The rules behind a talent, blessing or perk that the game doesn't show: triggers, timers and stack limits.

// Checks that are true for nearly everything, so they aren't worth listing.
const BORING_CHECKS = /^(always|any|all|combine|on_item_match|is_item_slot_wielded|check_item_slot)$/;
const BORING_CONDITIONS = /^(any|all|is_item_slot_wielded)$/;

const inWords = name => readableName(name.replace(/^(on|is|has)_/, "")).toLowerCase();
const upToThreeDecimals = value => Number(Number(value).toFixed(3));

function describeBuff({ s: stat, v: value, ty: type }) {
  const sign = value > 0 ? "+" : "";
  if (type === "multiplicative_multiplier") return `${inWords(stat)} ×${upToThreeDecimals(value)}`;

  const isPlainNumber = type === "value" && (Math.abs(value) >= 1 || !/chance|modifier/.test(stat));
  return isPlainNumber
    ? `${inWords(stat)} ${sign}${upToThreeDecimals(value)}`
    : `${inWords(stat)} ${sign}${upToThreeDecimals(value * 100)}%`;
}

function describeStacking(buffs) {
  const adds = buffs.some(buff => buff.ty === "additive_multiplier");
  const multiplies = buffs.some(buff => buff.ty === "multiplicative_multiplier");
  if (adds && multiplies) return "The × ones multiply; the rest add up with other bonuses of the same kind";
  if (multiplies) return "Multiplies on its own, separate from other bonuses";
  if (adds) return "Adds up with other bonuses of the same kind";
  return "";
}

// One list of facts for one effect.
function effectFacts(effect) {
  const facts = [];
  const add = fact => fact && facts.push(fact);

  const buffs = asList(effect.e).filter(
    (buff, index, all) =>
      all.findIndex(other => other.s === buff.s && other.v === buff.v && other.k === buff.k) === index,
  );
  if (buffs.length) {
    add(buffs.map(describeBuff).join(", ") + (effect.tgt ? " (on the enemy)" : ""));
    add(describeStacking(buffs));
  }

  const events = effect.ev || [];
  const checks = (effect.ck || []).filter(name => !BORING_CHECKS.test(name));
  if (checks.length) add("Set off by: " + checks.map(inWords).join(", "));
  else if (events.length) add("Reacts to: " + events.map(event => inWords(event.n)).join(", "));

  const chances = events.map(event => event.c).filter(chance => chance > 0 && chance < 1);
  if (chances.length) add(`${upToThreeDecimals(Math.min(...chances) * 100)}% chance to trigger`);

  const conditions = effect.cf || [];
  const listed = conditions.filter(name => !BORING_CONDITIONS.test(name));
  if (listed.length) add("Only while: " + listed.map(inWords).join(", "));
  if (conditions.includes("is_item_slot_wielded")) add("Only works while you're holding this weapon");

  addTimers(effect, buffs, add);
  return facts;
}

function addTimers(effect, buffs, add) {
  const PERMANENT = 900; // the game writes "forever" as a huge number of seconds
  const ONE_PER_ROUND = 100;

  if (effect.dur && effect.dur < PERMANENT) {
    add(`Lasts ${upToThreeDecimals(effect.dur)} s` + (effect.rf ? ", and a new stack restarts the timer" : ""));
  }
  if (effect.cdur) add(`Each stack lasts ${upToThreeDecimals(effect.cdur)} s`);

  const maxStacks = Math.max(effect.ms || 1, ...buffs.map(buff => buff.m || 1));
  if (maxStacks === ONE_PER_ROUND) add("Builds up with every round you've fired");
  else if (maxStacks > 1) add(`Up to ${maxStacks} stacks`);

  if (effect.iv) add(`Ticks every ${upToThreeDecimals(effect.iv)} s`);
  if (effect.cd) add(`${upToThreeDecimals(effect.cd)} s cooldown`);
  if (effect.kw) add("Also gives: " + effect.kw.map(inWords).join(", "));
}

const BUG_LABELS = { bug: "Bugged", text: "Text is off" };

// The big label, only for lists that are all bugs (the Known bugs cards).
const bugLabel = kind => (kind ? `<span class="bug-tag ${kind}">! ${BUG_LABELS[kind]}</span>` : "");

// The quiet version: the circle and a small word.
const bugWord = kind => (kind ? `<span class="bug-mark ${kind}">!</span> <small class="bug-word">${BUG_LABELS[kind]}</small>` : "");

// The circle (and word) that opens what's wrong, who found it and the link, on hover or tap.
const bugTip = (kind, body, withWord = true) =>
  kind ? tip(withWord ? bugWord(kind) : `<span class="bug-mark ${kind}">!</span>`, `<b>${BUG_LABELS[kind]}.</b> ${body}`, "bug-tip") : "";

const keetPageLink = (section, text = "See what's wrong on Keet's page") =>
  `<a href="${KEET_BUG_PAGE}#${section}" target="_blank" rel="noopener">${text}</a>`;

function blessingBug(blessing) {
  const kind = knownBlessingBug(blessing?.id);
  if (!kind) return "";
  return `<p class="blessing-bug">${bugTip(kind, `Found by Keet. ${keetPageLink(KEET_WEAPONS_SECTION)}.`)}</p>`;
}

// Each listed bug of a weapon: what the game code backs up, who found it, and Keet's card when there is one.
const weaponBugText = entry =>
  `${escapeHtml(entry.what)} Found by ${escapeHtml(entry.credit)}.${entry.card ? ` ${keetPageLink(entry.card, "Details on Keet's page")}.` : ""}`;

function weaponBugNotes(weapon) {
  return knownWeaponBugs(weapon)
    .map(entry => `<p class="blessing-bug">${bugTip(entry.kind, weaponBugText(entry))}</p>`)
    .join("");
}

// The little circle beside a weapon's name. Hover or tap it for what's wrong.
function weaponBugMark(weapon) {
  const kind = knownWeaponBug(weapon);
  if (!kind) return "";
  return " " + bugTip(kind, knownWeaponBugs(weapon).map(weaponBugText).join("<br>"), false);
}

function hiddenDetails(item) {
  const lists = asList(item?.h)
    .map(effectFacts)
    .filter(facts => facts.length)
    .map(facts => `<ul class="hidden-details">${facts.map(fact => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>`);
  return [...new Set(lists)].join("");
}

function perkDetails(perks) {
  const text = perks
    .filter(perk => perk && hiddenDetails(perk))
    .map(perk => note(`<b>${gameText(perk.n || perk.ds)}</b>`) + hiddenDetails(perk))
    .join("");
  return text ? `<details class="perk-details"><summary>Hidden details on these perks</summary>${text}</details>` : "";
}

// The enemy pickers. Enemies with a listed bug get the same circle as weapons; `ids` are every enemy behind the entry.
function enemyPicker(field, entries, chosen, page) {
  const options = entries.map(([value, text, ids]) => {
    const kind = enemyBugKind(ids, page);
    if (!kind) return option(value, text, chosen);
    return `<option value="${escapeHtml(value)}" class="flagged ${kind}"${value === chosen ? " selected" : ""}>${escapeHtml(text)} <span class="bug-mark ${kind}">!</span></option>`;
  });
  return `<select class="enemy-select" data-field="${field}"><button><selectedcontent></selectedcontent></button>${options.join("")}</select>`;
}

function enemyBugKind(ids, page) {
  const kinds = ids.map(id => knownEnemyBug(id, page));
  if (kinds.includes("bug")) return "bug";
  return kinds.includes("text") ? "text" : null;
}

// What's wrong with the picked enemy, under the picker.
function enemyBugNotes(ids, page) {
  const entries = [...new Set(ids.flatMap(id => knownEnemyBugs(id, page)))];
  return entries
    .map(
      entry =>
        `<p class="blessing-bug">${bugTip(entry.kind, `${escapeHtml(entry.what)} Found by Keet. ${keetPageLink(entry.card, "Details on Keet's page")}.`)}</p>`,
    )
    .join("");
}

// A bug of a whole kind of mission, beside what it concerns.
function missionBugNote(key) {
  const entry = MISSION_BUGS[key];
  return `<p class="blessing-bug">${bugTip(entry.kind, `${escapeHtml(entry.what)} Found by Keet. ${keetPageLink(entry.card, "Details on Keet's page")}.`)}</p>`;
}

// A mission effect the game never hands out: shown greyed out so nobody counts on it, and changing nothing.
// Several in a row share one note: pass false to all but the last.
const deadSwitch = (text, key, withNote = true) =>
  `<label class="dead-switch"><input type="checkbox" disabled> ${text}${missionBugMark(key)}${withNote ? ` <small>The game hasn't given ${key === "maelstromBonuses" ? "these" : "this"} since version 1.13.0. ${keetPageLink(MISSION_BUGS[key].card, "Details on Keet's page")}.</small>` : ""}</label>`;

const missionBugMark = key => {
  const entry = MISSION_BUGS[key];
  return " " + bugTip(entry.kind, `${escapeHtml(entry.what)} Found by Keet. ${keetPageLink(entry.card, "Details on Keet's page")}.`, false);
};
