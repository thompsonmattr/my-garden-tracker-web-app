// ==========================================================
// plants.js: add, view, edit and delete plants.
//
// The pattern used throughout this file:
//   1. Change the "plants" list.
//   2. Call updateGarden() to redraw the screen and save (see app.js).
// ==========================================================

const GROWTH_STAGES = [
  "Seed",
  "Seedling",
  "Vegetative growth",
  "Flowering",
  "Fruiting",
  "Harvesting",
  "Finished",
];

// Every plant in the garden. app.js fills this when the app opens.
let plants = [];

// Remembers which plant a pop-up is working on.
let editingPlantId = null; // null means the form is adding a new plant
let cropsBeingPlanted = null; // Set when the plant comes from a garden plan
let deletingPlantId = null;

const plantList = document.getElementById("plant-list");
const plantsEmpty = document.getElementById("plants-empty");
const plantFormDialog = document.getElementById("plant-form-dialog");
const plantForm = document.getElementById("plant-form");
const plantDetailsDialog = document.getElementById("plant-details-dialog");
const plantDetails = document.getElementById("plant-details");
const deletePlantDialog = document.getElementById("delete-plant-dialog");

function findPlant(plantId) {
  return plants.find((plant) => plant.id === plantId);
}

// "Tomato (Roma)", or just "Tomato" if there is no variety.
function getPlantTitle(plant) {
  return plant.variety ? `${plant.name} (${plant.variety})` : plant.name;
}


// ---------- Drawing the screen ----------

function renderPlants() {
  // Finished plants go last. The others keep the order you added them.
  const activePlants = plants.filter((plant) => plant.stage !== "Finished");
  const finishedPlants = plants.filter((plant) => plant.stage === "Finished");
  const sortedPlants = [...activePlants, ...finishedPlants];

  plantList.innerHTML = sortedPlants.map(createPlantCard).join("");
  plantList.hidden = plants.length === 0;
  plantsEmpty.hidden = plants.length > 0;

  document.getElementById("stat-active-plants").textContent = activePlants.length;
  document.getElementById("stat-harvests").textContent = harvests.length;
  document.getElementById("stat-varieties").textContent = countVarieties(activePlants);
}

// Counts different varieties. Two Roma tomato plants count as one.
function countVarieties(plantsToCount) {
  // A Set ignores duplicates. Lowercase makes "Roma" and "roma" match.
  const uniqueVarieties = new Set(
    plantsToCount.map((plant) => `${plant.name}|${plant.variety}`.toLowerCase())
  );
  return uniqueVarieties.size;
}

// Builds the HTML for one plant card.
function createPlantCard(plant) {
  const notes = plant.notes
    ? `<p class="plant-notes">${escapeHtml(plant.notes)}</p>`
    : "";

  return `
    <article class="plant-card">
      <div>
        <h3>${escapeHtml(plant.name)}</h3>
        <p class="plant-variety">${escapeHtml(plant.variety || "No variety listed")}</p>
      </div>
      ${createStageBar(plant.stage)}
      <dl class="facts">
        <div><dt>Planted</dt><dd>${formatDate(plant.datePlanted)}</dd></div>
        <div><dt>Days since planting</dt><dd>${daysSince(plant.datePlanted)}</dd></div>
        <div><dt>Total harvested</dt><dd>${formatHarvestTotals(plant.id)}</dd></div>
      </dl>
      ${notes}
      <button type="button" class="button button-outline harvest-button" data-action="harvest"
        data-id="${escapeHtml(plant.id)}">
        <svg class="icon"><use href="#icon-basket"></use></svg>Record harvest
      </button>
      <div class="card-actions">
        ${createPlantButton("view", "Details", plant)}
        ${createPlantButton("edit", "Edit", plant)}
        ${createPlantButton("delete", "Delete", plant)}
      </div>
    </article>`;
}

// The data-action and data-id labels tell handlePlantAction (below)
// which button was clicked and which plant it belongs to.
function createPlantButton(action, label, plant) {
  const style = action === "delete" ? "button-quiet button-danger-text" : "button-quiet";
  const description = escapeHtml(`${label} ${getPlantTitle(plant)}`);
  return `<button type="button" class="button ${style}" data-action="${action}"
    data-id="${escapeHtml(plant.id)}" aria-label="${description}">${label}</button>`;
}

// A row of small bars that fill up as the plant moves through its stages.
function createStageBar(stage) {
  const currentStep = GROWTH_STAGES.indexOf(stage);
  const bars = GROWTH_STAGES.map((_, step) =>
    `<span class="${step <= currentStep ? "is-reached" : ""}"></span>`
  ).join("");

  return `
    <div class="stage">
      <p>${escapeHtml(stage)}</p>
      <div class="stage-bars" aria-hidden="true">${bars}</div>
    </div>`;
}


// ---------- Adding and editing ----------
// One form does both jobs. editingPlantId tells us which one.

// Give it crops from a garden plan to fill in the form from them.
function openPlantForm(plantId = null, crops = null) {
  editingPlantId = plantId;
  cropsBeingPlanted = crops;
  plantForm.reset();
  clearFormErrors(plantForm);

  const fields = plantForm.elements;
  fields.datePlanted.max = getToday();

  // Start from the plant being edited, or from the planned crop.
  const plant = plantId ? findPlant(plantId) : crops && createPlantFromCrops(crops);
  if (plant) {
    fields.plantName.value = plant.name;
    fields.variety.value = plant.variety;
    fields.datePlanted.value = plant.datePlanted;
    fields.method.value = plant.method;
    fields.location.value = plant.location;
    fields.stage.value = plant.stage;
    fields.notes.value = plant.notes;
  } else {
    fields.datePlanted.value = getToday();
  }

  document.getElementById("plant-form-title").textContent = plantId ? "Edit plant" : "Add a plant";
  document.getElementById("plant-form-submit").textContent = plantId ? "Save changes" : "Add plant";
  plantFormDialog.showModal();
}

function savePlantForm(event) {
  event.preventDefault(); // Stops the browser from reloading the page.

  const fields = plantForm.elements;
  // trim() removes accidental spaces at the start and end.
  const plantDetailsFromForm = {
    name: fields.plantName.value.trim(),
    variety: fields.variety.value.trim(),
    datePlanted: fields.datePlanted.value,
    method: fields.method.value,
    location: fields.location.value.trim(),
    stage: fields.stage.value,
    notes: fields.notes.value.trim(),
  };

  if (!checkPlantForm(plantDetailsFromForm)) {
    return; // Something needs fixing, so leave the form open.
  }

  const title = getPlantTitle(plantDetailsFromForm);
  plantFormDialog.close();

  if (editingPlantId) {
    // Copy the new details over the old ones. The id stays the same.
    const plant = findPlant(editingPlantId);
    const oldStage = plant.stage;
    Object.assign(plant, plantDetailsFromForm);
    updateClearedCrops(plant, oldStage); // See seasons.js
    updateGarden(`${title} updated.`);
  } else {
    const plant = { id: createId(), ...plantDetailsFromForm };
    plants.push(plant);
    if (cropsBeingPlanted) {
      cropsBeingPlanted.forEach((crop) => {
        crop.plantId = plant.id; // Link the plan to the plant.
        delete crop.plantedDate; // Use the date on the card.
      });
      updateClearedCrops(plant); // In case you chose Finished straight away.
    }
    updateGarden(`${title} added to your garden.`);
  }
}

// Returns true if the form is ready to save. Otherwise it shows what to fix.
function checkPlantForm(plant) {
  clearFormErrors(plantForm);
  const fields = plantForm.elements;

  if (!plant.name) {
    showFormError(fields.plantName, "Enter a plant name, such as Tomato.");
  }

  if (!plant.datePlanted) {
    showFormError(fields.datePlanted, "Choose the date you planted it.");
  } else if (plant.datePlanted > getToday()) {
    showFormError(fields.datePlanted, "This date is in the future. Choose today or earlier.");
  } else if (plant.datePlanted < "1950-01-01") {
    showFormError(fields.datePlanted, "Check the year. It looks too early.");
  }

  return !focusFirstError(plantForm);
}


// ---------- Viewing details ----------

function openPlantDetails(plantId) {
  fillPlantDetails(plantId);
  plantDetailsDialog.showModal();
}

function fillPlantDetails(plantId) {
  const plant = findPlant(plantId);

  plantDetails.innerHTML = `
    <h2 id="plant-details-title">${escapeHtml(plant.name)}</h2>
    <p class="plant-variety">${escapeHtml(plant.variety || "No variety listed")}</p>
    ${createStageBar(plant.stage)}
    <dl class="facts">
      <div><dt>Planted</dt><dd>${formatDate(plant.datePlanted)}</dd></div>
      <div><dt>Days since planting</dt><dd>${daysSince(plant.datePlanted)}</dd></div>
      <div><dt>Started from</dt><dd>${escapeHtml(plant.method)}</dd></div>
      <div><dt>Location</dt><dd>${escapeHtml(plant.location || "Not listed")}</dd></div>
      <div><dt>Total harvested</dt><dd>${formatHarvestTotals(plant.id)}</dd></div>
    </dl>
    <h3>Notes</h3>
    <p class="full-notes">${escapeHtml(plant.notes || "No notes yet.")}</p>
    ${createPlantSpotList(plant.id)}
    <h3>Harvest history</h3>
    ${createHarvestHistory(plant.id)}
    <button type="button" class="button button-outline harvest-button" data-action="harvest"
      data-id="${escapeHtml(plant.id)}">
      <svg class="icon"><use href="#icon-basket"></use></svg>Record harvest
    </button>
    <div class="dialog-actions">
      ${createPlantButton("delete", "Delete plant", plant)}
      ${createPlantButton("edit", "Edit", plant)}
      <button type="button" class="button button-primary" data-close-dialog>Done</button>
    </div>`;
}


// ---------- Deleting ----------

// Clicking Delete only opens the question. Nothing is removed yet.
function askToDeletePlant(plantId) {
  deletingPlantId = plantId;
  document.getElementById("delete-plant-name").textContent = getPlantTitle(findPlant(plantId));

  // Explain what happens to the harvests and tasks linked to this plant.
  const harvestCount = getPlantHarvests(plantId).length;
  document.getElementById("delete-plant-harvests").textContent =
    harvestCount > 0 ? `Harvest records that will also be deleted: ${harvestCount}.` : "";

  const taskCount = tasks.filter((task) => task.plantId === plantId).length;
  document.getElementById("delete-plant-tasks").textContent =
    taskCount > 0 ? "Its tasks will stay on your list, without a plant." : "";
  deletePlantDialog.showModal();
}

function deletePlant() {
  const title = getPlantTitle(findPlant(deletingPlantId));

  // Keep every plant except the one being deleted, and do the same for
  // its harvests, so no records are left without a plant.
  plants = plants.filter((plant) => plant.id !== deletingPlantId);
  harvests = harvests.filter((harvest) => harvest.plantId !== deletingPlantId);

  // Tasks stay, but no longer point to the deleted plant.
  tasks.forEach((task) => {
    if (task.plantId === deletingPlantId) {
      task.plantId = null;
    }
  });

  deletePlantDialog.close();
  updateGarden(`${title} deleted.`);
}


// ---------- Sample plants ----------

function loadSamplePlants() {
  // Safety check: never mix samples into a real garden.
  if (plants.length > 0) {
    return;
  }

  // Dates count back from today, so the samples always look current.
  const daysAgo = (days) => {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return toDateText(date);
  };

  plants = [
    { id: createId(), name: "Tomato", variety: "Roma", datePlanted: daysAgo(74), method: "Transplant", location: "Raised bed 1", stage: "Fruiting", notes: "Caged. Watch for hornworms." },
    { id: createId(), name: "Pepper", variety: "Jalapeño", datePlanted: daysAgo(68), method: "Transplant", location: "Raised bed 1", stage: "Harvesting", notes: "Producing well. Pick often to keep it going." },
    { id: createId(), name: "Squash", variety: "Yellow Crookneck", datePlanted: daysAgo(41), method: "Seed", location: "Back fence", stage: "Flowering", notes: "Check stems for squash vine borers." },
    { id: createId(), name: "Bean", variety: "Blue Lake", datePlanted: daysAgo(12), method: "Seed", location: "Trellis", stage: "Seedling", notes: "" },
  ];

  const [tomato, pepper, squash] = plants;
  harvests = [
    { id: createId(), plantId: tomato.id, date: daysAgo(3), quantity: 3, unit: "pounds", notes: "First good picking." },
    { id: createId(), plantId: pepper.id, date: daysAgo(9), quantity: 12, unit: "count", notes: "" },
    { id: createId(), plantId: pepper.id, date: daysAgo(2), quantity: 8, unit: "count", notes: "Made salsa." },
  ];

  // push adds to the list, so any tasks and notes you already have are kept.
  // daysAgo(-3) means three days from now.
  tasks.push(
    { id: createId(), name: "Check squash for pests", plantId: squash.id, dueDate: daysAgo(1), completed: false },
    { id: createId(), name: "Water tomatoes", plantId: tomato.id, dueDate: daysAgo(0), completed: false },
    { id: createId(), name: "Fertilize peppers", plantId: pepper.id, dueDate: daysAgo(-3), completed: false }
  );

  notes.push(
    { id: createId(), date: daysAgo(5), category: "pests", text: "Found squash bug eggs under the leaves. Scraped them off." },
    { id: createId(), date: daysAgo(20), category: "fertilizer", text: "Fed tomatoes and peppers with compost." }
  );

  updateGarden("Samples loaded.");
}


// ---------- Connecting the buttons ----------

// Cards are redrawn often, so instead of connecting every button, we
// listen on the area around them and check which button was clicked.
function handlePlantAction(event) {
  const button = event.target.closest("[data-action]");
  if (!button) {
    return;
  }

  plantDetailsDialog.close(); // Does nothing if it is not open.

  const plantId = button.dataset.id;
  if (button.dataset.action === "view") openPlantDetails(plantId);
  if (button.dataset.action === "harvest") openHarvestForm(plantId);
  if (button.dataset.action === "edit") openPlantForm(plantId);
  if (button.dataset.action === "delete") askToDeletePlant(plantId);
}

plantList.addEventListener("click", handlePlantAction);
plantDetails.addEventListener("click", handlePlantAction);
plantForm.addEventListener("submit", savePlantForm);
document.getElementById("add-plant").addEventListener("click", () => openPlantForm());
document.getElementById("load-samples").addEventListener("click", loadSamplePlants);
document.getElementById("confirm-delete-plant").addEventListener("click", deletePlant);

// Fill the growth stage menu from the list at the top of this file.
plantForm.elements.stage.innerHTML = GROWTH_STAGES
  .map((stage) => `<option>${stage}</option>`)
  .join("");
