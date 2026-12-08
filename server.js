// Local web server for Panel Dex, started by `npm start` (http://localhost:8000 by default).
// Pages and the API go through lib/app.js, the same code Vercel runs, so local testing
// behaves like the live site.
// Everything in public/ (CSS, JavaScript) is sent as-is.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { handle } = require("./lib/app");

const PORT = Number(process.env.PORT) || 8000;
const PUBLIC_DIR = path.join(__dirname, "public");
const TYPES = {
  ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webp": "image/webp"
};

function sendFile(req, res, pathname) {
  const file = path.join(PUBLIC_DIR, path.normalize(pathname));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !type) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not found");
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": type });
    res.end(data);
  });
}

http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (error) {
    res.writeHead(400);
    return res.end("Bad request");
  }
  const dynamic = pathname === "/" || pathname.endsWith(".html") || pathname.startsWith("/api/") || pathname.startsWith("/auth/");
  if (dynamic) return handle(req, res);
  sendFile(req, res, pathname);
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Panel Dex is running at http://localhost:${PORT}  (Ctrl+C to stop)`);
});
