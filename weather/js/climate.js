// ==========================================================
// climate.js: what is normal here, and when it freezes.
//
// Uses real thermometer readings from the closest station with a long
// history. (Computer estimates of past weather were tempting, but at DFW
// they put the usual last freeze two weeks too early.)
// ==========================================================

const HISTORY_START = "1991-01-01";
const FREEZE = 32;

// Everything the History and Garden pages need, worked out once.
function studyClimate(records, today) {
  return {
    normals: getNormals(records),
    freezes: getFreezeDates(records, today),
    records,
  };
}

const monthAndDay = (dateText) => dateText.slice(5); // "2027-03-07" becomes "03-07"

// Every day of the year, as "01-01" to "12-31", with February 29.
const YEAR_DAYS = Array.from({ length: 366 }, (_, index) => monthAndDay(toDateText(new Date(2024, 0, 1 + index))));

// For each day of the year: the usual high, low and rain, and the records.
// The usual values average a week on either side, which smooths the bumps.
function getNormals(records) {
  const byDay = Object.fromEntries(YEAR_DAYS.map((day) => [day, []]));
  Object.entries(records).forEach(([date, day]) => {
    byDay[monthAndDay(date)]?.push({ ...day, year: Number(date.slice(0, 4)) });
  });

  return Object.fromEntries(YEAR_DAYS.map((name, index) => {
    const nearby = [];
    for (let shift = -7; shift <= 7; shift++) {
      nearby.push(...byDay[YEAR_DAYS[(index + shift + 366) % 366]]);
    }
    const collect = (part) => nearby.map((day) => day[part]).filter(isNumber);
    const sameDay = byDay[name];
    const findRecord = (part, isBetter) => sameDay.filter((day) => isNumber(day[part]))
      .reduce((best, day) => (!best || isBetter(day[part], best[part]) ? day : best), null);
    return [name, {
      high: average(collect("high")),
      low: average(collect("low")),
      rain: average(collect("rain")),
      recordHigh: findRecord("high", (a, b) => a > b),
      recordLow: findRecord("low", (a, b) => a < b),
    }];
  }));
}


// ---------- Freezes ----------

// The last freeze of each spring and the first of each fall.
function getFreezeDates(records, today) {
  const years = {};
  Object.entries(records).forEach(([date, { low }]) => {
    const year = (years[date.slice(0, 4)] ??= { spring: null, fall: null, springDays: 0, fallDays: 0 });
    if (!isNumber(low)) return;
    const isSpring = monthAndDay(date) < "07-01";
    year[isSpring ? "springDays" : "fallDays"] += 1;
    if (low > FREEZE) return;
    if (isSpring && !(year.spring > date)) year.spring = date;
    if (!isSpring && !(year.fall < date && year.fall)) year.fall = date;
  });

  const thisYear = today.slice(0, 4);
  // Count a season only once it is over and nearly complete.
  const list = Object.entries(years).map(([year, item]) => ({ year, ...item }));
  const springs = list.filter((item) => item.springDays > 165 && (item.year < thisYear || monthAndDay(today) >= "07-01"));
  const falls = list.filter((item) => item.fallDays > 165 && item.year < thisYear);
  return {
    springs: springs.map((item) => ({ year: item.year, day: item.spring ? monthAndDay(item.spring) : null })),
    falls: falls.map((item) => ({ year: item.year, day: item.fall ? monthAndDay(item.fall) : null })),
  };
}

// The share of years with a freeze on or after this day in spring.
function getSpringFreezeChance(freezes, day) {
  return freezes.springs.length
    ? freezes.springs.filter((year) => year.day && year.day >= day).length / freezes.springs.length
    : null;
}

// The share of years that had already frozen by this day in fall.
function getFallFreezeChance(freezes, day) {
  return freezes.falls.length
    ? freezes.falls.filter((year) => year.day && year.day <= day).length / freezes.falls.length
    : null;
}

// The middle date: half the years freeze later, half earlier. Years with no
// freeze count as very early in spring, and very late in fall.
function getTypicalFreeze(years, valueIfNone) {
  if (years.length < 10) return null;
  const days = years.map((year) => year.day ?? valueIfNone).sort();
  return days[Math.floor(days.length / 2)];
}

function getTypicalLastFreeze(freezes) {
  return getTypicalFreeze(freezes.springs, "01-01");
}

function getTypicalFirstFreeze(freezes) {
  return getTypicalFreeze(freezes.falls, "12-31");
}

// The first spring day when no more than this share of years still froze.
function getSafeSpringDay(freezes, share) {
  return YEAR_DAYS.find((day) => getSpringFreezeChance(freezes, day) <= share);
}


// ---------- Rain so far this year ----------

function getYearRain(records, normals, today) {
  const year = today.slice(0, 4);
  let actual = 0;
  let usual = 0;
  return YEAR_DAYS
    .filter((day) => `${year}-${day}` <= today && fromDateText(`${year}-${day}`).getFullYear() === Number(year))
    .filter((day) => toDateText(fromDateText(`${year}-${day}`)) === `${year}-${day}`) // Skips Feb 29 most years
    .map((day) => {
      actual += records[`${year}-${day}`]?.rain ?? 0;
      usual += normals[day].rain;
      return { date: `${year}-${day}`, actual, usual };
    });
}
