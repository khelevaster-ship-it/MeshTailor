// Synthetic accessories for the fitting checks (no figure from anyone's game): built round the test body
// (garment_body.json, or a child made from it) and a known two-shoulder tunic put round it. Each returns { P, T } in model
// units; tube and band meshes are welded, two walls joined at their rims, like a cut Meshy shell.
"use strict";
const D = require("../drape_core.js"), G = require("../garment_core.js"), fs = require("fs"), path = require("path");
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

function body(kind) {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit, BT = dec(fx.T, Uint32Array);
  let BP = dec(fx.P, Float32Array);
  if (kind === "child") { BP = new Float32Array(BP); let ly = Infinity, cx = 0, cz = 0; for (let i = 0; i < BP.length; i += 3) { ly = Math.min(ly, BP[i + 1]); cx += BP[i]; cz += BP[i + 2]; } cx /= BP.length / 3; cz /= BP.length / 3;
    for (let i = 0; i < BP.length; i += 3) { BP[i] = cx + (BP[i] - cx) * 0.55; BP[i + 1] = ly + (BP[i + 1] - ly) * 0.7; BP[i + 2] = cz + (BP[i + 2] - cz) * 0.55; } }
  const F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, BP);
  return { u, BP, BT, F, L, H: L.H };
}
// a known tunic round the body (the pattern put round it, not hung: quick, and the same every run)
function tunic(B) {
  const L = B.L, H = B.H, s = H / 1.3304;   // (the pattern is in the test body's units; a child's is scaled with its height)
  const m = { top: [[0.068, 1.091], [0.1, 1.09], [0.13, 1.075], [0.16, 1.055], [0.2, 1.009], [0.24, 0.963]].map(([x, y]) => [x * s, L.ly + (y - L.ly) * s]),
    sides: [[0.85, 0.19], [0.62, 0.21], [0.39, 0.24]].map(([y, w]) => [L.ly + (y - L.ly) * s, w * s]), hemY: L.ly + (0.39 - L.ly) * s, armholeY: L.armpit - 0.08 * H, neckDepth: 0.01 * s };
  const c = G.dress(B.F, B.u, m, { D, h: 0.012, secs: 1 / 60, yRef: L.armpit - 0.08 * H }).coarse;
  return { P: new Float32Array(c.P0), T: new Uint32Array(c.mesh.T) };
}
// a tube or band: rings[k] = { y, r(a) } (radius of the inner wall at angle a about centre c[k]); two walls `thick` apart,
// joined at the top and bottom rims; NA points round
function tube(rings, NA, thick) {
  const nR = rings.length, P = new Float32Array(nR * NA * 2 * 3), T = [];
  for (let k = 0; k < nR; k++) for (let a = 0; a < NA; a++) for (let w = 0; w < 2; w++) { const g = rings[k], an = a / NA * 2 * Math.PI, r = g.r(an) + w * thick, i = ((k * NA + a) * 2 + w) * 3;
    P[i] = g.c[0] + r * Math.cos(an); P[i + 1] = g.y; P[i + 2] = g.c[1] + r * Math.sin(an); }
  const id = (k, a, w) => (k * NA + ((a + NA) % NA)) * 2 + w;
  for (let k = 0; k + 1 < nR; k++) for (let a = 0; a < NA; a++) for (let w = 0; w < 2; w++) { const q = [id(k, a, w), id(k, a + 1, w), id(k + 1, a + 1, w), id(k + 1, a, w)]; if (w) T.push(q[0], q[1], q[2], q[0], q[2], q[3]); else T.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  for (const k of [0, nR - 1]) for (let a = 0; a < NA; a++) { const q = [id(k, a, 0), id(k, a + 1, 0), id(k, a + 1, 1), id(k, a, 1)]; if (k) T.push(q[0], q[1], q[2], q[0], q[2], q[3]); else T.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  return { P, T: new Uint32Array(T), NA, nR };
}
// the outermost reach of a set of points round a centre, per angle bin, in a height band (smoothed, gaps filled)
function reach(S, c, y0, y1, NA) {
  const r = new Float64Array(NA).fill(-1);
  for (let i = 0; i < S.length; i += 3) { if (S[i + 1] < y0 || S[i + 1] > y1) continue; const a = Math.atan2(S[i + 2] - c[1], S[i] - c[0]), b = Math.min(NA - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * NA)); r[b] = Math.max(r[b], Math.hypot(S[i] - c[0], S[i + 2] - c[1])); }
  for (let it = 0; it < NA; it++) for (let b = 0; b < NA; b++) if (r[b] < 0) { const l = r[(b + NA - 1) % NA], q = r[(b + 1) % NA]; if (l >= 0 || q >= 0) r[b] = Math.max(l, q); }
  const o = new Float64Array(NA); for (let b = 0; b < NA; b++) { let m = 0; for (let d = -1; d <= 1; d++) m = Math.max(m, r[(b + d + NA) % NA]); o[b] = m; }
  return a => { let b = Math.floor((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * NA); return o[Math.min(NA - 1, b)]; };
}
// a belt 3 cm tall round the tunic at the waist, 2 mm off the cloth, 5 mm thick
function belt(B, cloth) {
  const L = B.L, u = B.u, y0 = L.crotch + 0.45 * (L.armpit - L.crotch), c = L.mid(y0), R = reach(cloth.P, c, y0 - 0.005 * u, y0 + 0.035 * u, 128), rings = [];
  // (the angle of reach() is measured from -pi; tube() from 0: shift)
  for (let k = 0; k <= 6; k++) rings.push({ y: y0 + k * 0.005 * u, c, r: a => R(a > Math.PI ? a - 2 * Math.PI : a) + 0.002 * u });
  return Object.assign(tube(rings, 128, 0.005 * u), { y0, c, gap: 0.002 * u, thick: 0.005 * u });
}
// a boot round one leg (sd +1: +x, the figure's left): floor to 25% of the height, 3 mm off the leg, 5 mm thick, nRings rings of
// NA points (128 x 64 is about 33,000 faces, a Meshy boot)

function boot(B, sd, NA, nRings, sole, gap, shaped) {   // (shaped: each ring follows the leg's own outline, a foot long and a shin round, instead of a circle round its widest)
  const L = B.L, u = B.u, top = L.ly + 0.25 * B.H, mA = L.mid(L.armpit), rings = [], s0 = (sole === undefined ? 0.003 : sole) * u;   // (sole: its height off the ground, m; -0.003 stands it in as a fitted boot does)
  // (shaped: from its own foot's lowest point, which on the test body is not the same for both feet)
  let fy = L.ly; if (shaped) { fy = Infinity; for (let i = 0; i < B.BP.length; i += 3) if (sd * (B.BP[i] - mA[0]) > 0 && B.BP[i + 1] < L.ly + 0.1 * B.H) fy = Math.min(fy, B.BP[i + 1]); }
  for (let k = 0; k < nRings; k++) { const y = fy + s0 + (top - fy - s0) * k / (nRings - 1);
    // the leg's own section at that height (the body sliced on a 4 mm grid), the one on this side
    const ps = G.sliceParts(B.F, Math.max(y, fy + 0.006 * u), 0.004 * u).filter(p => p.n > 10 && sd * (p.cx - mA[0]) > 0); if (!ps.length) continue;
    const p = ps[0], c = [p.cx, p.cz]; let r = 0; for (const q of p.pts) r = Math.max(r, Math.hypot(q[0] - c[0], q[1] - c[1]));
    // (the leg's reach just above and below too: between two rings the leg must not come out of the tube)
    for (const dy of [-0.006, 0.006]) { const yy = y + dy * u; if (yy < L.ly + 0.004 * u) continue; for (const q2 of G.sliceParts(B.F, yy, 0.004 * u).filter(p => p.n > 10 && sd * (p.cx - mA[0]) > 0).slice(0, 1)) for (const q of q2.pts) r = Math.max(r, Math.hypot(q[0] - c[0], q[1] - c[1])); }
    // (shaped: per angle, the ring is where its point is first `gap` clear of the skin, walked out from the leg's middle (so the other leg is never met): the skin read
    // exactly from the body's triangles, so a fitted boot's clearance is known to the tenth of a millimetre)
    if (shaped) { const g = (gap === undefined ? 0.003 : gap) * u, sk = B.skin || (B.skin = require("../fit_core.js").skinNear(B.BP, B.BT, L.ly + 0.4 * B.H, u)), o = [0, 0, 0, 0], NR = 256, R = new Float64Array(NR);
      for (let k2 = 0; k2 < NR; k2++) { const an = k2 / NR * 2 * Math.PI, dx = Math.cos(an), dz = Math.sin(an); let r = 0;
        while (r < 0.2 * u) { const ok = sk(c[0] + dx * r, y, c[1] + dz * r, o); if (ok && o[0] >= g) break; r += 0.001 * u; }
        let lo = Math.max(0, r - 0.001 * u), hi = r; for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2, ok = sk(c[0] + dx * m, y, c[1] + dz * m, o); if (ok && o[0] >= g) hi = m; else lo = m; } R[k2] = hi; }
      rings.push({ y, c, r: a => { const t = ((a / (2 * Math.PI)) % 1 + 1) % 1 * NR, k0 = Math.floor(t) % NR, k1 = (k0 + 1) % NR, f = t - Math.floor(t); return R[k0] * (1 - f) + R[k1] * f; } }); continue; }
    rings.push({ y, c, r: () => r + (gap === undefined ? 0.003 : gap) * u }); }
  return Object.assign(tube(rings, NA, 0.005 * u), { rings });
}
// a knife (rigid): a box 3 x 20 x 2 cm beside the right hip, as a closed mesh of 6 faces split 4 x 20
function knife(B) {
  const L = B.L, u = B.u, y = L.crotch + 0.02 * B.H, mA = L.mid(L.armpit), x = mA[0] - L.half(y) - 0.04 * u, cm = 0.01 * u, P = [], T = [];
  const nx = 3, ny = 20, nz = 2, id = new Map(), v = (i, j, k) => { const key = i + "," + j + "," + k; if (!id.has(key)) { id.set(key, P.length / 3); P.push(x - i * cm, y - 0.1 * u + j * cm, mA[1] + k * cm); } return id.get(key); };
  const face = (fix, a, b, na, nb, flip) => { for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { const q = [fix(i, j), fix(i + 1, j), fix(i + 1, j + 1), fix(i, j + 1)].map(t => v(...t)); if (flip) T.push(q[0], q[2], q[1], q[0], q[3], q[2]); else T.push(q[0], q[1], q[2], q[0], q[2], q[3]); } };
  face((i, j) => [i, j, 0], 0, 0, nx, ny, true); face((i, j) => [i, j, nz], 0, 0, nx, ny, false);
  face((i, k) => [i, 0, k], 0, 0, nx, nz, false); face((i, k) => [i, ny, k], 0, 0, nx, nz, true);
  face((j, k) => [0, j, k], 0, 0, ny, nz, true); face((j, k) => [nx, j, k], 0, 0, ny, nz, false);
  return { P: new Float32Array(P), T: new Uint32Array(T) };
}
// a soft slab (a pelt-like shell, two walls 6 mm apart) on the front of the chest, `off` above the cloth (negative: sunk into it)
// a strap over the left shoulder (+x), front and back down to the right hip, 4 cm wide, `thick` thick, its inner wall `gap` off
// the cloth (the cloth's outermost reach across its width, per step along it), two walls joined at the sides and ends: the
// path is the cloth's section by a slanted plane through the trunk (as a strap drawn on the cut lies). Returns { P, T, plane }
function strap(B, cloth, gap, thick, nA) {
  const L = B.L, u = B.u, H = B.H, yO = L.armpit - 0.08 * H, m0 = L.mid(yO), O = [m0[0], yO, m0[1]], W = 0.04 * u, nw = 9; nA = nA || 240; gap = gap === undefined ? 0.002 * u : gap; thick = thick || 0.004 * u;
  let e1 = [0.6, 1, 0]; const l1 = Math.hypot(e1[0], e1[1]); e1 = [e1[0] / l1, e1[1] / l1, 0]; const e2 = [0, 0, 1], m = [e1[1], -e1[0], 0];   // (m: across the strap)
  const C = cloth.P, a0 = 125 * Math.PI / 180, R = (th, off) => { const d = [Math.cos(th) * e1[0] + Math.sin(th) * e2[0], Math.cos(th) * e1[1] + Math.sin(th) * e2[1], Math.cos(th) * e1[2] + Math.sin(th) * e2[2]]; let best = 0;
    for (let i = 0; i < C.length; i += 3) { const v = [C[i] - O[0], C[i + 1] - O[1], C[i + 2] - O[2]], am = v[0] * m[0] + v[1] * m[1] + v[2] * m[2]; if (Math.abs(am - off) > 0.006 * u) continue;
      const pr = v[0] * d[0] + v[1] * d[1] + v[2] * d[2]; if (pr <= 0) continue; const q = [v[0] - am * m[0] - pr * d[0], v[1] - am * m[1] - pr * d[1], v[2] - am * m[2] - pr * d[2]]; if (Math.hypot(q[0], q[1], q[2]) > 0.006 * u) continue; best = Math.max(best, pr); } return { d, r: best }; };
  const P = [], T = [], st = [];
  for (let k = 0; k < nA; k++) { const th = a0 - k / (nA - 1) * 2 * a0; let r = 0, d = null; for (let j = 0; j < nw; j++) { const q = R(th, (j / (nw - 1) - 0.5) * W); r = Math.max(r, q.r); d = q.d; } st.push({ th, r, d }); }
  // (a station with no cloth found in its plane, as where the plane meets the neck opening: from its neighbours)
  for (let k = 0; k < nA; k++) if (!(st[k].r > 0.05 * u)) { let a = k, b = k; while (a >= 0 && !(st[a].r > 0.05 * u)) a--; while (b < nA && !(st[b].r > 0.05 * u)) b++; st[k].r = a >= 0 && b < nA ? st[a].r + (st[b].r - st[a].r) * (k - a) / (b - a) : a >= 0 ? st[a].r : st[b].r; }
  // (each station's reach smoothed a little: a drawn strap does not follow every cell of the cloth)
  for (let k = 0; k < nA; k++) { let mx = 0; for (let d = -1; d <= 1; d++) { const q = st[k + d]; if (q) mx = Math.max(mx, q.r); } st[k].rs = mx; }
  for (const g of st) for (let w = 0; w < 2; w++) for (let j = 0; j < nw; j++) { const a = (j / (nw - 1) - 0.5) * W, rr = g.rs + gap + w * thick; P.push(O[0] + rr * g.d[0] + a * m[0], O[1] + rr * g.d[1] + a * m[1], O[2] + rr * g.d[2] + a * m[2]); }
  const id = (k, w, j) => (k * 2 + w) * nw + j, ring = []; for (let j = 0; j < nw; j++) ring.push([0, j]); for (let j = nw - 1; j >= 0; j--) ring.push([1, j]);
  for (let k = 0; k + 1 < nA; k++) for (let q = 0; q < ring.length; q++) { const a = ring[q], b = ring[(q + 1) % ring.length]; T.push(id(k, a[0], a[1]), id(k + 1, a[0], a[1]), id(k + 1, b[0], b[1]), id(k, a[0], a[1]), id(k + 1, b[0], b[1]), id(k, b[0], b[1])); }
  for (const k of [0, nA - 1]) for (let j = 0; j + 1 < nw; j++) { if (k) T.push(id(k, 0, j), id(k, 1, j), id(k, 1, j + 1), id(k, 0, j), id(k, 1, j + 1), id(k, 0, j + 1)); else T.push(id(k, 0, j), id(k, 1, j + 1), id(k, 1, j), id(k, 0, j), id(k, 0, j + 1), id(k, 1, j + 1)); }
  return { P: new Float32Array(P), T: new Uint32Array(T), O, e1, e2, m, nw, nA, W, thick };
}
// a flat cloth (a sheet facing +z, 60 x 60 cm, 5 mm cells) with ridges `amp` high, `pitch` apart (each a 2 cm wide bump),
// and a strap 4 cm wide running down across it at 30 degrees, square across the ridges, drawn hugging the ridges (`gap` off the cloth
// everywhere, as a strap pressed into every fold), two walls `thick` apart joined at the sides and ends. Returns { cloth, strap, h, local, up }
function ridgeSheet(u, amp, pitch, gap, thick, lift, tilt) {
  const ang = -30 * Math.PI / 180, t = [Math.cos(ang), Math.sin(ang)], m = [-t[1], t[0]];
  const h = (x, y) => { const a = x * t[0] + y * t[1]; let z = 0; for (let k = -4; k <= 4; k++) { const d = (a - k * pitch) / (0.02 * u); z += amp * Math.exp(-d * d); } return z; };
  const nx = 121, ny = 121, cP = [], cT = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (i / (nx - 1) - 0.5) * 0.6 * u, y = (j / (ny - 1) - 0.5) * 0.6 * u; cP.push(x, y, h(x, y)); }
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i; cT.push(a, a + 1, a + nx + 1, a, a + nx + 1, a + nx); }
  const W = 0.04 * u, nw = 9, nA = 160, Ls = 0.4 * u, P = [], T = [];
  for (let k = 0; k < nA; k++) { const sl = (k / (nA - 1) - 0.5) * Ls; for (let w = 0; w < 2; w++) for (let j = 0; j < nw; j++) { const a = (j / (nw - 1) - 0.5) * W, x = sl * t[0] + a * m[0], y = sl * t[1] + a * m[1];
    // (hugging: each point over the highest cloth within 3 mm of it along the strap, so the walls do not cut a ridge's flank)
    let zc = -Infinity; for (let b = -1; b <= 1; b++) zc = Math.max(zc, h(x + b * 0.003 * u * t[0], y + b * 0.003 * u * t[1]));
    P.push(x, y, zc + gap + (lift || 0) + w * thick); } }
  const id = (k, w, j) => (k * 2 + w) * nw + j, ring = []; for (let j = 0; j < nw; j++) ring.push([0, j]); for (let j = nw - 1; j >= 0; j--) ring.push([1, j]);
  for (let k = 0; k + 1 < nA; k++) for (let q = 0; q < ring.length; q++) { const a = ring[q], b = ring[(q + 1) % ring.length]; T.push(id(k, a[0], a[1]), id(k + 1, a[0], a[1]), id(k + 1, b[0], b[1]), id(k, a[0], a[1]), id(k + 1, b[0], b[1]), id(k, b[0], b[1])); }
  for (const k of [0, nA - 1]) for (let j = 0; j + 1 < nw; j++) { if (k) T.push(id(k, 0, j), id(k, 1, j), id(k, 1, j + 1), id(k, 0, j), id(k, 1, j + 1), id(k, 0, j + 1)); else T.push(id(k, 0, j), id(k, 1, j + 1), id(k, 1, j), id(k, 0, j), id(k, 0, j + 1), id(k, 1, j + 1)); }
  // (laid back by `tilt` about the level x axis, its face turned up that much, as a sloping chest or shoulder: gravity presses
  // the strap toward it; local(x, y, z) undoes it)
  const ca = Math.cos(tilt || 0), sa = Math.sin(tilt || 0), rot = A => { for (let i = 0; i < A.length; i += 3) { const y = A[i + 1], z = A[i + 2]; A[i + 1] = y * ca - z * sa; A[i + 2] = y * sa + z * ca; } return A; };
  const local = (x, y, z) => [x, y * ca + z * sa, -y * sa + z * ca];
  return { cloth: { P: rot(new Float32Array(cP)), T: new Uint32Array(cT) }, strap: { P: rot(new Float32Array(P)), T: new Uint32Array(T), nw, nA, t, m, W, thick }, h, local, up: [0, -sa, ca] };
}
// the tunic creased into upright folds over the chest and back (as cloth hangs from the shoulders): each point pushed out from
// the trunk's middle by up to 2*amp, `pitch` apart across, from the waist to 4 cm under the shoulders, faded over 4 cm at each end
function creases(B, cloth, amp, pitch) {
  const P = new Float32Array(cloth.P), L = B.L, u = B.u, H = B.H, y0 = L.crotch + 0.45 * (L.armpit - L.crotch), y1 = L.armpit + 0.02 * H, fd = 0.04 * u;
  for (let i = 0; i < P.length; i += 3) { const y = P[i + 1]; if (y < y0 || y > y1) continue; const wt = Math.min(1, (y - y0) / fd, (y1 - y) / fd), c = L.mid(y), dx = P[i] - c[0], dz = P[i + 2] - c[1], r = Math.hypot(dx, dz);
    const k = (r + wt * amp * (1 + Math.cos(2 * Math.PI * (P[i] - c[0]) / pitch))) / r; P[i] = c[0] + dx * k; P[i + 2] = c[1] + dz * k; }
  return { P, T: cloth.T };
}
function slab(B, cloth, off) {
  const L = B.L, u = B.u, mA = L.mid(L.armpit), cm = 0.01 * u, nx = 21, ny = 13, P = [], T = [], zf = new Map();
  for (let i = 0; i < cloth.P.length; i += 3) { const k = Math.round((cloth.P[i] - mA[0]) / cm) + "," + Math.round((cloth.P[i + 1] - L.armpit) / cm); if (cloth.P[i + 2] > mA[1]) zf.set(k, Math.max(zf.has(k) ? zf.get(k) : -Infinity, cloth.P[i + 2])); }
  const zAt = (ix, iy) => { for (let r = 0; r < 4; r++) { let m = -Infinity; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const v = zf.get((ix + a) + "," + (iy + b)); if (v !== undefined) m = Math.max(m, v); } if (m > -Infinity) return m; } return mA[1] + 0.1 * u; };
  const id = (i, j, w) => (j * nx + i) * 2 + w;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const ix = i - 10, iy = -3 - j, z = zAt(ix, iy); for (let w = 0; w < 2; w++) P.push(mA[0] + ix * cm, L.armpit + iy * cm, z + off + 0.002 * u + w * 0.006 * u); }
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) for (let w = 0; w < 2; w++) { const q = [id(i, j, w), id(i + 1, j, w), id(i + 1, j + 1, w), id(i, j + 1, w)]; if (w) T.push(q[0], q[1], q[2], q[0], q[2], q[3]); else T.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  // the rim joining the walls
  const rim = []; for (let i = 0; i < nx; i++) rim.push([i, 0]); for (let j = 1; j < ny; j++) rim.push([nx - 1, j]); for (let i = nx - 2; i >= 0; i--) rim.push([i, ny - 1]); for (let j = ny - 2; j > 0; j--) rim.push([0, j]);
  for (let k = 0; k < rim.length; k++) { const a = rim[k], b = rim[(k + 1) % rim.length]; T.push(id(a[0], a[1], 0), id(b[0], b[1], 0), id(b[0], b[1], 1), id(a[0], a[1], 0), id(b[0], b[1], 1), id(a[0], a[1], 1)); }
  return { P: new Float32Array(P), T: new Uint32Array(T) };
}
// the tunic gathered at the waist: radial folds nf round, each up to 2*amp out (valleys stay on the cloth as cut), full
// strength over the waist band and fading out over 6 cm above and below (the gathers a belt sits on: valleys about 12 mm)
function folds(B, cloth, amp, nf, yc) {
  const P = new Float32Array(cloth.P), c = B.L.mid(yc), u = B.u;
  for (let i = 0; i < P.length; i += 3) { const d = Math.abs(P[i + 1] - yc), wt = d < 0.03 * u ? 1 : d < 0.09 * u ? 0.5 + 0.5 * Math.cos(Math.PI * (d - 0.03 * u) / (0.06 * u)) : 0; if (!wt) continue;
    const dx = P[i] - c[0], dz = P[i + 2] - c[1], r = Math.hypot(dx, dz), a = Math.atan2(dz, dx), k = (r + wt * amp * (1 + Math.cos(nf * a))) / r; P[i] = c[0] + dx * k; P[i + 2] = c[1] + dz * k; }
  return { P, T: cloth.T };
}
// a belt as drawn on the cut (2 mm off the ungathered cloth, so it cuts through the gathers) with hanger blocks under it:
// separate parts (2 x 4 x 1 cm boxes, 1 mm under the lower rim on the outer wall) at the given angles (degrees about the
// belt's own centre). off: { up, out } moves the drawn belt up and out (metres in the body's units)
function beltWithHangers(B, cloth, angles, off) {
  // (the belt's own line eased round, never under the cloth: a drawn belt is smooth, not stepped bin by bin)
  const b0 = belt(B, cloth), u = B.u, NA = 128, L = B.L, R0 = reach(cloth.P, b0.c, b0.y0 - 0.005 * u, b0.y0 + 0.035 * u, 128), r0 = [];
  for (let a = 0; a < NA; a++) { const an = a / NA * 2 * Math.PI; r0.push(R0(an > Math.PI ? an - 2 * Math.PI : an)); }
  const rs = r0.slice(); for (let it = 0; it < 40; it++) { const c = rs.slice(); for (let a = 0; a < NA; a++) rs[a] = Math.max(r0[a], (c[(a + NA - 1) % NA] + c[a] + c[(a + 1) % NA]) / 3); }
  const rings = []; for (let k = 0; k <= 6; k++) rings.push({ y: b0.y0 + k * 0.005 * u, c: b0.c, r: an => rs[Math.round(an / (2 * Math.PI) * NA) % NA] + 0.002 * u });
  const b = Object.assign(tube(rings, NA, 0.005 * u), { y0: b0.y0, c: b0.c, gap: 0.002 * u, thick: 0.005 * u }), P = Array.from(b.P), T = Array.from(b.T), parts = []; void L;
  for (const deg of angles) { const a = deg * Math.PI / 180; let rmax = 0;
    for (let i = 0; i < b.P.length; i += 3) { const aa = Math.atan2(b.P[i + 2] - b.c[1], b.P[i] - b.c[0]); if (Math.abs(((aa - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) < 0.03 && Math.abs(b.P[i + 1] - b.y0) < 1e-6 * u) rmax = Math.max(rmax, Math.hypot(b.P[i] - b.c[0], b.P[i + 2] - b.c[1])); }
    const base = P.length / 3, ca = Math.cos(a), sa = Math.sin(a), tx = -sa, tz = ca, top = b.y0 - 0.001 * u, V = [];
    for (const dr of [-0.01 * u, 0]) for (const dt of [-0.01 * u, 0.01 * u]) for (const dyy of [-0.04 * u, 0]) { const r = rmax + dr; V.push([b.c[0] + r * ca + dt * tx, top + dyy, b.c[1] + r * sa + dt * tz]); }
    const vs = []; V.forEach(v => { vs.push(P.length / 3); P.push(...v); });
    // box corners: index = (dr, dt, dy) bits 4/2/1
    const q = (a2, b2, c2, d2) => T.push(base + a2, base + b2, base + c2, base + a2, base + c2, base + d2);
    q(0, 1, 3, 2); q(4, 6, 7, 5); q(0, 4, 5, 1); q(2, 3, 7, 6); q(0, 2, 6, 4); q(1, 5, 7, 3);
    parts.push(vs); }
  const Pf = new Float32Array(P);
  if (off) for (let i = 0; i < Pf.length; i += 3) { const dx = Pf[i] - b.c[0], dz = Pf[i + 2] - b.c[1], r = Math.hypot(dx, dz), k = (r + (off.out || 0)) / r; Pf[i] = b.c[0] + dx * k; Pf[i + 2] = b.c[1] + dz * k; Pf[i + 1] += off.up || 0; }
  return Object.assign({}, b, { P: Pf, T: new Uint32Array(T), hangers: parts, ringN: b.P.length / 3 });
}
// a box hanging from a point: w (along the belt) x h (down) x d (out from the body) metres, its top at y, its outer face at
// radius r about centre c, at angle a (radians); a closed 8-corner box, two triangles a face
function hungBox(c, a, r, y, w, h, d) {
  // (each face a grid about 4 mm apart, as a modelled piece of gear is dense, not a box of eight corners)
  const ca = Math.cos(a), sa = Math.sin(a), tx = -sa, tz = ca, P = [], T = [], step = Math.max(w, h, d) / 30;
  const at = (dr, dt, dy) => [c[0] + (r + dr) * ca + dt * tx, y + dy, c[1] + (r + dr) * sa + dt * tz];
  const face = (o, e1, e2, n1, n2, flip) => { const b = P.length / 3;
    for (let i = 0; i <= n1; i++) for (let j = 0; j <= n2; j++) { const v = o.map((x, k) => x + e1[k] * i / n1 + e2[k] * j / n2); P.push(at(v[0], v[1], v[2])[0], at(v[0], v[1], v[2])[1], at(v[0], v[1], v[2])[2]); }
    for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) { const p0 = b + i * (n2 + 1) + j, p1 = p0 + n2 + 1; if (flip) T.push(p0, p0 + 1, p1, p1, p0 + 1, p1 + 1); else T.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1); } };
  const nd = Math.max(1, Math.round(d / step)), nw = Math.max(1, Math.round(w / step)), nh = Math.max(1, Math.round(h / step));
  // (box local axes: dr out from the body (-d..0), dt along (-w/2..w/2), dy down (-h..0))
  face([-d, -w / 2, -h], [0, w, 0], [0, 0, h], nw, nh, false); face([0, -w / 2, -h], [0, w, 0], [0, 0, h], nw, nh, true);
  face([-d, -w / 2, -h], [d, 0, 0], [0, 0, h], nd, nh, true); face([-d, w / 2, -h], [d, 0, 0], [0, 0, h], nd, nh, false);
  face([-d, -w / 2, -h], [d, 0, 0], [0, w, 0], nd, nw, false); face([-d, -w / 2, 0], [d, 0, 0], [0, w, 0], nd, nw, true);
  return { P: new Float32Array(P), T: new Uint32Array(T) };
}
module.exports = { strap, creases, ridgeSheet, body, tunic, belt, boot, knife, tube, reach, slab, folds, beltWithHangers, hungBox };
