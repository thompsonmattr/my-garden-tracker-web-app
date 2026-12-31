// ==========================================================
// prediction.js: makes this app's own forecast.
//
// Nine weather models from around the world predict every day. Each has
// habits: one may run 3 degrees warm here, another may be great tomorrow
// but poor next week. So we:
//   1. Compare what each model said, days ago, with what nearby
//      thermometers then measured.
//   2. Correct each model's habit.
//   3. Average them, trusting the more accurate ones more.
//
// To test it fairly, we replay the past 45 days. Each day is predicted using
// only what was known at the time. Those misses tell us how far off a
// forecast could be, which gives the "likely range".
//
// Nothing here touches the screen or the internet, so it is easy to test.
// ==========================================================

const MODELS = [
  { id: "ncep_nbm_conus", name: "NBM", from: "US National Weather Service blend" },
  { id: "gfs_seamless", name: "GFS + HRRR", from: "US" },
  { id: "ecmwf_ifs025", name: "ECMWF", from: "Europe" },
  { id: "ecmwf_aifs025_single", name: "ECMWF AI", from: "Europe, artificial intelligence" },
  { id: "icon_seamless", name: "ICON", from: "Germany" },
  { id: "gem_seamless", name: "GEM", from: "Canada" },
  { id: "ukmo_seamless", name: "UKMO", from: "United Kingdom" },
  { id: "meteofrance_seamless", name: "ARPEGE", from: "France" },
  { id: "jma_seamless", name: "JMA", from: "Japan" },
];

const LEADS = [1, 2, 3, 5, 7]; // How many days ahead we score
const REPLAY_DAYS = 45;
const HALF_LIFE = 20;          // A miss from 20 days ago counts half as much as a new one
const MIN_DAYS_TO_SCORE = 8;   // Fewer than this isn't enough to judge a model


// ---------- Step 1: how each model has done ----------

// Finds the high and low of each full day from hourly temperatures.
function getHighsAndLows(times, temps) {
  const days = {};
  times.forEach((time, index) => {
    if (!isNumber(temps?.[index])) return;
    const day = (days[time.slice(0, 10)] ??= { high: -Infinity, low: Infinity, hours: 0 });
    day.high = Math.max(day.high, temps[index]);
    day.low = Math.min(day.low, temps[index]);
    day.hours += 1;
  });
  // Skip part days. A day has 23 hours when the clocks go forward.
  return Object.fromEntries(Object.entries(days).filter(([, day]) => day.hours >= 23));
}

// history[model][days ahead][date] is the high and low it predicted.
function buildHistory(hourly) {
  const history = {};
  MODELS.forEach(({ id }) => {
    history[id] = {};
    LEADS.forEach((lead) => {
      history[id][lead] = getHighsAndLows(hourly.time, hourly[`temperature_2m_previous_day${lead}_${id}`]);
    });
  });
  return history;
}

// Measures one model's habit (bias) and how much to trust it (weight).
// "part" is "high" or "low". "dates" are the days we may learn from.
function scoreModel(predictions, measured, dates, part) {
  const misses = [];
  dates.forEach((date, index) => {
    const predicted = predictions?.[date]?.[part];
    const actual = measured[date]?.[part];
    if (!isNumber(predicted) || !isNumber(actual)) return;
    const daysOld = dates.length - 1 - index;
    misses.push({ miss: predicted - actual, importance: 0.5 ** (daysOld / HALF_LIFE) });
  });
  if (misses.length < MIN_DAYS_TO_SCORE) return null;

  const total = sum(misses.map(({ importance }) => importance));
  // The extra 1 keeps us cautious when there are only a few days to go on.
  const bias = sum(misses.map(({ miss, importance }) => miss * importance)) / (total + 1);
  const scatter = sum(misses.map(({ miss, importance }) => importance * (miss - bias) ** 2)) / total;
  return { bias, weight: 1 / (scatter + 1) };
}

// Averages the corrected forecasts. Returns null if there are none.
function blend(forecasts) {
  const usable = forecasts.filter(({ value, score }) => isNumber(value) && score);
  if (!usable.length) return null;
  const total = sum(usable.map(({ score }) => score.weight));
  return sum(usable.map(({ value, score }) => (value - score.bias) * score.weight)) / total;
}


// ---------- Step 2: replay the past, to see how good it is ----------

function replayPast(history, measured) {
  const allDates = Object.keys(measured)
    .filter((date) => isNumber(measured[date].high) && isNumber(measured[date].low))
    .sort();
  const results = [];

  LEADS.forEach((lead) => {
    allDates.slice(-REPLAY_DAYS).forEach((date) => {
      // A forecast made 3 days early only knew the days before that.
      const known = allDates.filter((other) => countDays(other, date) > lead);
      ["high", "low"].forEach((part) => {
        const forecasts = MODELS.map(({ id }) => ({
          id,
          value: history[id][lead][date]?.[part],
          score: scoreModel(history[id][lead], measured, known, part),
        }));
        const ours = blend(forecasts);
        const values = forecasts.map(({ value }) => value).filter(isNumber);
        if (ours === null || !values.length) return;
        results.push({
          date, lead, part, ours,
          actual: measured[date][part],
          plainAverage: average(values),
          models: Object.fromEntries(forecasts.map(({ id, value }) => [id, value])),
        });
      });
    });
  });
  return results;
}

// Sums up the replay: the average miss of each forecaster, by days ahead.
function summarizeReplay(results) {
  const summary = {};
  LEADS.forEach((lead) => {
    const rows = results.filter((row) => row.lead === lead);
    const getMiss = (pick) => {
      const misses = rows.map((row) => [pick(row), row.actual])
        .filter(([value]) => isNumber(value))
        .map(([value, actual]) => Math.abs(value - actual));
      // Leave out a model that is missing for much of the period.
      return misses.length > rows.length * 0.7 && misses.length ? average(misses) : null;
    };
    const ourMisses = rows.map((row) => row.ours - row.actual);
    summary[lead] = {
      count: rows.length,
      ours: getMiss((row) => row.ours),
      plainAverage: getMiss((row) => row.plainAverage),
      models: Object.fromEntries(MODELS.map(({ id }) => [id, getMiss((row) => row.models[id])])),
      // 8 of 10 forecasts landed within this many degrees.
      range: rows.length ? getPercentile(ourMisses.map(Math.abs), 0.8) : null,
      spread: rows.length ? Math.sqrt(average(ourMisses.map((miss) => miss ** 2))) : null,
    };
  });
  return summary;
}

// Everything we learned, ready to use on the next forecast.
function learnFromPast(hourly, measured) {
  const history = buildHistory(hourly);
  const dates = Object.keys(measured).sort();
  const scores = {};
  LEADS.forEach((lead) => {
    scores[lead] = {};
    ["high", "low"].forEach((part) => {
      scores[lead][part] = Object.fromEntries(MODELS.map(({ id }) =>
        [id, scoreModel(history[id][lead], measured, dates, part)]));
    });
  });
  const replay = replayPast(history, measured);
  return { scores, replay, summary: summarizeReplay(replay) };
}


// ---------- Step 3: predict the next 10 days ----------

// We score 3 and 5 days ahead, but not 4. This finds the closest scores.
function getClosestLeads(daysAhead) {
  const day = limit(daysAhead, LEADS[0], LEADS.at(-1));
  if (LEADS.includes(day)) return [day];
  return [LEADS.filter((lead) => lead < day).at(-1), LEADS.find((lead) => lead > day)];
}

function getScore(learned, daysAhead, part, modelId) {
  const scores = getClosestLeads(daysAhead).map((lead) => learned?.scores[lead][part][modelId]).filter(Boolean);
  if (!scores.length) return null;
  return {
    bias: average(scores.map(({ bias }) => bias)),
    weight: average(scores.map(({ weight }) => weight)),
  };
}

// How far off we may be. Uses our record, or the scatter of the ensemble if
// that is wider. The far end of the forecast gets a little extra.
function getUncertainty(learned, daysAhead, ensembleValues) {
  const summaries = getClosestLeads(daysAhead).map((lead) => learned?.summary[lead]).filter((item) => isNumber(item?.spread));
  const extra = 1 + Math.max(0, daysAhead - 7) * 0.1;
  const spread = (average(summaries.map((item) => item.spread)) ?? 2 + daysAhead * 0.7) * extra;
  const range = (average(summaries.map((item) => item.range)) ?? spread * 1.28) * extra;
  const scatter = ensembleValues?.length > 5 ? getSpread(ensembleValues) : 0;
  return { spread: Math.max(spread, scatter), range: Math.max(range, scatter * 1.28) };
}

// The chance a bell curve falls below a limit. (A standard approximation.)
function getChanceBelow(value, middle, spread) {
  const distance = (value - middle) / spread;
  const t = 1 / (1 + 0.2316419 * Math.abs(distance));
  const curve = Math.exp(-(distance ** 2) / 2) / Math.sqrt(2 * Math.PI);
  const tail = curve * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return distance > 0 ? 1 - tail : tail;
}

// The chance a day gets this cold, or this hot. If today already did, it's
// certain. If not, only the hours still to come matter.
function getColdChance(day, value) {
  if (isNumber(day.lowSoFar) && day.lowSoFar <= value) return 1;
  return getChanceBelow(value + 0.5, day.lowAhead ?? day.low, Math.max(day.lowSpread, 0.5));
}

function getHotChance(day, value) {
  if (isNumber(day.highSoFar) && day.highSoFar >= value) return 1;
  return 1 - getChanceBelow(value - 0.5, day.highAhead ?? day.high, Math.max(day.highSpread, 0.5));
}

// Averages one measurement, such as wind, across the models, hour by hour.
function averageModels(hourly, field) {
  return hourly.time.map((_, index) =>
    average(MODELS.map(({ id }) => hourly[`${field}_${id}`]?.[index]).filter(isNumber)));
}

// Builds the finished forecast: { days, hours }.
//   hourly    what each model says (fetchModelForecasts)
//   learned   from learnFromPast, or null if it couldn't load
//   ensemble  from fetchEnsemble, or null
//   current   the latest thermometer reading, or null
function predict({ hourly, learned, ensemble, current, details, now }) {
  const today = now.slice(0, 10);
  const byModel = Object.fromEntries(MODELS.map(({ id }) =>
    [id, getHighsAndLows(hourly.time, hourly[`temperature_2m_${id}`])]));
  const noScore = { bias: 0, weight: 1 }; // Used only if there's no record at all

  const dates = [...new Set(hourly.time.map((time) => time.slice(0, 10)))].filter((date) => date >= today);
  const days = dates.map((date) => {
    const daysAhead = countDays(today, date);
    const members = ensemble?.find((day) => day.date === date);
    const day = { date, daysAhead, models: {} };

    ["high", "low"].forEach((part) => {
      const forecasts = MODELS.map(({ id }) => {
        const value = byModel[id][date]?.[part];
        const score = learned ? getScore(learned, daysAhead, part, id) : noScore;
        if (isNumber(value) && score) (day.models[id] ??= {})[part] = value - score.bias;
        return { value, score };
      });
      day[part] = blend(forecasts);
      const { spread, range } = getUncertainty(learned, daysAhead, part === "high" ? members?.highs : members?.lows);
      day[`${part}Spread`] = spread;
      day[`${part}Range`] = range;
    });
    if (day.high === null || day.low === null) return null;
    return { ...day, ...predictRain(hourly, details, date, members, now) };
  }).filter(Boolean);

  const hours = shapeHours(hourly, days, learned, current, now);
  useTodaysReadings(days, hours, current, now);
  // Starting from the real temperature can shift tomorrow a little too. Keep
  // the list of days in step with the hourly curve.
  if (days[1]) {
    const temps = hours.filter(({ time, temp }) => time.startsWith(days[1].date) && isNumber(temp)).map(({ temp }) => temp);
    Object.assign(days[1], { high: Math.max(...temps), low: Math.min(...temps) });
  }
  return { days, hours };
}

// Rain can't be corrected the way temperature can, so we count votes: how
// many of the 80 or so ensemble runs are wet?
function predictRain(hourly, details, date, members, now) {
  // For today, only count the hours still to come.
  const isToday = date === now.slice(0, 10);
  const isAhead = (time) => time.startsWith(date) && time.slice(0, 13) >= now.slice(0, 13);
  const hoursAhead = hourly.time.filter(isAhead).length;
  const totals = MODELS.map(({ id }) => {
    const amounts = hourly.time
      .map((time, index) => (isAhead(time) ? hourly[`precipitation_${id}`]?.[index] : null))
      .filter(isNumber);
    return amounts.length >= hoursAhead - 1 && amounts.length ? sum(amounts) : null;
  }).filter(isNumber);

  // The ensemble only gives whole days, so it can't help with part of today.
  const runs = isToday ? [] : members?.rain ?? [];
  const votes = runs.length ? runs.filter((inches) => inches >= 0.01).length / runs.length : null;
  // The hourly service also gives a chance for each hour. Use the highest.
  const hourlyChances = details?.hourly.time
    .map((time, index) => (isAhead(time) ? details.hourly.precipitation_probability[index] : null))
    .filter(isNumber) ?? [];
  const hourlyChance = hourlyChances.length ? Math.max(...hourlyChances) / 100 : null;
  const modelVotes = totals.length ? totals.filter((inches) => inches >= 0.01).length / totals.length : 0;

  return {
    rain: average([...totals, ...(runs.length ? [average(runs)] : [])]) ?? 0,
    rainChance: average([votes ?? modelVotes, hourlyChance].filter(isNumber)),
    soakingChance: runs.length ? runs.filter((inches) => inches >= 0.5).length / runs.length : null,
  };
}

// Makes an hourly curve that agrees with our highs and lows. We take the
// trusted average of the models, then nudge it to pass through each day's
// predicted high and low.
function shapeHours(hourly, days, learned, current, now) {
  const today = now.slice(0, 10);
  const raw = hourly.time.map((time, index) => {
    const daysAhead = Math.max(0, countDays(today, time.slice(0, 10)));
    const values = MODELS.map(({ id }) => {
      const score = learned ? getScore(learned, daysAhead, "low", id) : null;
      return { value: hourly[`temperature_2m_${id}`]?.[index], weight: score?.weight ?? (learned ? 0 : 1) };
    }).filter(({ value, weight }) => isNumber(value) && weight > 0);
    return values.length
      ? sum(values.map(({ value, weight }) => value * weight)) / sum(values.map(({ weight }) => weight))
      : null;
  });

  // The nudge needed at each high and low.
  const nudges = [];
  days.forEach((day) => {
    const indexes = hourly.time.flatMap((time, index) => (time.startsWith(day.date) && isNumber(raw[index]) ? [index] : []));
    if (!indexes.length) return;
    const warmest = indexes.reduce((best, index) => (raw[index] > raw[best] ? index : best));
    const coldest = indexes.reduce((best, index) => (raw[index] < raw[best] ? index : best));
    nudges.push({ index: warmest, amount: day.high - raw[warmest] }, { index: coldest, amount: day.low - raw[coldest] });
  });
  nudges.sort((a, b) => a.index - b.index);

  const getNudge = (index) => {
    const before = nudges.filter((nudge) => nudge.index <= index).at(-1);
    const after = nudges.find((nudge) => nudge.index > index);
    if (!before || !after) return (before ?? after)?.amount ?? 0;
    const share = (index - before.index) / (after.index - before.index);
    return before.amount + (after.amount - before.amount) * share;
  };

  const rain = averageModels(hourly, "precipitation");
  const wind = averageModels(hourly, "wind_speed_10m");
  const gusts = averageModels(hourly, "wind_gusts_10m");
  const clouds = averageModels(hourly, "cloud_cover");
  const dewPoint = averageModels(hourly, "dew_point_2m");
  const hours = hourly.time.map((time, index) => ({
    time,
    temp: isNumber(raw[index]) ? raw[index] + getNudge(index) : null,
    rain: rain[index] ?? 0,
    wind: wind[index],
    gust: gusts[index],
    clouds: clouds[index] ?? 0,
    dewPoint: dewPoint[index],
  }));

  // Start from the real temperature now. The difference fades over a few hours.
  const nowIndex = hours.findIndex(({ time }) => time.slice(0, 13) === now.slice(0, 13));
  if (current && isNumber(current.temp) && isNumber(hours[nowIndex]?.temp)) {
    const difference = current.temp - hours[nowIndex].temp;
    for (let index = nowIndex; index < hours.length; index++) {
      if (isNumber(hours[index].temp)) hours[index].temp += difference * Math.exp(-(index - nowIndex) / 4);
    }
  }
  return hours;
}

// Part of today has already happened, so use what was really measured.
function useTodaysReadings(days, hours, current, now) {
  const today = days[0];
  if (!current || today?.date !== now.slice(0, 10) || !current.time.startsWith(today.date)) return;
  const left = hours.filter(({ time, temp }) => time.startsWith(today.date) && time >= now.slice(0, 13) && isNumber(temp))
    .map(({ temp }) => temp);
  if (!left.length) return;
  Object.assign(today, { highAhead: Math.max(...left), lowAhead: Math.min(...left), highSoFar: current.highSoFar, lowSoFar: current.lowSoFar });
  if (isNumber(current.highSoFar)) today.high = Math.max(current.highSoFar, ...left);
  if (isNumber(current.lowSoFar)) today.low = Math.min(current.lowSoFar, ...left);
  // Less of the day is left to be wrong about.
  const share = Math.sqrt(left.length / 24);
  ["highSpread", "highRange", "lowSpread", "lowRange"].forEach((name) => { today[name] *= share; });
}

// The coldest it gets tonight, from this evening until mid-morning.
function getTonight(hours, now) {
  const hour = Number(now.slice(11, 13));
  const start = hour < 9 ? now.slice(0, 13) : [now.slice(0, 13), `${now.slice(0, 10)}T18`].sort().at(-1);
  const end = hour < 9 ? `${now.slice(0, 10)}T09` : `${addDays(now.slice(0, 10), 1)}T09`;
  const night = hours.filter(({ time, temp }) => time.slice(0, 13) >= start && time.slice(0, 13) <= end && isNumber(temp));
  if (!night.length) return null;
  const coldest = night.reduce((best, item) => (item.temp < best.temp ? item : best));
  return { low: coldest.temp, time: coldest.time, dewPoint: coldest.dewPoint, wind: coldest.wind, clouds: coldest.clouds };
}
