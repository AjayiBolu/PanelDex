// The manga/manhwa form shared by the create and edit pages.
const form = document.getElementById("post-form");
const errorText = form.querySelector(".form-error");

// A series you only plan to read doesn't need a rating or review yet.
function updateRequiredFields() {
  const required = form.elements.status.value !== "Plan to read";
  form.elements.rating.required = required;
  form.elements.review.required = required;
}

// save gets the form values and returns the saved post, or throws a readable error.
function connectPostForm(save) {
  updateRequiredFields();
  form.elements.status.addEventListener("change", updateRequiredFields);

  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const post = save(Object.fromEntries(new FormData(form)));
      location.replace(`post.html?id=${encodeURIComponent(post.id)}`);
    } catch (error) {
      errorText.textContent = error.message;
    }
  });
}
