// Saves and loads posts in localStorage. Needs js/auth.js.
const POSTS_KEY = "panelDexPosts";
const POST_TYPES = ["Manga", "Manhwa"];
const POST_STATUSES = ["Reading", "Completed", "Plan to read"];

// Newest first. Logged-out visitors get nothing.
function getPosts() {
  if (!getCurrentUser()) return [];
  return JSON.parse(localStorage.getItem(POSTS_KEY) || "[]")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function getPost(id) {
  return getPosts().find(post => post.id === id);
}

function isOwner(post) {
  return post.owner === getCurrentUser();
}

function savePosts(posts) {
  localStorage.setItem(POSTS_KEY, JSON.stringify(posts));
}

// Finds a post the current user may change, or throws a readable error.
function getOwnPost(id) {
  if (!getCurrentUser()) throw new Error("Please sign in first.");
  const post = getPost(id);
  if (!post) throw new Error("This post doesn’t exist. It may have been deleted.");
  if (!isOwner(post)) throw new Error("You can only change your own posts.");
  return post;
}

// Cleans form values and throws a readable error if something is wrong.
function checkPost(values) {
  const post = {
    title: values.title.trim(),
    type: values.type,
    author: values.author.trim(),
    genre: values.genre.trim(),
    coverUrl: values.coverUrl.trim(),
    status: values.status,
    rating: values.rating ? Number(values.rating) : null,
    review: values.review.trim()
  };

  if (!post.title) throw new Error("Please enter a title.");
  if (!POST_TYPES.includes(post.type)) throw new Error("Please choose manga or manhwa.");
  if (!POST_STATUSES.includes(post.status)) throw new Error("Please choose a status.");
  if (post.coverUrl && !/^https?:\/\//i.test(post.coverUrl)) {
    throw new Error("The cover link must start with http:// or https://.");
  }
  if (post.rating !== null && ![1, 2, 3, 4, 5].includes(post.rating)) {
    throw new Error("Ratings go from 1 to 5.");
  }
  if (post.status !== "Plan to read" && (!post.rating || !post.review)) {
    throw new Error("Please add a rating and a review.");
  }
  return post;
}

function createPost(values) {
  const owner = getCurrentUser();
  if (!owner) throw new Error("Please sign in first.");

  const now = new Date().toISOString();
  const post = { id: crypto.randomUUID(), ...checkPost(values), owner, createdAt: now, updatedAt: now };
  savePosts([post, ...getPosts()]);
  return post;
}

function updatePost(id, values) {
  const updated = { ...getOwnPost(id), ...checkPost(values), updatedAt: new Date().toISOString() };
  savePosts(getPosts().map(post => post.id === id ? updated : post));
  return updated;
}

function deletePost(id) {
  getOwnPost(id);
  savePosts(getPosts().filter(post => post.id !== id));
}
