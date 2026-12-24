// Small HTML building blocks shared by every page.

const find = (selector, root = document) => root.querySelector(selector);

const option = (value, text, selected) =>
  `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}>${escapeHtml(text)}</option>`;

// field is where the choice gets saved: a path in the build ("m.b.0"), or "v." and a view setting.
const dropdown = (field, options) => `<select data-field="${field}">${options}</select>`;

const optionList = (pairs, selected) => pairs.map(([value, text]) => option(value, text, selected)).join("");

const table = (headings, rows) => `
  <div class="table-scroll"><table>
    <thead><tr>${headings.map(heading => `<th>${heading}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;

const card = (title, body, className = "") => `<section class="card ${className}"><h2>${title}</h2>${body}</section>`;

const note = text => `<p class="note">${text}</p>`;

const scoreBadge = (score, details = "") => {
  const level = score >= 8 ? "high" : score >= 5 ? "medium" : "low";
  return `<span class="score ${level}" title="${escapeHtml(details)}">${score}</span>`;
};

// Shows the number without buffs, plus the one with them when it's different.
const withSwitches = (always, switched) =>
  always === switched ? switched : `${always} <small>(${switched} with buffs)</small>`;
