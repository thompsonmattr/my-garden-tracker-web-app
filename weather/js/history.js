// ==========================================================
// history.js: the History page.
// ==========================================================

function renderHistory(weather) {
  const { climate, climateStation: station } = weather;
  const intro = document.getElementById("history-intro");
  if (!climate) {
    intro.textContent = "Past weather is loading, or couldn't load. Try again in a few minutes.";
    return;
  }
  intro.textContent = `Thermometer records from ${station.name}, ${HISTORY_START.slice(0, 4)} to now, ${formatMiles(station.miles)} from ${weather.place.name}.`;
  renderHistoryTiles(climate, weather);
  renderFreezeOdds(climate, weather);
  renderYear(climate, weather);
  renderYearRain(climate, weather);
}

function renderHistoryTiles(climate, weather) {
  const today = weather.now.slice(0, 10);
  const usual = climate.normals[monthAndDay(today)];
  document.getElementById("history-tiles").innerHTML = [
    { icon: "temp", label: `Usual high, ${formatShortDate(today)}`, value: degrees(usual.high), note: `Forecast: ${degrees(weather.forecast.days[0].high)}` },
    { icon: "moon", label: "Usual low", value: degrees(usual.low), note: `Forecast: ${degrees(weather.forecast.days[0].low)}` },
    { icon: "sun", label: "Hottest on this date", value: degrees(usual.recordHigh?.high), note: `In ${usual.recordHigh?.year}` },
    { icon: "snow", label: "Coldest on this date", value: degrees(usual.recordLow?.low), note: `In ${usual.recordLow?.year}` },
  ].map(createTile).join("");
}

function renderFreezeOdds(climate, weather) {
  const { freezes } = climate;
  const year = weather.now.slice(0, 4);
  const show = (day) => (day ? fromDateText(`2024-${day}`).toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "unknown");
  const last = getTypicalLastFreeze(freezes);
  const first = getTypicalFirstFreeze(freezes);
  if (!last || !first) {
    document.getElementById("freeze-text").textContent = "This station doesn't have enough years of records.";
    return;
  }
  const latest = freezes.springs.filter((item) => item.day).sort((a, b) => b.day.localeCompare(a.day))[0];
  document.getElementById("freeze-text").textContent =
    `Half of springs see their last freeze by ${show(last)}. To cut the risk to 1 year in 10, wait until ${show(getSafeSpringDay(freezes, 0.1))}. `
    + `The latest since ${HISTORY_START.slice(0, 4)} was ${show(latest.day)}, ${latest.year}. The first fall freeze usually comes around ${show(first)}.`;

  const createChart = (id, from, to, getChance, label) => {
    const days = YEAR_DAYS.filter((day) => day >= from && day <= to);
    drawChart(id, {
      label,
      names: days.map(show),
      ticks: days.flatMap((day, index) => (/-(01|15)$/.test(day) ? [{ index, text: formatShortDate(`${year === "2024" ? year : "2024"}-${day}`) }] : [])),
      series: [{ name: "of years", color: "var(--sky-blue)", values: days.map((day) => getChance(freezes, day)) }],
      lines: [{ value: 0.5, name: "Half of years" }],
      include: [0, 1],
      format: percent,
    });
  };
  createChart("spring-chart", "02-01", "04-30", getSpringFreezeChance, "Chance of another freeze on or after each day of spring");
  createChart("fall-chart", "10-15", "12-31", getFallFreezeChance, "Chance that it has already frozen by each day of fall");
}

function renderYear(climate, weather) {
  const today = weather.now.slice(0, 10);
  const dates = Array.from({ length: 365 }, (_, index) => addDays(today, index - 365));
  const getUsual = (part) => dates.map((date) => climate.normals[monthAndDay(date)][part]);
  const getActual = (part) => dates.map((date) => climate.records[date]?.[part]);

  const differences = dates.flatMap((date, index) => {
    const day = climate.records[date];
    const usual = climate.normals[monthAndDay(date)];
    return isNumber(day?.high) && isNumber(day.low) ? [(day.high + day.low - usual.high - usual.low) / 2] : [];
  });
  const difference = average(differences);
  document.getElementById("year-text").textContent = isNumber(difference)
    ? `The past 12 months ran ${Math.abs(difference).toFixed(1)}° ${difference > 0 ? "warmer" : "cooler"} than the average since ${HISTORY_START.slice(0, 4)}.` : "";

  [["high-chart", "high"], ["low-chart", "low"]].forEach(([id, part]) => drawChart(id, {
    label: `Daily ${part}s for the past year, against the usual ${part}`,
    height: 200,
    names: dates.map((date) => formatDate(date)),
    ticks: getMonthTicks(dates),
    series: [
      { name: `Measured ${part}`, color: "var(--sky-blue)", values: getActual(part) },
      { name: `Usual ${part}`, color: "#26352a", values: getUsual(part), isDashed: true },
    ],
    lines: part === "low" ? [{ value: FREEZE, name: "Freezing, 32°" }] : [],
    format: (value) => `${Math.round(value)}°`,
  }));
}

function renderYearRain(climate, weather) {
  const rain = getYearRain(climate.records, climate.normals, weather.now.slice(0, 10));
  const latest = rain.at(-1);
  const difference = latest.actual - latest.usual;
  document.getElementById("rain-text").textContent =
    `${latest.actual.toFixed(1)} in so far, ${Math.abs(difference).toFixed(1)} in ${difference < 0 ? "below" : "above"} the usual ${latest.usual.toFixed(1)} in for this date.`;
  drawChart("rain-chart", {
    label: "Rain added up through the year, against the usual amount",
    names: rain.map((day) => formatDate(day.date)),
    ticks: getMonthTicks(rain.map((day) => day.date)),
    include: [0],
    series: [
      { name: "This year", color: "var(--sky-blue)", values: rain.map((day) => day.actual) },
      { name: "Usual", color: "#26352a", values: rain.map((day) => day.usual), isDashed: true },
    ],
    format: (value, isExact) => (isExact ? `${value.toFixed(1)} in` : `${value} in`),
  });
}
