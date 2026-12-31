// ==========================================================
// settings.js: places, web addresses and small shared tools.
//
// This app shares ../js/helpers.js and ../css/styles.css with the
// Garden Tracker, so both look and behave the same way.
// ==========================================================

// Labels for what we save in the browser. The garden has its own label,
// "myGardenTracker". Both apps are on the same site, so each can see both.
const WEATHER_KEY = "northTexasWeather";
const SUMMARY_KEY = "northTexasWeather-summary"; // A few lines for the garden's dashboard
const GARDEN_KEY = "myGardenTracker";

// All times in this app are North Texas times, wherever you are.
const TIME_ZONE = "America/Chicago";

// Used until you choose your own town.
const DEFAULT_PLACE = { name: "Dallas–Fort Worth", lat: 32.897, lon: -97.022 };

// Quick choices. Search finds anywhere else.
const NEARBY_TOWNS = [
  { name: "Dallas", lat: 32.783, lon: -96.807 },
  { name: "Fort Worth", lat: 32.725, lon: -97.321 },
  { name: "Arlington", lat: 32.736, lon: -97.108 },
  { name: "Denton", lat: 33.215, lon: -97.133 },
  { name: "McKinney", lat: 33.198, lon: -96.615 },
  { name: "Sherman", lat: 33.636, lon: -96.609 },
  { name: "Gainesville", lat: 33.626, lon: -97.133 },
  { name: "Greenville", lat: 33.138, lon: -96.111 },
  { name: "Weatherford", lat: 32.759, lon: -97.797 },
  { name: "Waxahachie", lat: 32.387, lon: -96.848 },
  { name: "Mineral Wells", lat: 32.809, lon: -98.113 },
  { name: "Wichita Falls", lat: 33.914, lon: -98.493 },
];

let currentWeather = null; // Everything the pages show. app.js fills this in.

// What we save: your town, and the readings from your own yard.
let settings = { version: 1, place: null, yardLog: [] };

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(WEATHER_KEY));
    if (saved && Array.isArray(saved.yardLog)) settings = { ...settings, ...saved };
  } catch (error) {
    console.error("Could not read the weather settings:", error);
  }
}

function saveSettings() {
  try {
    localStorage.setItem(WEATHER_KEY, JSON.stringify(settings));
    return true;
  } catch (error) {
    console.error("Could not save the weather settings:", error);
    showMessage("That couldn't be saved. Browser storage may be full or turned off.");
    return false;
  }
}

function getPlace() {
  return settings.place ?? DEFAULT_PLACE;
}


// ---------- Dates and times ----------
// Hours are saved as text such as "2027-01-02T15:00". Like dates, they
// sort correctly, so we can compare them with < and >.

// The time now in North Texas, as "2027-01-02T15:42".
function getNow() {
  return new Date().toLocaleString("sv-SE", { timeZone: TIME_ZONE }).replace(" ", "T").slice(0, 16);
}

function getTexasToday() {
  return getNow().slice(0, 10);
}

function addDays(dateText, amount) {
  const date = fromDateText(dateText);
  date.setDate(date.getDate() + amount);
  return toDateText(date);
}

function countDays(from, to) {
  return Math.round((fromDateText(to) - fromDateText(from)) / 86400000);
}

// "Today", "Tomorrow", then "Sat".
function nameDay(dateText, long = false) {
  const days = countDays(getTexasToday(), dateText);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return fromDateText(dateText).toLocaleDateString("en-US", { weekday: long ? "long" : "short" });
}

// For the middle of a sentence: "today", "tomorrow", or "Saturday".
function nameDayInText(dateText) {
  const name = nameDay(dateText, true);
  return ["Today", "Tomorrow"].includes(name) ? name.toLowerCase() : name;
}

// "Mar 7"
function formatShortDate(dateText) {
  return fromDateText(dateText).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// "2027-01-02T15:00" becomes "3 PM", and "15:42" becomes "3:42 PM".
function formatTime(timeText) {
  const [hour, minute] = timeText.slice(-5).split(":").map(Number);
  const minutes = minute ? `:${String(minute).padStart(2, "0")}` : "";
  return `${hour % 12 || 12}${minutes} ${hour < 12 ? "AM" : "PM"}`;
}


// ---------- Numbers ----------

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);
const average = (numbers) => (numbers.length ? sum(numbers) / numbers.length : null);
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
const limit = (number, lowest, highest) => Math.min(highest, Math.max(lowest, number));

// The value a share of the way up a list. 0.5 gives the middle one.
function getPercentile(numbers, share) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const position = (sorted.length - 1) * share;
  const below = Math.floor(position);
  const above = Math.ceil(position);
  return sorted[below] + (sorted[above] - sorted[below]) * (position - below);
}

function getSpread(numbers) { // The standard deviation
  const middle = average(numbers);
  return Math.sqrt(average(numbers.map((number) => (number - middle) ** 2)));
}

const degrees = (number) => (isNumber(number) ? `${Math.round(number)}°` : "–");
const percent = (share) => `${Math.round(share * 100)}%`;

// Rain to a hundredth of an inch, such as "0.25 in". Tiny amounts are "a trace".
function formatRain(inches) {
  if (!isNumber(inches)) return "–";
  if (inches > 0 && inches < 0.01) return "a trace";
  return `${inches.toFixed(inches >= 1 ? 1 : 2)} in`;
}

// "a", "a and b", "a, b and c"
function joinWords(words) {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

// "1 mile", "12 miles"
function formatMiles(miles) {
  return `${Math.round(miles)} ${Math.round(miles) === 1 ? "mile" : "miles"}`;
}

// Some station names arrive in capitals. "DALLAS/FT WORTH" becomes "Dallas/Ft Worth".
function tidyName(name) {
  return name === name.toUpperCase()
    ? name.toLowerCase().replace(/(^|[\s/-])[a-z]/g, (start) => start.toUpperCase())
    : name;
}

// Straight-line miles between two places.
function getMiles(a, b) {
  const milesPerDegree = 69;
  const east = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(b.lat - a.lat, east) * milesPerDegree;
}
