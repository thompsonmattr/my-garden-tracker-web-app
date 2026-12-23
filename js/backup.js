// ==========================================================
// backup.js: export your garden to a file, and import it again.
//
// Importing happens in two steps, to protect your records:
//   1. Read and check the file. Nothing changes yet.
//   2. Ask you. Only then replace the garden.
// ==========================================================

// A checked backup, waiting for you to confirm.
let gardenToImport = null;

const importFileInput = document.getElementById("import-file");
const importError = document.getElementById("import-error");
const importDialog = document.getElementById("import-dialog");


// ---------- Describing a garden ----------

function isGardenEmpty(garden) {
  return garden.plants.length + garden.harvests.length
    + garden.tasks.length + garden.notes.length + garden.plans.length === 0;
}

// "4 plants, 1 harvest, 3 tasks, 2 notes, 1 plan"
function describeGarden(garden) {
  const countText = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

  return [
    countText(garden.plants.length, "plant"),
    countText(garden.harvests.length, "harvest"),
    countText(garden.tasks.length, "task"),
    countText(garden.notes.length, "note"),
    countText(garden.plans.length, "plan"),
  ].join(", ");
}

function renderBackup() {
  const garden = getGardenData();
  const isEmpty = isGardenEmpty(garden);

  document.getElementById("export-summary").textContent = isEmpty
    ? "Your garden is empty, so there is nothing to export yet."
    : `Your garden has ${describeGarden(garden)}.`;
  document.getElementById("export-data").disabled = isEmpty;
}


// ---------- Exporting ----------

function exportGarden() {
  const backup = {
    app: "My Garden Tracker",
    exportedOn: getToday(),
    ...getGardenData(),
  };

  // null and 2 add line breaks and spacing, so people can read the file too.
  const fileText = JSON.stringify(backup, null, 2);

  // A web page can't save straight to your disk. Instead we make a file in
  // memory, build a download link to it, and click that link ourselves.
  const file = new Blob([fileText], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `my-garden-${getToday()}.json`;
  link.click();

  // Free the memory once the browser has had time to start the download.
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);

  showMessage("Backup created. Look in your Downloads folder.");
}


// ---------- Importing, step 1: read and check ----------

// "async" lets us "await" slow work, like reading a file, without freezing
// the page.
async function readChosenFile() {
  const file = importFileInput.files[0];
  if (!file) {
    return;
  }
  importError.hidden = true;

  try {
    const fileText = await file.text();
    gardenToImport = checkBackup(fileText);
    askToImport(file.name);
  } catch (error) {
    console.warn("Import stopped:", error);
    importError.textContent = `${file.name} was not imported. ${explainImportError(error)} Your garden has not changed.`;
    importError.hidden = false;
  }

  // Clear the choice, so picking the same file again still works.
  importFileInput.value = "";
}

// Returns the garden inside the file, or throws an error if it isn't usable.
function checkBackup(fileText) {
  const backup = JSON.parse(fileText); // Throws a SyntaxError if it isn't JSON.

  if (backup?.version > GARDEN_VERSION) {
    throw new Error("It was made by a newer version of this app.");
  }
  if (!isValidGarden(backup)) {
    throw new Error("It isn't a garden backup, or some of its information is missing or damaged.");
  }
  return fillMissingLists(backup);
}

function explainImportError(error) {
  if (error instanceof SyntaxError) {
    return "It isn't a backup file that this app can read.";
  }
  if (error instanceof DOMException) {
    return "The browser couldn't open the file.";
  }
  return error.message;
}


// ---------- Importing, step 2: ask, then replace ----------

function askToImport(fileName) {
  const currentGarden = getGardenData();
  const isEmpty = isGardenEmpty(currentGarden);

  document.getElementById("import-file-name").textContent = fileName;
  document.getElementById("import-new").textContent = describeGarden(gardenToImport);
  document.getElementById("import-current").textContent =
    isEmpty ? "Nothing yet" : describeGarden(currentGarden);

  // The warning and the safety copy only matter if there is data to lose.
  document.getElementById("import-warning").hidden = isEmpty;
  document.getElementById("export-before-import").hidden = isEmpty;

  importDialog.showModal();
}

function importGarden() {
  plants = gardenToImport.plants;
  harvests = gardenToImport.harvests;
  tasks = gardenToImport.tasks;
  notes = gardenToImport.notes;
  plans = gardenToImport.plans;
  gardenToImport = null;

  noteFilter.value = "all"; // So no imported notes are hidden.
  importDialog.close();
  updateGarden("Your garden was restored from the backup.");
}


// ---------- Connecting the buttons ----------

document.getElementById("export-data").addEventListener("click", exportGarden);
document.getElementById("export-before-import").addEventListener("click", exportGarden);

// The browser's own file box is hard to style, so our button clicks it.
document.getElementById("import-data").addEventListener("click", () => importFileInput.click());
importFileInput.addEventListener("change", readChosenFile);
document.getElementById("confirm-import").addEventListener("click", importGarden);
