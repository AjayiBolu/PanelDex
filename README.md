# Panel Dex

A diary and review site for **manga and manhwa**, styled like a printed comic book.
Readers log the series they read, rate them from *Thud* (1) to *Kaboom!* (5), write reviews,
and like each other's reviews.

**Live site:** https://panel-dex.vercel.app

## Features

- **Accounts:** create an account, sign in, and log out. "Keep me signed in" lasts 30 days. Google sign-in is also supported.
- **Login gate:** the review, create, edit and series pages are only reachable after signing in.
- **Posts (create, read, update, delete):** log a series with a status (Reading, Completed, Plan to read), a 1–5 rating and a review. Only the author can edit or delete a post, and deleting asks for confirmation.
- **Series pages:** every manga and manhwa has a page with its details and all reader reviews, ranked by most liked or newest.
- **Likes:** readers can like other people's reviews once each.
- **Browse and search:** live series data from the AniList API, filtered to manga (Japan) or manhwa (Korea).
- **Design:** visitors get a comic book with page turns and a scrolling wall of covers. Signed-in readers get a full-width site that scrolls.

## Built with

| Part | Technology |
|---|---|
| Pages | HTML, hand-written CSS, vanilla JavaScript (no frameworks) |
| Server | Node.js (`lib/app.js`), running as a Vercel Function |
| Database | MySQL, through the `mysql2` package (hosted on TiDB Cloud, which is MySQL-compatible) |
| Series data | AniList GraphQL API |
| Hosting | Vercel, deployed from this GitHub repository |

## How it's organised

```
pages/          HTML pages. Sent only through the server, so the login gate always applies
public/         CSS and JavaScript, served as-is
lib/app.js      Server: pages, login gate, account and post API, Google sign-in
lib/db.js       MySQL connection and table setup
db/schema.sql   Database tables: users, sessions, posts, likes
api/index.js    Vercel entry point; hands every request to lib/app.js
server.js       Local web server (npm start), using the same lib/app.js
vercel.json     Vercel routing settings
```

## Security

- Passwords are stored only as salted PBKDF2 hashes.
- Sessions use random tokens in HttpOnly, Secure cookies; the database keeps only a hash of each token.
- Every SQL query uses placeholders, so user input can never change a query.
- The server checks every post, and who owns it, before saving, editing or deleting.
- Passwords and keys live in environment variables, never in the code.

## Running it locally

Requires Node.js 22 or newer and a MySQL database.

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to the MySQL database, for example
   `mysql://USER:PASSWORD@HOST:PORT/paneldex`. The Google settings are optional.
2. Install and start:

   ```
   npm install
   npm start
   ```

3. Open http://localhost:8000. The database tables are created automatically on first start.

The live site on Vercel reads the same settings (`DATABASE_URL`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`) from the project's Environment Variables.
