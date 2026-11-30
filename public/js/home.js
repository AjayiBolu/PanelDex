// Home page. Signed out: a flip-through comic (page 3 shows 3 manga and 3 manhwa).
// Signed in: a page to scroll through, with trending series, new logs and the most-liked reviews.
const signedIn = Boolean(getCurrentUser());

if (!signedIn) {
  makeBook(document.getElementById("home-book"));

  // Front cover art: three random manhwa.
  document.getElementById("cover-art").append(...getWallCovers().slice(0, 3).map(url => {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    return image;
  }));
}

const coverRow = document.getElementById("cover-row");

function makeCover(series) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = seriesPageUrl(series);
  link.className = "cover";

  const image = document.createElement("img");
  image.src = series.coverUrl;
  image.alt = series.title;
  image.decoding = "async"; // never hold up a page turn
  link.append(image);
  item.append(link);
  return item;
}

function showCovers(list) {
  coverRow.replaceChildren(...list.slice(0, 6).map(makeCover));
}

if (!signedIn) {
  showCovers(STARTER_SERIES); // shown right away, then replaced by live data
  fetchSeries("", "", 6)
    .then(list => { if (list.length) showCovers(list); })
    .catch(error => console.warn("AniList request failed:", error.message));
}

// ---------- Signed-in home ----------

// One cover in a sideways-scrolling shelf. line is the small text under the title.
function makeShelfItem(href, coverUrl, title, line) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = href;
  link.className = "shelf-item";

  const cover = document.createElement(coverUrl ? "img" : "div");
  cover.className = "series-cover";
  if (coverUrl) {
    cover.src = coverUrl;
    cover.alt = "";
    cover.loading = "lazy";
  }
  link.append(cover, makeText("span", "series-title", title));
  if (line) link.append(makeText("span", "series-details", line));
  item.append(link);
  return item;
}

function showTrending(type) {
  const shelf = document.getElementById(`trending-${type}`);
  const show = list => shelf.replaceChildren(...list.map(series =>
    makeShelfItem(seriesPageUrl(series), series.coverUrl, series.title, series.score ? `★ ${series.score}` : series.type)));
  show(STARTER_SERIES.filter(series => series.type.toLowerCase() === type)); // until AniList answers
  fetchType(type, "", 15, { sort: "trending" })
    .then(list => { if (list.length) show(list); })
    .catch(error => console.warn("AniList request failed:", error.message));
}

async function showJustLogged() {
  const status = document.getElementById("just-logged-status");
  const posts = await getPosts({ limit: 15 });
  document.getElementById("just-logged").replaceChildren(...posts.map(post => makeShelfItem(
    `post.html?id=${encodeURIComponent(post.id)}`, post.coverUrl, post.title,
    (post.rating ? "★".repeat(post.rating) + " " : "") + post.owner)));
  status.textContent = posts.length ? "" : "Nobody has logged anything yet. You could be first.";
}

async function showTopReviews() {
  const status = document.getElementById("top-reviews-status");
  const posts = await getPosts({ sort: "popular", reviews: 1, limit: 5 });
  document.getElementById("top-reviews").replaceChildren(...posts.map(post => makePost(post, "li")));
  status.textContent = posts.length ? "" : "No reviews yet.";
}

if (signedIn) {
  showTrending("manga");
  showTrending("manhwa");
  showJustLogged().catch(error => { document.getElementById("just-logged-status").textContent = error.message; });
  showTopReviews().catch(error => { document.getElementById("top-reviews-status").textContent = error.message; });
}
