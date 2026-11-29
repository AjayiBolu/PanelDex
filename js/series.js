// Series page: search and browse manga and manhwa.
const form = document.getElementById("series-form");
const searchInput = document.getElementById("series-search");
const typeSelect = document.getElementById("series-type");
const statusText = document.getElementById("series-status");
const book = makeBook(document.getElementById("series-book"));

const moreButton = document.getElementById("series-more");
const PER_PAGE = 24;
let latestRequest = 0; // lets us ignore a slow, outdated response
let shown = [];        // every series on screen so far
let page = 1;

// textContent (not innerHTML) is used so API text can never run as code.
function makeCard(series) {
  const card = document.createElement("li");
  card.className = "series-card";

  const link = document.createElement("a");
  link.href = seriesPageUrl(series); // our own page with everyone's reviews

  const cover = document.createElement("img");
  cover.className = "series-cover";
  cover.src = series.coverUrl;
  cover.alt = "";
  cover.loading = "lazy";

  const title = document.createElement("h2");
  title.className = "series-title";
  title.textContent = series.title;

  const details = document.createElement("p");
  details.className = "series-details";
  details.textContent = [
    series.type,
    series.score ? `★ ${series.score}` : "",
    series.chapters ? `${series.chapters} chapters` : ""
  ].filter(Boolean).join(" · ");

  const extra = document.createElement("p");
  extra.className = "series-details";
  extra.textContent = [series.author, series.genre].filter(Boolean).join(" — ");

  link.append(cover, title);
  // Opens the create form with this series filled in.
  const logLink = document.createElement("a");
  logLink.className = "text-link only-in";
  logLink.textContent = "Log this";
  logLink.href = "new.html?" + new URLSearchParams({
    title: series.title,
    type: series.type,
    author: series.author,
    genre: series.genre,
    coverUrl: series.coverUrl,
    seriesId: series.id || ""
  });

  card.append(link, details, extra, logLink);
  return card;
}

function showSeries(list) {
  shown = list;
  book.setLeaves(makeLeaves(list.map(makeCard), 8, "series-grid"));
}

function loadSeries() {
  const request = ++latestRequest;
  const type = typeSelect.value;
  const search = searchInput.value.trim();

  statusText.textContent = "Loading…";
  moreButton.hidden = true;
  page = 1;
  book.setLeaves([]);

  fetchSeries(type, search, PER_PAGE)
    .then(list => {
      if (request !== latestRequest) return;
      showSeries(list);
      moreButton.hidden = list.length < PER_PAGE;
      statusText.textContent = list.length
        ? (search ? `Results for “${search}”` : "Most popular")
        : "No manga or manhwa found. Try another title.";
    })
    .catch(error => {
      if (request !== latestRequest) return;
      console.warn("AniList request failed:", error.message);
      const backup = findStarterSeries(type, search);
      showSeries(backup);
      statusText.textContent = backup.length
        ? "The manga database can’t be reached right now. Showing a small starter list."
        : "The manga database can’t be reached right now, and the starter list has no match. Please try again later.";
    });
}

// Adds the next page of results under the ones already shown.
function loadMore() {
  const request = latestRequest;
  moreButton.disabled = true;
  fetchSeries(typeSelect.value, searchInput.value.trim(), PER_PAGE, { page: page + 1 })
    .then(list => {
      if (request !== latestRequest) return;
      page++;
      const known = new Set(shown.map(series => series.id));
      showSeries(shown.concat(list.filter(series => !known.has(series.id))));
      moreButton.hidden = list.length < PER_PAGE;
    })
    .catch(error => { statusText.textContent = "Couldn’t load more right now. Try again in a moment."; })
    .finally(() => { moreButton.disabled = false; });
}

moreButton.addEventListener("click", loadMore);

form.addEventListener("submit", event => {
  event.preventDefault();
  loadSeries();
});
typeSelect.addEventListener("change", loadSeries);

// The header search box sends people here as series.html?q=...
// "See all" links from the home page use series.html?type=manga or ?type=manhwa.
const startParams = new URLSearchParams(location.search);
searchInput.value = startParams.get("q") || "";
if (["manga", "manhwa"].includes(startParams.get("type"))) typeSelect.value = startParams.get("type");
loadSeries();
