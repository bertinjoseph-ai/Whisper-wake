const fs = require("fs");
const path = require("path");

const root = __dirname.replace(/scripts$/, "");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

for (const file of ["index.html", "script.js", "style.css"]) {
  fs.copyFileSync(path.join(root, file), path.join(dist, file));
}

console.log("Build mobile completato in dist/");
