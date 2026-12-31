// ==========================================================
// accuracy.js: the Accuracy page. Shows how our forecast has done
// against each model, using the replay in prediction.js.
// ==========================================================

// Says how far ahead our blend beats every single model, and where it doesn't.
function describeLeads(summary) {
  const losing = LEADS.filter((lead) => {
    const others = Object.values(summary[lead].models).filter(isNumber);
    return others.length && summary[lead].ours > Math.min(...others);
  });
  if (!losing.length) return "<p>Our blend beat every single model, however far ahead we looked.</p>";
  const names = joinWords(losing.map(String));
  return `<p>At ${names} ${losing.at(-1) === 1 ? "day" : "days"} ahead, a single model did better than our blend. That's worth knowing before you plan around it.</p>`;
}

function renderAccuracy(weather) {
  const element = document.getElementById("accuracy-content");
  const { learned } = weather;
  const stations = escapeHtml(joinWords(weather.nearby.map((station) => station.name)));
  if (!learned?.summary[1].count) {
    element.innerHTML = "<p>Past forecasts couldn't load, so there is nothing to score yet. The forecast is a plain average of the models for now.</p>";
    return;
  }
  const tomorrow = learned.summary[1];
  const rows = [
    { name: "Our forecast", miss: tomorrow.ours, isOurs: true },
    { name: "Plain average", miss: tomorrow.plainAverage },
    ...MODELS.map((model) => ({ name: model.name, from: model.from, miss: tomorrow.models[model.id] })),
  ].filter((row) => isNumber(row.miss)).sort((a, b) => a.miss - b.miss);
  const best = rows.find((row) => !row.isOurs && row.name !== "Plain average");
  const worst = rows.at(-1).miss;
  const better = Math.round((1 - tomorrow.ours / best.miss) * 100);

  element.innerHTML = `
    <h2>Tomorrow's temperature: average miss</h2>
    <p>Over the past ${REPLAY_DAYS} days, our forecast for the next day's high and low missed by <strong>${tomorrow.ours.toFixed(1)}°</strong> on average.
      ${better > 0 ? `The best single model, ${escapeHtml(best.name)}, missed by ${best.miss.toFixed(1)}°.` : `Right now ${escapeHtml(best.name)} is doing better, at ${best.miss.toFixed(1)}°.`} Shorter bars are better.</p>
    <div class="compare" role="list">${rows.map((row) => `<div role="listitem" class="${row.isOurs ? "is-ours" : ""}" title="${escapeHtml(row.from ?? "")}">
      <span>${escapeHtml(row.name)}</span><span class="track"><i style="width:${(row.miss / worst) * 82}%"></i>${row.miss.toFixed(1)}°</span></div>`).join("")}</div>

    <h2>Further ahead is harder</h2>
    ${describeLeads(learned.summary)}
    <div id="lead-chart"></div>

    <h2>What we said the day before, and what happened</h2>
    <div class="two-charts"><div><h3>Highs</h3><div id="check-high"></div></div><div><h3>Lows</h3><div id="check-low"></div></div></div>

    <h2>How it works</h2>
    <p>Nine weather models from six countries and Europe's shared center predict your weather. Each has habits, such as running warm on clear nights. Every day this app:</p>
    <ol>
      <li>compares what each model said, up to 7 days ahead, with what thermometers nearby measured (the middle reading from ${stations}),</li>
      <li>subtracts each model's usual error, with recent days counting most,</li>
      <li>blends the models, trusting the accurate ones more.</li>
    </ol>
    <p>The test is fair: each past day is predicted using only what was known at the time. The models are scored as they come, without our corrections. Only temperature is corrected and scored. Rain chances come from counting how many of about 80 model runs are wet.</p>`;

  drawChart("lead-chart", {
    label: "Average miss by how many days ahead",
    height: 200,
    names: LEADS.map((lead) => `${lead} ${lead === 1 ? "day" : "days"} ahead`),
    ticks: LEADS.map((lead, index) => ({ index, text: `${lead} ${lead === 1 ? "day" : "days"}` })),
    include: [0],
    series: [
      { name: "Our forecast", color: "var(--sky-blue)", values: LEADS.map((lead) => learned.summary[lead].ours) },
      { name: "Best single model", color: "#f47230", values: LEADS.map((lead) => Math.min(...Object.values(learned.summary[lead].models).filter(isNumber))) },
      { name: "Plain average", color: "#8c948c", values: LEADS.map((lead) => learned.summary[lead].plainAverage) },
    ],
    format: (value, isExact) => `${isExact ? value.toFixed(1) : value}°`,
  });

  ["high", "low"].forEach((part) => {
    const checks = learned.replay.filter((row) => row.lead === 1 && row.part === part).slice(-30);
    drawChart(`check-${part}`, {
      label: `Predicted and measured ${part}s for the past 30 days`,
      height: 200,
      names: checks.map((row) => formatDate(row.date)),
      ticks: checks.flatMap((row, index) => (index % 7 === 0 ? [{ index, text: formatShortDate(row.date) }] : [])),
      series: [
        { name: "Measured", color: "#26352a", values: checks.map((row) => row.actual) },
        { name: "Predicted the day before", color: "var(--sky-blue)", values: checks.map((row) => row.ours) },
      ],
      format: (value) => `${Math.round(value)}°`,
    });
  });
}

function renderForecasterNotes(weather) {
  const { notes } = weather;
  document.getElementById("forecaster-notes").innerHTML = notes ? `
    <h2>What the local forecasters are thinking</h2>
    <p>National Weather Service forecasters write these notes for each other a few times a day. They're technical, and a great way to learn.</p>
    <details class="numbers"><summary>Read the latest, from ${escapeHtml(new Date(notes.time).toLocaleString("en-US", { timeZone: TIME_ZONE, weekday: "long", hour: "numeric", minute: "2-digit" }))}</summary>
      <pre class="notes-text">${escapeHtml(notes.text.trim())}</pre></details>` : "";
}
