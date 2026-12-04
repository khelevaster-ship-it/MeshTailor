// Shared files (node): labels.js, the labels MeshShears, MeshTailor and MeshGrip share, is the pinned one, byte for byte
// (its home is MeshTailor: change it there, then copy and re-pin it in all three); where the sister repos sit beside
// this one on disk (SISTERS=<folder>, default ..), they are compared too.
//   node test/shared_checks.js     BREAK=shareddrift: one byte of labels.js changed (in memory), so the pin check must fail
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
let fails = 0, pass = 0; function check(name, ok, info) { if (ok) pass++; else fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const pins = fs.readFileSync(path.join(__dirname, "shared_pins.txt"), "utf8").split("\n").filter(l => l && !l.startsWith("#")).map(l => l.split(/\s+/));
const bad = [];
for (const [sha, file] of pins) { let b = fs.readFileSync(path.join(DIR, file)); if (B === "shareddrift") { b = Buffer.from(b); b[100] ^= 1; }
  if (crypto.createHash("sha256").update(b).digest("hex") !== sha) bad.push(file); }
check("every shared file matches its pin (" + pins.length + " file" + (pins.length === 1 ? "" : "s") + ")", !bad.length, bad.join(", "));
const sis = process.env.SISTERS || path.join(DIR, ".."), me = path.basename(DIR).toLowerCase();
const find = name => { try { const d = fs.readdirSync(sis).find(x => x.toLowerCase() === name.toLowerCase()); return d ? path.join(sis, d) : null; } catch (e) { return null; } };
for (const sister of ["MeshTailor", "MeshShears", "MeshGrip"].filter(n => n.toLowerCase() !== me)) {
  const d = find(sister); if (!d) { console.log("SKIP " + sister + " is not beside this folder (set SISTERS=<folder> to compare)"); continue; }
  const diff = pins.filter(([, f]) => fs.existsSync(path.join(d, f)) && !fs.readFileSync(path.join(d, f)).equals(fs.readFileSync(path.join(DIR, f)))).map(p => p[1]);
  check("the same files in " + sister + " are byte for byte the same", !diff.length, diff.join(", "));
}
console.log(fails ? fails + " shared check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all shared checks pass"); process.exit(fails ? 1 : 0);
