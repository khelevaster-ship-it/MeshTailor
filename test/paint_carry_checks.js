// The paint carried onto a new garment (Joel's sheet notes, 1 Dec: "the garment that gets painted needs to not invent colors
// for spots that get added", "if we are going to bake patterns the pattern needs to come across"): node test/paint_carry_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: paintlining paintfacing paintscraps paintedge paintinvent painthole)
// Synthetic only: the test body's known tunic (test/fit_fixtures.js) painted red cloth with a cream band 2-5 cm above its hem
// (zigzags in it), a pale lining 8 mm inside it painted a colour the outside never shows, and a hole 17 x 14 cm in the outer cloth over the
// chest (where a strap lay on a cut Meshy garment), the cloth round it 1.2 cm wide painted the strap's green, as Meshy paints it,
// and eight loose scraps 6 cm across floating 5 mm off the cloth, painted the lining's colour (a Meshy shell's crumbs). The new garment is cut 20 cm longer and looser from the same pattern.
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), G = require("../garment_core.js"), D = require("../drape_core.js");
let pass = 0, fail = 0; function ok(name, c, info) { if (c) pass++; else fail++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const t0 = Date.now(), B = X.body("man"), u = B.u, L = B.L, H = B.H, s = H / 1.3304;
const RED = [150, 40, 40], CREAM = [230, 210, 110], LINING = [235, 200, 215], GREEN = [40, 160, 60];
// the painted garment: the fixture tunic, an outer layer and a lining 8 mm in, a hole over the chest in the outer layer
const tun = X.tunic(B); let y0 = Infinity, y1 = -Infinity; for (let i = 1; i < tun.P.length; i += 3) { y0 = Math.min(y0, tun.P[i]); y1 = Math.max(y1, tun.P[i]); }
const mid = L.mid(L.armpit), n = tun.P.length / 3, sv = [0, 0, 0, 0];
const W = 512, img = new Uint8Array(W * W * 4);
// the picture: the top half the outside (u = round the body, v = height), the bottom half the lining
const bandLo = y0 + 0.02 * u, bandHi = y0 + 0.05 * u;
for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) { const o = (py * W + px) * 4; let c = RED;
  if (py >= W / 2) c = LINING; else { const y = y1 - py / (W / 2) * (y1 - y0); if (y >= bandLo && y <= bandHi) { const zig = Math.abs(((px / W) * 40) % 2 - 1); c = (y - bandLo) / (bandHi - bandLo) > zig * 0.8 + 0.1 ? CREAM : RED; } }
  img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 255; }
const P = new Float32Array(2 * n * 3), UV = new Float32Array(2 * n * 2);
for (let i = 0; i < n; i++) { const x = tun.P[i * 3], y = tun.P[i * 3 + 1], z = tun.P[i * 3 + 2], a = (Math.atan2(z - mid[1], x - mid[0]) + Math.PI) / (2 * Math.PI), v = (y1 - y) / (y1 - y0);
  P.set([x, y, z], i * 3); UV.set([a, 0.5 * v * 0.999], i * 2);
  B.F.sample(x, y, z, sv); const d = isFinite(sv[0]) ? 0.008 * u : 0; P.set([x - d * sv[1], y - d * sv[2], z - d * sv[3]], (n + i) * 3); UV.set([a, 0.5 + 0.5 * v * 0.999], (n + i) * 2); }
const chestY = L.armpit - 0.02 * H, front = (x, z) => z > mid[1] && Math.abs(x - mid[0]) < 0.11 * u;
// (the outer layer's faces turned out from the body, the lining's toward it, as a two-wall Meshy shell's are)
let flip = 0; for (let t = 0; t < tun.T.length; t += 3) { const a = tun.T[t] * 3, b = tun.T[t + 1] * 3, c = tun.T[t + 2] * 3, e1 = [tun.P[b] - tun.P[a], tun.P[b + 1] - tun.P[a + 1], tun.P[b + 2] - tun.P[a + 2]], e2 = [tun.P[c] - tun.P[a], tun.P[c + 1] - tun.P[a + 1], tun.P[c + 2] - tun.P[a + 2]];
  if (!B.F.sample(tun.P[a], tun.P[a + 1], tun.P[a + 2], sv)) continue; flip += Math.sign((e1[1] * e2[2] - e1[2] * e2[1]) * sv[1] + (e1[2] * e2[0] - e1[0] * e2[2]) * sv[2] + (e1[0] * e2[1] - e1[1] * e2[0]) * sv[3]); }
const T = []; for (let t = 0; t < tun.T.length; t += 3) { const a = tun.T[t], b = tun.T[t + 1], c = tun.T[t + 2], cx = (tun.P[a * 3] + tun.P[b * 3] + tun.P[c * 3]) / 3, cy = (tun.P[a * 3 + 1] + tun.P[b * 3 + 1] + tun.P[c * 3 + 1]) / 3, cz = (tun.P[a * 3 + 2] + tun.P[b * 3 + 2] + tun.P[c * 3 + 2]) / 3;
  const o = flip >= 0 ? [a, b, c] : [a, c, b]; if (!(front(cx, cz) && Math.abs(cy - chestY) < 0.09 * u)) T.push(o[0], o[1], o[2]); T.push(n + o[0], n + o[2], n + o[1]); }
// (the strap's colour on the cloth round the hole: every outer point within 1.2 cm of its rim splashes green into the picture)
{ const kept = new Uint8Array(n), rimV = []; for (let t = 0; t < T.length; t += 3) if (T[t] < n) for (let k = 0; k < 3; k++) kept[T[t + k]] = 1;
  const cut = new Uint8Array(n); for (let t = 0; t < tun.T.length; t += 3) { const a = tun.T[t], b = tun.T[t + 1], c = tun.T[t + 2], cx = (tun.P[a * 3] + tun.P[b * 3] + tun.P[c * 3]) / 3, cy = (tun.P[a * 3 + 1] + tun.P[b * 3 + 1] + tun.P[c * 3 + 1]) / 3, cz = (tun.P[a * 3 + 2] + tun.P[b * 3 + 2] + tun.P[c * 3 + 2]) / 3;
    if (front(cx, cz) && Math.abs(cy - chestY) < 0.09 * u) { cut[a] = cut[b] = cut[c] = 1; } }
  for (let i = 0; i < n; i++) if (cut[i] && kept[i]) rimV.push(i);
  for (let i = 0; i < n; i++) { if (!kept[i]) continue; let near = false; for (const j of rimV) if (Math.hypot(tun.P[i * 3] - tun.P[j * 3], tun.P[i * 3 + 1] - tun.P[j * 3 + 1], tun.P[i * 3 + 2] - tun.P[j * 3 + 2]) < 0.012) { near = true; break; } if (!near) continue;
    const cx = Math.floor(UV[i * 2] * W), cy = Math.floor(UV[i * 2 + 1] * W); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const px = cx + dx, py = cy + dy; if (px < 0 || py < 0 || px >= W || py >= W / 2) continue; img.set(GREEN, (py * W + px) * 4); } } }
// (the scraps: the outer faces within 3 cm of eight points round the skirt, copied 5 mm out and painted the lining's colour)
const sP = [...P], sU = [...UV];
for (const [fy, fa] of [[0.3, 0.1], [0.3, 0.35], [0.3, 0.6], [0.3, 0.85], [0.55, 0.2], [0.55, 0.45], [0.55, 0.7], [0.55, 0.95]]) {
  const ty = y0 + fy * (y1 - y0), ang = fa * 2 * Math.PI - Math.PI; let best = -1, bd = Infinity;
  for (let i = 0; i < n; i++) { const da = Math.abs(((Math.atan2(tun.P[i * 3 + 2] - mid[1], tun.P[i * 3] - mid[0]) - ang + 3 * Math.PI) % (2 * Math.PI)) - Math.PI), d = Math.abs(tun.P[i * 3 + 1] - ty) + 0.2 * da; if (d < bd) { bd = d; best = i; } }
  const cxp = tun.P[best * 3], cyp = tun.P[best * 3 + 1], czp = tun.P[best * 3 + 2], remap = new Map();
  for (let t = 0; t < tun.T.length; t += 3) { const a = tun.T[t], b = tun.T[t + 1], c = tun.T[t + 2]; if (Math.hypot((tun.P[a * 3] + tun.P[b * 3] + tun.P[c * 3]) / 3 - cxp, (tun.P[a * 3 + 1] + tun.P[b * 3 + 1] + tun.P[c * 3 + 1]) / 3 - cyp, (tun.P[a * 3 + 2] + tun.P[b * 3 + 2] + tun.P[c * 3 + 2]) / 3 - czp) > 0.03) continue;
    const o = flip >= 0 ? [a, b, c] : [a, c, b]; for (const v of o) { if (!remap.has(v)) { B.F.sample(tun.P[v * 3], tun.P[v * 3 + 1], tun.P[v * 3 + 2], sv); const d = 0.005;
      remap.set(v, sP.length / 3); sP.push(tun.P[v * 3] + d * sv[1], tun.P[v * 3 + 1] + d * sv[2], tun.P[v * 3 + 2] + d * sv[3]); sU.push(UV[(n + v) * 2], UV[(n + v) * 2 + 1]); } T.push(remap.get(v)); } } }
const src = { P: new Float32Array(sP), T: new Uint32Array(T), UV: new Float32Array(sU), img: { w: W, h: W, ch: 4, data: img } };
// the new garment: the same pattern 20 cm longer and 1.5 cm looser each side, hung the same way; its picture laid out round it
const m = { top: [[0.068, 1.091], [0.1, 1.09], [0.13, 1.075], [0.16, 1.055], [0.2, 1.009], [0.24, 0.963]].map(([x, y]) => [x * s, L.ly + (y - L.ly) * s]),
  sides: [[0.85, 0.205], [0.62, 0.225], [0.39, 0.255], [0.24, 0.265]].map(([y, w]) => [L.ly + (y - L.ly) * s, w * s]), hemY: L.ly + (0.39 - L.ly) * s - 0.2 * u, armholeY: L.armpit - 0.08 * H, neckDepth: 0.01 * s };
const nc = G.dress(B.F, u, m, { D, h: 0.012, secs: 1 / 60, yRef: L.armpit - 0.08 * H }).coarse, NP = new Float32Array(nc.P0), NT = new Uint32Array(nc.mesh.T);
let n0 = Infinity, n1 = -Infinity; for (let i = 1; i < NP.length; i += 3) { n0 = Math.min(n0, NP[i]); n1 = Math.max(n1, NP[i]); }
const NU = new Float32Array(NP.length / 3 * 2); for (let i = 0; i < NP.length / 3; i++) { NU[i * 2] = 0.02 + 0.96 * (Math.atan2(NP[i * 3 + 2] - mid[1], NP[i * 3] - mid[0]) + Math.PI) / (2 * Math.PI); NU[i * 2 + 1] = 0.02 + 0.96 * (n1 - NP[i * 3 + 1]) / (n1 - n0); }
const SZ = 256, r = G.carryPaint({ P: NP, T: NT, U: NU }, src, SZ, u, B.F);
// read the new picture back at each new point's place: its colour, height above the new hem, and whether it is over the hole
// how far a colour is from every blend of the cloth and the band (the segment between the two colours)
const offBlend = c => { const d = [CREAM[0] - RED[0], CREAM[1] - RED[1], CREAM[2] - RED[2]], w = [c[0] - RED[0], c[1] - RED[1], c[2] - RED[2]], t = Math.max(0, Math.min(1, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
  return Math.hypot(w[0] - t * d[0], w[1] - t * d[1], w[2] - t * d[2]); };
const near = (c, k, tol) => Math.hypot(c[0] - k[0], c[1] - k[1], c[2] - k[2]) < tol;
const at = (i, du, dv) => { const px = Math.min(SZ - 1, Math.max(0, Math.floor((NU[i * 2] + du) * SZ))), py = Math.min(SZ - 1, Math.max(0, Math.floor((NU[i * 2 + 1] + dv) * SZ))), o = (py * SZ + px) * 4; return [r.data[o], r.data[o + 1], r.data[o + 2]]; };
let lin = 0, grn = 0, inv = 0, all = 0, bandC = 0, bandN = 0, oldC = 0, oldN = 0;
for (let i = 0; i < NP.length / 3; i++) { const h = NP[i * 3 + 1] - n0, x = NP[i * 3], z = NP[i * 3 + 2]; if (x < mid[0] - 0.12 * u || x > mid[0] + 0.12 * u) continue;   // (front and back, away from the side seams)
  for (const [du, dv] of [[0, 0], [0.004, 0], [-0.004, 0], [0, 0.004]]) { const c = at(i, du, dv); all++;
    if (near(c, LINING, 40)) lin++; if (near(c, GREEN, 60)) grn++; if (offBlend(c) > 20 && !near(c, GREEN, 60)) inv++;
    if (h > 0.025 * u && h < 0.045 * u) { bandN++; if (near(c, CREAM, 60)) bandC++; }
    if (h > 0.22 * u && h < 0.245 * u) { oldN++; if (near(c, CREAM, 60)) oldC++; } } }
// 1. nothing of the lining's colour on the new garment (the hole over the chest takes the cloth round it)
ok("lining: no colour from the old garment's lining shows on the new one, over the hole in its cloth or from its loose scraps either (breaks paintlining, paintfacing, paintscraps)", lin === 0, lin + " of " + all + " samples the lining's colour");
// 2. none of the strap's colour from round the hole spread over the new garment where the strap had been
ok("hole: none of the strap's colour on the cloth round the hole in the old garment shows on the new one (break painthole)", grn === 0, grn + " of " + all + " samples the strap's green");
// 3. the band comes across at its place above the new hem, and not where the old band was (20 cm up the longer garment)
ok("band: the cream band is carried 2-5 cm above the new hem (cream in 25% or more of it) and not left where the old hem was (under 3%) (break paintedge)",
  bandC / bandN >= 0.25 && oldC / oldN < 0.03, "cream at the new band " + (100 * bandC / bandN).toFixed(0) + "%, at the old band's height " + (100 * oldC / oldN).toFixed(1) + "%");
// 4. no colour made up: every sample is the cloth, the band or a blend of the two (the strap's green counted in check 2), the cloth the old garment never had included (break paintinvent)
ok("invent: every colour on the new garment is the old garment's cloth or band (or a blend), none made up, where the new garment is 20 cm longer too (break paintinvent)", inv === 0, inv + " of " + all + " samples a colour the old garment never had");
console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " paint check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " paint checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
