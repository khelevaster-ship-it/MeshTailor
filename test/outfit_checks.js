// The climate outfits (22 Dec 2026, Joel: "look at the prpsed cultural and climate base garm we have apprved and try t target
// those first"): garments with legs, garments worn over others, a drawn pattern cut to another length and flare, the wrap skirt,
// the one-strap top, the sash, the shoulder cape and the hood, on the test model's two bodies at the quick setting.
//   node test/outfit_checks.js   (about 2 minutes; JOBS=trousers,cape makes only those)   BREAK=<name>, each must fail a check:
//   legfit (How close does nothing to the legs)   crotchseam (the crotch is not sewn)   notie (nothing draws trousers in at the waist)
//   underlayer (the tunic is hung as if on bare skin)   hemcut (the length asked is not cut)   flare (the gores are left out)
//   hempoints (the flared hem is cut straight)   onestrap (the left strap is left on)   wraptie (nothing holds the wrap or the sash up)
//   capepin (the cape is not pinned at the throat)   hoodset (the hood is not set on the crown)   hoodhead (the hood as tall as drawn,
//   whatever head it goes over)   sheetseam (the hood's halves are not sewn)
"use strict";
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const { Worker, isMainThread, workerData, parentPort } = require("worker_threads"), path = require("path");
const T1 = { hem: 0.2, flare: 2, belt: true };
// name, body, layers from the skin out: [pattern, fit, tailor]; the measures are of the last one
const ALL = { robe: ["tobb", [["long_robe", 0.75, { hem: 0.05, flare: 2.3, belt: true }], ["sash", 0, { wide: 0.045 }]]], trousers: ["tobb", [["trousers", 0.5]]], leggings: ["mara", [["leggings", 0.5]]], shorts: ["tobb", [["shorts", 0]]], layers: ["tobb", [["trousers", 0], ["t_tunic", 0.5, T1], ["sash", 0, { wide: 0.05 }]]],
  wrap: ["mara", [["wrap_skirt", 0, { hem: 0.37, slant: 0.1 }]]], top: ["mara", [["tank_top", 0.8, { hem: 0.64, crop: true, oneShoulder: true }]]], cape: ["tobb", [["shoulder_cape", 0]]], hood: ["tobb", [["hood_with_cape", 0]]], hoodw: ["mara", [["hood_with_cape", 0]]] };
const JOBS = Object.keys(ALL).filter(k => !process.env.JOBS || process.env.JOBS.split(",").includes(k));
if (!isMainThread) {
  const D = require("../drape_core.js"), G = require("../garment_core.js"); global.window = {}; const name = workerData, [who, layers] = ALL[name];
  const b = require("./glb_read.js")(path.join(__dirname, "..", "test_model", who === "mara" ? "mara_dress.js" : "tobb_body.js")).meshes.find(m => /body/i.test(m.name) || who === "tobb"), P = new Float32Array(b.P), T = new Uint32Array(b.T);
  let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } const u = (hi - lo) / (who === "mara" ? 1.66 : 1.78), F = new D.BodyField(P, T, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, P), H = L.H, cm = v => 100 * v / u, wy = G.waistAt(F, L, u);
  const per = h => h.reduce((a, q, i) => a + Math.hypot(q[0] - h[(i + 1) % h.length][0], q[1] - h[(i + 1) % h.length][1]), 0), q = (l, f) => l.slice().sort((a, b) => a - b)[Math.floor(f * (l.length - 1))];
  const under = [], out = []; for (const [pat, fit, tailor] of layers) { require("../patterns/" + pat + ".js"); const g = G.makeGarment({ D, u, body: { P, T }, pattern: Object.assign({ wearer: who === "mara" ? "woman" : "man" }, window.MeshTailorPatterns[pat]), fine: 0, fit, tailor: tailor || null, under: under.slice() }), s = g.sewn || g, x = s.x, n = x.length / 3;
    const r = { pat, inside: g.report.inside, cross: g.report.cross, pull: 100 * g.report.pull95, loops: G.openLoops(s.T, n), n }, ys = k => { const o = []; for (let i = 0; i < n; i++) if (s.kind[i] === k) o.push(x[i * 3 + 1]); return o; }, near = (y, sd) => { const o = []; for (let i = 0; i < n; i++) if (Math.abs(x[i * 3 + 1] - y) < 0.012 * u && (!sd || x[i * 3] * sd > 0)) o.push([x[i * 3], x[i * 3 + 2]]); return o.length > 5 ? per(G.hull2(o)) : 0; };
    // under what is already on: this garment's points that lie nearer the skin than the garment under them (its height off the skin there)
    r.under = 0; if (under.length) { const K = new D.BodyField(P, T, 0.01 * u, 0.15 * u), a = [0, 0, 0, 0], f = [0, 0, 0, 0]; for (const z of under) K.addLayer(z.x, 0, 0.012 * u); for (let i = 0; i < n; i++) if (K.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], a)) { K.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], f, K.F); if (a[0] < f[0] - 0.002 * u) r.under++; } }
    { const c = new Map(); for (let t = 0; t < s.T.length; t += 3) for (let k = 0; k < 3; k++) { const a = s.T[t + k], z = s.T[t + (k + 1) % 3], key = Math.min(a, z) * n + Math.max(a, z); c.set(key, (c.get(key) || 0) + 1); } r.slit = 0; for (const [key, v] of c) if (v === 1 && s.kind[Math.floor(key / n)] === "crotch" && s.kind[key % n] === "crotch") r.slit++; }
    r.hem = (q(ys("hem"), 0.5) - lo) / H; r.hemSpread = cm(q(ys("hem"), 0.95) - q(ys("hem"), 0.05)); r.waist = cm(near(wy)); r.bodyWaist = cm(per(G.sectionAt(F, wy, { grid: 0.0065 * u, near: 0.02 * u })));
    { const w = ys("waist"); r.waistAt = w.length ? cm(q(w, 0.05) - wy) : null; }
    if (/trousers|leggings|shorts/.test(pat)) { const y = pat === "shorts" ? L.crotch - 0.02 * H : lo + 0.28 * H, leg = [], c = L.mid(L.crotch)[0]; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.01 * u && P[i] > c && P[i] < c + 0.17 * H) leg.push([P[i], P[i + 2]]); r.leg = near(y, 1) / per(G.hull2(leg)); }
    if (g.uv && pat === "t_tunic") { const wd = y => { let a = 0; for (let i = 0; i < n; i++) if (Math.abs(g.uv[i * 2 + 1] - y) < 0.02 * u) a = Math.max(a, Math.abs(g.uv[i * 2])); return a; }, bot = Math.min(...Array.from({ length: n }, (_, i) => g.uv[i * 2 + 1])); r.flare = wd(bot + 0.02 * u) / wd(L.crotch + 0.06 * H); }
    if (pat === "tank_top") { let a = 0, z = 0; for (let i = 0; i < n; i++) if (s.kind[i] === "shoulder") x[i * 3] > 0 ? a++ : z++; r.straps = (a > 0) + (z > 0); }
    if (pat === "shoulder_cape") { const p = ["pinA", "pinB"].map(k => s.kind.indexOf(k)); r.pin = cm(Math.hypot(...[0, 1, 2].map(c => x[p[0] * 3 + c] - x[p[1] * 3 + c]))); }
    if (pat === "hood_with_cape") { let top = -1e9, front = -1e9; for (let i = 0; i < n; i++) { top = Math.max(top, x[i * 3 + 1]); if (x[i * 3 + 1] > L.hy - 0.03 * H) front = Math.max(front, x[i * 3 + 2]); } let hz = -1e9; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > L.hy - 0.06 * H) hz = Math.max(hz, P[i + 2]); r.crown = cm(top - L.hy); r.front = cm(hz - front); const fold = []; for (let t = 0; t < s.T.length; t += 3) { const y = (x[s.T[t] * 3 + 1] + x[s.T[t + 1] * 3 + 1] + x[s.T[t + 2] * 3 + 1]) / 3; if (y > L.neck - 0.02 * H && y < L.neck + 0.05 * H) fold.push(1); } r.s95 = 100 * g.report.strain95; r.neckCloth = fold.length; }
    under.push({ x: g.x, T: g.T }); out.push(r); }
  parentPort.postMessage({ name, out }); return;
}
(async () => { const t0 = Date.now(), R = {}, q = JOBS.slice(); await Promise.all(Array.from({ length: +(process.env.WORKERS || 3) }, async () => { for (let j; (j = q.shift());) await new Promise((res, rej) => { const w = new Worker(__filename, { workerData: j }); w.on("message", r => { R[r.name] = r.out; if (process.env.SHOW) for (const z of r.out) console.log(r.name, JSON.stringify(z, (_, v) => typeof v === "number" ? +v.toFixed(2) : v)); }); w.on("error", rej); w.on("exit", res); }); }));
  const f = v => v.toFixed(1), L = (k, i) => R[k] && R[k][i === undefined ? R[k].length - 1 : i], legs = ["trousers", "leggings"].filter(k => R[k]);
  for (const k in R) check("whole, " + k + ": no point in the body, no fold through itself, every seam joining just two pieces of cloth", R[k].every(r => r.inside === 0 && r.cross === 0 && r.loops.over === 0), JSON.stringify(R[k].map(r => [r.pat, r.n, r.inside, r.cross, r.loops.over])));
  for (const k of legs) check("legs, " + k + ": one garment with three openings, the waist and two legs, so the crotch is sewn right through (break crotchseam)", L(k).loops.loops === 3 && L(k).slit === 0, L(k).loops.loops + " openings, " + L(k).slit + " open edges along the crotch");
  for (const k of legs) check("legs, " + k + ": taken in by How close 50%, round the calf within a fifth of the leg's own girth (break legfit)", L(k).leg < 1.2, f(100 * L(k).leg) + "%");
  if (L("trousers")) check("waist: trousers are drawn in at the waist, within 3% of the body's own girth (break notie)", L("trousers").waist > 50 && L("trousers").waist < 1.03 * L("trousers").bodyWaist, f(L("trousers").waist) + " cm round a body of " + f(L("trousers").bodyWaist));
  if (R.layers) { const t = L("layers", 1), z = L("layers", 2);
    check("layers: the tunic lies outside the trousers under it, and the sash outside both, everywhere (break underlayer)", t.under === 0 && z.under === 0, t.under + " and " + z.under + " points further in");
    check("length: cut to end at 20% of the body's height, it does, within 1.5% (break hemcut)", Math.abs(t.hem - 0.2) < 0.015, f(100 * t.hem) + "%");
    check("flare: cut with a full skirt, its hem is a quarter wider or more than its hip (break flare)", t.flare > 1.25, f(100 * t.flare) + "%");
    check("hem: the full skirt's hem hangs level, 90% of it within 4 cm (break hempoints)", t.hemSpread < 4, f(t.hemSpread) + " cm"); }
  if (L("wrap")) check("tie: the wrap skirt stays up where it was tied, within a centimetre and a half of the waist (break wraptie)", Math.abs(L("wrap").waistAt) < 1.5, f(L("wrap").waistAt) + " cm");
  if (L("wrap")) check("slant: the wrap's hem falls from one end to the other by 10% of the height, less what folds take up", L("wrap").hemSpread > 10 && L("wrap").hemSpread < 18, f(L("wrap").hemSpread) + " cm");
  if (L("top")) check("one strap: the short top hangs from one shoulder and ends over the hips (break onestrap)", L("top").straps === 1 && L("top").hem > 0.6, L("top").straps + " strap(s), hem at " + f(100 * L("top").hem) + "%");
  if (L("cape")) check("pin: the cape's two front corners meet at the throat (break capepin)", L("cape").pin < 3, f(L("cape").pin) + " cm apart");
  for (const k of ["hood", "hoodw"]) if (L(k)) { const r = L(k); check("hood, " + k + ": two halves sewn into one, open only at the face and the hem (break sheetseam)", r.loops.loops === 2, r.loops.loops + " openings");
    check("hood, " + k + ": covers the crown and comes forward to within 5 cm of the forehead (break hoodset)", r.crown > 0 && r.front < 5, f(r.crown) + " cm over the crown, " + f(r.front) + " cm behind the forehead");
    check("hood, " + k + ": as tall as the head asks, not bunched up round the neck: nine tenths of its edges within 45% of their cut length (break hoodhead)", r.s95 < 45, f(r.s95) + "%"); }
  console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s"); console.log(fails ? fails + " outfit check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all outfit checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : "")); process.exit(fails ? 1 : 0);
})();
