// ==========================================================
// sources.js: fetches the weather from free public services.
//
//   National Weather Service   alerts, official forecast, forecaster notes
//   NWS Storm Prediction Center   severe storm outlooks
//   Open-Meteo                 nine weather models, soil, and past forecasts
//   Iowa State University      airport thermometers, records and radar
//
// None of them needs an account or a key. Each function below fetches one
// thing and tidies it. If one service is down, the others still work.
// ==========================================================

const OPEN_METEO_UNITS = "&temperature_unit=fahrenheit&precipitation_unit=inch&wind_speed_unit=mph&timezone=America%2FChicago";

// Browsers have a storage area just for downloads. We use it to avoid asking
// for the same thing twice, and so the last forecast still opens offline. It
// is separate from the space your garden is saved in, so it can't fill that.
const DOWNLOADS = "north-texas-weather-1";

async function fetchText(url, minutesToKeep) {
  const downloads = await self.caches?.open(DOWNLOADS).catch(() => null);
  const saved = await downloads?.match(url);
  const age = saved ? (Date.now() - Number(saved.headers.get("x-saved-at"))) / 60000 : Infinity;
  if (age < minutesToKeep) return saved.text();

  try {
    // Try twice, because a busy service sometimes drops the first request.
    const text = await download(url).catch(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return download(url);
    });
    await downloads?.put(url, new Response(text, { headers: { "x-saved-at": String(Date.now()) } }))
      .catch((error) => console.warn("Could not keep a download:", error));
    return text;
  } catch (error) {
    // Offline? An older copy is better than nothing, if it's from today.
    if (age < 12 * 60) return saved.text();
    throw error;
  }
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  return response.text();
}

async function fetchJson(url, minutesToKeep) {
  return JSON.parse(await fetchText(url, minutesToKeep));
}

// Clears out old downloads, so they don't pile up.
async function removeOldDownloads() {
  const downloads = await self.caches?.open(DOWNLOADS).catch(() => null);
  for (const request of (await downloads?.keys()) ?? []) {
    const saved = await downloads.match(request);
    if (Date.now() - Number(saved?.headers.get("x-saved-at")) > 2 * 86400000) {
      await downloads.delete(request);
    }
  }
}


// ---------- Weather stations (Iowa State University) ----------

// Finds the three closest thermometers, and the closest with a long history.
async function fetchStations(place) {
  const list = await fetchJson("https://mesonet.agron.iastate.edu/geojson/network.py?network=TX_ASOS", 1440);
  const stations = list.features
    .filter((feature) => feature.properties.online)
    .map((feature) => ({
      id: feature.id,
      name: tidyName(feature.properties.sname),
      since: Number(feature.properties.archive_begin?.slice(0, 4)),
      lat: feature.geometry.coordinates[1],
      lon: feature.geometry.coordinates[0],
    }))
    .map((station) => ({ ...station, miles: getMiles(place, station) }))
    .sort((a, b) => a.miles - b.miles);

  if (!stations.length || stations[0].miles > 60) {
    throw new Error("There is no Texas weather station near this place.");
  }
  return { near: stations[0], nearby: stations.slice(0, 3).filter((station) => station.miles < 40), longest: stations.find((station) => station.since < 1998) ?? stations[0] };
}

// What the thermometer says right now.
async function fetchCurrent(station) {
  const reading = await fetchJson(`https://mesonet.agron.iastate.edu/json/current.py?network=TX_ASOS&station=${station.id}`, 5);
  const last = reading.last_ob;
  const knots = 1.151; // One knot is 1.151 miles per hour.
  return {
    time: last.local_valid.replace(" ", "T"),
    temp: last["airtemp[F]"],
    feelsLike: last["feelslike[F]"],
    dewPoint: last["dewpointtemp[F]"],
    wind: isNumber(last["windspeed[kt]"]) ? last["windspeed[kt]"] * knots : null,
    windFrom: last["winddirection[deg]"],
    pressure: last["altimeter[in]"],
    highSoFar: last["max_dayairtemp[F]"],
    lowSoFar: last["min_dayairtemp[F]"],
    rainToday: last["precip_today[in]"],
    sky: last["skycover[code]"]?.filter(Boolean) ?? [],
  };
}

// The measured high, low and rain for every day between two dates, as
// { DFW: { "2026-12-28": { high, low, rain } } }.
async function fetchDailyRecords(stations, from, to) {
  const text = await fetchText("https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py"
    + `?sts=${from}&ets=${to}&network=TX_ASOS${stations.map((station) => `&stations=${station.id}`).join("")}`
    + "&var=max_temp_f,min_temp_f,precip_in&na=blank&format=csv", 180);
  return readDailyCsv(text);
}

// One thermometer can sit in a cold hollow, or break. So for each day we use
// the middle reading of the nearby stations. Rain is spotty, so for rain we
// use the closest gauge.
function combineStations(readings, stations) {
  const combined = {};
  const dates = new Set(Object.values(readings).flatMap(Object.keys));
  [...dates].sort().forEach((date) => {
    const collect = (part) => stations.map((station) => readings[station.id]?.[date]?.[part]).filter(isNumber);
    const getMiddle = (numbers) => (numbers.length ? getPercentile(numbers, 0.5) : null);
    combined[date] = { high: getMiddle(collect("high")), low: getMiddle(collect("low")), rain: collect("rain")[0] ?? null };
  });
  return combined;
}

// Turns lines such as "DFW,2026-12-28,61.0,32.0,0.0001,TX_ASOS" into days.
function readDailyCsv(text) {
  const toNumber = (cell) => (cell === "" || cell === undefined ? null : Number(cell));
  const readings = {};
  text.trim().split("\n").slice(1).forEach((line) => {
    const [station, date, high, low, rain] = line.split(",");
    (readings[station] ??= {})[date] = { high: toNumber(high), low: toNumber(low), rain: toNumber(rain) };
  });
  return readings;
}


// ---------- Forecasts (Open-Meteo) ----------

const at = (place) => `latitude=${place.lat}&longitude=${place.lon}`;

// What each model says for the next 10 days, hour by hour.
async function fetchModelForecasts(place) {
  const data = await fetchJson(`https://api.open-meteo.com/v1/forecast?${at(place)}`
    + "&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,cloud_cover,dew_point_2m"
    + `&models=${MODELS.map((model) => model.id).join(",")}&forecast_days=10${OPEN_METEO_UNITS}`, 45);
  return data.hourly;
}

// What each model said 1, 2, 3, 5 and 7 days ahead, for the past 60 days.
async function fetchPastForecasts(place) {
  const fields = LEADS.map((lead) => `temperature_2m_previous_day${lead}`).join(",");
  const data = await fetchJson(`https://previous-runs-api.open-meteo.com/v1/forecast?${at(place)}`
    + `&hourly=${fields}&models=${MODELS.map((model) => model.id).join(",")}`
    + `&past_days=61&forecast_days=0${OPEN_METEO_UNITS}`, 720);
  return data.hourly;
}

// Each model below is run many times with tiny changes. If the runs agree,
// the forecast is solid. If they scatter, it isn't.
async function fetchEnsemble(place) {
  const { daily } = await fetchJson(`https://ensemble-api.open-meteo.com/v1/ensemble?${at(place)}`
    + "&daily=temperature_2m_min,temperature_2m_max,precipitation_sum"
    + `&models=gfs_seamless,ecmwf_ifs025&forecast_days=10${OPEN_METEO_UNITS}`, 180);

  return daily.time.map((date, index) => {
    const collect = (field) => Object.keys(daily)
      .filter((name) => name.startsWith(field))
      .map((name) => daily[name][index])
      .filter(isNumber);
    return {
      date,
      highs: collect("temperature_2m_max"),
      lows: collect("temperature_2m_min"),
      rain: collect("precipitation_sum"),
    };
  });
}

// Soil, sun, and the ingredients for storms. Includes the past week.
async function fetchDetails(place) {
  return fetchJson(`https://api.open-meteo.com/v1/forecast?${at(place)}`
    + "&hourly=soil_temperature_6cm,pressure_msl,weather_code,precipitation_probability,cape,"
    + "convective_inhibition,wind_speed_500hPa,wind_direction_500hPa,wind_speed_10m,wind_direction_10m"
    + "&daily=et0_fao_evapotranspiration,uv_index_max,sunrise,sunset"
    + `&past_days=7&forecast_days=10${OPEN_METEO_UNITS}`, 45);
}

async function searchPlaces(text) {
  const data = await fetchJson("https://geocoding-api.open-meteo.com/v1/search?count=20&countryCode=US&name="
    + encodeURIComponent(text), 1440);
  return (data.results ?? [])
    .filter((result) => result.admin1 === "Texas")
    .map((result) => ({ name: result.name, county: result.admin2, lat: result.latitude, lon: result.longitude }));
}


// ---------- National Weather Service ----------

function tidyAlert(feature) {
  const alert = feature.properties;
  return {
    id: alert.id,
    event: alert.event,
    severity: alert.severity,
    headline: alert.headline ?? alert.event,
    description: alert.description ?? "",
    instruction: alert.instruction ?? "",
    ends: alert.ends ?? alert.expires,
    shape: feature.geometry, // Missing when the alert covers whole counties
  };
}

async function fetchAlerts(place) {
  const data = await fetchJson(`https://api.weather.gov/alerts/active?point=${place.lat.toFixed(4)},${place.lon.toFixed(4)}`, 2);
  return data.features.map(tidyAlert);
}

async function fetchAlertShapes() {
  const data = await fetchJson("https://api.weather.gov/alerts/active?area=TX,OK", 2);
  return data.features.map(tidyAlert).filter((alert) => alert.shape);
}

// The official forecast, to compare with ours.
async function fetchOfficialForecast(place) {
  const point = await fetchJson(`https://api.weather.gov/points/${place.lat.toFixed(4)},${place.lon.toFixed(4)}`, 1440);
  const data = await fetchJson(point.properties.forecast, 60);
  const days = {};
  data.properties.periods.forEach((period) => {
    // A night's low usually comes near sunrise, so it belongs to the next day.
    const date = period.startTime.slice(0, 10);
    const isEvening = Number(period.startTime.slice(11, 13)) >= 12;
    const day = period.isDaytime || !isEvening ? date : addDays(date, 1);
    days[day] ??= {};
    if (period.isDaytime) {
      days[day].high = period.temperature;
      days[day].text = period.detailedForecast;
    } else {
      days[day].low = period.temperature;
    }
  });
  return { office: point.properties.gridId, days };
}

// The notes that forecasters write for each other. Great for learning.
async function fetchForecasterNotes(office) {
  const list = await fetchJson(`https://api.weather.gov/products/types/AFD/locations/${office}`, 60);
  const newest = list["@graph"]?.[0];
  if (!newest) throw new Error("No forecaster notes were found.");
  const product = await fetchJson(newest["@id"], 1440);
  return { time: newest.issuanceTime, text: product.productText };
}

// Severe storm outlooks for the next 8 days at one place.
const OUTLOOK_LAYERS = [
  { id: 1, day: 1 }, { id: 9, day: 2 }, { id: 17, day: 3 },
  { id: 21, day: 4 }, { id: 22, day: 5 }, { id: 23, day: 6 }, { id: 24, day: 7 }, { id: 25, day: 8 },
];

async function fetchOutlooks(place) {
  const service = "https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/SPC_wx_outlks/MapServer";
  const days = await Promise.all(OUTLOOK_LAYERS.map(async (layer) => {
    const data = await fetchJson(`${service}/${layer.id}/query?f=json&geometry=${place.lon},${place.lat}`
      + "&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects"
      + "&outFields=*&returnGeometry=false", 60);
    if (data.error) throw new Error(data.error.message);
    // Areas sit inside each other. The highest number is the one that counts.
    // On days 4 to 8, that number is itself the chance: 15 or 30 percent.
    const areas = data.features.map((feature) => feature.attributes).filter((area) => area.dn > 0);
    const worst = areas.sort((a, b) => b.dn - a.dn)[0];
    if (!worst) return { day: layer.day, label: null, chance: null };
    return layer.day <= 3
      ? { day: layer.day, label: worst.label, chance: null }
      : { day: layer.day, label: null, chance: worst.dn };
  }));
  return days;
}
