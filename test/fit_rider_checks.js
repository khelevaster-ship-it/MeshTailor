// Rigid gear riding what it hangs from (fitting plan step 7): node test/fit_rider_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: rigidbend noride gearfar wideswing)
// Synthetic only (test/fit_fixtures.js): the step 6 tunic gathered at the waist, on the man and the child, with the step 6
// belt (drawn on the cut, 10 mm high, two hanger blocks under it) and, as their own pieces: a knife (3 x 15 x 1.5 cm) hung
// from the first hanger, its back sunk into the gathers as drawn; a sheath hung from the second hanger with a knife in it
// that touches only the sheath (a chain); and a bag beside the hip 3 cm off the cloth, touching nothing.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), K = require("../fit_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const t0 = Date.now(), f = v => (+v).toFixed(1), mmOf = (v, u) => 1000 * v / u;
// the largest distance any point moved off a rigid move of the whole (as a share of the piece's size)
function rigidErr(A, B) { const m = K.bestRigid(A, B), Q = m.apply(A); let e = 0, s = 0; for (let i = 0; i < A.length; i += 3) { e = Math.max(e, Math.hypot(Q[i] - B[i], Q[i + 1] - B[i + 1], Q[i + 2] - B[i + 2])); s = Math.max(s, Math.hypot(A[i] - A[0], A[i + 1] - A[1], A[i + 2] - A[2])); } return e / s; }
const swungOf = m => { const k = /swung (-?[0-9.]+)/.exec(m.method || ""); return k ? Math.abs(+k[1]) : 0; };
const gap = (A, B) => { let d = Infinity; for (let i = 0; i < A.length; i += 3) for (let j = 0; j < B.length; j += 3) d = Math.min(d, Math.hypot(A[i] - B[j], A[i + 1] - B[j + 1], A[i + 2] - B[j + 2])); return d; };
for (const fig of ["man", "child"]) {
  const B = X.body(fig), u = B.u, s = B.H / 1.3304, cloth0 = X.tunic(B), yb = X.belt(B, cloth0).y0 + 0.015 * u, cloth = X.folds(B, cloth0, 0.006 * u, 16, yb), band = [yb - 0.015 * u, yb + 0.015 * u];
  const bt = X.beltWithHangers(B, cloth0, [40, 140], { up: 0.01 * u }), hf = K.clothField(B.F, cloth.P, cloth.T, u);
  // where each hanger hangs: its angle, its outer radius and its foot
  const hang = bt.hangers.map(vs => { let x = 0, z = 0, r = 0, y = Infinity; for (const i of vs) { x += bt.P[i * 3] / vs.length; z += bt.P[i * 3 + 2] / vs.length; r = Math.max(r, Math.hypot(bt.P[i * 3] - bt.c[0], bt.P[i * 3 + 2] - bt.c[1])); y = Math.min(y, bt.P[i * 3 + 1]); } return { a: Math.atan2(z - bt.c[1], x - bt.c[0]), r, y }; });
  const knife = X.hungBox(bt.c, hang[0].a, hang[0].r, hang[0].y - 0.001 * u, 0.03 * u * s, 0.15 * u * s, 0.015 * u * s);
  const sheath = X.hungBox(bt.c, hang[1].a, hang[1].r, hang[1].y - 0.001 * u, 0.04 * u * s, 0.12 * u * s, 0.02 * u * s);
  const inner = X.hungBox(bt.c, hang[1].a, hang[1].r + 0.004 * u * s, hang[1].y - 0.03 * u * s, 0.025 * u * s, 0.16 * u * s, 0.006 * u * s);   // (sticks out of the sheath's mouth: touches the sheath only)
  // the bag beside the hip, 3 cm off the cloth at its nearest
  const L = B.L, yh = L.crotch + 0.05 * B.H, mA = L.mid(yh); let rr = 0; for (let i = 0; i < cloth.P.length; i += 3) if (Math.abs(cloth.P[i + 1] - yh) < 0.02 * u && cloth.P[i] < mA[0] && Math.abs(cloth.P[i + 2] - mA[1]) < 0.03 * u) rr = Math.max(rr, mA[0] - cloth.P[i]);
  const bag = X.hungBox([mA[0], mA[1]], Math.PI, rr + 0.03 * u + 0.05 * u * s, yh + 0.05 * u * s, 0.12 * u * s, 0.1 * u * s, 0.05 * u * s);
  const items = [{ name: "belt", kind: "belt", P: bt.P, T: bt.T }, { name: "knife", kind: "gear", P: knife.P, T: knife.T }, { name: "inner knife", kind: "gear", P: inner.P, T: inner.T }, { name: "sheath", kind: "gear", P: sheath.P, T: sheath.T }, { name: "bag", kind: "gear", P: bag.P, T: bag.T }];
  const r = K.fitBatch(items, { u, cloth: { x: cloth.P, T: cloth.T, belt: band }, body: { P: B.BP, T: B.BT, field: B.F, H: B.H } });
  const hangerP = (P, k) => Float32Array.from([].concat(...Array.from(bt.hangers[k], i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])));
  const minH = P => { let m = Infinity; for (let i = 0; i < P.length; i += 3) m = Math.min(m, hf(P[i], P[i + 1], P[i + 2])); return m; };
  // 1. the knife rides its hanger, unbent, still hung from it, its back resting 1-4 mm off the cloth, nothing in the body
  const kP = r.P[1], e1 = rigidErr(knife.P, kP), d0 = gap(knife.P, hangerP(bt.P, 0)), d1 = gap(kP, hangerP(r.P[0], 0)), hk0 = minH(knife.P), hk = minH(kP), ins = B.F.insideCount(kP, 0.001 * u);
  ok(fig + ": the knife rides its hanger unbent (rigid error under 0.1%), still hung from it (within 2 mm), its back resting on the cloth (pressing it at most 3 mm, at most 4 mm off it), swung no more than 15 degrees, nothing in the body (breaks rigidbend, noride, wideswing)",
    e1 < 0.001 && Math.abs(mmOf(d1 - d0, u)) <= 2 && mmOf(hk, u) >= -3.1 && mmOf(hk, u) <= 4.1 && swungOf(r.reports[1]) <= 15 && ins === 0,
    r.reports[1].method + "; rigid error " + (100 * e1).toFixed(3) + "%, off the hanger " + f(mmOf(d0, u)) + " -> " + f(mmOf(d1, u)) + " mm, back off the cloth " + f(mmOf(hk0, u)) + " -> " + f(mmOf(hk, u)) + " mm, " + ins + " in the body");
  // 2. the chain: the sheath rides the second hanger, the knife in it rides the sheath (not the belt), both unbent
  const e2 = Math.max(rigidErr(sheath.P, r.P[3]), rigidErr(inner.P, r.P[2])), ds0 = gap(inner.P, sheath.P), ds1 = gap(r.P[2], r.P[3]), dh0 = gap(sheath.P, hangerP(bt.P, 1)), dh1 = gap(r.P[3], hangerP(r.P[0], 1));
  ok(fig + ": a knife in a sheath rides the sheath, which rides the belt: both unbent, the knife still in it and the sheath still on its hanger (within 2 mm), swung no more than 15 degrees (breaks noride, wideswing)",
    e2 < 0.001 && Math.abs(mmOf(ds1 - ds0, u)) <= 2 && Math.abs(mmOf(dh1 - dh0, u)) <= 2 && swungOf(r.reports[3]) <= 15 && /rides sheath/.test(r.reports[2].method) && /rides belt/.test(r.reports[3].method),
    "knife: " + r.reports[2].method + ", sheath: " + r.reports[3].method + "; rigid error " + (100 * e2).toFixed(3) + "%, knife to sheath " + f(mmOf(ds0, u)) + " -> " + f(mmOf(ds1, u)) + " mm, sheath to hanger " + f(mmOf(dh0, u)) + " -> " + f(mmOf(dh1, u)) + " mm");
  // 3. the bag beside the hip, touching nothing and clear of the cloth, is left where it was drawn
  let mv = 0; for (let i = 0; i < bag.P.length; i++) mv = Math.max(mv, Math.abs(r.P[4][i] - bag.P[i]));
  ok(fig + ": a bag hanging beside the hip, clear of the cloth and touching nothing, is left where it was drawn (break gearfar)", mmOf(mv, u) < 0.01, r.reports[4].method + "; moved " + f(mmOf(mv, u)) + " mm, " + f(mmOf(minH(bag.P), u)) + " mm off the cloth");
}
console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " rider check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " rider checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
