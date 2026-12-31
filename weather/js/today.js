// ==========================================================
// today.js: the Today page.
// ==========================================================

let chosenDay = null; // The day shown beside the 10 day list

function renderToday(weather) {
  document.getElementById("place-name").textContent = weather.place.name;
  renderAlerts(weather.alerts ?? [], "alerts");
  renderNow(weather);
  drawSky(weather);
  document.getElementById("today-details").hidden = false;
  renderKeyPoints(weather);
  renderDayList(weather);
  renderDay(weather);
  renderOdds(weather);
  renderNowTiles(weather);
}


// ---------- Describing the sky ----------

function describeClouds(share) {
  if (share < 20) return "Clear";
  if (share < 45) return "Mostly clear";
  if (share < 75) return "Partly cloudy";
  return "Cloudy";
}

// Picks a word and a small drawing for an hour or a day.
function describeSky({ clouds, rain, rainChance = 1, temp, thunder }, isNight = false) {
  if (rain >= 0.01 && rainChance >= 0.35) {
    if (temp <= 33) return { word: "Snow or ice", icon: "snow" };
    return thunder ? { word: "Storms", icon: "storm" } : { word: rain >= 0.1 ? "Rain" : "Light rain", icon: "rain" };
  }
  const word = describeClouds(clouds);
  if (clouds >= 75) return { word, icon: "cloud" };
  if (clouds >= 45) return { word, icon: isNight ? "cloud" : "partly" };
  return { word, icon: isNight ? "moon" : "sun" };
}

const createIcon = (name) => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;

// Codes of 95 and up mean thunder.
function hasThunder(weather, startOfTime) {
  const { time, weather_code: codes } = weather.details.hourly;
  return time.some((hour, index) => hour.startsWith(startOfTime) && codes[index] >= 95);
}

function getDaySky(weather, day) {
  const daytime = weather.forecast.hours.filter((hour) => hour.time.startsWith(day.date)
    && hour.time.slice(11, 13) >= "08" && hour.time.slice(11, 13) <= "18");
  return describeSky({
    clouds: average(daytime.map((hour) => hour.clouds)) ?? 0,
    rain: day.rain,
    rainChance: day.rainChance ?? 0,
    temp: average([day.high, day.low]),
    thunder: hasThunder(weather, day.date),
  });
}


// ---------- Now ----------

function getCurrentHour(weather) {
  return weather.forecast.hours.find((hour) => hour.time.slice(0, 13) === weather.now.slice(0, 13));
}

function isDark(weather, time) {
  const index = weather.details.daily.time.indexOf(time.slice(0, 10));
  return time < weather.details.daily.sunrise[index] || time > weather.details.daily.sunset[index];
}

function renderNow(weather) {
  const { current, station, now } = weather;
  const hour = getCurrentHour(weather);
  const temp = current?.temp ?? hour?.temp;
  document.getElementById("now-temp").textContent = degrees(temp);

  const sky = describeSky({ ...hour, thunder: hasThunder(weather, now.slice(0, 13)) }, isDark(weather, now));
  const feels = isNumber(current?.feelsLike) && Math.abs(current.feelsLike - temp) >= 3 ? ` Feels like ${degrees(current.feelsLike)}.` : "";
  document.getElementById("now-text").textContent = `${sky.word}.${feels} ${describeNext(weather)}`;
  document.getElementById("updated").textContent = current
    ? `Measured at ${station.name} at ${formatTime(current.time)}, ${formatMiles(station.miles)} from ${weather.place.name}.`
    : "The thermometer reading couldn't load, so this is the forecast for now.";
}

// "Down to 44° tonight, then up to 66° tomorrow."
function describeNext(weather) {
  const hour = Number(weather.now.slice(11, 13));
  const [today, tomorrow] = weather.forecast.days;
  const tonight = getTonight(weather.forecast.hours, weather.now);
  if (hour < 9) return `Up to ${degrees(today.high)} today, then ${degrees(tomorrow.low)} by tomorrow morning.`;
  if (hour < 16) return `Heading for ${degrees(today.high)} today and ${degrees(tonight?.low)} tonight.`;
  return `Down to ${degrees(tonight?.low)} tonight, then up to ${degrees(tomorrow.high)} tomorrow.`;
}


// ---------- The sky picture ----------
// Each hour gets three colors: overhead, halfway down, and at the horizon.
// They depend on how high the sun is and how cloudy it will be.

const SKY_COLORS = {
  night: { top: [10, 23, 43], middle: [19, 37, 65], bottom: [33, 57, 92] },
  dusk: { top: [30, 58, 110], middle: [112, 104, 148], bottom: [246, 164, 104] },
  day: { top: [24, 94, 156], middle: [66, 136, 188], bottom: [150, 200, 226] },
  cloudyNight: { top: [24, 32, 44], middle: [36, 46, 60], bottom: [54, 65, 80] },
  cloudyDay: { top: [78, 96, 114], middle: [112, 130, 146], bottom: [160, 174, 184] },
  rain: { top: [56, 70, 86], middle: [78, 93, 108], bottom: [104, 118, 132] },
};

function mixColors(a, b, share) {
  const mix = (from, to) => from.map((value, index) => value + (to[index] - value) * limit(share, 0, 1));
  return { top: mix(a.top, b.top), middle: mix(a.middle, b.middle), bottom: mix(a.bottom, b.bottom) };
}

function getSkyColors(weather, hour) {
  const index = weather.details.daily.time.indexOf(hour.time.slice(0, 10));
  const toHours = (time) => Number(time.slice(11, 13)) + Number(time.slice(14, 16)) / 60;
  const sunrise = toHours(weather.details.daily.sunrise[index]);
  const sunset = toHours(weather.details.daily.sunset[index]);
  const now = toHours(hour.time);
  // Hours since sunrise or until sunset. Below zero means the sun is down.
  const light = Math.min(now - sunrise, sunset - now);

  const clear = light < 0
    ? mixColors(SKY_COLORS.dusk, SKY_COLORS.night, -light / 1.5)
    : mixColors(SKY_COLORS.dusk, SKY_COLORS.day, light / 2.4);
  const cloudy = mixColors(SKY_COLORS.cloudyNight, SKY_COLORS.cloudyDay, (light + 0.8) / 1.6);
  const sky = mixColors(clear, cloudy, limit((hour.clouds - 40) / 60, 0, 0.9));
  return hour.rain >= 0.01 ? mixColors(sky, light < 0 ? SKY_COLORS.cloudyNight : SKY_COLORS.rain, 0.8) : sky;
}

function drawSky(weather) {
  const sky = document.getElementById("sky");
  const area = document.getElementById("sky-hours");
  const start = weather.forecast.hours.findIndex((hour) => hour.time.slice(0, 13) === weather.now.slice(0, 13));
  const hours = weather.forecast.hours.slice(start, start + 25).filter((hour) => isNumber(hour.temp));
  const width = area.clientWidth;
  if (width < 120 || hours.length < 6) return;

  // Blend each hour with its neighbors, so the sky changes smoothly.
  const raw = hours.map((hour) => getSkyColors(weather, hour));
  const colors = raw.map((color, index) =>
    mixColors(color, mixColors(raw[index - 1] ?? color, raw[index + 1] ?? color, 0.5), 0.5));
  const createGradient = (part) => `linear-gradient(90deg, ${colors.map((color) =>
    `rgb(${color[part].map(Math.round).join(" ")})`).join(", ")})`;
  sky.querySelectorAll(".sky-layer").forEach((layer) => layer.remove());
  sky.insertAdjacentHTML("afterbegin", `
    <div class="sky-layer" style="background:${createGradient("top")}"></div>
    <div class="sky-layer sky-middle" style="background:${createGradient("middle")}"></div>
    <div class="sky-layer sky-horizon" style="background:${createGradient("bottom")}"></div>
    ${createStars(weather, hours)}`);

  const height = Math.max(210, area.clientHeight);
  const ground = height - 34;
  const getX = (index) => 24 + ((width - 48) * index) / (hours.length - 1);
  const temps = hours.map((hour) => hour.temp);
  const [low, high] = [Math.min(...temps), Math.max(...temps)];
  const getY = (temp) => 44 + (ground - 118) * (1 - (temp - low) / Math.max(high - low, 6));

  const line = hours.map((hour, index) => `${index ? "L" : "M"}${getX(index).toFixed(1)} ${getY(hour.temp).toFixed(1)}`).join("");
  const labels = [...new Set([temps.indexOf(high), temps.indexOf(low)])].map((index) => {
    const isHigh = temps[index] === high;
    const x = limit(getX(index), 40, width - 40);
    return `<circle class="sky-dot" cx="${getX(index)}" cy="${getY(temps[index])}" r="5"/>
      <text class="sky-label" x="${x}" y="${getY(temps[index]) + (isHigh ? -14 : 26)}" text-anchor="middle">${degrees(temps[index])} at ${index ? formatTime(hours[index].time) : "now"}</text>`;
  }).join("");

  const every = width < 520 ? 6 : 3;
  const times = hours.map((hour, index) => (index === 0 || (Number(hour.time.slice(11, 13)) % every === 0 && index > 2 && getX(index) < width - 20)
    ? `<text x="${getX(index)}" y="${height - 11}" text-anchor="${index ? "middle" : "start"}">${index ? formatTime(hour.time) : "Now"}</text>` : "")).join("");

  // Slanted lines wherever rain is expected.
  const rain = hours.flatMap((hour, index) => (hour.rain >= 0.01
    ? Array.from({ length: Math.min(10, 3 + Math.round(hour.rain * 40)) }, (_, drop) => {
      const x = getX(index) + ((drop * 37) % 40) / 40 * (width / 25) - width / 50;
      const y = 60 + ((drop * 53 + index * 29) % 97) / 97 * (ground - 90);
      return `<line class="sky-rain" x1="${x}" y1="${y}" x2="${x - 5}" y2="${y + 15}"/>`;
    }) : [])).join("");

  area.innerHTML = `<svg width="${width}" height="${height}" role="img"
      aria-label="Temperature for the next 24 hours, from ${degrees(low)} to ${degrees(high)}">
    ${rain}${createPrairie(width, ground, height)}
    <path class="sky-line" d="${line}"/>${labels}${times}
  </svg>`;
}

// Stars fill the night hours, if the sky will be clear.
function createStars(weather, hours) {
  const stars = Array.from({ length: 90 }, (_, index) => {
    const x = (index * 61.8034) % 100; // Spreads them out without a pattern
    const y = (index * 37.7) % 62;
    const hour = hours[Math.round((x / 100) * (hours.length - 1))];
    if (!isDark(weather, hour.time) || hour.clouds > 55) return "";
    return `<circle cx="${x}%" cy="${y}%" r="${index % 7 === 0 ? 1.5 : 0.9}" fill="white" opacity="${index % 3 ? 0.55 : 0.9}"/>`;
  }).join("");
  return `<svg class="sky-layer" width="100%" height="100%" aria-hidden="true">${stars}</svg>`;
}

// Rolling ground with a windmill and a few cedar trees.
function createPrairie(width, ground, height) {
  const x = width * 0.8;
  const blades = Array.from({ length: 12 }, (_, index) => {
    const angle = (index * Math.PI) / 6;
    return `M${x} ${ground - 58}L${(x + Math.cos(angle) * 14).toFixed(1)} ${(ground - 58 + Math.sin(angle) * 14).toFixed(1)}`;
  }).join("");
  const trees = [0.12, 0.155, 0.47, 0.93].map((share, index) => {
    const size = 12 + (index % 3) * 5;
    return `<ellipse class="sky-ground" cx="${width * share}" cy="${ground - size * 0.4}" rx="${size * 0.85}" ry="${size}"/>`;
  }).join("");
  return `<path class="sky-shape" d="M${x - 9} ${ground + 4}L${x} ${ground - 56}L${x + 9} ${ground + 4}M${x - 6} ${ground - 18}h12M${x - 4} ${ground - 34}h8M${x} ${ground - 58}h22l5-5v10l-5-5${blades}"/>
    ${trees}
    <path class="sky-ground" d="M0 ${ground + 2}Q${width * 0.2} ${ground - 9} ${width * 0.42} ${ground + 3}T${width * 0.8} ${ground}T${width} ${ground - 3}V${height}H0Z"/>`;
}


// ---------- Alerts and key points ----------

function renderAlerts(alerts, elementId) {
  document.getElementById(elementId).innerHTML = alerts.map((alert) => {
    const isSevere = ["Extreme", "Severe"].includes(alert.severity);
    return `<div class="alert ${isSevere ? "is-severe" : ""}" role="alert">
      ${createIcon("alert")}
      <div><strong>${escapeHtml(alert.event)}</strong> ${escapeHtml(alert.headline)}
        ${isSevere && alert.instruction ? `<p class="alert-steps">${escapeHtml(alert.instruction)}</p>` : ""}
        <details><summary>Read it all</summary><pre>${escapeHtml(`${alert.description}\n\n${alert.instruction}`.trim())}</pre></details>
      </div>
    </div>`;
  }).join("");
}

function getKeyPoints(weather) {
  const { days } = weather.forecast;
  const points = [];

  const risk = weather.outlooks?.find((outlook) => getRiskLevel(outlook) >= 2);
  if (risk) {
    points.push({ icon: "storm", title: `Severe storms possible ${nameDayInText(addDays(weather.now.slice(0, 10), risk.day - 1))}`, text: `${describeRisk(risk)}. See Storms.` });
  }

  const wet = days.find((day) => day.rainChance >= 0.5 && day.rain >= 0.02);
  points.push(wet
    ? { icon: "rain", title: `Rain likely ${nameDayInText(wet.date)}`, text: `${percent(wet.rainChance)} chance, about ${formatRain(wet.rain)}.` }
    : { icon: "sun", title: "No good chance of rain", text: `Best odds: ${percent(Math.max(...days.map((day) => day.rainChance ?? 0)))} in the next ${days.length} days.` });

  const coldest = days.slice(1).reduce((best, day) => (day.low < best.low ? day : best));
  const freeze = days.find((day) => (day.lowAhead ?? day.low) < 40 && !(isNumber(day.lowSoFar) && day.lowSoFar <= FREEZE) && getColdChance(day, FREEZE) >= 0.3);
  const hottest = days.reduce((best, day) => (day.high > best.high ? day : best));
  if (freeze) {
    points.push({ icon: "snow", title: `Freeze possible ${nameDayInText(freeze.date)}`, text: `Low near ${degrees(freeze.lowAhead ?? freeze.low)}, ${percent(getColdChance(freeze, FREEZE))} chance of 32° or lower.` });
  } else if (hottest.high >= 95) {
    points.push({ icon: "temp", title: `Hottest ${nameDayInText(hottest.date)}`, text: `Near ${degrees(hottest.high)}. Drink water, and check on neighbors.` });
  } else {
    points.push({ icon: "temp", title: "No freeze in sight", text: `Coldest is ${degrees(coldest.low)} ${nameDayInText(coldest.date)} morning.` });
  }

  const change = days.slice(1, 7).map((day, index) => ({ day, amount: day.high - days[index].high }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))[0];
  if (Math.abs(change?.amount) >= 10) {
    points.push({ icon: "wind", title: `${change.amount > 0 ? "Warming up" : "Cooling off"} ${nameDayInText(change.day.date)}`, text: `High of ${degrees(change.day.high)}, ${Math.round(Math.abs(change.amount))}° ${change.amount > 0 ? "warmer" : "cooler"} than the day before.` });
  }

  const target = days[weather.now.slice(11, 13) >= "16" ? 1 : 0];
  const usual = weather.climate?.normals[monthAndDay(target.date)];
  if (usual) {
    const difference = Math.round(target.high - usual.high);
    points.push({ icon: "history", title: `${nameDay(target.date)} is ${Math.abs(difference) < 3 ? "about normal" : `${Math.abs(difference)}° ${difference > 0 ? "warmer" : "cooler"} than usual`}`, text: `The usual high for ${formatShortDate(target.date)} is ${degrees(usual.high)}.` });
  }
  return points.slice(0, 4);
}

function renderKeyPoints(weather) {
  document.getElementById("key-points").innerHTML = getKeyPoints(weather).map((point) => `
    <li>${createIcon(point.icon)}<div><strong>${escapeHtml(point.title)}</strong><span>${escapeHtml(point.text)}</span></div></li>`).join("");
}


// ---------- The 10 day list ----------

function renderDayList(weather) {
  const { days } = weather.forecast;
  if (!days.some((day) => day.date === chosenDay)) {
    chosenDay = days[weather.now.slice(11, 13) >= "18" ? 1 : 0].date;
  }
  const lowest = Math.min(...days.map((day) => day.low - day.lowRange));
  const highest = Math.max(...days.map((day) => day.high + day.highRange));
  const place = (temp) => 3 + ((temp - lowest) / (highest - lowest)) * 94;
  const freezing = FREEZE > lowest && FREEZE < highest ? `<span class="bar-freezing" style="left:${place(FREEZE)}%"></span>` : "";

  document.getElementById("day-list").innerHTML = days.map((day) => {
    const sky = getDaySky(weather, day);
    const from = place(day.low - day.lowRange);
    const to = place(day.high + day.highRange);
    return `<button type="button" class="day-row" data-day="${day.date}" aria-pressed="${day.date === chosenDay}"
      aria-label="${nameDay(day.date, true)}: ${sky.word}, low ${degrees(day.low)}, high ${degrees(day.high)}, ${percent(day.rainChance ?? 0)} chance of rain">
      <strong>${nameDay(day.date)}</strong>${createIcon(sky.icon)}
      <span class="rain ${day.rainChance >= 0.4 ? "is-likely" : ""}">${day.rainChance >= 0.05 ? percent(day.rainChance) : ""}</span>
      <span class="low ${day.low < FREEZE + 0.5 ? "is-freezing" : ""}">${degrees(day.low)}</span>
      <span class="bar">${freezing}
        <span class="bar-range" style="left:${from}%;width:${to - from}%"></span>
        <span class="bar-sure" style="left:${place(day.low)}%;width:${place(day.high) - place(day.low)}%"></span></span>
      <span class="high">${degrees(day.high)}</span></button>`;
  }).join("") + (freezing ? '<p class="fine-print">The dashed line is freezing, 32°.</p>' : "");
}

function renderDay(weather) {
  const day = weather.forecast.days.find((item) => item.date === chosenDay);
  const hours = weather.forecast.hours.filter((hour) => hour.time.startsWith(day.date) && isNumber(hour.temp));
  const sky = getDaySky(weather, day);
  const official = weather.official?.days[day.date];

  document.getElementById("day-title").textContent = fromDateText(day.date)
    .toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  document.getElementById("day-text").textContent =
    `${sky.word}. High ${degrees(day.high)}, low ${degrees(day.low)}.${day.daysAhead > 7 ? " This far out, treat it as a rough guide." : ""}`;

  const names = hours.map((hour) => formatTime(hour.time));
  const ticks = hours.flatMap((hour, index) => (index % 4 === 0 ? [{ index, text: formatTime(hour.time) }] : []));
  const models = MODELS.filter((model) => day.models[model.id]).map((model) => ({
    name: model.name,
    isQuiet: true,
    color: "var(--quiet)",
    values: hours.map((hour) => weather.hourly[`temperature_2m_${model.id}`]?.[weather.hourly.time.indexOf(hour.time)]),
  }));
  if (models.length) Object.assign(models[0], { showInLegend: true, legend: "Each model before correction" });

  drawChart("day-temp-chart", {
    label: `Temperature on ${formatShortDate(day.date)}, from ${degrees(day.low)} to ${degrees(day.high)}`,
    names, ticks,
    series: [...models, { name: "Our forecast", color: "var(--sky-blue)", values: hours.map((hour) => hour.temp) }],
    lines: Math.min(...hours.map((hour) => hour.temp)) < 38 ? [{ value: FREEZE, name: "Freezing, 32°" }] : [],
    format: (value) => `${Math.round(value)}°`,
  });

  const isWet = hours.some((hour) => hour.rain >= 0.005);
  document.getElementById("day-rain-title").textContent = isWet ? "Rain each hour" : "No rain expected";
  document.getElementById("day-rain-chart").hidden = !isWet;
  if (isWet) {
    drawChart("day-rain-chart", {
      label: `Rain on ${formatShortDate(day.date)}, about ${formatRain(day.rain)}`,
      height: 130, names, ticks, include: [0.1],
      series: [{ name: "Rain", type: "column", color: "var(--sky-blue)", values: hours.map((hour) => hour.rain) }],
      format: (value, isExact) => (isExact ? formatRain(value) : `${value} in`),
    });
  }

  const facts = [
    ["Likely high", `${degrees(day.high - day.highRange)} to ${degrees(day.high + day.highRange)}`],
    ["Likely low", `${degrees(day.low - day.lowRange)} to ${degrees(day.low + day.lowRange)}`],
    ["Strongest gusts", `${Math.round(Math.max(...hours.map((hour) => hour.gust ?? 0)))} mph`],
    ["Weather Service says", official ? [isNumber(official.high) && `high ${official.high}°`, isNumber(official.low) && `low ${official.low}°`].filter(Boolean).join(", ") : "–"],
  ];
  document.getElementById("day-facts").innerHTML = facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("");
}


// ---------- The odds ----------

function renderOdds(weather) {
  const { days } = weather.forecast;
  const below = (value) => (day) => getColdChance(day, value);
  const above = (value) => (day) => getHotChance(day, value);
  const rows = [
    { name: "Freeze, 32° or lower", getChance: below(32) },
    { name: "Hard freeze, 28° or lower", getChance: below(28) },
    { name: "95° or hotter", getChance: above(95) },
    { name: "100° or hotter", getChance: above(100) },
    { name: "Any rain", getChance: (day) => day.rainChance, isAlways: true },
    { name: "Half an inch of rain", getChance: (day) => day.soakingChance, isAlways: true },
  ].map((row) => ({ ...row, chances: days.map(row.getChance) }))
    // Hide rows that don't matter this season.
    .filter((row) => row.isAlways || row.chances.some((chance) => chance >= 0.03));

  const createCell = (chance) => {
    if (!isNumber(chance)) return "<td>–</td>";
    // The darker the blue, the better the odds.
    const text = chance < 0.005 ? "0%" : chance < 0.01 ? "<1%" : chance > 0.99 ? ">99%" : percent(chance);
    return `<td style="background:rgb(37 125 224 / ${Math.round(chance * 85)}%);color:${chance > 0.6 ? "white" : "inherit"}">${text}</td>`;
  };
  document.getElementById("odds").innerHTML = `
    <thead><tr><th scope="col">Chance of</th>${days.map((day) => `<th scope="col">${day.daysAhead === 1 ? "Tmrw" : nameDay(day.date)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr><th scope="row">${row.name}</th>${row.chances.map(createCell).join("")}</tr>`).join("")}</tbody>`;
}


// ---------- Right now ----------

function describeWindDirection(from) {
  const names = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
  return isNumber(from) ? names[Math.round(from / 45) % 8] : "";
}

function renderNowTiles(weather) {
  const { current, details, records, now } = weather;
  const today = now.slice(0, 10);
  const dayIndex = details.daily.time.indexOf(today);
  const hourIndex = details.hourly.time.findIndex((time) => time.slice(0, 13) === now.slice(0, 13));
  const pressure = details.hourly.pressure_msl;
  const change = (pressure[hourIndex] - pressure[hourIndex - 3]) * 0.0295; // To inches of mercury
  const trend = Math.abs(change) < 0.03 ? "Steady" : change > 0 ? "Rising: often clearing" : "Falling: change may be coming";
  const uv = details.daily.uv_index_max[dayIndex];
  const weekRain = sum(Array.from({ length: 7 }, (_, index) => records?.[addDays(today, index - 7)]?.rain ?? 0));
  const isCalm = current && !(current.wind >= 1);

  const tiles = [
    { icon: "wind", label: "Wind", value: !current ? "–" : isCalm ? "Calm" : `${Math.round(current.wind)} mph`, note: !current || isCalm ? "" : `From the ${describeWindDirection(current.windFrom)}` },
    { icon: "drop", label: "Dew point", value: degrees(current?.dewPoint), note: describeDewPoint(current?.dewPoint) },
    { icon: "temp", label: "Pressure", value: isNumber(current?.pressure) ? `${current.pressure.toFixed(2)} in` : "–", note: trend },
    { icon: "rain", label: "Rain, past 7 days", value: formatRain(weekRain + (current?.rainToday ?? 0)), note: `At ${weather.station.name}` },
    { icon: "sun", label: "Strongest sun today", value: isNumber(uv) ? `UV ${Math.round(uv)}` : "–", note: uv >= 6 ? "Cover up at midday" : uv >= 3 ? "Sunscreen helps" : "Low" },
    { icon: "moon", label: "Daylight", value: `${formatTime(details.daily.sunrise[dayIndex])} to ${formatTime(details.daily.sunset[dayIndex])}`, note: "Sunrise to sunset" },
  ];
  document.getElementById("now-tiles").innerHTML = tiles.map(createTile).join("");
}

function createTile(tile) {
  return `<div class="stat">${createIcon(tile.icon)}<p class="stat-label">${escapeHtml(tile.label)}</p>
    <p class="stat-number">${escapeHtml(tile.value)}</p><p class="stat-note">${escapeHtml(tile.note)}</p></div>`;
}

function describeDewPoint(dewPoint) {
  if (!isNumber(dewPoint)) return "";
  if (dewPoint >= 70) return "Muggy";
  if (dewPoint >= 60) return "A little humid";
  return dewPoint >= 40 ? "Comfortable" : "Dry air";
}

document.getElementById("day-list").addEventListener("click", (event) => {
  const row = event.target.closest("[data-day]");
  if (!row) return;
  chosenDay = row.dataset.day;
  renderDayList(currentWeather);
  renderDay(currentWeather);
  document.querySelector(`[data-day="${chosenDay}"]`).focus({ preventScroll: true });
});
new ResizeObserver(() => currentWeather && drawSky(currentWeather)).observe(document.getElementById("sky-hours"));
