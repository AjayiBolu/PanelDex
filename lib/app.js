// Panel Dex server: sends the pages and runs the JSON API. Data lives in MySQL (lib/db.js).
// The same code runs on Vercel (through api/index.js) and locally (through server.js).
//
// API (all JSON):
//   POST   /api/register  /api/login  /api/logout
//   GET    /auth/google  /auth/google/callback   (Google sign-in, redirects)
//   GET    /api/me
//   GET    /api/posts            posts, newest first             (signed in)
//          ?series=<id>&title=<t>   only posts about one series (AniList id; title for posts without one)
//          ?sort=popular            most liked first
//          ?reviews=1               leave out "Plan to read" logs without a review
//          ?limit=<n>               at most n posts
//   GET    /api/posts/<id>       one post                        (signed in)
//   POST   /api/posts            create a post                   (signed in)
//   PUT    /api/posts/<id>       update a post                   (signed in, owner only)
//   DELETE /api/posts/<id>       delete a post                   (signed in, owner only)
//   POST   /api/posts/<id>/like  like another user's review      (signed in)
//   DELETE /api/posts/<id>/like  remove a like                   (signed in)
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const { query, ensureTables, sqlTime, isoTime } = require("./db");

const pbkdf2 = promisify(crypto.pbkdf2);

const PAGES_DIR = path.join(__dirname, "..", "pages");
const PAGES = new Set(["index", "login", "series", "series-detail", "feed", "new", "post", "edit"]);
// Pages that need a signed-in user. Visitors are sent to the login page first.
const PROTECTED_PAGES = new Set(["feed", "new", "post", "edit", "series-detail"]);

const COOKIE_NAME = "panel_dex_session";
const OAUTH_STATE_COOKIE = "panel_dex_oauth_state"; // checks that Google's reply belongs to our request
const REMEMBER_DAYS = 30;       // "Keep me signed in" lasts this long
const SHORT_SESSION_HOURS = 12; // otherwise the session ends when the browser closes, or after this
const HASH_ITERATIONS = 600000;
const NO_PASSWORD = "google-sign-in"; // stored for Google accounts; never matches a password

const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
const POST_URL = /^\/api\/posts(?:\/(\d{1,9}))?$/;
const LIKE_URL = /^\/api\/posts\/(\d{1,9})\/like$/;
const POST_TYPES = ["Manga", "Manhwa"];
const POST_STATUSES = ["Reading", "Completed", "Plan to read"];

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

const NOT_FOUND = "This post doesn’t exist. It may have been deleted.";

// Every post query uses these columns. The one ? is the signed-in user's id (for liked_by_me).
const POST_COLUMNS = `posts.id, users.username AS owner, posts.title, posts.type, posts.author,
  posts.genre, posts.cover_url, posts.status, posts.rating, posts.review,
  posts.created_at, posts.updated_at, posts.series_id,
  (SELECT COUNT(*) FROM likes WHERE likes.post_id = posts.id) AS likes,
  EXISTS (SELECT 1 FROM likes WHERE likes.post_id = posts.id AND likes.user_id = ?) AS liked_by_me`;

// ---------- Small helpers ----------

function sendJson(res, status, data, cookies = []) {
  const body = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  res.end(body);
}

function redirect(res, location, cookies = []) {
  res.statusCode = 302;
  res.setHeader("Location", location);
  res.setHeader("Cache-Control", "no-store");
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  res.end();
}

function sendNotFound(res) {
  res.statusCode = 404;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("Not found");
}

function readCookies(req) {
  const jar = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0) jar[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return jar;
}

// Cookies get the Secure flag on https (Vercel), so they are never sent unencrypted.
function isHttps(req) {
  return (req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
}

function siteOrigin(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  return `${isHttps(req) ? "https" : "http"}://${host}`;
}

function cookie(req, name, value, maxAgeSeconds, cookiePath = "/") {
  let text = `${name}=${value}; Path=${cookiePath}; HttpOnly; SameSite=Lax`;
  if (isHttps(req)) text += "; Secure";
  // With Max-Age the browser keeps the cookie after it closes; without it, it doesn't.
  if (maxAgeSeconds !== null) text += `; Max-Age=${maxAgeSeconds}`;
  return text;
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

// ---------- Passwords and sessions ----------

// Stored as pbkdf2_sha256$<iterations>$<salt>$<hex>, so the settings used for each hash travel with it.
async function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const digest = await pbkdf2(password, salt, HASH_ITERATIONS, 32, "sha256");
  return `pbkdf2_sha256$${HASH_ITERATIONS}$${salt}$${digest.toString("hex")}`;
}

async function passwordMatches(password, stored) {
  if (!stored.startsWith("pbkdf2_sha256$")) return false; // Google accounts have no password
  const [, iterations, salt, expected] = stored.split("$");
  const digest = await pbkdf2(password, salt, Number(iterations), 32, "sha256");
  const expectedBytes = Buffer.from(expected, "hex");
  return expectedBytes.length === digest.length && crypto.timingSafeEqual(digest, expectedBytes);
}

// Checked when a username doesn't exist, so a wrong username takes as long as a wrong password.
const dummyHash = hashPassword(crypto.randomBytes(8).toString("hex"));

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function startSession(userId, remember) {
  const token = crypto.randomBytes(32).toString("base64url");
  const hours = remember ? REMEMBER_DAYS * 24 : SHORT_SESSION_HOURS;
  const expires = new Date(Date.now() + hours * 3600 * 1000);
  await query(
    "INSERT INTO sessions (token_hash, user_id, remember_me, created_at, expires_at) VALUES (?, ?, ?, UTC_TIMESTAMP(), ?)",
    [hashToken(token), userId, remember ? 1 : 0, sqlTime(expires)]
  );
  await query("DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()");
  return token;
}

function sessionCookie(req, token, remember) {
  return cookie(req, COOKIE_NAME, token, remember ? REMEMBER_DAYS * 24 * 3600 : null);
}

// Returns the signed-in user ({ id, username }), or null.
async function signedIn(req) {
  const token = readCookies(req)[COOKIE_NAME];
  if (!token) return null;
  const rows = await query(
    `SELECT users.id, users.username FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires_at > UTC_TIMESTAMP()`,
    [hashToken(token)]
  );
  return rows[0] || null;
}

// ---------- Posts ----------

function postJson(row) {
  return {
    id: String(row.id), owner: row.owner, title: row.title, type: row.type,
    author: row.author, genre: row.genre, coverUrl: row.cover_url,
    status: row.status, rating: row.rating, review: row.review,
    createdAt: isoTime(row.created_at), updatedAt: isoTime(row.updated_at),
    seriesId: row.series_id, likes: Number(row.likes), likedByMe: Boolean(Number(row.liked_by_me))
  };
}

// Cleans what the form sent. Returns { post } or { error }.
function checkPost(data) {
  const text = name => String(data[name] ?? "").trim();
  const post = {
    title: text("title"), type: text("type"), author: text("author"), genre: text("genre"),
    cover_url: text("coverUrl"), status: text("status"), review: text("review"),
    rating: null, series_id: null
  };
  if (text("rating")) {
    if (!/^\d+$/.test(text("rating"))) return { error: "Ratings go from 1 to 5." };
    post.rating = Number(text("rating"));
  }
  if (text("seriesId")) {
    if (!/^\d{1,9}$/.test(text("seriesId"))) {
      return { error: "That series link is broken. Open the series again and press Log this." };
    }
    post.series_id = Number(text("seriesId"));
  }

  if (!post.title) return { error: "Please enter a title." };
  if (!POST_TYPES.includes(post.type)) return { error: "Please choose manga or manhwa." };
  if (!POST_STATUSES.includes(post.status)) return { error: "Please choose a status." };
  if (post.cover_url && !/^https?:\/\//i.test(post.cover_url)) {
    return { error: "The cover link must start with http:// or https://." };
  }
  if (post.rating !== null && !(post.rating >= 1 && post.rating <= 5)) return { error: "Ratings go from 1 to 5." };
  if (post.status !== "Plan to read" && (post.rating === null || !post.review)) {
    return { error: "Please add a rating and a review." };
  }
  const limits = { title: 200, author: 200, genre: 200, cover_url: 2000, review: 5000 };
  for (const [name, limit] of Object.entries(limits)) {
    if (post[name].length > limit) {
      return { error: `That ${name.replace("_url", "")} is too long (${limit} characters at most).` };
    }
  }
  return { post };
}

async function findPost(postId, me = 0) {
  const rows = await query(
    `SELECT ${POST_COLUMNS}, posts.user_id FROM posts JOIN users ON users.id = posts.user_id WHERE posts.id = ?`,
    [me, postId]
  );
  return rows[0] || null;
}

// ---------- Google sign-in ----------

// Client ID and secret come from environment variables (.env locally, Vercel settings online).
function googleSettings(req) {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret || (clientId + clientSecret).includes("PASTE_")) return null;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${siteOrigin(req)}/auth/google/callback`;
  return { clientId, clientSecret, redirectUri };
}

// An ID token is three base64 parts joined by dots; the middle part holds the user's details.
function idTokenClaims(token) {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
}

// Trades the code from Google for the signed-in person's details.
// The token comes straight from Google over HTTPS, so checking its issuer, audience and expiry is enough.
async function googleProfile(settings, code) {
  const reply = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: settings.clientId, client_secret: settings.clientSecret,
      redirect_uri: settings.redirectUri, grant_type: "authorization_code"
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!reply.ok) throw new Error(`Google answered ${reply.status}`);
  const claims = idTokenClaims((await reply.json()).id_token);
  if (!GOOGLE_ISSUERS.includes(claims.iss) || claims.aud !== settings.clientId) {
    throw new Error("Google sent a token for another app.");
  }
  if (!claims.sub || (claims.exp || 0) * 1000 < Date.now()) throw new Error("Google sent an old or incomplete token.");
  return claims;
}

// Makes a username from the person's first name (or the start of their email), e.g. "Ana" or "Ana_42".
async function freeUsername(claims) {
  const source = claims.given_name || (claims.email || "").split("@")[0];
  let base = source.replace(/[^A-Za-z0-9_]/g, "").slice(0, 15);
  if (base.length < 3) base = "reader";
  let name = base;
  while ((await query("SELECT 1 FROM users WHERE username = ?", [name])).length) {
    name = `${base}_${crypto.randomInt(10000)}`;
  }
  return name;
}

// ---------- Request handling ----------

// Reads the JSON body (at most 10 KB). Vercel may already have read it into req.body.
async function readJson(req) {
  if (req.body !== undefined) {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body;
    if (Buffer.isBuffer(body)) return JSON.parse(body.toString("utf8") || "{}");
    return body ?? {};
  }
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 10000) throw new SyntaxError("Too large");
  }
  return JSON.parse(text || "{}");
}

// Only accept JSON from our own pages. Other websites can't send this kind of request.
async function readWrite(req, res) {
  const origin = req.headers.origin;
  if (origin) {
    let originHost = "";
    try { originHost = new URL(origin).host; } catch (error) { /* stays empty */ }
    if (originHost !== (req.headers["x-forwarded-host"] || req.headers.host)) {
      sendJson(res, 403, { error: "Request blocked." });
      return null;
    }
  }
  if (!(req.headers["content-type"] || "").startsWith("application/json")) {
    sendJson(res, 415, { error: "Send JSON." });
    return null;
  }
  try {
    const data = await readJson(req);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new SyntaxError("Not an object");
    return data;
  } catch (error) {
    sendJson(res, 400, { error: "Bad request." });
    return null;
  }
}

async function needUser(req, res) {
  const user = await signedIn(req);
  if (!user) sendJson(res, 401, { error: "Please sign in again." });
  return user;
}

// Sends one of the pages in pages/, marked with who is signed in (js/auth.js reads data-user).
async function sendPage(req, res, name, search) {
  const user = await signedIn(req);
  if (PROTECTED_PAGES.has(name) && !user) {
    return redirect(res, `/login.html?next=${encodeURIComponent(`${name}.html${search}`)}`);
  }
  let text = await fs.readFile(path.join(PAGES_DIR, `${name}.html`), "utf8");
  if (user) {
    text = text.replace('<html lang="en">', `<html lang="en" data-user="${escapeHtml(user.username)}">`);
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store"); // the Back button can't show a page after logout
  res.end(text);
}

// The path the visitor asked for. On Vercel, vercel.json rewrites everything to /api/index
// and adds the original path as ?__path=... (Vercel may also keep the original path in req.url).
// __path is only for routing, so it's always removed from the query.
function requestedPath(req) {
  const url = new URL(req.url, "http://localhost");
  let pathname = url.pathname;
  if (pathname === "/api/index" && url.searchParams.has("__path")) {
    pathname = "/" + url.searchParams.get("__path");
  }
  url.searchParams.delete("__path");
  const search = url.searchParams.toString();
  return { pathname, query: url.searchParams, search: search ? `?${search}` : "" };
}

async function handle(req, res) {
  try {
    await ensureTables();
    const { pathname, query: params, search } = requestedPath(req);
    const method = req.method;

    // Pages
    if (method === "GET" && (pathname === "/" || /^\/[a-z-]+\.html$/.test(pathname))) {
      const name = pathname === "/" ? "index" : pathname.slice(1, -5);
      return PAGES.has(name) ? sendPage(req, res, name, search) : sendNotFound(res);
    }

    // Accounts
    if (method === "GET" && pathname === "/api/me") {
      const user = await signedIn(req);
      return sendJson(res, 200, { username: user ? user.username : null });
    }
    if (method === "GET" && pathname === "/auth/google") return googleStart(req, res);
    if (method === "GET" && pathname === "/auth/google/callback") return googleFinish(req, res, params);
    if (method === "POST" && pathname === "/api/register") return withBody(req, res, data => register(req, res, data));
    if (method === "POST" && pathname === "/api/login") return withBody(req, res, data => login(req, res, data));
    if (method === "POST" && pathname === "/api/logout") return withBody(req, res, () => logout(req, res));

    // Likes
    const like = pathname.match(LIKE_URL);
    if (like && (method === "POST" || method === "DELETE")) {
      return withBody(req, res, () => setLike(req, res, Number(like[1]), method === "POST"));
    }

    // Posts
    const post = pathname.match(POST_URL);
    if (post) {
      const postId = post[1] ? Number(post[1]) : null;
      if (method === "GET") return readPosts(req, res, postId, params);
      if (method === "POST" && !postId) return withBody(req, res, data => createPost(req, res, data));
      if (method === "PUT" && postId) return withBody(req, res, data => updatePost(req, res, postId, data));
      if (method === "DELETE" && postId) return withBody(req, res, () => deletePost(req, res, postId));
    }

    if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) return sendJson(res, 404, { error: "Not found." });
    return sendNotFound(res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) sendJson(res, 500, { error: "The server had a problem. Please try again in a moment." });
  }
}

async function withBody(req, res, action) {
  const data = await readWrite(req, res);
  if (data) await action(data);
}

// ----- Accounts -----

function readLogin(data) {
  return {
    username: String(data.username ?? "").trim(),
    password: String(data.password ?? ""),
    remember: data.remember === true
  };
}

async function register(req, res, data) {
  const { username, password, remember } = readLogin(data);
  if (!USERNAME_PATTERN.test(username)) {
    return sendJson(res, 400, { error: "Usernames need 3–20 letters, numbers or underscores." });
  }
  if (password.length < 8 || password.length > 200) {
    return sendJson(res, 400, { error: "Passwords need 8 to 200 characters." });
  }
  let result;
  try {
    result = await query("INSERT INTO users (username, password_hash) VALUES (?, ?)", [username, await hashPassword(password)]);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return sendJson(res, 409, { error: "That username is taken." });
    throw error;
  }
  const token = await startSession(result.insertId, remember);
  sendJson(res, 201, { username }, [sessionCookie(req, token, remember)]);
}

async function login(req, res, data) {
  const { username, password, remember } = readLogin(data);
  const user = (await query("SELECT id, username, password_hash FROM users WHERE username = ?", [username]))[0];
  const matches = await passwordMatches(password, user ? user.password_hash : await dummyHash);
  if (!user || !matches) return sendJson(res, 401, { error: "Wrong username or password." });
  const token = await startSession(user.id, remember);
  sendJson(res, 200, { username: user.username }, [sessionCookie(req, token, remember)]);
}

async function logout(req, res) {
  const token = readCookies(req)[COOKIE_NAME];
  if (token) await query("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
  sendJson(res, 200, { username: null }, [cookie(req, COOKIE_NAME, "", 0)]);
}

// Step 1: send the person to Google, with a random state value saved in a short-lived cookie.
function googleStart(req, res) {
  const settings = googleSettings(req);
  if (!settings) return redirect(res, "/login.html?google=off");
  const state = crypto.randomBytes(24).toString("base64url");
  const params = new URLSearchParams({
    client_id: settings.clientId, redirect_uri: settings.redirectUri, response_type: "code",
    scope: "openid email profile", state, prompt: "select_account"
  });
  redirect(res, `${GOOGLE_AUTH_URL}?${params}`, [cookie(req, OAUTH_STATE_COOKIE, state, 600, "/auth/google")]);
}

// Step 2: Google sends the person back here with a code. Check the state, sign in or create the account.
async function googleFinish(req, res, params) {
  const settings = googleSettings(req);
  if (!settings) return redirect(res, "/login.html?google=off");
  const saved = readCookies(req)[OAUTH_STATE_COOKIE] || "";
  const state = params.get("state") || "";
  const sameState = saved && saved.length === state.length && crypto.timingSafeEqual(Buffer.from(saved), Buffer.from(state));
  if (!sameState || !params.get("code")) return redirect(res, "/login.html?google=failed");

  let claims;
  try {
    claims = await googleProfile(settings, params.get("code"));
  } catch (error) {
    console.warn("Google sign-in failed:", error.message);
    return redirect(res, "/login.html?google=failed");
  }

  const existing = (await query("SELECT id FROM users WHERE google_sub = ?", [claims.sub]))[0];
  let userId = existing && existing.id;
  if (!userId) {
    const result = await query(
      "INSERT INTO users (username, password_hash, email, google_sub) VALUES (?, ?, ?, ?)",
      [await freeUsername(claims), NO_PASSWORD, claims.email || "", claims.sub]
    );
    userId = result.insertId;
  }
  const token = await startSession(userId, true);
  redirect(res, "/index.html", [sessionCookie(req, token, true), cookie(req, OAUTH_STATE_COOKIE, "", 0, "/auth/google")]);
}

// ----- Posts -----

async function readPosts(req, res, postId, params) {
  const user = await needUser(req, res);
  if (!user) return;
  if (postId) {
    const row = await findPost(postId, user.id);
    return row ? sendJson(res, 200, postJson(row)) : sendJson(res, 404, { error: NOT_FOUND });
  }

  // Each filter adds a fixed piece of SQL; the values always go in as ? placeholders.
  const filters = [];
  const values = [user.id];
  if (/^\d{1,9}$/.test(params.get("series") || "")) {
    filters.push("(posts.series_id = ? OR (posts.series_id IS NULL AND posts.title = ?))");
    values.push(Number(params.get("series")), params.get("title") || "");
  }
  if (params.get("reviews") === "1") filters.push("posts.review <> ''");
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const order = params.get("sort") === "popular"
    ? "likes DESC, posts.created_at DESC, posts.id DESC"
    : "posts.created_at DESC, posts.id DESC";
  let limit = "";
  if (/^\d{1,3}$/.test(params.get("limit") || "")) {
    limit = "LIMIT ?";
    values.push(Math.min(Number(params.get("limit")), 500));
  }
  const rows = await query(
    `SELECT ${POST_COLUMNS} FROM posts JOIN users ON users.id = posts.user_id ${where} ORDER BY ${order} ${limit}`,
    values
  );
  sendJson(res, 200, rows.map(postJson));
}

// Finds a post the signed-in user may change. Sends the error itself and returns null if not.
async function findOwnPost(res, user, postId) {
  const row = await findPost(postId, user.id);
  if (!row) sendJson(res, 404, { error: NOT_FOUND });
  else if (row.user_id !== user.id) sendJson(res, 403, { error: "You can only change your own posts." });
  else return row;
  return null;
}

async function createPost(req, res, data) {
  const user = await needUser(req, res);
  if (!user) return;
  const { post, error } = checkPost(data);
  if (error) return sendJson(res, 400, { error });
  const result = await query(
    `INSERT INTO posts (user_id, title, type, author, genre, cover_url, status, rating, review, series_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
    [user.id, post.title, post.type, post.author, post.genre, post.cover_url, post.status, post.rating, post.review, post.series_id]
  );
  sendJson(res, 201, postJson(await findPost(result.insertId, user.id)));
}

async function updatePost(req, res, postId, data) {
  const user = await needUser(req, res);
  if (!user) return;
  const { post, error } = checkPost(data);
  if (error) return sendJson(res, 400, { error });
  if (!(await findOwnPost(res, user, postId))) return;
  await query(
    `UPDATE posts SET title = ?, type = ?, author = ?, genre = ?, cover_url = ?, status = ?, rating = ?, review = ?,
       series_id = COALESCE(?, series_id), updated_at = UTC_TIMESTAMP()
     WHERE id = ? AND user_id = ?`,
    [post.title, post.type, post.author, post.genre, post.cover_url, post.status, post.rating, post.review,
     post.series_id, postId, user.id]
  );
  sendJson(res, 200, postJson(await findPost(postId, user.id)));
}

async function deletePost(req, res, postId) {
  const user = await needUser(req, res);
  if (!user) return;
  if (!(await findOwnPost(res, user, postId))) return;
  await query("DELETE FROM posts WHERE id = ? AND user_id = ?", [postId, user.id]);
  sendJson(res, 200, { deleted: String(postId) });
}

async function setLike(req, res, postId, liked) {
  const user = await needUser(req, res);
  if (!user) return;
  const row = await findPost(postId, user.id);
  if (!row) return sendJson(res, 404, { error: NOT_FOUND });
  if (row.user_id === user.id) return sendJson(res, 400, { error: "You can’t like your own review." });
  if (liked) {
    await query("INSERT IGNORE INTO likes (user_id, post_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())", [user.id, postId]);
  } else {
    await query("DELETE FROM likes WHERE user_id = ? AND post_id = ?", [user.id, postId]);
  }
  sendJson(res, 200, postJson(await findPost(postId, user.id)));
}

module.exports = { handle };
