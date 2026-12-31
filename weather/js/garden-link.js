// ==========================================================
// garden-link.js: reads your Garden Tracker, and works out what the
// weather means for the plants in it.
//
// This file only thinks. garden-page.js draws the results.
//
// Where the numbers come from:
//   spring, fall   weeks from the last and first freeze: Vegetable planting
//                  table, Texas Home Vegetable Gardening Guide (EHT-077),
//                  Texas A&M AgriLife Extension.
//   cold           the low that harms the plant. Extension lists sort crops
//                  into tender (about 32°), half-hardy (about 28°) and hardy
//                  (mid 20s). Young or wet plants can be hurt sooner.
//   soil           the coldest soil that suits seeds: UC Master Gardener
//                  table, and AgriLife for beans, tomato (65°) and okra (75°).
//   heat           tomatoes, peppers and beans drop flowers above about 95°
//                  by day or 75° at night. Cool-season crops fade above 85°.
// They are starting points. Your own garden notes will beat them.
// ==========================================================

const TENDER = 32;
const HALF_HARDY = 28;
const HARDY = 24;

// "match" finds the crop in names you type yourself, such as "Cherry tomato".
// spring: weeks after the last freeze (below zero means before it).
// fall: weeks before the first freeze.
const CROP_RULES = [
  { name: "Sweet potato", match: /sweet potato/, cold: TENDER, spring: [2, 8] },
  { name: "Sweet corn", match: /corn/, cold: TENDER, soil: 50, spring: [1, 6], fall: [12, 14] },
  { name: "Southern pea", match: /southern pea|black.?eye|cow ?pea|purple hull|crowder/, cold: TENDER, soil: 60, spring: [2, 10], fall: [10, 12] },
  { name: "Pole bean", match: /pole bean|runner bean/, cold: TENDER, soil: 65, heat: "flowers", spring: [1, 4], fall: [14, 16] },
  { name: "Bush bean", match: /bean/, cold: TENDER, soil: 65, heat: "flowers", spring: [1, 4], fall: [8, 10] },
  { name: "Tomato", match: /tomato/, cold: TENDER, soil: 65, heat: "flowers", spring: [1, 8], fall: [12, 14] },
  { name: "Pepper", match: /pepper|jalape|serrano|habanero|poblano/, cold: TENDER, soil: 60, heat: "flowers", spring: [1, 8], fall: [12, 16] },
  { name: "Eggplant", match: /eggplant/, cold: TENDER, soil: 60, spring: [2, 6], fall: [12, 16] },
  { name: "Okra", match: /okra/, cold: TENDER, soil: 75, spring: [2, 6], fall: [12, 16] },
  { name: "Cucumber", match: /cucumber/, cold: TENDER, soil: 60, spring: [1, 6], fall: [10, 12] },
  { name: "Cantaloupe", match: /cantaloupe|muskmelon|honeydew/, cold: TENDER, soil: 60, spring: [1, 6], fall: [14, 16] },
  { name: "Watermelon", match: /watermelon|melon/, cold: TENDER, soil: 60, spring: [1, 6], fall: [14, 16] },
  { name: "Pumpkin", match: /pumpkin/, cold: TENDER, soil: 60, spring: [1, 4], fall: [12, 14] },
  { name: "Winter squash", match: /winter squash|butternut|acorn squash|spaghetti squash/, cold: TENDER, soil: 60, spring: [1, 4], fall: [12, 14] },
  { name: "Summer squash", match: /squash|zucchini/, cold: TENDER, soil: 60, spring: [1, 4], fall: [12, 15] },
  { name: "Basil", match: /basil/, cold: TENDER, soil: 60 },
  { name: "Potato", match: /potato/, cold: HALF_HARDY, spring: [-6, -4], fall: [14, 16] },
  { name: "Beet", match: /beet/, cold: HALF_HARDY, soil: 40, heat: "cool", spring: [-6, -4], fall: [8, 10] },
  { name: "Carrot", match: /carrot/, cold: HALF_HARDY, soil: 40, heat: "cool", spring: [-6, -4], fall: [12, 14] },
  { name: "Cauliflower", match: /cauliflower/, cold: HALF_HARDY, soil: 40, heat: "cool", fall: [10, 16] },
  { name: "Lettuce", match: /lettuce|salad/, cold: HALF_HARDY, soil: 35, heat: "cool", spring: [-6, 2], fall: [10, 14] },
  { name: "Swiss chard", match: /chard/, cold: HALF_HARDY, soil: 40, spring: [-6, -2], fall: [12, 16] },
  { name: "Broccoli", match: /broccoli/, cold: HARDY, soil: 40, heat: "cool", spring: [-6, -4], fall: [10, 16] },
  { name: "Cabbage", match: /cabbage/, cold: HARDY, soil: 40, heat: "cool", spring: [-6, -4], fall: [10, 16] },
  { name: "Kale or collards", match: /kale|collard/, cold: HARDY, soil: 40, heat: "cool", spring: [-6, -2], fall: [8, 12] },
  { name: "Garlic", match: /garlic/, cold: HARDY, fall: [4, 6] },
  { name: "Onion", match: /onion|leek|shallot/, cold: HARDY, spring: [-10, -4] },
  { name: "Snap pea", match: /\bpeas?\b/, cold: HARDY, soil: 40, heat: "cool", spring: [-8, -2], fall: [2, 12] },
  { name: "Radish", match: /radish/, cold: HARDY, soil: 40, heat: "cool", spring: [-6, 4], fall: [1, 8] },
  { name: "Spinach", match: /spinach/, cold: HARDY, soil: 35, heat: "cool", spring: [-8, -1], fall: [2, 16] },
  { name: "Turnip", match: /turnip/, cold: HARDY, soil: 40, heat: "cool", spring: [-6, -2], fall: [2, 12] },
];

function findCropRule(name) {
  return CROP_RULES.find((rule) => rule.match.test(name.toLowerCase()));
}


// ---------- Reading the Garden Tracker ----------

// Returns the saved garden, or null if there isn't one in this browser.
function readGarden() {
  try {
    const garden = JSON.parse(localStorage.getItem(GARDEN_KEY));
    return Array.isArray(garden?.plants) ? garden : null;
  } catch (error) {
    console.error("Could not read the garden:", error);
    return null;
  }
}

// What is in the ground now, with the crop facts for each plant.
function getGrowingPlants(garden) {
  const areas = (garden.plans ?? []).flatMap((plan) => plan.areas ?? []);
  return garden.plants
    .filter((plant) => plant.stage !== "Finished")
    .map((plant) => ({
      id: plant.id,
      name: plant.name,
      title: plant.variety ? `${plant.name} (${plant.variety})` : plant.name,
      stage: plant.stage,
      rule: findCropRule(`${plant.name} ${plant.variety}`),
      // Pots get colder than the ground, because the air is all around them.
      isInPot: /\bpot\b|\bpots\b|container|bucket|grow bag/i.test(plant.location)
        || areas.some((area) => area.type === "container"
          && area.crops?.some((crop) => crop.plantId === plant.id && !crop.clearedDate)),
    }));
}

// Crops in your plans that haven't gone in yet, each listed once.
function getPlannedCrops(garden) {
  const planned = new Map();
  (garden.plans ?? []).forEach((plan) => plan.areas?.forEach((area) => area.crops?.forEach((crop) => {
    const isPlanted = garden.plants.some((plant) => plant.id === crop.plantId);
    if (isPlanted || crop.clearedDate || crop.clearedMonth) return;
    const key = `${crop.name}|${crop.variety}|${crop.monthIn ?? ""}`;
    const item = planned.get(key) ?? { name: crop.name, variety: crop.variety, month: crop.monthIn ?? null, beds: new Set() };
    item.beds.add(area.name);
    planned.set(key, item);
  })));
  return [...planned.values()].map((item) => ({ ...item, beds: [...item.beds], rule: findCropRule(item.name) }));
}

// Adds a task to the Garden Tracker. We read the garden again right before
// saving, so a change you made in another tab is never lost.
function addGardenTask(name, dueDate) {
  const garden = readGarden();
  if (!garden) return "missing";
  garden.tasks ??= [];
  if (hasGardenTask(garden, name, dueDate)) return "already";
  garden.tasks.push({ id: createId(), name, plantId: null, dueDate, completed: false });
  try {
    localStorage.setItem(GARDEN_KEY, JSON.stringify(garden));
    return "added";
  } catch (error) {
    console.error("Could not save the task:", error);
    return "failed";
  }
}

function hasGardenTask(garden, name, dueDate) {
  return (garden?.tasks ?? []).some((task) => task.name === name && task.dueDate === dueDate);
}


// ---------- Your yard ----------

// How your yard differs from the nearby stations, from your own readings.
// With only a few readings we move part of the way, in case they are flukes.
function getYardDifference(yardLog, records) {
  const compare = (part) => {
    const differences = yardLog
      .filter((entry) => isNumber(entry[part]) && isNumber(records?.[entry.date]?.[part]))
      .map((entry) => entry[part] - records[entry.date][part]);
    if (differences.length < 3) return { count: differences.length, degrees: 0 };
    const trust = differences.length / (differences.length + 3);
    return { count: differences.length, degrees: getPercentile(differences, 0.5) * trust };
  };
  return { high: compare("high"), low: compare("low") };
}


// ---------- Cold and heat ----------

// Which plants need covering, and when. Returns one item per cold night.
//
// We go night by night, noon to noon, rather than by calendar day. A cold
// front can arrive at 9 PM, and that's the same night as the next morning.
function getFreezeAdvice(plants, { days, hours }, yard, now) {
  const today = now.slice(0, 10);
  // Before noon, the night that began yesterday isn't over yet.
  const firstEvening = now.slice(11, 13) < "12" ? addDays(today, -1) : today;

  return Array.from({ length: 7 }, (_, index) => addDays(firstEvening, index)).flatMap((evening) => {
    const morning = addDays(evening, 1);
    const night = hours.filter(({ time, temp }) => isNumber(temp)
      && time >= `${evening}T12` && time < `${morning}T12` && time.slice(0, 13) >= now.slice(0, 13));
    if (!night.length) return [];

    const coldest = night.reduce((best, hour) => (hour.temp < best.temp ? hour : best));
    const low = coldest.temp + yard.low.degrees;
    const spread = days.find((day) => coldest.time.startsWith(day.date))?.lowSpread ?? 3;
    const atRisk = plants.filter((plant) => plant.rule).map((plant) => {
      const harm = plant.rule.cold + (plant.isInPot ? 3 : 0);
      return { ...plant, chance: getChanceBelow(harm + 0.5, low, Math.max(spread, 0.8)) };
    }).filter((plant) => plant.chance >= 0.15);
    if (!atRisk.length) return [];

    const nextDay = days.find((day) => day.date === morning);
    return [{
      evening,
      low,
      time: coldest.time,
      isLikely: atRisk.some((plant) => plant.chance >= 0.5),
      chance: Math.max(...atRisk.map((plant) => plant.chance)),
      plants: atRisk,
      coverOn: evening < today ? today : evening,
      staysCold: nextDay ? nextDay.high + yard.high.degrees <= FREEZE + 1 : false,
    }];
  });
}

// Hot spells that stop tomatoes setting fruit, or make lettuce turn bitter.
function getHeatAdvice(plants, days, yard) {
  const hot = (limitHigh, limitLow) => days.slice(0, 7).filter((day) =>
    day.high + yard.high.degrees >= limitHigh || day.low + yard.low.degrees >= limitLow);
  const flowering = plants.filter((plant) => plant.rule?.heat === "flowers");
  const cool = plants.filter((plant) => plant.rule?.heat === "cool");
  const advice = [];
  if (flowering.length && hot(95, 75).length >= 2) {
    advice.push({
      plants: flowering, days: hot(95, 75),
      text: "Days above 95° or nights above 75° make flowers drop. Water deeply, mulch, and expect fewer fruit for a while. Shade cloth helps.",
    });
  }
  if (cool.length && hot(85, 999).length >= 2) {
    advice.push({
      plants: cool, days: hot(85, 999),
      text: "Too warm for cool-season crops. Pick what's ready before it turns bitter or bolts.",
    });
  }
  return advice;
}


// ---------- Watering ----------

// Compares the water plants used in the past week with the rain that fell.
// "ET0" is how much a patch of grass would use in that weather. Seedlings
// use about 60% of it, and full-size vegetables about 105%.
function getWaterAdvice(garden, details, records, yardLog, days) {
  const today = getTexasToday();
  const week = Array.from({ length: 7 }, (_, index) => addDays(today, index - 7));
  const et0 = sum(week.map((date) => details.daily.et0_fao_evapotranspiration[details.daily.time.indexOf(date)] ?? 0));

  // Your own rain gauge wins over the airport's.
  const ownRain = week.filter((date) => yardLog.some((entry) => entry.date === date && isNumber(entry.rain)));
  const rain = sum(week.map((date) => yardLog.find((entry) => entry.date === date && isNumber(entry.rain))?.rain
    ?? records[date]?.rain ?? 0));
  const coming = sum(days.slice(0, 3).map((day) => day.rain * (day.rainChance ?? 0)));

  const getNeed = (isYoung) => Math.max(0, et0 * (isYoung ? 0.6 : 1.05) - rain);
  const plants = getGrowingPlants(garden);
  const isYoung = plants.length > 0 && plants.every((plant) => ["Seed", "Seedling"].includes(plant.stage));

  // How much that is for each bed. One inch on a square foot is 0.62 gallons.
  const beds = (garden.plans ?? []).flatMap((plan) => plan.areas ?? [])
    .filter((area) => ["raised", "ground", "container"].includes(area.type))
    .filter((area) => area.crops?.some((crop) => !crop.clearedDate && plants.some((plant) => plant.id === crop.plantId)))
    .map((area) => {
      const feet = area.type === "container" ? Math.PI * (area.width / 2) ** 2 : area.width * area.length;
      return { name: area.name, gallons: getNeed(isYoung) * feet * 0.623 };
    });
  const need = getNeed(isYoung);
  return { used: et0 * (isYoung ? 0.6 : 1.05), rain, need, coming, beds, daysFromYourGauge: ownRain.length, canWait: need > 0 && coming >= need * 0.6 };
}


// ---------- When to plant ----------

// The average soil temperature about 2 inches down, near today.
function getSoilTemperature(details) {
  const today = getTexasToday();
  const temps = details.hourly.time.flatMap((time, index) =>
    (Math.abs(countDays(today, time.slice(0, 10))) <= 3 ? [details.hourly.soil_temperature_6cm[index]] : [])).filter(isNumber);
  return average(temps);
}

// Turns "1 to 8 weeks after the last freeze" into real dates for your area.
function getPlantingWindows(rule, lastFreeze, firstFreeze, today) {
  const windows = [];
  [0, 1].forEach((yearsAhead) => {
    const year = Number(today.slice(0, 4)) + yearsAhead;
    if (rule.spring) {
      const [from, to] = rule.spring.map((weeks) => addDays(`${year}-${lastFreeze}`, weeks * 7));
      windows.push({ season: "spring", from, to });
    }
    if (rule.fall) {
      const [to, from] = rule.fall.map((weeks) => addDays(`${year}-${firstFreeze}`, weeks * -7));
      windows.push({ season: "fall", from, to });
    }
  });
  return windows.filter((window) => window.to >= today).sort((a, b) => a.from.localeCompare(b.from));
}

// Sorts every crop into: plant now, or coming up in the next 8 weeks.
function getPlantingAdvice(climate, details, days, planned) {
  const last = getTypicalLastFreeze(climate.freezes);
  const first = getTypicalFirstFreeze(climate.freezes);
  if (!last || !first) return null;
  const today = getTexasToday();
  const soil = details ? getSoilTemperature(details) : null;
  const coldest = Math.min(...days.slice(0, 10).map((day) => day.low));

  const crops = CROP_RULES.filter((rule) => rule.spring || rule.fall).map((rule) => {
    const window = getPlantingWindows(rule, last, first, today)[0];
    const problems = [];
    if (isNumber(soil) && rule.soil && soil < rule.soil) problems.push(`soil is ${degrees(soil)}, wait for ${rule.soil}°`);
    if (rule.cold === TENDER && coldest <= 36) problems.push(`${degrees(coldest)} is in the forecast`);
    return { rule, window, problems, isPlanned: planned.some((crop) => crop.rule === rule), isOpen: window.from <= today };
  });
  // Crops from your own plans come first.
  const order = (a, b) => b.isPlanned - a.isPlanned || a.window.from.localeCompare(b.window.from) || a.rule.name.localeCompare(b.rule.name);
  return {
    last, first, soil,
    now: crops.filter((crop) => crop.isOpen).sort(order),
    soon: crops.filter((crop) => !crop.isOpen && crop.window.from <= addDays(today, 56)).sort(order),
  };
}
