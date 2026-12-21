// A skirt read from a cut and made anew (cloth plan stage 5, the skirt family): node test/skirt_checks.js   (about 2 minutes)
//   BREAK=<name> breaks one part on purpose; each must fail its check: skirtroute (every cut is read as a tunic) skirtgirth (the
//   cut's widths are not read) skirtunder (a skirt cut off at the belt's foot stops there) skirttie (nothing holds the waist up)
//   tieloose (the tie stands off like a belt over a tunic) skirtlegs (only one leg of a wide stance is measured) skirthem (fitted,
//   the hem goes narrower than the legs) skirtgrade (the waist keeps the first body's height) skirtlabel (Skirt has no pattern)
// Synthetic only: a wrap of known waist, hem and widths round the test body (garment_body.json), with a ragged hem and one tassel
// 12 cm longer; made on that body, on it as cut and fitted, and on a child (70% as tall, 60% as wide).
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const fs = require("fs"), path = require("path"), D = require("../drape_core.js"), G = require("../garment_core.js"), K = require("../fit_core.js");
let pass = 0, fail = 0; const ok = (n, c, info) => { if (c) pass++; else fail++; console.log((c ? "PASS " : "FAIL ") + n + (info ? "  " + info : "")); };
const done = () => { console.log((fail ? fail + " skirt check(s) FAILED" : "all " + pass + " skirt checks pass") + (BREAK ? " (BREAK=" + BREAK + ")" : "")); process.exit(fail ? 1 : 0); };
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit, BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array);
const F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, BP), H = L.H, cm = v => (100 * v / u).toFixed(1) + " cm", pc = v => (100 * v).toFixed(1) + "%";
const perim = h => h.reduce((s, a, i) => { const b = h[(i + 1) % h.length]; return s + Math.hypot(a[0] - b[0], a[1] - b[1]); }, 0);
let FA = F;   // (the body the cut is wrapped round)
const trunkAndLegs = y => { const ps = G.sliceParts(FA, y, 0.0065 * u); return y > L.crotch ? ps.slice(0, 1) : ps.slice(0, 2); };
const med = a => { const b = a.slice().sort((p, q) => p - q); return b[b.length >> 1]; };

// the cut: the body's outline (both legs as one) moved out 3 cm at the waist to 6 cm at the hem, from waist to hem, 1 cm apart
const WAIST = L.crotch + 0.1 * H, HEM = L.crotch - 0.22 * H, off = y => (0.03 + 0.03 * (WAIST - y) / (WAIST - HEM)) * u;
function cutFrom(top) { const P = []; let k = 0;
  for (let y = top; y >= HEM - 1e-9; y -= 0.01 * u) { const h = G.inflate(G.hull2([].concat(...trunkAndLegs(y).map(p => p.pts))), off(y)).pts, N = perim(h), n = 120; let i = 0, a = h[0], left = N / n;
    P.push(a[0], y, a[1]); for (let c = 1; c < n; c++) { let need = left; for (;;) { const b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l >= need) { a = [a[0] + (b[0] - a[0]) * need / l, a[1] + (b[1] - a[1]) * need / l]; break; } need -= l; i++; a = h[i % h.length]; }
      if (y < HEM + 0.01 * u && (k++ % 3) === 0) continue; P.push(a[0], y, a[1]); } }   // (every third thread of the last ring is gone: ragged)
  const x = L.mid(L.crotch - 0.05 * H)[0], z = Math.max(...G.sliceParts(FA, HEM, 0.0065 * u)[0].pts.map(p => p[1])) + 0.06 * u; for (let y = HEM; y > HEM - 0.12 * u; y -= 0.005 * u) P.push(x, y, z);   // the tassel
  return new Float32Array(P); }
const cut = cutFrom(WAIST), trueGirth = y => perim(G.inflate(G.hull2([].concat(...trunkAndLegs(y).map(p => p.pts))), off(y)).pts);

// 0. the label
{ const s = K.garmentByName("Skirt"), k = K.garmentByName("hide_kilt"), t = K.garmentByName("Trousers"), l = K.garmentByName("Loincloth"), d = K.garmentByName("Dress");
  ok("label: Skirt and Kilt pick the skirt pattern, Dress still the dress, Trousers and Loincloth have none yet (break skirtlabel)", !!s && s.shoulders === "skirt" && !!k && k.shoulders === "skirt" && d.shoulders === "two" && !!t.missing && !!l.missing, JSON.stringify([s, k])); }
// 1. the read: waist, hem and widths come back; the ragged hem and the tassel do not move the hem
{ const r = G.readSkirt(F, u, BP, cut, [], {}), bad = r.readings.tapes.filter(t => Math.abs(t[1] / trueGirth(t[0]) - 1) > 0.02 || !(r.m.sides.find(q => q[0] === t[0])[1] * 4 > 0.98 * trueGirth(t[0])));
  ok("read: the cut's waist, hem and widths come back (heights within 1 cm, widths within 2%; a tassel 12 cm longer does not count; break skirtgirth)",
    Math.abs(r.m.waistY - WAIST) < 0.01 * u && Math.abs(r.m.hemY - HEM) < 0.011 * u && bad.length === 0 && r.readings.tapes.length === 3, r.readings.tapes.map(t => t[3] + " " + cm(t[1]) + " (true " + cm(trueGirth(t[0])) + ")").join(", ") + "; hem " + cm(r.m.hemY - HEM) + " off"); }
// 2. a cut that starts at a belt's foot (what the belt hid is not in it): the skirt runs on up under the belt
{ const b0 = WAIST - 0.05 * u, belt = []; for (let y = b0; y <= WAIST; y += 0.005 * u) { const h = G.inflate(trunkAndLegs(y)[0].pts.length ? G.hull2(trunkAndLegs(y)[0].pts) : [], 0.04 * u).pts; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; for (let k = 0; k < 6; k++) belt.push(a[0] + (b[0] - a[0]) * k / 6, y, a[1] + (b[1] - a[1]) * k / 6); } }
  const r = G.readSkirt(F, u, BP, cutFrom(b0 - 0.005 * u), [new Float32Array(belt)], {});
  ok("belt: a skirt cut off at the belt's foot is made up to the belt's top, and the belt is its tie (break skirtunder)", r.type.belt && r.m.waistY > r.belt[1] && r.m.waistY < WAIST + 0.015 * u, "waist edge " + cm(r.m.waistY - b0) + " above the belt's foot, the belt " + (r.belt ? cm(r.belt[1] - r.belt[0]) + " tall" : "not read")); }

// 3. made with no type told: the skirt is read by itself and hung
const make = o => G.makeGarment(Object.assign({ D, u, body: { P: BP, T: BT }, cut }, o));
const measure = (g, field) => { const x = g.x, n = x.length / 3, s = [0, 0, 0, 0], at = k => { const a = []; for (let i = 0; i < n; i++) if (g.kind[i] === k) a.push(x[i * 3 + 1]); return a; }, w = at("waist"), gap = [];
  for (let i = 0; i < n; i++) if (g.kind[i] === "waist" && field.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], s)) gap.push(s[0]);
  return { lo: Math.min(...w), hi: Math.max(...w), hem: g.report.hem, gap: med(gap), loops: G.openLoops(g.T, n) }; };
const clean = g => g.report.inside === 0 && g.report.cross === 0 && g.report.strain95 < 0.05, tell = g => g.report.inside + " in the body, " + g.report.cross + " folded through, stretch p95 " + pc(g.report.strain95);
let a; try { a = make({}); } catch (e) { ok("made: an unlabelled skirt is read as a skirt by itself and made (break skirtroute)", false, e.message); done(); }
const A = measure(a, F);
ok("made: an unlabelled skirt is read as a skirt by itself and made, one tube open at the waist and at the hem (break skirtroute)", a.type.family === "skirt" && A.loops.loops === 2 && A.loops.over === 0, a.type.family + ", " + A.loops.loops + " openings, " + a.report.n + " points");
ok("stays up: the waist edge hangs level at the cut's waist (within 1 cm), the hem at the cut's hem (within 2 cm; break skirttie)", Math.abs(A.lo - WAIST) < 0.01 * u && Math.abs(A.hi - WAIST) < 0.01 * u && Math.abs(A.hem - HEM) < 0.02 * u, "waist " + cm(A.lo - WAIST) + " to " + cm(A.hi - WAIST) + ", hem " + cm(A.hem - HEM));
ok("tied: the waist edge lies at the skin all round (1.2 cm off it or less at the middle; break tieloose)", A.gap < 0.012 * u, cm(A.gap) + " off the skin");
ok("clean: nothing in the body, nothing folded through itself, stretched under 5%", clean(a), tell(a));

// 4. How close brings the whole skirt in, waist, hip and hem, and never under the legs' own width
{ const f = make({ fit: 1 }), W = (g, y) => { const s = g.pattern.sides.slice().sort((p, q) => q[0] - p[0]); if (y >= s[0][0]) return s[0][1]; for (let k = 1; k < s.length; k++) if (y >= s[k][0]) return s[k][1] + (s[k - 1][1] - s[k][1]) * (y - s[k][0]) / (s[k - 1][0] - s[k][0]); return s[s.length - 1][1]; };
  const ys = [WAIST - 0.01 * u, L.crotch, HEM + 0.03 * H], r = ys.map(y => W(f, y) / W(a, y) - 1);
  ok("How close: fitted, the waist, the hips and the hem all come in, and nothing goes in the body or folds through", r.every(v => v < -0.03) && clean(f), "waist " + pc(r[0]) + ", hips " + pc(r[1]) + ", hem " + pc(r[2]) + "; " + tell(f));
  // the same body standing with its feet wide apart (the legs leaned out 20 degrees), wrapped and fitted the same way (2 cm cloth)
  const mx = L.mid(L.crotch + 0.02 * H)[0], S = new Float32Array(BP); for (let i = 0; i < S.length; i += 3) if (S[i + 1] < L.crotch) S[i] += Math.sign(S[i] - mx) * 0.36 * (L.crotch - S[i + 1]);
  FA = new D.BodyField(S, BT, 0.01 * u, 0.15 * u); const g = make({ body: { P: S, T: BT }, cut: cutFrom(WAIST), fit: 1, fine: 0 }), yh = g.report.hem + 0.01 * u, legs = perim(G.hull2([].concat(...trunkAndLegs(yh).map(p => p.pts)))), room = 4 * W(g, yh) / legs - 1; FA = F;
  ok("How close: with the feet wide apart the fitted hem still clears both legs by 5% or more and is stretched under 5% (breaks skirthem, skirtlegs)", room >= 0.05 && clean(g), pc(room) + " over the legs; " + tell(g)); }

// 5. on another body, a child 70% as tall and 60% as wide: the waist and hem go to its own heights
{ const m = L.mid(L.crotch + 0.05 * H), C = new Float32Array(BP.length); for (let i = 0; i < C.length; i += 3) { C[i] = m[0] + (BP[i] - m[0]) * 0.6; C[i + 1] = L.ly + (BP[i + 1] - L.ly) * 0.7; C[i + 2] = m[1] + (BP[i + 2] - m[1]) * 0.6; }
  const g = make({ body: { P: C, T: BT }, from: { P: BP, T: BT } }), q = measure(g, new D.BodyField(C, BT, 0.01 * u, 0.15 * u)), w = L.ly + (WAIST - L.ly) * 0.7, h = L.ly + (HEM - L.ly) * 0.7;
  ok("graded: on a child the skirt sits at the child's own waist and knee (within 2 cm), tied at the skin, clean (break skirtgrade)", Math.abs(q.lo - w) < 0.02 * u && Math.abs(q.hi - w) < 0.02 * u && Math.abs(q.hem - h) < 0.02 * u && q.gap < 0.012 * u && clean(g), "waist " + cm(q.lo - w) + ", hem " + cm(q.hem - h) + ", " + cm(q.gap) + " off the skin; " + tell(g)); }
done();
