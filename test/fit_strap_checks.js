// Straps (fitting plan step 9): node test/fit_strap_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: notaut nosag strapclear oldstrap layerorder nojoin nowiden nopad padride)
// Joel 1 Dec: "straps like shoulder straps need too look like they experience gravity, but also not follow the exact
// topograpphy of the tunic/garment". A strap is pulled taut over the crests of the folds under it, sags a little between
// the crests it rests on, keeps its own width and thickness, and never sinks into the cloth.
// Synthetic only: a ridged sheet tilted 40 and 70 degrees with a 4 cm strap drawn hugging its ridges, and a creased tunic on the
// test man and the child with a strap from the hip over the shoulder, drawn 2 mm off the smooth tunic.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), K = require("../fit_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const t0 = Date.now(), avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;

// the ridged sheet: gaps under the strap on the ridges and midway between them, the dip below the chord, width and thickness
function sheet(tiltDeg, pitch) {
  const u = 1, R = X.ridgeSheet(u, 0.012, pitch, 0.002, 0.004, 0, tiltDeg * Math.PI / 180), st = R.strap, per = st.nw * 2;
  const gh = (x, y, z) => { const q = R.local(x, y, z); return q[2] - R.h(q[0], q[1]); };
  const sup = (x, y, z, out) => { if (out) { out[0] = R.up[0]; out[1] = R.up[1]; out[2] = R.up[2]; } return gh(x, y, z); };
  const t = Date.now(), r = K.fitStrap(st.P, st.T, { sup, u, surfs: [{ X: R.cloth.P, T: R.cloth.T }] }), secs = (Date.now() - t) / 1000;
  const ring = k => { let g = Infinity; const c = [0, 0, 0]; for (let j = 0; j < per; j++) { const i = k * per + j; g = Math.min(g, gh(r.P[i * 3], r.P[i * 3 + 1], r.P[i * 3 + 2])); for (let q = 0; q < 3; q++) c[q] += r.P[i * 3 + q] / per; } return { g: 1000 * g, l: R.local(c[0], c[1], c[2]) }; };
  const rs = Array.from({ length: st.nA }, (_, k) => ring(k)), along = l => l[0] * st.t[0] + l[1] * st.t[1], phase = l => ((along(l) / pitch) % 1 + 1.5) % 1 - 0.5;
  const mid = rs.filter(q => Math.abs(q.l[0]) < 0.15), valley = mid.filter(q => Math.abs(phase(q.l)) > 0.4).map(q => q.g), crest = mid.filter(q => Math.abs(phase(q.l)) < 0.05).map(q => q.g);
  const near = x => { let b = 0, bd = Infinity; rs.forEach((q, k) => { const d = Math.abs(along(q.l) - x); if (d < bd) { bd = d; b = k; } }); return b; }, sag = [];
  for (let k = -1; k <= 0; k++) { const i = near(k * pitch), j = near((k + 1) * pitch), m = near((k + 0.5) * pitch); sag.push(1000 * ((rs[i].l[2] + rs[j].l[2]) / 2 - rs[m].l[2])); }
  let wmax = 0, tmax = 0; const d = (Q, a, b) => Math.hypot(Q[a * 3] - Q[b * 3], Q[a * 3 + 1] - Q[b * 3 + 1], Q[a * 3 + 2] - Q[b * 3 + 2]);
  for (let k = 0; k < st.nA; k++) { const a = k * per, b = a + st.nw - 1, c = a + 4, e = a + st.nw + 4; wmax = Math.max(wmax, Math.abs(d(r.P, a, b) / d(st.P, a, b) - 1)); tmax = Math.max(tmax, Math.abs(d(r.P, c, e) / d(st.P, c, e) - 1)); }
  let under = 0; for (let i = 0; i < r.P.length; i += 3) if (gh(r.P[i], r.P[i + 1], r.P[i + 2]) < -0.0005) under++;
  return { valley: avg(valley), crest: avg(crest), sag: Math.min(...sag), wmax, tmax, under, secs, n: r.P.length / 3 };
}
const s40 = sheet(-40, 0.08), s70 = sheet(-70, 0.12), mm = v => v.toFixed(1) + " mm";

// 1. taut over the crests: across folds 12 mm deep, the strap stays up off the valleys (drawn hugging them: 2 mm)
ok("bridges: over 12 mm folds the strap stands off the valleys by 6 mm or more and rests on the crests (4 mm or less; break notaut follows the folds)",
  s40.valley >= 6 && s40.crest <= 4, "valleys " + mm(s40.valley) + ", crests " + mm(s40.crest) + "; 70°: valleys " + mm(s70.valley));
// 2. gravity: between two crests it rests on, the middle hangs below the straight line between them
ok("sags: on a steep sheet the strap hangs 2 mm or more below the line between the crests it rests on (break nosag: about 1)", s70.sag >= 2, "dip " + mm(s70.sag) + " (40°: " + mm(s40.sag) + ")");
// 3. its own shape: width and thickness kept
ok("keeps its shape: width and thickness change by 5% or less", Math.max(s40.wmax, s70.wmax) <= 0.05 && Math.max(s40.tmax, s70.tmax) <= 0.05,
  "width " + (100 * Math.max(s40.wmax, s70.wmax)).toFixed(1) + "%, thickness " + (100 * Math.max(s40.tmax, s70.tmax)).toFixed(1) + "%");
// 4. never in the cloth
ok("never in the cloth: no strap point under the sheet (break strapclear: lets it sink)", s40.under === 0 && s70.under === 0, s40.under + " and " + s70.under + " points under, of " + s40.n);

// 5-6. on a body: a creased tunic on the test man and the child, the strap fitted the way the page fits it (fitWorn)
for (const kind of ["man", "child"]) {
  const B = X.body(kind), u = B.u, H = B.H, tun = X.tunic(B), st = X.strap(B, tun, 0.002 * u, 0.004 * u), cr = X.creases(B, tun, 0.006 * u * (H / 1.33), 0.06 * u * (H / 1.33));
  const t = Date.now(), r = K.fitWorn({ kind: "strap", P: st.P, T: st.T, u, cloth: { x: cr.P, T: cr.T }, body: { P: B.BP, T: B.BT, field: B.F, H } }), secs = (Date.now() - t) / 1000;
  const RH = K.rayHeights([{ X: cr.P, T: cr.T }], u), bn = [0, 0, 0, 0], hOf = (x, y, z) => { B.F.sample(x, y, z, bn); const h = RH(x, y, z, [bn[1], bn[2], bn[3]]); return h === null ? 1 : h; };
  let under = 0; for (let i = 0; i < r.P.length; i += 3) if (hOf(r.P[i], r.P[i + 1], r.P[i + 2]) < -0.0005 * u) under++;
  // the gaps on the crease valleys and crests in the middle of the trunk
  const per = st.nw * 2, ph = c => { const m = B.L.mid(c[1]); return Math.cos(2 * Math.PI * (c[0] - m[0]) / (0.06 * u * (H / 1.33))); };
  const y0 = B.L.crotch + 0.45 * (B.L.armpit - B.L.crotch) + 0.04 * u, y1 = B.L.armpit + 0.02 * H - 0.04 * u, val = [];
  for (let k = 0; k < st.nA; k++) { let g = Infinity; const c = [0, 0, 0]; for (let j = 0; j < per; j++) { const i = k * per + j; g = Math.min(g, hOf(r.P[i * 3], r.P[i * 3 + 1], r.P[i * 3 + 2])); for (let q = 0; q < 3; q++) c[q] += r.P[i * 3 + q] / per; }
    if (c[1] > y0 && c[1] < y1 && ph(c) < -0.8) val.push(1000 * g / u); }
  const m = r.report || {};
  ok(kind + ": taut over the creases, never in the cloth (valleys bridged 3 mm or more, no point under the tunic; break oldstrap follows the creases)",
    r.method === "strap: taut over the crests" && under === 0 && avg(val) >= 3, r.method + (r.fellBack ? " (" + r.fellBack + ")" : "") + ", valleys " + mm(avg(val)) + ", " + under + " points under");
  ok(kind + ": not torn (stretch 20% or less at p95, walls 15% or less, no face turned over)", m.stretchP95 <= 0.2 && m.thickP95 <= 0.15 && !m.flipped,
    "stretch " + (100 * m.stretchP95).toFixed(1) + "%, walls " + (100 * m.thickP95).toFixed(1) + "%, flipped " + m.flipped + ", " + secs.toFixed(1) + " s");
}

// 7. layer order: a pelt drawn over the shoulder through the strap (4 mm off the tunic, the strap 2 to 6 mm) is fitted after the
//    strap and lies on it, as Tobb's pelt over his strap
{ const B = X.body("man"), u = B.u, H = B.H, tun = X.tunic(B), st = X.strap(B, tun, 0.002 * u, 0.004 * u);
  let top = 0; for (let i = 1; i < st.P.length; i += 3) if (st.P[i] > st.P[top * 3 + 1]) top = (i - 1) / 3;
  const c = [st.P[top * 3], st.P[top * 3 + 1], st.P[top * 3 + 2]], C = tun.P, TT = tun.T, bn = [0, 0, 0, 0], P = [], T = [], map = new Map();
  const vtx = (i, off) => { const key = i + ":" + off; if (map.has(key)) return map.get(key); B.F.sample(C[i * 3], C[i * 3 + 1], C[i * 3 + 2], bn); const k = P.length / 3; P.push(C[i * 3] + bn[1] * off, C[i * 3 + 1] + bn[2] * off, C[i * 3 + 2] + bn[3] * off); map.set(key, k); return k; };
  for (let t = 0; t < TT.length; t += 3) { const a = TT[t], b = TT[t + 1], d = TT[t + 2]; if ([a, b, d].some(i => Math.hypot(C[i * 3] - c[0], C[i * 3 + 1] - c[1], C[i * 3 + 2] - c[2]) > 0.1 * u)) continue;
    T.push(vtx(a, 0.004 * u), vtx(b, 0.004 * u), vtx(d, 0.004 * u), vtx(a, 0.006 * u), vtx(d, 0.006 * u), vtx(b, 0.006 * u)); }
  const pelt = { P: new Float32Array(P), T: new Uint32Array(T) };
  const out = K.fitBatch([{ kind: "strap", P: st.P, T: st.T }, { kind: "pelt", P: pelt.P, T: pelt.T }], { u, cloth: { x: tun.P, T: tun.T }, body: { P: B.BP, T: B.BT, field: B.F, H } });
  const RH = K.rayHeights([{ X: out.P[0], T: st.T }], u); let over = 0, under = 0, mn = Infinity;
  for (let i = 0; i < out.P[1].length; i += 3) { const Q = out.P[1]; B.F.sample(Q[i], Q[i + 1], Q[i + 2], bn); const h = RH(Q[i], Q[i + 1], Q[i + 2], [bn[1], bn[2], bn[3]]); if (h === null) continue; over++; mn = Math.min(mn, h); if (h < -0.0005 * u) under++; }
  ok("layer order: a pelt fitted with the strap lies on it, no pelt point under or in the strap (break layerorder: through it)", over > 20 && under === 0,
    over + " pelt points over the strap, " + under + " under or in it, lowest " + mm(1000 * mn / u) + "; pelt " + ((out.reports[1] || {}).method || "?")); }

// full width: the same strap on the test man drawn 40% narrower over a 12 cm stretch at the shoulder, as Meshy draws a strap where
// a pelt covers it (Tobb's: 22 mm under the pelt, 35 mm in front and behind); fitted, that stretch is as wide as the rest
{ const B = X.body("man"), u = B.u, H = B.H, tun = X.tunic(B), st = X.strap(B, tun, 0.002 * u, 0.004 * u), per = st.nw * 2, P = new Float32Array(st.P);
  let top = 0; for (let i = 1; i < P.length; i += 3) if (P[i] > P[top * 3 + 1]) top = (i - 1) / 3; const kTop = Math.floor(top / per);
  const d = (Q, a, b) => Math.hypot(Q[a * 3] - Q[b * 3], Q[a * 3 + 1] - Q[b * 3 + 1], Q[a * 3 + 2] - Q[b * 3 + 2]), cen = (Q, k) => { const c = [0, 0, 0]; for (let j = 0; j < per; j++) for (let q = 0; q < 3; q++) c[q] += Q[(k * per + j) * 3 + q] / per; return c; };
  const along = k => { let s = 0; for (let j = Math.min(k, kTop); j < Math.max(k, kTop); j++) { const a = cen(st.P, j), b = cen(st.P, j + 1); s += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); } return s; };
  const thin = []; for (let k = 0; k < st.nA; k++) if (along(k) <= 0.06 * u) thin.push(k);
  for (const k of thin) { const a = k * per, w = [0, 1, 2].map(q => st.P[(a + st.nw - 1) * 3 + q] - st.P[a * 3 + q]), l = Math.hypot(...w), c = cen(st.P, k);
    for (let j = 0; j < per; j++) { const i = a + j, o = ((st.P[i * 3] - c[0]) * w[0] + (st.P[i * 3 + 1] - c[1]) * w[1] + (st.P[i * 3 + 2] - c[2]) * w[2]) / l; for (let q = 0; q < 3; q++) P[i * 3 + q] -= 0.4 * o * w[q] / l; } }
  const r = K.fitWorn({ kind: "strap", P, T: st.T, u, cloth: { x: tun.P, T: tun.T }, body: { P: B.BP, T: B.BT, field: B.F, H } });
  const wOf = (Q, k) => d(Q, k * per, k * per + st.nw - 1), full = wOf(st.P, 0), wm = Math.min(...thin.map(k => wOf(r.P, k))), wd = Math.min(...thin.map(k => wOf(P, k)));
  ok("full width: a strap drawn 40% narrower where a pelt covers it is fitted as wide there as elsewhere (90% or more of its width; break nowiden: 60%)",
    r.method === "strap: taut over the crests" && wm >= 0.9 * full, "narrowest there " + mm(1000 * wm / u) + " (drawn " + mm(1000 * wd / u) + ") of " + mm(1000 * full / u) + ", " + thin.length + " rings; " + r.method + (r.fellBack ? " (" + r.fellBack + ")" : "")); }

// strap with a pad: the strap on the test man made 6 times as wide over 20 cm at the shoulder, as Tobb's shoulder pad fused
// into his strap in MeshShears makes one piece; the band either side is fitted (as a strap, or riding whole where it cannot) and the
// pad seated over it, not the whole left where it was drawn
{ const B = X.body("man"), u = B.u, H = B.H, tun = X.tunic(B), st = X.strap(B, tun, 0.002 * u, 0.004 * u), per = st.nw * 2, P = new Float32Array(st.P);
  let top = 0; for (let i = 1; i < P.length; i += 3) if (P[i] > P[top * 3 + 1]) top = (i - 1) / 3; const kTop = Math.floor(top / per);
  const cen = k => { const c = [0, 0, 0]; for (let j = 0; j < per; j++) for (let q = 0; q < 3; q++) c[q] += st.P[(k * per + j) * 3 + q] / per; return c; };
  let along = 0; const pad = [kTop]; for (const dir of [-1, 1]) { along = 0; for (let k = kTop + dir; k >= 0 && k < st.nA; k += dir) { const a = cen(k), b = cen(k - dir); along += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (along > 0.1 * u) break; pad.push(k); } }
  for (const k of pad) { const a = k * per, w = [0, 1, 2].map(q => st.P[(a + st.nw - 1) * 3 + q] - st.P[a * 3 + q]), l = Math.hypot(...w), c = cen(k);
    for (let j = 0; j < per; j++) { const i = a + j, o = ((st.P[i * 3] - c[0]) * w[0] + (st.P[i * 3 + 1] - c[1]) * w[1] + (st.P[i * 3 + 2] - c[2]) * w[2]) / l; for (let q = 0; q < 3; q++) P[i * 3 + q] += 5 * o * w[q] / l; } }
  const sp = K.strapPad(P, st.T, u), out = K.fitBatch([{ kind: "strap", P, T: st.T, name: "Strap" }], { u, cloth: { x: tun.P, T: tun.T }, body: { P: B.BP, T: B.BT, field: B.F, H } }), rep = out.reports[0] || {};
  ok("strap with a pad: a strap with a shoulder pad in the same piece is fitted as its band with the pad seated over it, nothing left as drawn (break nopad: the whole piece left as drawn; break padride: its band parts left as drawn)",
    !!sp && /^strap with a pad: /.test(rep.method || "") && !/as drawn/.test(rep.method || ""), (sp ? "band " + sp.band.length + " faces, pad " + sp.pad.length + "; " : "no pad found; ") + (rep.method || "?") + (rep.fellBack ? " (" + rep.fellBack + ")" : "")); }

// strap halves: two flat 3 cm strips end to end with a gap, as a strap cut in two pieces is (Tobb's front half stops 37 mm
// short of his back half); within 6 cm and facing each other they are drawn together; 10 cm apart, or ends turned away, they are not
{ const strip = (x0, x1, z) => { const P = [], T = [], N = 30; for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; P.push(x, 1, z - 0.015, x, 1, z + 0.015); }
    for (let i = 0; i < N; i++) { const a = 2 * i; T.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } return { P: new Float32Array(P), T: new Uint32Array(T) }; };
  const tips = (Ps, Ts) => { const e0 = K.strapEnds(Ps[0], Ts[0], 1), e1 = K.strapEnds(Ps[1], Ts[1], 1); let m = Infinity; for (const a of e0) for (const b of e1) m = Math.min(m, Math.hypot(a.tip[0] - b.tip[0], a.tip[1] - b.tip[1], a.tip[2] - b.tip[2])); return m; };
  const run = (gap, flip) => { const A = strip(-0.3, 0, 0), B = flip ? strip(gap + 0.3, gap + 0.6, 0) : strip(gap, gap + 0.3, 0), items = [{ kind: "strap", T: A.T, name: "front" }, { kind: "strap", T: B.T, name: "back" }], P = [A.P, B.P];
    const before = tips(P, [A.T, B.T]), j = K.joinStraps(items, P, [true, true], 1, null); return { before, after: tips(P, [A.T, B.T]), j: j.length }; };
  const r37 = run(0.037), r100 = run(0.1), rFar = run(0.037, true);
  ok("strap halves: two strap pieces whose ends face each other 37 mm apart are drawn together till they meet (break nojoin: left apart)", r37.j === 1 && r37.after < 0.003,
    "gap " + mm(1000 * r37.before) + " -> " + mm(1000 * r37.after));
  ok("strap halves: pieces 10 cm apart, or with their near ends turned away, are left as they are", r100.j === 0 && Math.abs(r100.after - r100.before) < 1e-6 && rFar.j === 0,
    "10 cm: " + (r100.j ? "joined" : "left") + "; turned away: " + (rFar.j ? "joined" : "left")); }

const secs = (Date.now() - t0) / 1000;
ok("time: the strap checks run in 30 s or less", secs <= 30, secs.toFixed(1) + " s");
console.log(fail ? fail + " of " + (pass + fail) + " strap checks FAIL" : "all " + pass + " strap checks pass");
process.exit(fail ? 1 : 0);
