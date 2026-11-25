// Builds the HTML for one post. Used by the feed and the post page.
const RATING_SOUNDS = ["", "Thud", "Meh", "Bam!", "Pow!", "Kaboom!"];

function makeText(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text; // textContent keeps user text from running as code
  return element;
}

// tag is "li" in the feed (title links to the post) or "article" on the post page.
function makePost(post, tag) {
  const item = document.createElement(tag);
  item.className = "post-card";

  const cover = document.createElement(post.coverUrl ? "img" : "div");
  cover.className = "series-cover";
  if (post.coverUrl) {
    cover.src = post.coverUrl;
    cover.alt = "";
    cover.loading = "lazy";
  }

  const inFeed = tag === "li";
  const title = makeText(inFeed ? "h2" : "h1", "post-title", inFeed ? "" : post.title);
  if (inFeed) {
    const link = makeText("a", "", post.title);
    link.href = `post.html?id=${encodeURIComponent(post.id)}`;
    title.append(link);
  }

  const body = document.createElement("div");
  body.append(
    title,
    makeText("p", "series-details", [post.type, post.status, post.author, post.genre].filter(Boolean).join(" · "))
  );
  if (post.rating) {
    const stars = makeText("p", "post-rating", "★".repeat(post.rating) + "☆".repeat(5 - post.rating));
    stars.setAttribute("role", "img");
    stars.setAttribute("aria-label", `${post.rating} out of 5`);
    const sound = makeText("p", "burst rating-burst", RATING_SOUNDS[post.rating]);
    sound.setAttribute("aria-hidden", "true");
    item.append(sound);
    body.append(stars);
  }
  if (post.review) {
    // The feed shows the start of a long review; the post page shows all of it.
    const long = inFeed && post.review.length > 220;
    const review = long ? post.review.slice(0, 220).trimEnd() + "…" : post.review;
    body.append(makeText("p", "bubble post-review", review));
  }

  const date = new Date(post.createdAt).toLocaleDateString();
  const edited = post.updatedAt !== post.createdAt ? " (edited)" : "";
  body.append(makeText("p", "series-details", `Logged by ${post.owner} on ${date}${edited}`));

  item.append(cover, body);
  return item;
}
