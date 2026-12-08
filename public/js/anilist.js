// Talks to the AniList API (free, read-only, no key needed).
// Docs: https://docs.anilist.co/   Limit: about 90 requests a minute.
// Manga = Japanese (JP), manhwa = Korean (KR). AniList can't tell them apart by type alone.
const ANILIST_URL = "https://graphql.anilist.co";

const SERIES_QUERY = `
  query ($search: String, $country: CountryCode, $sort: [MediaSort], $perPage: Int, $page: Int) {
    Page(page: $page, perPage: $perPage) {
      media(search: $search, type: MANGA, countryOfOrigin: $country, isAdult: false, sort: $sort) {
        id
        idMal
        countryOfOrigin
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

// One series with its description, by AniList id or by MyAnimeList id (the starter list uses those).
const ONE_SERIES_QUERY = `
  query ($id: Int, $idMal: Int) {
    Media(id: $id, idMal: $idMal, type: MANGA) {
      id
      idMal
      countryOfOrigin
      isAdult
      title { romaji english }
      coverImage { extraLarge large }
      bannerImage
      genres
      averageScore
      chapters
      status
      description(asHtml: false)
      startDate { year }
      staff(perPage: 2) { nodes { name { full } } }
      siteUrl
    }
  }`;

const COUNTRY_CODES = { manga: "JP", manhwa: "KR" };

// Keeps only the fields Panel Dex uses. AniList sends null for anything unknown.
// id is AniList's id; malId is MyAnimeList's (the starter list only has that one).
function cleanSeries(item, type) {
  return {
    id: item.id,
    malId: item.idMal,
    title: item.title.english || item.title.romaji,
    type: (type || (item.countryOfOrigin === "KR" ? "manhwa" : "manga")) === "manhwa" ? "Manhwa" : "Manga",
    author: item.staff.nodes.map(person => person.name.full).join(" & "),
    genre: item.genres.join(", "),
    coverUrl: item.coverImage.large || "",
    score: item.averageScore ? item.averageScore / 10 : null, // AniList scores go to 100; show out of 10
    chapters: item.chapters,
    url: item.siteUrl
  };
}

// Sends one GraphQL query to AniList and returns its data.
function askAniList(query, variables) {
  return fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ query: query, variables: variables }),
    signal: AbortSignal.timeout(6000)
  })
    .then(response => {
      if (!response.ok) throw new Error(`AniList returned status ${response.status}`);
      return response.json();
    })
    .then(data => {
      if (data.errors) throw new Error(data.errors[0].message);
      return data.data;
    });
}

// Gets one type ("manga" or "manhwa"). An empty search returns the most popular series.
// options.page picks the page of results (1, 2, ...); options.sort "trending" gives what's hot right now.
function fetchType(type, search, limit, options = {}) {
  const variables = {
    search: search || null,
    country: COUNTRY_CODES[type],
    sort: search ? ["SEARCH_MATCH"] : [options.sort === "trending" ? "TRENDING_DESC" : "POPULARITY_DESC"],
    perPage: limit,
    page: options.page || 1
  };
  return askAniList(SERIES_QUERY, variables)
    .then(data => data.Page.media.map(item => cleanSeries(item, type)));
}

// One series with its description. Pass { id } (AniList) or { malId } (MyAnimeList).
function fetchOneSeries({ id, malId }) {
  const variables = id ? { id: Number(id) } : { idMal: Number(malId) };
  return askAniList(ONE_SERIES_QUERY, variables).then(data => {
    const item = data.Media;
    if (!item || item.isAdult) throw new Error("Series not found.");
    const series = cleanSeries({ ...item, coverImage: { large: item.coverImage.extraLarge || item.coverImage.large } });
    // AniList descriptions can hold little bits of HTML like <br> and <i>; keep only the words.
    series.description = (item.description || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\n\s*\n\s*/g, "\n\n") // at most one empty line between paragraphs
      .trim();
    series.status = item.status;
    series.year = item.startDate && item.startDate.year;
    series.banner = item.bannerImage || "";
    return series;
  });
}

// Where a series card links to: Panel Dex's own series page, with the title as a backup.
function seriesPageUrl(series) {
  const key = series.id ? { id: series.id } : { mal: series.malId };
  return "series-detail.html?" + new URLSearchParams({ ...key, title: series.title });
}

// type is "manga", "manhwa" or "" for both.
// "Both" makes two requests and alternates the results, so each type gets an equal share.
function fetchSeries(type, search, limit, options = {}) {
  if (type) return fetchType(type, search, limit, options);

  const half = Math.ceil(limit / 2);
  return Promise.all([fetchType("manga", search, half, options), fetchType("manhwa", search, half, options)])
    .then(([manga, manhwa]) => {
      const mixed = [];
      for (let i = 0; i < half; i++) {
        if (manga[i]) mixed.push(manga[i]);
        if (manhwa[i]) mixed.push(manhwa[i]);
      }
      return mixed;
    });
}
