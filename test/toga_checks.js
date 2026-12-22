// The toga from one piece of cloth (22 Dec 2026; Joel: "can we figure out a way to make the toga pattern out of one piece and not 2
// seperate pieces?"): the pattern index's wrap mantle, one rectangle with no seam, on Tobb and Mara at the quick setting,
// and on Tobb at full detail.
//   node test/toga_checks.js   (about 3 minutes; WHO=tobb, WHO=mara or WHO=fine alone)
//   BREAK=<name>: togaslip (the cloth for the lap is left in the top edge, which sinks down the chest)   togapin (not pinned on the
//   shoulder)   togaopen (no waist tie, so the side falls open)   togapleat (the gathered cloth is put on flat, not in pleats)
//   fewrounds (the last smoothing stops after 4 rounds, as before the toga; folds stay through each other at full detail)
"use strict";
const { Worker, isMainThread, workerData, parentPort } = require("worker_threads"), path = require("path"), BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
if (!isMainThread) {
  const D = require("../drape_core.js"), G = require("../garment_core.js"), fine = workerData === "fine", who = fine ? "tobb" : workerData; global.window = {}; require("../patterns/wrap_mantle.js");
  const b = require("./glb_read.js")(path.join(__dirname, "..", "test_model", who === "mara" ? "mara_dress.js" : "tobb_body.js")).meshes.find(m => /body/i.test(m.name) || who === "tobb"), P = new Float32Array(b.P), T = new Uint32Array(b.T);
  let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } const u = (hi - lo) / (who === "mara" ? 1.66 : 1.78), F = new D.BodyField(P, T, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, P), H = L.H;
  const g = G.makeGarment({ D, u, body: { P, T }, pattern: Object.assign({ wearer: who === "mara" ? "woman" : "man" }, window.MeshTailorPatterns.wrap_mantle), fine: fine ? 1 : 0, fit: 0, tailor: { hem: 0.27 }, under: [] }), s = g.sewn, x = s.x, n = x.length / 3, r = { who, n, crumpled: g.report.crumpled, inside: g.report.inside, cross: g.report.cross, pull: 100 * g.report.pull95 };
  // one sheet: its points all joined, one edge all the way round, and that edge flat on the table a rectangle
  { const up = Array.from({ length: n }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let t = 0; t < s.T.length; t += 3) { up[root(s.T[t])] = root(s.T[t + 1]); up[root(s.T[t + 1])] = root(s.T[t + 2]); } r.pieces = up.filter((v, i) => v === i).length; r.edges = G.openLoops(s.T, n).loops; }
  { const U = g.uv; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, A = 0; for (let i = 0; i < U.length; i += 2) { x0 = Math.min(x0, U[i]); x1 = Math.max(x1, U[i]); y0 = Math.min(y0, U[i + 1]); y1 = Math.max(y1, U[i + 1]); } for (let t = 0; t < g.T.length; t += 3) { const [a, c, d] = [0, 1, 2].map(k => g.T[t + k] * 2); A += Math.abs((U[c] - U[a]) * (U[d + 1] - U[a + 1]) - (U[d] - U[a]) * (U[c + 1] - U[a + 1])) / 2; } r.rect = A / ((x1 - x0) * (y1 - y0)); }
  const c = L.mid(L.armpit), cm = v => 100 * v / u, neck = [], pin = []; for (let i = 0; i < n; i++) (s.kind[i] === "neck" ? neck : s.kind[i] === "pin" ? pin : []).push(x[i * 3 + 1]);
  r.slip = cm(L.armpit - Math.min(...neck)); r.pinLow = cm(L.neck - Math.min(...pin));   // (how far the top edge hangs under the armpit; how far the pinned edge lies under the neck)
  // the widest gap in the cloth round the body, in degrees, at the hips and a hand lower
  r.gap = 0; for (const y of [L.crotch + 0.04 * H, L.crotch - 0.02 * H]) { const m = L.mid(L.crotch), a = []; for (let t = 0; t < s.T.length; t += 3) for (let k = 0; k < 3; k++) { const p = s.T[t + k] * 3, q = s.T[t + (k + 1) % 3] * 3; if ((x[p + 1] - y) * (x[q + 1] - y) > 0) continue; const w = (y - x[p + 1]) / ((x[q + 1] - x[p + 1]) || 1e-9); a.push(Math.atan2(x[p] + w * (x[q] - x[p]) - m[0], x[p + 2] + w * (x[q + 2] - x[p + 2]) - m[1])); } a.sort((p, q) => p - q); for (let i = 0; i < a.length; i++) r.gap = Math.max(r.gap, 180 / Math.PI * (i ? a[i] - a[i - 1] : a[0] + 2 * Math.PI - a[a.length - 1])); }
  parentPort.postMessage(r); return;
}
(async () => { const f = v => v.toFixed(1);
  await Promise.all((process.env.WHO ? [process.env.WHO] : ["tobb", "mara", "fine"]).map(w => new Promise((res, rej) => { const k = new Worker(__filename, { workerData: w }); k.on("error", rej); k.on("message", r => {
    if (w === "fine") { check("tobb, full detail: no fold through itself, no point in the body (break fewrounds)", r.cross === 0 && r.inside === 0, r.cross + ", " + r.inside); return res(); }
    check(w + ": the gathered cloth hangs in pleats: few folds to smooth apart at the end (break togapleat)", r.crumpled < 65, r.crumpled + " crossings before the last smoothing");
    check(w + ": one piece of cloth: a plain rectangle, one edge all the way round, no seam", r.pieces === 1 && r.edges === 1 && r.rect > 0.995, r.pieces + " piece, " + r.edges + " edge, " + f(100 * r.rect) + "% of its box");
    check(w + ": no point in the body, no fold through itself, not stretched", r.inside === 0 && r.cross === 0 && r.pull < 5, r.inside + ", " + r.cross + ", " + f(r.pull) + "%");
    check(w + ": its top edge stays up under the right arm, within 10 cm of the armpit (break togaslip)", r.slip < 10, f(r.slip) + " cm");
    check(w + ": it hangs from the left shoulder (break togapin)", r.pinLow < 9, f(r.pinLow) + " cm under the neck");
    check(w + ": it closes down the open side: no gap round the hips or below wider than 12 degrees (break togaopen)", r.gap < 12, f(r.gap) + " degrees"); res(); }); })));
  console.log(fails ? fails + " toga check(s) FAILED" : "all toga checks pass"); process.exit(fails ? 1 : 0); })();
