// Edit page: edit.html?id=...  Only the owner can use it.
const postId = new URLSearchParams(location.search).get("id");

function fillForm(post) {
  for (const name of ["title", "type", "author", "genre", "coverUrl", "status", "review"]) {
    form.elements[name].value = post[name];
  }
  form.elements.rating.value = post.rating || "";
  form.elements.seriesId.value = post.seriesId || "";
}

if (getCurrentUser()) {
  form.hidden = true; // shown once the post has loaded
  getOwnPost(postId)
    .then(post => {
      fillForm(post);
      form.hidden = false;
      document.getElementById("cancel-link").href = `post.html?id=${encodeURIComponent(postId)}`;
      connectPostForm(values => updatePost(postId, values));
    })
    .catch(error => {
      document.getElementById("edit-message").textContent = error.message;
    });
}
