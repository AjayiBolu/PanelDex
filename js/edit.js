// Edit page: edit.html?id=...  Only the owner can use it.
const postId = new URLSearchParams(location.search).get("id");

function fillForm(post) {
  for (const name of ["title", "type", "author", "genre", "coverUrl", "status", "review"]) {
    form.elements[name].value = post[name];
  }
  form.elements.rating.value = post.rating || "";
}

if (getCurrentUser()) {
  try {
    fillForm(getOwnPost(postId));
    document.getElementById("cancel-link").href = `post.html?id=${encodeURIComponent(postId)}`;
    connectPostForm(values => updatePost(postId, values));
  } catch (error) {
    form.hidden = true;
    document.getElementById("edit-message").textContent = error.message;
  }
}
