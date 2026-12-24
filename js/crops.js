// ==========================================================
// crops.js: the vegetable list, and the math for spacing.
//
// All spacing is in inches.
//   bed: between plants in a raised bed or container (close together)
//   row: between plants along a row in the ground
//   rowGap: between one row and the next
//
// Where the numbers come from:
//   row and rowGap: within the ranges in the Texas Home Gardening Guide,
//     Texas A&M AgriLife Extension.
//   bed: mostly NC State Extension's square foot gardening groups. Large
//     plants (tomatoes, squash, melons, pumpkins) get more room than that,
//     closer to the Texas numbers. Okra, corn, cucumbers, kale and southern
//     peas follow similar crops.
// They are starting points. Your seed packet knows your variety best.
//
// To add a vegetable, copy a line and change it.
// ==========================================================

const CROPS = [
  { name: "Beet", start: "seed", bed: 4, row: 2, rowGap: 18 },
  { name: "Broccoli", start: "transplant", bed: 12, row: 18, rowGap: 30 },
  { name: "Bush bean", start: "seed", bed: 4, row: 4, rowGap: 30 },
  { name: "Cabbage", start: "transplant", bed: 12, row: 18, rowGap: 30 },
  { name: "Cantaloupe", start: "seed", bed: 24, row: 24, rowGap: 72 },
  { name: "Carrot", start: "seed", bed: 3, row: 2, rowGap: 18 },
  { name: "Cauliflower", start: "transplant", bed: 12, row: 18, rowGap: 30 },
  { name: "Cucumber", start: "seed", bed: 12, row: 12, rowGap: 60 },
  { name: "Eggplant", start: "transplant", bed: 12, row: 18, rowGap: 30 },
  { name: "Garlic", start: "transplant", bed: 4, row: 4, rowGap: 18 },
  { name: "Kale or collards", start: "transplant", bed: 12, row: 12, rowGap: 24 },
  { name: "Lettuce", start: "seed", bed: 6, row: 3, rowGap: 18 },
  { name: "Okra", start: "seed", bed: 12, row: 18, rowGap: 36 },
  { name: "Onion", start: "transplant", bed: 4, row: 3, rowGap: 18 },
  { name: "Pepper", start: "transplant", bed: 12, row: 18, rowGap: 36 },
  { name: "Pole bean", start: "seed", bed: 4, row: 6, rowGap: 36 },
  { name: "Potato", start: "transplant", bed: 12, row: 12, rowGap: 36 },
  { name: "Pumpkin", start: "seed", bed: 36, row: 36, rowGap: 72 },
  { name: "Radish", start: "seed", bed: 3, row: 1, rowGap: 18 },
  { name: "Southern pea", start: "seed", bed: 4, row: 6, rowGap: 30 },
  { name: "Spinach", start: "seed", bed: 4, row: 4, rowGap: 18 },
  { name: "Summer squash", start: "seed", bed: 24, row: 24, rowGap: 48 },
  { name: "Sweet corn", start: "seed", bed: 12, row: 12, rowGap: 30 },
  { name: "Sweet potato", start: "transplant", bed: 12, row: 12, rowGap: 36 },
  { name: "Swiss chard", start: "seed", bed: 6, row: 6, rowGap: 24 },
  { name: "Tomato", start: "transplant", bed: 24, row: 36, rowGap: 48 },
  { name: "Turnip", start: "seed", bed: 4, row: 3, rowGap: 18 },
  { name: "Watermelon", start: "seed", bed: 36, row: 48, rowGap: 84 },
  { name: "Winter squash", start: "seed", bed: 24, row: 36, rowGap: 72 },
];

const CROP_STARTS = [
  { value: "seed", label: "Seeds" },
  { value: "transplant", label: "Transplants, sets or cloves" },
];

// Not every seed sprouts, so plan on planting two in each spot.
const SEEDS_PER_SPOT = 2;

const MIN_SPACING = 1;
const MAX_SPACING = 120;
const MAX_CROP_AMOUNT = 500;


// ---------- Raised beds: 1 foot squares ----------

// How many whole squares a bed has. A 3.5 foot wide bed has 3 across.
function getBedGrid(area) {
  return {
    cols: Math.max(1, Math.floor(area.width)),
    rows: Math.max(1, Math.floor(area.length)),
  };
}

// How many squares one planting covers. Small plants share one square.
// A plant that needs 24 inches gets a block of 2 × 2.
function getBlockSize(crop, area) {
  const grid = getBedGrid(area);
  const squaresNeeded = Math.ceil(crop.spacing / 12);
  // In a narrow bed, the block can't be wider than the bed itself.
  return {
    cols: Math.min(squaresNeeded, grid.cols),
    rows: Math.min(squaresNeeded, grid.rows),
  };
}

// 4 inch spacing fits 3 plants along each side of a square: 3 × 3 = 9.
function getPlantsPerBlock(crop) {
  return crop.spacing <= 12 ? Math.floor(12 / crop.spacing) ** 2 : 1;
}

// Lists every square a crop covers, such as "2,5" for column 2, row 5.
function getCropSquares(crop, area) {
  const block = getBlockSize(crop, area);
  return crop.squares.flatMap(({ col, row }) => getBlockSquares(block, col, row));
}

function getBlockSquares(block, col, row) {
  const squares = [];
  for (let c = col; c < col + block.cols; c++) {
    for (let r = row; r < row + block.rows; r++) {
      squares.push(`${c},${r}`);
    }
  }
  return squares;
}

// Finds the squares this crop can't use, and which crop is in the way.
// Other crops only block it if they need the ground at the same time.
function getBlockedSquares(crop, area) {
  const blocked = new Map();
  getActiveCrops(area)
    .filter((other) => other.id === crop.id || areTogether(crop, other, true)) // See seasons.js
    .sort((a, b) => getCropPeriod(b).start.localeCompare(getCropPeriod(a).start))
    // Later items replace earlier ones here, so the soonest crop is kept.
    .forEach((other) => {
      getCropSquares(other, area).forEach((square) => blocked.set(square, other));
    });
  return blocked;
}

// Checks that a crop's own squares are inside the bed and don't collide.
function doSquaresFit(crop, area) {
  const grid = getBedGrid(area);
  const squares = getCropSquares(crop, area);
  const isInside = squares.every((square) => {
    const [col, row] = square.split(",").map(Number);
    return col < grid.cols && row < grid.rows;
  });
  return isInside && new Set(squares).size === squares.length;
}

// Finds a crop that wants one of these squares at the same time.
function findClash(crop, area) {
  if (area.type !== "raised") return undefined;
  const squares = new Set(getCropSquares(crop, area));
  return getActiveCrops(area).find((other) =>
    other.id !== crop.id
      && getCropSquares(other, area).some((square) => squares.has(square))
      && doTimesClash(crop, other)
  );
}

function doTimesClash(a, b) {
  // Two crops that are both really growing are both there today.
  const areBothGrowing = getCropStatus(a) === "growing" && getCropStatus(b) === "growing";
  return areTogether(a, b, areBothGrowing); // See seasons.js
}

// Checks whether a crop's block fits with its top left corner here.
function canPlantAt(crop, area, col, row, used) {
  const grid = getBedGrid(area);
  const block = getBlockSize(crop, area);

  if (col + block.cols > grid.cols || row + block.rows > grid.rows) {
    return false;
  }
  return !getBlockSquares(block, col, row).some((square) => used.has(square));
}


// ---------- In-ground plots: rows ----------
// Rows run along the longer side of the plot.

function getRowLength(area) {
  return Math.max(area.width, area.length);
}

function getPlantsPerRow(crop, area) {
  return Math.max(1, Math.floor((getRowLength(area) * 12) / crop.spacing));
}

// The feet needed for every row in the ground that month, side by side.
function getRowsWidth(area, month = getViewMonth()) {
  const inches = getCropsInMonth(area, month).reduce((total, crop) => total + crop.amount * crop.rowSpacing, 0);
  return roundQuantity(inches / 12);
}


// ---------- Counting, for every type of area ----------

function countPlants(crop, area) {
  if (area.type === "raised") return crop.squares.length * getPlantsPerBlock(crop);
  if (area.type === "ground") return crop.amount * getPlantsPerRow(crop, area);
  return crop.amount; // Containers simply store the number of plants.
}

function countAllPlants(crops, area) {
  return crops.reduce((total, crop) => total + countPlants(crop, area), 0);
}

// Returns a warning if a bed has a problem now or later, or "" if it's fine.
function getCrowdingWarning(area) {
  // Go square by square, and compare only the crops that share one.
  const cropsBySquare = new Map();
  for (const crop of area.type === "raised" ? getActiveCrops(area) : []) {
    for (const square of getCropSquares(crop, area)) {
      const others = cropsBySquare.get(square) ?? [];
      const other = others.find((other) => doTimesClash(crop, other));
      if (other) {
        return `${getCropTitle(other)} and ${getCropTitle(crop)} need the same square at the same time. Change their dates, or clear one out.`;
      }
      cropsBySquare.set(square, [...others, crop]);
    }
  }

  // A bed can only get more crowded when something goes in, so checking
  // today and each planting month is enough.
  const thisMonth = getThisMonth();
  const months = getActiveCrops(area)
    .map((crop) => getCropPeriod(crop).start)
    .filter((month) => month > thisMonth)
    .sort();
  for (const month of new Set([thisMonth, ...months])) { // A Set skips repeats.
    const warning = getCrowdingInMonth(area, month);
    if (warning) {
      return `Too crowded${month === thisMonth ? "" : ` in ${formatMonth(month)}`}: ${warning}`;
    }
  }
  return "";
}

function getCrowdingInMonth(area, month) {
  if (area.type === "ground") {
    const available = Math.min(area.width, area.length);
    const needed = getRowsWidth(area, month);
    if (needed > available) {
      return `these rows need ${needed} ft side by side, and the plot has ${available} ft.`;
    }
  }

  if (area.type === "container") {
    const crops = getCropsInMonth(area, month);
    const plantCount = crops.reduce((total, crop) => total + crop.amount, 0);
    const spaceNeeded = crops.reduce((total, crop) => total + crop.amount * crop.spacing ** 2, 0);
    const spaceAvailable = getSquareFeet(area) * 144; // 144 square inches in a square foot
    // One big plant alone in a pot is normal, so don't warn about that.
    if (plantCount > 1 && spaceNeeded > spaceAvailable) {
      return "these plants need a bigger container, or fewer plants.";
    }
  }
  return "";
}

// "Tomato (Roma)", or just "Tomato" if there is no variety.
function getCropTitle(crop) {
  return crop.variety ? `${crop.name} (${crop.variety})` : crop.name;
}

// "Tomato ×2, Pepper ×4"
function describeCrops(area, crops = area.crops) {
  const titles = [...new Set(crops.map(getCropTitle))]; // Each name once
  return titles
    .map((title) => {
      const sameCrop = crops.filter((crop) => getCropTitle(crop) === title);
      return `${title} ×${countAllPlants(sameCrop, area)}`;
    })
    .join(", ");
}

// Adds up what is left to plant. The same crop in two beds is one line.
function getShoppingList(plan) {
  const lines = new Map();

  plan.areas.forEach((area) => {
    area.crops.forEach((crop) => {
      const plants = countPlants(crop, area);
      if (plants === 0 || getCropStatus(crop) !== "planned") return;

      const title = getCropTitle(crop);
      const key = `${title}|${crop.start}`.toLowerCase();
      const line = lines.get(key) ?? { title, start: crop.start, plants: 0 };
      line.plants += plants;
      lines.set(key, line);
    });
  });

  return [...lines.values()].sort((a, b) => a.title.localeCompare(b.title));
}
