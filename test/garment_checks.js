// New garment checks: node test/garment_checks.js   (BREAK=<name> makes one feature wrong on purpose:
//   dropoutside seamweld flatrest nogravity beltband bodyhit gather placeout arcsplit fitloop
//   isobend subdivflat beltflat skinexact substeps; self-collision and the leg column are proven in cloth_quality_checks.js)
// A one-shoulder tunic cut from flat panels, put round a child's body and hung with no pins, belted low at the hip.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js"), G = require("../garment_core.js"), fs = require("fs"), path = require("path");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array), F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u);
// the pattern's numbers (model units): shoulder seam from the neck out to a short cap sleeve; sides flare to a hem below the knee
const m = { top: [[0.075, 1.095], [0.10, 1.094], [0.14, 1.076], [0.18, 1.044], [0.22, 0.991], [0.26, 0.94]],
  sides: [[0.85, 0.19], [0.62, 0.21], [0.39, 0.24]], hemY: 0.39, armholeY: 0.77, armholeCtl: [0.03, 0.84], oneShoulder: { y: 0.84, neckCtl: [-0.02, 0.86] } };
const BELT = [0.705, 0.765];
const t0 = Date.now();
let r;
try { r = G.dressFitted(F, u, m, { D, h: 0.02, secs: 2.5, fine: 1, yRef: 0.88, belt: BELT }); }
catch (e) { ok("garment: it can be made at all", false, e.message); console.log("1 garment check FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "")); process.exit(1); }
const ms = Date.now() - t0, cl = r.cloth, mesh = r.mesh, x = cl.x, s4 = [0, 0, 0, 0];
const med = a => { const b = a.slice().sort((p, q) => p - q); return b[b.length >> 1]; }, pct = (a, q) => { const b = a.slice().sort((p, q2) => p - q2); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; };
const skin = (i, X) => { F.sample(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], s4); return s4[0]; };
console.log("dressed in " + (ms / 1000).toFixed(1) + " s, " + mesh.n + " points");

// 0. put round the body: close to its flat size, nothing deep in the body
{ const cm = r.coarse.mesh, st = G.flatStrain(r.coarse.P0, cm).map(Math.abs); let deep = 0; for (let i = 0; i < cm.n; i++) if (skin(i, r.coarse.P0) < -0.01 * u) deep++;
  ok("garment: the panels go round the body near their flat size, none of it deep in the body", pct(st, 0.95) < 1.5 && deep === 0, "placed stretch p95 " + (100 * pct(st, 0.95)).toFixed(0) + "%, " + deep + " points over 1 cm in"); }
// 1. a clean mesh: every edge on one or two triangles, three openings (hem, the neck-and-bare-side, the armhole), even edges, no slivers
{ const lo = G.openLoops(mesh.T, mesh.n), T = mesh.T, uv = mesh.uv, h = mesh.h; let even = 0, ne = 0, minA = 180;
  for (let t = 0; t < T.length; t += 3) { const p = [0, 1, 2].map(k => [uv[T[t + k] * 2], uv[T[t + k] * 2 + 1]]);
    for (let k = 0; k < 3; k++) { const a = p[k], b = p[(k + 1) % 3], c = p[(k + 2) % 3], L = Math.hypot(a[0] - b[0], a[1] - b[1]); ne++; if (Math.abs(L / h - 1) < 0.35) even++;
      const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - a[0], c[1] - a[1]], an = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2))))) * 180 / Math.PI; minA = Math.min(minA, an); } }
  ok("garment: a clean mesh (three openings, every edge on one or two triangles, even edges, no slivers)", lo.loops === 3 && lo.over === 0 && mesh.missing === 0 && even / ne > 0.95 && minA > 15,
    lo.loops + " openings, " + lo.over + " over-shared, " + (100 * even / ne).toFixed(1) + "% even, smallest angle " + minA.toFixed(0) + "°"); }
// 2. it stays on with no pins: the shoulder seam rests on the shoulder, the hem has not slid down
{ const d = [], drop = []; for (let i = 0; i < mesh.n; i++) { if (mesh.kind[i] === "shoulder" && mesh.side[i] === 0) d.push(skin(i, x)); if (mesh.kind[i] === "hem") drop.push(m.hemY - x[i * 3 + 1]); }
  ok("garment: it stays on with no pins (shoulder seam on the shoulder, hem has not slid down)", d.length > 5 && med(d) < 0.015 * u && med(drop) < 0.04 * u,
    "shoulder seam " + (100 * med(d) / u).toFixed(1) + " cm off the skin, hem dropped " + (100 * med(drop) / u).toFixed(1) + " cm"); }
// 2b. the fit: the hem comes to rest where the cut garment's hem was (the pattern is lengthened for what the belt takes up)
{ const ys = []; for (let i = 0; i < mesh.n; i++) if (mesh.kind[i] === "hem") ys.push(x[i * 3 + 1]); const at = med(ys);
  ok("garment: the hem rests where the cut garment's hem was (within 2 cm)", Math.abs(at - m.hemY) < 0.02 * u, "hem at " + (100 * (at - m.hemY) / u).toFixed(1) + " cm from the cut hem, pattern hem moved " + (100 * (m.hemY - r.pattern.hemY) / u).toFixed(1) + " cm"); }
// 3. it is the flat cloth: lengths match the flat panels (outside the belt, where cloth bunches)
{ const skip = r.band ? r.band.inBand : null, st = G.flatStrain(x, mesh, skip), mean = st.reduce((s, v) => s + Math.abs(v), 0) / st.length;
  ok("garment: its lengths are the flat panels' lengths (outside the belt)", mean < 0.01 && pct(st.map(Math.abs), 0.95) < 0.03, "mean " + (100 * mean).toFixed(2) + "%, p95 " + (100 * pct(st.map(Math.abs), 0.95)).toFixed(2) + "%"); }
// 4. it hangs: the skirt stands off the legs, and its hem falls in waves (longer than its hull)
{ const d = [], hem = []; for (let i = 0; i < mesh.n; i++) { const y = x[i * 3 + 1]; if (y > m.hemY + 0.05 * u && y < m.hemY + 0.12 * u) d.push(skin(i, x)); if (mesh.kind[i] === "hem") hem.push([x[i * 3], x[i * 3 + 2]]); }
  let cx = 0, cz = 0; for (const p of hem) { cx += p[0]; cz += p[1]; } cx /= hem.length; cz /= hem.length; hem.sort((a, b) => Math.atan2(a[1] - cz, a[0] - cx) - Math.atan2(b[1] - cz, b[0] - cx));
  const per = a => { let s = 0; for (let i = 0; i < a.length; i++) { const p = a[i], q = a[(i + 1) % a.length]; s += Math.hypot(p[0] - q[0], p[1] - q[1]); } return s; };
  const ratio = per(hem) / per(G.hull2(hem));
  ok("garment: the skirt hangs free of the legs and its hem falls in waves", med(d) > 0.02 * u && ratio > 1.03, "skirt " + (100 * med(d) / u).toFixed(1) + " cm off the legs, hem " + (100 * (ratio - 1)).toFixed(1) + "% longer than its hull"); }
// 5. belted: round the belt the cloth is drawn in close to the body (the belt rides 1.3 cm out, folds stand a little past it)
{ const yb = (BELT[0] + BELT[1]) / 2, pts = []; for (let i = 0; i < mesh.n; i++) if (Math.abs(x[i * 3 + 1] - yb) < 0.01 * u) pts.push([x[i * 3], x[i * 3 + 2]]);
  const per = a => { let s = 0; for (let i = 0; i < a.length; i++) { const p = a[i], q = a[(i + 1) % a.length]; s += Math.hypot(p[0] - q[0], p[1] - q[1]); } return s; };
  const tape = per(G.hull2(pts)), bodyTape = per(G.sectionAt(F, yb, { grid: 0.0065 * u, near: 0.15 * u })), allow = 2 * Math.PI * 0.018 * u;
  ok("garment: under the belt the cloth is drawn in to the body", tape <= bodyTape + allow, "tape " + (100 * tape / u).toFixed(1) + " cm, body " + (100 * bodyTape / u).toFixed(1) + " cm (allowed " + (100 * (bodyTape + allow) / u).toFixed(1) + ")"); }
// 6. no skin through it
{ const n = F.insideCount(x, 0.001 * u); ok("garment: no point of it is inside the body", n === 0, n + " inside"); }
// 7. the belted cloth rests (it bunches rather than fighting the belt)
{ let s = 0, k = 0; for (let i = 0; i < cl.n; i++) if (r.band && r.band.inBand[i]) { s += Math.hypot(cl.v[i * 3], cl.v[i * 3 + 1], cl.v[i * 3 + 2]) / u; k++; }
  ok("garment: the cloth under the belt comes to rest", k > 0 && s / k < 0.2, "mean speed " + (s / Math.max(1, k)).toFixed(3) + " m/s"); }

// 8. Stage 2: the cloth never passes through itself
{ const c = G.selfCrossings(x, mesh.T); ok("garment: the cloth never passes through itself", c === 0, c + " edges through the cloth"); }
// 9. the fine level is the coarse cloth split, moved nowhere: each fine triangle stretches exactly as the one it came from
{ const C = r.coarse; let worst = Infinity;
  if (C.x) { const sd = G.subdivide(C.mesh, C.x), fm = sd.mesh, X = sd.x; worst = 0;
    const Fd = (uv, P, a, b, c) => { const u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1], det = u1 * v2 - u2 * v1, o = [];
      for (let d = 0; d < 3; d++) { const e1 = P[b * 3 + d] - P[a * 3 + d], e2 = P[c * 3 + d] - P[a * 3 + d]; o.push((e1 * v2 - e2 * v1) / det, (-e1 * u2 + e2 * u1) / det); } return o; };
    for (let t = 0; t < fm.T.length / 3; t++) { const p = fm.parent[t], f = Fd(fm.uv, X, fm.T[t * 3], fm.T[t * 3 + 1], fm.T[t * 3 + 2]), g = Fd(C.mesh.uv, C.x, C.mesh.T[p * 3], C.mesh.T[p * 3 + 1], C.mesh.T[p * 3 + 2]); for (let k = 0; k < 6; k++) worst = Math.max(worst, Math.abs(f[k] - g[k])); } }
  ok("garment: going from coarse to fine changes no stretch", worst < 1e-3, "worst change " + worst.toExponential(1) + (C.x ? "" : " (no fine level)")); }
// 10. the cloth's folds run on under the belt (it keeps its shape there, not pressed flat to the belt's ring)
{ const yb = (BELT[0] + BELT[1]) / 2, ring = G.inflate(G.sectionAt(F, yb, { grid: 0.0065 * u, near: 0.15 * u }), 0.013 * u).pts, d = [];
  for (let i = 0; i < mesh.n; i++) { if (Math.abs(x[i * 3 + 1] - yb) > 0.02 * u) continue; let best = 9; const px = x[i * 3], pz = x[i * 3 + 2];
    for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)); best = Math.min(best, Math.hypot(px - a[0] - t * dx, pz - a[1] - t * dz)); }
    d.push(G.inPoly(px, pz, ring) ? -best : best); }
  const p90 = pct(d, 0.9); ok("garment: the folds run on under the belt (some stand 4 mm or more past its line)", p90 > 0.004 * u, "p90 " + (1000 * p90 / u).toFixed(1) + " mm past the belt's line"); }
// 11. skin-exact: no small sharp bit of skin is covered thinner than the gap
{ const c = new Float32Array(x), thin = F.tipsOut(c, 0.003 * u, 0.012 * u); ok("garment: no small bit of skin stands up into the cloth", thin === 0, thin + " skin points covered too thinly"); }

console.log(fail ? fail + " of " + (pass + fail) + " garment checks FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " garment checks passed");
process.exitCode = fail ? 1 : 0;
