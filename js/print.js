// ==========================================================
// print.js: print a whole garden plan, to take outside.
//
// We fill a hidden "print sheet" and ask the browser to print. The
// @media print rules in styles.css then hide the app and show the sheet.
// ==========================================================

function printPlan() {
  const plan = getCurrentPlan();
  const plantedAreas = plan.areas.filter((area) => getCropsInMonth(area).some((crop) => countPlants(crop, area) > 0));

  document.getElementById("print-sheet").innerHTML = `
    <h1>${escapeHtml(plan.name)}, ${formatMonth(getViewMonth())}</h1>
    <p>${describePlan(plan)}</p>
    <div id="print-map" class="plan-map"></div>
    <p class="map-key">Each square is 1 foot. Dashed outlines are beds you want.</p>
    ${createMapKey()}
    ${createPrintedShoppingList(plan)}
    ${plantedAreas.map(createPrintedBed).join("")}`;

  drawPlanMap(document.getElementById("print-map"), plan);
  window.print();
}

function createPrintedShoppingList(plan) {
  const items = createShoppingItems(plan);
  return items
    ? `<section><h2>Seeds and plants you still need</h2><ul class="shopping-list">${items}</ul></section>`
    : "";
}

function createPrintedBed(area) {
  const drawings = { raised: createSquares, ground: createRows, container: createPot };
  const plantedCrops = getCropsInMonth(area).filter((crop) => countPlants(crop, area) > 0);
  const crops = groupCrops(plantedCrops).map((group) => {
    const status = CROP_STATUSES[getCropStatus(group[0])];
    return `<li><strong>${escapeHtml(getCropTitle(group[0]))}</strong>
      <span>${status}. ${describePlanting(group, area)}. ${describePeriod(group[0])}</span></li>`;
  });
  const notes = area.notes ? `<p class="full-notes">${escapeHtml(area.notes)}</p>` : "";

  return `
    <section>
      <h2>${escapeHtml(area.name)}</h2>
      <p>${getAreaType(area).label}, ${describeSize(area)}</p>
      ${notes}
      ${drawings[area.type](area)}
      <ul class="shopping-list">${crops.join("")}</ul>
    </section>`;
}

document.getElementById("print-plan").addEventListener("click", printPlan);
