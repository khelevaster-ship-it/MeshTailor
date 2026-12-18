// The garment's family read from a cut (cloth plan stage 5, the type chooser; the crotch rule): node test/family_checks.js
//   DRAPE_BREAK=<name> breaks one part on purpose; each must fail its check: crotchrule (the cloth between the legs is not
//   looked at: trousers read as a skirt), openfront (the gap round the waist is not looked at: an open robe reads as a tunic)
// Synthetic only: four made-up garments on the test body (garment_body.json), each a shell 1.5 cm off the skin: a tunic (shoulders
// to mid-thigh, one tube round both legs below the crotch), a skirt (waist to knee, one tube), trousers (waist to ankle, a
// tube round each leg) and an open robe (the tunic with a 60 degree gap down the front). Each must read as its own family; a short
// top is still a tunic and a short wrap from the waist a skirt.
"use strict";
const fs = require("fs"), path = require("path"), D = require("../drape_core.js"), G = require("../garment_core.js");
let fails = 0; const check = (n, ok, info) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + n + (info ? "  " + info : "")); };
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit, BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array);
const F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, BP), H = L.H, g = 0.0065 * u, OFF = 0.015 * u;
// a ring 1.5 cm outside the outline of the given body parts at height y (32 directions round their joint middle)
function ring(y, parts, skip) { const pts = parts.flatMap(p => p.pts), cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length, r = new Array(32).fill(0), out = [];
  for (const [x, z] of pts) { const a = Math.atan2(z - cz, x - cx), k = ((Math.round((a + Math.PI) / (2 * Math.PI) * 32) % 32) + 32) % 32; r[k] = Math.max(r[k], Math.hypot(x - cx, z - cz)); }
  for (let k = 0; k < 32; k++) { const a = k / 32 * 2 * Math.PI - Math.PI; if (skip && skip(a)) continue; const rr = (r[k] || Math.max(...r)) + OFF; out.push(cx + rr * Math.cos(a), y, cz + rr * Math.sin(a)); }
  return out; }
// the body's front: the direction from the trunk's middle toward the nose side is taken from the toes (a body here faces +z)
const front = Math.PI / 2;
function garment(from, to, how) { const P = [];
  for (let y = from; y >= to; y -= 0.01 * u) { const ps = G.sliceParts(F, y, g).filter(p => p.n >= 30); if (!ps.length) continue;
    const below = y < L.crotch - 0.02 * H, legs = ps.slice(0, 2), trunk = [ps[0]];
    if (how === "trousers" && below && legs.length === 2) { P.push(...ring(y, [legs[0]]), ...ring(y, [legs[1]])); continue; }
    const pp = below ? legs : y > L.armpit ? [ps[0]] : trunk;
    P.push(...ring(y, pp, how === "open" ? a => Math.abs(Math.atan2(Math.sin(a - front), Math.cos(a - front))) < Math.PI / 6 : null)); }
  return new Float32Array(P); }
const shoulder = L.armpit + 0.06 * H, waist = (L.crotch + L.armpit) / 2, midThigh = L.crotch - 0.2 * H, knee = L.crotch - 0.25 * H, ankle = L.ly + 0.06 * H;
const cases = [["tunic", garment(shoulder, midThigh, "tunic"), "tunic"], ["skirt", garment(waist, knee, "skirt"), "skirt"], ["trousers", garment(waist, ankle, "trousers"), "trousers"],
  ["open robe", garment(shoulder, knee, "open"), "open"], ["short top", garment(shoulder, L.crotch + 0.05 * H, "tunic"), "tunic"], ["short wrap", garment(waist, L.crotch + 0.02 * H, "skirt"), "skirt"]];
for (const [name, P, want] of cases) { const r = G.readFamily(F, u, BP, P);
  check("the " + name + " reads as " + want + (want === "skirt" || want === "trousers" ? " (break crotchrule)" : want === "open" ? " (break openfront)" : ""), r.family === want, r.family + ": " + r.why.join("; ")); }
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
