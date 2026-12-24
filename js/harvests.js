// ==========================================================
// harvests.js: record harvests and add up the totals.
//
// Each harvest remembers the id of its plant (plantId). That link is
// how we find all the harvests that belong to one plant. It can also
// remember which spot in a bed it came from (spotId). See spots.js.
// ==========================================================

// "label" appears in the form. "short" appears next to numbers: "3 lb".
const HARVEST_UNITS = [
  { value: "count", label: "Count (individual items)", short: "count" },
  { value: "pounds", label: "Pounds", short: "lb" },
  { value: "ounces", label: "Ounces", short: "oz" },
  { value: "grams", label: "Grams", short: "g" },
  { value: "kilograms", label: "Kilograms", short: "kg" },
  { value: "pints", label: "Pints", short: "pt" },
  { value: "quarts", label: "Quarts", short: "qt" },
];

// Every harvest from every plant. app.js fills this when the app opens.
let harvests = [];

// Remembers which plant or harvest a pop-up is working on.
let harvestingPlantId = null;
let deletingHarvestId = null;

const harvestFormDialog = document.getElementById("harvest-form-dialog");
const harvestForm = document.getElementById("harvest-form");
const deleteHarvestDialog = document.getElementById("delete-harvest-dialog");


// ---------- Finding and adding up ----------

// Returns one plant's harvests, newest first.
function getPlantHarvests(plantId) {
  return harvests
    .filter((harvest) => harvest.plantId === plantId)
    .sort((a, b) => b.date.localeCompare(a.date));
}

// "3 lb"
function formatAmount(quantity, unitValue) {
  const unit = HARVEST_UNITS.find((unit) => unit.value === unitValue);
  return `${quantity.toLocaleString("en-US")} ${unit.short}`;
}

// Adds up one plant's harvests, with a separate total for each unit.
// The result looks like "12 count · 3 lb". Units are never combined.
function formatHarvestTotals(plantId) {
  const totals = {}; // Will look like { count: 12, pounds: 3 }

  getPlantHarvests(plantId).forEach((harvest) => {
    const totalSoFar = totals[harvest.unit] ?? 0; // Start at 0 for a new unit
    totals[harvest.unit] = roundQuantity(totalSoFar + harvest.quantity);
  });

  // Follow the order of HARVEST_UNITS so totals always read the same way.
  const totalTexts = HARVEST_UNITS
    .filter((unit) => unit.value in totals)
    .map((unit) => formatAmount(totals[unit.value], unit.value));

  return totalTexts.join(" · ") || "None yet";
}

// Computers add decimals slightly wrong (0.1 + 0.2 gives
// 0.30000000000000004), so we round to two decimal places.
function roundQuantity(quantity) {
  return Math.round(quantity * 100) / 100;
}


// ---------- Harvest history (shown inside Plant details) ----------

function createHarvestHistory(plantId) {
  const plantHarvests = getPlantHarvests(plantId);

  if (plantHarvests.length === 0) {
    return `<p class="plant-variety">Nothing picked yet. Your first harvest will show here.</p>`;
  }

  const rows = plantHarvests.map((harvest) => {
    const amount = formatAmount(harvest.quantity, harvest.unit);
    const date = formatDate(harvest.date);
    const spot = getPlantSpots(plantId).find(({ crop }) => crop.id === harvest.spotId);
    const place = spot ? `<p>${escapeHtml(getSpotLabel(spot.crop, spot.area))}</p>` : "";
    const notes = harvest.notes ? `<p>${escapeHtml(harvest.notes)}</p>` : "";

    return `
      <li>
        <div>
          <p><strong>${amount}</strong> <span>${date}</span></p>
          ${place}
          ${notes}
        </div>
        <button type="button" class="button button-quiet button-danger-text"
          data-delete-harvest="${escapeHtml(harvest.id)}"
          aria-label="Delete harvest of ${amount} on ${date}">Delete</button>
      </li>`;
  });

  return `<ul class="harvest-history">${rows.join("")}</ul>`;
}


// ---------- Recording a harvest ----------

// Give it a spotId to choose that spot in the form.
function openHarvestForm(plantId, spotId = "") {
  harvestingPlantId = plantId;
  harvestForm.reset();
  clearFormErrors(harvestForm);

  const fields = harvestForm.elements;
  fields.harvestDate.value = getToday();
  fields.harvestDate.max = getToday();

  // Start with the unit used last time for this plant, to save a step.
  const lastHarvest = getPlantHarvests(plantId)[0];
  fields.unit.value = lastHarvest ? lastHarvest.unit : "count";

  const spots = getPlantSpots(plantId);
  document.getElementById("harvest-spot-field").hidden = spots.length === 0;
  fields.harvestSpot.innerHTML = `<option value="">Several spots, or not sure</option>`
    + spots.map(({ crop, area }) =>
      `<option value="${escapeHtml(crop.id)}">${escapeHtml(getSpotLabel(crop, area))}</option>`).join("");
  fields.harvestSpot.value = spotId;

  document.getElementById("harvest-plant-name").textContent = getPlantTitle(findPlant(plantId));
  harvestFormDialog.showModal();
}

function saveHarvestForm(event) {
  event.preventDefault(); // Stops the browser from reloading the page.

  const fields = harvestForm.elements;
  const harvest = {
    id: createId(),
    plantId: harvestingPlantId,
    date: fields.harvestDate.value,
    quantity: roundQuantity(Number(fields.quantity.value)), // Text to number
    unit: fields.unit.value,
    notes: fields.harvestNotes.value.trim(),
    spotId: fields.harvestSpot.value || undefined,
  };

  if (!checkHarvestForm(harvest)) {
    return;
  }

  harvests.push(harvest);
  harvestFormDialog.close();

  const amount = formatAmount(harvest.quantity, harvest.unit);
  updateGarden(`Harvest recorded: ${amount} from ${getPlantTitle(findPlant(harvest.plantId))}.`);
}

// Returns true if the form is ready to save. Otherwise it shows what to fix.
function checkHarvestForm(harvest) {
  clearFormErrors(harvestForm);
  const fields = harvestForm.elements;
  // Spots on the same card can have different planting dates.
  const spots = getPlantSpots(harvest.plantId).map(({ crop }) => crop);
  const chosen = spots.find((crop) => crop.id === harvest.spotId);
  const datePlanted = chosen
    ? getPlantedDate(chosen)
    : [findPlant(harvest.plantId).datePlanted, ...spots.map(getPlantedDate)].sort()[0];

  // An empty or unreadable number box counts as 0, so this catches it too.
  if (harvest.quantity <= 0) {
    showFormError(fields.quantity, "Enter an amount greater than 0.");
  } else if (harvest.quantity > 100000) {
    showFormError(fields.quantity, "That amount looks too large. Check the number.");
  } else if (harvest.unit === "count" && !Number.isInteger(harvest.quantity)) {
    showFormError(fields.quantity, "Use a whole number when counting items.");
  }

  if (!harvest.date) {
    showFormError(fields.harvestDate, "Choose the date you picked it.");
  } else if (harvest.date > getToday()) {
    showFormError(fields.harvestDate, "This date is in the future. Choose today or earlier.");
  } else if (harvest.date < datePlanted) {
    showFormError(fields.harvestDate, `This is before the planting date, ${formatDate(datePlanted)}.`);
  }

  return !focusFirstError(harvestForm);
}


// ---------- Deleting a harvest ----------

function askToDeleteHarvest(harvestId) {
  deletingHarvestId = harvestId;
  const harvest = harvests.find((harvest) => harvest.id === harvestId);
  document.getElementById("delete-harvest-name").textContent =
    `${formatAmount(harvest.quantity, harvest.unit)} on ${formatDate(harvest.date)}`;
  deleteHarvestDialog.showModal();
}

function deleteHarvest() {
  const plantId = harvests.find((harvest) => harvest.id === deletingHarvestId).plantId;
  harvests = harvests.filter((harvest) => harvest.id !== deletingHarvestId);

  deleteHarvestDialog.close();
  fillPlantDetails(plantId); // Plant details is still open, so refresh it.
  updateGarden("Harvest deleted.");
}


// ---------- Connecting the buttons ----------

harvestForm.addEventListener("submit", saveHarvestForm);
document.getElementById("confirm-delete-harvest").addEventListener("click", deleteHarvest);

plantDetails.addEventListener("click", (event) => {
  const button = event.target.closest("[data-delete-harvest]");
  if (button) {
    askToDeleteHarvest(button.dataset.deleteHarvest);
  }
});

// Fill the unit menu from the list at the top of this file.
harvestForm.elements.unit.innerHTML = HARVEST_UNITS
  .map((unit) => `<option value="${unit.value}">${unit.label}</option>`)
  .join("");
