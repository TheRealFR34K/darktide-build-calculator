// "Toughness": how much you get back from kills and talents over 10 seconds.

function toughnessPage() {
  const player = playerDefence();
  const gainMultiplier = multiplier(player.stats, "toughness_replenish_modifier");

  let total = 0;
  const rows = toughnessSources().map(source => {
    const times = Number(view.recovery[source.key] || 0);
    const gain = source.share * player.toughness * gainMultiplier;
    total += gain * times;
    return [
      `<b>${escapeHtml(source.name)}</b><br><small>${gameText(source.text)}</small>`,
      percent(source.share),
      oneDecimal(gain),
      `<input type="number" min="0" max="200" value="${times}" data-recovery="${escapeHtml(source.key)}">`,
      whole(gain * times),
    ];
  });

  return card(
    "Getting toughness back",
    `<p>Say how often each one happens in 10 seconds of fighting.</p>
    ${table(["Source", "Listed", "You get", "Times in 10 s", "Total"], rows)}
    <p class="headline"><b>${whole(total)}</b> toughness in 10 seconds, or ${oneDecimal(total / player.toughness)} full bars.</p>
    ${note(`Percentages are read from the talent text, so check the wording: some are spread over a few seconds, or only count
      in certain situations. Your bar is ${whole(player.toughness)}.`)}`,
    "wide",
  );
}
