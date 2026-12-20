// The same cloth refitted per body (home band, 20 Dec 2026; the game holds one mesh per garment and a morph target for each
// villager's body, mixed as the bodies mix): Clothe's long robe made once on a generated man, refitted by GarmentCore.refitOnBody
// onto a heavier, a thinner and a shorter man of the same make.   node test/refit_checks.js   (about 3 minutes)
//   BREAK=<name>: refitpush (no setting back out)   refitsmooth (the moves not smoothed over the cloth)
//   refituntangle (folds pressed through each other left so)   refitnomove (the skin's moves not carried, only set out)
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
global.self = global.self || global; global.window = global.window || global;
global.fflate = global.fflate || { unzlibSync: b => new Uint8Array(require("zlib").inflateSync(Buffer.from(b))) };   // (body_core reads MakeHuman's shapes through fflate on the page)
require("../body_shapes.js"); const BC = require("../body_core.js"), D = require("../drape_core.js"), G = require("../garment_core.js");
require("../patterns/long_robe.js"); const ROBE = window.MeshTailorPatterns.long_robe;
let fails = 0; function ok(name, c, info) { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const t0 = Date.now(), mk = (seed, over) => { const b = BC.makeBody(Object.assign(BC.randomValues("man", seed), over)); return { P: b.P, T: b.T, H: b.height }; };
const base = mk(1, { weight: 0.5, muscle: 0.5, height: 0.45 }), TG = { heavier: mk(2, { weight: 0.95, muscle: 0.6 }), thinner: mk(3, { weight: 0.05, muscle: 0.3 }), shorter: mk(5, { height: 0.3, weight: 0.7 }) };
const make = B => G.makeGarment({ D, u: 1, body: { P: B.P, T: B.T }, pattern: Object.assign({ wearer: "man" }, ROBE), fine: 0, fit: 0.75 });
const g = make(base), R = {}; for (const k in TG) R[k] = G.refitOnBody({ D, u: 1, x: g.x, T: g.T, from: base, to: TG[k] });
const fmt = k => k + ": inside " + R[k].report.inside + ", nearer " + R[k].report.near + ", folded " + R[k].report.cross + ", stretch " + (100 * R[k].report.stretch.p01).toFixed(0) + "% to +" + (100 * R[k].report.stretch.p99).toFixed(0) + "%";
// 1. clear of each body: nothing inside it, nothing more than 1 mm nearer its skin than the cloth lay on the base (or 4 mm)
ok("clear: on each body none of the robe is in the skin or more than 1 mm nearer it than on the base (break refitpush)", Object.keys(R).every(k => R[k].report.inside === 0 && R[k].report.near === 0), Object.keys(R).map(fmt).join(" | "));
// 2. not folded through itself (break refituntangle)
ok("unfolded: on each body the robe crosses itself nowhere (the base: " + G.selfCrossings(g.x, g.T) + "; break refituntangle)", Object.keys(R).every(k => R[k].report.cross === 0), Object.keys(R).map(k => k + " " + R[k].report.cross).join(", "));
// 3. moved as cloth: 98% of its edges within -16% and +25% of their length on the base (break refitsmooth)
ok("smooth: each refit keeps 98% of the cloth's edges within -16% and +25% of the base's (break refitsmooth)", Object.keys(R).every(k => R[k].report.stretch.p01 > -0.165 && R[k].report.stretch.p99 < 0.25), Object.keys(R).map(fmt).join(" | "));
// 4. the mixes the game makes clear too: halfway between the base and each body, and between two bodies, the mixed robe on the
// mixed body (the game mixes both the same way) has nothing in the skin and does not cross itself
{ const mix = (a, b, w) => Float32Array.from(a, (v, i) => v * (1 - w) + b[i] * w), out = []; let good = true;
  const cases = [["base-heavier", base.P, TG.heavier.P, g.x, R.heavier.x, 0.5], ["base-thinner", base.P, TG.thinner.P, g.x, R.thinner.x, 0.5], ["heavier-thinner", TG.heavier.P, TG.thinner.P, R.heavier.x, R.thinner.x, 0.5], ["thinner-shorter .3", TG.thinner.P, TG.shorter.P, R.thinner.x, R.shorter.x, 0.3]];
  const FA = new D.BodyField(base.P, base.T, 0.01, 0.15), sm = [0, 0, 0, 0], d0 = Float64Array.from({ length: g.x.length / 3 }, (_, i) => FA.sample(g.x[i * 3], g.x[i * 3 + 1], g.x[i * 3 + 2], sm) ? sm[0] : 0.15);
  for (const [nm, A, B, xa, xb, w] of cases) { const F = new D.BodyField(mix(A, B, w), base.T, 0.01, 0.15), X = mix(xa, xb, w), ins = F.insideCount(X, 0.001), cr = G.selfCrossings(X, g.T);
    let near = 0; for (let i = 0; i < d0.length; i++) if (F.sample(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], sm) && sm[0] < Math.min(0.004, Math.max(0.0005, d0[i])) - 0.001) near++;
    if (ins || cr || near) good = false; out.push(nm + " inside " + ins + ", nearer " + near + ", folded " + cr); }
  ok("mixes: the robe mixed as the bodies mix is clear of the mixed body (none in it or 1 mm nearer than on the base) and unfolded (break refitpush)", good, out.join(" | ")); }
// 5. as good a fit as made anew: on the heavier man the refitted robe against one made on him: the hem within 2.5 cm, the
// chest and hip girth within 8%
{ const fr = make(TG.heavier), F = new D.BodyField(TG.heavier.P, TG.heavier.T, 0.01, 0.15), L = G.bodyLandmarks(F, 1, TG.heavier.P);
  const hem = x => { const ys = []; for (let i = 0; i < g.kind.length; i++) if (g.kind[i] === "hem") ys.push(x[i * 3 + 1]); ys.sort((a, b) => a - b); return ys[ys.length >> 1]; };
  const hemF = (() => { const ys = []; for (let i = 0; i < fr.kind.length; i++) if (fr.kind[i] === "hem") ys.push(fr.x[i * 3 + 1]); ys.sort((a, b) => a - b); return ys[ys.length >> 1]; })();
  const yC = L.armpit - 0.06 * L.H, yH = L.crotch + 0.12 * (L.armpit - L.crotch), gR = [G.hungGirth(R.heavier.x, yC, 1), G.hungGirth(R.heavier.x, yH, 1)], gF = [G.hungGirth(fr.x, yC, 1), G.hungGirth(fr.x, yH, 1)];
  const dh = Math.abs(hem(R.heavier.x) - hemF), dg = gR.map((v, i) => Math.abs(v / gF[i] - 1));
  ok("asmade: on the heavier man the refitted robe fits as one made on him: hem within 2.5 cm, chest and hip girth within 8% (break refitnomove)", dh < 0.025 && dg.every(v => v < 0.08),
    "hem " + (100 * dh).toFixed(1) + " cm apart, chest " + (100 * gR[0]).toFixed(0) + " against " + (100 * gF[0]).toFixed(0) + " cm, hip " + (100 * gR[1]).toFixed(0) + " against " + (100 * gF[1]).toFixed(0) + " cm"); }
console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
console.log(fails ? fails + " refit check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all refit checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fails ? 1 : 0);
