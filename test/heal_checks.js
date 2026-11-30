// Hole healing checks: node test/heal_checks.js   (BREAK=<name> makes one feature wrong on purpose)
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const H = require("../heal_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }

// a flat sheet, 0.6 m, 30 x 30 cells, soup (every face its own three points, as a cut garment comes in), with UVs laid flat
function sheet(skip) {
  const P = [], T = [], UV = [], R = 30, w = 0.6;
  const pt = (i, j) => { P.push(-w / 2 + w * j / R, 1, -w / 2 + w * i / R); UV.push(j / R, i / R); return P.length / 3 - 1; };
  for (let i = 0; i < R; i++) for (let j = 0; j < R; j++) {
    if (skip(i, j)) continue;
    let a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j); T.push(a, c, b);
    a = pt(i, j + 1); b = pt(i + 1, j + 1); c = pt(i + 1, j); T.push(a, c, b);
  }
  return { P: new Float32Array(P), T: new Uint32Array(T), UV: new Float32Array(UV) };
}
function loopsAfter(P, T) { return H.findLoops(P, T).loops.length; }

// 1. a hole in the middle of a sheet is found, told apart from the sheet's own edge, and filled
{
  const s = sheet((i, j) => i >= 12 && i < 18 && j >= 12 && j < 18);   // a 12 cm square hole
  const found = H.findLoops(s.P, s.T), ch = H.classify(found, 0.05);
  const hole = ch.find(c => c.kind === "hole"), opening = ch.find(c => c.kind === "opening");
  ok("heal: the hole is found and the sheet's own edge is left as an opening", found.loops.length === 2 && hole && hole.heal && opening && !opening.heal, ch.map(c => c.kind + (c.heal ? "*" : "")).join(", "));
  const r = H.heal(s.P, s.T, s.UV, found, ch, { target: 0.025 });
  ok("heal: after healing only the sheet's own edge is left open (no hole, no double layer)", loopsAfter(r.P, r.T) === 1 && r.healed === 1, loopsAfter(r.P, r.T) + " edge loops, " + r.added + " new faces");
  // the patch is as fine as asked, and covers the hole exactly (its area)
  let worst = 0, area = 0; const n0 = s.T.length;
  for (let t = n0; t < r.T.length; t += 3) {
    const a = r.T[t], b = r.T[t + 1], c = r.T[t + 2], P = r.P;
    for (const [x, y] of [[a, b], [b, c], [c, a]]) worst = Math.max(worst, Math.hypot(P[x * 3] - P[y * 3], P[x * 3 + 1] - P[y * 3 + 1], P[x * 3 + 2] - P[y * 3 + 2]));
    const u = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], v = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  ok("heal: the patch is fine cloth (no edge over 5 cm, twice what was asked) and covers the hole exactly", worst <= 0.05 && Math.abs(area - 0.0144) < 0.0144 * 0.02, "longest edge " + (worst * 100).toFixed(1) + " cm, area " + (area * 1e4).toFixed(0) + " of 144 cm2");
  // texture: the patch carries on the picture of the cloth round it (the sheet's flat mapping, here exactly)
  let uvOff = 0; const n0p = s.P.length / 3;
  for (let i = n0p; i < r.P.length / 3; i++) { const u = (r.P[i * 3] + 0.3) / 0.6, v = (r.P[i * 3 + 2] + 0.3) / 0.6; uvOff = Math.max(uvOff, Math.abs(r.UV[i * 2] - u), Math.abs(r.UV[i * 2 + 1] - v)); }
  ok("heal: the patch takes the texture of the cloth round the hole", uvOff < 1e-3, "off by " + uvOff.toExponential(1));
  // faces of the patch face the same way as the sheet's
  const nrm = t => { const P = r.P, a = r.T[t], b = r.T[t + 1], c = r.T[t + 2]; const u = [P[b * 3] - P[a * 3], P[b * 3 + 2] - P[a * 3 + 2]], v = [P[c * 3] - P[a * 3], P[c * 3 + 2] - P[a * 3 + 2]]; return -(u[1] * v[0] - u[0] * v[1]); };
  let same = 0; const s0 = Math.sign(nrm(0)); for (let t = n0; t < r.T.length; t += 3) if (Math.sign(nrm(t)) === s0) same++;
  ok("heal: the patch faces the same way as the garment", same === (r.T.length - n0) / 3, same + " of " + (r.T.length - n0) / 3);
}
// 2. a gap where a belt was cut out of a dress: the two edges are zipped together into one garment
{
  const P = [], T = [], UV = [], seg = 40, rows = 25, r = 0.15;
  const pt = (i, j) => { const a = 2 * Math.PI * j / seg; P.push(r * Math.cos(a), 0.5 * i / rows, r * Math.sin(a)); UV.push(j / seg, i / rows); return P.length / 3 - 1; };
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) {
    if (i >= 12 && i < 14) continue;   // a 4 cm band cut out
    let a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j); T.push(a, c, b);
    a = pt(i, j + 1); b = pt(i + 1, j + 1); c = pt(i + 1, j); T.push(a, c, b);
  }
  const s = { P: new Float32Array(P), T: new Uint32Array(T), UV: new Float32Array(UV) };
  const found = H.findLoops(s.P, s.T), ch = H.classify(found, 0.06);
  const res = H.heal(s.P, s.T, s.UV, found, ch, { target: 0.025, gapMax: 0.06 });
  ok("heal: a band cut out of a dress is found as a gap and zipped shut (only the top and hem stay open)", ch.some(c => c.kind === "gap" && c.heal) && loopsAfter(res.P, res.T) === 2, ch.map(c => c.kind + (c.heal ? "*" : "")).join(", ") + " -> " + loopsAfter(res.P, res.T) + " edge loops");
}

// 7. a long slot over a curve (where a strap was cut out across a shoulder) is closed edge to edge and stays on the surface
{
  const P = [], T = [], UV = [], R = 0.15, NA = 48, NH = 36, th = j => -1.5 + 3 * j / NA, hy = i => 0.6 * i / NH;
  const pt = (i, j) => { P.push(R * Math.sin(th(j)), hy(i), R * Math.cos(th(j))); UV.push(j / NA, i / NH); return P.length / 3 - 1; };
  const cut = (i, j) => i > 3 && i < NH - 4 && Math.abs(j - (6 + i * 1.0)) < 1.2;   // a diagonal slot about 2 cells wide
  for (let i = 0; i < NH; i++) for (let j = 0; j < NA; j++) {
    if (cut(i, j)) continue;
    let a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j); T.push(a, c, b);
    a = pt(i, j + 1); b = pt(i + 1, j + 1); c = pt(i + 1, j); T.push(a, c, b);
  }
  const s = { P: new Float32Array(P), T: new Uint32Array(T), UV: new Float32Array(UV) };
  const found = H.findLoops(s.P, s.T), ch = H.classify(found, 0.05);
  ch.forEach(c => { c.heal = c.force = c.around < 1.8; }); if (process.env.DBG) console.log(ch.map(c => c.kind + (c.slot ? "(slot)" : "") + " " + c.around.toFixed(2)));
  const r = H.heal(s.P, s.T, s.UV, found, ch, { target: 0.02 });
  let worst = 0; const n0 = s.P.length / 3;
  for (let t = s.T.length; t < r.T.length; t += 3) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += r.P[r.T[t + k] * 3] / 3; z += r.P[r.T[t + k] * 3 + 2] / 3; } worst = Math.max(worst, Math.abs(Math.hypot(x, z) - R)); }
  ok("healslot: a long slot over a curve closes edge to edge and stays on the surface (no fold)", r.healed === 1 && worst < 0.004, "worst " + (worst * 1000).toFixed(1) + " mm off the surface, " + r.added + " new faces");
}

// 8. a strap's cut that runs into the armhole: one loop of both. The slot is found on its own and healed; the armhole stays open
{
  const s = sheet((i, j) => Math.hypot(i - 10, j - 8) < 3.2 || (i === 10 && j >= 10 && j < 25));
  const found = H.findLoops(s.P, s.T), ch = H.classify(found, 0.05);
  const slot = ch.find(c => c.slot), loops0 = found.loops.length; if (process.env.DBG) console.log(ch.map(c => c.kind + (c.heal ? "*" : "") + (c.slot ? "S" : "") + " " + (c.around * 100).toFixed(0)).join(", "));
  const r = H.heal(s.P, s.T, s.UV, found, ch, { target: 0.02 });
  const after = H.findLoops(r.P, r.T).loops.map(L => L.around).sort((a, b) => b - a);
  // left: the sheet's own edge (2.4 m) and the round armhole (about 2 x pi x 6 cm = 40 cm, plus the line across the slot's mouth)
  ok("healpinch: a slot running into the armhole is healed on its own, the armhole stays open", !!slot && slot.heal && r.healed === 1 && after.length === 2 && after[1] > 0.3 && after[1] < 0.6,
    (slot ? "slot " + (slot.around * 100).toFixed(0) + " cm" : "no slot") + ", left open: " + after.map(a => (a * 100).toFixed(0) + " cm").join(", "));
}

// 9. a cut that joins two openings (a strap's slot from the armhole to the neck), straight or on a slant in steps,
// with the body through both openings: the cut is healed, both openings stay open and apart, and nothing else is left
{
  const centres = [[8, 7], [18, 22]];
  const res = [];
  for (const [name, W, cs] of [["straight", 0, [[10, 7], [12, 23]]], ["slant", 1.0, centres], ["steps", 0.8, centres], ["corners", 0.6, centres]]) {
    const c0 = cs, skip = W ? (i, j) => Math.hypot(i - c0[0][0], j - c0[0][1]) < 3.2 || Math.hypot(i - c0[1][0], j - c0[1][1]) < 3.6 || (Math.abs(i - (9 + (j - 9) * 0.6)) < W && j >= 9 && j < 20)
      : (i, j) => Math.hypot(i - 10, j - 7) < 3.2 || Math.hypot(i - 12, j - 23) < 3.6 || (i === 11 && j >= 9 && j < 21);
    const s = sheet(skip), found = H.findLoops(s.P, s.T);
    const thr = L => { const W2 = found.weld.W; let x = 0, z = 0; for (const id of L.pts) { x += W2[id * 3]; z += W2[id * 3 + 2]; } x /= L.pts.length; z /= L.pts.length;
      return L.around > 2 || c0.some(([i, j]) => Math.hypot(x - (-0.3 + 0.02 * j + 0.01), z - (-0.3 + 0.02 * i + 0.01)) < 0.05); };
    const ch = H.classify(found, 0.05, { through: thr });
    const r = H.heal(s.P, s.T, s.UV, found, ch, { target: 0.02 });
    const after = H.findLoops(r.P, r.T).loops.map(L => L.around).sort((a, b) => b - a);
    res.push({ name, ok: after.length === 3 && after[1] > 0.4 && after[1] < 0.7 && after[2] > 0.4, after: after.map(a => (a * 100).toFixed(0)).join("/") });
  }
  ok("healnear: a cut joining two openings (straight, slanted, in steps, meeting at corners) is healed and both openings stay open", res.every(x => x.ok), res.map(x => x.name + " " + x.after).join(", "));
}

// 10. a small hole right beside the armhole (not touching it) is healed on its own; the armhole is never taken for
// one side of a gap and closed over
{
  const s = sheet((i, j) => Math.hypot(i - 10, j - 7) < 3.2 || (Math.hypot(i - 10, j - 7) > 4.8 && Math.hypot(i - 10, j - 7) < 6.2 && j > 8)), found = H.findLoops(s.P, s.T);
  const thr = L => { const W2 = found.weld.W; let x = 0, z = 0; for (const id of L.pts) { x += W2[id * 3]; z += W2[id * 3 + 2]; } x /= L.pts.length; z /= L.pts.length;
    return L.around > 2 || Math.hypot(x - (-0.3 + 0.02 * 7 + 0.01), z - (-0.3 + 0.02 * 10 + 0.01)) < 0.04; };
  const ch = H.classify(found, 0.05, { through: thr }), r = H.heal(s.P, s.T, s.UV, found, ch, { target: 0.02 });
  const after = H.findLoops(r.P, r.T).loops.map(L => L.around).sort((a, b) => b - a);
  ok("healbeside: a cut running round beside the armhole is healed; the armhole stays open as it was", after.length === 2 && after[1] > 0.3 && after[1] < 0.6, ch.map(c => c.kind + (c.heal ? "*" : "")).join(", ") + " -> " + after.map(a => (a * 100).toFixed(0)).join("/"));
}

// 11. the patch brush: a belt band cut right across a sheet leaves two pieces (no hole to find); the hand brushed over
// the middle of the gap picks a run of edge on each side, and the two runs are zipped flat across it
{
  const s = sheet((i, j) => i === 14 || i === 15);                     // a 4 cm band across the whole sheet
  const found = H.findLoops(s.P, s.T), W = found.weld.W, picked = new Set();
  for (let id = 0; id < found.weld.n; id++) if (Math.hypot(W[id * 3], W[id * 3 + 2] - (-0.3 + 0.6 * 15 / 30)) < 0.07) picked.add(id);
  const ch = H.classify(found, 0.05), brushed = H.brushRuns(found, picked);
  const r = brushed.length ? H.heal(s.P, s.T, s.UV, found, brushed, { target: 0.02 }) : null;
  let area = 0, maxY = 0;
  if (r) for (let t = s.T.length; t < r.T.length; t += 3) {
    const a = r.T[t], b = r.T[t + 1], c = r.T[t + 2], P = r.P;
    const u = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], v = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    for (const q of [a, b, c]) maxY = Math.max(maxY, Math.abs(P[q * 3 + 1] - 1));
  }
  const loops = r ? loopsAfter(r.P, r.T) : -1, want = 0.04 * 0.12;   // runs about 12 cm long (the hand's 14 cm, less the end cells)
  ok("patchbrush: the hand across a cut-out band joins its two edges with flat cloth (no hole finder can see it)", found.loops.length === 2 && !ch.some(c => c.kind === "gap" && c.heal) && brushed.length === 1 && brushed[0].kind === "gap" && loops === 1 && Math.abs(area - want) < want * 0.4 && maxY < 1e-6,
    "edge loops " + found.loops.length + " -> " + loops + ", patch " + (area * 1e4).toFixed(1) + " cm2 (about " + (want * 1e4).toFixed(0) + "), finder gaps " + ch.filter(c => c.kind === "gap").length);
}

// 12. the patch brush never joins an edge out of reach: with a long stretch of the sheet's far edge picked too (seen
// through an opening), the two sides of the gap are still the ones joined
{
  const s = sheet((i, j) => i === 14 || i === 15);
  const found = H.findLoops(s.P, s.T), W = found.weld.W, picked = new Set();
  for (let id = 0; id < found.weld.n; id++) {
    if (Math.hypot(W[id * 3], W[id * 3 + 2] - (-0.3 + 0.6 * 15 / 30)) < 0.07) picked.add(id);
    if (Math.abs(W[id * 3 + 2] + 0.3) < 1e-6 && Math.abs(W[id * 3]) < 0.2) picked.add(id);      // 40 cm of the far edge
  }
  const brushed = H.brushRuns(found, picked, 0.1), r = brushed.length ? H.heal(s.P, s.T, s.UV, found, brushed, { target: 0.02 }) : null;
  let far = 0; if (r) for (let i = s.P.length / 3; i < r.P.length / 3; i++) far = Math.max(far, Math.abs(r.P[i * 3 + 2] - (-0.3 + 0.6 * 15 / 30)));
  ok("patchreach: a far edge under the hand is not joined; the gap's own two sides are", !!r && far < 0.03, r ? "new cloth reaches " + (far * 100).toFixed(1) + " cm from the gap's middle" : "nothing joined");
}

// 13. a ragged cut: tiny loops along the gap that the hand covers whole are filled, and the gap is still joined
{
  const s = sheet((i, j) => i === 14 || i === 15 || (i === 12 && (j === 13 || j === 16)));   // two 2 cm holes beside the gap
  const found = H.findLoops(s.P, s.T), W = found.weld.W, picked = new Set();
  for (let id = 0; id < found.weld.n; id++) if (Math.hypot(W[id * 3], W[id * 3 + 2] - (-0.3 + 0.6 * 15 / 30)) < 0.09) picked.add(id);
  const brushed = H.brushRuns(found, picked, 0.1);
  ok("patchragged: small loops the hand covers are filled and the gap beside them is still joined", brushed.filter(c => c.kind === "hole").length === 2 && brushed.some(c => c.kind === "gap"), brushed.map(c => c.kind).join(", "));
}

// 14. one side of the gap has no open edge: the part below the cut is closed over the top in a rounded rim (as Meshy
// leaves a cut part). The hand across the gap joins the open edge above to that rim
{
  const P = [], T = [], N = 48, ring = (r, y) => { const s0 = P.length / 3; for (let i = 0; i < N; i++) { const a = 2 * Math.PI * i / N; P.push(r * Math.sin(a), y, r * Math.cos(a)); } return s0; };
  const band = (a, b) => { for (let i = 0; i < N; i++) { const i1 = (i + 1) % N; T.push(a + i, b + i, a + i1, a + i1, b + i, b + i1); } };
  const up = []; for (let k = 0; k <= 5; k++) up.push(ring(0.15, 1.0 + 0.04 * k)); for (let k = 0; k < 5; k++) band(up[k], up[k + 1]);        // open tube above
  const lo = []; for (let k = 0; k <= 8; k++) lo.push(ring(0.15, 0.6 + 0.04 * k)); for (let k = 0; k < 8; k++) band(lo[k], lo[k + 1]);        // outer wall up to 0.92
  const rim1 = ring(0.148, 0.935), rim2 = ring(0.142, 0.94), rim3 = ring(0.136, 0.935), inr = []; band(lo[8], rim1); band(rim1, rim2); band(rim2, rim3);
  for (let k = 0; k <= 4; k++) inr.push(ring(0.134, 0.92 - 0.04 * k)); band(rim3, inr[0]); for (let k = 0; k < 4; k++) band(inr[k], inr[k + 1]);   // inner wall down
  const Pf = new Float32Array(P), Tu = new Uint32Array(T), found = H.findLoops(Pf, Tu), W = found.weld.W, picked = new Set(), surf = new Set();
  const under = id => Math.hypot(W[id * 3], W[id * 3 + 1] - 0.97) < 0.07 && W[id * 3 + 2] > 0;   // the hand over the gap's front
  for (const L of found.loops) for (const id of L.pts) if (under(id)) picked.add(id);
  for (let id = 0; id < found.weld.n; id++) if (under(id) && W[id * 3 + 2] > 0.13) surf.add(id);
  const lowTop = found.loops.every(L => L.pts.every(id => W[id * 3 + 1] > 0.99 || W[id * 3 + 1] < 0.77));
  const brushed = H.brushRuns(found, picked, 0.1, surf), r = brushed.length ? H.heal(Pf, Tu, null, found, brushed, { target: 0.02 }) : null;
  let lo_ = 9, hi_ = 0; if (r) for (let i = Pf.length / 3; i < r.P.length / 3; i++) { lo_ = Math.min(lo_, r.P[i * 3 + 1]); hi_ = Math.max(hi_, r.P[i * 3 + 1]); }
  ok("patchrim: an open edge is joined across the gap to a part closed over in a rim (no open edge on that side)", lowTop && !!r && brushed.some(c => c.rim) && lo_ < 0.945 && hi_ > 0.995,
    "lower part's top open: " + !lowTop + ", " + (r ? r.added + " new faces from " + lo_.toFixed(3) + " to " + hi_.toFixed(3) + " m" : "nothing joined"));
}

// 15. sewing: a line drawn on each side of a gap, anywhere on the cloth (edge or not), every few points only: each line
// is made whole along the cloth, and cloth is sewn between the two lines
{
  const P = [], T = [], N = 48, ring = (r, y) => { const s0 = P.length / 3; for (let i = 0; i < N; i++) { const a = 2 * Math.PI * i / N; P.push(r * Math.sin(a), y, r * Math.cos(a)); } return s0; };
  const band = (a, b) => { for (let i = 0; i < N; i++) { const i1 = (i + 1) % N; T.push(a + i, b + i, a + i1, a + i1, b + i, b + i1); } };
  const up = []; for (let k = 0; k <= 5; k++) up.push(ring(0.15, 1.0 + 0.04 * k)); for (let k = 0; k < 5; k++) band(up[k], up[k + 1]);
  const lo = []; for (let k = 0; k <= 8; k++) lo.push(ring(0.15, 0.6 + 0.04 * k)); for (let k = 0; k < 8; k++) band(lo[k], lo[k + 1]);
  const Pf = new Float32Array(P), Tu = new Uint32Array(T), found = H.findLoops(Pf, Tu), w = found.weld;
  const A = [], B = []; for (let i = -6; i <= 6; i += 3) { const ii = (i + N) % N; A.push(w.id[up[1] + ii]); B.push(w.id[lo[7] + ii]); }   // 1.04 m and 0.88 m: neither is an edge
  const W = w.W, line = H.strokeLine(found, A), adj = new Set(); for (let t = 0; t < Tu.length; t += 3) for (let k = 0; k < 3; k++) { const a = w.id[Tu[t + k]], b = w.id[Tu[t + (k + 1) % 3]]; adj.add(a * w.n + b); adj.add(b * w.n + a); }
  const whole = line.every((v, k) => k === 0 || adj.has(line[k - 1] * w.n + v));
  const ch = H.sewRuns(found, A, B), r = ch.length ? H.heal(Pf, Tu, null, found, ch, { target: 0.02 }) : null;
  let lo_ = 9, hi_ = 0; if (r) for (let i = Pf.length / 3; i < r.P.length / 3; i++) { lo_ = Math.min(lo_, r.P[i * 3 + 1]); hi_ = Math.max(hi_, r.P[i * 3 + 1]); }
  ok("sew: two drawn lines (every third point) are made whole along the cloth and cloth is sewn between them", whole && line.length >= 13 && !!r && lo_ < 0.885 && hi_ > 1.035,
    "line " + A.length + " -> " + line.length + " points" + (whole ? "" : " (broken)") + ", " + (r ? r.added + " new faces from " + lo_.toFixed(3) + " to " + hi_.toFixed(3) + " m" : "nothing sewn"));
}

console.log("\n" + pass + " passed, " + fail + " failed" + (BREAK ? "  (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
