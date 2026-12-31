// ==========================================================
// radar.js: a map with moving radar.
//
// Web maps are made of small square pictures called tiles. We work out
// which tiles cover the map, and place them side by side. Each moment of
// radar is one more layer of tiles, and playing it shows them in turn.
// ==========================================================

const TILE_SIZE = 256;
const RADAR_MINUTES = [50, 40, 30, 20, 10, 0]; // How long ago each layer is

const radar = {
  zoom: 7,
  x: 0, // Where the middle of the map is, in pixels on a map of the world
  y: 0,
  frame: RADAR_MINUTES.length - 1,
  timer: null,
  loadedAt: 0,
  alerts: [],
};

const radarMap = document.getElementById("radar-map");
const radarTiles = document.getElementById("radar-tiles");
const radarSlider = document.getElementById("radar-slider");
const radarPlay = document.getElementById("radar-play");

// Turns latitude and longitude into pixels on a flat map of the world.
function toMapPixels({ lat, lon }, zoom) {
  const size = TILE_SIZE * 2 ** zoom;
  const angle = (lat * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(angle) + 1 / Math.cos(angle)) / Math.PI) / 2) * size,
  };
}

function openRadar() {
  Object.assign(radar, toMapPixels(getPlace(), radar.zoom), { loadedAt: Date.now() });
  drawRadar();
  fetchAlertShapes()
    .then((alerts) => {
      radar.alerts = alerts;
      drawRadarShapes();
    })
    .catch((error) => console.warn("Could not load warning areas:", error));
}

function drawRadar() {
  const { clientWidth: width, clientHeight: height } = radarMap;
  if (!width) return;
  const left = Math.round(radar.x - width / 2);
  const top = Math.round(radar.y - height / 2);

  // List the tiles that cover the map.
  const tiles = [];
  for (let col = Math.floor(left / TILE_SIZE); col * TILE_SIZE < left + width; col++) {
    for (let row = Math.floor(top / TILE_SIZE); row * TILE_SIZE < top + height; row++) {
      tiles.push({ col, row, style: `left:${col * TILE_SIZE - left}px;top:${row * TILE_SIZE - top}px` });
    }
  }

  const createLayer = (name, getUrl) => `<div class="${name}">${tiles.map((tile) =>
    `<img src="${getUrl(tile)}" style="${tile.style}" alt="" draggable="false">`).join("")}</div>`;
  const zoom = radar.zoom;
  const base = createLayer("base-layer", ({ col, row }) =>
    `https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/${zoom}/${row}/${col}`);
  const frames = RADAR_MINUTES.map((minutes, index) => createLayer("radar-layer", ({ col, row }) => {
    const ago = minutes ? `-m${String(minutes).padStart(2, "0")}m` : "";
    // The time at the end makes the browser fetch new pictures every 5 minutes.
    return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913${ago}/${zoom}/${col}/${row}.png`
      + `?${Math.floor(radar.loadedAt / 300000)}-${index}`;
  }));
  radarTiles.innerHTML = base + frames.join("");
  drawRadarShapes();
  showRadarFrame(radar.frame);
}

// Draws official warning areas, and a marker for your town.
function drawRadarShapes() {
  const { clientWidth: width, clientHeight: height } = radarMap;
  const toScreen = (lat, lon) => {
    const point = toMapPixels({ lat, lon }, radar.zoom);
    return `${(point.x - radar.x + width / 2).toFixed(1)} ${(point.y - radar.y + height / 2).toFixed(1)}`;
  };
  const shapes = radar.alerts.flatMap((alert) => {
    const polygons = alert.shape.type === "Polygon" ? [alert.shape.coordinates] : alert.shape.coordinates;
    const level = /tornado/i.test(alert.event) ? "tornado" : /flood/i.test(alert.event) ? "flood" : "storm";
    return polygons.map(([ring]) =>
      `<path class="warning-${level}" d="M${ring.map(([lon, lat]) => toScreen(lat, lon)).join("L")}Z"><title>${escapeHtml(alert.event)}</title></path>`);
  });
  const [x, y] = toScreen(getPlace().lat, getPlace().lon).split(" ");
  document.getElementById("radar-shapes").innerHTML =
    `${shapes.join("")}<circle class="home" cx="${x}" cy="${y}" r="7"/>`;
}

function showRadarFrame(frame) {
  radar.frame = frame;
  radarTiles.querySelectorAll(".radar-layer").forEach((layer, index) => {
    layer.classList.toggle("is-shown", index === frame);
  });
  radarSlider.value = frame;
  const minutes = RADAR_MINUTES[frame];
  const time = new Date(radar.loadedAt - minutes * 60000)
    .toLocaleTimeString("en-US", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });
  document.getElementById("radar-time").textContent = minutes ? `${minutes} min before ${formatTime(getNow())}` : `Latest, about ${time}`;
}

function playRadar() {
  if (radar.timer) {
    stopRadar();
    return;
  }
  radarPlay.textContent = "Pause";
  radar.timer = setInterval(() => showRadarFrame((radar.frame + 1) % RADAR_MINUTES.length), 600);
}

function stopRadar() {
  clearInterval(radar.timer);
  radar.timer = null;
  radarPlay.textContent = "Play";
}

function zoomRadar(change) {
  const zoom = limit(radar.zoom + change, 5, 10);
  const scale = 2 ** (zoom - radar.zoom); // Each step in doubles the size.
  Object.assign(radar, { zoom, x: radar.x * scale, y: radar.y * scale });
  drawRadar();
}


// ---------- Dragging the map ----------

let drag = null; // Where the drag began

radarMap.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button")) return;
  drag = { startX: event.clientX, startY: event.clientY, x: radar.x, y: radar.y };
  radarMap.setPointerCapture(event.pointerId);
});
radarMap.addEventListener("pointermove", (event) => {
  if (!drag) return;
  const [right, down] = [event.clientX - drag.startX, event.clientY - drag.startY];
  // Slide the pictures now. Fetch new ones when you let go.
  document.getElementById("radar-moving").style.transform = `translate(${right}px, ${down}px)`;
});
["pointerup", "pointercancel"].forEach((name) => radarMap.addEventListener(name, (event) => {
  if (!drag) return;
  radar.x = drag.x - (event.clientX - drag.startX);
  radar.y = drag.y - (event.clientY - drag.startY);
  drag = null;
  document.getElementById("radar-moving").style.transform = "";
  drawRadar();
}));

radarSlider.max = RADAR_MINUTES.length - 1;
radarSlider.addEventListener("input", () => {
  stopRadar();
  showRadarFrame(Number(radarSlider.value));
});
radarPlay.addEventListener("click", playRadar);
document.getElementById("radar-in").addEventListener("click", () => zoomRadar(1));
document.getElementById("radar-out").addEventListener("click", () => zoomRadar(-1));
document.getElementById("radar-home").addEventListener("click", openRadar);
new ResizeObserver(() => radar.loadedAt && drawRadar()).observe(radarMap);
