// The measures every accessory fit is judged by: node test/fit_measure_checks.js
//   (BREAK=<name> makes one measure blind on purpose: noshow noinside nothick norigid)
// Synthetic only (test/fit_fixtures.js): a belt round a known tunic, a 33,000-face two-wall boot round a leg, a knife. Clean,
// each reads zero; with a defect planted (the belt sunk into the cloth over 20 degrees, a strip of the boot pulled into the
// leg, the boot's inner wall crushed onto its outer wall, the knife bent) the measure finds it, and only there.
// The end prints today's baseline: the old finish-step fits (fitBelt, fitBoot, gearOutside) measured on the same pieces.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), K = require("../fit_core.js"), G = require("../garment_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const t0 = Date.now();
const B = X.body("man"), u = B.u, cloth = X.tunic(B), belt = X.belt(B, cloth), boot = X.boot(B, 1, 128, 64), kn = X.knife(B);
const M = (P, src, T, under) => K.measureWorn({ P, src, T, u, field: B.F, under });
const f = (v, d) => (+v).toFixed(d === undefined ? 1 : d);
const line = m => "inside " + m.inside + ", showing " + m.show + " of " + m.cells + " cells, gap p50 " + f(m.gapP50) + " mm, stretch p95 " + f(100 * m.stretchP95) + "%, wall change p95 " + f(100 * m.thickP95) + "%, flipped " + m.flipped + ", rigid error " + f(100 * m.rigidErr, 3) + "%";
// a coarse cell's angle (degrees, about the measure's own axis) and height index
const cellAng = (m, c) => ((c % m.cellNA) + 0.5) / m.cellNA * 360 - 180, cellK = (m, c) => Math.floor(c / m.cellNA);
const angOf = (P, i, c) => Math.atan2(P[i + 2] - c[1], P[i] - c[0]) * 180 / Math.PI;
const inArc = (a, lo, hi) => { a = ((a - lo) % 360 + 360) % 360; return a <= hi - lo; };

// 1. clean pieces read zero
const mb = M(belt.P, null, belt.T, [B.BP, cloth.P]), mk = M(boot.P, null, boot.T, [B.BP]), mn = M(kn.P, null, kn.T, [B.BP, cloth.P]);
ok("clean: a belt 2 mm off the cloth reads 0 inside, 0 showing, nothing stretched or turned over", mb.inside === 0 && mb.show === 0 && mb.cells > 100 && mb.stretchP95 < 1e-6 && mb.flipped === 0 && mb.gapP50 > 0, line(mb));
ok("clean: a two-wall boot 3 mm off the leg reads 0 inside and 0 showing (" + boot.T.length / 3 + " faces, measured in " + f(mk.secs, 2) + " s)", mk.inside === 0 && mk.show === 0 && mk.cells > 300 && mk.thickP95 < 1e-6 && mk.pairs > 1000, line(mk));

// 2. the belt sunk into the cloth over 20 degrees (its outer face 3 mm under the cloth): showing there, and only there (break noshow)
{ const P = new Float32Array(belt.P), sink = belt.gap + belt.thick + 0.003 * u; let moved = 0;
  for (let i = 0; i < P.length; i += 3) if (inArc(angOf(P, i, belt.c), 0, 20)) { const dx = P[i] - belt.c[0], dz = P[i + 2] - belt.c[1], r = Math.hypot(dx, dz); P[i] = belt.c[0] + dx * (r - sink) / r; P[i + 2] = belt.c[1] + dz * (r - sink) / r; moved++; }
  const m = M(P, belt.P, belt.T, [B.BP, cloth.P]), outside = m.showCells.filter(c => !inArc(cellAng(m, c), -8, 28)), arcCells = Math.round(20 / 360 * m.cellNA) * new Set(m.showCells.map(c => cellK(m, c))).size;
  ok("sunk: a belt sunk 3 mm into the cloth over 20 degrees shows there and nowhere else (break noshow)", m.show >= 0.6 * arcCells && m.show > 0 && outside.length === 0,
    m.show + " cells showing (about " + arcCells + " in the arc), " + outside.length + " outside it; " + moved + " points moved"); }

// 3. a strip of the boot (20 degrees, 10-20% of the height) pulled into the leg: points inside and the leg showing there (breaks noinside, noshow)
{ const P = new Float32Array(boot.P), NA = boot.NA, lo = B.L.ly + 0.1 * B.H, hi = B.L.ly + 0.2 * B.H; let moved = 0;
  boot.rings.forEach((g, k) => { if (g.y < lo || g.y > hi) return; const legR = g.r() - 0.003 * u;
    for (let a = 0; a < NA; a++) { const an = a / NA * 360; if (an < 90 || an > 110) continue; for (let w = 0; w < 2; w++) { const i = ((k * NA + a) * 2 + w) * 3, r = legR - 0.008 * u + w * 0.005 * u, t = a / NA * 2 * Math.PI;
      P[i] = g.c[0] + r * Math.cos(t); P[i + 2] = g.c[1] + r * Math.sin(t); moved++; } } });
  const m = M(P, boot.P, boot.T, [B.BP]), ks = m.showCells.map(c => m.cellY0 + (cellK(m, c) + 0.5) * m.cellH), stray = ks.filter(y => y < lo - 0.015 * u || y > hi + 0.015 * u);
  ok("strip: a strip of the boot pulled into the leg puts points inside the body and shows the leg there, nowhere else (breaks noinside, noshow)", m.inside > 0 && m.show > 0 && stray.length === 0,
    "inside " + m.inside + ", showing " + m.show + " cells, " + stray.length + " away from the strip; " + moved + " points moved"); }

// 4. the boot's inner wall crushed onto its outer wall over 50 degrees: the wall-thickness measure finds it, nothing shows (break nothick)
{ const P = new Float32Array(boot.P), NA = boot.NA;
  boot.rings.forEach((g, k) => { for (let a = 0; a < NA; a++) { const an = a / NA * 360; if (an < 180 || an > 230) continue; const i = ((k * NA + a) * 2) * 3, r = g.r() + 0.0045 * u, t = a / NA * 2 * Math.PI; P[i] = g.c[0] + r * Math.cos(t); P[i + 2] = g.c[1] + r * Math.sin(t); } });
  const m = M(P, boot.P, boot.T, [B.BP]);
  ok("crushed: a wall crushed to a tenth of its thickness over 50 degrees reads a wall change p95 over 50% (break nothick)", m.thickP95 > 0.5 && m.show === 0, line(m)); }

// 5. the knife moved rigidly reads no rigid error and no stretch; bent 15 degrees halfway, it reads a rigid error (break norigid)
{ const th = 10 * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), P = new Float32Array(kn.P), Q = new Float32Array(kn.P);
  for (let i = 0; i < P.length; i += 3) { const x = kn.P[i], z = kn.P[i + 2]; P[i] = c * x + s * z + 0.01 * u; P[i + 2] = -s * x + c * z; P[i + 1] += 0.005 * u; }
  let ym = 0; for (let i = 1; i < Q.length; i += 3) ym += Q[i] / (Q.length / 3);
  const b = 15 * Math.PI / 180, cb = Math.cos(b), sb = Math.sin(b); let z0 = 0; for (let i = 2; i < Q.length; i += 3) z0 += Q[i] / (Q.length / 3);
  for (let i = 0; i < Q.length; i += 3) if (Q[i + 1] > ym) { const y = Q[i + 1] - ym, z = Q[i + 2] - z0; Q[i + 1] = ym + cb * y - sb * z; Q[i + 2] = z0 + sb * y + cb * z; }
  const m1 = M(P, kn.P, kn.T, []), m2 = M(Q, kn.P, kn.T, []);
  ok("rigid: the knife moved whole reads 0 rigid error and 0 stretch; bent halfway it reads a rigid error over 1% (break norigid)", m1.rigidErr < 1e-5 && m1.stretchP95 < 1e-5 && m2.rigidErr > 0.01,
    "moved " + f(100 * m1.rigidErr, 4) + "%, bent " + f(100 * m2.rigidErr, 2) + "%"); }

// today's baseline: the old finish-step fits on these pieces (not gated; the steps after this one must beat it)
{ const lifted = new Float32Array(belt.P); for (let i = 0; i < lifted.length; i += 3) { const dx = lifted[i] - belt.c[0], dz = lifted[i + 2] - belt.c[1], r = Math.hypot(dx, dz), k = (r + 0.012 * u) / r; lifted[i] = belt.c[0] + dx * k; lifted[i + 2] = belt.c[1] + dz * k; }
  const band = [belt.y0, belt.y0 + 0.03 * u];
  const oldBelt = G.fitBelt(lifted, cloth.P, band, u, cloth.T, B.F), oldBoot = G.fitBoot(boot.P, B.BP, 1, B.F, u), oldKnife = G.gearOutside(kn.P, cloth.P, cloth.T, B.F, true, u);
  console.log("baseline, old fitBelt (belt floating 12 mm out): " + line(M(oldBelt, belt.P, belt.T, [B.BP, cloth.P])));
  console.log("baseline, old fitBoot (boot already 3 mm off the leg): " + line(M(oldBoot, boot.P, boot.T, [B.BP])));
  console.log("baseline, old gearOutside (rigid knife): " + line(M(oldKnife, kn.P, kn.T, [B.BP, cloth.P]))); }

console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " measure check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " measure checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
