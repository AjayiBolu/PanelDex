// The scrolling wall of manhwa covers behind the book.
// Kept light on purpose: a few small images, and CSS moves whole columns with
// transform only, so the graphics card does the work and no JavaScript runs per frame.
const WALL_COVERS = [
  "1/290131", "3/264873", "1/229331", "2/238873", "3/343506", "3/257932", "3/243483", "1/303264",
  "1/189563", "3/222295", "1/292948", "5/303096", "3/251281", "1/260660", "2/206123", "2/275074",
  "1/205549", "1/222587", "3/237965", "2/337180", "1/229462", "2/270151", "1/62105", "2/223694",
  "1/263446", "3/274102", "3/265669", "3/300118", "2/236778", "2/289345", "3/227600", "2/296379",
  "3/157589"
].map(image => `https://cdn.myanimelist.net/images/manga/${image}.jpg`);

const WALL_ORDER_KEY = "wallOrder";
const WALL_PAUSED_KEY = "wallPaused";

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// A new random order on each visit or refresh, but the same one while turning pages.
function getWallCovers() {
  const visit = performance.getEntriesByType("navigation")[0];
  const saved = sessionStorage.getItem(WALL_ORDER_KEY);
  if (saved && visit && visit.type !== "reload") {
    return saved.split(",").map(index => WALL_COVERS[index]);
  }
  const order = shuffle([...WALL_COVERS.keys()]);
  sessionStorage.setItem(WALL_ORDER_KEY, order.join(","));
  return order.map(index => WALL_COVERS[index]);
}

// Starts paused for people who asked for less motion or data, or have a slow device.
function startsPaused() {
  const choice = localStorage.getItem(WALL_PAUSED_KEY);
  if (choice) return choice === "yes";
  return matchMedia("(prefers-reduced-motion: reduce)").matches ||
    Boolean(navigator.connection && navigator.connection.saveData) ||
    navigator.hardwareConcurrency <= 2;
}

function buildWall() {
  const covers = getWallCovers();
  const columnCount = Math.min(8, Math.max(3, Math.ceil(innerWidth / 210)));
  const tileHeight = (innerWidth / columnCount) * 1.5;
  const perColumn = Math.min(6, Math.ceil(innerHeight / tileHeight) + 1);

  const wall = document.createElement("div");
  wall.className = "wall";
  wall.setAttribute("aria-hidden", "true");

  for (let c = 0; c < columnCount; c++) {
    const column = document.createElement("div");
    column.className = "wall-column";
    // The book hides the middle, so the outside columns pick their covers first.
    const rank = Math.min(c * 2, (columnCount - 1 - c) * 2 + 1);
    const seconds = 70 + (c % 3) * 15;
    column.style.animationDuration = `${seconds}s`;
    // Based on the clock, so the scroll carries on smoothly from page to page.
    column.style.animationDelay = `-${(Date.now() / 1000 + c * 7) % seconds}s`;

    // Each column holds its covers twice, so the loop has no visible seam.
    for (let i = 0; i < perColumn * 2; i++) {
      const image = document.createElement("img");
      image.alt = "";
      image.decoding = "async";
      image.fetchPriority = "low";
      image.addEventListener("error", () => { image.style.visibility = "hidden"; });
      image.src = covers[(rank * perColumn + (i % perColumn)) % covers.length];
      column.append(image);
    }
    wall.append(column);
  }
  return wall;
}

function buildPauseButton(wall) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "wall-button";

  function setPaused(paused) {
    wall.classList.toggle("paused", paused);
    button.textContent = paused ? "▶ Play background" : "❚❚ Pause background";
  }
  button.addEventListener("click", () => {
    const paused = !wall.classList.contains("paused");
    localStorage.setItem(WALL_PAUSED_KEY, paused ? "yes" : "no");
    setPaused(paused);
  });
  setPaused(startsPaused());
  return button;
}

// Signed-in readers get a plain full-width site, so the wall (and its work) is skipped.
if (!getCurrentUser()) {
  const wall = buildWall();
  document.body.prepend(wall);
  document.addEventListener("DOMContentLoaded", () => document.body.append(buildPauseButton(wall)));
}
