// ==========================================================
// storms.js: the Storms page, apart from the radar.
// ==========================================================

// The Storm Prediction Center's risk levels, from thunder to high.
const RISKS = [
  { label: "TSTM", level: 1, name: "Thunderstorms", detail: "Ordinary storms" },
  { label: "MRGL", level: 2, name: "Marginal", detail: "Level 1 of 5: a few severe storms" },
  { label: "SLGT", level: 3, name: "Slight", detail: "Level 2 of 5: scattered severe storms" },
  { label: "ENH", level: 4, name: "Enhanced", detail: "Level 3 of 5: many severe storms" },
  { label: "MDT", level: 5, name: "Moderate", detail: "Level 4 of 5: widespread severe storms" },
  { label: "HIGH", level: 6, name: "High", detail: "Level 5 of 5: a dangerous outbreak" },
];

// Days 1 to 3 have a named risk. Days 4 to 8 give a chance: 15 or 30 percent.
function getRiskLevel(outlook) {
  const risk = RISKS.find((item) => item.label === outlook.label);
  if (risk) return risk.level;
  if (!outlook.chance) return 0;
  return outlook.chance >= 30 ? 4 : 3;
}

function describeRisk(outlook) {
  const risk = RISKS.find((item) => item.label === outlook.label);
  if (risk) return `${risk.name} risk. ${risk.detail}`;
  return outlook.chance ? `${outlook.chance}% chance of severe storms nearby` : "None expected";
}

function renderStorms(weather) {
  renderAlerts(weather.alerts ?? [], "storm-alerts");
  if (weather.alerts && !weather.alerts.length) {
    document.getElementById("storm-alerts").innerHTML = `<p>No watches or warnings for ${escapeHtml(weather.place.name)} right now.</p>`;
  }
  renderOutlook(weather);
  renderIngredients(weather);
}

function renderOutlook(weather) {
  const element = document.getElementById("outlook");
  if (!weather.outlooks) {
    element.innerHTML = "<p>The storm outlook couldn't load. Check <a href=\"https://www.spc.noaa.gov/\">spc.noaa.gov</a>.</p>";
    return;
  }
  const today = weather.now.slice(0, 10);
  const worst = [...weather.outlooks].sort((a, b) => getRiskLevel(b) - getRiskLevel(a))[0];
  const summary = getRiskLevel(worst) === 0
    ? `The Storm Prediction Center expects no severe storms at ${weather.place.name} in the next 8 days.`
    : `Biggest risk: ${nameDay(addDays(today, worst.day - 1), true)}. ${describeRisk(worst)}.`;
  element.innerHTML = `<p>${escapeHtml(summary)}</p><ol class="outlook-list">${weather.outlooks.map((outlook) => {
    const level = getRiskLevel(outlook);
    const risk = RISKS.find((item) => item.label === outlook.label);
    return `<li class="risk-${level}"><strong>${outlook.day === 1 ? "Today" : fromDateText(addDays(today, outlook.day - 1)).toLocaleDateString("en-US", { weekday: "short" })}</strong>${escapeHtml(risk?.name ?? (level ? `${outlook.chance}% chance` : "None"))}</li>`;
  }).join("")}</ol>`;
}

// For each day, finds the hour with the most fuel, and the spin at that time.
function getIngredients(weather) {
  const { hourly } = weather.details;
  return weather.forecast.days.slice(0, 7).map((day) => {
    const indexes = hourly.time.flatMap((time, index) => (time.startsWith(day.date) && isNumber(hourly.cape[index]) ? [index] : []));
    if (!indexes.length) return null;
    const peak = indexes.reduce((best, index) => (hourly.cape[index] > hourly.cape[best] ? index : best));
    // Spin: how different the wind is 18,000 feet up from the wind at the ground.
    const toArrow = (speed, from) => {
      const angle = (from * Math.PI) / 180;
      return [speed * Math.sin(angle), speed * Math.cos(angle)];
    };
    const high = toArrow(hourly.wind_speed_500hPa[peak], hourly.wind_direction_500hPa[peak]);
    const low = toArrow(hourly.wind_speed_10m[peak], hourly.wind_direction_10m[peak]);
    return { day, time: hourly.time[peak], fuel: hourly.cape[peak], spin: Math.hypot(high[0] - low[0], high[1] - low[1]) };
  }).filter(Boolean);
}

function describeIngredients({ fuel, spin, day }) {
  if (fuel < 250) return "Not enough fuel for storms";
  if ((day.rainChance ?? 0) < 0.15) return "Fuel is there, but storms look unlikely to form";
  if (fuel >= 1000 && spin >= 40) return "Could support severe storms with hail or tornadoes";
  if (fuel >= 500 && spin >= 35) return "Could support strong, organized storms";
  return "Ordinary thunderstorms possible";
}

function renderIngredients(weather) {
  const rows = getIngredients(weather);
  document.getElementById("ingredients").innerHTML = `<table>
    <thead><tr><th scope="col">Day</th><th scope="col">Fuel</th><th scope="col">Spin</th><th scope="col" class="is-text">What it means</th></tr></thead>
    <tbody>${rows.map((row) => `<tr><th scope="row">${nameDay(row.day.date)}</th><td>${Math.round(row.fuel).toLocaleString("en-US")}</td>
      <td>${Math.round(row.spin)} mph</td><td class="is-text">${describeIngredients(row)}</td></tr>`).join("")}</tbody></table>
    <p class="fine-print">Fuel is CAPE, in joules per kilogram: 1,000 is plenty, and 3,000 is a lot. Spin is the wind difference between the ground and about 18,000 feet: 40 mph or more helps storms rotate.</p>`;
}
