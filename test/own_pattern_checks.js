// The T-tunic and the shift from the pattern index (22 Dec 2026, Joel's card "Remake both from our patterns"), and sleeves that
// hang (Joel the same evening: "take anthher pass at the sleeves and see if you can make them lkk like they are mre subject to
// gravit than they are now"): made on the test man and on a child built from it, and measured down the arms.
//   node test/own_pattern_checks.js   (under a minute)   BREAK=<name> makes one part wrong on purpose; each must fail a check:
//   sleevestiff (sleeve cloth cannot fold up: it stands off the arm like a shell)   sleevereach (a sleeve's length is counted from
//   the armpit, not over the shoulder: cuffs stop short of the wrist)   cuffloop (the cuffs are not brought to the wrist from where
//   the trials' came to rest)   cuffwidth (a sleeve cut back at the wrist keeps its far end's width)   patsleeve (no sleeves at all)
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const { Worker, isMainThread, workerData, parentPort } = require("worker_threads"), path = require("path");
const JOBS = [["robe", "mara", "long_robe", 0.75], ["tunic", "child", "t_tunic", 0.5], ["shift", "mara", "shift", 0.5]].filter(j => !process.env.JOBS || process.env.JOBS.split(",").includes(j[0]));   // (JOBS=robe makes only that one)
if (!isMainThread) {
  const D = require("../drape_core.js"), G = require("../garment_core.js"), X = require("./fit_fixtures.js"); global.window = {}; const [, who, pat, fit] = workerData; require("../patterns/" + pat + ".js");
  // (mara: the test model's own body, whose arms start further out than the test body's)
  const mara = () => { const b = require("./glb_read.js")(path.join(__dirname, "..", "test_model", "mara_dress.js")).meshes.find(m => m.name === "Mara_body"), BP = new Float32Array(b.P), BT = new Uint32Array(b.T); let lo = 1e9, hi = -1e9; for (let i = 1; i < BP.length; i += 3) { lo = Math.min(lo, BP[i]); hi = Math.max(hi, BP[i]); }
    const u = (hi - lo) / 1.66, F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, BP); return { u, BP, BT, F, L, H: L.H }; };
  const B = who === "mara" ? mara() : X.body(who), u = B.u, L = B.L, g = G.makeGarment({ D, u, body: { P: B.BP, T: B.BT }, pattern: Object.assign({ wearer: who === "mara" ? "woman" : who }, window.MeshTailorPatterns[pat]), fine: 0, fit }), A = G.armLines(L, B.BP), wr = G.armWrist(L, B.BP, A), mid = L.mid(L.armpit)[0], n = g.x.length / 3;
  // each point near an arm: how far down it (1 the wrist), how far over or under its line (square to it, up positive)
  const on = (P, sd, keep, far = 0.2 * u) => { const a = A[sd], o = []; for (let i = 0; i < P.length / 3; i++) { if (keep && !keep(i)) continue; const q = [0, 1, 2].map(k => P[i * 3 + k] - a.o[k]), d = v => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]; if (sd * (P[i * 3] - mid) > 0 && Math.hypot(d(a.up), d(a.fw)) < far) o.push([d(a.a) / wr, d(a.up), i]); } return o; };
  // (the sleeve's own cloth, by its flat place: a skirt beside the hand is not a sleeve)
  const cuffX = Math.min(...Array.from({ length: n }, (_, i) => g.kind[i] === "cuff" ? Math.abs(g.uv[i * 2]) : Infinity)), at = r => r.sleeveAt || r.sleeveEnd || {}, len = at(g.report).now || 0, slv = i => Math.abs(g.uv[i * 2]) > cuffX - len;
  const over = [], under = [], end = []; for (const sd of [1, -1]) { const b = on(B.BP, sd, null, 0.04 * B.H), c = on(g.x, sd, slv); for (const k of [0.7, 0.8, 0.9]) { const f = v => v.filter(q => Math.abs(q[0] - k) < 0.06).map(q => q[1]), bb = f(b), cc = f(c); if (bb.length < 6 || cc.length < 6) continue; over.push((Math.max(...cc) - Math.max(...bb)) / u); under.push((Math.min(...bb) - Math.min(...cc)) / u); }
// (where the cuff is: its top quarter, on the arm; the rest hangs)
    const cu = c.filter(q => g.kind[q[2]] === "cuff").sort((p, q) => q[1] - p[1]); const tq = cu.slice(0, Math.ceil(cu.length / 4)).map(q => q[0]); end.push(tq.reduce((s, v) => s + v, 0) / Math.max(1, tq.length)); }
  parentPort.postMessage({ over, under, end, cuff: (g.report.sleeveAt || {}).cuff || null, drawn: (g.report.sleeveAt || {}).drawn, wrist: wr, now: len, inside: g.report.inside, cross: g.report.cross, pull: g.report.pull95, loops: G.openLoops(g.T, n).loops });
} else {
  const t0 = Date.now(); let fails = 0; const ok = (name, c, info) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + name + "  " + info); }, cm = v => (100 * v).toFixed(1), mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  Promise.all(JOBS.map(j => new Promise((res, rej) => { const w = new Worker(__filename, { workerData: j, env: process.env }); w.on("message", res); w.on("error", rej); }))).then(R => {
    const by = {}; JOBS.forEach((j, i) => { by[j[0]] = R[i]; });
    for (const k in by) { const r = by[k]; ok(k + ": sewn whole (hem, neck and two cuffs open), nothing in the body or folded through, pulled out under 5% (95% of its edges)", r.loops === 4 && r.inside === 0 && r.cross <= 2 && r.pull < 0.05, r.loops + " openings, inside " + r.inside + ", folded through " + r.cross + ", pulled " + (100 * r.pull).toFixed(1) + "%"); }
    if (by.robe) { const r = by.robe; ok("hang: from past the elbow the robe's sleeve lies on the arm (under 1 cm over it) and its slack hangs below, 2 cm or more (break sleevestiff)", r.over.length > 3 && mean(r.over) < 0.01 && mean(r.under) > 0.02, "over the arm " + cm(mean(r.over)) + " cm (most " + cm(Math.max(...r.over)) + "), under it " + cm(mean(r.under)) + " cm (most " + cm(Math.max(...r.under)) + ")"); }
    if (by.shift) ok("elbow: the shift's sleeves end about the elbow, as drawn, not at the wrist (their cuffs between 45% and 85% of the way from the body's side to the wrist; break patsleeve)", by.shift.end.every(v => v > 0.45 && v < 0.85), by.shift.end.map(v => (100 * v).toFixed(0) + "%").join(" / "));
    for (const k of ["robe", "tunic"]) if (by[k]) ok("wrist, " + k + ": both cuffs land on the wrist (92% to 108% of the way there; breaks sleevereach, cuffloop)", by[k].end.every(v => v > 0.92 && v < 1.08), by[k].end.map(v => (100 * v).toFixed(0) + "%").join(" / "));
    if (by.tunic) { const r = by.tunic, c = r.cuff; ok("cuff: a tapered sleeve cut back at the wrist keeps the width it has there, wider than its far end (break cuffwidth)", !!c && r.drawn > r.wrist * 1.03 && c[1] > c[0] * 1.02, c ? "half round " + cm(c[0]) + " -> " + cm(c[1]) + " cm" : "no sleeve length read"); }
    console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s"); console.log(fails ? fails + " own pattern check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all own pattern checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : "")); process.exit(fails ? 1 : 0); }).catch(e => { console.error(e); process.exit(2); });
}
