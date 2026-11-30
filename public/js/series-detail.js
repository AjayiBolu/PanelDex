// Series page: series-detail.html?id=<AniList id>&title=...  (or ?mal=<MyAnimeList id> from the starter list)
// Shows the series, how Panel Dex readers rated it, and all their reviews, most liked first.
const params = new URLSearchParams(location.search);
const reviewList = document.getElementById("review-list");
const reviewsStatus = document.getElementById("reviews-status");
const sortButtons = document.querySelectorAll("[data-sort]");

let series = { id: Number(params.get("id")) || null, malId: Number(params.get("mal")) || null, title: params.get("title") || "" };
let logs = []; // every Panel Dex post about this series
let sortBy = "popular";

function setText(id, text) {
  document.getElementById(id).textContent = text || "";
}

function showSeries() {
  document.title = `${series.title || "Series"} — Panel Dex`;
  setText("series-kind", series.type);
  setText("series-name", series.title || "Unknown series");
  setText("series-facts", [
    series.author,
    series.year,
    series.chapters ? `${series.chapters} chapters` : "",
    series.status ? series.status.replaceAll("_", " ").toLowerCase() : "",
    series.genre
  ].filter(Boolean).join(" · "));
  setText("series-description", series.description);
  showReadMore();

  const cover = document.getElementById("series-cover");
  if (series.coverUrl) cover.src = series.coverUrl;

  const aniList = document.getElementById("anilist-link");
  aniList.hidden = !series.url;
  if (series.url) aniList.href = series.url;

  document.getElementById("log-link").href = "new.html?" + new URLSearchParams({
    title: series.title, type: series.type || "Manga", author: series.author || "",
    genre: series.genre || "", coverUrl: series.coverUrl || "", seriesId: series.id || ""
  });
}

// Long descriptions start folded to a few lines, with a Read more / Read less button.
const description = document.getElementById("series-description");
const readMore = document.getElementById("read-more");

function showReadMore() {
  description.classList.add("folded");
  readMore.setAttribute("aria-expanded", "false");
  readMore.textContent = "Read more";
  readMore.hidden = description.scrollHeight <= description.clientHeight + 2; // short enough already
}

readMore.addEventListener("click", () => {
  const open = description.classList.toggle("folded") === false;
  readMore.setAttribute("aria-expanded", String(open));
  readMore.textContent = open ? "Read less" : "Read more";
});

// "4 readers logged it · ★ 4.3 average from 3 ratings · AniList 8.4"
function showStats() {
  const ratings = logs.map(post => post.rating).filter(Boolean);
  const average = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : null;
  setText("series-stats", [
    `${logs.length} ${logs.length === 1 ? "reader" : "readers"} logged it`,
    average ? `★ ${average} average from ${ratings.length} ${ratings.length === 1 ? "rating" : "ratings"}` : "",
    series.score ? `AniList ${series.score}/10` : ""
  ].filter(Boolean).join(" · "));
}

function showReviews() {
  const reviews = logs.filter(post => post.review);
  if (sortBy === "popular") {
    reviews.sort((a, b) => b.likes - a.likes || b.createdAt.localeCompare(a.createdAt));
  } else {
    reviews.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  reviewList.replaceChildren(...reviews.map(post => makePost(post, "li")));
  reviewsStatus.textContent = reviews.length
    ? `${reviews.length} ${reviews.length === 1 ? "review" : "reviews"}`
    : "No reviews yet. Be the first: press Log this.";
}

sortButtons.forEach(button => button.addEventListener("click", () => {
  sortBy = button.dataset.sort;
  sortButtons.forEach(other => other.setAttribute("aria-pressed", String(other === button)));
  showReviews();
}));

// Series details: AniList first; if it's down, the starter list or just the title from the link.
async function loadSeries() {
  try {
    series = await fetchOneSeries(series.id ? { id: series.id } : { malId: series.malId });
    // A starter-list link (?mal=) now knows its AniList id; tidy the address bar.
    history.replaceState(null, "", seriesPageUrl(series));
  } catch (error) {
    console.warn("AniList request failed:", error.message);
    const backup = STARTER_SERIES.find(item => item.malId === series.malId || item.title === series.title);
    if (backup) series = { ...backup, id: series.id, malId: backup.malId };
    if (!series.title) throw new Error("This series couldn’t be found.");
  }
  showSeries();
}

async function loadReviews() {
  reviewsStatus.textContent = "Loading reviews…";
  logs = await getPosts({ series: series.id || 0, title: series.title, sort: "popular" });
  showStats();
  showReviews();
}

if (getCurrentUser()) {
  showSeries(); // the title from the link, right away
  loadSeries()
    .then(loadReviews)
    .catch(error => { setText("series-message", error.message); reviewsStatus.textContent = ""; });
}
