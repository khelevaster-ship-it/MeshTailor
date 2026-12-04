// The belt drawn onto the garment as a ring (fitting plan step 6): node test/fit_belt_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: oldbelt belttight beltparts beltangle beltjoin nokeep rigidbelow showcount)
// Synthetic only (test/fit_fixtures.js): a known tunic gathered at the waist (16 folds, valleys 12 mm), on the man and the
// child; a two-wall belt drawn on the ungathered cut (so it cuts through the gathers), raised 10 mm, with two hanger blocks
// under it; and the same belt floating 12 mm out. The ring must sit on the fold crests, keep its shape round, and the
// hangers must ride it unbent.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), K = require("../fit_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const t0 = Date.now(), f = v => (+v).toFixed(1);
// the gap from the ring's inner face to the cloth's crests under it (mm), per 5-degree bin round the ring that is a crest
// (its cloth the farthest out within 10 degrees): in each, the cloth point that comes closest to the ring (the ring's inner face read at that point's own angle); p50, p90, the least,
// and the valley depth (how far the deepest cloth in a bin lies under its crest)
function crestGap(P, ringN, cloth, clothT, u, c) {
  let cx = 0, cz = 0, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < ringN; i++) { cx += P[i * 3] / ringN; cz += P[i * 3 + 2] / ringN; y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
  if (c) { cx = c[0]; cz = c[1]; }
  const F = 720, rin = new Float64Array(F).fill(Infinity), fb = a => Math.min(F - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * F));
  for (let i = 0; i < ringN; i++) { const b = fb(Math.atan2(P[i * 3 + 2] - cz, P[i * 3] - cx)); rin[b] = Math.min(rin[b], Math.hypot(P[i * 3] - cx, P[i * 3 + 2] - cz)); }
  const ok2 = []; for (let b = 0; b < F; b++) if (isFinite(rin[b])) ok2.push(b);
  const rAt = a => { const f = (a + Math.PI) / (2 * Math.PI) * F; let lo = ok2[ok2.length - 1] - F, hi = ok2[0] + F; for (const b of ok2) { if (b + 0.5 <= f) lo = b; else { hi = b; break; } } if (hi === ok2[0] + F && lo !== ok2[ok2.length - 1] - F) {} const rl = rin[(lo + F) % F], rh = rin[(hi + F) % F], t = (f - lo - 0.5) / (hi - lo || 1); return rl + (rh - rl) * Math.max(0, Math.min(1, t)); };
  const NA = 72, gb = new Float64Array(NA).fill(Infinity), rmax = new Float64Array(NA).fill(-Infinity), rmin = new Float64Array(NA).fill(Infinity), lo = y0 + 0.2 * (y1 - y0), hi = y1 - 0.2 * (y1 - y0);
  // (the cloth's faces read too, 6 x 6 samples each: the coarse cloth bulges between its points)
  const C = []; for (let t = 0; t < clothT.length; t += 3) { const ia = clothT[t] * 3, ib = clothT[t + 1] * 3, ic = clothT[t + 2] * 3; if (Math.max(cloth[ia + 1], cloth[ib + 1], cloth[ic + 1]) < lo || Math.min(cloth[ia + 1], cloth[ib + 1], cloth[ic + 1]) > hi) continue;
    for (let i = 0; i <= 6; i++) for (let j = 0; i + j <= 6; j++) { const wa = i / 6, wb = j / 6, wc = 1 - wa - wb; for (let c = 0; c < 3; c++) C.push(wa * cloth[ia + c] + wb * cloth[ib + c] + wc * cloth[ic + c]); } }
  cloth = C;
  for (let i = 0; i < cloth.length; i += 3) { if (cloth[i + 1] < lo || cloth[i + 1] > hi) continue; const a = Math.atan2(cloth[i + 2] - cz, cloth[i] - cx), b = Math.min(NA - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * NA)), r = Math.hypot(cloth[i] - cx, cloth[i + 2] - cz);
    { const fb0 = fb(a), has = (d0, d1) => { for (let d = d0; d <= d1; d++) if (isFinite(rin[(fb0 + d + F) % F])) return true; return false; }; if (!has(-24, -16) || !has(16, 24)) continue; }   // (only where the ring is, 10 degrees in from a half belt's ends)
    gb[b] = Math.min(gb[b], rAt(a) - r); rmax[b] = Math.max(rmax[b], r); rmin[b] = Math.min(rmin[b], r); }
  // the crests: bins whose cloth reaches farthest within 10 degrees either side (a bin down in a gather's valley is bridged)
  const g = [], v = []; for (let b = 0; b < NA; b++) { if (!isFinite(gb[b])) continue; v.push(1000 * (rmax[b] - rmin[b]) / u); let top = true; for (let d = -2; d <= 2; d++) if (rmax[(b + d + NA) % NA] > rmax[b]) top = false; if (top) { g.push(1000 * gb[b] / u); } }
  g.sort((a, b) => a - b); v.sort((a, b) => a - b); const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  return { p50: q(g, 0.5), p90: q(g, 0.9), min: g[0], valley: q(v, 0.9), crests: g.length };
}
// the ring's own stretch round it: each edge of its inner face (the face on the cloth) running round the ring against the mean
// of all of them (the belt may be let out evenly to go round the gathers; it must not stretch in one place). The outer face
// is not held to this: a 5 mm belt bent round a tighter curve is longer outside, as a real one is
function ringStretch(P, S, T, ringN) {
  const r = []; for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3]; if (a >= ringN || b >= ringN || Math.abs(S[a * 3 + 1] - S[b * 3 + 1]) > 1e-9 || a % 2 || b % 2) continue;   // (the inner face: even points in the fixture)
    const l0 = Math.hypot(S[a * 3] - S[b * 3], S[a * 3 + 2] - S[b * 3 + 2]); if (l0 < 1e-12) continue; r.push(Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 2] - P[b * 3 + 2]) / l0); }
  const m = r.reduce((x, y) => x + y, 0) / r.length, d = r.map(v => Math.abs(v / m - 1)).sort((x, y) => x - y); return { mean: m, p95: d[Math.floor(0.95 * d.length)] };
}
for (const fig of ["man", "child"]) {
  const B = X.body(fig), u = B.u, cloth0 = X.tunic(B), yb = X.belt(B, cloth0).y0 + 0.015 * u, cloth = X.folds(B, cloth0, 0.006 * u, 16, yb);
  const band = [yb - 0.015 * u, yb + 0.015 * u];
  for (const [what, off] of [["drawn on the cut, 10 mm high", { up: 0.01 * u }], ["floating 12 mm out", { out: 0.012 * u }]]) {
    const bt = X.beltWithHangers(B, cloth0, [40, 140], off);
    const r = K.fitWorn({ kind: "belt", P: bt.P, T: bt.T, u, cloth: { x: cloth.P, T: cloth.T, belt: band }, body: { P: B.BP, field: B.F, H: B.H } });
    const rs = ringStretch(r.P, bt.P, bt.T, bt.ringN), ringP = r.P.subarray(0, bt.ringN * 3), m = K.measureWorn({ P: ringP, src: bt.P.subarray(0, bt.ringN * 3), T: X.belt(B, cloth0).T, u, field: B.F, under: [B.BP, cloth.P], layers: [cloth.P] }), cg = crestGap(r.P, bt.ringN, cloth.P, cloth.T, u);
    let ym = 0; for (let i = 0; i < bt.ringN; i++) ym += r.P[i * 3 + 1] / bt.ringN;
    // 1. the ring on the crests: nothing inside, nothing showing, gap to the crests p50 <= 2 mm and p90 <= 4 mm, stretch within 5%, no face turned over, in the band
    ok(fig + ", " + what + ": the ring sits on the gathers' crests (gap p50 <= 2 mm, p90 <= 4 mm), nothing inside or showing, stretch round it within 5% of its mean, nothing turned over, in the band (breaks oldbelt, belttight)",
      r.method === "ring fit" && m.inside === 0 && m.show === 0 && cg.p50 <= 2 && cg.p90 <= 4 && cg.min >= 0 && rs.p95 < 0.05 && m.flipped === 0 && Math.abs(ym - (band[0] + band[1]) / 2) < 0.001 * u,
      r.method + "; gap to the " + cg.crests + " crests p50/p90/min " + f(cg.p50) + "/" + f(cg.p90) + "/" + f(cg.min) + " mm (valleys " + f(cg.valley) + " mm); inside " + m.inside + ", showing " + m.show + " of " + m.cells + ", stretch round the ring p95 " + f(100 * rs.p95) + "% of its mean (let out " + f(100 * (rs.mean - 1)) + "%), flipped " + m.flipped + ", off the band " + f(1000 * Math.abs(ym - (band[0] + band[1]) / 2) / u) + " mm");
    // 2. the hangers ride the ring unbent (rigid error under 0.1%) and stay where they hung from it (within 2 mm)
    let worst = 0, drift = 0;
    for (const vs of bt.hangers) { const idx = Array.from(vs);
      const fit = K.bestRigid(bt.P, r.P, idx), Q = fit.apply(bt.P); let err = 0, size = 0; for (const i of idx) { err = Math.max(err, Math.hypot(Q[i * 3] - r.P[i * 3], Q[i * 3 + 1] - r.P[i * 3 + 1], Q[i * 3 + 2] - r.P[i * 3 + 2])); size = Math.max(size, Math.hypot(bt.P[i * 3] - bt.P[idx[0] * 3], bt.P[i * 3 + 1] - bt.P[idx[0] * 3 + 1], bt.P[i * 3 + 2] - bt.P[idx[0] * 3 + 2])); }
      worst = Math.max(worst, err / size);
      // where it hung from: its top corners' distance to the nearest ring point, before and after
      const near = (P, i) => { let d = Infinity; for (let j = 0; j < bt.ringN; j++) d = Math.min(d, Math.hypot(P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1], P[j * 3 + 2] - P[i * 3 + 2])); return d; };
      for (const i of idx) drift = Math.max(drift, Math.abs(near(r.P, i) - near(bt.P, i))) }
    ok(fig + ", " + what + ": the hangers ride the ring unbent (rigid error under 0.1%) and stay hung from it within 2 mm (break beltparts)", worst < 0.001 && 1000 * drift / u <= 2,
      "rigid error " + (100 * worst).toFixed(3) + "%, moved off the ring " + f(1000 * drift / u) + " mm");
  }
}
// 3. a belt cut in halves (front and back, as Tobb's) is read as one belt round the waist, so the garment is drawn in there
//    and each half is fitted as an arc of the ring (break beltjoin: each half alone reads no belt). Showing through is held
//    to no more than as drawn: the measure reads a half belt about its own middle, which is off to one side
{ const G = require("../garment_core.js"), B = X.body("man"), u = B.u, cloth0 = X.tunic(B), b = X.belt(B, cloth0), yb = b.y0 + 0.015 * u, cloth = X.folds(B, cloth0, 0.006 * u, 16, yb), band = [yb - 0.015 * u, yb + 0.015 * u];
  const half = front => { const keep = new Int32Array(b.P.length / 3).fill(-1), P = [], T = []; for (let i = 0; i < keep.length; i++) if ((b.P[i * 3 + 2] - b.c[1] >= 0) === front) { keep[i] = P.length / 3; P.push(b.P[i * 3], b.P[i * 3 + 1] + 0.01 * u, b.P[i * 3 + 2]); }
    for (let t = 0; t < b.T.length; t += 3) { const q = [keep[b.T[t]], keep[b.T[t + 1]], keep[b.T[t + 2]]]; if (q.every(v => v >= 0)) T.push(...q); } return { P: new Float32Array(P), T: new Uint32Array(T) }; };
  const F2 = half(true), K2 = half(false), read = G.readBelt(B.L, [F2.P, K2.P]), alone = G.readBelt(B.L, [F2.P]);
  const fits = [F2, K2].map(h => { const r = K.fitWorn({ kind: "belt", P: h.P, T: h.T, u, cloth: { x: cloth.P, T: cloth.T, belt: band }, body: { P: B.BP, field: B.F, H: B.H } }); const m0 = K.measureWorn({ P: h.P, src: h.P, T: h.T, u, field: B.F, under: [B.BP, cloth.P], layers: [cloth.P] }); return { r, cg: crestGap(r.P, h.P.length / 3, cloth.P, cloth.T, u, b.c), m: r.report, show0: m0.show }; });
  ok("halves: a belt cut in front and back halves is read as one belt round the waist, and each half is fitted on the crests as an arc (break beltjoin)",
    !!read && !alone && Math.abs((read[0] + read[1]) / 2 - (b.y0 + 0.015 * u + 0.01 * u)) < 0.01 * u && fits.every(x => x.r.method === "ring fit" && x.m.inside === 0 && x.m.show <= x.show0 && x.cg.p50 <= 2 && x.cg.p90 <= 4 && x.m.flipped === 0),
    "read " + (read ? "band at " + f(1000 * ((read[0] + read[1]) / 2 - b.y0) / u) + " mm over the belt's foot" : "no belt") + " (one half alone: " + (alone ? "a belt" : "none") + "); " + fits.map((x, k) => (k ? "back: " : "front: ") + x.r.method + (x.r.fellBack ? " (" + x.r.fellBack + ")" : "") + ", crest gap p50/p90 " + f(x.cg.p50) + "/" + f(x.cg.p90) + " mm, showing " + x.m.show + ", stretch p95 " + f(100 * x.m.stretchP95) + "%").join("; ")); }
// the keep chain: a ring fit turned down (here by a stretch cap of 0.1% no ring fit can meet) falls back to a rigid seat only
// when that does not sink the belt deeper into the gathers than drawn; the child's belt drawn 12 mm out would go 2.0x deeper
// under the cloth moved whole (1 Dec), so it stays as drawn (Tobb's front half went to a rigid seat 1,021 points under the cloth)
{ const B = X.body("child"), u = B.u, cloth0 = X.tunic(B), yb = X.belt(B, cloth0).y0 + 0.015 * u, cloth = X.folds(B, cloth0, 0.006 * u, 16, yb), band = [yb - 0.015 * u, yb + 0.015 * u];
  const bt = X.beltWithHangers(B, cloth0, [40, 140], { out: 0.012 * u }), r = K.fitWorn({ kind: "belt", P: bt.P, T: bt.T, u, cloth: { x: cloth.P, T: cloth.T, belt: band }, body: { P: B.BP, field: B.F, H: B.H }, opts: { stretchCap: 0.001 } });
  const m0 = K.measureWorn({ P: bt.P, src: bt.P, T: bt.T, u, field: B.F, under: [B.BP, cloth.P], layers: [cloth.P] });
  ok("child: a ring fit turned down falls back to a rigid seat only if that sinks the belt no deeper than drawn, else stays as drawn (breaks nokeep, rigidbelow)",
    r.method !== "ring fit" && r.report.below <= m0.below + 10, r.method + (r.fellBack ? " (" + r.fellBack + ")" : "") + "; under the cloth as drawn " + m0.below + ", now " + r.report.below); }
// a real figure: Mara (her painted Meshy pieces on her MakeHuman body, a tunic made by Clothe, 4 Dec; test/mara_belt_fit.json.gz is
// the page's fit input with her belt alone). Her belt is drawn sunk in the body (1,436 points), so few of its cells read and
// most of those show; the ring fit clear of the body must be kept, not turned down for its larger count (break showcount: the
// rigid seat, 862 points in the body, hidden in the tunic)
{ const zlib = require("zlib"), D = require("../drape_core.js");
  const dec = v => { if (Array.isArray(v)) return v.map(dec); if (v && typeof v === "object") { if (v.__t) { const b = Buffer.from(v.b64, "base64"); return new global[v.__t](b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } const o = {}; for (const k in v) o[k] = dec(v[k]); return o; } return v; };
  const inp = dec(JSON.parse(zlib.gunzipSync(require("fs").readFileSync(require("path").join(__dirname, "mara_belt_fit.json.gz"))).toString())); inp.D = D;
  const r = K.fitPieces(inp), rep = r.reports[0] || {};
  ok("Mara: her belt, drawn sunk in her body, is fitted round her made tunic as a ring, clear of the body (break showcount: the rigid seat, in the body)",
    rep.method === "ring fit" && rep.inside === 0, rep.method + (rep.fellBack ? " (" + rep.fellBack + ")" : "") + "; in the body " + rep.inside + ", showing " + rep.show + " of " + rep.cells); }
console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " belt check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " belt checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
