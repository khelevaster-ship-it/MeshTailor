// Clothe: a tunic or a toga on any body from our own references, never a made-up shape (Joel 1 Dec: "how are we just making
// things up when we hhave references"): node test/clothe_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: clothegrade shouldertip bodyhit lastpush gradefit; the page's button: test/clothe_page_checks.js)
// The references: Tobb's tunic and belt on his body (test_model/tobb_*.js) and the one-cloth toga cut in Marvelous Designer
// from the developer's sketch on the boy (test_model/boy_toga.js). Each is brought to the test man's and the test child's
// height (test/fit_fixtures.js) and graded to them the way the Clothe button does it, quick (no full-detail pass).
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), G = require("../garment_core.js"), D = require("../drape_core.js"), glb = require("./glb_read.js"), path = require("path");
let pass = 0, fail = 0; function ok(name, c, info) { if (c) pass++; else fail++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const tm = f => path.join(__dirname, "..", "test_model", f), tobbB = glb(tm("tobb_body.js")).meshes[0], tobbP = glb(tm("tobb_pieces.js")).meshes, boy = glb(tm("boy_toga.js")).meshes;
const REF = { tunic: { body: tobbB, cut: tobbP.find(m => m.name === "Tunic"), extras: [tobbP.find(m => m.name === "Belt")], push: 0 },
  toga: { body: boy[0], cut: boy[1], extras: [], push: 0.004 } };
const hOf = P => { let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return [lo, hi - lo]; };
const sc = (P, s) => { const Q = new Float32Array(P.length); for (let i = 0; i < P.length; i++) Q[i] = P[i] * s; return Q; };
// the reference's own hem: how high its lowest point is over its body's floor, as a share of the body's height
const refHem = {}; for (const k in REF) { const [lo, H] = hOf(REF[k].body.P); refHem[k] = (hOf(REF[k].cut.P)[0] - lo) / H; }
const t0 = Date.now(), R = {};
for (const who of ["man", "child"]) { const B = X.body(who), L = B.L;
  for (const kind of ["tunic", "toga"]) { const ref = REF[kind], s = hOf(B.BP)[1] / hOf(ref.body.P)[1], u = B.u;
    const from = { P: sc(ref.body.P, s), T: ref.body.T }, cut = sc(ref.cut.P, s), extras = ref.extras.map(e => sc(e.P, s));
    if (ref.push) new D.BodyField(from.P, from.T, 0.01 * u, 0.15 * u).pushOut(cut, ref.push * u);
    let r = null, err = null; try { r = G.makeGarment({ D, u, body: { P: B.BP, T: B.BT }, cut, from, extras, shoulders: kind === "toga" ? "one" : "two", fine: 0 }); } catch (e) { err = e.message; }
    if (!r) { R[who + " " + kind] = { err }; continue; }
    const gi = y => G.hungGirth(r.x, y, u), bg = y => G.trunkGirth(L, y), yC = L.armpit - 0.06 * B.H, yH = L.crotch + 0.12 * (L.armpit - L.crotch);
    // which shoulders it covers: cloth over each shoulder's top (at the shoulder's height, well out past the neck on that side)
    const mA = L.mid(L.armpit), cov = [1, -1].map(sd => { for (let i = 0; i < r.x.length; i += 3) if (r.x[i + 1] > L.shoulder - 0.01 * B.H && sd * (r.x[i] - mA[0]) > L.neckHalf + 0.04 * B.H) return true; return false; });
    R[who + " " + kind] = { r, hem: (r.report.hem - L.ly) / B.H, chest: gi(yC) / bg(yC), hip: gi(yH) / bg(yH), cov }; } }
const ks = Object.keys(R), fmt = k => { const q = R[k]; if (!q.r) return k + ": not made (" + q.err + ")";
  return k + ": " + q.r.type.shoulders + " shoulder(s), covers " + q.cov.map(c => c ? "yes" : "no").join("/") + ", hem " + q.hem.toFixed(2) + " H (reference " + refHem[k.split(" ")[1]].toFixed(2) + "), girth chest " + (q.chest || 0).toFixed(2) + " hip " + (q.hip || 0).toFixed(2) + ", inside " + q.r.report.inside + ", crossings " + q.r.report.cross + ", stretch95 " + (100 * q.r.report.strain95).toFixed(1) + "%"; };
// 1. the reference's kind kept: the tunic covers both shoulders, the toga exactly one, on the man and the child
ok("kind: Tobb's tunic comes out covering both shoulders and the boy's toga one shoulder, on the man and the child (breaks shouldertip, clothegrade)",
  ks.every(k => R[k].r && (/tunic/.test(k) ? R[k].r.type.shoulders === "two" && R[k].cov[0] && R[k].cov[1] : R[k].r.type.shoulders === "one" && R[k].cov[0] !== R[k].cov[1])), ks.map(fmt).join(" | "));
// 2. it goes on: round the chest and hip with room (1.03x to 1.7x the body's girth), nothing inside the body, not folded
// through itself, not stretched (95% of the cloth under 5%)
ok("fit: each goes round the chest and hip with room, nothing inside the body or folded through, stretch under 5% (breaks bodyhit, lastpush)",
  ks.every(k => { const q = R[k]; return q.r && q.chest > 1.03 && q.chest < 1.7 && q.hip > 1.03 && q.hip < 1.7 && q.r.report.inside === 0 && q.r.report.cross === 0 && q.r.report.strain95 < 0.05; }), "");
// 3. its length is the reference's: the hem at the same share of the height as on the body it was made on (within 5%)
ok("length: each hem hangs where the reference's does, as a share of the height (within 0.05 H) (break bodyhit)",
  ks.every(k => R[k].r && Math.abs(R[k].hem - refHem[k.split(" ")[1]]) < 0.05), "");
// 4. How close works on a reference (16 Dec, Joel: "fitting clothes tighter all around"): the man's tunic at full fit comes in
// round the chest and hip (by 6% or more, to within 1.25 times the body), still on with nothing inside or folded through, stretch
// under 8% (graded rows sat at the reference's heights, so the fit found no tape and moved only the hem; break gradefit)
{ const B = X.body("man"), ref = REF.tunic, s = hOf(B.BP)[1] / hOf(ref.body.P)[1], u = B.u, L = B.L;
  const from = { P: sc(ref.body.P, s), T: ref.body.T }, cut = sc(ref.cut.P, s), extras = ref.extras.map(e => sc(e.P, s));
  let r = null, err = null; try { r = G.makeGarment({ D, u, body: { P: B.BP, T: B.BT }, cut, from, extras, shoulders: "two", fine: 0, fit: 1 }); } catch (e) { err = e.message; }
  const a = R["man tunic"], yC = L.armpit - 0.06 * B.H, yH = L.crotch + 0.12 * (L.armpit - L.crotch), gi = y => G.hungGirth(r.x, y, u) / G.trunkGirth(L, y);
  const c = r && gi(yC), h = r && gi(yH);
  ok("fitted: How close at full brings the man's tunic in round the chest and hip (6% or more, to within 1.25 times the body), nothing inside or folded through, stretch under 8% (break gradefit)",
    !!r && !!a && a.r && c <= 0.94 * a.chest && h <= 0.94 * a.hip && c < 1.25 && h < 1.25 && r.report.inside === 0 && r.report.cross === 0 && r.report.strain95 < 0.08,
    r ? "chest " + a.chest.toFixed(2) + " -> " + c.toFixed(2) + ", hip " + a.hip.toFixed(2) + " -> " + h.toFixed(2) + " times the body; inside " + r.report.inside + ", folded " + r.report.cross + ", stretch 95% " + (100 * r.report.strain95).toFixed(1) + "%" : "not made: " + err); }
console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
console.log(fail ? fail + " clothe check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " clothe checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
