// Talks to the AniList API (free, read-only, no key needed).
// Docs: https://docs.anilist.co/   Limit: about 90 requests a minute.
// Manga = Japanese (JP), manhwa = Korean (KR). AniList can't tell them apart by type alone.
const ANILIST_URL = "https://graphql.anilist.co";

const SERIES_QUERY = `
  query ($search: String, $country: CountryCode, $sort: [MediaSort], $perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(search: $search, type: MANGA, countryOfOrigin: $country, isAdult: false, sort: $sort) {
        id
        title { romaji english }
        coverImage { large }
        genres
        averageScore
        chapters
        staff(perPage: 2) { nodes { name { full } } }
        siteUrl
      }
    }
  }`;

const COUNTRY_CODES = { manga: "JP", manhwa: "KR" };

// Keeps only the fields Panel Dex uses. AniList sends null for anything unknown.
function cleanSeries(item, type) {
  return {
    malId: item.id,
    title: item.title.english || item.title.romaji,
    type: type === "manhwa" ? "Manhwa" : "Manga",
    author: item.staff.nodes.map(person => person.name.full).join(" & "),
    genre: item.genres.join(", "),
    coverUrl: item.coverImage.large || "",
    score: item.averageScore ? item.averageScore / 10 : null, // AniList scores go to 100; show out of 10
    chapters: item.chapters,
    url: item.siteUrl
  };
}

// Gets one type ("manga" or "manhwa"). An empty search returns the most popular series.
function fetchType(type, search, limit) {
  const variables = {
    search: search || null,
    country: COUNTRY_CODES[type],
    sort: search ? ["SEARCH_MATCH"] : ["POPULARITY_DESC"],
    perPage: limit
  };

  return fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ query: SERIES_QUERY, variables: variables }),
    signal: AbortSignal.timeout(6000)
  })
    .then(response => {
      if (!response.ok) throw new Error(`AniList returned status ${response.status}`);
      return response.json();
    })
    .then(data => {
      if (data.errors) throw new Error(data.errors[0].message);
      return data.data.Page.media.map(item => cleanSeries(item, type));
    });
}

// type is "manga", "manhwa" or "" for both.
// "Both" makes two requests and alternates the results, so each type gets an equal share.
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
