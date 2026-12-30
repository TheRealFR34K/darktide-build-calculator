// Small HTML building blocks shared by every page.

const find = (selector, root = document) => root.querySelector(selector);

const option = (value, text, selected) =>
  `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}>${escapeHtml(text)}</option>`;

// field is where the choice gets saved: a path in the build ("m.b.0"), or "v." and a view setting.
const dropdown = (field, options) => `<select data-field="${field}">${options}</select>`;

const optionList = (pairs, selected) => pairs.map(([value, text]) => option(value, text, selected)).join("");

// On phones, wide tables turn into one card per row, with the headings as labels (see style.css).
// lines: on phones, every cell gets its own full-width line, for tables of long text (the mode tabs).
const WIDE_TABLE = 4;

function table(headings, rows, lines = false) {
  const labels = headings.map(heading => escapeHtml(heading.replace(TIP_TEXT, "").replace(/<[^>]*>/g, "")));
  const cells = row => row.map((cell, index) => `<td data-label="${labels[index] ?? ""}">${cell}</td>`).join("");
  return `
  <div class="table-scroll ${lines ? "stacks lines" : headings.length >= WIDE_TABLE ? "stacks" : ""}"><table>
    <thead><tr>${headings.map(heading => `<th>${heading}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${cells(row)}</tr>`).join("")}</tbody>
  </table></div>`;
}

// A long table as two halves side by side on PC (style.css stacks them on a phone). Short ones stay whole.
const SPLIT_FROM_ROWS = 12;
function splitTable(headings, rows, lines = false) {
  if (rows.length < SPLIT_FROM_ROWS) return table(headings, rows, lines);
  const half = Math.ceil(rows.length / 2);
  return `<div class="split-tables">${table(headings, rows.slice(0, half), lines)}${table(headings, rows.slice(half), lines)}</div>`;
}

// A word or mark with a short explanation: app.js shows the text in a pop-up on hover, tap or Tab. The text must not
// hold another <span>, so TIP_TEXT can find where it ends.
const tip = (trigger, text, className = "") =>
  `<span class="tip ${className}" tabindex="0">${trigger}<span class="tip-text">${text}</span></span>`;
const TIP_TEXT = /<span class="tip-text">[\s\S]*?<\/span>/g;

const card = (title, body, className = "") => `<section class="card ${className}"><h2>${title}</h2>${body}</section>`;

const note = text => `<p class="note">${text}</p>`;

const scoreBadge = (score, details = "") => {
  const level = score > 10 || score === "11+" ? "over" : score >= 8 ? "high" : score >= 5 ? "medium" : "low";
  return `<span class="score ${level}" title="${escapeHtml(details)}">${score}</span>`;
};

// Shows the number without buffs, plus the one with them when it's different.
const withSwitches = (always, switched) =>
  always === switched ? switched : `${always} <small>(${switched} with buffs)</small>`;
