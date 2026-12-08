// Vercel runs this file for every page and API request (see the rewrites in vercel.json).
// The real work is in lib/app.js, which server.js also uses when the site runs locally.
const { handle } = require("../lib/app");

module.exports = (req, res) => handle(req, res);
