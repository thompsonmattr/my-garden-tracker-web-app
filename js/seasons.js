// ==========================================================
// seasons.js: when each crop is in the ground.
//
// The beds stay put, but crops come and go. Two crops can share a spot if
// their times don't overlap, such as garlic until June, then okra.
//
// Months are saved as text, such as "2027-06". Text in this form sorts in
// date order, so we can compare months with < and >. A crop may have:
//   monthIn       about when you plan to plant it
//   monthOut      about when you expect to pull it out
// Once a crop is planted or cleared out, its real dates are used instead.
// Each spot in a bed has its own dates. See spots.js.
//
// monthOut is the month the spot opens up. So garlic that comes out in June
// and okra that goes in in June do not overlap.
// ==========================================================

const FOREVER = "9999-12"; // For crops with no month out yet

// The month the map is showing. null means today. This isn't saved.
let chosenMonth = null;

const monthPicker = document.getElementById("month-picker");


// ---------- Working with months ----------

function getThisMonth() {
  return getToday().slice(0, 7); // "2027-06-15" becomes "2027-06"
}

function getViewMonth() {
  return chosenMonth ?? getThisMonth();
}

function addMonths(month, amount) {
  const [year, monthNumber] = month.split("-").map(Number);
  // The Date tool rolls over to the next year for us.
  return toDateText(new Date(year, monthNumber - 1 + amount, 1)).slice(0, 7);
}

// "2027-06" becomes "Jun 2027"
function formatMonth(month) {
  return fromDateText(`${month}-01`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function getLaterMonth(a, b) {
  return a > b ? a : b;
}

// Menu choices for every month between two months. "extra" is a month that
// must be included, such as one you saved long ago.
function createMonthOptions(first, last, extra) {
  const months = [];
  for (let month = first; month <= last; month = addMonths(month, 1)) {
    months.push(month);
  }
  if (extra && !months.includes(extra)) {
    months.push(extra);
    months.sort();
  }
  return months
    .map((month) => `<option value="${month}">${formatMonth(month)}</option>`)
    .join("");
}


// ---------- When a crop is in the ground ----------

// Returns the first month, and the month when the spot is free again.
function getCropPeriod(crop) {
  const start = getPlantedDate(crop)?.slice(0, 7) ?? crop.monthIn ?? getThisMonth();

  let end = crop.monthOut ?? FOREVER;
  if (getCropStatus(crop) === "finished") {
    end = getClearedMonth(crop) ?? (end < getThisMonth() ? end : getThisMonth());
  }
  // Even a very quick crop uses its spot for one month.
  return { start, end: end > start ? end : addMonths(start, 1) };
}

// "Oct 2026 to Jun 2027"
function describePeriod(crop) {
  const start = getPlantedDate(crop)?.slice(0, 7) ?? crop.monthIn;
  const end = getClearedMonth(crop) ?? crop.monthOut;
  if (!start && !end) return "No months set";
  return `${start ? formatMonth(start) : "Any time"} to ${end ? formatMonth(end) : "not sure yet"}`;
}

function isCropInMonth(crop, month) {
  const thisMonth = getThisMonth();
  const status = getCropStatus(crop);
  const { start, end } = getCropPeriod(crop);
  if (month < start) return false;

  if (status === "planned") return month >= thisMonth && month < end;
  if (status === "finished") return month < thisMonth && month < end;
  // Still growing: it's there today, even if you expected it to be out.
  return month <= thisMonth || month < end;
}

// The crops to draw. Growing ones come first, so they win any overlap.
function getCropsInMonth(area, month = getViewMonth()) {
  const crops = area.crops.filter((crop) => isCropInMonth(crop, month));
  const isPlanned = (crop) => getCropStatus(crop) === "planned";
  return [...crops.filter((crop) => !isPlanned(crop)), ...crops.filter(isPlanned)];
}

// Do two crops need the ground at the same time? "countLate" treats a
// growing crop as still there today, even if it should be out by now.
function areTogether(a, b, countLate) {
  const getEnd = (crop) => {
    const { end } = getCropPeriod(crop);
    return countLate && getCropStatus(crop) === "growing"
      ? getLaterMonth(end, addMonths(getThisMonth(), 1))
      : end;
  };
  return getCropPeriod(a).start < getEnd(b) && getCropPeriod(b).start < getEnd(a);
}

// Crops that leave these squares before this one goes in, latest last.
function getCropsBefore(crop, area) {
  const squares = new Set(getCropSquares(crop, area));
  return getActiveCrops(area)
    .filter((other) => other !== crop)
    .filter((other) => getCropSquares(other, area).some((square) => squares.has(square)))
    .filter((other) => getCropPeriod(other).end <= getCropPeriod(crop).start)
    .sort((a, b) => getCropPeriod(a).end.localeCompare(getCropPeriod(b).end));
}


// ---------- Clearing out ----------

// Works for one spot or a whole group.
function clearOutCrops(crops) {
  const area = findCropArea(crops[0]);
  const title = getCropTitle(crops[0]);
  const next = getActiveCrops(area).filter((other) =>
    getCropsBefore(other, area).some((crop) => crops.includes(crop))
  );
  crops.forEach(markCleared);

  // One card can cover many spots. Finish it when the last one is cleared.
  const plant = findPlant(crops[0].plantId);
  const spotsLeft = getPlantSpots(crops[0].plantId)
    .filter(({ crop }) => getCropStatus(crop) === "growing").length;
  if (plant && spotsLeft === 0) {
    plant.stage = "Finished";
  }

  const nextNames = [...new Set(next.map(getCropTitle))];
  const leftText = plant && spotsLeft > 0 ? ` ${spotsLeft} still growing.` : "";
  const nextText = nextNames.length > 0 ? ` Next here: ${nextNames.join(", ")}.` : "";
  updateGarden(`${title} cleared out of ${area.name}.${leftText}${nextText}`);
}

function markCleared(crop) {
  // Keep the planting date here too, in case the card is deleted one day.
  crop.plantedDate = getPlantedDate(crop);
  crop.clearedDate = getToday();
}

function undoClearOut(crops) {
  crops.forEach(removeClearedDate);
  const plant = findPlant(crops[0].plantId);
  if (plant?.stage === "Finished") {
    plant.stage = "Harvesting";
  }
  updateGarden(`${getCropTitle(crops[0])} is back in its bed.`);
}

function removeClearedDate(crop) {
  delete crop.clearedDate;
  delete crop.clearedMonth;
}

// Keeps beds in step when you change a plant's stage in My Garden.
function updateClearedCrops(plant, oldStage) {
  const crops = getPlantSpots(plant.id).map(({ crop }) => crop);

  if (plant.stage === "Finished" && oldStage !== "Finished") {
    crops.filter((crop) => !getClearedMonth(crop)).forEach(markCleared);
  }
  // Starting it again brings back only the spots that were cleared last.
  // Any that came out earlier really are gone.
  if (plant.stage !== "Finished" && oldStage === "Finished") {
    const getCleared = (crop) => crop.clearedDate ?? crop.clearedMonth ?? "";
    const lastCleared = crops.map(getCleared).sort().at(-1);
    crops.filter((crop) => getCleared(crop) === lastCleared).forEach(removeClearedDate);
  }
}


// ---------- The month picker ----------

function renderMonthBar(plan) {
  const thisMonth = getThisMonth();
  const starts = plan.areas.flatMap((area) => area.crops).map((crop) => getCropPeriod(crop).start);
  const first = [addMonths(thisMonth, -12), ...starts].sort()[0];

  monthPicker.innerHTML = createMonthOptions(first, addMonths(thisMonth, 24), getViewMonth());
  monthPicker.value = getViewMonth();
  document.getElementById("month-back").disabled = monthPicker.selectedIndex === 0;
  document.getElementById("month-forward").disabled =
    monthPicker.selectedIndex === monthPicker.options.length - 1;
  document.getElementById("month-today").disabled = getViewMonth() === thisMonth;
  document.getElementById("month-hint").textContent = describeViewMonth();
}

function describeViewMonth() {
  const month = getViewMonth();
  if (month === getThisMonth()) return "What's in the ground now, and what to plant this month.";
  return month > getThisMonth()
    ? `What you expect to be growing in ${formatMonth(month)}.`
    : `What was growing in ${formatMonth(month)}.`;
}

function showMonth(month) {
  chosenMonth = month === getThisMonth() ? null : month;
  renderPlans();
}

// Moves the map to a month when this crop is in the ground.
function showCropMonth(crop) {
  if (!isCropInMonth(crop, getViewMonth())) {
    const month = getLaterMonth(getCropPeriod(crop).start, getThisMonth());
    chosenMonth = month === getThisMonth() ? null : month;
  }
}

monthPicker.addEventListener("change", () => showMonth(monthPicker.value));
document.getElementById("month-back").addEventListener("click", () => showMonth(addMonths(getViewMonth(), -1)));
document.getElementById("month-forward").addEventListener("click", () => showMonth(addMonths(getViewMonth(), 1)));
document.getElementById("month-today").addEventListener("click", () => showMonth(getThisMonth()));
