// Clothe: a tunic or a toga on any body from a built-in pattern, no cut (Joel 1 Dec: "I just need a clothe button. It would
// then prompt you to generate a toga or tunic until we have more patterns"): node test/clothe_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: clothetype clothehem; the page's button: test/clothe_page_checks.js)
// Synthetic only: the test man and the test child (test/fit_fixtures.js), each clothed in a tunic and in a toga, quick (no
// full-detail pass), the way the Clothe button makes them.
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), G = require("../garment_core.js"), D = require("../drape_core.js");
let pass = 0, fail = 0; function ok(name, c, info) { if (c) pass++; else fail++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const t0 = Date.now(), R = {};
for (const who of ["man", "child"]) { const B = X.body(who);
  for (const kind of ["tunic", "toga"]) {
    const cut = G.builtinCut(B.F, B.u, B.BP, kind, D);
    const r = G.makeGarment({ D, u: B.u, body: { P: B.BP, T: B.BT }, cut: cut.P, shoulders: cut.shoulders, fine: 0 });
    // the garment's reach round the trunk at the chest and the hip: its girth over the body's (it goes all the way round)
    const L = B.L, gi = y => G.hungGirth(r.x, y, B.u), bg = y => G.trunkGirth(L, y), yC = L.armpit - 0.06 * B.H, yH = L.crotch + 0.12 * (L.armpit - L.crotch);
    // which shoulders it covers: cloth over each shoulder's top (a point at the shoulder's height, well out past the neck on that side)
    const mA = L.mid(L.armpit), cov = [1, -1].map(sd => { for (let i = 0; i < r.x.length; i += 3) if (r.x[i + 1] > L.shoulder - 0.01 * B.H && sd * (r.x[i] - mA[0]) > L.neckHalf + 0.04 * B.H) return true; return false; });
    R[who + " " + kind] = { r, hem: (r.report.hem - L.ly) / B.H, chest: gi(yC) / bg(yC), hip: gi(yH) / bg(yH), cov }; } }
const fmt = k => { const q = R[k]; return k + ": " + q.r.type.shoulders + " shoulder(s), covers " + q.cov.map(c => c ? "yes" : "no").join("/") + ", hem " + q.hem.toFixed(2) + " H, girth chest " + (q.chest || 0).toFixed(2) + " hip " + (q.hip || 0).toFixed(2) + ", inside " + q.r.report.inside + ", crossings " + q.r.report.cross + ", stretch95 " + (100 * q.r.report.strain95).toFixed(1) + "%"; };
const ks = Object.keys(R);
// 1. the kind asked for: a tunic covers both shoulders, a toga one (its left), on the man and the child
ok("kind: a tunic comes out covering both shoulders and a toga one shoulder, on the man and the child (break clothetype)",
  ks.every(k => /tunic/.test(k) ? R[k].r.type.shoulders === "two" && R[k].cov[0] && R[k].cov[1] : R[k].r.type.shoulders === "one" && R[k].cov[0] && !R[k].cov[1]), ks.map(fmt).join(" | "));
// 2. it goes on: all the way round the chest and hip with room (1.05x to 1.6x the body's girth), nothing inside the body,
// not folded through itself, not stretched (95% of the cloth under 4%)
ok("fit: each goes round the chest and hip with room, nothing inside the body or folded through, stretch under 4%",
  ks.every(k => { const q = R[k]; return q.chest > 1.05 && q.chest < 1.6 && q.hip > 1.05 && q.hip < 1.6 && q.r.report.inside === 0 && q.r.report.cross === 0 && q.r.report.strain95 < 0.04; }), "");
// 3. its length: a tunic to the knee (25-35% of the height up), a toga to the calf (15-25%)
ok("length: a tunic hangs to the knee and a toga to the calf (break clothehem)", ks.every(k => /tunic/.test(k) ? R[k].hem > 0.25 && R[k].hem < 0.35 : R[k].hem > 0.15 && R[k].hem < 0.25), "");
console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
console.log(fail ? fail + " clothe check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " clothe checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
