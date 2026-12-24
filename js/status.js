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

let linkingCropId = null; // The crop the "link a plant" pop-up is for

const linkPlantDialog = document.getElementById("link-plant-dialog");
const linkPlantPicker = document.getElementById("link-plant-picker");


// ---------- Working out the status ----------

function getCropStatus(crop) {
  if (crop.clearedMonth) return "finished"; // See seasons.js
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

// Makes one list of the plan's crops that have this status, with their beds.
function findCropsByStatus(plan, status) {
  return plan.areas.flatMap((area) =>
    area.crops
      .filter((crop) => getCropStatus(crop) === status)
      .filter((crop) => crop.plantId || countPlants(crop, area) > 0)
      .map((crop) => ({ crop, area }))
  );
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
    .sort((a, b) => getCropPeriod(a.crop).start.localeCompare(getCropPeriod(b.crop).start));

  document.getElementById("map-status-key").innerHTML = createMapKey();
  document.getElementById("status-lists").hidden = growing.length + planned.length === 0;
  document.getElementById("growing-now").innerHTML = growing.map(createGrowingItem).join("")
    || "<li>Nothing yet. Add a crop to My Garden when you plant it.</li>";
  document.getElementById("plant-next").innerHTML = planned.map(createPlannedItem).join("")
    || "<li>Everything in this plan is planted.</li>";
}

function createGrowingItem({ crop, area }) {
  const plant = findPlant(crop.plantId);
  const out = crop.monthOut
    ? `Out around ${formatMonth(crop.monthOut)}`
    : "No month out yet";
  return createStatusItem(crop, area,
    `${plant.stage}, planted ${describeDaysAgo(plant.datePlanted)}. ${out}`,
    createCropButton("clearOut", "Cleared out", "Mark as cleared out:", crop, "button-outline")
    + createCropButton("view", "Details", "View details for", crop));
}

function createPlannedItem({ crop, area }) {
  const before = getCropsBefore(crop, area).at(-1);
  const details = [
    crop.monthIn ? `Plant around ${formatMonth(crop.monthIn)}` : "No month set",
    before ? `after ${escapeHtml(getCropTitle(before))}` : "",
  ].filter(Boolean).join(", ");
  const bedNote = area.status === "want" ? ". You don't have this bed yet" : "";
  return createStatusItem(crop, area, details + bedNote,
    createCropButton("plant", "Add to My Garden", "Add to My Garden:", crop, "button-outline")
    + createLinkButton(crop));
}

function createStatusItem(crop, area, extra, buttons) {
  const plantCount = countPlants(crop, area);
  return `
    <li>
      <div>
        <strong>${escapeHtml(area.name)}: ${escapeHtml(getCropTitle(crop))}</strong>
        <p>${plantCount} plant${plantCount === 1 ? "" : "s"}${extra ? `. ${extra}` : ""}</p>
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

function openLinkPlant(crop) {
  linkingCropId = crop.id;
  document.getElementById("link-crop-name").textContent =
    `${getCropTitle(crop)} in ${findCropArea(crop).name}`;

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

  linkPlantDialog.showModal();
}

function saveLinkedPlant() {
  const crop = findCrop(linkingCropId);
  crop.plantId = linkPlantPicker.value;
  linkPlantDialog.close();
  updateGarden(`${getCropTitle(crop)} is marked as growing.`);
}

function unlinkPlant(crop) {
  delete crop.plantId;
  updateGarden(`${getCropTitle(crop)} is back to "To plant". Its My Garden card is still there.`);
}


// ---------- Connecting the buttons ----------

// The same crop buttons work in these lists and inside a bed (see beds.js).
document.getElementById("status-lists").addEventListener("click", (event) => {
  const button = event.target.closest("[data-crop-action]");
  if (button) handleCropAction(button.dataset.cropAction, button.dataset.crop);
});
document.getElementById("confirm-link-plant").addEventListener("click", saveLinkedPlant);
