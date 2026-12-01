// The smooth seat for soft pieces, the fall-back chain and refits: node test/fit_seat_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: seatpoint nopullin nopairs refitdrift nokeep)
// Synthetic only (test/fit_fixtures.js): a two-wall soft slab (a pelt-like shell, 6 mm thick) on the front of a known tunic,
// floating 15 mm off it, sunk 5 mm into it, and lying on it. Run on 30 Nov the old fit crushed such shells (each point
// pushed by its own need) and nothing ever pulled a floating piece in.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), K = require("../fit_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const t0 = Date.now();
const B = X.body("man"), u = B.u, cloth = X.tunic(B);
const fit = (sl, extra) => K.fitWorn(Object.assign({ kind: "pelt", P: sl.P, T: sl.T, u, cloth: { x: cloth.P, T: cloth.T }, body: { P: B.BP, field: B.F, H: B.H } }, extra || {}));
const M = (P, sl) => K.measureWorn({ P, src: sl.P, T: sl.T, u, field: B.F, under: [B.BP, cloth.P], layers: [cloth.P] });
const f = v => (+v).toFixed(1), line = m => "seat p10/p50 " + f(m.seatP10) + "/" + f(m.seatP50) + " mm, " + m.below + " under the cloth, wall change p95 " + f(100 * m.thickP95) + "%, stretch p95 " + f(100 * m.stretchP95) + "%, flipped " + m.flipped;
const floating = X.slab(B, cloth, 0.015 * u), sunk = X.slab(B, cloth, -0.005 * u), lying = X.slab(B, cloth, 0);
const m0f = M(floating.P, floating), m0s = M(sunk.P, sunk);
const rf = fit(floating), rs = fit(sunk), rl = fit(lying), mf = M(rf.P, floating), ms = M(rs.P, sunk), ml = M(rl.P, lying);

// 1. the shell keeps its thickness and turns no face over (break seatpoint: each point by its own need; break nopairs: the two walls not tied)
ok("thick: a 6 mm two-wall shell keeps its wall within 10% and turns no face over, floating, sunk or lying (breaks seatpoint, nopairs)",
  [mf, ms, ml].every(m => m.thickP95 < 0.10 && m.flipped === 0), "floating: " + line(mf) + " | sunk: " + line(ms) + " | lying: " + line(ml));
// 2. a floating shell comes down onto the cloth (break nopullin)
ok("pull: a shell floating 15 mm off the cloth comes down: its lowest tenth 3 mm or less off it, its middle under half its old height (break nopullin)",
  rf.method === "smooth seat" && mf.seatP10 <= 3 && mf.seatP50 < 0.5 * m0f.seatP50, "before " + line(m0f) + " -> after " + line(mf));
// 3. a sunk shell comes out of the cloth
ok("push: a shell sunk 5 mm into the cloth comes out (points under the cloth down to a tenth or fewer)", rs.method === "smooth seat" && ms.below <= 0.1 * m0s.below && ms.seatP10 > 0,
  "before " + line(m0s) + " -> after " + line(ms));
// 4. a refit starts from the piece as drawn, so fitting twice agrees (break refitdrift: from where the last fit left it)
{ const again = fit(floating, { now: rf.P }); let d = 0; for (let i = 0; i < rf.P.length; i++) d = Math.max(d, Math.abs(again.P[i] - rf.P[i]));
  ok("refit: fitting twice agrees within 0.2 mm (break refitdrift)", 1000 * d / u <= 0.2, "largest difference " + (1000 * d / u).toFixed(3) + " mm"); }
// 5. a fit worse than the piece as drawn is not kept: the chain falls back (here a stretch cap of 0.1% the smooth seat cannot meet) (break nokeep)
{ const r = fit(floating, { opts: { stretchCap: 0.001 } });
  ok("keep: a fit past its stretch cap falls back to the rigid seat, with the reason (break nokeep)", r.method === "rigid seat" && /stretch/.test(r.fellBack || ""), r.method + (r.fellBack ? " (" + r.fellBack + ")" : "")); }
// 6. how long: the seat on this shell, and a 33,000-face boot seated as an other-soft piece (the time a piece costs in a browser)
{ const bt = X.boot(B, 1, 128, 64), ta = Date.now(); const rb = K.fitWorn({ kind: "soft", P: bt.P, T: bt.T, u, body: { P: B.BP, field: B.F, H: B.H }, noMeasure: true }), secs = (Date.now() - ta) / 1000;
  ok("time: a 33,000-face two-wall boot is seated in under 20 s (here, one core)", secs < 20, secs.toFixed(1) + " s, " + rb.method); }

console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " seat check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " seat checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
