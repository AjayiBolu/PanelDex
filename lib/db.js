// MySQL connection for Panel Dex, using the mysql2 package.
// Set DATABASE_URL, for example:
//   mysql://USER:PASSWORD@HOST:PORT/DATABASE
// Locally that goes in the .env file; on Vercel it goes in the project's Environment Variables.
// Cloud databases (like TiDB Cloud) need an encrypted (TLS) connection; local MySQL usually doesn't.
// DATABASE_SSL=on or off overrides the guess.
const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");

let pool = null;
let tablesReady = null;

function getPool() {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Add it to .env (local) or to the Vercel project's Environment Variables.");
  }
  const host = new URL(url).hostname;
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(host);
  const useTls = (process.env.DATABASE_SSL || (isLocal ? "off" : "on")) === "on";

  pool = mysql.createPool({
    uri: url,
    ssl: useTls ? { minVersion: "TLSv1.2", rejectUnauthorized: true } : undefined,
    connectionLimit: 3,   // a serverless function only needs a few
    dateStrings: true,    // DATETIME comes back as "2026-11-29 15:04:05" (UTC), not a JS Date
    charset: "utf8mb4",
    enableKeepAlive: true
  });
  return pool;
}

// Runs one SQL statement with ? placeholders and returns its rows (or the insert/update result).
// The values are always sent separately, so they can never change the SQL itself.
async function query(sql, values = []) {
  const [result] = await getPool().query(sql, values);
  return result;
}

// Creates any missing tables from db/schema.sql. Runs once per server start.
function ensureTables() {
  if (!tablesReady) {
    tablesReady = (async () => {
      const file = path.join(__dirname, "..", "db", "schema.sql");
      const text = await fs.readFile(file, "utf8");
      const statements = text
        .split(/;\s*$/m)
        .map(part => part.replace(/^\s*--.*$/gm, "").trim())
        .filter(Boolean);
      for (const statement of statements) await query(statement);
    })().catch(error => {
      tablesReady = null; // try again on the next request
      throw error;
    });
  }
  return tablesReady;
}

// "2026-11-29 15:04:05" (UTC) for writing to a DATETIME column.
function sqlTime(date = new Date()) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

// "2026-11-29 15:04:05" (from MySQL) -> "2026-11-29T15:04:05Z" (what the pages use).
function isoTime(text) {
  return text ? text.replace(" ", "T") + "Z" : text;
}

module.exports = { query, ensureTables, sqlTime, isoTime };
