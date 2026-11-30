// Backup list, shown only when AniList can't be reached.
const STARTER_SERIES = [
  [2, "Berserk", "Manga", "1/157897"],
  [121496, "Solo Leveling", "Manhwa", "3/222295"],
  [13, "One Piece", "Manga", "2/253146"],
  [132214, "Omniscient Reader's Viewpoint", "Manhwa", "2/238873"],
  [656, "Vagabond", "Manga", "1/259070"],
  [147272, "The Greatest Estate Developer", "Manhwa", "1/290131"],
  [1, "Monster", "Manga", "3/258224"],
  [125036, "The Horizon", "Manhwa", "1/229331"],
  [642, "Vinland Saga", "Manga", "2/188925"],
  [103237, "Wind Breaker", "Manhwa", "1/189563"],
  [25, "Fullmetal Alchemist", "Manga", "3/243675"],
  [134744, "The Legend of the Northern Blade", "Manhwa", "3/243483"]
].map(([malId, title, type, image]) => ({
  malId: malId,
  title: title,
  type: type,
  author: "",
  genre: "",
  coverUrl: `https://cdn.myanimelist.net/images/manga/${image}.jpg`,
  score: null,
  chapters: null,
  url: `https://myanimelist.net/manga/${malId}`
}));

function findStarterSeries(type, search) {
  return STARTER_SERIES.filter(series =>
    (!type || series.type.toLowerCase() === type) &&
    series.title.toLowerCase().includes(search.toLowerCase()));
}
