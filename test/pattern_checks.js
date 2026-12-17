// Garments from the pattern index (Joel 4 Dec: "there is zero reason to work on Hesk without a robe pattern"): the long robe with
// bell sleeves, drafted for the index's 10 bodies (patterns/long_robe.js), made on a body of ours from the size nearest it.
//   node test/pattern_checks.js   BREAK=<name> makes one part wrong on purpose; each must fail a check:
//   patsize (always the elder man's size)   patwearer (a size for any wearer: a man given a teen girl's robe because she is as tall)
//   patneck (the pattern's neck kept though the head cannot pass)   patscale (the pattern's own millimetres, not sized to this body)
//   nopattern (the pattern is ignored)   onesleeve (only one side has a sleeve)   sleevearm (the sleeves put on straight out, not
//   along the arms: they bunch above the elbow)   sleevebelt (a sleeve passing the belt's height is drawn in with the waist)
//   wristcuff (the sleeve keeps the pattern's length past the wrist)   edgesout (no face of the cloth kept off the hands: thumbs through the sleeves, Joel 4 Dec)   patfit (How close does nothing on a
//   pattern from the index)   fitsleeve (How close leaves the sleeves full)
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js"), G = require("../garment_core.js"), fs = require("fs"), path = require("path");
global.window = global.window || {}; require("../patterns/long_robe.js"); const ROBE = window.MeshTailorPatterns.long_robe;
let fails = 0; function ok(name, c, info) { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array), F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, BP);
let lo = 1e9; for (let i = 1; i < BP.length; i += 3) lo = Math.min(lo, BP[i]); const H = L.H;
const pf = w => Object.assign({ wearer: w }, ROBE);
// 1. the size: the index body nearest this one among its wearer's sizes
{ let a = null, b = null; try { a = G.indexPatternM(pf("man"), L, BP, u); b = G.indexPatternM(pf("child"), L, BP, u); } catch (e) { console.log(e.message); }
  ok("size: a man is given a man's size, a child a child's (breaks patsize, patwearer)", a && /^man_/.test(a.size.from) && b && /^(child|teen|toddler|infant)/.test(b.size.from), a && b ? a.size.from + ", " + b.size.from : "none"); }
// 2. the neck passes the head
{ const ip = G.indexPatternM(pf("man"), L, BP, u);
  ok("neck: the neck opening passes the head (at least the neck's half-width + 2.5% of the height out; break patneck)", ip.m.top[0][0] >= L.neckHalf + 0.025 * H - 1e-9, (100 * ip.m.top[0][0] / u).toFixed(1) + " cm against " + (100 * (L.neckHalf + 0.025 * H) / u).toFixed(1)); }
// 3. sized to the body: on this body shrunk to 75% (a short man), the pattern's hem still ends just over the floor and its chest
// still goes round the body with ease (not the pattern's own millimetres, which would trail 40 cm on the floor)
{ const SP = BP.map((v, i) => v * 0.75), SF = new D.BodyField(SP, BT, 0.01 * u, 0.15 * u), SL = G.bodyLandmarks(SF, u, SP); let slo = 1e9; for (let i = 1; i < SP.length; i += 3) slo = Math.min(slo, SP[i]);
  const ip = G.indexPatternM(pf("man"), SL, SP, u), hem = (ip.m.hemY - slo) / SL.H, ease = 4 * ip.m.sides[0][1] / G.trunkGirth(SL, SL.armpit - 0.03 * SL.H);
  ok("sized: on a body shrunk to 75%, the hem ends 0 to 6% of the height over the floor and the chest has the pattern's ease (1.2 to 1.5 times the body; break patscale)", hem > 0 && hem < 0.06 && ease > 1.2 && ease < 1.5, "hem " + (100 * hem).toFixed(1) + "%, chest ease " + ease.toFixed(2)); }
// 4. made: to the floor, two sleeves to the wrists, nothing in the body or through itself; then belted at the waist
// (per side: how far along the arm's line the cuff's middle is from the wrist, as a share of the height: sleeves end at the wrist,
// Joel's card 16 Dec 2026 "End sleeves at the wrist"; it reached the hand's end before and the thumb came through)
const AL = G.armLines(L, BP), WR = G.armWrist(L, BP, AL);
const sleeves = (x, M) => { const out = []; for (const sd of [1, -1]) { const A = AL[sd], c = [0, 0, 0]; let k = 0; for (let i = 0; i < M.n; i++) if (M.kind[i] === "cuff" && sd * x[i * 3] > 0) { for (let d = 0; d < 3; d++) c[d] += x[i * 3 + d]; k++; }
    out.push(k ? Math.abs((c[0] / k - A.o[0]) * A.a[0] + (c[1] / k - A.o[1]) * A.a[1] + (c[2] / k - A.o[2]) * A.a[2] - WR) / H : 1); } return out; };
for (const belt of [null, [L.crotch + 0.18 * H, L.crotch + 0.21 * H]]) {
  let r = null, t0 = Date.now(); try { r = G.makeGarment({ D, u, body: { P: BP, T: BT }, cut: null, extras: [], pattern: pf("man"), fine: 0, extra: belt ? { belt } : {} }); } catch (e) { console.log("made: " + e.message); }
  if (!r) { ok("robe" + (belt ? " (belted)" : "") + ": it is made at all (break nopattern)", false); continue; }
  const M = { n: r.x.length / 3, kind: r.kind }, lo2 = G.openLoops(r.T, M.n), sl = sleeves(r.x, M), hem = (r.report.hem - lo) / H, rep = r.report;
  const info = "hem " + (100 * hem).toFixed(1) + "% of the height over the floor, " + lo2.loops + " openings, cuffs " + sl.map(v => (100 * v).toFixed(1) + "%").join(" / ") + " of the height from the wrists, inside " + rep.inside + ", folded through " + rep.cross + ", stretch " + (100 * rep.strain95).toFixed(1) + "%, " + ((Date.now() - t0) / 1000).toFixed(0) + " s";
  // the hands: no hand edge through a face of the cloth (counted here on its own, segment against triangle)
  let thr = 0; { const E = G.handEdges(L, BP, BT), X = r.x, T = r.T, P = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
    const st = (p, q, a, b, c) => { const e1 = [0, 1, 2].map(k => b[k] - a[k]), e2 = [0, 1, 2].map(k => c[k] - a[k]), d = [0, 1, 2].map(k => q[k] - p[k]), h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], A = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(A) < 1e-14) return false;
      const f = 1 / A, s = [0, 1, 2].map(k => p[k] - a[k]), uu = f * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]); if (uu < 0 || uu > 1) return false; const qq = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = f * (d[0] * qq[0] + d[1] * qq[1] + d[2] * qq[2]); if (v < 0 || uu + v > 1) return false; const t = f * (e2[0] * qq[0] + e2[1] * qq[1] + e2[2] * qq[2]); return t > 0 && t < 1; };
    let lx = 1e9, hx = -1e9; for (let k = 0; k < E.length; k++) { lx = Math.min(lx, Math.abs(BP[E[k] * 3])); } const near = []; for (let t = 0; t < T.length; t += 3) if (Math.abs(X[T[t] * 3]) > lx - 0.08 * u) near.push(t);
    for (let e = 0; e < E.length; e += 2) { const p = P(BP, E[e]), q = P(BP, E[e + 1]); for (const t of near) if (st(p, q, P(X, T[t]), P(X, T[t + 1]), P(X, T[t + 2]))) { thr++; break; } } }
  if (!belt) {
    ok("robe: no thumb or finger through the cloth (break edgesout)", thr === 0, thr + " hand edges through the cloth");
    ok("robe: to the floor (hem under 6% of the height over it) and sized to this body (break nopattern)", hem > -0.01 && hem < 0.06 && rep.strain95 < 0.25, info);
    ok("robe: two sleeves (hem, neck and two cuffs open) ending at the wrists (each cuff's middle within 3% of the height of the wrist, along the arm) (breaks onesleeve, sleevearm, wristcuff)", lo2.loops === 4 && Math.max(...sl) < 0.03, info);
    ok("robe: nothing in the body or folded through itself", rep.inside === 0 && rep.cross <= 5, info);
  } else ok("robe belted: the sleeves are not drawn in with the waist (they still end at the wrists, nothing folded through; break sleevebelt)", Math.max(...sl) < 0.03 && rep.cross <= 5, info);
}
// 5. How close (the fit slider) on a pattern from the index: drawn in at the chest, waist and hip toward the body + 2%, the hem
// only to the legs + 25% (a long skirt must still let the legs walk); it did nothing on the robe before (16 Dec, Joel: "how does it
// look if it's actually fitted?"; break patfit)
{ const mk = fit => { try { return G.makeGarment({ D, u, body: { P: BP, T: BT }, cut: null, extras: [], pattern: pf("man"), fine: 0, fit }); } catch (e) { console.log("fit " + fit + ": " + e.message); return null; } };
  const a = mk(0), b = mk(1), yH = L.crotch + 0.06 * H, yK = L.crotch - 0.2 * H;
  // (the trunk and skirt only, within 20 cm of the middle: the bell sleeves hang beside the hips in this rest pose)
  const g = (r, y) => { if (!r) return null; const pts = []; for (let i = 0; i < r.x.length; i += 3) if (Math.abs(r.x[i + 1] - y) < 0.01 * u && Math.abs(r.x[i]) < 0.2 * u) pts.push(r.x[i], r.x[i + 1], r.x[i + 2]); return G.hungGirth(new Float32Array(pts), y, u); };
  const hipA = g(a, yH), hipB = g(b, yH), kA = g(a, yK), kB = g(b, yK), bodyHip = G.trunkGirth(L, yH), cm = v => (100 * v / u).toFixed(0);
  const info = "round the hips " + cm(hipA) + " -> " + cm(hipB) + " cm (body " + cm(bodyHip) + "), round the skirt at the knees " + cm(kA) + " -> " + cm(kB) + " cm; inside " + (b && b.report.inside) + ", folded through " + (b && b.report.cross) + ", stretch 95% " + (b && (100 * b.report.strain95).toFixed(1)) + "%";
  ok("fitted: How close at full brings the robe in at the hips (15% or more, to within 15% of the body) and the skirt toward the legs (20% or more), nothing in the body or folded through (break patfit)",
    !!a && !!b && hipB <= 0.85 * hipA && hipB <= 1.15 * bodyHip && kB <= 0.8 * kA && b.report.inside === 0 && b.report.cross <= 5, info);
  // the whole garment comes in, never one part (Joel 16 Dec: "when doing a tighter fit the whole fit gets tighter never just
  // sections"; the robe's body came in and its bell sleeves stayed full): the sleeve's armhole and cuff narrow too (10% or more),
  // the cuff never under the hand's girth + 10% so the hand still passes (break fitsleeve)
  const sf = b && b.report.sleeveFit, sinfo = sf ? "armhole depth " + cm(sf.depth[0]) + " -> " + cm(sf.depth[1]) + " cm, cuff " + cm(2 * sf.cuff[0]) + " -> " + cm(2 * sf.cuff[1]) + " cm round (hand " + cm(sf.hand) + ", upper arm " + cm(sf.upper) + ")" : "no sleeve fit";
  ok("wholefit: How close at full narrows the robe's sleeves with its body (armhole and cuff 10% or more), the hand still passes the cuff (break fitsleeve)",
    !!sf && sf.depth[1] <= 0.9 * sf.depth[0] && sf.cuff[1] <= 0.9 * sf.cuff[0] && 2 * sf.cuff[1] >= 1.1 * sf.hand, sinfo); }
console.log(fails ? fails + " pattern check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all pattern checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : "")); process.exit(fails ? 1 : 0);
