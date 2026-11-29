// Landing page: a flip-through comic. Page 3 shows 3 manga and 3 manhwa.
makeBook(document.getElementById("home-book"));

// Front cover art: three random manhwa.
document.getElementById("cover-art").append(...getWallCovers().slice(0, 3).map(url => {
  const image = document.createElement("img");
  image.src = url;
  image.alt = "";
  return image;
}));

const coverRow = document.getElementById("cover-row");

function makeCover(series) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = `series.html?q=${encodeURIComponent(series.title)}`;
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

showCovers(STARTER_SERIES); // shown right away, then replaced by live data
fetchSeries("", "", 6)
  .then(list => { if (list.length) showCovers(list); })
  .catch(error => console.warn("AniList request failed:", error.message));
