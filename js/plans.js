// ==========================================================
// plans.js: design a garden from above.
//
// A plan is a rectangle of ground, measured in feet. It holds "areas":
// raised beds, in-ground plots, containers and other spaces.
//
// Each area remembers its size, and its position as x and y:
//   x = feet from the left edge of the garden
//   y = feet from the top edge of the garden
// ==========================================================

// The width and length here are the starting sizes in the form.
// "growing" areas count toward your growing space. Other spaces don't.
const AREA_TYPES = [
  { value: "raised", label: "Raised bed", width: 4, length: 8, growing: true },
  { value: "ground", label: "In-ground plot", width: 10, length: 10, growing: true },
  { value: "container", label: "Container", width: 1.5, length: 1.5, growing: true },
  { value: "other", label: "Other space", width: 3, length: 3, growing: false },
];

const AREA_STATUSES = [
  { value: "have", label: "I have this" },
  { value: "want", label: "I want this" },
];

const MAX_PLAN_FEET = 200;
const MIN_AREA_FEET = 0.5;
const MOVE_STEP = 0.5; // Areas move in half-foot steps, so they line up easily.

// Every plan. app.js fills this when the app opens.
let plans = [];

// What you are looking at right now. These aren't saved.
let currentPlanId = null;
let selectedAreaId = null;

// Remembers what a pop-up is working on. For areas, null means a new one.
let planFormMode = "add"; // "add", "edit" or "copy"
let editingAreaId = null;

const planPicker = document.getElementById("plan-picker");
const planMap = document.getElementById("plan-map");
const planFormDialog = document.getElementById("plan-form-dialog");
const planForm = document.getElementById("plan-form");
const areaFormDialog = document.getElementById("area-form-dialog");
const areaForm = document.getElementById("area-form");
const deletePlanDialog = document.getElementById("delete-plan-dialog");
const deleteAreaDialog = document.getElementById("delete-area-dialog");


// ---------- Finding things ----------

function getCurrentPlan() {
  return plans.find((plan) => plan.id === currentPlanId);
}

function findArea(areaId) {
  return getCurrentPlan()?.areas.find((area) => area.id === areaId);
}

function getAreaType(area) {
  return AREA_TYPES.find((type) => type.value === area.type);
}


// ---------- Measuring ----------

// "4 × 8 ft", or "1.5 ft across" for round containers.
function describeSize(area) {
  return area.type === "container"
    ? `${area.width} ft across`
    : `${area.width} × ${area.length} ft`;
}

function getSquareFeet(area) {
  if (area.type === "container") {
    return Math.PI * (area.width / 2) ** 2; // The area of a circle
  }
  return area.width * area.length;
}

// Two rectangles overlap unless one is completely to the side of, above or
// below the other. "gap" asks for extra empty space between them.
function areOverlapping(a, b, gap = 0) {
  return a.x < b.x + b.width + gap
    && b.x < a.x + a.width + gap
    && a.y < b.y + b.length + gap
    && b.y < a.y + a.length + gap;
}

// Finds growing areas in the way of this one. "Other" spaces don't count,
// because a pot sitting on a patio is fine.
function findOverlaps(area, plan) {
  if (!getAreaType(area).growing) {
    return [];
  }
  return plan.areas.filter((other) =>
    other.id !== area.id && getAreaType(other).growing && areOverlapping(area, other)
  );
}

// Keeps a position inside the garden.
function keepInside(position, size, gardenSize) {
  return roundQuantity(Math.max(0, Math.min(position, gardenSize - size)));
}

// Finds an empty spot for a new area, looking left to right, top to bottom.
// It tries to leave a 1 foot path first, then looks for any space at all.
function findEmptySpot(area, plan) {
  for (const gap of [1, 0]) {
    for (let y = 0; y + area.length <= plan.length; y += MOVE_STEP) {
      for (let x = 0; x + area.width <= plan.width; x += MOVE_STEP) {
        const spot = { ...area, x, y };
        if (!plan.areas.some((other) => areOverlapping(spot, other, gap))) {
          return { x, y };
        }
      }
    }
  }
  return { x: 0, y: 0 }; // The garden is full. The app will point out the overlap.
}


// ---------- Drawing the screen ----------

function renderPlans() {
  // If no plan is open, or it was deleted, open the newest one.
  if (!getCurrentPlan()) {
    currentPlanId = plans.length > 0 ? plans[plans.length - 1].id : null;
  }
  const plan = getCurrentPlan();

  // Show one of three things: the empty message, one bed, or the garden.
  const bed = plan ? getOpenBed() : undefined;
  document.getElementById("plans-empty").hidden = Boolean(plan);
  document.getElementById("bed-view").hidden = !bed;
  document.getElementById("plan-view").hidden = !plan || Boolean(bed);
  document.getElementById("month-bar").hidden = !plan;
  if (!plan) {
    return;
  }
  renderMonthBar(plan); // See seasons.js
  if (bed) {
    renderBed(bed); // See beds.js
    return;
  }

  planPicker.innerHTML = plans
    .map((plan) => `<option value="${escapeHtml(plan.id)}">${escapeHtml(plan.name)}</option>`)
    .join("");
  planPicker.value = currentPlanId;

  document.getElementById("plan-summary").textContent = describePlan(plan);
  drawPlanMap(planMap, plan);
  renderAreaPanel(plan);
  renderAreaList(plan);
  renderStatusLists(plan); // See status.js
  renderShoppingList(plan); // See beds.js
}

// "20 × 30 ft garden. Growing space: 64 sq ft now, 32 sq ft wanted."
function describePlan(plan) {
  const addUp = (status) => Math.round(
    plan.areas
      .filter((area) => area.status === status && getAreaType(area).growing)
      .reduce((total, area) => total + getSquareFeet(area), 0)
  );
  return `${plan.width} × ${plan.length} ft garden. `
    + `Growing space: ${addUp("have")} sq ft now, ${addUp("want")} sq ft wanted.`;
}

// Printing uses this too, to draw the map on paper (see print.js).
function drawPlanMap(planMap, plan) {
  // CSS uses these two numbers to draw the grid and keep the right shape.
  planMap.style.setProperty("--garden-width", plan.width);
  planMap.style.setProperty("--garden-length", plan.length);

  // Draw big areas first, so small ones on top can still be tapped.
  planMap.innerHTML = [...plan.areas]
    .sort((a, b) => getSquareFeet(b) - getSquareFeet(a))
    .map((area) => createMapArea(area, plan))
    .join("");
}

// Positions and sizes are percentages of the garden, so the map stays to
// scale on any screen.
function createMapArea(area, plan) {
  const classes = ["map-area", `is-${area.type}`, `is-${area.status}`];
  if (area.id === selectedAreaId) classes.push("is-selected");
  if (findOverlaps(area, plan).length > 0) classes.push("is-overlapping");

  // Growing areas are colored by what is planted in them (see status.js).
  let statusLabel = "";
  let cropNames = "";
  if (getAreaType(area).growing) {
    const bedStatus = getBedStatus(area);
    classes.push(`bed-${bedStatus}`);
    statusLabel = BED_STATUSES[bedStatus];
    cropNames = [...new Set(getCropsInMonth(area).map((crop) => crop.name))].join(", ");
  }

  const percent = (feet, total) => `${(feet / total) * 100}%`;
  const label = `${area.name}, ${getAreaType(area).label}, ${describeSize(area)}, `
    + (statusLabel ? `${statusLabel}, ` : "")
    + `${area.x} ft from the left, ${area.y} ft from the top`;

  return `
    <button type="button" class="${classes.join(" ")}" data-area="${escapeHtml(area.id)}"
      aria-label="${escapeHtml(label)}" aria-pressed="${area.id === selectedAreaId}"
      style="left: ${percent(area.x, plan.width)}; top: ${percent(area.y, plan.length)};
        width: ${percent(area.width, plan.width)}; height: ${percent(area.length, plan.length)}">
      <span>${escapeHtml(area.name)}
        ${statusLabel ? `<small class="map-status">${statusLabel}</small>` : ""}
        ${cropNames ? `<small>${escapeHtml(cropNames)}</small>` : ""}
      </span>
    </button>`;
}

// The panel of buttons for the selected area.
function renderAreaPanel(plan) {
  const panel = document.getElementById("area-panel");
  const area = findArea(selectedAreaId);

  if (!area) {
    panel.innerHTML = plan.areas.length === 0
      ? "<p>This garden is empty. Choose Add Bed or Space to begin.</p>"
      : "<p>Tap a bed or space to move or change it.</p>";
    return;
  }

  const status = AREA_STATUSES.find((status) => status.value === area.status).label;
  const overlaps = findOverlaps(area, plan).map((other) => escapeHtml(other.name));
  const warning = overlaps.length > 0
    ? `<p class="field-error">Overlaps with ${overlaps.join(", ")}.</p>`
    : "";
  const notes = area.notes ? `<p class="full-notes">${escapeHtml(area.notes)}</p>` : "";
  const crowding = getCrowdingWarning(area);
  const crops = getAreaType(area).growing
    ? `${describeCropsByStatus(area)}
       <button type="button" class="button button-primary" data-area-action="crops">Plan crops</button>`
    : "";
  const actionButton = (action, label, style = "button-quiet") =>
    `<button type="button" class="button ${style}" data-area-action="${action}">${label}</button>`;
  const moveButton = (direction, arrow) =>
    `<button type="button" class="button button-outline move-${direction}"
      data-area-action="${direction}" aria-label="Move ${direction}">${arrow}</button>`;

  panel.innerHTML = `
    <h2>${escapeHtml(area.name)}</h2>
    <p class="plant-variety">${getAreaType(area).label}, ${describeSize(area)}. ${status}.</p>
    ${warning}
    ${crowding ? `<p class="field-error">${crowding}</p>` : ""}
    ${notes}
    ${crops}
    <p>Drag it on the map, or use the arrows to move it half a foot.</p>
    <div class="move-buttons">
      ${moveButton("up", "↑")}
      ${moveButton("left", "←")}
      ${moveButton("right", "→")}
      ${moveButton("down", "↓")}
    </div>
    <div class="area-actions">
      ${actionButton("edit", "Edit")}
      ${area.type === "container" ? "" : actionButton("turn", "Turn")}
      ${actionButton("copy", "Copy")}
      ${actionButton("delete", "Delete", "button-quiet button-danger-text")}
    </div>`;
}

// One line for each group, such as "Growing: Tomato ×2, Mar 2027 to Jul 2027".
// Cleared crops are listed when you open the bed.
function describeCropsByStatus(area) {
  const lines = groupCrops(getActiveCrops(area)).map((crops) => `
    <p><strong>${CROP_STATUSES[getCropStatus(crops[0])]}:</strong>
      ${escapeHtml(describeCrops(area, crops))}, ${describePeriod(crops[0])}</p>`);
  return lines.join("") || "<p>Nothing growing or planned.</p>";
}

// A plain list of areas. It helps when something is too small to tap.
function renderAreaList(plan) {
  document.getElementById("area-list-section").hidden = plan.areas.length === 0;
  document.getElementById("area-list").innerHTML = plan.areas.map((area) => `
    <li>
      <button type="button" class="button button-quiet" data-area="${escapeHtml(area.id)}">
        <strong>${escapeHtml(area.name)}</strong>
        <span>${describeSize(area)}${area.status === "want" ? ", wanted" : ""}
          ${getAreaType(area).growing ? `<br>${BED_STATUSES[getBedStatus(area)]}` : ""}</span>
      </button>
    </li>`).join("");
}


// ---------- Selecting and moving ----------

// Redrawing replaces the buttons, so this puts the keyboard focus back.
function focusOn(selector) {
  document.querySelector(selector)?.focus({ preventScroll: true });
}

function selectArea(areaId) {
  selectedAreaId = areaId;
  renderPlans();
  focusOn("#plan-map .is-selected");
}

// Moves the selected area. For example, moveSelectedArea(0.5, 0) goes right.
function moveSelectedArea(rightFeet, downFeet) {
  const plan = getCurrentPlan();
  const area = findArea(selectedAreaId);
  area.x = keepInside(area.x + rightFeet, area.width, plan.width);
  area.y = keepInside(area.y + downFeet, area.length, plan.length);
  updateGarden();
}

const MOVES = {
  left: [-MOVE_STEP, 0],
  right: [MOVE_STEP, 0],
  up: [0, -MOVE_STEP],
  down: [0, MOVE_STEP],
};

// Dragging has three parts: press down, move, and let go.
// "Pointer" events cover a mouse, a finger and a pen.
let drag = null;

function startDrag(event) {
  const element = event.target.closest("[data-area]");
  // On touch screens you must tap an area before dragging it. Otherwise
  // scrolling the page could move your beds by accident.
  const canDrag = element
    && event.button === 0
    && (event.pointerType === "mouse" || element.dataset.area === selectedAreaId);
  if (!canDrag) {
    return;
  }

  const area = findArea(element.dataset.area);
  drag = {
    element,
    area,
    startX: event.clientX,
    startY: event.clientY,
    pixelsPerFoot: planMap.clientWidth / getCurrentPlan().width,
    x: area.x,
    y: area.y,
  };
  element.setPointerCapture(event.pointerId); // Keep following outside the map.
}

function continueDrag(event) {
  if (!drag) {
    return;
  }
  const plan = getCurrentPlan();
  // Turn the distance in pixels into feet, rounded to the nearest step.
  const toSteps = (pixels) => Math.round(pixels / drag.pixelsPerFoot / MOVE_STEP) * MOVE_STEP;

  drag.x = keepInside(drag.area.x + toSteps(event.clientX - drag.startX), drag.area.width, plan.width);
  drag.y = keepInside(drag.area.y + toSteps(event.clientY - drag.startY), drag.area.length, plan.length);
  drag.element.style.left = `${(drag.x / plan.width) * 100}%`;
  drag.element.style.top = `${(drag.y / plan.length) * 100}%`;
}

function finishDrag() {
  if (!drag) {
    return;
  }
  const { area, x, y } = drag;
  drag = null;

  // If it didn't move, this was only a click, which selects it instead.
  if (x !== area.x || y !== area.y) {
    area.x = x;
    area.y = y;
    selectedAreaId = area.id;
    updateGarden();
    focusOn("#plan-map .is-selected");
  }
}

// The phone took over the touch, for example to scroll. Put the area back.
function cancelDrag() {
  drag = null;
  renderPlans();
}


// ---------- Changing an area ----------

function handleAreaAction(action) {
  if (action in MOVES) {
    moveSelectedArea(...MOVES[action]);
    focusOn(`[data-area-action="${action}"]`);
  }
  if (action === "crops") openBed(selectedAreaId);
  if (action === "edit") openAreaForm(selectedAreaId);
  if (action === "turn") turnSelectedArea();
  if (action === "copy") copySelectedArea();
  if (action === "delete") askToDeleteArea();
}

// Swaps width and length, so a 4 × 8 bed becomes 8 × 4.
function turnSelectedArea() {
  const plan = getCurrentPlan();
  const area = findArea(selectedAreaId);

  if (area.length > plan.width || area.width > plan.length) {
    showMessage(`${area.name} is too long to turn in this garden.`);
    return;
  }

  [area.width, area.length] = [area.length, area.width];
  // Turn the planted squares too, by swapping columns and rows.
  area.crops.forEach((crop) => {
    crop.squares = crop.squares.map(({ col, row }) => ({ col: row, row: col }));
  });
  area.x = keepInside(area.x, area.width, plan.width);
  area.y = keepInside(area.y, area.length, plan.length);
  updateGarden();
  focusOn('[data-area-action="turn"]');
}

// Makes a separate copy of an area and its crops, with new ids.
function cloneArea(original) {
  // structuredClone copies the crops too. With { ...original }, both beds
  // would share one list, and changing one would change the other.
  const copy = structuredClone(original);
  copy.id = createId();
  // History belongs to the real bed, so leave out what was cleared.
  copy.crops = copy.crops.filter((crop) => getCropStatus(crop) !== "finished");
  copy.crops.forEach((crop) => {
    crop.id = createId();
    delete crop.plantId; // The copy hasn't been planted yet.
    delete crop.plantedDate;
  });
  return copy;
}

function copySelectedArea() {
  const plan = getCurrentPlan();
  const original = findArea(selectedAreaId);
  const copy = cloneArea(original);
  copy.name = createAreaName(original.type, plan);
  Object.assign(copy, findEmptySpot(copy, plan));

  plan.areas.push(copy);
  selectedAreaId = copy.id;
  updateGarden(`${copy.name} added.`);
  focusOn("#plan-map .is-selected");
}

// Makes a name that isn't taken yet, such as "Raised bed 2".
function createAreaName(typeValue, plan) {
  const label = AREA_TYPES.find((type) => type.value === typeValue).label;
  let number = 1;
  while (plan.areas.some((area) => area.name === `${label} ${number}`)) {
    number += 1;
  }
  return `${label} ${number}`;
}

function askToDeleteArea() {
  document.getElementById("delete-area-name").textContent = findArea(selectedAreaId).name;
  deleteAreaDialog.showModal();
}

function deleteArea() {
  const plan = getCurrentPlan();
  const name = findArea(selectedAreaId).name;
  plan.areas = plan.areas.filter((area) => area.id !== selectedAreaId);
  selectedAreaId = null;
  deleteAreaDialog.close();
  updateGarden(`${name} deleted.`);
}


// ---------- Bed and space form ----------

function openAreaForm(areaId = null) {
  editingAreaId = areaId;
  areaForm.reset();
  document.getElementById("area-added").textContent = "";
  // "Add another" only makes sense for new beds.
  document.getElementById("area-form-another").hidden = areaId !== null;
  clearFormErrors(areaForm);
  const fields = areaForm.elements;

  if (areaId) {
    const area = findArea(areaId);
    fields.areaType.value = area.type;
    fields.areaStatus.value = area.status;
    fields.areaName.value = area.name;
    fields.areaWidth.value = area.width;
    fields.areaLength.value = area.length;
    fields.areaNotes.value = area.notes;
  } else {
    fillStartingSize();
  }
  showSizeFields();

  document.getElementById("area-form-title").textContent = areaId ? "Edit bed or space" : "Add a bed or space";
  document.getElementById("area-form-submit").textContent = areaId ? "Save changes" : "Add to garden";
  areaFormDialog.showModal();
}

function fillStartingSize() {
  const fields = areaForm.elements;
  const type = AREA_TYPES.find((type) => type.value === fields.areaType.value);
  fields.areaWidth.value = type.width;
  fields.areaLength.value = type.length;
}

// Containers are round, so they need only one measurement.
function showSizeFields() {
  const isContainer = areaForm.elements.areaType.value === "container";
  document.getElementById("area-length-field").hidden = isContainer;
  document.getElementById("area-width-label").textContent =
    isContainer ? "Distance across (feet)" : "Width, left to right (feet)";
}

function saveAreaForm(event) {
  event.preventDefault(); // Stops the browser from reloading the page.

  const plan = getCurrentPlan();
  const fields = areaForm.elements;
  const type = fields.areaType.value;
  const width = roundQuantity(Number(fields.areaWidth.value));

  const areaFromForm = {
    type,
    status: fields.areaStatus.value,
    name: fields.areaName.value.trim() || createAreaName(type, plan),
    width,
    length: type === "container" ? width : roundQuantity(Number(fields.areaLength.value)),
    notes: fields.areaNotes.value.trim(),
  };

  if (!checkAreaForm(areaFromForm, plan)) {
    return;
  }

  // event.submitter is the button that was used to send the form.
  const isAddingAnother = event.submitter?.id === "area-form-another";
  if (!isAddingAnother) {
    areaFormDialog.close();
  }

  if (editingAreaId) {
    const area = findArea(editingAreaId);
    Object.assign(area, areaFromForm);
    // A bigger area might now stick out, so move it back inside.
    area.x = keepInside(area.x, area.width, plan.width);
    area.y = keepInside(area.y, area.length, plan.length);
    updateGarden(`${area.name} updated.`);
  } else {
    const area = { id: createId(), ...areaFromForm, ...findEmptySpot(areaFromForm, plan), crops: [] };
    plan.areas.push(area);
    selectedAreaId = area.id;
    updateGarden(`${area.name} added.`);

    if (isAddingAnother) {
      prepareNextArea(area);
    }
  }
}

// Gets the form ready for the next bed. The type, status and size stay as
// they were, because the next bed is often similar.
function prepareNextArea(addedArea) {
  const fields = areaForm.elements;
  fields.areaName.value = "";
  fields.areaNotes.value = "";
  document.getElementById("area-added").textContent =
    `${addedArea.name} added (${describeSize(addedArea)}). Enter the next one.`;
  fields.areaWidth.focus();
  fields.areaWidth.select(); // Typing now replaces the old number.
}

// Returns true if the form is ready to save. Otherwise it shows what to fix.
function checkAreaForm(area, plan) {
  clearFormErrors(areaForm);
  const fields = areaForm.elements;

  // A container has one box for both directions, so it must fit the
  // shorter side of the garden.
  const widthLimit = area.type === "container" ? Math.min(plan.width, plan.length) : plan.width;

  if (area.width < MIN_AREA_FEET || area.width > widthLimit) {
    showFormError(fields.areaWidth, `Enter ${MIN_AREA_FEET} to ${widthLimit} feet, to fit your garden.`);
  }
  if (area.type !== "container" && (area.length < MIN_AREA_FEET || area.length > plan.length)) {
    showFormError(fields.areaLength, `Enter ${MIN_AREA_FEET} to ${plan.length} feet, to fit your garden.`);
  }

  // Don't let a change lose crops you have already planned.
  const crops = editingAreaId ? findArea(editingAreaId).crops : [];
  if (crops.length > 0) {
    if (area.type !== findArea(editingAreaId).type) {
      showFormError(fields.areaType, "Remove its crops before changing the type.");
    } else if (area.type === "raised"
      && crops.some((crop) => getCropStatus(crop) !== "finished" && !doSquaresFit(crop, area))) {
      showFormError(fields.areaWidth, "Some planted squares would be cut off. Clear them first.");
    }
  }
  return !focusFirstError(areaForm);
}


// ---------- Plan form ----------

// One form does three jobs: add, edit and copy.
function openPlanForm(mode) {
  planFormMode = mode;
  planForm.reset();
  clearFormErrors(planForm);

  if (mode !== "add") {
    const plan = getCurrentPlan();
    planForm.elements.planName.value = mode === "copy" ? suggestCopyName(plan.name) : plan.name;
    planForm.elements.planWidth.value = plan.width;
    planForm.elements.planLength.value = plan.length;
  }

  const titles = { add: "Create a garden plan", edit: "Edit plan", copy: "Copy this plan" };
  const buttons = { add: "Create plan", edit: "Save changes", copy: "Create copy" };
  document.getElementById("plan-form-title").textContent = titles[mode];
  document.getElementById("plan-form-submit").textContent = buttons[mode];
  document.getElementById("copy-choice-field").hidden = mode !== "copy";
  planFormDialog.showModal();
}

// "Backyard 2027" becomes "Backyard 2028". Without a year, add "copy".
function suggestCopyName(name) {
  const nextYear = name.replace(/\b20\d\d\b/, (year) => Number(year) + 1);
  return nextYear !== name ? nextYear : `${name} copy`;
}

function savePlanForm(event) {
  event.preventDefault(); // Stops the browser from reloading the page.

  const fields = planForm.elements;
  const planFromForm = {
    name: fields.planName.value.trim(),
    width: roundQuantity(Number(fields.planWidth.value)),
    length: roundQuantity(Number(fields.planLength.value)),
  };

  if (!checkPlanForm(planFromForm)) {
    return;
  }
  planFormDialog.close();

  if (planFormMode === "edit") {
    Object.assign(getCurrentPlan(), planFromForm);
    updateGarden(`${planFromForm.name} updated.`);
  } else {
    const plan = { id: createId(), ...planFromForm, areas: [] };

    if (planFormMode === "copy") {
      plan.areas = getCurrentPlan().areas.map(cloneArea);
      if (fields.copyChoice.value === "beds") {
        plan.areas.forEach((area) => { area.crops = []; });
      }
    }

    plans.push(plan);
    currentPlanId = plan.id;
    selectedAreaId = null;
    openBedId = null;
    updateGarden(`${plan.name} created.`);
  }
}

function checkPlanForm(plan) {
  clearFormErrors(planForm);
  const fields = planForm.elements;
  const isGoodSize = (feet) => feet >= 1 && feet <= MAX_PLAN_FEET;

  if (!plan.name) {
    showFormError(fields.planName, "Enter a name, such as Backyard 2027.");
  }
  if (!isGoodSize(plan.width)) {
    showFormError(fields.planWidth, `Enter 1 to ${MAX_PLAN_FEET} feet.`);
  }
  if (!isGoodSize(plan.length)) {
    showFormError(fields.planLength, `Enter 1 to ${MAX_PLAN_FEET} feet.`);
  }

  // When shrinking a garden, don't leave any beds outside it.
  if (planFormMode !== "add") {
    const areas = getCurrentPlan().areas;
    const tooWide = areas.find((area) => area.x + area.width > plan.width);
    const tooLong = areas.find((area) => area.y + area.length > plan.length);
    if (isGoodSize(plan.width) && tooWide) {
      showFormError(fields.planWidth, `${tooWide.name} would be outside. Move or resize it first.`);
    }
    if (isGoodSize(plan.length) && tooLong) {
      showFormError(fields.planLength, `${tooLong.name} would be outside. Move or resize it first.`);
    }
  }
  return !focusFirstError(planForm);
}

function askToDeletePlan() {
  document.getElementById("delete-plan-name").textContent = getCurrentPlan().name;
  deletePlanDialog.showModal();
}

function deletePlan() {
  const name = getCurrentPlan().name;
  plans = plans.filter((plan) => plan.id !== currentPlanId);
  selectedAreaId = null;
  deletePlanDialog.close();
  updateGarden(`${name} deleted.`);
}


// ---------- Connecting the buttons ----------

planMap.addEventListener("pointerdown", startDrag);
planMap.addEventListener("pointermove", continueDrag);
planMap.addEventListener("pointerup", finishDrag);
planMap.addEventListener("pointercancel", cancelDrag);

// Clicking an area on the map, or in the list, selects it.
document.getElementById("plan-view").addEventListener("click", (event) => {
  const areaButton = event.target.closest("[data-area]");
  const actionButton = event.target.closest("[data-area-action]");
  if (areaButton) {
    selectArea(areaButton.dataset.area);
    // If you used the list, the map may be off the screen.
    planMap.querySelector(".is-selected").scrollIntoView({ block: "nearest" });
  }
  if (actionButton) handleAreaAction(actionButton.dataset.areaAction);
});

// Arrow keys move the area you are on.
planMap.addEventListener("keydown", (event) => {
  const areaButton = event.target.closest("[data-area]");
  const direction = event.key.replace("Arrow", "").toLowerCase(); // "ArrowUp" becomes "up"
  if (areaButton && event.key.startsWith("Arrow")) {
    event.preventDefault(); // Stops the page from scrolling.
    selectedAreaId = areaButton.dataset.area;
    moveSelectedArea(...MOVES[direction]);
    focusOn("#plan-map .is-selected");
  }
});

planPicker.addEventListener("change", () => {
  currentPlanId = planPicker.value;
  selectedAreaId = null;
  openBedId = null;
  renderPlans();
});

areaForm.elements.areaType.addEventListener("change", () => {
  if (!editingAreaId) {
    fillStartingSize();
  }
  showSizeFields();
});

planForm.addEventListener("submit", savePlanForm);
areaForm.addEventListener("submit", saveAreaForm);
document.getElementById("add-plan").addEventListener("click", () => openPlanForm("add"));
document.getElementById("edit-plan").addEventListener("click", () => openPlanForm("edit"));
document.getElementById("copy-plan").addEventListener("click", () => openPlanForm("copy"));
document.getElementById("delete-plan").addEventListener("click", askToDeletePlan);
document.getElementById("add-area").addEventListener("click", () => openAreaForm());
document.getElementById("confirm-delete-plan").addEventListener("click", deletePlan);
document.getElementById("confirm-delete-area").addEventListener("click", deleteArea);

// Fill the menus from the lists at the top of this file.
const createOptions = (choices) => choices
  .map((choice) => `<option value="${choice.value}">${choice.label}</option>`)
  .join("");
areaForm.elements.areaType.innerHTML = createOptions(AREA_TYPES);
areaForm.elements.areaStatus.innerHTML = createOptions(AREA_STATUSES);
