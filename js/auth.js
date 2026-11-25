// Accounts, login session and the guard for protected pages.
// Load this in <head> on every page so logged-in/out links never flash.
// Class-project login: everything lives in this browser, so it is not real security.
const USERS_KEY = "panelDexUsers";
const SESSION_KEY = "currentUser";
const PROTECTED_PAGES = /^(feed|new|post|edit)\.html(\?.*)?$/;

function getUsers() {
  return JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
}

function findUser(username) {
  const name = username.trim().toLowerCase();
  return getUsers().find(user => user.username.toLowerCase() === name);
}

// Returns the logged-in username, or null.
function getCurrentUser() {
  const username = localStorage.getItem(SESSION_KEY);
  return username && findUser(username) ? username : null;
}

// Passwords are never saved, only a salted PBKDF2 hash of them.
async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function register(username, password) {
  username = username.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    throw new Error("Usernames need 3–20 letters, numbers or underscores.");
  }
  if (password.length < 8) throw new Error("Passwords need at least 8 characters.");
  if (findUser(username)) throw new Error("That username is taken.");

  const salt = crypto.randomUUID();
  const passwordHash = await hashPassword(password, salt);
  const users = getUsers();
  users.push({ username, salt, passwordHash });
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
  localStorage.setItem(SESSION_KEY, username);
}

async function login(username, password) {
  const user = findUser(username);
  if (!user || await hashPassword(password, user.salt) !== user.passwordHash) {
    throw new Error("Wrong username or password.");
  }
  localStorage.setItem(SESSION_KEY, user.username);
}

function logout() {
  localStorage.removeItem(SESSION_KEY);
  location.replace("login.html");
}

// Where to go after login. Only our own protected pages are allowed.
function getNextPage() {
  const next = new URLSearchParams(location.search).get("next") || "";
  return PROTECTED_PAGES.test(next) ? next : "feed.html";
}

// Call in <head> of every protected page. Hides the page and redirects if logged out.
function requireLogin() {
  if (!getCurrentUser()) {
    document.documentElement.hidden = true;
    const page = location.pathname.split("/").pop() + location.search;
    location.replace(`login.html?next=${encodeURIComponent(page)}`);
    return;
  }
  // Check again if the Back button restores this page, or another tab logs out.
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  window.addEventListener("storage", event => { if (event.key === SESSION_KEY) location.reload(); });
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
