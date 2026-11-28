// Feed page: every post in the database, newest first.
const feedBook = makeBook(document.getElementById("feed-book"));
const feedStatus = document.getElementById("feed-status");
const feedType = document.getElementById("feed-type");
let allPosts = [];

function showFeed() {
  const posts = allPosts.filter(post => !feedType.value || post.type === feedType.value);
  feedBook.setLeaves(makeLeaves(posts.map(post => makePost(post, "li")), 4, "feed-panels"));
  feedStatus.textContent = posts.length
    ? `${posts.length} ${posts.length === 1 ? "post" : "posts"}`
    : "Nothing here yet. Log a series to get started.";
}

async function loadFeed() {
  feedStatus.textContent = "Loading…";
  const copied = await importBrowserPosts();
  allPosts = await getPosts();
  showFeed();
  if (copied) feedStatus.textContent += ` (copied ${copied} of your older posts into the database)`;
}

if (getCurrentUser()) {
  feedType.addEventListener("change", showFeed);
  loadFeed().catch(error => { feedStatus.textContent = error.message; });
}
