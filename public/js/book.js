// Page turning. It loads in <head> after js/auth.js, so the pagereveal listener is ready in time.
// The comic book is the signed-out experience. Signed-in readers get a normal full-width site
// that scrolls: no page turns between or inside pages.
const CHAPTERS = ["index.html", "login.html", "series.html", "series-detail.html", "feed.html", "post.html", "new.html", "edit.html"];
const SCROLL_MODE = Boolean(getCurrentUser());

// Moving between HTML pages: CSS view transitions turn the page (see style.css).
// This only tells CSS when we are going backwards in the book.
window.addEventListener("pagereveal", event => {
  const from = window.navigation && navigation.activation && navigation.activation.from;
  if (!event.viewTransition) return;
  if (SCROLL_MODE) return event.viewTransition.skipTransition();
  if (!from || !from.url) return;
  const chapter = url => CHAPTERS.indexOf(new URL(url).pathname.split("/").pop() || "index.html");
  if (chapter(location.href) < chapter(from.url)) event.viewTransition.types.add("back");
});

// Moving between pages inside one HTML page. holder's children are the pages ("leaves").
// Turn with the buttons, the left/right arrow keys, or a swipe.
function makeBook(holder) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const turn = [
    { transform: "perspective(1800px) rotateY(0deg)", opacity: 1 },
    { transform: "perspective(1800px) rotateY(-80deg)", opacity: 1, offset: 0.8 },
    { transform: "perspective(1800px) rotateY(-100deg)", opacity: 0 }
  ];
  let leaves = [];
  let current = 0;
  let finishTurn = null;

  const controls = document.createElement("nav");
  controls.className = "page-turner";
  controls.setAttribute("aria-label", "Turn pages");
  const back = document.createElement("button");
  const next = document.createElement("button");
  const status = document.createElement("span");
  back.type = next.type = "button";
  back.className = next.className = "btn";
  back.textContent = "◀ Back";
  next.textContent = "Turn page ▶";
  status.setAttribute("role", "status");
  controls.append(back, status, next);

  function updateControls() {
    controls.hidden = SCROLL_MODE || leaves.length < 2;
    back.disabled = current === 0;
    next.disabled = current === leaves.length - 1;
    status.textContent = `Page ${current + 1} of ${leaves.length}`;
  }

  function goTo(index) {
    if (SCROLL_MODE) return;
    if (index < 0 || index >= leaves.length || index === current) return;
    if (finishTurn) finishTurn(); // someone is flipping fast

    const oldLeaf = leaves[current];
    const newLeaf = leaves[index];
    const forward = index > current;
    current = index;
    newLeaf.hidden = false;
    updateControls();
    if (holder.getBoundingClientRect().top < 0) holder.scrollIntoView();

    if (calm.matches) {
      oldLeaf.hidden = true;
      return;
    }

    const moving = forward ? oldLeaf : newLeaf;
    moving.classList.add("turning");
    oldLeaf.inert = true;
    const animation = moving.animate(turn, {
      duration: 600,
      easing: "ease-in-out",
      direction: forward ? "normal" : "reverse"
    });
    finishTurn = () => {
      finishTurn = null;
      animation.onfinish = null;
      animation.cancel();
      moving.classList.remove("turning");
      oldLeaf.inert = false;
      oldLeaf.hidden = true;
    };
    animation.onfinish = finishTurn;
  }

  function setLeaves(list) {
    if (finishTurn) finishTurn();
    leaves = list;
    current = 0;
    leaves.forEach((leaf, index) => {
      leaf.classList.add("leaf");
      leaf.hidden = !SCROLL_MODE && index !== 0; // scroll mode shows every page, one after another
    });
    holder.replaceChildren(...leaves);
    updateControls();
  }

  back.addEventListener("click", () => goTo(current - 1));
  next.addEventListener("click", () => goTo(current + 1));

  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.closest("input, textarea, select")) return;
    if (event.key === "ArrowRight") goTo(current + 1);
    if (event.key === "ArrowLeft") goTo(current - 1);
  });

  let startX = 0;
  let startY = 0;
  holder.addEventListener("touchstart", event => {
    startX = event.changedTouches[0].clientX;
    startY = event.changedTouches[0].clientY;
  }, { passive: true });
  holder.addEventListener("touchend", event => {
    const moveX = event.changedTouches[0].clientX - startX;
    const moveY = event.changedTouches[0].clientY - startY;
    if (Math.abs(moveX) < 60 || Math.abs(moveX) < Math.abs(moveY) * 2) return;
    goTo(current + (moveX < 0 ? 1 : -1));
  }, { passive: true });

  holder.classList.add(SCROLL_MODE ? "scroll-pages" : "leaves");
  holder.after(controls);
  setLeaves([...holder.children]);
  return { setLeaves };
}

// Splits cards into pages: makeLeaves(cards, 8, "series-grid") gives one <ul> per 8 cards.
// In scroll mode everything goes in one long page.
function makeLeaves(cards, perPage, className) {
  if (SCROLL_MODE) perPage = Infinity;
  const leaves = [];
  for (let i = 0; i < cards.length; i += perPage) {
    const leaf = document.createElement("ul");
    leaf.className = className;
    leaf.append(...cards.slice(i, i + perPage));
    leaves.push(leaf);
  }
  return leaves;
}
