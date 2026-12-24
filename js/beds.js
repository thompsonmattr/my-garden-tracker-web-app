// ==========================================================
// beds.js: open one bed and plan what grows in it.
//
// Each bed keeps a list called "crops". Every item in it is one spot: a
// square, a row or a container plant. See spots.js.
// The lists beside the bed show groups of spots with the same dates, so
// most functions here work on a list of crops at once.
// The spacing math lives in crops.js.
// ==========================================================

// Very large beds would need thousands of buttons and slow the page down.
const MAX_BED_SQUARES = 1500;

// What you are looking at right now. These aren't saved.
let openBedId = null; // null means the garden map is showing
let brushCropId = null; // The crop you place when you tap a square

let editingCrops = []; // Empty means the form is adding a new crop
let cropFormSquare = null; // Set when planning a crop for one square
let deletingCrops = [];

const bedView = document.getElementById("bed-view");
const bedDiagram = document.getElementById("bed-diagram");
const cropFormDialog = document.getElementById("crop-form-dialog");
const cropForm = document.getElementById("crop-form");
const deleteCropDialog = document.getElementById("delete-crop-dialog");

function getOpenBed() {
  return findArea(openBedId);
}

// Crops can be opened from a bed or from the lists under the garden map,
// so these look through every bed in the plan.
function findCropArea(crop) {
  return getCurrentPlan().areas.find((area) => area.crops.includes(crop));
}

function findCrop(cropId) {
  return getCurrentPlan()?.areas
    .flatMap((area) => area.crops)
    .find((crop) => crop.id === cropId);
}

// The crop you are placing. It must be planned, and in the month on screen.
function getBrushCrop() {
  return getCropsInMonth(getOpenBed()).find((crop) =>
    crop.id === brushCropId && getCropStatus(crop) === "planned"
  );
}

function openBed(areaId) {
  openBedId = areaId;
  brushCropId = null;
  movingCropId = null;
  renderPlans();
  window.scrollTo(0, 0);
  document.getElementById("close-bed").focus();
}

function closeBed() {
  openBedId = null;
  renderPlans();
  window.scrollTo(0, 0);
  focusOn("#plan-map .is-selected");
}


// ---------- Drawing the screen ----------

function renderBed(area) {
  document.getElementById("bed-title").textContent = area.name;
  document.getElementById("bed-summary").textContent =
    `${getAreaType(area).label}, ${describeSize(area)}`;

  const warning = getCrowdingWarning(area);
  document.getElementById("bed-warning").textContent = warning;
  document.getElementById("bed-warning").hidden = !warning;

  document.getElementById("bed-hint").textContent = describeBedHint(area);

  if (area.type === "raised") bedDiagram.innerHTML = createSquares(area);
  if (area.type === "ground") bedDiagram.innerHTML = createRows(area);
  if (area.type === "container") bedDiagram.innerHTML = createPot(area);

  renderCropGroups(area);
  if (openSpot) renderSpot(area); // Keep an open timeline up to date.
}

// Lists the crops for the month on screen first, then everything else.
function renderCropGroups(area) {
  const month = getViewMonth();
  const now = getCropsInMonth(area);
  const others = area.crops
    .filter((crop) => !now.includes(crop))
    .sort((a, b) => getCropPeriod(a).start.localeCompare(getCropPeriod(b).start));
  const isCleared = (crop) => getCropStatus(crop) === "finished";

  const groups = [
    { title: month === getThisMonth() ? "This month" : formatMonth(month), crops: now },
    { title: "Other months", crops: others.filter((crop) => !isCleared(crop)) },
    { title: "Cleared out", crops: others.filter(isCleared).reverse() },
  ];
  document.getElementById("crop-list").innerHTML = groups
    .filter((group) => group.crops.length > 0)
    .map((group) => `
      <h3>${group.title}</h3>
      <ul class="crop-list">${groupCrops(group.crops).map((crops) => createCropItem(crops, area)).join("")}</ul>`)
    .join("");
}

function describeBedHint(area) {
  if (area.type === "raised") {
    const leftover = area.width % 1 > 0 || area.length % 1 > 0
      ? " Only whole 1 foot squares are shown." : "";
    const moving = findCrop(movingCropId);
    const brush = getBrushCrop();
    if (moving) {
      return `Tap where ${getCropTitle(moving)} should go.`
        + (moving.squares.length > 0 ? " Tap its own square to leave it there." : "");
    }
    if (brush) {
      return `Tap empty squares to place ${getCropTitle(brush)}. Tap one again to take it back. Choose "Done placing" when you finish.${leftover}`;
    }
    return area.crops.length === 0
      ? `Choose Add Crop to fill several squares, or tap one square to plan just that spot.${leftover}`
      : `Tap any square to see its timeline, or to plan what goes there next. Dashed squares are still to plant.${leftover}`;
  }
  if (area.crops.length === 0) {
    return "Choose Add Crop to start planning this space.";
  }
  if (area.type === "ground") {
    return `Tap a row to see its timeline. Rows run along the longer side, ${getRowLength(area)} ft. `
      + `Using ${getRowsWidth(area)} of ${Math.min(area.width, area.length)} ft across.`;
  }
  return "Tap a plant to see its timeline.";
}

// Each kind of crop gets a color by its place in the list. See .crop-color-0 to
// .crop-color-7 in styles.css. After eight crops the colors repeat.
// The status makes planned crops pale and finished crops gray.
function getCropColor(crop, area) {
  const titles = [...new Set(area.crops.map(getCropTitle))];
  return `crop-color-${titles.indexOf(getCropTitle(crop)) % 8} crop-${getCropStatus(crop)}`;
}

function createSquares(area) {
  const grid = getBedGrid(area);
  if (grid.cols * grid.rows > MAX_BED_SQUARES) {
    return "<p>This bed is too large to show as squares. Edit it and change its type to In-ground plot to plan it in rows.</p>";
  }

  // CSS grid columns and rows start at 1, but ours start at 0.
  const place = (col, row, cols, rows) =>
    `grid-column: ${col + 1} / span ${cols}; grid-row: ${row + 1} / span ${rows}`;

  // First the planted blocks...
  const used = new Set();
  const planted = getCropsInMonth(area).flatMap((crop) => {
    const block = getBlockSize(crop, area);
    const count = getPlantsPerBlock(crop);
    const status = CROP_STATUSES[getCropStatus(crop)];
    // Skip anything hidden under another crop, or outside a bed that shrank.
    const visible = crop.squares.filter(({ col, row }) => {
      if (!canPlantAt(crop, area, col, row, used)) return false;
      getBlockSquares(block, col, row).forEach((square) => used.add(square));
      return true;
    });
    return visible.map(({ col, row }) => `
      <button type="button" class="square ${getCropColor(crop, area)}" data-square="${col},${row}"
        style="${place(col, row, block.cols, block.rows)}"
        aria-label="${escapeHtml(getCropTitle(crop))}, ${count} per spot, ${status}, column ${col + 1}, row ${row + 1}">
        <span>${escapeHtml(crop.name)}<br>×${count}</span>
      </button>`);
  });

  // ...then a button for every square that is still empty.
  const empty = [];
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      if (!used.has(`${col},${row}`)) {
        empty.push(`
          <button type="button" class="square" data-square="${col},${row}"
            style="${place(col, row, 1, 1)}"
            aria-label="Empty square, column ${col + 1}, row ${row + 1}"></button>`);
      }
    }
  }

  return `<div class="square-grid" style="--cols: ${grid.cols}; --rows: ${grid.rows}">
    ${planted.join("")}${empty.join("")}</div>`;
}

// Draws each row as a stripe, with a dot for each plant.
function createRows(area) {
  const isWide = area.width >= area.length;
  const available = Math.min(area.width, area.length);
  // If the rows don't fit, shrink them all so you can still see them.
  const scale = Math.max(available, getRowsWidth(area));

  const stripes = getCropsInMonth(area).map((crop) => {
    const thickness = (crop.rowSpacing / 12 / scale) * 100;
    const dotGap = 100 / getPlantsPerRow(crop, area);
    return `
      <button type="button" class="row-stripe ${getCropColor(crop, area)}" data-row="${escapeHtml(crop.id)}"
        style="flex-basis: ${thickness}%; --dot-gap: ${dotGap}%"
        aria-label="${escapeHtml(getSpotLabel(crop, area))}, ${CROP_STATUSES[getCropStatus(crop)]}">
        <span>${escapeHtml(crop.name)}</span>
      </button>`;
  });

  return `<div class="row-plot ${isWide ? "is-wide" : "is-tall"}"
    style="--shape: ${area.width / area.length}">${stripes.join("")}</div>`;
}

function createPot(area) {
  const crops = getCropsInMonth(area).map((crop) =>
    `<button type="button" class="pot-plant ${getCropColor(crop, area)}" data-row="${escapeHtml(crop.id)}"
      aria-label="${escapeHtml(getSpotLabel(crop, area))}, ${CROP_STATUSES[getCropStatus(crop)]}"
      >${escapeHtml(crop.name)}</button>`
  );
  return `<div class="pot">${crops.join("") || "<p>Empty</p>"}</div>`;
}

// "12 plants, 18 in apart, rows 36 in apart"
function describePlanting(crops, area) {
  const plantCount = countAllPlants(crops, area);
  const { spacing, rowSpacing } = crops[0]; // The same for the whole group
  const rows = area.type === "ground" ? `, rows ${rowSpacing} in apart` : "";
  return `${plantCount} plant${plantCount === 1 ? "" : "s"}, ${spacing} in apart${rows}`;
}

function createCropButton(action, label, description, crop, style = "button-quiet") {
  return `<button type="button" class="button ${style}" data-crop-action="${action}"
    data-crop="${escapeHtml(crop.id)}"
    aria-label="${description} ${escapeHtml(getCropTitle(crop))}">${label}</button>`;
}

// One card in the list beside the bed. Its buttons change the whole group.
function createCropItem(crops, area) {
  const crop = crops[0];
  const title = escapeHtml(getCropTitle(crop));
  const status = getCropStatus(crop);
  const spotCount = describeSpotCount(crops, area);
  const button = (action, label, description, style) =>
    createCropButton(action, label, description, crop, style);

  let controls = "";
  if (status === "planned" && area.type === "raised") {
    const isBrush = crops.includes(getBrushCrop());
    controls = button("brush", isBrush ? "Done placing" : "Place this",
      isBrush ? "Stop placing" : "Place", isBrush ? "button-primary" : "button-outline")
      + button("fill", "Fill bed", "Fill the bed with")
      + button("clear", "Unplace", "Remove every square of");
  } else if (status === "growing" && area.type === "raised" && crop.squares.length === 0) {
    controls = button("move", "Place this", "Place", "button-outline"); // See spots.js
  } else if (status === "planned") {
    const unit = area.type === "ground" ? "row" : "plant";
    controls = `
      ${button("fewer", "−", `One ${unit} fewer of`, "button-outline button-small")}
      <span class="crop-amount">${crops.length} ${unit}${crops.length === 1 ? "" : "s"}</span>
      ${button("more", "+", `One ${unit} more of`, "button-outline button-small")}`;
  }

  // If a linked plant is deleted later, the crop goes back to "To plant".
  let gardenButtons = "";
  if (status === "planned" && countAllPlants(crops, area) > 0) {
    gardenButtons = button("plant", "Add to My Garden", "Add to My Garden:", "button-outline")
      + createLinkButton(crop); // See status.js
  }
  if (status === "growing") {
    gardenButtons = button("harvest", "Record harvest", "Record a harvest from", "button-outline")
      + button("clearOut", "Cleared out", "Mark as cleared out:", "button-outline");
  }
  if (findPlant(crop.plantId)) {
    gardenButtons += button("view", "✓ In My Garden", "View in My Garden:");
  }
  if (status === "finished" && findPlant(crop.plantId)) {
    gardenButtons += button("undoClearOut", "Undo", "Undo clearing out");
  }
  if (status === "growing") {
    gardenButtons += button("unlink", "Not planted", "Mark as not planted:");
  }

  return `
    <li>
      <div class="crop-heading">
        <span class="crop-swatch ${getCropColor(crop, area)}"></span>
        <div>
          <strong>${title}${spotCount ? `, ${spotCount}` : ""}</strong>
          <p>${CROP_STATUSES[status]}. ${describePlanting(crops, area)}</p>
          <p>${describeDates(crop)}</p>
        </div>
      </div>
      <div class="crop-controls">${controls}</div>
      <div class="crop-controls">
        ${gardenButtons}
        ${button("edit", "Edit", "Edit")}
        ${button("remove", "Remove", "Remove", "button-quiet button-danger-text")}
      </div>
    </li>`;
}

// The list under the garden map: everything still to plant.
function renderShoppingList(plan) {
  const items = createShoppingItems(plan);
  document.getElementById("shopping-section").hidden = !items;
  document.getElementById("shopping-list").innerHTML = items;
}

function createShoppingItems(plan) {
  return getShoppingList(plan).map((line) => {
    const amount = line.start === "seed"
      ? `about ${line.plants * SEEDS_PER_SPOT} seeds, for ${line.plants} plants`
      : `${line.plants} to plant`;
    return `<li><strong>${escapeHtml(line.title)}</strong> <span>${amount}</span></li>`;
  }).join("");
}


// ---------- Placing squares ----------

function tapSquare(col, row) {
  const area = getOpenBed();
  if (findCrop(movingCropId)) {
    moveSpot(col, row); // See spots.js
    return;
  }

  const tapped = getCropsInMonth(area).find((crop) =>
    crop.squares.some((square) => square.col === col && square.row === row)
  );
  const brush = getBrushCrop();

  // When you aren't placing anything, a tap opens that spot's timeline.
  // So does tapping a different crop, so a stray tap can't erase it.
  if (!brush || (tapped && getGroupKey(tapped) !== getGroupKey(brush))) {
    openSquareTimeline(area, col, row, tapped);
    return;
  }

  if (tapped) {
    takeBack(tapped, area);
    updateGarden();
    focusOn(`[data-square="${col},${row}"]`);
    return;
  }

  const spot = findSpotNear(brush, area, col, row);
  if (!spot) {
    showMessage(describeNoRoom(brush, area, col, row));
    return;
  }
  placeSpots(brush, area, [spot]);
  updateGarden();
  focusOn(`[data-square="${spot.col},${spot.row}"]`);
}

// Gives a crop more squares. The first square goes to the crop itself.
// After that, each square is a new spot that can change on its own.
function placeSpots(crop, area, spots) {
  const unplaced = getCropGroup(crop).filter((other) => other.squares.length === 0);
  spots.forEach((spot) => {
    const next = unplaced.shift();
    if (next) {
      next.squares = [spot];
    } else {
      area.crops.push({ ...createSpotCopy(crop), squares: [spot] });
    }
  });
}

function createSpotCopy(crop) {
  const copy = { ...structuredClone(crop), id: createId() };
  delete copy.plantId;
  delete copy.plantedDate;
  return copy;
}

// Removes one placed square. The last one stays in the list, unplaced, so
// you don't have to fill in the form again.
function takeBack(crop, area) {
  const others = getCropGroup(crop).filter((other) => other !== crop);
  if (others.length === 0) {
    crop.squares = [];
    return;
  }
  area.crops = area.crops.filter((other) => other !== crop);
  if (brushCropId === crop.id) brushCropId = others[0].id;
}

// Explains why a crop won't go here, and what to do about it.
function describeNoRoom(crop, area, col, row) {
  const other = getBlockedSquares(crop, area).get(`${col},${row}`);
  if (!other) {
    const block = getBlockSize(crop, area);
    return `${crop.name} needs ${block.cols} × ${block.rows} empty squares here.`;
  }

  const title = getCropTitle(other);
  if (getCropStatus(other) === "growing" && other.monthOut && other.monthOut <= getThisMonth()) {
    return `${title} is still there. Mark it cleared out first.`;
  }
  return other.monthOut
    ? `${title} is there ${describePeriod(other)}. Change the months to share this square.`
    : `${title} is there with no month out. Change its dates and set one to share this square.`;
}

// A large plant covers several squares. This tries each position that
// includes the tapped square, so tapping near an edge still works.
function findSpotNear(crop, area, col, row) {
  const used = getBlockedSquares(crop, area);
  const block = getBlockSize(crop, area);

  for (let r = row; r > row - block.rows; r--) {
    for (let c = col; c > col - block.cols; c--) {
      if (c >= 0 && r >= 0 && canPlantAt(crop, area, c, r, used)) {
        return { col: c, row: r };
      }
    }
  }
  return null;
}

function fillBed(crop) {
  const area = getOpenBed();
  const grid = getBedGrid(area);
  const block = getBlockSize(crop, area);
  const used = getBlockedSquares(crop, area);
  const spots = [];

  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      if (canPlantAt(crop, area, col, row, used)) {
        spots.push({ col, row });
        // Mark the block as used, so the next one doesn't land on it.
        getBlockSquares(block, col, row).forEach((square) => used.set(square, crop));
      }
    }
  }
  placeSpots(crop, area, spots);
  updateGarden(spots.length > 0 ? `${crop.name} placed in the empty squares.` : `No room for more ${crop.name}.`);
}


// ---------- Adding to My Garden ----------

// Turns a planned crop into starting values for the plant form. You can
// still change anything before saving.
function createPlantFromCrops(crops) {
  const crop = crops[0];
  const area = findCropArea(crop);
  const isSeed = crop.start === "seed";
  return {
    name: crop.name,
    variety: crop.variety,
    datePlanted: getToday(),
    method: isSeed ? "Seed" : "Transplant",
    location: area.name,
    stage: isSeed ? "Seed" : "Seedling",
    notes: `From my plan "${getCurrentPlan().name}": ${describePlanting(crops, area)}.`,
  };
}


// ---------- Crop buttons ----------

// "crops" is a whole group from the lists, or one spot from its timeline.
function handleCropAction(action, crops) {
  const crop = crops[0]; // Everything in a group has the same details.
  const area = findCropArea(crop);

  // These open a pop-up.
  if (action === "plant") return openPlantForm(null, crops);
  if (action === "view") return openPlantDetails(crop.plantId);
  if (action === "link") return openLinkPlant(crops); // See status.js
  if (action === "harvest") return openHarvestForm(crop.plantId, crops.length === 1 ? crop.id : "");
  if (action === "edit") return openCropForm(crops);
  if (action === "remove") return askToDeleteCrops(crops);
  if (action === "move") return startMoving(crop); // See spots.js

  // These change something straight away.
  if (action === "brush") {
    const isBrush = crops.includes(getBrushCrop());
    brushCropId = isBrush ? null : crop.id;
    movingCropId = null;
    if (!isBrush) showCropMonth(crop); // See seasons.js
    renderPlans();
  }
  if (action === "fill") {
    showCropMonth(crop);
    fillBed(crop);
  }
  if (action === "clear") {
    if (crops.includes(getBrushCrop())) brushCropId = crop.id;
    crop.squares = [];
    removeCrops(crops.slice(1), area);
    updateGarden();
  }
  if (action === "more" && crops.length < MAX_CROP_AMOUNT) {
    area.crops.push(createSpotCopy(crop));
    updateGarden();
  }
  if (action === "fewer" && crops.length > 1) {
    removeCrops([crops.at(-1)], area);
    updateGarden();
  }
  if (action === "clearOut") clearOutCrops(crops);
  if (action === "undoClearOut") undoClearOut(crops);
  if (action === "unlink") unlinkPlant(crops);
  focusOn(`[data-crop-action="${action}"][data-crop="${CSS.escape(crop.id)}"]`);
}

function removeCrops(crops, area) {
  area.crops = area.crops.filter((crop) => !crops.includes(crop));
}

function askToDeleteCrops(crops) {
  deletingCrops = crops;
  const count = describeSpotCount(crops, findCropArea(crops[0]));
  document.getElementById("delete-crop-name").textContent =
    `${getCropTitle(crops[0])}${count ? ` (${count})` : ""}`;
  deleteCropDialog.showModal();
}

function deleteCrops() {
  const title = getCropTitle(deletingCrops[0]);
  removeCrops(deletingCrops, getOpenBed());
  deleteCropDialog.close();
  updateGarden(`${title} removed.`);
}


// ---------- Crop form ----------

const OTHER_CROP = "other";

// Pass crops to edit them. To plan a crop for one square, pass that square
// and the month to suggest.
function openCropForm(crops = [], { square = null, month = null } = {}) {
  editingCrops = crops;
  cropFormSquare = square;
  cropForm.reset();
  clearFormErrors(cropForm);
  const area = getOpenBed();
  const fields = cropForm.elements;
  const crop = crops[0];
  showDateFields(crop, month ?? getLaterMonth(getViewMonth(), getThisMonth()));

  if (crop) {
    const isListed = CROPS.some((listed) => listed.name === crop.name);
    fields.cropChoice.value = isListed ? crop.name : OTHER_CROP;
    fields.cropName.value = isListed ? "" : crop.name;
    fields.cropVariety.value = crop.variety;
    fields.cropStart.value = crop.start;
    fields.cropSpacing.value = crop.spacing;
    fields.cropRowSpacing.value = crop.rowSpacing;
  } else {
    fields.cropChoice.value = "Tomato";
    fillSuggestedSpacing();
  }
  showCropFields();

  // Only plots in the ground have rows.
  document.getElementById("crop-row-spacing-field").hidden = area.type !== "ground";
  const count = crop ? describeSpotCount(crops, area) : "";
  document.getElementById("crop-form-title").textContent = crop
    ? `Edit crop${count ? ` (${count})` : ""}` : "Add a crop";
  document.getElementById("crop-form-submit").textContent = crop ? "Save changes" : "Add crop";
  cropFormDialog.showModal();
}

// Plans use rough months. Once a crop is planted or cleared, you can
// correct the real dates instead.
function showDateFields(crop, suggestedMonth) {
  const fields = cropForm.elements;
  const status = crop ? getCropStatus(crop) : "planned";
  const showField = (id, isShown) => { document.getElementById(id).hidden = !isShown; };
  showField("crop-month-in-field", status === "planned");
  showField("crop-planted-field", status !== "planned");
  showField("crop-month-out-field", status !== "finished");
  showField("crop-cleared-field", status === "finished");

  const thisMonth = getThisMonth();
  const lastMonth = addMonths(thisMonth, 36);
  // You can't plan to plant in the past, so start from this month.
  const monthIn = crop?.monthIn ?? suggestedMonth;
  fields.cropMonthIn.innerHTML = createMonthOptions(thisMonth, lastMonth, monthIn);
  fields.cropMonthIn.value = monthIn;
  fields.cropMonthOut.innerHTML = `<option value="">Not sure yet</option>`
    + createMonthOptions(thisMonth, lastMonth, crop?.monthOut);
  fields.cropMonthOut.value = crop?.monthOut ?? "";

  fields.cropPlantedDate.max = getToday();
  fields.cropClearedDate.max = getToday();
  fields.cropPlantedDate.value = (crop && getPlantedDate(crop)) ?? "";
  fields.cropClearedDate.value = crop?.clearedDate ?? "";
}

function fillSuggestedSpacing() {
  const fields = cropForm.elements;
  const listed = CROPS.find((crop) => crop.name === fields.cropChoice.value);
  if (!listed) {
    return; // Your own crop: leave the numbers for you to fill in.
  }
  fields.cropStart.value = listed.start;
  fields.cropSpacing.value = getOpenBed().type === "ground" ? listed.row : listed.bed;
  fields.cropRowSpacing.value = listed.rowGap;
}

function showCropFields() {
  document.getElementById("crop-name-field").hidden = cropForm.elements.cropChoice.value !== OTHER_CROP;
}

function saveCropForm(event) {
  event.preventDefault(); // Stops the browser from reloading the page.

  const area = getOpenBed();
  const fields = cropForm.elements;
  const choice = fields.cropChoice.value;
  const cropFromForm = {
    name: choice === OTHER_CROP ? fields.cropName.value.trim() : choice,
    variety: fields.cropVariety.value.trim(),
    start: fields.cropStart.value,
    spacing: roundQuantity(Number(fields.cropSpacing.value)),
    rowSpacing: roundQuantity(Number(fields.cropRowSpacing.value)),
    ...readDateFields(),
  };

  if (!checkCropForm(cropFromForm, area)) {
    return;
  }
  cropFormDialog.close();
  const title = getCropTitle(cropFromForm);

  if (editingCrops.length > 0) {
    editingCrops.forEach((crop) => {
      Object.assign(crop, cropFromForm);
      if (cropFromForm.plantedDate) setPlantedDate(crop, cropFromForm.plantedDate);
    });
    if (!openSpot) showCropMonth(editingCrops[0]);
    updateGarden(`${title} updated.`);
    return;
  }

  const crop = { id: createId(), ...cropFromForm, amount: 1, squares: [] };
  if (cropFormSquare) {
    crop.squares = [findSpotNear(crop, area, cropFormSquare.col, cropFormSquare.row)];
  } else {
    brushCropId = crop.id;
    showCropMonth(crop);
  }
  area.crops.push(crop);
  updateGarden(`${title} added.`);
}

// Reads only the date fields that are showing. "undefined" means not set.
function readDateFields() {
  const fields = cropForm.elements;
  const status = editingCrops.length > 0 ? getCropStatus(editingCrops[0]) : "planned";
  const monthOut = fields.cropMonthOut.value || undefined;

  if (status === "planned") return { monthIn: fields.cropMonthIn.value, monthOut };
  const plantedDate = fields.cropPlantedDate.value || undefined;
  if (status === "growing") return { plantedDate, monthOut };
  return fields.cropClearedDate.value
    ? { plantedDate, clearedDate: fields.cropClearedDate.value, clearedMonth: undefined }
    : { plantedDate };
}

// Returns true if the form is ready to save. Otherwise it shows what to fix.
function checkCropForm(crop, area) {
  clearFormErrors(cropForm);
  const fields = cropForm.elements;
  const isGoodSpacing = (inches) => inches >= MIN_SPACING && inches <= MAX_SPACING;
  const spacingHelp = `Enter ${MIN_SPACING} to ${MAX_SPACING} inches.`;

  if (!crop.name) {
    showFormError(fields.cropName, "Enter the crop's name, such as Basil.");
  }

  if (!isGoodSpacing(crop.spacing)) {
    showFormError(fields.cropSpacing, spacingHelp);
  } else if (area.type === "raised") {
    checkCropSquares(crop, area);
  }
  checkCropDates(crop);

  if (area.type === "ground" && !isGoodSpacing(crop.rowSpacing)) {
    showFormError(fields.cropRowSpacing, spacingHelp);
  }
  // Your own crop in a raised bed has no row spacing, so use the same number.
  if (area.type !== "ground" && !isGoodSpacing(crop.rowSpacing)) {
    crop.rowSpacing = crop.spacing;
  }
  return !focusFirstError(cropForm);
}

// Checks that the squares still fit, and that nothing else needs them at
// the same time.
function checkCropSquares(crop, area) {
  const fields = cropForm.elements;

  if (cropFormSquare) {
    const { col, row } = cropFormSquare;
    const testCrop = { id: "new", squares: [], ...crop };
    if (!findSpotNear(testCrop, area, col, row)) {
      showFormError(fields.cropMonthIn, describeNoRoom(testCrop, area, col, row));
    }
    return;
  }
  if (editingCrops.length === 0) return;

  // Try the changes on one test crop that has all of the group's squares.
  const testCrop = {
    ...editingCrops[0],
    ...crop,
    squares: editingCrops.flatMap((other) => other.squares),
  };
  if (getCropStatus(testCrop) === "finished") return; // It no longer needs room.

  const clash = findClash(testCrop, { ...area, crops: area.crops.filter((other) => !editingCrops.includes(other)) });
  if (!doSquaresFit(testCrop, area)) {
    showFormError(fields.cropSpacing, "The planted squares won't fit with that spacing. Clear some first.");
  } else if (clash) {
    showFormError(fields.cropMonthOut,
      `${getCropTitle(clash)} has some of the same squares (${describePeriod(clash)}). Change the months, or move one of them.`);
  }
}

function checkCropDates(crop) {
  const fields = cropForm.elements;
  const status = editingCrops.length > 0 ? getCropStatus(editingCrops[0]) : "planned";

  if (status !== "planned") {
    if (!crop.plantedDate && status === "growing") {
      showFormError(fields.cropPlantedDate, "Choose the date it was planted.");
    } else if (crop.plantedDate > getToday()) {
      showFormError(fields.cropPlantedDate, "This date is in the future. Choose today or earlier.");
    }
  }
  if (crop.clearedDate > getToday()) {
    showFormError(fields.cropClearedDate, "This date is in the future. Choose today or earlier.");
  } else if (crop.clearedDate < crop.plantedDate) {
    showFormError(fields.cropClearedDate, "This is before it was planted.");
  }

  const start = crop.monthIn ?? crop.plantedDate?.slice(0, 7);
  if (status !== "finished" && crop.monthOut < start) {
    showFormError(fields.cropMonthOut, `Choose ${formatMonth(start)} or later.`);
  }
}


// ---------- Connecting the buttons ----------

bedView.addEventListener("click", (event) => {
  const square = event.target.closest("[data-square]");
  const cropButton = event.target.closest("[data-crop-action]");
  if (square) {
    const [col, row] = square.dataset.square.split(",").map(Number);
    tapSquare(col, row);
  }
  const row = event.target.closest("[data-row]");
  if (row) openRowTimeline(getOpenBed(), row.dataset.row);
  if (cropButton) {
    handleCropAction(cropButton.dataset.cropAction, getCropGroup(findCrop(cropButton.dataset.crop)));
  }
});

cropForm.addEventListener("submit", saveCropForm);
cropForm.elements.cropChoice.addEventListener("change", () => {
  fillSuggestedSpacing();
  showCropFields();
});
document.getElementById("add-crop").addEventListener("click", () => openCropForm());
document.getElementById("close-bed").addEventListener("click", closeBed);
document.getElementById("confirm-delete-crop").addEventListener("click", deleteCrops);

cropForm.elements.cropChoice.innerHTML = CROPS
  .map((crop) => `<option>${crop.name}</option>`)
  .join("") + `<option value="${OTHER_CROP}">Something else…</option>`;
cropForm.elements.cropStart.innerHTML = createOptions(CROP_STARTS);
