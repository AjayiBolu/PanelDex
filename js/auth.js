// Sign-in state for every page. Load this in <head>.
// Accounts and posts live in the server's SQL database (see server.py and schema.sql).
// The server marks the page with <html data-user="name"> when someone is signed in.
// Pages we may send someone to after they sign in.
const SAFE_NEXT_PAGES = /^(index|series|series-detail|feed|new|post|edit)\.html(\?.*)?$/;
const logoutChannel = "BroadcastChannel" in window ? new BroadcastChannel("panel-dex-auth") : null;

// Older versions kept accounts in this browser. They now live in the database.
localStorage.removeItem("panelDexUsers");
localStorage.removeItem("currentUser");

// Returns the signed-in username, or null.
function getCurrentUser() {
  return document.documentElement.dataset.user || null;
}

// Shown when the page didn't come from server.py (for example VS Code's Live Server,
// which can only send files and has no database).
const SERVER_HELP = "Accounts need the Panel Dex server. Start it with “python3 server.py” " +
  "(from Windows: “wsl python3 server.py”), then open http://localhost:8000";

// True if the server.py API is answering this page.
async function serverIsRunning() {
  if (location.protocol === "file:") return false;
  try {
    const response = await fetch("/api/me");
    return (response.headers.get("Content-Type") || "").includes("application/json");
  } catch (error) {
    return false;
  }
}

// Talks to the server's API and returns its JSON answer, or throws a readable error.
async function callServer(method, path, data) {
  if (location.protocol === "file:") throw new Error(SERVER_HELP);
  const options = { method, headers: { "Content-Type": "application/json" } };
  if (data !== undefined) options.body = JSON.stringify(data);

  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    throw new Error("Can’t reach the Panel Dex server. Is server.py still running?");
  }
  // Anything but JSON means another program served this page, not server.py.
  if (!(response.headers.get("Content-Type") || "").includes("application/json")) {
    throw new Error(SERVER_HELP);
  }
  const answer = await response.json().catch(() => ({}));
  // Signed out in the meantime (for example the session ran out): go sign in again.
  if (response.status === 401 && path.startsWith("/api/posts")) {
    const page = location.pathname.split("/").pop() + location.search;
    location.replace(`login.html?next=${encodeURIComponent(page)}`);
  }
  if (!response.ok) throw new Error(answer.error || "Something went wrong. Please try again.");
  return answer;
}

function sendToServer(path, data) {
  return callServer("POST", path, data);
}

// remember = true keeps you signed in for 30 days, even after closing the browser.
function register(username, password, remember) {
  return sendToServer("/api/register", { username, password, remember });
}

function login(username, password, remember) {
  return sendToServer("/api/login", { username, password, remember });
}

async function logout() {
  await sendToServer("/api/logout", {}).catch(() => {});
  if (logoutChannel) logoutChannel.postMessage("logout");
  location.replace("login.html");
}

// Where to go after login. Only our own protected pages are allowed.
function getNextPage() {
  const next = new URLSearchParams(location.search).get("next") || "";
  return SAFE_NEXT_PAGES.test(next) ? next : "index.html"; // the signed-in home page
}

// Call in <head> of every protected page. The server already blocks signed-out visitors;
// this is a backup that hides the page and redirects.
function requireLogin() {
  if (!getCurrentUser()) {
    document.documentElement.hidden = true;
    const page = location.pathname.split("/").pop() + location.search;
    location.replace(`login.html?next=${encodeURIComponent(page)}`);
    return;
  }
  // Ask the server again if the Back button restores this page, or another tab logs out.
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  if (logoutChannel) logoutChannel.addEventListener("message", () => location.reload());
}

// CSS uses these classes to show .only-in or .only-out elements.
document.documentElement.classList.add(getCurrentUser() ? "logged-in" : "logged-out");

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("[data-username]").forEach(element => {
    element.textContent = getCurrentUser() || "";
  });
  document.querySelectorAll("[data-logout]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      logout();
    });
  });
});
