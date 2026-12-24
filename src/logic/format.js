// Turning numbers and game text into something readable.

const HTML_CODES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeHtml = text => String(text ?? "").replace(/[&<>"]/g, character => HTML_CODES[character]);

// Game text has colour codes like {#color(255,0,0)} in it.
const plainText = text => String(text ?? "").replace(/\{#[^}]*\}/g, "");
const gameText = text => escapeHtml(plainText(text)).replace(/\n+/g, "<br>");

// "action_shoot_hip" -> "Shoot hip"
const readableName = name =>
  name
    .replace(/^action_/, "")
    .replace(/_/g, " ")
    .replace(/^./, first => first.toUpperCase());

const isNumber = value => value != null && isFinite(value);
const whole = value => (isNumber(value) ? Math.round(value).toLocaleString("en-US") : "–");
const oneDecimal = value => (isNumber(value) ? Number(value).toFixed(1) : "–");
const upToTwoDecimals = value => Number(value.toFixed(2));

const percent = value => {
  const points = value * 100;
  return points.toFixed(Math.abs(points) % 1 > 0.05 ? 1 : 0) + "%";
};

const seconds = value =>
  isFinite(value) ? (value >= 10 ? oneDecimal(value) : value.toFixed(2)).replace(/\.?0+$/, "") + " s" : "never";
