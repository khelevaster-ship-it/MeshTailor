// Show holes checks: node test/cover_checks.js   (BREAK=<name> makes one feature wrong on purpose; standinface, standinkeep: the stand-in)
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const C = require("../cover_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
// a closed cylinder standing on the ground: the body (radius 15 cm, 1.75 m tall, capped)
function body() {
  const P = [], T = [], R = 0.15, H = 1.75, A = 64, Y = 120;
  for (let j = 0; j <= Y; j++) for (let i = 0; i < A; i++) { const a = 2 * Math.PI * i / A; P.push(R * Math.sin(a), H * j / Y, R * Math.cos(a)); }
  for (let j = 0; j < Y; j++) for (let i = 0; i < A; i++) { const a = j * A + i, b = j * A + (i + 1) % A, c = a + A, d = b + A; T.push(a, b, d, a, d, c); }
  const bot = P.length / 3; P.push(0, 0, 0); const top = P.length / 3; P.push(0, H, 0);
  for (let i = 0; i < A; i++) { T.push(bot, (i + 1) % A, i); T.push(top, Y * A + i, Y * A + (i + 1) % A); }
  return { P: new Float32Array(P), T: new Uint32Array(T) };
}
// a garment: an open tube round it (radius 20 cm, from 0.6 to 1.4 m), every face its own points; skip(angle, y) cuts cloth out
function tube(skip) {
  const P = [], T = [], R = 0.2, A = 128, Y = 160, y0 = 0.6, y1 = 1.4;
  const pt = (i, j) => { const a = 2 * Math.PI * i / A; P.push(R * Math.sin(a), y0 + (y1 - y0) * j / Y, R * Math.cos(a)); return P.length / 3 - 1; };
  for (let j = 0; j < Y; j++) for (let i = 0; i < A; i++) {
    const a = 2 * Math.PI * (i + 0.5) / A, y = y0 + (y1 - y0) * (j + 0.5) / Y; if (skip(a, y)) continue;
    const p0 = pt(i, j), p1 = pt(i + 1, j), p2 = pt(i + 1, j + 1), p3 = pt(i, j + 1), q0 = pt(i, j), q2 = pt(i + 1, j + 1); T.push(p0, p1, p2, q0, q2, p3);
  }
  return { P: new Float32Array(P), T: new Uint32Array(T) };
}
const B = body(), sm = C.samples(B), near = (a, b) => Math.abs(a - b) < 0.35;   // angle (radians) near
const ang = c => Math.atan2(c[0], c[2]);

// 1. a band cut right round the waist: one hole, closed in by cloth above and below, about the band's size on the body
{
  const r = C.coverMap(B, tube((a, y) => y > 0.95 && y < 1.0), { samples: sm });
  const sh = r.places.filter(p => p.show), band = sh[0], want = 2 * Math.PI * 0.15 * 0.05;
  ok("cover: a band cut right round the waist is one hole, about its size on the body", sh.length === 1 && band.kind === "hole" && Math.abs(band.area - want) < want * 0.35 && Math.abs(band.centre[1] - 0.975) < 0.03,
    sh.map(p => p.kind + " " + (p.area * 1e4).toFixed(0) + " cm2").join(", ") + " (band " + (want * 1e4).toFixed(0) + " cm2)");
  const opens = r.blobs.filter(b => b.kind === "opening").length;
  ok("cover: above and below the garment (head, legs) are its openings, never listed", opens >= 2 && !sh.some(p => p.centre[1] > 1.45 || p.centre[1] < 0.55), opens + " openings");
}
// 1b. the same band between a top and a skirt made as two pieces: found when the other piece is passed as worn
{
  const top = tube((a, y) => y < 1.0), skirt = tube((a, y) => y > 0.95);
  const r = C.coverMap(B, top, { samples: sm, also: [skirt] }), sh = r.places.filter(p => p.show), band = sh.find(p => Math.abs(p.centre[1] - 0.975) < 0.04);
  const alone = C.coverMap(B, top, { samples: sm }).places.filter(p => p.show && p.kind === "hole").length;
  ok("cover: a band between a top and a skirt (two pieces) is a hole once the other piece counts as worn", band && band.kind === "hole" && alone === 0,
    sh.map(p => p.kind + " " + (p.area * 1e4).toFixed(0) + " cm2 at " + p.centre[1].toFixed(2)).join(", ") + "; top alone: " + alone + " holes");
}
// 2. a 5 cm window in the front and a strap slot 3 cm wide from the top edge down the back
{
  const win = (a, y) => near(a, 0) && Math.abs(a) < 0.125 && y > 1.1 && y < 1.15, slot = (a, y) => Math.abs(Math.abs(a) - Math.PI) < 0.075 && y > 1.2;
  const r = C.coverMap(B, tube((a, y) => win(a, y) || slot(a, y)), { samples: sm });
  const sh = r.places.filter(p => p.show);
  const w = sh.find(p => Math.abs(ang(p.centre)) < 0.3 && Math.abs(p.centre[1] - 1.125) < 0.04), s = sh.find(p => Math.abs(Math.abs(ang(p.centre)) - Math.PI) < 0.3 && p.centre[1] > 1.2);
  ok("cover: a small window cut in the front is found as a hole", w && w.kind === "hole", sh.map(p => p.kind + " " + (p.area * 1e4).toFixed(0) + " cm2 at " + p.centre[1].toFixed(2) + " m").join(", "));
  ok("cover: a narrow strap slot running into the top opening is found as a gap (not lost in the opening)", s && s.kind === "gap", s ? s.kind + " " + (s.area * 1e4).toFixed(0) + " cm2" : "not found");
}
// 2b. a band cut round the waist that runs up to the neck through a narrow slit (an open-front coat): still a hole
{
  const r = C.coverMap(B, tube((a, y) => y > 0.95 && y < 1.03 || Math.abs(a) < 0.14 && y > 0.95), { samples: sm });
  const sh = r.places.filter(p => p.show), band = sh.find(p => Math.abs(p.centre[1] - 0.99) < 0.05 && p.area > 0.03);
  ok("cover: a waist band that runs into the neck through a slit is still listed as a hole", band && band.kind === "hole", sh.map(p => p.kind + " " + (p.area * 1e4).toFixed(0) + " cm2 at " + p.centre[1].toFixed(2) + " m").join(", "));
}
// 3. one strap cut broken by a 1 cm scrap of cloth left across it is one place to close, not two
{
  const strap = (a, y) => near(a, 0) && Math.abs(a - (y - 1.0) * 1.5) < 0.12 && y > 0.85 && y < 1.15 && !(y > 0.995 && y < 1.005);
  const r = C.coverMap(B, tube(strap), { samples: sm });
  const sh = r.places.filter(p => p.show);
  ok("cover: a cut broken by a scrap of cloth across it is listed as one place", sh.length === 1, sh.length + " places: " + sh.map(p => (p.area * 1e4).toFixed(0) + " cm2").join(", "));
}
// 3b. a body whose points are split face by face (as many files come) gives the same answer as a joined one
{
  const P = new Float32Array(B.T.length * 3), T = new Uint32Array(B.T.length); for (let t = 0; t < B.T.length; t++) { P.set(B.P.subarray(B.T[t] * 3, B.T[t] * 3 + 3), t * 3); T[t] = t; }
  const cut = (a, y) => y > 0.95 && y < 1.0, r1 = C.coverMap(B, tube(cut), { samples: sm }), r2 = C.coverMap({ P, T }, tube(cut), {});
  const a = r1.places.filter(p => p.show), b = r2.places.filter(p => p.show);
  ok("cover: a body split face by face is joined back into one net (same points as the joined body)", C.samples({ P, T }).nv === sm.nv, C.samples({ P, T }).nv + " points, joined body " + sm.nv);
  ok("cover: a body split face by face finds the same holes", b.length === a.length && b[0] && Math.abs(b[0].area - a[0].area) < a[0].area * 0.02 && b[0].kind === a[0].kind, b.map(p => p.kind + " " + (p.area * 1e4).toFixed(0)).join(", "));
}
// 3c. a head made as its own part, set on the neck: above the garment is still the neck opening, not a hole
{
  // cut the body's net at 1.6 m by giving the rows above it their own points (same places, 4 mm higher)
  const P = Array.from(B.P), T = Array.from(B.T), moved = new Map(), yc = 1.75 * 110 / 120;   // a row of the body's net near 1.6 m
  for (let t = 0; t < T.length; t += 3) { const ys = [0, 1, 2].map(k => P[T[t + k] * 3 + 1]); if (Math.min(...ys) >= yc - 1e-6) for (let k = 0; k < 3; k++) { const v = T[t + k]; if (Math.abs(P[v * 3 + 1] - yc) < 1e-6) { if (!moved.has(v)) { moved.set(v, P.length / 3); P.push(P[v * 3], P[v * 3 + 1] + 0.004, P[v * 3 + 2]); } T[t + k] = moved.get(v); } } }
  const r = C.coverMap({ P: new Float32Array(P), T: new Uint32Array(T) }, tube(() => false), {});
  if (!moved.size) throw new Error("test body: no row to cut at");
  ok("cover: a head made as its own part does not turn the neck opening into a hole", r.places.filter(p => p.show).length === 0, r.places.filter(p => p.show).map(p => p.kind + " " + (p.area * 1e4).toFixed(0) + " cm2 at " + p.centre[1].toFixed(2)).join(", ") || "nothing listed");
}
// 4. a ragged hem (many small notches) does not flood the list
{
  const rag = (a, y) => y < 0.62 && Math.floor(a * 20) % 3 === 0 || y < 0.605;
  const r = C.coverMap(B, tube(rag), { samples: sm });
  ok("cover: a ragged hem with many notches lists nothing", r.places.filter(p => p.show).length === 0, r.places.filter(p => p.show).length + " places shown");
}
// 5. One layer: a garment made with an outside and a lining, a top hanging 3 cm out over its skirt, a collar worn
// tight (just into the skin) and a thin strand hanging in front becomes one whole sheet on its outside
{
  const parts = [];
  const ring = (R, y0, y1, A, Y, a0, a1) => { const P = [], T = []; a0 = a0 || 0; a1 = a1 || 2 * Math.PI; const full = a1 - a0 > 6.2;
    const pt = (i, j) => { const a = a0 + (a1 - a0) * i / A; P.push(R(y0 + (y1 - y0) * j / Y) * Math.sin(a), y0 + (y1 - y0) * j / Y, R(y0 + (y1 - y0) * j / Y) * Math.cos(a)); return P.length / 3 - 1; };
    for (let j = 0; j < Y; j++) for (let i = 0; i < A; i++) { if (!full && i === A) continue; const p0 = pt(i, j), p1 = pt(full ? (i + 1) % A : i + 1, j), p2 = pt(full ? (i + 1) % A : i + 1, j + 1), p3 = pt(i, j + 1); T.push(p0, p1, p2, p0, p2, p3); }
    parts.push({ P, T }); };
  ring(() => 0.2, 0.98, 1.3, 160, 80);     // top, outside
  ring(() => 0.192, 0.98, 1.3, 160, 80);   // its lining
  ring(() => 0.147, 1.3, 1.4, 160, 30);    // a collar worn tight: 3 mm into the skin
  ring(() => 0.17, 0.6, 1.0, 160, 100);    // the skirt under it
  ring(() => 0.24, 0.62, 0.72, 1, 20, -0.02, 0.02);   // a strand 8 mm wide hanging 7 cm out in front
  const P = [], T = []; for (const q of parts) { const o = P.length / 3; for (const x of q.P) P.push(x); for (const t of q.T) T.push(t + o); }
  const r = C.oneLayer(sm, B, { P: new Float32Array(P), T: new Uint32Array(T) }, {});
  const outer = y => y > 1.3 ? 0.147 : y > 0.99 ? 0.2 : 0.17, n = r ? r.n : 0;
  let off = 0, collar = 0, strand = 0; for (let i = 0; i < n; i++) { const x = r.P[i * 3], y = r.P[i * 3 + 1], z = r.P[i * 3 + 2], rr = Math.hypot(x, z);
    if (rr > 0.225) strand++; else if (Math.abs(rr - outer(y)) > 0.004 && !(y > 0.97 && y < 1.01)) off++; if (y > 1.32) collar++; }
  // one piece: points at one spot are one point; faces join points
  const key = new Map(), id = i => { const k = Math.round(r.P[i * 3] * 2000) + "," + Math.round(r.P[i * 3 + 1] * 2000) + "," + Math.round(r.P[i * 3 + 2] * 2000); if (!key.has(k)) key.set(k, key.size); return key.get(k); };
  const ids = r ? Array.from(r.T, id) : [], par = Array.from({ length: key.size }, (_, i) => i), fd = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let t = 0; t < ids.length; t += 3) { par[fd(ids[t])] = fd(ids[t + 1]); par[fd(ids[t + 1])] = fd(ids[t + 2]); }
  const comps = new Map(); if (r) for (let k = 0; k < ids.length; k++) { if (r.P[r.T[k] * 3 + 1] > 1.29) continue; const v = ids[k]; comps.set(fd(v), (comps.get(fd(v)) || 0) + 1); } const sizes = [...comps.values()].sort((a, b) => b - a), below = sizes.reduce((a, b) => a + b, 0);
  let es = 0, en = 0; if (r) for (let t = 0; t < r.T.length; t += 3) { const a = r.T[t], b = r.T[t + 1]; es += Math.hypot(r.P[a * 3] - r.P[b * 3], r.P[a * 3 + 1] - r.P[b * 3 + 1], r.P[a * 3 + 2] - r.P[b * 3 + 2]); en++; }
  ok("onelayer: only the outside is kept (no lining, no hanging strand): every point on the garment's outer surface", r && n > 1000 && off < 0.01 * n && strand === 0, r ? off + " of " + n + " off the outside, " + strand + " on the strand" : "none");
  ok("onelayer: a collar worn tight (just into the skin) is part of the sheet", collar > 200, collar + " collar points");
  ok("onelayer: a top hanging out over its skirt stays one piece with it (the step is bridged)", sizes.length && sizes[0] > 0.97 * below, sizes.slice(0, 3).join(", ") + " of " + below + " corners below the collar");
  ok("onelayer: the sheet is fine (edges under 1 cm) even on a coarse body", en && es / en < 0.01, en ? (es / en * 100).toFixed(2) + " cm" : "-");
}
// 6. One layer on a top with a pinhole (1.2 cm across, a miscut) and one point pulled 8 mm out (a splinter): the sheet
// closes the pinhole and lies smooth over the splinter (24 Nov 18:24: "It's filled with holes again")
{
  const P = [], T = [], A = 160, Y = 80, R = 0.2, y0 = 0.98, y1 = 1.3, at = (i, j) => j * A + (i % A);
  for (let j = 0; j <= Y; j++) for (let i = 0; i < A; i++) { const a = 2 * Math.PI * i / A, y = y0 + (y1 - y0) * j / Y; P.push(R * Math.sin(a), y, R * Math.cos(a)); }
  const hole = [0, 1.15, R];
  for (let j = 0; j < Y; j++) for (let i = 0; i < A; i++) { const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], cx = q.reduce((s2, v) => s2 + P[v * 3], 0) / 4, cy = q.reduce((s2, v) => s2 + P[v * 3 + 1], 0) / 4, cz = q.reduce((s2, v) => s2 + P[v * 3 + 2], 0) / 4;
    if (Math.hypot(cx - hole[0], cy - hole[1], cz - hole[2]) < 0.006) continue; T.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  const sj = Math.round((1.1 - y0) / (y1 - y0) * Y), si = A / 4, sv = at(si, sj); P[sv * 3] *= (R + 0.008) / R; P[sv * 3 + 2] *= (R + 0.008) / R;
  const r = C.oneLayer(sm, B, { P: new Float32Array(P), T: new Uint32Array(T) }, {}), n = r ? r.n : 0, sx = P[sv * 3], sz = P[sv * 3 + 2];
  let inHole = 0, spike = 0; for (let i = 0; i < n; i++) { const x = r.P[i * 3], y = r.P[i * 3 + 1], z = r.P[i * 3 + 2];
    if (z > 0 && Math.abs(x) < 0.004 && Math.abs(y - hole[1]) < 0.004) inHole++;
    if (Math.hypot(x - sx, y - 1.1, z - sz) < 0.015) spike = Math.max(spike, Math.hypot(x, z) - R); }
  ok("onelayerpinhole: a 1.2 cm pinhole in the cloth is closed in the one sheet", inHole > 0, inHole + " sheet points over the pinhole");
  ok("onelayersmooth: a point pulled 8 mm out (a splinter) is smoothed into the sheet (under 3 mm out)", r && spike < 0.003, (spike * 1000).toFixed(1) + " mm out");
}
// 7. One layer on a skirt with a fringe at its hem (strands 6 mm wide every 12 mm, hanging 6 cm): the fringe is kept as
// the garment's own strands, not turned into sheet (24 Nov 23:00: "hitting one layer is what destroys the tassels")
{
  const P = [], T = [], R = 0.2, A = 160, Y = 60, y0 = 0.8, y1 = 1.1, at = (i, j) => j * (A + 0) + (i % A);
  for (let j = 0; j <= Y; j++) for (let i = 0; i < A; i++) { const a = 2 * Math.PI * i / A, y = y0 + (y1 - y0) * j / Y; P.push(R * Math.sin(a), y, R * Math.cos(a)); }
  for (let j = 0; j < Y; j++) for (let i = 0; i < A; i++) T.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  const skirtTris = T.length / 3; let strandTris = 0;
  const nS = Math.round(2 * Math.PI * R / 0.012);
  for (let s = 0; s < nS; s++) { const a0 = 2 * Math.PI * s / nS, da = 0.006 / R, o = P.length / 3, rows = 12;
    for (let j = 0; j <= rows; j++) for (let k = 0; k < 2; k++) { const a = a0 + k * da, y = y0 + 0.002 - 0.06 * j / rows; P.push(R * Math.sin(a), y, R * Math.cos(a)); }
    for (let j = 0; j < rows; j++) { const q = o + j * 2; T.push(q, q + 1, q + 3, q, q + 3, q + 2); strandTris += 2; } }
  const r = C.oneLayer(sm, B, { P: new Float32Array(P), T: new Uint32Array(T) }, {});
  let kept = 0; if (r && r.keepTri) for (const t of r.keepTri) if (t >= skirtTris) kept++;
  let low = 0; if (r) for (let t = 0; t < r.T.length; t += 3) { const y = (r.P[r.T[t] * 3 + 1] + r.P[r.T[t + 1] * 3 + 1] + r.P[r.T[t + 2] * 3 + 1]) / 3; if (y < y0 - 0.01) low++; }
  ok("onelayerfringe: a fringe is kept as its own strands (over 90%), no sheet faces made over it", r && kept > 0.9 * strandTris && low === 0, (r ? kept : 0) + " of " + strandTris + " strand faces kept, " + low + " sheet faces below the hem");

// the stand-in for the body made from the garment alone (25 Nov: "make it so i do not need a body"): an open tube with a
// thin sleeve tube on its side; the stand-in is a closed skin a little inside the tube, its outside facing out, and the
// sleeve gets its own (a sleeve is a small space next to the trunk, not a pocket to leave out)
{
  const P = [], T = [], ring = (cx, cy, cz, r, h, ax) => { const n = 48, m = 40, b = P.length / 3; for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, s = -h / 2 + h * j / m;
    P.push(...(ax === "y" ? [cx + r * Math.cos(a), cy + s, cz + r * Math.sin(a)] : [cx + s, cy + r * Math.cos(a), cz + r * Math.sin(a)])); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = b + j * n + i, c = b + j * n + (i + 1) % n; T.push(a, c, a + n, c, c + n, a + n); } };
  ring(0, 1, 0, 0.15, 0.6, "y"); ring(0.3, 1.15, 0, 0.06, 0.3, "x");
  const si = C.standIn({ P: new Float32Array(P), T: new Uint32Array(T) }, { cell: 0.015, reach: 0.4 }), N = si ? C.vnormals(si.P, si.T) : null; let out = 0, tot = 0, rmin = 1e9, rmax = 0, sleeve = 0;
  if (si) for (let i = 0; i < si.P.length / 3; i++) { const x = si.P[i * 3], y = si.P[i * 3 + 1], z = si.P[i * 3 + 2]; if (x > 0.2) sleeve++; if (Math.abs(x) < 0.12 && y > 0.85 && y < 1.1) { const r = Math.hypot(x, z); rmin = Math.min(rmin, r); rmax = Math.max(rmax, r); tot++; if (N[i * 3] * x + N[i * 3 + 2] * z > 0) out++; } }
  ok("standin: a garment alone gives a closed stand-in skin 1-4 cm inside it, facing out", si && tot > 100 && out === tot && rmin > 0.11 && rmax < 0.14, si ? out + "/" + tot + " facing out, radius " + rmin.toFixed(3) + "-" + rmax.toFixed(3) : "none");
  ok("standinkeep: a sleeve's own small space keeps its stand-in (not dropped as a pocket)", si && si.parts >= 2 && sleeve > 100, si ? si.parts + " parts, " + sleeve + " sleeve points" : "none");
}}
console.log(fail ? fail + " of " + (pass + fail) + " checks FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " checks passed");
process.exit(fail ? 1 : 0);
