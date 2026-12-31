// ==========================================================
// app.js: starts the weather app, loads everything, and handles moving
// between pages and choosing a town.
// ==========================================================

let loadedAt = 0;
let loadNumber = 0; // Lets us ignore an old load if you change towns midway

// The Garden Tracker opens this page out of sight, with "?summary" in the
// address, just to refresh its dashboard. Then we skip the drawing.
const isSummaryOnly = new URLSearchParams(window.location.search).has("summary");


// ---------- Loading ----------

async function loadWeather() {
  const thisLoad = ++loadNumber;
  const place = getPlace();
  const problems = [];
  document.getElementById("place-name").textContent = place.name;

  // Runs one download. If it fails, the rest of the app carries on.
  const attempt = async (name, download) => {
    try {
      return await download;
    } catch (error) {
      console.error(`Could not load ${name}:`, error);
      problems.push(name);
      return null;
    }
  };

  const stations = await attempt("the station list", fetchStations(place));
  const near = stations?.near;
  const today = getTexasToday();
  const yesterday = addDays(today, -1);

  // Start everything at once. The slow ones are waited for further down.
  const slow = {
    outlooks: attempt("the storm outlook", fetchOutlooks(place)),
    official: attempt("the official forecast", fetchOfficialForecast(place)),
    // Today isn't over, so records stop at yesterday.
    history: stations && attempt("past weather", fetchDailyRecords([stations.longest], HISTORY_START, yesterday)),
  };
  const [hourly, details, current, alerts, ensemble, readings, past] = await Promise.all([
    attempt("the forecast", fetchModelForecasts(place)),
    attempt("soil and sun", fetchDetails(place)),
    near && attempt("the thermometer", fetchCurrent(near)),
    attempt("weather alerts", fetchAlerts(place)),
    attempt("the rain odds", fetchEnsemble(place)),
    near && attempt("recent readings", fetchDailyRecords(stations.nearby, addDays(today, -75), yesterday)),
    near && attempt("past forecasts", fetchPastForecasts(place)),
  ]);
  if (thisLoad !== loadNumber) return; // You chose another town meanwhile.

  if (!hourly || !details) {
    showLoadProblem("The forecast couldn't load. Check your internet connection, then refresh the page.");
    return;
  }

  const now = getNow();
  const records = readings && combineStations(readings, stations.nearby);
  const learned = past && records ? learnFromPast(past, records) : null;
  // A reading more than 2 hours old doesn't describe "now".
  const isFresh = current && new Date(now) - new Date(current.time) < 2 * 3600000;
  const reading = isFresh ? current : null;
  const weather = {
    place, now, hourly, details, alerts, records, learned,
    nearby: stations?.nearby ?? [],
    station: near ?? { name: "the nearest station", miles: 0 },
    current: reading,
    forecast: predict({ hourly, learned, ensemble, current: reading, details, now }),
  };
  currentWeather = weather;
  loadedAt = Date.now();
  renderWeather();

  const history = await slow.history;
  if (thisLoad !== loadNumber) return;
  if (history) {
    weather.climate = studyClimate(history[stations.longest.id] ?? {}, now.slice(0, 10));
    weather.climateStation = stations.longest;
  }
  if (!isSummaryOnly) {
    [weather.outlooks, weather.official] = await Promise.all([slow.outlooks, slow.official]);
    if (weather.official) weather.notes = await attempt("the forecaster notes", fetchForecasterNotes(weather.official.office));
    if (thisLoad !== loadNumber) return;
  }
  renderWeather();
  saveGardenSummary(weather);
  removeOldDownloads();

  showLoadProblem(problems.length ? `Some parts couldn't load: ${joinWords(problems)}. The rest is up to date.` : "");
}

function showLoadProblem(text) {
  const element = document.getElementById("load-problem");
  element.textContent = text;
  element.hidden = !text;
}

function renderWeather() {
  if (isSummaryOnly || !currentWeather) return;
  renderToday(currentWeather);
  renderStorms(currentWeather);
  renderGarden(currentWeather);
  renderHistory(currentWeather);
  renderAccuracy(currentWeather);
  renderForecasterNotes(currentWeather);
}


// ---------- Pages ----------

function showCurrentPage() {
  const pages = [...document.querySelectorAll(".page")];
  const name = window.location.hash.slice(1);
  const page = pages.find((item) => item.id === name) ?? pages[0];
  pages.forEach((item) => { item.hidden = item !== page; });
  document.querySelectorAll(".nav-link").forEach((link) => {
    if (link.getAttribute("href") === `#${page.id}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  // Radar pictures are large, so fetch them only when they're wanted.
  if (page.id === "storms" && Date.now() - radar.loadedAt > 5 * 60000) openRadar();
  if (page.id !== "storms") stopRadar();
  window.scrollTo(0, 0);
}


// ---------- Choosing a town ----------

const placeDialog = document.getElementById("place-dialog");
const placeForm = document.getElementById("place-form");
let foundPlaces = [];

function choosePlace(place) {
  settings.place = { name: place.name, lat: place.lat, lon: place.lon };
  saveSettings();
  placeDialog.close();
  chosenDay = null;
  radar.loadedAt = 0; // Center the radar on the new town next time.
  document.getElementById("now-text").textContent = "Loading the forecast…";
  loadWeather();
}

function createPlaceButtons(places, listName) {
  return places.map((place, index) => `<button type="button" class="button button-outline" data-list="${listName}" data-index="${index}">
    ${escapeHtml(place.county ? `${place.name}, ${place.county}` : place.name)}</button>`).join("");
}

async function searchForPlace(event) {
  event.preventDefault();
  const text = placeForm.elements.placeSearch.value.trim();
  const status = document.getElementById("place-status");
  if (text.length < 2) {
    status.textContent = "Type at least 2 letters.";
    return;
  }
  status.textContent = "Searching…";
  try {
    foundPlaces = await searchPlaces(text);
    status.textContent = foundPlaces.length ? "" : `No Texas town called "${text}" was found.`;
  } catch (error) {
    console.error("Search failed:", error);
    foundPlaces = [];
    status.textContent = "The search couldn't load. Try a nearby town below.";
  }
  document.getElementById("place-results").innerHTML = createPlaceButtons(foundPlaces, "found");
}

function useMyLocation() {
  const status = document.getElementById("place-status");
  status.textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition(
    // Two decimals is within about half a mile, which is all a forecast needs.
    ({ coords }) => choosePlace({
      name: "My location",
      lat: Number(coords.latitude.toFixed(2)),
      lon: Number(coords.longitude.toFixed(2)),
    }),
    () => { status.textContent = "Your browser didn't share a location. Search for your town instead."; },
    { timeout: 15000 },
  );
}

placeDialog.addEventListener("click", (event) => {
  const button = event.target.closest("[data-list]");
  if (button) choosePlace((button.dataset.list === "found" ? foundPlaces : NEARBY_TOWNS)[button.dataset.index]);
});
placeForm.addEventListener("submit", searchForPlace);
document.getElementById("use-location").addEventListener("click", useMyLocation);
document.getElementById("change-place").addEventListener("click", () => placeDialog.showModal());
document.addEventListener("click", (event) => {
  event.target.closest("[data-close-dialog]")?.closest("dialog").close();
});


// ---------- Keeping up to date ----------

function refreshIfOld() {
  if (!document.hidden && Date.now() - loadedAt > 10 * 60000) loadWeather();
}
setInterval(refreshIfOld, 60000);
document.addEventListener("visibilitychange", () => {
  refreshIfOld();
  if (!document.hidden && currentWeather) renderGarden(currentWeather); // Your garden may have changed.
});
// If the garden changes in another tab, the advice changes with it.
window.addEventListener("storage", (event) => {
  if (event.key === GARDEN_KEY && currentWeather && !isSummaryOnly) renderGarden(currentWeather);
});
window.addEventListener("hashchange", showCurrentPage);


// ---------- Start ----------

loadSettings();
document.getElementById("place-towns").innerHTML = createPlaceButtons(NEARBY_TOWNS, "towns");
showCurrentPage();
loadWeather();
