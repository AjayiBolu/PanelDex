// Feed page: every post on this browser, newest first.
const feedBook = makeBook(document.getElementById("feed-book"));
const feedStatus = document.getElementById("feed-status");
const feedType = document.getElementById("feed-type");

function showFeed() {
  const posts = getPosts().filter(post => !feedType.value || post.type === feedType.value);
  feedBook.setLeaves(makeLeaves(posts.map(post => makePost(post, "li")), 4, "feed-panels"));
  feedStatus.textContent = posts.length
    ? `${posts.length} ${posts.length === 1 ? "post" : "posts"}`
    : "Nothing here yet. Log a series to get started.";
}

if (getCurrentUser()) {
  feedType.addEventListener("change", showFeed);
  showFeed();
}
