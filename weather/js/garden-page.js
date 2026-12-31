// ==========================================================
// garden-page.js: the Garden page, and the summary that the Garden
// Tracker shows on its dashboard. garden-link.js does the thinking.
// ==========================================================

const yardForm = document.getElementById("yard-form");

function getGardenAdvice(weather) {
  const garden = readGarden();
  const { days } = weather.forecast;
  const yard = getYardDifference(settings.yardLog, weather.records);
  const plants = garden ? getGrowingPlants(garden) : [];
  return {
    garden, plants, yard,
    freezes: getFreezeAdvice(plants, weather.forecast, yard, getNow()),
    heat: getHeatAdvice(plants, days, yard),
    water: garden && plants.length && weather.records ? getWaterAdvice(garden, weather.details, weather.records, settings.yardLog, days) : null,
    planting: weather.climate ? getPlantingAdvice(weather.climate, weather.details, days, garden ? getPlannedCrops(garden) : []) : null,
  };
}

function renderGarden(weather) {
  const advice = getGardenAdvice(weather);
  const { garden, plants, yard } = advice;
  document.getElementById("garden-intro").textContent = plants.length
    ? `Watching ${plants.length} ${plants.length === 1 ? "plant" : "plants"} from My Garden Tracker.`
    : "What the weather means for your plants.";

  document.getElementById("garden-advice").innerHTML = [
    plants.length ? "" : createNoGardenNote(garden),
    ...advice.freezes.map((item) => createFreezeCard(item, advice.freezes, garden)),
    plants.length && !advice.freezes.length && !advice.heat.length ? createSafeCard(weather, plants, yard) : "",
    ...advice.heat.map(createHeatCard),
    advice.water ? createWaterCard(advice.water, garden) : "",
    advice.planting ? createPlantingSection(advice.planting, weather) : "<p>Planting dates couldn't load. Try again in a few minutes.</p>",
  ].join("");
  renderYard(weather, yard);
}

const listTitles = (plants) => joinWords([...new Set(plants.map((plant) => plant.title))]);

function createCard(icon, style, title, body) {
  return `<article class="advice ${style}">${createIcon(icon)}<div><h3>${escapeHtml(title)}</h3>${body}</div></article>`;
}

function createNoGardenNote(garden) {
  return createCard("sprout", "", garden ? "Nothing is growing yet" : "No garden found in this browser",
    `<p>${garden
      ? "Add plants in the Garden Tracker, and freeze, heat and watering advice for them shows here."
      : "Your garden is saved in the browser where you use the Garden Tracker. Open this page in that browser, and it connects by itself."}</p>
    <a class="button button-outline" href="../index.html">Open My Garden Tracker</a>`);
}

function createTaskButton(name, dueDate, garden) {
  const isAdded = hasGardenTask(garden, name, dueDate);
  return `<button type="button" class="button button-outline" data-task="${escapeHtml(name)}" data-due="${dueDate}" ${isAdded ? "disabled" : ""}>
    ${isAdded ? "On your task list" : "Add to my garden tasks"}</button>`;
}

// "Tonight", "Tomorrow night" or "Friday night".
function nameNight(evening) {
  return evening <= getTexasToday() ? "Tonight" : `${nameDay(evening, true)} night`;
}

function describeWhenToCover(item) {
  if (item.coverOn > getTexasToday()) {
    return `Cover them on ${fromDateText(item.coverOn).toLocaleDateString("en-US", { weekday: "long" })}, before sunset.`;
  }
  const hour = getNow().slice(11, 13);
  return hour < "09" || hour >= "17" ? "Cover them now." : "Cover them this evening, before sunset.";
}

// The first night to cover explains how. After that, the short version will do.
function createFreezeCard(item, freezes, garden) {
  const likely = item.plants.filter((plant) => plant.chance >= 0.5);
  const watch = item.plants.filter((plant) => plant.chance < 0.5);
  const isFirstHardFreeze = item === freezes.find((freeze) => freeze.low <= 28);
  const steps = [
    `${item.isLikely ? describeWhenToCover(item) : "Check the forecast again that day. If it turns colder, cover them before sunset."} The coldest hour should be around ${formatTime(item.time)}.`,
    item === freezes.find((freeze) => freeze.isLikely) ? "Reach the cloth all the way to the ground, to hold in the soil's heat. Damp soil holds more, so water it first if it's dry." : "",
    item.staysCold ? "Leave the covers on the next day. It may not get above freezing." : "",
    isFirstHardFreeze ? "Disconnect hoses, and cover outdoor faucets." : "",
  ].filter(Boolean);

  const verb = item.isLikely ? "Cover" : "Check the forecast for";
  const night = `${degrees(item.low)} expected the night of ${formatShortDate(item.evening)}`;
  const longTask = `${verb} ${listTitles(item.plants)}: ${night}`;
  // Task names in the Garden Tracker hold 100 letters.
  const task = longTask.length <= 100 ? longTask : `${verb} ${item.plants.length} plants: ${night}`;
  return createCard("snow", item.isLikely ? "is-urgent" : "is-watch",
    `${nameNight(item.evening)}: ${degrees(item.low)}${item.isLikely ? "" : `, ${percent(item.chance)} chance of damage`}`, `
    ${likely.length ? `<p><strong>Cover:</strong> ${escapeHtml(listTitles(likely))}</p>` : ""}
    ${watch.length ? `<p><strong>Keep an eye on:</strong> ${escapeHtml(listTitles(watch))}</p>` : ""}
    <ul>${steps.map((step) => `<li>${step}</li>`).join("")}</ul>
    ${createTaskButton(task, item.coverOn, garden)}`);
}

function createSafeCard(weather, plants, yard) {
  const getLow = (day) => day.lowAhead ?? day.low; // For today, only what's still to come
  const coldest = weather.forecast.days.slice(0, 7).reduce((best, day) => (getLow(day) < getLow(best) ? day : best));
  const unknown = plants.filter((plant) => !plant.rule);
  return createCard("temp", "", "No plants at risk from cold this week", `<p>The coldest it should get is ${degrees(getLow(coldest) + yard.low.degrees)}, ${nameDayInText(coldest.date)}.</p>
    ${unknown.length ? `<p class="fine-print">We don't have cold limits for ${escapeHtml(listTitles(unknown))}, so check those yourself.</p>` : ""}`);
}

function createHeatCard(item) {
  const names = item.days.map((day) => nameDay(day.date));
  return createCard("sun", "is-watch", `Heat stress ${names.length > 2 ? `${names[0]} to ${names.at(-1)}` : joinWords(names)}`,
    `<p><strong>${escapeHtml(listTitles(item.plants))}</strong></p><p>${item.text}</p>`);
}

function createWaterCard(water, garden) {
  const facts = `In the past 7 days your plants used about ${water.used.toFixed(1)} in of water, and ${formatRain(water.rain)} of rain fell${water.daysFromYourGauge ? " (using your rain gauge)" : ""}.`;
  if (water.need < 0.2) {
    return createCard("drop", "", "No watering needed", `<p>${facts}</p>`);
  }
  const beds = water.beds.length
    ? `<ul>${water.beds.map((bed) => `<li>${escapeHtml(bed.name)}: about ${Math.max(1, Math.round(bed.gallons))} ${Math.round(bed.gallons) <= 1 ? "gallon" : "gallons"}</li>`).join("")}</ul>` : "";
  if (water.canWait) {
    return createCard("drop", "", "Hold off watering: rain is coming",
      `<p>${facts} About ${formatRain(water.coming)} more is likely in the next 3 days.</p><p>If it misses you, water about ${water.need.toFixed(1)} in.</p>`);
  }
  return createCard("drop", "is-watch", `Water about ${water.need.toFixed(1)} in`, `<p>${facts} Check with a finger first: if the soil is damp 2 inches down, wait.</p>${beds}
    ${createTaskButton(`Water the garden: about ${water.need.toFixed(1)} in`, getTexasToday(), garden)}`);
}

function createPlantingSection(planting, weather) {
  const year = getTexasToday().slice(0, 4);
  const describe = (crop) => `<tr><th scope="row">${escapeHtml(crop.rule.name)}${crop.isPlanned ? '<br><span class="is-planned">In your plan</span>' : ""}</th>
    <td class="is-text">${formatShortDate(crop.window.from)} to ${formatShortDate(crop.window.to)}</td>
    <td class="is-text">${crop.problems.length ? `Hold off: ${crop.problems.join(", and ")}` : crop.isOpen ? "Good to go" : ""}</td></tr>`;
  const createList = (crops) => `<ul class="season-list">${crops.map((crop) => `<li><strong>${escapeHtml(crop.rule.name)}</strong>
    ${formatShortDate(crop.window.from)} to ${formatShortDate(crop.window.to)}${crop.isPlanned ? ' <span class="is-planned">In your plan</span>' : ""}</li>`).join("")}</ul>`;
  const createTable = (crops) => `<table class="crop-table"><thead><tr><th scope="col">Crop</th><th scope="col" class="is-text">Planting window</th><th scope="col" class="is-text">Today's conditions</th></tr></thead>
    <tbody>${crops.map(describe).join("")}</tbody></table>`;

  return `<h2>What to plant</h2>
    <p>Dates are worked out from real freezes at ${escapeHtml(weather.climateStation.name)}: the last one usually comes around ${formatShortDate(`${year}-${planting.last}`)}, and the first around ${formatShortDate(`${year}-${planting.first}`)}.
    ${isNumber(planting.soil) ? `Soil 2 inches down is near ${degrees(planting.soil)}.` : ""}</p>
    <h3>Now</h3>${planting.now.length ? createTable(planting.now) : "<p>Nothing is in season to plant this week.</p>"}
    ${planting.soon.length ? `<h3>In the next 8 weeks</h3>${createList(planting.soon)}` : ""}
    <p class="fine-print">Windows follow Texas A&amp;M AgriLife's guide. About half of years freeze again after the usual last date, so keep cloth handy. See History for the odds.</p>`;
}

document.getElementById("garden-advice").addEventListener("click", (event) => {
  const button = event.target.closest("[data-task]");
  if (!button) return;
  const result = addGardenTask(button.dataset.task, button.dataset.due);
  showMessage({
    added: "Added to your garden tasks.",
    already: "That's already on your list.",
    missing: "No garden was found in this browser.",
    failed: "That couldn't be saved. Browser storage may be full.",
  }[result]);
  renderGarden(currentWeather);
});


// ---------- Your own readings ----------

function renderYard(weather, yard) {
  const log = [...settings.yardLog].sort((a, b) => b.date.localeCompare(a.date));
  const describe = (part, name) => {
    const { count, degrees: difference } = yard[part];
    if (count < 3) return "";
    if (Math.abs(difference) < 0.5) return `Your ${name} match the nearby stations.`;
    return `Your ${name} run ${Math.abs(difference).toFixed(1)}° ${difference < 0 ? "colder" : "warmer"} than the nearby stations.`;
  };
  const found = [describe("low", "lows"), describe("high", "highs")].filter(Boolean).join(" ");
  document.getElementById("yard-summary").textContent = log.length === 0
    ? "No readings yet. After 3, we can compare your yard with the nearby stations."
    : found ? `${found} The garden advice above allows for this.` : "Keep going. It takes 3 days of readings to compare your yard.";

  const show = (value, unit) => (isNumber(value) ? `${value}${unit}` : "–");
  document.getElementById("yard-list").innerHTML = log.length ? `<table>
    <thead><tr><th scope="col">Date</th><th scope="col">Low</th><th scope="col">Nearby</th><th scope="col">High</th><th scope="col">Nearby</th><th scope="col">Rain</th><th></th></tr></thead>
    <tbody>${log.slice(0, 30).map((entry) => {
    const station = weather.records?.[entry.date];
    return `<tr><th scope="row">${formatShortDate(entry.date)}</th><td>${show(entry.low, "°")}</td><td>${degrees(station?.low)}</td>
      <td>${show(entry.high, "°")}</td><td>${degrees(station?.high)}</td><td>${show(entry.rain, " in")}</td>
      <td><button type="button" class="button button-quiet button-danger-text" data-delete-reading="${escapeHtml(entry.id)}" aria-label="Delete reading for ${formatShortDate(entry.date)}">Delete</button></td></tr>`;
  }).join("")}</tbody></table>` : "";
  document.getElementById("yard-export").hidden = log.length === 0;
}

function saveYardForm(event) {
  event.preventDefault();
  clearFormErrors(yardForm);
  const fields = yardForm.elements;
  const read = (field) => (field.value === "" ? null : Number(field.value));
  const entry = { id: createId(), date: fields.yardDate.value, low: read(fields.yardLow), high: read(fields.yardHigh), rain: read(fields.yardRain) };

  if (!entry.date) showFormError(fields.yardDate, "Choose a date.");
  else if (entry.date > getTexasToday()) showFormError(fields.yardDate, "This date is in the future.");
  if (entry.low === null && entry.high === null && entry.rain === null) showFormError(fields.yardLow, "Fill in at least one reading.");
  if (entry.low !== null && !(entry.low >= -20 && entry.low <= 110)) showFormError(fields.yardLow, "Enter degrees Fahrenheit, such as 31.");
  if (entry.high !== null && !(entry.high >= -10 && entry.high <= 125)) showFormError(fields.yardHigh, "Enter degrees Fahrenheit, such as 64.");
  if (entry.low !== null && entry.high !== null && entry.low > entry.high) showFormError(fields.yardHigh, "The high should be above the low.");
  if (entry.rain !== null && !(entry.rain >= 0 && entry.rain <= 20)) showFormError(fields.yardRain, "Enter inches, such as 0.35.");
  if (focusFirstError(yardForm)) return;

  // One entry per day. A second one fills in, or replaces, the first.
  const existing = settings.yardLog.find((item) => item.date === entry.date);
  const before = JSON.stringify(settings.yardLog);
  if (existing) {
    ["low", "high", "rain"].forEach((part) => { existing[part] = entry[part] ?? existing[part]; });
  } else {
    settings.yardLog.push(entry);
  }
  if (!saveSettings()) {
    settings.yardLog = JSON.parse(before); // Keep the screen honest: it wasn't saved.
    return;
  }
  yardForm.reset();
  fields.yardDate.value = getTexasToday();
  showMessage(existing ? "Reading updated." : "Reading saved.");
  if (currentWeather) renderGarden(currentWeather);
}

function exportYardLog() {
  const lines = [...settings.yardLog].sort((a, b) => a.date.localeCompare(b.date))
    .map((entry) => [entry.date, entry.low ?? "", entry.high ?? "", entry.rain ?? ""].join(","));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([["date,low_f,high_f,rain_in", ...lines].join("\n")], { type: "text/csv" }));
  link.download = `yard-weather-${getTexasToday()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

yardForm.addEventListener("submit", saveYardForm);
yardForm.elements.yardDate.value = getTexasToday();
yardForm.elements.yardDate.max = getTexasToday();
document.getElementById("yard-export").addEventListener("click", exportYardLog);
document.getElementById("yard-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-delete-reading]");
  if (!button) return;
  const reading = settings.yardLog.find((entry) => entry.id === button.dataset.deleteReading);
  settings.yardLog = settings.yardLog.filter((entry) => entry !== reading);
  if (!saveSettings()) settings.yardLog.push(reading);
  else showMessage(`Deleted the reading for ${formatShortDate(reading.date)}.`);
  renderGarden(currentWeather);
});


// ---------- The summary for the Garden Tracker's dashboard ----------

function saveGardenSummary(weather) {
  const advice = getGardenAdvice(weather);
  const lines = [
    ...advice.freezes.slice(0, 2).map((item) => ({
      isUrgent: item.isLikely,
      text: `${nameNight(item.evening)}, ${degrees(item.low)}: ${item.isLikely ? "cover" : "watch"} ${listTitles(item.plants)}.`,
    })),
    ...advice.heat.map((item) => ({ isUrgent: false, text: `Heat stress ahead for ${listTitles(item.plants)}.` })),
  ];
  if (advice.water?.need >= 0.2) {
    lines.push({ isUrgent: false, text: advice.water.canWait ? "Hold off watering. Rain is coming." : `Water about ${advice.water.need.toFixed(1)} in this week.` });
  }
  const summary = {
    savedAt: Date.now(),
    place: weather.place.name,
    now: weather.current?.temp ?? null,
    alerts: (weather.alerts ?? []).map((alert) => ({ event: alert.event, ends: alert.ends })),
    days: weather.forecast.days.slice(0, 4).map((day) => ({
      date: day.date, high: Math.round(day.high), low: Math.round(day.low), rainChance: day.rainChance, sky: getDaySky(weather, day).word,
    })),
    advice: lines.slice(0, 3),
  };
  try {
    localStorage.setItem(SUMMARY_KEY, JSON.stringify(summary));
  } catch (error) {
    console.warn("Could not save the garden summary:", error);
  }
}
