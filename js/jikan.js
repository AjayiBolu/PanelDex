// Talks to the Jikan API (an unofficial, read-only MyAnimeList API).
// Docs: https://docs.api.jikan.moe/   Limits: 3 requests/second, 60/minute.
const JIKAN_URL = "https://api.jikan.moe/v4";

// Keeps only the fields Panel Dex uses. Jikan sends null for anything unknown.
function cleanSeries(item) {
  return {
    malId: item.mal_id,
    title: item.title_english || item.title,
    type: item.type,
    author: item.authors.map(author => author.name).join(" & "),
    genre: item.genres.map(genre => genre.name).join(", "),
    coverUrl: item.images.jpg.large_image_url || item.images.jpg.image_url || "",
    score: item.score,
    chapters: item.chapters,
    url: item.url
  };
}

// Gets one type ("manga" or "manhwa"). An empty search returns the most popular series.
function fetchType(type, search, limit) {
  const params = new URLSearchParams({ type: type, limit: limit, sfw: "true" });
  if (search) {
    params.set("q", search);
  } else {
    params.set("order_by", "members");
    params.set("sort", "desc");
  }

  return fetch(`${JIKAN_URL}/manga?${params}`, { signal: AbortSignal.timeout(6000) })
    .then(response => {
      if (!response.ok) throw new Error(`Jikan returned status ${response.status}`);
      return response.json();
    })
    .then(data => data.data.map(cleanSeries));
}

// type is "manga", "manhwa" or "" for both.
// Jikan accepts one type per request, so "both" makes two and alternates the results.
function fetchSeries(type, search, limit) {
  if (type) return fetchType(type, search, limit);

  const half = Math.ceil(limit / 2);
  return Promise.all([fetchType("manga", search, half), fetchType("manhwa", search, half)])
    .then(([manga, manhwa]) => {
      const mixed = [];
      for (let i = 0; i < half; i++) {
        if (manga[i]) mixed.push(manga[i]);
        if (manhwa[i]) mixed.push(manhwa[i]);
      }
      return mixed;
    });
}
