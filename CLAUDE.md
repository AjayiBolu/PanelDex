# Panel Dex — Project Brief for Claude

Read this file at the start of every session. It is the source of truth for what we are building and how we work.

## What we're building
Panel Dex is a diary and review website for manga and manhwa. Letterboxd inspired the features only; the look must be our own. A logged-in user can log series they've read or are reading, rate them, and write reviews. It is a class final project, built with AI assistance. The student is learning, so explain briefly what you changed and why.

## Grading rubric — never break these
These are graded. Treat each one as a hard requirement and check it before you say a task is done.

1. **Login gate (10 pts):** The Create, Read (including `series-detail.html`), and Update pages must NOT be reachable before login. Any visitor who is not logged in and opens one of these pages (directly by URL) is redirected to `login.html`. The Delete action must also require login.
2. **Create (20 pts):** A logged-in user can create a new post (a manga or manhwa entry with a review).
3. **Read (20 pts):** A logged-in user can view a list of posts (`feed.html`) and a single post's detail page (`post.html?id=...`).
4. **Update (20 pts):** A logged-in user can edit a post they created (`edit.html?id=...`). Changes are saved and shown immediately.
5. **Delete (20 pts):** A logged-in user can delete a post they created, with a confirmation step.
6. **CSS styling (5 pts):** The site uses a real hand-written stylesheet at `css/style.css`. No unstyled pages.
7. **Logout link (5 pts):** Every logged-in page shows a visible "Logout" link in the header. Logging out clears the session and returns to `login.html`.

If a change would break any of these, stop and tell me before doing it.

## Tech stack (defaults — ask before changing)
- Plain **HTML, CSS, and vanilla JavaScript**. No frameworks, no npm, no build step.
- **Server: Node.js** (`lib/app.js`), **database: MySQL** via the `mysql2` package (`lib/db.js`). It is hosted on **Vercel**: `api/index.js` is the one Vercel Function, and `vercel.json` rewrites `/`, `*.html`, `/api/*` and `/auth/*` to it. On your computer `server.js` runs the same `lib/app.js` (`npm start`).
  - **Folders:** `public/` (CSS and JS) is served as-is. `pages/` (HTML) is only ever sent through `lib/app.js`, so the login gate and `data-user` always apply. Never put HTML in `public/`: Vercel serves real files before rewrites, which would skip the gate.
  - **Settings come from environment variables** (`.env` locally, Vercel → Settings → Environment Variables online): `DATABASE_URL` (`mysql://user:pass@host:port/db`), optional `DATABASE_SSL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, optional `GOOGLE_REDIRECT_URI`. See `.env.example`. Never commit `.env`; `.vercelignore` keeps `.env` and `data/` off Vercel.
  - **Tables** are in `db/schema.sql` (MySQL 8 dialect; also fine on MySQL-compatible TiDB Cloud). `ensureTables()` creates missing ones on start. Times are UTC `DATETIME`; the API sends ISO strings like `2026-11-29T15:04:05Z`. Tables use `utf8mb4_general_ci`, so usernames and title matches ignore upper/lower case.
  - Passwords are stored only as salted PBKDF2 hashes (`pbkdf2_sha256$600000$salt$hex`, the same format the old Python server used). Sessions are random tokens in an HttpOnly cookie (Secure on https); the database stores only their SHA-256 hash.
  - "Keep me signed in" sets a 30-day cookie. Without it the session ends when the browser closes (or after 12 hours).
  - **Google sign-in** (`/auth/google`, `/auth/google/callback`): OAuth 2.0 with no extra libraries. The return address is this site's own address + `/auth/google/callback`, so Google Cloud needs one entry per address (localhost and the Vercel domain). Google accounts get a username from the first name, and `password_hash` holds `google-sign-in`, which never matches a password.
  - The server blocks protected pages for signed-out visitors and adds `data-user="name"` to `<html>`. `js/auth.js` reads it with `getCurrentUser()`.
  - Always use `?` placeholders in SQL, never build queries by joining user text into strings.
  - Run locally with `npm install` once, then `npm start`, and open http://localhost:8000. Opening the HTML files directly or VS Code Live Server (port 5500) can't sign in; the login page then shows `SERVER_HELP` from `public/js/auth.js`.
  - `server.py` and the root `schema.sql` are the old Python/SQLite version. They no longer work and are waiting to be deleted.
- **Posts** are in the `posts` table. `js/store.js` calls the API (`GET/POST /api/posts`, `GET/PUT/DELETE /api/posts/<id>`); its functions return promises. The server validates every post and only lets the owner update or delete it.
- Do not add a third-party library or a different database unless I explicitly approve it.

## Manga and manhwa data: AniList API
- Series info comes from `https://graphql.anilist.co` (GraphQL, no key needed, read-only, CORS allowed). Call it only through `js/anilist.js`.
- Manga = `countryOfOrigin: JP`, manhwa = `countryOfOrigin: KR`. Both use `type: MANGA`.
- Limit: about 90 requests a minute. Search on submit, not on every keystroke.
- AniList can be down. Every page that uses it must still work, using `js/starter-series.js` as backup.
- Jikan (MyAnimeList) was dropped: its search was unreliable from the browser.
- Show API text with `textContent`, never `innerHTML`.

## Design: a comic book you flip through
- Don't copy Letterboxd's layout, wording, colors or logo.
- The site is a printed comic: paper pages, thick ink borders, halftone dots, yellow caption boxes, speech bubbles, sound-effect bursts. Ratings have sounds, from Thud (1) to Kaboom! (5).
- The site header (all pages) and the front cover are black-and-white manga. The cover has an ink title with dakuten marks, katakana (パネルデックス) and speed lines.
- **Signed out** sees the comic book: the bordered book, the cover wall and page turns.
- **Signed in** gets a normal full-width site that scrolls (`html.logged-in` in style.css): `SCROLL_MODE` in `js/book.js` shows every page at once and skips page-turn transitions, and `js/background.js` doesn't build the wall. Don't bring the box back for signed-in readers.
- `js/book.js` turns pages. Long lists are split into pages with `makeBook` and `makeLeaves`. Moving between HTML files uses CSS view transitions.
- `js/background.js` is the random scrolling wall of manhwa covers. Keep it light: animate `transform` only, no JavaScript per frame, no blur filters, small images. It must keep its pause button and respect reduced motion.
- Every page loads `js/book.js` in `<head>` after `js/auth.js`, and `js/background.js` first in `<body>`.

## Pages and files
```
PanelDex/
├── pages/                 HTML, sent only through lib/app.js
│   ├── index.html         Home: comic book when signed out, scrolling home when signed in
│   ├── login.html         Login + register form (public)
│   ├── series.html        Browse/search manga and manhwa from AniList (public); cards open series-detail.html
│   ├── series-detail.html One series + every reader's review, most liked first (PROTECTED) — ?id=<AniList id>&title= (or ?mal=)
│   ├── feed.html          List of all posts (PROTECTED)
│   ├── new.html           Create a post (PROTECTED)
│   ├── post.html          Read one post, with Edit and Delete buttons (PROTECTED) — ?id=
│   └── edit.html          Update one post (PROTECTED) — ?id=
├── public/                Served as-is
│   ├── css/style.css      All styling
│   └── js/                auth, login, store (posts API), anilist, starter-series, series, series-detail,
│                          home, post-card, post-form, book (page turning), background (cover wall),
│                          feed, new, post, edit; jikan.js is old and unused (delete once approved)
├── lib/app.js             The server: pages, login gate, JSON API, Google sign-in
├── lib/db.js              MySQL connection (mysql2) and table setup
├── db/schema.sql          MySQL tables: users, sessions, posts, likes
├── api/index.js           Vercel Function: hands every request to lib/app.js
├── server.js              Runs the site on your computer (npm start)
├── vercel.json            Vercel settings: public/ as output, rewrites to api/index.js
├── package.json           npm scripts and the mysql2 dependency
├── .env.example           Settings to copy into .env (local) or Vercel
├── .vercelignore          Keeps .env, data/ and old files off Vercel
├── server.py, schema.sql  Old Python/SQLite version — no longer works, to delete
├── data/                  Old SQLite database and Google settings (git-ignored, never uploaded)
└── CLAUDE.md              This file
```
Pages live in `pages/` and load scripts as `js/...` (served from `public/js/`). Every page loads `js/auth.js` in `<head>`. Every protected page also calls `requireLogin()` right after it, before rendering anything. Use the classes `only-in` and `only-out` for links that depend on login.

## Data model
A **post** is one manga or manhwa entry plus the user's review:
- `id` (string; the database's row number)
- `title` (string, required)
- `type` (required, one of: `Manga`, `Manhwa`)
- `author` (string)
- `genre` (string)
- `coverUrl` (string, optional)
- `status` (one of: `Reading`, `Completed`, `Plan to read`)
- `rating` (integer 1–5; `null` is allowed only for `Plan to read`)
- `review` (string; may be empty only for `Plan to read`)
- `owner` (username of the creator)
- `createdAt` / `updatedAt` (ISO date strings)
- `seriesId` (AniList id of the series, or null for posts typed in by hand; set by "Log this")
- `likes` (number) and `likedByMe` (true/false) — read only, from the `likes` table

Only the owner can edit or delete a post. Other users can still read it and like it (once each; not your own). Like with `POST /api/posts/<id>/like`, un-like with `DELETE`. `GET /api/posts` takes `series`, `title`, `sort=popular`, `reviews=1` and `limit`.

## Working rules
- **Cover both formats.** User-facing text says "manga and manhwa" (or "series"), never only "manga". Use "chapter" rather than "volume", since it fits both. The create and edit forms need a type selector, and the feed can filter by type.
- **One feature at a time.** Finish and test a feature before starting the next.
- **Small diffs.** Don't rewrite files that a task doesn't need to touch. Don't reformat unrelated code.
- **Explain as you go.** After each change, give a 2–4 line summary and tell me how to test it manually.
- **Test in a browser.** Run `npm start` from the project folder and check the feature at `http://localhost:8000`. Test logged-out and logged-in behavior.
- **Ask before** adding dependencies, changing the data model, renaming pages, or deleting files.
- **Plain, readable code.** Use clear function names, comments only where the logic is not obvious, and semantic HTML (`<header>`, `<main>`, `<nav>`, `<form>` with `<label>`s).
- **Use the design system in `css/style.css`.** Reuse existing classes before adding new ones. Keep it consistent: one color palette, one font stack, responsive layout.
- Never commit secrets or personal data. Don't create real accounts for other people.

## Before you say "done" — checklist
- [ ] Logged out: opening `new.html`, `feed.html`, `post.html`, `edit.html` redirects to `login.html`.
- [ ] Logged in: Create, Read (list + detail), Update, and Delete all work, and data survives a page refresh.
- [ ] Logout link is visible on every logged-in page and works.
- [ ] No unstyled page; no console errors.
- [ ] Changes are summarized for me, and any remaining issues are listed honestly.

## Git workflow
- The repo lives on GitHub. Commit with clear messages (`Add delete post with confirmation`).
- Do not push or create a pull request unless I ask.
- Keep `main` working. For bigger features, use a branch (`feature/edit-post`).
