// ==========================================================
// beds.js: open one bed and plan what grows in it.
//
// Each bed keeps a list called "crops". How a crop is stored depends on
// the type of bed:
//   Raised bed:      squares = where it is planted
//   In-ground plot:  amount  = how many rows
//   Container:       amount  = how many plants
// The spacing math lives in crops.js.
// ==========================================================

// Very large beds would need thousands of buttons and slow the page down.
const MAX_BED_SQUARES = 1500;

// What you are looking at right now. These aren't saved.
let openBedId = null; // null means the garden map is showing
let brushCropId = null; // The crop you plant when you tap a square

let editingCropId = null; // null means the form is adding a new crop
let deletingCropId = null;

const bedView = document.getElementById("bed-view");
const bedDiagram = document.getElementById("bed-diagram");
const cropFormDialog = document.getElementById("crop-form-dialog");
const cropForm = document.getElementById("crop-form");
const deleteCropDialog = document.getElementById("delete-crop-dialog");

function getOpenBed() {
  return findArea(openBedId);
}

function findCrop(cropId) {
  return getOpenBed()?.crops.find((crop) => crop.id === cropId);
}

function openBed(areaId) {
  openBedId = areaId;
  brushCropId = getOpenBed().crops[0]?.id ?? null;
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

  document.getElementById("crop-list").innerHTML = area.crops
    .map((crop) => createCropItem(crop, area))
    .join("");
}

function describeBedHint(area) {
  if (area.crops.length === 0) {
    return "Choose Add Crop to start planning this space.";
  }
  if (area.type === "raised") {
    const leftover = area.width % 1 > 0 || area.length % 1 > 0
      ? " Only whole 1 foot squares are shown." : "";
    const brush = findCrop(brushCropId);
    return brush
      ? `Tap an empty square to plant ${getCropTitle(brush)}. Tap a planted square to clear it.${leftover}`
      : `Choose a crop from the list, then tap squares to plant it.${leftover}`;
  }
  if (area.type === "ground") {
    return `Rows run along the longer side, ${getRowLength(area)} ft. `
      + `Using ${getRowsWidth(area)} of ${Math.min(area.width, area.length)} ft across.`;
  }
  return "Use + and − to set the number of plants.";
}

// Each crop gets a color by its place in the list. See .crop-color-0 to
// .crop-color-7 in styles.css. After eight crops the colors repeat.
function getCropColor(crop, area) {
  return `crop-color-${area.crops.indexOf(crop) % 8}`;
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
  const planted = area.crops.flatMap((crop) => {
    const block = getBlockSize(crop, area);
    const count = getPlantsPerBlock(crop);
    return crop.squares.map(({ col, row }) => `
      <button type="button" class="square ${getCropColor(crop, area)}" data-square="${col},${row}"
        style="${place(col, row, block.cols, block.rows)}"
        aria-label="${escapeHtml(getCropTitle(crop))}, ${count} per spot, column ${col + 1}, row ${row + 1}. Clear.">
        <span>${escapeHtml(crop.name)}<br>×${count}</span>
      </button>`);
  });

  // ...then a button for every square that is still empty.
  const used = getUsedSquares(area) ?? new Set();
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

  const stripes = area.crops.flatMap((crop) => {
    const thickness = (crop.rowSpacing / 12 / scale) * 100;
    const dotGap = 100 / getPlantsPerRow(crop, area);
    return Array.from({ length: crop.amount }, () => `
      <div class="row-stripe ${getCropColor(crop, area)}"
        style="flex-basis: ${thickness}%; --dot-gap: ${dotGap}%">
        <span>${escapeHtml(crop.name)}</span>
      </div>`);
  });

  return `<div class="row-plot ${isWide ? "is-wide" : "is-tall"}" role="img"
    aria-label="${escapeHtml(describeCrops(area) || "Empty plot")}"
    style="--shape: ${area.width / area.length}">${stripes.join("")}</div>`;
}

function createPot(area) {
  const crops = area.crops.map((crop) =>
    `<p class="${getCropColor(crop, area)}">${escapeHtml(crop.name)} ×${crop.amount}</p>`
  );
  return `<div class="pot">${crops.join("") || "<p>Empty</p>"}</div>`;
}

// "12 plants, 18 in apart, rows 36 in apart"
function describePlanting(crop, area) {
  const plantCount = countPlants(crop, area);
  const rows = area.type === "ground" ? `, rows ${crop.rowSpacing} in apart` : "";
  return `${plantCount} plant${plantCount === 1 ? "" : "s"}, ${crop.spacing} in apart${rows}`;
}

function createCropItem(crop, area) {
  const title = escapeHtml(getCropTitle(crop));
  const id = escapeHtml(crop.id);
  const plantCount = countPlants(crop, area);
  const button = (action, label, description, style = "button-quiet") =>
    `<button type="button" class="button ${style}" data-crop-action="${action}" data-crop="${id}"
      aria-label="${description} ${title}">${label}</button>`;

  let controls;
  if (area.type === "raised") {
    const isBrush = crop.id === brushCropId;
    controls = `
      <button type="button" class="button ${isBrush ? "button-primary" : "button-outline"}"
        data-crop-action="brush" data-crop="${id}" aria-pressed="${isBrush}"
        aria-label="Plant ${title}">${isBrush ? "Planting" : "Plant this"}</button>
      ${button("fill", "Fill bed", "Fill the bed with")}
      ${button("clear", "Clear", "Clear every square of")}`;
  } else {
    const unit = area.type === "ground" ? "row" : "plant";
    controls = `
      ${button("fewer", "−", `One ${unit} fewer of`, "button-outline button-small")}
      <span class="crop-amount">${crop.amount} ${unit}${crop.amount === 1 ? "" : "s"}</span>
      ${button("more", "+", `One ${unit} more of`, "button-outline button-small")}`;
  }

  // A crop is linked to My Garden once you have planted it. If that plant
  // is deleted later, findPlant finds nothing and the first button returns.
  let gardenButton = "";
  if (findPlant(crop.plantId)) {
    gardenButton = button("view", "✓ In My Garden", "View in My Garden:");
  } else if (plantCount > 0) {
    gardenButton = button("plant", "Add to My Garden", "Add to My Garden:", "button-outline");
  }

  return `
    <li>
      <div class="crop-heading">
        <span class="crop-swatch ${getCropColor(crop, area)}"></span>
        <div>
          <strong>${title}</strong>
          <p>${describePlanting(crop, area)}</p>
        </div>
      </div>
      <div class="crop-controls">${controls}</div>
      <div class="crop-controls">
        ${gardenButton}
        ${button("edit", "Edit", "Edit")}
        ${button("remove", "Remove", "Remove", "button-quiet button-danger-text")}
      </div>
    </li>`;
}

// The list under the garden map: everything you need for the whole plan.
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


// ---------- Planting squares ----------

function tapSquare(col, row) {
  const area = getOpenBed();

  // Tapping something planted clears it.
  const plantedCrop = area.crops.find((crop) =>
    crop.squares.some((square) => square.col === col && square.row === row)
  );
  if (plantedCrop) {
    plantedCrop.squares = plantedCrop.squares.filter((square) =>
      square.col !== col || square.row !== row
    );
    updateGarden();
    focusOn(`[data-square="${col},${row}"]`);
    return;
  }

  const crop = findCrop(brushCropId);
  if (!crop) {
    showMessage(area.crops.length === 0 ? "Add a crop first." : "Choose a crop from the list first.");
    return;
  }

  const spot = findSpotNear(crop, area, col, row);
  if (!spot) {
    const block = getBlockSize(crop, area);
    showMessage(`${crop.name} needs ${block.cols} × ${block.rows} empty squares here.`);
    return;
  }
  crop.squares.push(spot);
  updateGarden();
  focusOn(`[data-square="${spot.col},${spot.row}"]`);
}

// A large plant covers several squares. This tries each position that
// includes the tapped square, so tapping near an edge still works.
function findSpotNear(crop, area, col, row) {
  const used = getUsedSquares(area) ?? new Set();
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
  const used = getUsedSquares(area) ?? new Set();
  let added = 0;

  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      if (canPlantAt(crop, area, col, row, used)) {
        crop.squares.push({ col, row });
        added += 1;
        // Mark the block as used, so the next one doesn't land on it.
        for (let c = col; c < col + block.cols; c++) {
          for (let r = row; r < row + block.rows; r++) {
            used.add(`${c},${r}`);
          }
        }
      }
    }
  }
  updateGarden(added > 0 ? `${crop.name} planted in the empty squares.` : `No room for more ${crop.name}.`);
}


// ---------- Adding to My Garden ----------

// Turns a planned crop into starting values for the plant form. You can
// still change anything before saving.
function createPlantFromCrop(crop) {
  const isSeed = crop.start === "seed";
  return {
    name: crop.name,
    variety: crop.variety,
    datePlanted: getToday(),
    method: isSeed ? "Seed" : "Transplant",
    location: getOpenBed().name,
    stage: isSeed ? "Seed" : "Seedling",
    notes: `From my plan "${getCurrentPlan().name}": ${describePlanting(crop, getOpenBed())}.`,
  };
}


// ---------- Crop buttons ----------

function handleCropAction(action, cropId) {
  const crop = findCrop(cropId);

  if (action === "brush") {
    brushCropId = cropId;
    renderPlans();
  }
  if (action === "fill") fillBed(crop);
  if (action === "clear") {
    crop.squares = [];
    updateGarden();
  }
  if (action === "more" || action === "fewer") {
    const change = action === "more" ? 1 : -1;
    crop.amount = Math.max(1, Math.min(MAX_CROP_AMOUNT, crop.amount + change));
    updateGarden();
  }
  if (action === "plant") {
    openPlantForm(null, crop);
    return;
  }
  if (action === "view") {
    openPlantDetails(crop.plantId);
    return;
  }
  if (action === "edit") {
    openCropForm(cropId);
    return;
  }
  if (action === "remove") {
    deletingCropId = cropId;
    document.getElementById("delete-crop-name").textContent = getCropTitle(crop);
    deleteCropDialog.showModal();
    return;
  }
  focusOn(`[data-crop-action="${action}"][data-crop="${cropId}"]`);
}

function deleteCrop() {
  const area = getOpenBed();
  const title = getCropTitle(findCrop(deletingCropId));
  area.crops = area.crops.filter((crop) => crop.id !== deletingCropId);
  if (brushCropId === deletingCropId) {
    brushCropId = area.crops[0]?.id ?? null;
  }
  deleteCropDialog.close();
  updateGarden(`${title} removed.`);
}


// ---------- Crop form ----------

const OTHER_CROP = "other";

function openCropForm(cropId = null) {
  editingCropId = cropId;
  cropForm.reset();
  clearFormErrors(cropForm);
  const area = getOpenBed();
  const fields = cropForm.elements;

  if (cropId) {
    const crop = findCrop(cropId);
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
  document.getElementById("crop-form-title").textContent = cropId ? "Edit crop" : "Add a crop";
  document.getElementById("crop-form-submit").textContent = cropId ? "Save changes" : "Add crop";
  cropFormDialog.showModal();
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
  };

  if (!checkCropForm(cropFromForm, area)) {
    return;
  }
  cropFormDialog.close();

  if (editingCropId) {
    Object.assign(findCrop(editingCropId), cropFromForm);
    updateGarden(`${getCropTitle(cropFromForm)} updated.`);
  } else {
    const crop = { id: createId(), ...cropFromForm, amount: 1, squares: [] };
    area.crops.push(crop);
    brushCropId = crop.id;
    updateGarden(`${getCropTitle(crop)} added.`);
  }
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
  } else if (editingCropId && area.type === "raised") {
    // Wider spacing can make plants need more squares. Try it on a copy of
    // the bed first, and only accept it if everything still fits.
    const testBed = {
      ...area,
      crops: area.crops.map((other) => (other.id === editingCropId ? { ...other, ...crop } : other)),
    };
    if (getUsedSquares(testBed) === null) {
      showFormError(fields.cropSpacing, "The planted squares won't fit with that spacing. Clear some first.");
    }
  }

  if (area.type === "ground" && !isGoodSpacing(crop.rowSpacing)) {
    showFormError(fields.cropRowSpacing, spacingHelp);
  }
  // Your own crop in a raised bed has no row spacing, so use the same number.
  if (area.type !== "ground" && !isGoodSpacing(crop.rowSpacing)) {
    crop.rowSpacing = crop.spacing;
  }
  return !focusFirstError(cropForm);
}


// ---------- Connecting the buttons ----------

bedView.addEventListener("click", (event) => {
  const square = event.target.closest("[data-square]");
  const cropButton = event.target.closest("[data-crop-action]");
  if (square) {
    const [col, row] = square.dataset.square.split(",").map(Number);
    tapSquare(col, row);
  }
  if (cropButton) handleCropAction(cropButton.dataset.cropAction, cropButton.dataset.crop);
});

cropForm.addEventListener("submit", saveCropForm);
cropForm.elements.cropChoice.addEventListener("change", () => {
  fillSuggestedSpacing();
  showCropFields();
});
document.getElementById("add-crop").addEventListener("click", () => openCropForm());
document.getElementById("close-bed").addEventListener("click", closeBed);
document.getElementById("confirm-delete-crop").addEventListener("click", deleteCrop);

cropForm.elements.cropChoice.innerHTML = CROPS
  .map((crop) => `<option>${crop.name}</option>`)
  .join("") + `<option value="${OTHER_CROP}">Something else…</option>`;
cropForm.elements.cropStart.innerHTML = createOptions(CROP_STARTS);
