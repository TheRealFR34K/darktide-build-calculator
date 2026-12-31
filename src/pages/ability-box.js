// The Build page's ability box: what your combat ability does, in the setting it's best in (logic/ability-effects.js).

// The Keet mark for a talent, with the game-wide notes inside it like on the Talents tab.
function abilityBugMark(talentId) {
  const kind = knownBug(talentId);
  if (!kind) return "";
  const notes = talentNotes(talentId).map(entry => `${escapeHtml(entry.what)} ${keetPageLink(entry.card, "Details on Keet's page")}.`);
  return bugTip(kind, [...notes, `Found by Keet. ${keetLink()}.`].join("<br>"), false);
}

function abilityCooldown(entry) {
  if (entry.faith) return `<p class="ability-cd">${whole(entry.faith)} Faith</p>`;
  const recharge = entry.recharge;
  if (!recharge) return "";
  const charges = recharge.charges > 1 ? `${whole(recharge.charges)} charges` : "1 charge";
  if (recharge.time == null) return `<p class="ability-cd">${charges}</p>`;
  return `<p class="ability-cd">${seconds(recharge.time)} cooldown · ${charges}</p>`;
}

function abilityEntry(entry) {
  const lines = (entry.lines || [])
    .map(([label, text]) => `<div class="ability-line"><b>${escapeHtml(label)}</b> <span>${text}</span></div>`)
    .join("");
  const modifiers = entry.modifiers.length
    ? `<p class="ability-mods">${entry.modifiers
        .map(node => `${tip(gameText(node.n), gameText(node.ds))}${abilityBugMark(node.t)}`)
        .join(" · ")}</p>`
    : "";
  const tables = (entry.tables || [])
    .map(({ title, headings, rows }) => `<h4 class="ability-table">${escapeHtml(title)}</h4>${table(headings, rows)}`)
    .join("");
  const notes = (entry.notes || []).filter(text => text.trim()).map(note).join("");
  // Buff abilities have nothing to work out: their own text says what they give, so it shows open.
  const isBuff = !(entry.tables || []).length;
  const text = !entry.text
    ? ""
    : isBuff
      ? `<p class="ability-text">${gameText(entry.text)}</p>`
      : `<details class="ability-text"><summary>Game text</summary><p>${gameText(entry.text)}</p></details>`;
  return `<div class="ability-entry">
    <h3>${entry.name}${entry.blitz ? " <small>(Blitz)</small>" : ""} ${abilityBugMark(entry.id)}</h3>
    ${abilityCooldown(entry)}${modifiers}${lines}${tables}${notes}${text}
  </div>`;
}

function abilityBox() {
  const entries = abilityEffects();
  if (!entries.length) return "";
  return card(
    "Your ability",
    entries.map(abilityEntry).join("") +
      note(`On ${escapeHtml(currentDifficulty().n)}, with your always-on talents. Hits you aim go on the head; shouts, dashes and blasts land on the body.`),
    "ability-box",
  );
}
