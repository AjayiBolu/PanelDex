// Loads and saves posts through the server's SQL database (see server.py). Needs js/auth.js.
// Every function returns a promise, so use .then() or await.
// The server checks the values and who owns each post; these just pass the answers along.

// Every post, newest first.
function getPosts() {
  return callServer("GET", "/api/posts");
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

// Older versions saved posts in this browser. Copies your own into the database once.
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
