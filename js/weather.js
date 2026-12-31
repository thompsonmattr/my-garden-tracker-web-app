// ==========================================================
// weather.js: shows the weather on the dashboard.
//
// The weather app (in the "weather" folder) does the hard work. Each time
// it runs, it saves a short summary in the browser. This file reads that
// summary and draws it. If the summary is old, we open the weather app out
// of sight for a moment, so it can save a fresh one.
// ==========================================================

const WEATHER_SUMMARY_KEY = "northTexasWeather-summary";
const WEATHER_MINUTES = 15; // How old a summary can be before we refresh it

const weatherCard = document.getElementById("weather-card");

function readWeatherSummary() {
  try {
    const summary = JSON.parse(localStorage.getItem(WEATHER_SUMMARY_KEY));
    // Yesterday's weather is worse than none.
    const isUsable = Array.isArray(summary?.days) && summary.days[0]?.date === getToday();
    return isUsable ? summary : null;
  } catch (error) {
    console.error("Could not read the weather:", error);
    return null;
  }
}

function renderWeatherCard() {
  const summary = readWeatherSummary();
  weatherCard.hidden = !summary;
  if (!summary) return;

  const now = summary.now === null ? "" : `<p class="weather-now">${Math.round(summary.now)}°</p>`;
  // The summary may be a few minutes old, so skip warnings that have ended.
  const alerts = summary.alerts.filter((alert) => !alert.ends || new Date(alert.ends) > new Date())
    .map((alert) => `<li class="is-urgent">${escapeHtml(alert.event)}</li>`);
  const advice = summary.advice.map((line) =>
    `<li class="${line.isUrgent ? "is-urgent" : ""}">${escapeHtml(line.text)}</li>`);
  const lines = [...alerts, ...advice];

  weatherCard.innerHTML = `
    <div class="weather-place">${now}<p>${escapeHtml(summary.place)}</p></div>
    <ul class="weather-days">${summary.days.map(createWeatherDay).join("")}</ul>
    <ul class="weather-advice">${lines.join("") || "<li>Nothing in the weather to worry your plants.</li>"}</ul>
    <a class="button button-outline" href="weather/index.html">Full forecast</a>`;
}

function createWeatherDay(day) {
  const name = day.date === getToday()
    ? "Today"
    : fromDateText(day.date).toLocaleDateString("en-US", { weekday: "short" });
  const rain = day.rainChance >= 0.2 ? `<span>${Math.round(day.rainChance * 100)}% rain</span>` : `<span>${escapeHtml(day.sky)}</span>`;
  return `<li><strong>${name}</strong>${Number(day.high)}° / ${Number(day.low)}°${rain}</li>`;
}

// Opens the weather app in a frame nobody sees. It saves a new summary,
// which triggers the "storage" event below.
function refreshWeather() {
  const summary = readWeatherSummary();
  const isFresh = summary && Date.now() - summary.savedAt < WEATHER_MINUTES * 60000;
  if (isFresh || document.getElementById("weather-helper")) return;

  const helper = document.createElement("iframe");
  helper.id = "weather-helper";
  helper.hidden = true;
  helper.title = "Weather update";
  helper.src = "weather/index.html?summary";
  document.body.append(helper);
  // Offline, or a service is down? Tidy up after a minute and try again later.
  setTimeout(() => helper.remove(), 60000);
}

window.addEventListener("storage", (event) => {
  if (event.key === WEATHER_SUMMARY_KEY) {
    renderWeatherCard();
    document.getElementById("weather-helper")?.remove();
  }
});

function updateWeather() {
  if (document.hidden) return;
  renderWeatherCard();
  refreshWeather();
}

document.addEventListener("visibilitychange", updateWeather);
setInterval(updateWeather, 5 * 60000); // Every 5 minutes, in case you leave the page open
updateWeather();
