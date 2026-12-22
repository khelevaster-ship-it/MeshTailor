// Garments that are a front and a back joined at the shoulders, made from the pattern index's own outlines (22 Dec 2026, Joel:
// "add patterns"): the Roman tunic, chiton, tabard and tank top, on the test model's two bodies.
//   node test/two_panel_checks.js   (about 2 minutes; JOBS=tabard,tank makes only those)   BREAK=<name>, each must fail a check:
//   sewnsides (the tabard's sides are sewn up)   capwings (a wide panel's cap cannot fold up: it stands out past the shoulder like
//   a wing)   drawnneck (the drawn neckline is not used)   nocord (a garment worn belted hangs loose at the waist)
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const { Worker, isMainThread, workerData, parentPort } = require("worker_threads"), path = require("path");
const JOBS = [["roman", "tobb", "roman_tunic", 0], ["chiton", "mara", "chiton", 0], ["tabard", "tobb", "tabard", 0], ["tank", "tobb", "tank_top", 0.5]].filter(j => !process.env.JOBS || process.env.JOBS.split(",").includes(j[0]));
if (!isMainThread) {
  const D = require("../drape_core.js"), G = require("../garment_core.js"); global.window = {}; const [name, who, pat, fit] = workerData; require("../patterns/" + pat + ".js");
  const file = who === "mara" ? "mara_dress.js" : "tobb_body.js", b = require("./glb_read.js")(path.join(__dirname, "..", "test_model", file)).meshes.find(m => /body/i.test(m.name) || who === "tobb"), P = new Float32Array(b.P), T = new Uint32Array(b.T);
  let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } const u = (hi - lo) / (who === "mara" ? 1.66 : 1.78), F = new D.BodyField(P, T, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, P), H = L.H;
  const g = G.makeGarment({ D, u, body: { P, T }, pattern: Object.assign({ wearer: who === "mara" ? "woman" : "man" }, window.MeshTailorPatterns[pat]), fine: 0, fit }), x = g.x, n = x.length / 3, cm = v => 100 * v / u;
  // the caps: how far the cloth past the shoulder stands over the skin right under it
  const cap = []; const s = [0, 0, 0, 0]; for (let i = 0; i < n; i++) if (g.kind[i] === "shoulder" && Math.abs(x[i * 3]) > 0.13 * H) cap.push(F.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], s) ? cm(s[0]) : 15);
  cap.sort((a, b) => a - b); const wy = G.waistAt(F, L, u), sec = G.sectionAt(F, wy, { grid: 0.0065 * u, near: 0.15 * u }), per = sec.reduce((a, q, i) => a + Math.hypot(q[0] - sec[(i + 1) % sec.length][0], q[1] - sec[(i + 1) % sec.length][1]), 0), tape = y => cm(G.hungGirth(x, y, u));
  // open sides: is the cloth's front joined to its back beside the body
  const kinds = {}; for (const k of g.kind) kinds[k] = (kinds[k] || 0) + 1; const chest = L.armpit - 0.12 * H; let gapSide = 0; { const f = [], k = []; for (let i = 0; i < n; i++) if (Math.abs(x[i * 3 + 1] - chest) < 0.015 * u && x[i * 3] > 0) (g.side[i] > 0 ? f : k).push([x[i * 3], x[i * 3 + 2]]); const far = l => l.reduce((a, q) => q[0] > a[0] ? q : a, [-1e9, 0]); if (f.length && k.length) gapSide = cm(Math.abs(far(f)[1] - far(k)[1])); }
  // the neckline's lowest point under the shoulder point, flat, against the drawn one
  let nk = 1e9, top = -1e9; for (let i = 0; i < n; i++) { if (g.kind[i] === "neck") nk = Math.min(nk, g.uv[i * 2 + 1]); if (g.kind[i] === "shoulder") top = Math.max(top, g.uv[i * 2 + 1]); }
  parentPort.postMessage({ name, inside: g.report.inside, cross: g.report.cross, pull: 100 * g.report.pull95, cap: cap.length ? cap[Math.floor(0.9 * (cap.length - 1))] : 0, waist: tape(wy), bodyWaist: cm(per), kinds, gapSide, neck: cm(top - nk), n, from: g.type.sizeFrom }); return;
}
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => { const t0 = Date.now(), R = {}, q = JOBS.slice(); await Promise.all([0, 1, 2].map(async () => { for (let j; (j = q.shift());) await new Promise((res, rej) => { const w = new Worker(__filename, { workerData: j }); w.on("message", r => { R[r.name] = r; }); w.on("error", rej); w.on("exit", res); }); }));
  const f = v => v.toFixed(1), has = k => R[k];
  for (const k in R) check("whole, " + k + ": made from its own drawing, no point in the body and no fold through itself", R[k].inside === 0 && R[k].cross === 0, JSON.stringify({ size: R[k].from, points: R[k].n, inside: R[k].inside, through: R[k].cross }));
  for (const k of ["roman", "chiton"]) if (has(k)) check("caps, " + k + ": past the shoulder the wide panel lies down on the arm, nine tenths of its shoulder line under 2.5 cm over the skin (break capwings)", R[k].cap < 2.5, f(R[k].cap) + " cm");
  for (const k of ["roman", "chiton"]) if (has(k)) check("cord, " + k + ": worn belted, at the waist it goes round within three tenths of the body's own girth (break nocord)", R[k].waist < 1.3 * R[k].bodyWaist, f(R[k].waist) + " cm round a body of " + f(R[k].bodyWaist));
  if (has("tabard")) check("open sides: the tabard's front and back are not sewn at the sides, and stand 5 cm or more apart there (break sewnsides)", !!R.tabard.kinds.edge && !R.tabard.kinds.side && R.tabard.gapSide > 5, f(R.tabard.gapSide) + " cm apart; " + JSON.stringify(R.tabard.kinds));
  if (has("tank")) check("neckline: the tank top's is the drawn one, the mean of its front and back, 6 to 9 cm deep (break drawnneck)", R.tank.neck > 6 && R.tank.neck < 9, f(R.tank.neck) + " cm");
  for (const k in R) check("pull, " + k + ": hangs pulled out under " + (k === "tank" ? 8 : 5) + "% (95% of its edges" + (k === "tank" ? "; a knit cut smaller than the body, meant to stretch" : "") + ")", R[k].pull < (k === "tank" ? 8 : 5), f(R[k].pull) + "%");
  console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s"); console.log(fails ? fails + " two panel check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all two panel checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : "")); process.exit(fails ? 1 : 0); })();
