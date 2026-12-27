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

const bugLabel = kind => (kind ? `<span class="bug-tag ${kind}">! ${BUG_LABELS[kind]}</span>` : "");

const keetPageLink = (section, text = "See what's wrong on Keet's page") =>
  `<a href="${KEET_BUG_PAGE}#${section}" target="_blank" rel="noopener">${text}</a>`;

function blessingBug(blessing) {
  const kind = knownBlessingBug(blessing?.id);
  if (!kind) return "";
  return `<p class="blessing-bug">${bugLabel(kind)} <small>Found by Keet. ${keetPageLink(KEET_WEAPONS_SECTION)}.</small></p>`;
}

// Each listed bug of a weapon: what the game code backs up, who found it, and Keet's card when there is one.
function weaponBugNotes(weapon) {
  return knownWeaponBugs(weapon)
    .map(entry => {
      const link = entry.card ? ` ${keetPageLink(entry.card, "Details on Keet's page")}.` : "";
      return `<p class="blessing-bug">${bugLabel(entry.kind)} <small>${escapeHtml(entry.what)} Found by ${escapeHtml(entry.credit)}.${link}</small></p>`;
    })
    .join("");
}

// The little circle beside a weapon's name. The title says what's wrong when you rest on it.
function weaponBugMark(weapon) {
  const kind = knownWeaponBug(weapon);
  if (!kind) return "";
  const what = knownWeaponBugs(weapon).map(entry => entry.what).join(" ");
  return ` <span class="bug-mark ${kind}" title="${escapeHtml(BUG_LABELS[kind] + ": " + what)}">!</span>`;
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
