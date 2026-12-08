// Loads and saves posts through the server's MySQL database (see lib/app.js). Needs js/auth.js.
// Every function returns a promise, because each one waits for the server.
// The server checks the values and who owns each post; these functions pass its answers along.

// Posts, newest first. options can narrow it down (all optional):
//   { series: anilistId, title: "Berserk" }  only posts about one series
//   { sort: "popular" }                      most liked first
//   { reviews: 1 }                           only posts with a written review
//   { limit: 12 }                            at most 12
function getPosts(options = {}) {
  const query = new URLSearchParams(options).toString();
  return callServer("GET", "/api/posts" + (query ? `?${query}` : ""));
}

// Like (liked = true) or un-like a review. Returns the post with its new like count.
function likePost(id, liked) {
  return callServer(liked ? "POST" : "DELETE", `/api/posts/${encodeURIComponent(id)}/like`, {});
}

// One post, or null if it doesn't exist.
function getPost(id) {
  return callServer("GET", `/api/posts/${encodeURIComponent(id)}`).catch(error => {
    if (/doesn’t exist/.test(error.message)) return null;
    throw error;
  });
}

function isOwner(post) {
  return post.owner === getCurrentUser();
}

// A post the current user may change, or a readable error.
async function getOwnPost(id) {
  const post = await getPost(id);
  if (!post) throw new Error("This post doesn’t exist. It may have been deleted.");
  if (!isOwner(post)) throw new Error("You can only change your own posts.");
  return post;
}

function createPost(values) {
  return callServer("POST", "/api/posts", values);
}

function updatePost(id, values) {
  return callServer("PUT", `/api/posts/${encodeURIComponent(id)}`, values);
}

function deletePost(id) {
  return callServer("DELETE", `/api/posts/${encodeURIComponent(id)}`, {});
}

// Older versions saved posts in the browser (localStorage). This copies the signed-in user's
// saved posts into the database once, so nothing written before the move is lost.
async function importBrowserPosts() {
  const saved = JSON.parse(localStorage.getItem("panelDexPosts") || "[]");
  const mine = saved.filter(isOwner).reverse(); // oldest first, so the newest ends up on top
  const failed = [];
  for (const post of mine) {
    await createPost(post).catch(error => {
      console.warn(`Couldn't copy “${post.title}”:`, error.message);
      failed.push(post); // kept in the browser, so nothing is lost
    });
  }
  const others = saved.filter(post => !isOwner(post)).concat(failed);
  if (others.length) localStorage.setItem("panelDexPosts", JSON.stringify(others));
  else localStorage.removeItem("panelDexPosts");
  return mine.length - failed.length;
}
