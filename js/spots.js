// ==========================================================
// spots.js: every spot in a bed has its own timeline.
//
// A "spot" is the smallest piece of a bed that you can change on its own:
//   Raised bed:      one square (or one block, for a big plant)
//   In-ground plot:  one row
//   Container:       one plant
//
// Each item in a bed's "crops" list is ONE spot, with its own dates:
//   monthIn, monthOut   the rough plan (see seasons.js)
//   plantedDate         when it went in, if that differs from its card
//   clearedDate         when it came out
//   plantId             its card in My Garden, shared by many spots
// A harvest can point to one spot with spotId.
//
// Spots with the same crop and the same dates are shown as one group, so
// you can still change eight squares of garlic in one go.
// ==========================================================

let openSpot = null;     // What the timeline pop-up shows. null means closed.
let movingCropId = null; // The spot being moved to another square

const spotDialog = document.getElementById("spot-dialog");
const spotDetails = document.getElementById("spot-details");


// ---------- Splitting older gardens ----------

// Before version 5, one crop held many squares, rows or plants, which all
// shared the same dates. This gives each of them its own copy.
function splitIntoSpots(area) {
  area.crops = area.crops.flatMap((crop) => {
    const spots = area.type === "raised"
      ? crop.squares.map((square) => ({ squares: [square] }))
      : Array.from({ length: crop.amount }, () => ({ amount: 1 }));

    if (spots.length <= 1) return [crop]; // Already just one spot
    return spots.map((spot, index) => ({
      ...crop,
      ...spot,
      id: index === 0 ? crop.id : createId(),
    }));
  });
}


// ---------- Groups ----------

// Two spots are in the same group when all of these match.
function getGroupKey(crop) {
  const status = getCropStatus(crop);
  const dates = {
    planned: [crop.monthIn, crop.monthOut],
    growing: [crop.plantId, getPlantedDate(crop), crop.monthOut],
    finished: [crop.plantId, getPlantedDate(crop), crop.clearedDate, crop.clearedMonth],
  };
  return JSON.stringify([
    crop.name, crop.variety, crop.start, crop.spacing, crop.rowSpacing, status, dates[status],
  ]);
}

// Turns a list of spots into a list of groups. Each group is a list too.
function groupCrops(crops) {
  const groups = new Map();
  crops.forEach((crop) => {
    const key = getGroupKey(crop);
    groups.set(key, [...(groups.get(key) ?? []), crop]);
  });
  return [...groups.values()];
}

function getCropGroup(crop) {
  const key = getGroupKey(crop);
  return findCropArea(crop).crops.filter((other) => getGroupKey(other) === key);
}

// "4 spots" or "2 rows". Empty for one spot, or for containers.
function describeSpotCount(crops, area) {
  const word = { raised: "spots", ground: "rows" }[area.type];
  return crops.length > 1 && word ? `${crops.length} ${word}` : "";
}


// ---------- Dates ----------

// The day this spot was really planted, or undefined if it hasn't been.
function getPlantedDate(crop) {
  const plant = findPlant(crop.plantId);
  if (plant) return crop.plantedDate ?? plant.datePlanted;
  return getClearedMonth(crop) ? crop.plantedDate : undefined;
}

// Saves a date only when it differs from the card's, so that changing the
// card's date later still updates every spot that shares it.
function setPlantedDate(crop, date) {
  const isSameAsCard = findPlant(crop.plantId)?.datePlanted === date;
  crop.plantedDate = isSameAsCard && !getClearedMonth(crop) ? undefined : date;
}

function getClearedMonth(crop) {
  return crop.clearedDate?.slice(0, 7) ?? crop.clearedMonth;
}

// "Planted Oct 15, 2026. Out around Jun 2027."
function describeDates(crop) {
  return createTimelineEvents(crop).join(". ");
}

function createTimelineEvents(crop) {
  const planted = getPlantedDate(crop);
  const start = crop.monthIn ? `Planned for ${formatMonth(crop.monthIn)}` : "No planting month set";
  const events = [planted ? `Planted ${formatDate(planted)}` : start];

  if (crop.clearedDate) {
    events.push(`Cleared out ${formatDate(crop.clearedDate)}`);
  } else if (crop.clearedMonth) {
    events.push(`Cleared out ${formatMonth(crop.clearedMonth)}`);
  } else if (getCropStatus(crop) === "finished") {
    events.push("Finished");
  } else {
    events.push(crop.monthOut ? `Out around ${formatMonth(crop.monthOut)}` : "No month out yet");
  }
  return events;
}


// ---------- Naming a spot ----------

// "Bed 1, column 2, row 3", "Plot, Okra row 2" or "Pot, Pepper 1"
function getSpotLabel(crop, area) {
  if (area.type === "raised") {
    const square = crop.squares[0];
    return square ? getSquareLabel(area, square.col, square.row) : area.name;
  }
  const sameCrop = area.crops.filter((other) => getCropTitle(other) === getCropTitle(crop));
  const number = sameCrop.indexOf(crop) + 1;
  return `${area.name}, ${getCropTitle(crop)} ${area.type === "ground" ? "row " : ""}${number}`;
}

function getSquareLabel(area, col, row) {
  return `${area.name}, column ${col + 1}, row ${row + 1}`;
}

// Every spot that belongs to one card in My Garden, in any plan.
function getPlantSpots(plantId) {
  return plans.flatMap((plan) => plan.areas).flatMap((area) =>
    area.crops
      .filter((crop) => crop.plantId === plantId && countPlants(crop, area) > 0)
      .map((crop) => ({ crop, area }))
  );
}

// Shown on the plant's card: where it is, and the dates for each group.
function createPlantSpotList(plantId) {
  const areas = new Map();
  getPlantSpots(plantId).forEach(({ crop, area }) => {
    areas.set(area, [...(areas.get(area) ?? []), crop]);
  });
  if (areas.size === 0) return "";

  const items = [...areas].flatMap(([area, crops]) => groupCrops(crops).map((group) => {
    const count = describeSpotCount(group, area);
    const name = count ? `${area.name}, ${count}` : getSpotLabel(group[0], area);
    return `<li><strong>${escapeHtml(name)}</strong><br>${describeDates(group[0])}</li>`;
  }));
  return `<h3>In your beds</h3><ul class="plant-spots">${items.join("")}</ul>`;
}


// ---------- The timeline pop-up ----------

// For raised beds, "squares" lists the squares to look at. A big plant
// covers several, and each may have its own history.
function openSquareTimeline(area, col, row, crop) {
  const squares = crop ? getCropSquares(crop, area) : [`${col},${row}`];
  openSpot = { col, row, squares };
  renderSpot(area);
  spotDialog.showModal();
}

function openRowTimeline(area, cropId) {
  openSpot = { cropId };
  renderSpot(area);
  spotDialog.showModal();
}

function getSpotCrops(area) {
  const crops = openSpot.squares
    ? area.crops.filter((crop) =>
      getCropSquares(crop, area).some((square) => openSpot.squares.includes(square)))
    : area.crops.filter((crop) => crop.id === openSpot.cropId);
  return crops.sort((a, b) => getCropPeriod(a).start.localeCompare(getCropPeriod(b).start));
}

function renderSpot(area) {
  const crops = getSpotCrops(area);
  if (!openSpot.squares && crops.length === 0) {
    spotDialog.close(); // The row or plant was removed.
    return;
  }

  const title = openSpot.squares
    ? getSquareLabel(area, openSpot.col, openSpot.row)
    : getSpotLabel(crops[0], area);
  const timeline = crops.length > 0
    ? `<ol class="timeline">${crops.map((crop) => createTimelineItem(crop, area)).join("")}</ol>`
    : "<p>Nothing has been planned or planted here yet.</p>";
  const planButton = openSpot.squares
    ? `<button type="button" id="plan-here" class="button button-outline">
        <svg class="icon"><use href="#icon-plus"></use></svg>Plan a crop here</button>`
    : "";

  spotDetails.innerHTML = `
    <h2 id="spot-title">${escapeHtml(title)}</h2>
    ${timeline}
    ${planButton}
    <div class="dialog-actions">
      <button type="button" class="button button-primary" data-close-dialog>Done</button>
    </div>`;
}

function createTimelineItem(crop, area) {
  const status = getCropStatus(crop);
  const button = (action, label, style) => createCropButton(action, label, `${label}:`, crop, style);

  // Harvests go between the first event (planted) and the last (out).
  const [start, end] = createTimelineEvents(crop);
  const picked = harvests
    .filter((harvest) => harvest.spotId === crop.id)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((harvest) => `Harvested ${formatAmount(harvest.quantity, harvest.unit)}, ${formatDate(harvest.date)}`);
  const events = [start, ...picked, end].map((event) => `<li>${event}</li>`);

  const hasCard = Boolean(findPlant(crop.plantId));
  let buttons = "";
  if (status === "planned") {
    buttons = button("plant", "Add to My Garden", "button-outline") + createLinkButton(crop);
  } else if (status === "growing") {
    buttons = button("harvest", "Record harvest", "button-outline")
      + button("clearOut", "Cleared out", "button-outline");
  } else if (hasCard) {
    buttons = button("harvest", "Record harvest") + button("undoClearOut", "Undo clear out");
  }
  if (hasCard) buttons += button("view", "My Garden card");
  buttons += button("edit", "Change dates");
  if (area.type === "raised" && status !== "finished") buttons += button("move", "Move");
  if (status === "growing") buttons += button("unlink", "Not planted");
  buttons += button("remove", "Remove", "button-quiet button-danger-text");

  return `
    <li>
      <div class="crop-heading">
        <span class="crop-swatch ${getCropColor(crop, area)}"></span>
        <div>
          <strong>${escapeHtml(getCropTitle(crop))}</strong>
          <p>${CROP_STATUSES[status]}. ${describePlanting([crop], area)}</p>
        </div>
      </div>
      <ul class="timeline-events">${events.join("")}</ul>
      <div class="crop-controls">${buttons}</div>
    </li>`;
}

// Suggests the next month this spot is free, then opens the crop form.
function planCropHere() {
  let month = getLaterMonth(getViewMonth(), getThisMonth());
  // Crops are in date order, so skip past each one that is in the way.
  getSpotCrops(getOpenBed()).forEach((crop) => {
    if (crop.monthOut && getCropStatus(crop) !== "finished" && isCropInMonth(crop, month)) {
      month = getLaterMonth(month, crop.monthOut);
    }
  });
  openCropForm([], { square: openSpot, month });
}


// ---------- Moving a spot ----------

function startMoving(crop) {
  movingCropId = crop.id;
  brushCropId = null;
  spotDialog.close();
  showCropMonth(crop);
  renderPlans();
}

function moveSpot(col, row) {
  const area = getOpenBed();
  const crop = findCrop(movingCropId);

  // Look for room as if this crop had already been lifted out.
  const withoutIt = { ...area, crops: area.crops.filter((other) => other !== crop) };
  const spot = findSpotNear(crop, withoutIt, col, row);
  if (!spot) {
    showMessage(describeNoRoom(crop, withoutIt, col, row));
    return;
  }
  crop.squares = [spot];
  movingCropId = null;
  updateGarden(`${getCropTitle(crop)} moved.`);
}


// ---------- Connecting the buttons ----------

// Buttons in here change only this spot, not its whole group.
spotDetails.addEventListener("click", (event) => {
  const button = event.target.closest("[data-crop-action]");
  if (button) handleCropAction(button.dataset.cropAction, [findCrop(button.dataset.crop)]);
  if (event.target.closest("#plan-here")) planCropHere();
});
spotDialog.addEventListener("close", () => { openSpot = null; });
