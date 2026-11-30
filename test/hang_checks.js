// hang checks (full tier, about a minute): a real cut read on the body it was cut on, carried onto a generated body (the
// pattern graded), hung coarse with its belt. Proven by breaking:  BREAK=<name> node test/hang_checks.js
//   gradeneck: the neck line is carried by the shoulder ratio alone (on the child the neck closes in on the head)
//   carryscale: a rigid piece (bag, herbs, knife) carried onto another body keeps its adult size (on the child it sticks far out)
//   gearfar: a rigid piece beside the cloth counted as sunk into it and pushed off (the woman's bag 37 cm off gen_14)
//   accbind: gear is not carried at all (stays where it hung on the first body)
// (grip, the old side-seam pucker break, no longer shows on these cuts: recorded, not guarded here)
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const A = __dirname + "/../", D = require(A + "drape_core.js"), G = require(A + "garment_core.js"), fs = require("fs"), path = require("path");
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "mara_cut.json"))), pc = n => j.pieces.find(p => p.name === n), body = j.pieces.find(p => p.role === "body");
const own = { P: dec(body.P, Float32Array), T: dec(body.T, Uint32Array) };
const tgt = { P: new Float32Array(fs.readFileSync(path.join(__dirname, "fixtures", "bodies", "child_11_base.f32")).buffer.slice(0)), T: own.T };
const r = G.makeGarment({ D, u: j.unit, body: tgt, from: own, cut: dec(pc("Tunic").P, Float32Array), extras: [dec(pc("Belt").P, Float32Array), dec(pc("Strap").P, Float32Array)], shoulders: "two", fine: 0 });
const rep = r.report, L = G.bodyLandmarks(new D.BodyField(tgt.P, tgt.T, 0.01, 0.15), 1, tgt.P), L0 = G.bodyLandmarks(new D.BodyField(own.P, own.T, 0.01, 0.15), 1, own.P);
ok("hang: the woman's dress carried onto the child hangs with no cloth through itself and none inside the body", rep.cross === 0 && rep.inside === 0, rep.cross + " crossings, " + rep.inside + " inside");
// the neck opening passes the child's head with room (neck point at least the neck's half-width + 2.5% of height)
const np = r.pattern.top[0][0];
ok("hang: graded onto the child, the neck still passes the head with room", np >= L.neckHalf + 0.025 * L.H - 1e-6, "neck point " + np.toFixed(3) + ", needs " + (L.neckHalf + 0.025 * L.H).toFixed(3));
// the hem lands at the same height between the floor and the crotch as on the woman (graded heights)
const want = L.ly + (0.334 - L0.ly) * (L.crotch - L.ly) / (L0.crotch - L0.ly);
ok("hang: the hem lands at the woman's body-relative height on the new body (within 2 cm)", Math.abs(rep.hem - want) < 0.02, "hem " + rep.hem.toFixed(3) + ", want " + want.toFixed(3));
// carry: the woman's bag carried onto the child keeps its size relative to the body and sits where it sat on the woman (height share within 3%)
const pg = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "mara_paint_gear.json"))), bag = pg.gear.find(q => q.name === "bag"), bP = dec(bag.P, Float32Array);
const cb = G.carryOnBody(bP, own.P, tgt.P, own.T, true, 1);
const ext = (P, k) => { let lo = 1e9, hi = -1e9; for (let i = k; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return [lo, hi]; };
const H0 = ext(own.P, 1), H1 = ext(tgt.P, 1), s0 = (ext(bP, 1)[1] - ext(bP, 1)[0]) / (H0[1] - H0[0]), s1 = (ext(cb, 1)[1] - ext(cb, 1)[0]) / (H1[1] - H1[0]);
const c0 = (ext(bP, 1)[0] + ext(bP, 1)[1]) / 2, c1 = (ext(cb, 1)[0] + ext(cb, 1)[1]) / 2, f0 = (c0 - H0[0]) / (H0[1] - H0[0]), f1 = (c1 - H1[0]) / (H1[1] - H1[0]);
ok("carry: the woman's bag carried onto the child is sized with her (bag height / body height kept within 5%) and sits at the same share of her height (within 3%)", Math.abs(s1 / s0 - 1) < 0.05 && Math.abs(f1 - f0) < 0.03,
  "size share " + (100 * s0).toFixed(1) + "% -> " + (100 * s1).toFixed(1) + "%, height share " + (100 * f0).toFixed(1) + "% -> " + (100 * f1).toFixed(1) + "%");
// Stage 7: the woman's dress and bag carried onto a generated woman (adult_woman_gen_14): the bag stays with her (moves under 3 cm)
{ const g14 = { P: new Float32Array(fs.readFileSync(path.join(__dirname, "fixtures", "bodies", "adult_woman_gen_14.f32")).buffer.slice(0)), T: own.T };
  const gw = G.makeGarment({ D, u: j.unit, body: own, cut: dec(pc("Tunic").P, Float32Array), extras: [dec(pc("Belt").P, Float32Array), dec(pc("Strap").P, Float32Array)], shoulders: "two", fit: 0.6, fine: 0 });
  const bagW = G.gearOutside(bP, gw.x, gw.T, new D.BodyField(own.P, own.T, 0.01, 0.15), true, 1);
  const Xm = G.carryOnBody(gw.x, own.P, g14.P, own.T, false, 1), F14 = new D.BodyField(g14.P, g14.T, 0.01, 0.15); F14.exactOut(Xm, 0.003);
  const bm = G.gearOutside(G.carryOnBody(bagW, own.P, g14.P, own.T, true, 1), Xm, gw.T, F14, true, 1);
  const cen = a => { const s = [0, 0, 0]; for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) s[k] += a[i + k]; return s.map(v => v / (a.length / 3)); }, c0 = cen(bagW), c1 = cen(bm), mv = Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]);
  ok("gearfar: carried onto a generated woman (gen_14), the woman's bag stays with her (moves under 3 cm)", mv < 0.03, (100 * mv).toFixed(1) + " cm"); }
console.log(fail ? fail + " hang check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " hang checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exitCode = fail ? 1 : 0;
