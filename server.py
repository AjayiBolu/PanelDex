"""Panel Dex web server: serves the site and keeps accounts and posts in a SQLite database.

Run it from this folder, then open http://localhost:8000
    python3 server.py

Uses only Python's standard library, so there is nothing to install.
Accounts, sign-in sessions and posts live in data/panel-dex.db (tables in schema.sql).

Google sign-in needs data/google-oauth.json (see SETUP.md). Without it the button says so.

API (all JSON):
    POST   /api/register  /api/login  /api/logout
    GET    /auth/google  /auth/google/callback   (Google sign-in, redirects)
    GET    /api/me
    GET    /api/posts            posts, newest first             (signed in)
           ?series=<id>&title=<t>   only reviews of one series (AniList id; title for posts without one)
           ?sort=popular            most liked first
           ?reviews=1               leave out "Plan to read" logs without a review
           ?limit=<n>               at most n posts
    GET    /api/posts/<id>       one post                        (signed in)
    POST   /api/posts            create a post                   (signed in)
    PUT    /api/posts/<id>       update your own post            (signed in, owner)
    DELETE /api/posts/<id>       delete your own post            (signed in, owner)
    POST   /api/posts/<id>/like  like someone else's review      (signed in)
    DELETE /api/posts/<id>/like  take your like back             (signed in)
"""

import hashlib
import hmac
import html
import json
import os
import re
import secrets
import sqlite3
import base64
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from http import cookies
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, quote, urlencode, urlsplit

ROOT = Path(__file__).resolve().parent
DATABASE = Path(os.environ.get("PANEL_DEX_DB", ROOT / "data" / "panel-dex.db"))
GOOGLE_CONFIG = ROOT / "data" / "google-oauth.json"  # {"client_id": "...", "client_secret": "..."}
GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_ISSUERS = ("https://accounts.google.com", "accounts.google.com")
OAUTH_STATE_COOKIE = "panel_dex_oauth_state"  # checks that the Google reply belongs to our request
NO_PASSWORD = "google-sign-in"  # stored for Google accounts; never matches a password
PORT = int(os.environ.get("PORT", "8000"))

COOKIE_NAME = "panel_dex_session"
REMEMBER_DAYS = 30        # "Keep me signed in" lasts this long
SHORT_SESSION_HOURS = 12  # otherwise the session ends when the browser closes, or after this
HASH_ITERATIONS = 600_000

# Pages that need a signed-in user. Visitors are sent to the login page first.
PROTECTED_PAGES = {"/feed.html", "/new.html", "/post.html", "/edit.html", "/series-detail.html"}
# Only these kinds of files are sent to the browser, so the database and code stay private.
PUBLIC_FILES = {".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".webp"}
USERNAME_PATTERN = re.compile(r"[A-Za-z0-9_]{3,20}")
POST_URL = re.compile(r"/api/posts(?:/(\d{1,18}))?")
LIKE_URL = re.compile(r"/api/posts/(\d{1,18})/like")
POST_TYPES = ("Manga", "Manhwa")
POST_STATUSES = ("Reading", "Completed", "Plan to read")

# Turns a posts row (joined with users) into the JSON the pages use.
POST_COLUMNS = """posts.id, users.username AS owner, posts.title, posts.type, posts.author,
    posts.genre, posts.cover_url, posts.status, posts.rating, posts.review,
    posts.created_at, posts.updated_at, posts.series_id,
    (SELECT COUNT(*) FROM likes WHERE likes.post_id = posts.id) AS likes,
    EXISTS (SELECT 1 FROM likes WHERE likes.post_id = posts.id AND likes.user_id = :me) AS liked_by_me"""


# ---------- Database ----------

def connect():
    database = sqlite3.connect(DATABASE)
    database.row_factory = sqlite3.Row
    database.execute("PRAGMA foreign_keys = ON")
    return database


def create_tables():
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with connect() as database:
        database.executescript((ROOT / "schema.sql").read_text(encoding="utf-8"))
        upgrade_tables(database)


# Adds the columns for Google sign-in to a database created before they existed.
# (CREATE TABLE IF NOT EXISTS never changes an existing table, so this does it.)
def upgrade_tables(database):
    columns = {row["name"] for row in database.execute("PRAGMA table_info(users)")}
    if "email" not in columns:
        database.execute("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''")
    if "google_sub" not in columns:
        database.execute("ALTER TABLE users ADD COLUMN google_sub TEXT")
    database.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_by_google_sub ON users(google_sub)")
    # Which series a post is about (AniList id), so a series page can show all its reviews.
    post_columns = {row["name"] for row in database.execute("PRAGMA table_info(posts)")}
    if "series_id" not in post_columns:
        database.execute("ALTER TABLE posts ADD COLUMN series_id INTEGER")
    database.execute("CREATE INDEX IF NOT EXISTS posts_by_series ON posts(series_id)")


def iso_now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def post_json(row):
    return {
        "id": str(row["id"]), "owner": row["owner"], "title": row["title"], "type": row["type"],
        "author": row["author"], "genre": row["genre"], "coverUrl": row["cover_url"],
        "status": row["status"], "rating": row["rating"], "review": row["review"],
        "createdAt": row["created_at"], "updatedAt": row["updated_at"],
        "seriesId": row["series_id"], "likes": row["likes"], "likedByMe": bool(row["liked_by_me"]),
    }


# Cleans what the form sent. Returns (post, None), or (None, error message).
def check_post(data):
    text = lambda name: str(data.get(name) or "").strip()
    post = {
        "title": text("title"), "type": text("type"), "author": text("author"), "genre": text("genre"),
        "cover_url": text("coverUrl"), "status": text("status"), "review": text("review"),
        "rating": None, "series_id": None,
    }
    if str(data.get("seriesId") or "").strip():
        try:
            post["series_id"] = int(str(data.get("seriesId")))
        except ValueError:
            return None, "That series link is broken. Open the series again and press Log this."
    if str(data.get("rating") or "").strip():
        try:
            post["rating"] = int(str(data.get("rating")))
        except ValueError:
            return None, "Ratings go from 1 to 5."

    if not post["title"]:
        return None, "Please enter a title."
    if post["type"] not in POST_TYPES:
        return None, "Please choose manga or manhwa."
    if post["status"] not in POST_STATUSES:
        return None, "Please choose a status."
    if post["cover_url"] and not re.match(r"https?://", post["cover_url"], re.IGNORECASE):
        return None, "The cover link must start with http:// or https://."
    if post["rating"] is not None and not 1 <= post["rating"] <= 5:
        return None, "Ratings go from 1 to 5."
    if post["status"] != "Plan to read" and (post["rating"] is None or not post["review"]):
        return None, "Please add a rating and a review."
    limits = {"title": 200, "author": 200, "genre": 200, "cover_url": 2000, "review": 5000}
    for name, limit in limits.items():
        if len(post[name]) > limit:
            return None, f"That {name.replace('_url', '')} is too long ({limit} characters at most)."
    return post, None


def now():
    return datetime.now(timezone.utc)


def as_text(moment):
    return moment.strftime("%Y-%m-%d %H:%M:%S")  # same format as SQLite's datetime()


# ---------- Passwords and sessions ----------

def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), HASH_ITERATIONS)
    return f"pbkdf2_sha256${HASH_ITERATIONS}${salt}${digest.hex()}"


def password_matches(password, stored):
    if not stored.startswith("pbkdf2_sha256$"):  # Google accounts have no password
        return False
    _, iterations, salt, expected = stored.split("$")
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(iterations))
    return hmac.compare_digest(digest.hex(), expected)


# Checked when a username doesn't exist, so a wrong username takes as long as a wrong password.
DUMMY_HASH = hash_password(secrets.token_hex(8))


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(database, user_id, remember):
    token = secrets.token_urlsafe(32)
    length = timedelta(days=REMEMBER_DAYS) if remember else timedelta(hours=SHORT_SESSION_HOURS)
    database.execute(
        "INSERT INTO sessions (token_hash, user_id, remember_me, expires_at) VALUES (?, ?, ?, ?)",
        (hash_token(token), user_id, int(remember), as_text(now() + length)),
    )
    database.execute("DELETE FROM sessions WHERE expires_at < ?", (as_text(now()),))
    return token


def session_cookie(token, remember):
    cookie = f"{COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Lax"
    # With Max-Age the browser keeps the cookie after it closes; without it, it doesn't.
    return cookie + (f"; Max-Age={REMEMBER_DAYS * 24 * 3600}" if remember else "")


def clear_cookie():
    return f"{COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"


# ---------- Google sign-in ----------

# Returns (client_id, client_secret, redirect_uri), or None if data/google-oauth.json is missing.
def google_settings():
    try:
        settings = json.loads(GOOGLE_CONFIG.read_text(encoding="utf-8"))
        redirect = settings.get("redirect_uri") or f"http://localhost:{PORT}/auth/google/callback"
        client_id, client_secret = settings["client_id"].strip(), settings["client_secret"].strip()
        # Not set up yet if either value is missing or still the placeholder from SETUP.md.
        if not client_id or not client_secret or "PASTE_" in client_id + client_secret:
            return None
        return client_id, client_secret, redirect
    except (OSError, ValueError, KeyError):
        return None


# An ID token is three base64 parts joined by dots; the middle part holds the user's details.
def id_token_claims(token):
    payload = token.split(".")[1]
    payload += "=" * (-len(payload) % 4)
    return json.loads(base64.urlsafe_b64decode(payload))


# Trades the code from Google for the signed-in person's details.
# The token comes straight from Google over HTTPS, so checking its issuer, audience and expiry is enough.
def google_profile(settings, code):
    client_id, client_secret, redirect = settings
    body = urlencode({"code": code, "client_id": client_id, "client_secret": client_secret,
                      "redirect_uri": redirect, "grant_type": "authorization_code"}).encode()
    request = urllib.request.Request(GOOGLE_TOKEN_URL, data=body,
                                     headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(request, timeout=10) as reply:
        tokens = json.loads(reply.read())
    claims = id_token_claims(tokens["id_token"])
    if claims.get("iss") not in GOOGLE_ISSUERS or claims.get("aud") != client_id:
        raise ValueError("Google sent a token for another app.")
    if claims.get("exp", 0) < time.time() or not claims.get("sub"):
        raise ValueError("Google sent an old or incomplete token.")
    return claims


# Makes a username from the person's first name (or the start of their email), e.g. "Ana" or "ana_42".
def free_username(database, claims):
    name_source = claims.get("given_name") or claims.get("email", "").split("@")[0]
    base = re.sub(r"[^A-Za-z0-9_]", "", name_source)[:16]
    if len(base) < 3:
        base = "reader"
    name = base
    while database.execute("SELECT 1 FROM users WHERE username = ?", (name,)).fetchone():
        name = f"{base}_{secrets.randbelow(10000)}"
    return name


# ---------- Web server ----------

class PanelDexHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    # Reads the session cookie and returns the signed-in user's row (id, username), or None.
    def signed_in(self):
        jar = cookies.SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except cookies.CookieError:
            return None
        if COOKIE_NAME not in jar:
            return None
        with connect() as database:
            row = database.execute(
                """SELECT users.id, users.username FROM sessions
                   JOIN users ON users.id = sessions.user_id
                   WHERE sessions.token_hash = ? AND sessions.expires_at > ?""",
                (hash_token(jar[COOKIE_NAME].value), as_text(now())),
            ).fetchone()
        return row

    def current_user(self):
        user = self.signed_in()
        return user["username"] if user else None

    def send_json(self, status, data, cookie=None):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def redirect(self, location):
        self.send_response(302)
        self.send_header("Location", location)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    # ----- Pages -----

    def do_GET(self):
        url = urlsplit(self.path)
        page = "/index.html" if url.path == "/" else url.path

        if page == "/api/me":
            return self.send_json(200, {"username": self.current_user()})
        if page == "/auth/google":
            return self.google_start()
        if page == "/auth/google/callback":
            return self.google_finish(url.query)
        if POST_URL.fullmatch(page):
            return self.read_posts(POST_URL.fullmatch(page).group(1), dict(parse_qsl(url.query)))

        if Path(page).suffix.lower() not in PUBLIC_FILES or page.startswith("/data/"):
            return self.send_error(404)

        if page.endswith(".html"):
            return self.send_page(page, url.query)
        return super().do_GET()

    def do_HEAD(self):
        self.send_error(405)

    def send_page(self, page, query):
        user = self.current_user()
        if page in PROTECTED_PAGES and not user:
            next_page = page.lstrip("/") + (f"?{query}" if query else "")
            return self.redirect(f"/login.html?next={quote(next_page, safe='')}")

        file = Path(self.translate_path(page))
        if not file.is_file():
            return self.send_error(404)

        # Tell the page who is signed in. js/auth.js reads this data-user attribute.
        text = file.read_text(encoding="utf-8")
        if user:
            text = text.replace('<html lang="en">', f'<html lang="en" data-user="{html.escape(user)}">', 1)
        body = text.encode("utf-8")

        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")  # the Back button can't show a page after logout
        self.end_headers()
        self.wfile.write(body)

    # Step 1: send the person to Google, with a random state value saved in a short-lived cookie.
    def google_start(self):
        settings = google_settings()
        if not settings:
            return self.redirect("/login.html?google=off")
        state = secrets.token_urlsafe(24)
        query = urlencode({"client_id": settings[0], "redirect_uri": settings[2], "response_type": "code",
                           "scope": "openid email profile", "state": state, "prompt": "select_account"})
        self.send_response(302)
        self.send_header("Location", f"{GOOGLE_AUTH_URL}?{query}")
        self.send_header("Set-Cookie", f"{OAUTH_STATE_COOKIE}={state}; Path=/auth/google; HttpOnly; SameSite=Lax; Max-Age=600")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    # Step 2: Google sends the person back here with a code. Check the state, sign in or create the account.
    def google_finish(self, query):
        settings = google_settings()
        if not settings:
            return self.redirect("/login.html?google=off")
        reply = dict(parse_qsl(query))
        jar = cookies.SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except cookies.CookieError:
            pass
        saved_state = jar[OAUTH_STATE_COOKIE].value if OAUTH_STATE_COOKIE in jar else ""
        if not saved_state or not hmac.compare_digest(saved_state, reply.get("state", "")) or "code" not in reply:
            return self.redirect("/login.html?google=failed")
        try:
            claims = google_profile(settings, reply["code"])
        except (OSError, ValueError, KeyError):
            return self.redirect("/login.html?google=failed")

        with connect() as database:
            user = database.execute("SELECT id FROM users WHERE google_sub = ?", (claims["sub"],)).fetchone()
            if user:
                user_id = user["id"]
            else:
                cursor = database.execute(
                    "INSERT INTO users (username, password_hash, email, google_sub) VALUES (?, ?, ?, ?)",
                    (free_username(database, claims), NO_PASSWORD, claims.get("email", ""), claims["sub"]),
                )
                user_id = cursor.lastrowid
            token = start_session(database, user_id, remember=True)

        self.send_response(302)
        self.send_header("Location", "/index.html")  # the signed-in home page
        self.send_header("Set-Cookie", session_cookie(token, remember=True))
        self.send_header("Set-Cookie", f"{OAUTH_STATE_COOKIE}=; Path=/auth/google; HttpOnly; SameSite=Lax; Max-Age=0")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    # ----- Writing: accounts and posts -----

    def do_POST(self):
        path = urlsplit(self.path).path
        if LIKE_URL.fullmatch(path):
            post_id = int(LIKE_URL.fullmatch(path).group(1))
            return self.handle_write(lambda data: self.set_like(post_id, True))
        routes = {"/api/register": self.register, "/api/login": self.login,
                  "/api/logout": self.logout, "/api/posts": self.create_post}
        if path not in routes:
            return self.send_error(404)
        self.handle_write(routes[path])

    def do_PUT(self):
        match = POST_URL.fullmatch(urlsplit(self.path).path)
        if not match or not match.group(1):
            return self.send_error(404)
        self.handle_write(lambda data: self.update_post(int(match.group(1)), data))

    def do_DELETE(self):
        like = LIKE_URL.fullmatch(urlsplit(self.path).path)
        if like:
            return self.handle_write(lambda data: self.set_like(int(like.group(1)), False))
        match = POST_URL.fullmatch(urlsplit(self.path).path)
        if not match or not match.group(1):
            return self.send_error(404)
        self.handle_write(lambda data: self.delete_post(int(match.group(1))))

    def handle_write(self, action):
        # Only accept JSON from our own pages. Other websites can't send this kind of request.
        origin = self.headers.get("Origin")
        if origin and urlsplit(origin).netloc != self.headers.get("Host"):
            return self.send_json(403, {"error": "Request blocked."})
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.send_json(415, {"error": "Send JSON."})

        try:
            length = min(int(self.headers.get("Content-Length", 0)), 10_000)
            data = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return self.send_json(400, {"error": "Bad request."})
        action(data)

    def read_login(self, data):
        username = str(data.get("username", "")).strip()
        password = str(data.get("password", ""))
        return username, password, data.get("remember") is True

    def register(self, data):
        username, password, remember = self.read_login(data)
        if not USERNAME_PATTERN.fullmatch(username):
            return self.send_json(400, {"error": "Usernames need 3–20 letters, numbers or underscores."})
        if not 8 <= len(password) <= 200:
            return self.send_json(400, {"error": "Passwords need 8 to 200 characters."})

        with connect() as database:
            try:
                cursor = database.execute(
                    "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                    (username, hash_password(password)),
                )
            except sqlite3.IntegrityError:
                return self.send_json(409, {"error": "That username is taken."})
            token = start_session(database, cursor.lastrowid, remember)
        self.send_json(201, {"username": username}, session_cookie(token, remember))

    def login(self, data):
        username, password, remember = self.read_login(data)
        with connect() as database:
            user = database.execute(
                "SELECT id, username, password_hash FROM users WHERE username = ?", (username,)
            ).fetchone()
            if not password_matches(password, user["password_hash"] if user else DUMMY_HASH) or not user:
                return self.send_json(401, {"error": "Wrong username or password."})
            token = start_session(database, user["id"], remember)
        self.send_json(200, {"username": user["username"]}, session_cookie(token, remember))

    def logout(self, data):
        jar = cookies.SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except cookies.CookieError:
            pass
        if COOKIE_NAME in jar:
            with connect() as database:
                database.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(jar[COOKIE_NAME].value),))
        self.send_json(200, {"username": None}, clear_cookie())

    # ----- Posts API -----

    def need_user(self):
        user = self.signed_in()
        if not user:
            self.send_json(401, {"error": "Please sign in again."})
        return user

    # me = the signed-in user's id, so the answer can say whether they liked it.
    def find_post(self, database, post_id, me=0):
        return database.execute(
            f"SELECT {POST_COLUMNS}, posts.user_id FROM posts JOIN users ON users.id = posts.user_id WHERE posts.id = :id",
            {"id": post_id, "me": me},
        ).fetchone()

    # Finds a post the signed-in user may change. Sends the error itself and returns None if not.
    def find_own_post(self, database, user, post_id):
        row = self.find_post(database, post_id)
        if not row:
            self.send_json(404, {"error": "This post doesn’t exist. It may have been deleted."})
        elif row["user_id"] != user["id"]:
            self.send_json(403, {"error": "You can only change your own posts."})
        else:
            return row
        return None

    def read_posts(self, post_id, options):
        user = self.need_user()
        if not user:
            return
        with connect() as database:
            if post_id:
                row = self.find_post(database, int(post_id), user["id"])
                if not row:
                    return self.send_json(404, {"error": "This post doesn’t exist. It may have been deleted."})
                return self.send_json(200, post_json(row))

            # Each filter adds a fixed piece of SQL; the values always go in as :named parameters.
            filters, values = [], {"me": user["id"]}
            if options.get("series", "").isdigit():
                values["series"] = int(options["series"])
                values["title"] = options.get("title", "")
                filters.append("(posts.series_id = :series OR "
                               "(posts.series_id IS NULL AND posts.title = :title COLLATE NOCASE))")
            if options.get("reviews") == "1":
                filters.append("posts.review != ''")
            where = ("WHERE " + " AND ".join(filters)) if filters else ""
            order = ("likes DESC, posts.created_at DESC" if options.get("sort") == "popular"
                     else "posts.created_at DESC, posts.id DESC")
            limit = int(options["limit"]) if options.get("limit", "").isdigit() else -1  # -1 = no limit
            values["limit"] = min(limit, 500) if limit >= 0 else -1
            rows = database.execute(
                f"SELECT {POST_COLUMNS} FROM posts JOIN users ON users.id = posts.user_id "
                f"{where} ORDER BY {order}, posts.id DESC LIMIT :limit",
                values,
            ).fetchall()
        self.send_json(200, [post_json(row) for row in rows])

    def set_like(self, post_id, liked):
        user = self.need_user()
        if not user:
            return
        with connect() as database:
            row = self.find_post(database, post_id, user["id"])
            if not row:
                return self.send_json(404, {"error": "This post doesn’t exist. It may have been deleted."})
            if row["user_id"] == user["id"]:
                return self.send_json(400, {"error": "You can’t like your own review."})
            if liked:
                database.execute("INSERT OR IGNORE INTO likes (user_id, post_id) VALUES (?, ?)", (user["id"], post_id))
            else:
                database.execute("DELETE FROM likes WHERE user_id = ? AND post_id = ?", (user["id"], post_id))
            row = self.find_post(database, post_id, user["id"])
        self.send_json(200, post_json(row))

    def create_post(self, data):
        user = self.need_user()
        if not user:
            return
        post, error = check_post(data)
        if error:
            return self.send_json(400, {"error": error})
        moment = iso_now()
        with connect() as database:
            cursor = database.execute(
                """INSERT INTO posts (user_id, title, type, author, genre, cover_url, status, rating, review,
                                     series_id, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (user["id"], post["title"], post["type"], post["author"], post["genre"], post["cover_url"],
                 post["status"], post["rating"], post["review"], post["series_id"], moment, moment),
            )
            row = self.find_post(database, cursor.lastrowid, user["id"])
        self.send_json(201, post_json(row))

    def update_post(self, post_id, data):
        user = self.need_user()
        if not user:
            return
        post, error = check_post(data)
        if error:
            return self.send_json(400, {"error": error})
        with connect() as database:
            if not self.find_own_post(database, user, post_id):
                return
            database.execute(
                """UPDATE posts SET title = ?, type = ?, author = ?, genre = ?, cover_url = ?,
                   status = ?, rating = ?, review = ?, series_id = COALESCE(?, series_id), updated_at = ?
                   WHERE id = ? AND user_id = ?""",
                (post["title"], post["type"], post["author"], post["genre"], post["cover_url"],
                 post["status"], post["rating"], post["review"], post["series_id"], iso_now(), post_id, user["id"]),
            )
            row = self.find_post(database, post_id, user["id"])
        self.send_json(200, post_json(row))

    def delete_post(self, post_id):
        user = self.need_user()
        if not user:
            return
        with connect() as database:
            if not self.find_own_post(database, user, post_id):
                return
            database.execute("DELETE FROM posts WHERE id = ? AND user_id = ?", (post_id, user["id"]))
        self.send_json(200, {"deleted": str(post_id)})


def main():
    create_tables()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), PanelDexHandler)
    print(f"Panel Dex is running at http://localhost:{PORT}  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
        sys.exit(0)


if __name__ == "__main__":
    main()
