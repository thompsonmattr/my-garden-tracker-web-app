// ==========================================================
// charts.js: draws the charts.
//
// One function draws every line and column chart. You describe the chart,
// and it works out the sizes. Pointing at a chart (or using the arrow keys)
// shows the numbers, and "Show the numbers" lists them all in a table.
//
//   drawChart("temp-chart", {
//     label: "Temperature",            read out by screen readers
//     names: ["1 PM", "2 PM"],         one per step along the bottom
//     ticks: [{ index: 0, text: "1 PM" }],
//     series: [{ name, values, color, type: "line" or "column" }],
//     band: { name, low: [], high: [] },     a shaded range (optional)
//     lines: [{ value: 32, name: "Freezing" }],   dashed (optional)
//     format: (number) => "32°",
//   });
// ==========================================================

const charts = new Map(); // What each chart is showing, so it can be redrawn.

const chartSizes = new ResizeObserver((entries) => {
  entries.forEach(({ target }) => renderChart(target));
});

function drawChart(elementId, chart) {
  const element = document.getElementById(elementId);
  charts.set(element, chart);
  element.classList.add("chart");
  renderChart(element);
  chartSizes.observe(element); // Redraws when the size changes, or a page opens.
}

// Finds round numbers for the side of a chart, such as 20, 40, 60.
function getSteps(lowest, highest, wanted = 5) {
  const rough = (highest - lowest || 1) / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((number) => number * power).find((size) => size >= rough);
  const steps = [];
  for (let value = Math.floor(lowest / step) * step; value < highest + step; value += step) {
    steps.push(Number(value.toFixed(4)));
  }
  return steps;
}

function renderChart(element) {
  const chart = charts.get(element);
  const width = Math.floor(element.clientWidth);
  if (!chart || width < 120) return; // The page it's on isn't open.
  if (element.dataset.drawn === String(width) && element.chartDrawn === chart) return;
  element.dataset.drawn = width;
  element.chartDrawn = chart;

  const height = chart.height ?? 220;
  const space = { top: 14, right: 12, bottom: 26, left: 44 };
  const count = chart.names.length;
  const hasColumns = chart.series.some((series) => series.type === "column");

  const all = [
    ...chart.series.flatMap((series) => series.values),
    ...(chart.band ? [...chart.band.low, ...chart.band.high] : []),
    ...(chart.lines ?? []).map((line) => line.value),
    ...(chart.include ?? []),
  ].filter(isNumber);
  const steps = getSteps(hasColumns ? 0 : Math.min(...all), Math.max(...all, hasColumns ? 0.01 : -Infinity));
  const [bottom, top] = [steps[0], steps.at(-1)];

  const plotWidth = width - space.left - space.right;
  const plotHeight = height - space.top - space.bottom;
  const slot = plotWidth / count;
  // Columns sit in the middle of their slot. Lines run edge to edge.
  const getX = (index) => (hasColumns
    ? space.left + slot * (index + 0.5)
    : space.left + (count === 1 ? plotWidth / 2 : (plotWidth * index) / (count - 1)));
  const getY = (value) => space.top + plotHeight * (1 - (value - bottom) / (top - bottom));

  const grid = steps.map((value) => `
    <line class="grid" x1="${space.left}" x2="${width - space.right}" y1="${getY(value)}" y2="${getY(value)}"/>
    <text class="axis" x="${space.left - 8}" y="${getY(value) + 4}" text-anchor="end">${escapeHtml(chart.format(value))}</text>`).join("");

  // Skip a label that would run into the one before it.
  let lastEdge = -Infinity;
  const ticks = chart.ticks.map(({ index, text }) => {
    const half = text.length * 3.6;
    const x = limit(getX(index), space.left + half - 8, width - half - 2);
    if (x - half < lastEdge + 8) return "";
    lastEdge = x + half;
    return `<text class="axis" x="${x}" y="${height - 6}" text-anchor="middle">${escapeHtml(text)}</text>`;
  }).join("");

  const marks = chart.series.map((series) => (series.type === "column"
    ? createColumns(series, getX, getY, Math.min(24, Math.max(1.5, slot - 2)))
    : createLine(series, getX, getY))).join("");

  const lines = (chart.lines ?? []).map((line) => `
    <line class="limit" x1="${space.left}" x2="${width - space.right}" y1="${getY(line.value)}" y2="${getY(line.value)}"/>
    <text class="limit-name" x="${width - space.right}" y="${getY(line.value) - 5}" text-anchor="end">${escapeHtml(line.name)}</text>`).join("");

  element.innerHTML = `
    ${createLegend(chart)}
    <div class="chart-area">
      <svg width="${width}" height="${height}" role="img" tabindex="0" aria-label="${escapeHtml(chart.label)}">
        ${grid}${chart.band ? createBand(chart.band, getX, getY) : ""}${marks}${lines}${ticks}
        <line class="pointer" y1="${space.top}" y2="${height - space.bottom}" hidden/>
      </svg>
      <div class="chart-tip" hidden></div>
    </div>
    ${chart.noTable ? "" : createChartTable(chart)}`;
  connectPointer(element, chart, { width, slot, getX, left: space.left, plotWidth, hasColumns });
}

function createLine(series, getX, getY) {
  // Break the line where a number is missing.
  let path = "";
  let isDrawing = false;
  series.values.forEach((value, index) => {
    if (!isNumber(value)) {
      isDrawing = false;
      return;
    }
    path += `${isDrawing ? "L" : "M"}${getX(index).toFixed(1)} ${getY(value).toFixed(1)}`;
    isDrawing = true;
  });
  return `<path class="line ${series.isQuiet ? "is-quiet" : ""} ${series.isDashed ? "is-dashed" : ""}" d="${path}" style="stroke:${series.color}"/>`;
}

function createColumns(series, getX, getY, width) {
  const round = Math.min(4, width / 2);
  return series.values.map((value, index) => {
    if (!isNumber(value) || value <= 0) return "";
    const left = getX(index) - width / 2;
    const [top, base] = [getY(value), getY(0)];
    const corner = Math.min(round, base - top);
    return `<path style="fill:${series.color}" d="M${left} ${base}V${top + corner}q0 ${-corner} ${corner} ${-corner}`
      + `H${left + width - corner}q${corner} 0 ${corner} ${corner}V${base}Z"/>`;
  }).join("");
}

function createBand(band, getX, getY) {
  const indexes = band.low.flatMap((low, index) => (isNumber(low) && isNumber(band.high[index]) ? [index] : []));
  const upper = indexes.map((index) => `${getX(index).toFixed(1)} ${getY(band.high[index]).toFixed(1)}`);
  const lower = indexes.map((index) => `${getX(index).toFixed(1)} ${getY(band.low[index]).toFixed(1)}`).reverse();
  return upper.length ? `<path class="band" d="M${[...upper, ...lower].join("L")}Z" style="fill:${band.color}"/>` : "";
}

// Lists what each color means. One plain line doesn't need it.
function createLegend(chart) {
  const items = chart.series.filter((series) => !series.isQuiet || series.showInLegend)
    .map((series) => `<li><span class="key ${series.type === "column" ? "" : "key-line"}" style="background:${series.color}"></span>${escapeHtml(series.legend ?? series.name)}</li>`);
  if (chart.band) {
    items.push(`<li><span class="key key-band" style="background:${chart.band.color}"></span>${escapeHtml(chart.band.name)}</li>`);
  }
  return items.length > 1 ? `<ul class="legend">${items.join("")}</ul>` : "";
}

// Every number in the chart, for reading closely or with a screen reader.
function createChartTable(chart) {
  const series = chart.series.filter((item) => !item.isQuiet);
  const show = (value) => (isNumber(value) ? escapeHtml(chart.format(value, true)) : "–");
  const head = [...series.map((item) => item.name), ...(chart.band ? [chart.band.name] : [])];
  const rows = chart.names.map((name, index) => `<tr><th scope="row">${escapeHtml(name)}</th>
    ${series.map((item) => `<td>${show(item.values[index])}</td>`).join("")}
    ${chart.band ? `<td>${show(chart.band.low[index])} to ${show(chart.band.high[index])}</td>` : ""}</tr>`);
  return `<details class="numbers"><summary>Show the numbers</summary><div class="table-scroll"><table>
    <thead><tr><th></th>${head.map((name) => `<th scope="col">${escapeHtml(name)}</th>`).join("")}</tr></thead>
    <tbody>${rows.join("")}</tbody></table></div></details>`;
}

// Shows the numbers for the closest step while you point at the chart.
function connectPointer(element, chart, { width, slot, getX, left, plotWidth, hasColumns }) {
  const svg = element.querySelector("svg");
  const tip = element.querySelector(".chart-tip");
  const pointer = element.querySelector(".pointer");
  const last = chart.names.length - 1;
  let shown = 0;

  const show = (index) => {
    shown = limit(index, 0, last);
    const rows = chart.series.filter((series) => isNumber(series.values[shown]))
      .map((series) => `<div><span class="key key-line" style="background:${series.color}"></span>
        <strong>${escapeHtml(chart.format(series.values[shown], true))}</strong> ${escapeHtml(series.name)}</div>`);
    if (chart.band && isNumber(chart.band.low[shown])) {
      rows.push(`<div><span class="key key-band" style="background:${chart.band.color}"></span>
        <strong>${escapeHtml(chart.format(chart.band.low[shown], true))} to ${escapeHtml(chart.format(chart.band.high[shown], true))}</strong> ${escapeHtml(chart.band.name)}</div>`);
    }
    const x = getX(shown);
    tip.innerHTML = `<p>${escapeHtml(chart.names[shown])}</p>${rows.join("")}`;
    tip.hidden = false;
    tip.style.left = `${limit(x + 12, 0, Math.max(0, width - tip.offsetWidth))}px`;
    if (x + 12 + tip.offsetWidth > width) tip.style.left = `${Math.max(0, x - 12 - tip.offsetWidth)}px`;
    pointer.removeAttribute("hidden");
    pointer.setAttribute("x1", x);
    pointer.setAttribute("x2", x);
  };
  const hide = () => {
    tip.hidden = true;
    pointer.setAttribute("hidden", "");
  };

  svg.addEventListener("pointermove", (event) => {
    const x = event.clientX - svg.getBoundingClientRect().left - left;
    show(hasColumns ? Math.floor(x / slot) : Math.round((x / plotWidth) * last));
  });
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("focus", () => show(shown));
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (move) {
      event.preventDefault();
      show(shown + move);
    }
  });
}

// One label for each month, for charts that cover a year.
function getMonthTicks(dates) {
  return dates.flatMap((date, index) => (date.endsWith("-15")
    ? [{ index, text: fromDateText(date).toLocaleDateString("en-US", { month: "short" }) }] : []));
}
