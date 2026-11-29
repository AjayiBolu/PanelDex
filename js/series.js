// Series page: search and browse manga and manhwa.
const form = document.getElementById("series-form");
const searchInput = document.getElementById("series-search");
const typeSelect = document.getElementById("series-type");
const statusText = document.getElementById("series-status");
const book = makeBook(document.getElementById("series-book"));

let latestRequest = 0; // lets us ignore a slow, outdated response

// textContent (not innerHTML) is used so API text can never run as code.
function makeCard(series) {
  const card = document.createElement("li");
  card.className = "series-card";

  const link = document.createElement("a");
  link.href = series.url;
  link.target = "_blank";
  link.rel = "noopener";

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
    coverUrl: series.coverUrl
  });

  card.append(link, details, extra, logLink);
  return card;
}

function showSeries(list) {
  book.setLeaves(makeLeaves(list.map(makeCard), 8, "series-grid"));
}

function loadSeries() {
  const request = ++latestRequest;
  const type = typeSelect.value;
  const search = searchInput.value.trim();

  statusText.textContent = "Loading…";
  book.setLeaves([]);

  fetchSeries(type, search, 24)
    .then(list => {
      if (request !== latestRequest) return;
      showSeries(list);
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

form.addEventListener("submit", event => {
  event.preventDefault();
  loadSeries();
});
typeSelect.addEventListener("change", loadSeries);

// The header search box sends people here as series.html?q=...
searchInput.value = new URLSearchParams(location.search).get("q") || "";
loadSeries();
