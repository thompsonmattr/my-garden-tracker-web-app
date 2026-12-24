// ==========================================================
// status.js: works out what is planted now, and what to plant next.
//
// Nothing here is saved. A crop in a plan is linked to a plant in My
// Garden (crop.plantId), and its status comes from that plant:
//   No linked plant            -> "planned"
//   Linked plant               -> "growing"
//   Linked plant is Finished, or the crop was cleared out -> "finished"
// So when you update a plant in My Garden, the plan updates too.
// ==========================================================

const CROP_STATUSES = {
  planned: "To plant",
  growing: "Growing",
  finished: "Cleared out",
};

const BED_STATUSES = {
  empty: "Empty",
  planned: "To plant",
  partly: "Partly planted",
  planted: "Planted",
  finished: "Cleared out later",
};

let linkingCrops = []; // The spots the "link a plant" pop-up is for

const linkPlantDialog = document.getElementById("link-plant-dialog");
const linkPlantForm = document.getElementById("link-plant-form");
const linkPlantPicker = document.getElementById("link-plant-picker");


// ---------- Working out the status ----------

function getCropStatus(crop) {
  if (getClearedMonth(crop)) return "finished"; // See spots.js
  const plant = findPlant(crop.plantId);
  if (!plant) return "planned";
  return plant.stage === "Finished" ? "finished" : "growing";
}

// What a bed looks like in the month the map is showing.
function getBedStatus(area) {
  const statuses = getCropsInMonth(area)
    // A crop you added but haven't given any squares doesn't count yet.
    .filter((crop) => crop.plantId || countPlants(crop, area) > 0)
    .map(getCropStatus);

  if (statuses.length === 0) return "empty";
  const hasPlanned = statuses.includes("planned");
  const hasGrowing = statuses.includes("growing");
  if (hasPlanned && hasGrowing) return "partly";
  if (hasPlanned) return "planned";
  return hasGrowing ? "planted" : "finished";
}

// Finished crops no longer take up room, so most spacing math skips them.
function getActiveCrops(area) {
  return area.crops.filter((crop) => getCropStatus(crop) !== "finished");
}

// Lists the plan's crops that have this status, with their beds. Spots with
// the same crop and dates are grouped together.
function findCropsByStatus(plan, status) {
  return plan.areas.flatMap((area) => {
    const crops = area.crops
      .filter((crop) => getCropStatus(crop) === status)
      .filter((crop) => crop.plantId || countPlants(crop, area) > 0);
    return groupCrops(crops).map((group) => ({ crops: group, area }));
  });
}


// ---------- Drawing the screen ----------

// The colors for the map. Printed plans use this too.
function createMapKey() {
  // Gray only appears when you look back at past months.
  const isPast = getViewMonth() < getThisMonth();
  const shown = Object.entries(BED_STATUSES).filter(([status]) => status !== "finished" || isPast);
  const items = shown.map(([status, label]) =>
    `<li><span class="key-swatch bed-${status}"></span>${label}</li>`
  );
  return `<ul class="status-key">${items.join("")}</ul>`;
}

function renderStatusLists(plan) {
  const growing = findCropsByStatus(plan, "growing");
  const planned = findCropsByStatus(plan, "planned")
    .sort((a, b) => getCropPeriod(a.crops[0]).start.localeCompare(getCropPeriod(b.crops[0]).start));

  document.getElementById("map-status-key").innerHTML = createMapKey();
  document.getElementById("status-lists").hidden = growing.length + planned.length === 0;
  document.getElementById("growing-now").innerHTML = growing.map(createGrowingItem).join("")
    || "<li>Nothing yet. Add a crop to My Garden when you plant it.</li>";
  document.getElementById("plant-next").innerHTML = planned.map(createPlannedItem).join("")
    || "<li>Everything in this plan is planted.</li>";
}

function createGrowingItem({ crops, area }) {
  const crop = crops[0];
  const plant = findPlant(crop.plantId);
  const out = crop.monthOut
    ? `Out around ${formatMonth(crop.monthOut)}`
    : "No month out yet";
  return createStatusItem(crops, area,
    `${plant.stage}, planted ${describeDaysAgo(getPlantedDate(crop))}. ${out}`,
    createCropButton("clearOut", "Cleared out", "Mark as cleared out:", crop, "button-outline")
    + createCropButton("view", "Details", "View details for", crop));
}

function createPlannedItem({ crops, area }) {
  const crop = crops[0];
  // What each spot is waiting for. Spots may follow different crops.
  const before = new Set(crops
    .map((crop) => getCropsBefore(crop, area).at(-1))
    .filter(Boolean)
    .map(getCropTitle));
  const details = [
    crop.monthIn ? `Plant around ${formatMonth(crop.monthIn)}` : "No month set",
    before.size > 0 ? `after ${escapeHtml([...before].join(" and "))}` : "",
  ].filter(Boolean).join(", ");
  const bedNote = area.status === "want" ? ". You don't have this bed yet" : "";
  return createStatusItem(crops, area, details + bedNote,
    createCropButton("plant", "Add to My Garden", "Add to My Garden:", crop, "button-outline")
    + createLinkButton(crop));
}

function createStatusItem(crops, area, extra, buttons) {
  const plantCount = countAllPlants(crops, area);
  const spotCount = describeSpotCount(crops, area);
  return `
    <li>
      <div>
        <strong>${escapeHtml(area.name)}: ${escapeHtml(getCropTitle(crops[0]))}</strong>
        <p>${plantCount} plant${plantCount === 1 ? "" : "s"}${spotCount ? ` in ${spotCount}` : ""}${extra ? `. ${extra}` : ""}</p>
      </div>
      <div class="status-buttons">${buttons}</div>
    </li>`;
}

function describeDaysAgo(dateText) {
  const days = daysSince(dateText);
  if (days <= 0) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}


// ---------- Linking a plant you already have ----------

function getLinkablePlants() {
  return plants.filter((plant) => plant.stage !== "Finished");
}

// There is no point offering this when there is nothing to link.
function createLinkButton(crop) {
  return getLinkablePlants().length > 0
    ? createCropButton("link", "Already growing", "Link a growing plant to", crop)
    : "";
}

function openLinkPlant(crops) {
  linkingCrops = crops;
  clearFormErrors(linkPlantForm);
  const crop = crops[0];
  const area = findCropArea(crop);
  document.getElementById("link-crop-name").textContent = crops.length > 1
    ? `${getCropTitle(crop)} in ${area.name}, ${describeSpotCount(crops, area)}`
    : `${getCropTitle(crop)} in ${getSpotLabel(crop, area)}`;

  const choices = getLinkablePlants();
  linkPlantPicker.innerHTML = choices.map((plant) => {
    const details = [plant.location, `planted ${formatDate(plant.datePlanted)}`].filter(Boolean);
    return `<option value="${escapeHtml(plant.id)}">${escapeHtml(`${getPlantTitle(plant)}, ${details.join(", ")}`)}</option>`;
  }).join("");

  // Start on a plant with a similar name, such as "Roma tomato" for "Tomato".
  const cropName = crop.name.toLowerCase();
  const match = choices.find((plant) => {
    const plantName = plant.name.toLowerCase();
    return plantName.includes(cropName) || cropName.includes(plantName);
  });
  if (match) linkPlantPicker.value = match.id;
  suggestLinkDate();

  linkPlantDialog.showModal();
}

// Start with the card's own date. You can change it for these spots.
function suggestLinkDate() {
  linkPlantForm.elements.linkDate.max = getToday();
  linkPlantForm.elements.linkDate.value = findPlant(linkPlantPicker.value).datePlanted;
}

function saveLinkedPlant(event) {
  event.preventDefault(); // Stops the browser from reloading the page.
  clearFormErrors(linkPlantForm);
  const dateField = linkPlantForm.elements.linkDate;
  if (!dateField.value || dateField.value > getToday()) {
    showFormError(dateField, "Choose today or an earlier date.");
    focusFirstError(linkPlantForm);
    return;
  }

  linkingCrops.forEach((crop) => {
    crop.plantId = linkPlantPicker.value;
    setPlantedDate(crop, dateField.value); // See spots.js
  });
  linkPlantDialog.close();
  updateGarden(`${getCropTitle(linkingCrops[0])} is marked as growing.`);
}

function unlinkPlant(crops) {
  crops.forEach((crop) => {
    delete crop.plantId;
    delete crop.plantedDate;
  });
  updateGarden(`${getCropTitle(crops[0])} is back to "To plant". Its My Garden card is still there.`);
}


// ---------- Connecting the buttons ----------

// The same crop buttons work in these lists and inside a bed (see beds.js).
document.getElementById("status-lists").addEventListener("click", (event) => {
  const button = event.target.closest("[data-crop-action]");
  if (button) handleCropAction(button.dataset.cropAction, getCropGroup(findCrop(button.dataset.crop)));
});
linkPlantForm.addEventListener("submit", saveLinkedPlant);
linkPlantPicker.addEventListener("change", suggestLinkDate);
