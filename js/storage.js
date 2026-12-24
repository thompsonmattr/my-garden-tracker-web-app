// ==========================================================
// storage.js: saves your garden and loads it again.
//
// This is the only file that talks to localStorage. If we move to an
// online database one day, most of the work will happen here.
//
// localStorage can only hold text, so we convert both ways:
//   JSON.stringify  turns our data into text for saving
//   JSON.parse      turns saved text back into data
// ==========================================================

// The label our data is filed under in the browser.
const STORAGE_KEY = "myGardenTracker";

// If saved data can't be read, we set a copy aside under this label.
const DAMAGED_COPY_KEY = "myGardenTracker-damaged";

// Helps us upgrade old data if its layout ever changes.
// Version 2 added garden plans, 3 added crops in them, 4 added months, and
// 5 gave each spot in a bed its own dates.
const GARDEN_VERSION = 5;

// Gathers everything into one bundle, for saving and for backups.
function getGardenData() {
  return {
    version: GARDEN_VERSION,
    plants: plants,
    harvests: harvests,
    tasks: tasks,
    notes: notes,
    plans: plans,
  };
}

// Saves everything. Returns true if it worked, or false if it didn't.
function saveGarden() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(getGardenData()));
    hideStorageWarning();
    return true;
  } catch (error) {
    // This happens if storage is full or blocked by the browser.
    console.error("Could not save the garden:", error);
    showStorageWarning("Your latest change was not saved. Browser storage may be full or turned off, so the change will be lost when you close this page.");
    return false;
  }
}

// Returns the saved garden, or an empty one if nothing is saved.
function loadGarden() {
  const emptyGarden = fillMissingLists({});
  let savedText;

  try {
    savedText = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.error("Could not open browser storage:", error);
    showStorageWarning("This browser is blocking storage, so your garden can't be saved here. Private browsing can cause this.");
    return emptyGarden;
  }

  if (savedText === null) {
    return emptyGarden; // First visit: nothing has been saved yet.
  }

  try {
    const garden = JSON.parse(savedText);
    if (!isValidGarden(garden)) {
      throw new Error("The saved data is missing information.");
    }
    return fillMissingLists(garden);
  } catch (error) {
    console.error("Could not read the saved garden:", error);
    keepDamagedCopy(savedText);
    return emptyGarden;
  }
}

// Gardens saved by older versions have no harvests, tasks, notes or plans.
// This uses an empty list for anything missing.
function fillMissingLists(garden) {
  garden.plans?.forEach((plan) => {
    plan.areas.forEach((area) => {
      area.crops ??= []; // "??=" sets a value only if there isn't one yet.
      splitIntoSpots(area); // See spots.js
    });
  });

  return {
    plants: garden.plants ?? [],
    harvests: garden.harvests ?? [],
    tasks: garden.tasks ?? [],
    notes: garden.notes ?? [],
    plans: garden.plans ?? [],
  };
}


// ---------- Checking data ----------
// Used when opening the saved garden and when importing a backup.

// Checks that a garden has the information the app needs.
function isValidGarden(garden) {
  if (!Array.isArray(garden?.plants)) {
    return false;
  }
  // Missing lists are fine, except plants; fillMissingLists adds them.
  const savedHarvests = garden.harvests ?? [];
  const savedTasks = garden.tasks ?? [];
  const savedNotes = garden.notes ?? [];
  const savedPlans = garden.plans ?? [];
  return garden.plants.every(isValidPlant)
    && Array.isArray(savedHarvests)
    && savedHarvests.every(isValidHarvest)
    && Array.isArray(savedTasks)
    && savedTasks.every(isValidTask)
    && Array.isArray(savedNotes)
    && savedNotes.every(isValidNote)
    && Array.isArray(savedPlans)
    && savedPlans.every(isValidPlan);
}

function isDateText(text) {
  // It must look like 2026-03-14 and be a real day, so not 2026-02-31.
  return /^\d{4}-\d{2}-\d{2}$/.test(text)
    && toDateText(fromDateText(text)) === text;
}

function isValidPlant(plant) {
  return typeof plant?.id === "string"
    && typeof plant.name === "string"
    && typeof plant.variety === "string"
    && typeof plant.method === "string"
    && typeof plant.location === "string"
    && typeof plant.notes === "string"
    && isDateText(plant.datePlanted)
    && GROWTH_STAGES.includes(plant.stage);
}

function isValidHarvest(harvest) {
  return typeof harvest?.id === "string"
    && typeof harvest.plantId === "string"
    && isDateText(harvest.date)
    && Number.isFinite(harvest.quantity)
    && harvest.quantity > 0
    && typeof harvest.notes === "string"
    && ["undefined", "string"].includes(typeof harvest.spotId)
    && HARVEST_UNITS.some((unit) => unit.value === harvest.unit);
}

function isValidTask(task) {
  return typeof task?.id === "string"
    && typeof task.name === "string"
    && (task.plantId === null || typeof task.plantId === "string")
    && isDateText(task.dueDate)
    && typeof task.completed === "boolean";
}

function isValidNote(note) {
  return typeof note?.id === "string"
    && typeof note.text === "string"
    && isDateText(note.date)
    && NOTE_CATEGORIES.some((category) => category.value === note.category);
}

function isValidPlan(plan) {
  return typeof plan?.id === "string"
    && typeof plan.name === "string"
    && isBetween(plan.width, 1, MAX_PLAN_FEET)
    && isBetween(plan.length, 1, MAX_PLAN_FEET)
    && Array.isArray(plan.areas)
    && plan.areas.every(isValidArea);
}

function isValidArea(area) {
  return typeof area?.id === "string"
    && typeof area.name === "string"
    && typeof area.notes === "string"
    && AREA_TYPES.some((type) => type.value === area.type)
    && AREA_STATUSES.some((status) => status.value === area.status)
    && isBetween(area.x, 0, MAX_PLAN_FEET)
    && isBetween(area.y, 0, MAX_PLAN_FEET)
    && isBetween(area.width, MIN_AREA_FEET, MAX_PLAN_FEET)
    && isBetween(area.length, MIN_AREA_FEET, MAX_PLAN_FEET)
    && Array.isArray(area.crops ?? [])
    && (area.crops ?? []).every(isValidCrop);
}

// Months look like "2027-06". Crops don't need to have them.
function isOptionalMonth(month) {
  return month === undefined
    || (typeof month === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(month));
}

function isValidCrop(crop) {
  const isWholeNumber = (number) => Number.isInteger(number) && number >= 0;
  return typeof crop?.id === "string"
    && typeof crop.name === "string"
    && typeof crop.variety === "string"
    && CROP_STARTS.some((start) => start.value === crop.start)
    && isBetween(crop.spacing, MIN_SPACING, MAX_SPACING)
    && isBetween(crop.rowSpacing, MIN_SPACING, MAX_SPACING)
    && Number.isInteger(crop.amount)
    && isBetween(crop.amount, 1, MAX_CROP_AMOUNT)
    && ["undefined", "string"].includes(typeof crop.plantId) // Missing until it's planted
    && [crop.monthIn, crop.monthOut, crop.clearedMonth].every(isOptionalMonth)
    && [crop.plantedDate, crop.clearedDate].every((date) => date === undefined || isDateText(date))
    && Array.isArray(crop.squares)
    && crop.squares.every((square) => isWholeNumber(square?.col) && isWholeNumber(square.row));
}

function isBetween(number, lowest, highest) {
  return Number.isFinite(number) && number >= lowest && number <= highest;
}

// Sets unreadable data aside, so the next save can't destroy it.
function keepDamagedCopy(savedText) {
  try {
    localStorage.setItem(DAMAGED_COPY_KEY, savedText);
    showStorageWarning("Your saved garden couldn't be read, so the app started empty. A copy of the old data was kept in this browser.");
  } catch (error) {
    console.error("Could not keep a copy:", error);
    showStorageWarning("Your saved garden couldn't be read, and a copy couldn't be made. Any change you make now will replace the old data.");
  }
}


// ---------- Warning at the top of the page ----------
// Unlike success messages, this stays until the problem is fixed.

function showStorageWarning(text) {
  const warning = document.getElementById("storage-warning");
  warning.textContent = text;
  warning.hidden = false;
}

function hideStorageWarning() {
  document.getElementById("storage-warning").hidden = true;
}
