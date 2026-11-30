// Cloth quality checks (Stage 2): node test/cloth_quality_checks.js   (BREAK=<name> makes one feature wrong on purpose:
//   substeps isobend isoonce selftri noself legcolumn)
// Small test cloths: a 1 m strip hung from its top edge, a strip held on a table with its end over the edge, two sheets
// one above the other, and a skirt point between the Boy's knees.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js"), G = require("../garment_core.js"), fs = require("fs"), path = require("path");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
// a flat strip (x along, y across) of even triangles h apart
function strip(Lx, Wy, h, seed) {
  const poly = [[0, 0], [Lx, 0], [Lx, Wy], [0, Wy]], pts = [];
  for (let i = 0; i < 4; i++) { const a = poly[i], b = poly[(i + 1) % 4], k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / h)); for (let s = 0; s < k; s++) pts.push([a[0] + (b[0] - a[0]) * s / k, a[1] + (b[1] - a[1]) * s / k]); }
  let sd = seed || 5; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, dy = h * Math.sqrt(3) / 2;
  for (let r = 0, y = dy * 0.6; y < Wy - 0.5 * h; r++, y += dy) for (let x = (r & 1 ? h / 2 : 0) + h * 0.6; x < Lx - 0.5 * h; x += h) pts.push([x + (rnd() - 0.5) * 0.25 * h, y + (rnd() - 0.5) * 0.25 * h]);
  const T = G.delaunay(pts), uv = new Float64Array(pts.length * 2); pts.forEach((p, i) => { uv[i * 2] = p[0]; uv[i * 2 + 1] = p[1]; });
  return { uv, T: new Uint32Array([].concat(...T)), n: pts.length };
}
function cloth(s, P, bendLen) {
  const c = new D.Cloth({ P, tris: s.T }, { bend: 0.55, iters: G.SOLVER.iters, damping: 0.02, selfRing: 2, selfTri: true });
  for (let e = 0; e < c.L.length; e++) { const a = c.E[e * 2], b = c.E[e * 2 + 1]; c.L[e] = Math.hypot(s.uv[a * 2] - s.uv[b * 2], s.uv[a * 2 + 1] - s.uv[b * 2 + 1]); }
  c.flatWorst = bendLen ? c.setIsoBend(s.uv, bendLen, 9.8) : 0; return c;
}
function run(c, secs, world) { const sub = G.SOLVER.substeps; for (let f = 0; f < secs * 60; f++) for (let k = 0; k < sub; k++) c.step(1 / (60 * sub), Object.assign({ gravity: [0, -9.8, 0], steps: 1 }, world || {})); }

// 1. a 1 m strip (4 cm wide, 1 cm mesh) hung from its top edge stretches under 1% (the solver does enough passes)
{ const s = strip(0.04, 1.0, 0.01), P = new Float32Array(s.n * 3); for (let i = 0; i < s.n; i++) { P[i * 3] = s.uv[i * 2]; P[i * 3 + 1] = 1 - s.uv[i * 2 + 1]; }
  const c = cloth(s, P, 0.012); for (let i = 0; i < s.n; i++) if (s.uv[i * 2 + 1] < 1e-6) c.pin[i] = 1; run(c, 3);
  let lo = 9; for (let i = 0; i < s.n; i++) lo = Math.min(lo, c.x[i * 3 + 1]);
  ok("cloth: a 1 m strip hung from its top stretches under 1%", 1 - lo < 1.01, "hangs " + (100 * (1 - lo - 1)).toFixed(2) + "% long"); }
// 2. bending by angle, the same at 2 cm and 1 cm: a 30 cm strip held on a table with 12 cm over the edge droops alike
//    (within 15%) at both sizes, and a stiffer cloth (bending length 6 cm) droops much less than a softer one (3 cm)
{ const droop = (h, bl) => { const s = strip(0.30, 0.06, h), P = new Float32Array(s.n * 3); for (let i = 0; i < s.n; i++) { P[i * 3] = s.uv[i * 2]; P[i * 3 + 2] = s.uv[i * 2 + 1]; }
    const c = cloth(s, P, bl); for (let i = 0; i < s.n; i++) if (s.uv[i * 2] <= 0.18 + 1e-9) c.pin[i] = 1; run(c, 3);
    let y = 0, k = 0; for (let i = 0; i < s.n; i++) if (s.uv[i * 2] > 0.30 - 1e-9) { y += c.x[i * 3 + 1]; k++; } return { d: -y / k, flat: c.flatWorst }; };
  const a = droop(0.02, 0.06), b = droop(0.01, 0.06), soft = droop(0.01, 0.03), diff = Math.abs(a.d - b.d) / Math.max(a.d, b.d);
  ok("cloth: bending is the same at a 2 cm and a 1 cm mesh (within 15%)", diff < 0.15, "droop " + (100 * a.d).toFixed(1) + " cm and " + (100 * b.d).toFixed(1) + " cm, " + (100 * diff).toFixed(0) + "% apart");
  ok("cloth: the bending length sets how stiff it is (6 cm droops under 60% of 3 cm)", b.d < 0.6 * soft.d, "6 cm: " + (100 * b.d).toFixed(1) + " cm, 3 cm: " + (100 * soft.d).toFixed(1) + " cm");
  ok("cloth: a flat sheet has no bend in it (each angle stencil sums the flat points to zero)", b.flat < 1e-9, "worst " + b.flat.toExponential(1)); }
// 3. the cloth keeps off itself, even where it was made close: two 20 cm sheets of one cloth, made 8 mm apart, the lower
//    held, the upper let fall onto it, never pass through each other
{ const s1 = strip(0.2, 0.2, 0.02, 3), n1 = s1.n, uv = new Float64Array(n1 * 4), T = new Uint32Array(s1.T.length * 2), P = new Float32Array(n1 * 6);
  uv.set(s1.uv); uv.set(s1.uv, n1 * 2); T.set(s1.T); for (let i = 0; i < s1.T.length; i++) T[s1.T.length + i] = s1.T[i] + n1;
  for (let i = 0; i < n1; i++) { P[i * 3] = s1.uv[i * 2]; P[i * 3 + 2] = s1.uv[i * 2 + 1]; P[(n1 + i) * 3] = s1.uv[i * 2] + 0.003; P[(n1 + i) * 3 + 1] = 0.008; P[(n1 + i) * 3 + 2] = s1.uv[i * 2 + 1] + 0.004; }
  const c = cloth({ uv, T, n: n1 * 2 }, P, 0.012); for (let i = 0; i < n1; i++) c.pin[i] = 1;
  run(c, 1, { selfHit: BREAK !== "noself" });
  let below = 0; for (let i = n1; i < 2 * n1; i++) if (s1.uv[(i - n1) * 2] > 0.03 && s1.uv[(i - n1) * 2] < 0.17 && s1.uv[(i - n1) * 2 + 1] > 0.03 && s1.uv[(i - n1) * 2 + 1] < 0.17 && c.x[i * 3 + 1] < 0) below++;
  const cr = G.selfCrossings(c.x, T);
  ok("cloth: a sheet falling on another of the same cloth never passes through it (middle of the sheet)", below === 0 && cr === 0, below + " points fell through, " + cr + " edges through the cloth"); }
// 4. a skirt rests on the legs as one column: a point between the Boy's knees is moved out of the legs' outline
{ const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
  const dec = (q, Ty) => { const b = Buffer.from(q, "base64"); return new Ty(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  const F = new D.BodyField(dec(fx.P, Float32Array), dec(fx.T, Uint32Array), 0.01 * u, 0.15 * u);
  const legs = G.legHull(F, 0.24, 0.705, 0.0075 * u, { grid: 0.0065 * u, near: 0.15 * u }), s4 = [0, 0, 0, 0];
  const pts = [[-0.022, 0.40, 0.01], [-0.022, 0.48, -0.02], [-0.022, 0.34, 0.03]], P = new Float32Array(pts.flat());
  const fake = { n: 3, x: P, prev: new Float32Array(P) }; G.keepOffLegs(fake, legs, 0.004 * u);
  let inside = 0; for (let i = 0; i < 3; i++) { const y = P[i * 3 + 1], ring = legs.rows[Math.min(legs.rows.length - 1, Math.round((y - legs.y0) / legs.step))]; if (G.inPoly(P[i * 3], P[i * 3 + 2], ring)) inside++; }
  F.sample(-0.022, 0.40, 0.01, s4);
  ok("cloth: a skirt point between the knees goes out to the legs' outline (crotch found)", legs && legs.top > 0.5 && legs.top < 0.7 && inside === 0 && s4[0] > 0,
    "crotch at " + (legs ? legs.top.toFixed(3) : "none") + ", " + inside + " of 3 still between the legs (the test points are off the skin: " + (100 * s4[0] / u).toFixed(1) + " cm)"); }

console.log(fail ? fail + " of " + (pass + fail) + " cloth checks FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " cloth checks passed");
process.exitCode = fail ? 1 : 0;
