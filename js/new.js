// Create page. The Series page can pre-fill it: new.html?title=...&type=...
function prefillForm() {
  const params = new URLSearchParams(location.search);
  for (const name of ["title", "type", "author", "genre", "coverUrl", "seriesId"]) {
    if (params.has(name)) form.elements[name].value = params.get(name);
  }
}

if (getCurrentUser()) {
  prefillForm();
  connectPostForm(createPost);
}
