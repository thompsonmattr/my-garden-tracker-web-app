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
//   clearedMonth  when you really pulled it out
// Once a crop is planted, its real planting date replaces monthIn.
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
  const plant = findPlant(crop.plantId);
  const start = plant?.datePlanted.slice(0, 7) ?? crop.monthIn ?? getThisMonth();

  let end = crop.monthOut ?? FOREVER;
  if (getCropStatus(crop) === "finished") {
    end = crop.clearedMonth ?? (end < getThisMonth() ? end : getThisMonth());
  }
  // Even a very quick crop uses its spot for one month.
  return { start, end: end > start ? end : addMonths(start, 1) };
}

// "Oct 2026 to Jun 2027"
function describePeriod(crop) {
  const plant = findPlant(crop.plantId);
  const start = plant?.datePlanted.slice(0, 7) ?? crop.monthIn;
  const end = crop.clearedMonth ?? crop.monthOut;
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
    .filter((other) => other !== crop && getCropPeriod(other).end <= getCropPeriod(crop).start)
    .filter((other) => getCropSquares(other, area).some((square) => squares.has(square)))
    .sort((a, b) => getCropPeriod(a).end.localeCompare(getCropPeriod(b).end));
}


// ---------- Clearing out ----------

function clearOutCrop(crop) {
  const area = findCropArea(crop);
  const plant = findPlant(crop.plantId);
  const next = getActiveCrops(area).filter((other) => getCropsBefore(other, area).includes(crop));

  crop.monthIn = getCropPeriod(crop).start; // Keeps the history if the plant's card is deleted.
  crop.clearedMonth = getThisMonth();

  // One card can cover two beds. Finish it when the last bed is cleared.
  const isGrowingElsewhere = getCurrentPlan().areas
    .flatMap((other) => other.crops)
    .some((other) => other.plantId === crop.plantId && getCropStatus(other) === "growing");
  if (plant && !isGrowingElsewhere) {
    plant.stage = "Finished";
  }

  const nextText = next.length > 0 ? ` Next here: ${next.map(getCropTitle).join(", ")}.` : "";
  updateGarden(`${getCropTitle(crop)} cleared out of ${area.name}.${nextText}`);
}

function undoClearOut(crop) {
  delete crop.clearedMonth;
  const plant = findPlant(crop.plantId);
  if (plant?.stage === "Finished") {
    plant.stage = "Harvesting";
  }
  updateGarden(`${getCropTitle(crop)} is back in its bed.`);
}

// Keeps beds in step when you change a plant's stage in My Garden.
function updateClearedCrops(plant, oldStage) {
  const crops = plans
    .flatMap((plan) => plan.areas)
    .flatMap((area) => area.crops)
    .filter((crop) => crop.plantId === plant.id);

  if (plant.stage === "Finished" && oldStage !== "Finished") {
    crops.forEach((crop) => {
      crop.monthIn = plant.datePlanted.slice(0, 7);
      crop.clearedMonth ??= getThisMonth();
    });
  }
  if (plant.stage !== "Finished" && oldStage === "Finished") {
    crops.forEach((crop) => { delete crop.clearedMonth; });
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
