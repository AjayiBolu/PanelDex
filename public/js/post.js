// Post page: post.html?id=...  Shows one post; the owner can edit or delete it.
const postId = new URLSearchParams(location.search).get("id");
const postMessage = document.getElementById("post-message");
const ownerActions = document.getElementById("owner-actions");

async function showPost() {
  const post = await getPost(postId);
  if (!post) {
    postMessage.textContent = "This post doesn’t exist. It may have been deleted.";
    return;
  }

  document.title = `${post.title} — Panel Dex`;
  document.getElementById("post").replaceChildren(makePost(post, "article"));
  ownerActions.hidden = !isOwner(post);
  document.getElementById("edit-link").href = `edit.html?id=${encodeURIComponent(postId)}`;

  const deleteButton = document.getElementById("delete-button");
  deleteButton.addEventListener("click", async () => {
    if (!confirm(`Delete your post about “${post.title}”? This can’t be undone.`)) return;
    deleteButton.disabled = true;
    try {
      await deletePost(postId);
      location.replace("feed.html");
    } catch (error) {
      postMessage.textContent = error.message;
      deleteButton.disabled = false;
    }
  });
}

if (getCurrentUser()) {
  showPost().catch(error => { postMessage.textContent = error.message; });
}
