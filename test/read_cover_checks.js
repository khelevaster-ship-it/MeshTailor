// Reading a cut whose shoulders are hidden or hemmed in by other pieces: node test/read_cover_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: collarmax coverbelts strapcovers)
// Synthetic only (no figure from anyone's game): a known two-shoulder tunic put round the test body (garment_body.json),
// then (1) given a standing collar, (2) its left shoulder cut off and laid there as a pelt, (3) the same bare shoulder under
// a narrow strap instead. Run on 30 Nov 2026 Tobb's cut read "one shoulder" (a toga) because the pelt covering his left
// shoulder was never looked at, and a collar standing above his neck crashed the read.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js"), G = require("../garment_core.js"), fs = require("fs"), path = require("path");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
const BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array), F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u);
const t0 = Date.now();
const L = G.bodyLandmarks(F, u, BP), H = L.H, mA = L.mid(L.armpit), wA = L.half(L.armpit + 0.01 * H);
const cm = v => (100 * v / u).toFixed(1) + " cm";

// the known tunic: two shoulders, roomy at the neck
const m2 = { top: [[0.068, 1.091], [0.1, 1.09], [0.13, 1.075], [0.16, 1.055], [0.2, 1.009], [0.24, 0.963]], sides: [[0.85, 0.19], [0.62, 0.21], [0.39, 0.24]],
  hemY: 0.39, armholeY: L.armpit - 0.08 * H, neckDepth: 0.01 };
const P2 = G.dress(F, u, m2, { D, h: 0.007, secs: 1 / 60, yRef: 0.88 }).coarse.P0, n2 = P2.length / 3;
const bodyTopAt = x => { let t = -Infinity; for (let i = 0; i < BP.length; i += 3) if (Math.abs(BP[i] - x) < 0.01 * u && BP[i + 1] < L.neck) t = Math.max(t, BP[i + 1]); return t; };

// 1. a standing collar: a ring round the neck, as wide as the neck, rising 6% of the height above the neck line (the cut's top
//    there stands far above the body's shoulder). It reads, and the neck point stays within 2 cm of the body's shoulder
{ const pts = Array.from(P2), nh = L.neckHalf * 1.05, nm = L.mid(L.neck - 0.02 * H);
  for (let a = 0; a < 72; a++) { const t = a / 72 * 2 * Math.PI; for (let y = L.neck - 0.03 * H; y < L.neck + 0.06 * H; y += 0.005 * u) pts.push(nm[0] + nh * Math.cos(t), y, nm[1] + nh * 0.8 * Math.sin(t)); }
  let r, err = null; try { r = G.readTunic(F, u, BP, new Float32Array(pts), []); } catch (e) { err = e.message; }
  const np = r ? r.m.top[0] : null, bt = np ? bodyTopAt(mA[0] + np[0]) : 0, gap = np ? np[1] - bt : Infinity;
  ok("collar: a cut with a standing collar reads, with the neck point within 2 cm of the body's shoulder (break collarmax: the read throws)",
    !!r && Math.abs(gap) < 0.02 * u && r.type.shoulders === "two",
    err ? "read threw: " + err : "neck point " + cm(np[0]) + " out, " + cm(gap) + " above the body's shoulder there, " + r.type.shoulders + " shoulders, notes: " + r.readings.notes.length); }

// the same tunic with its left shoulder cut off (the part a pelt lay on, x < middle - 4 cm, above the armpit - 2%)
const tun = [], pelt = [];
for (let i = 0; i < n2; i++) { const x = P2[i * 3] - mA[0], y = P2[i * 3 + 1]; (x < -0.04 * u && y > L.armpit - 0.02 * H ? pelt : tun).push(P2[i * 3], P2[i * 3 + 1], P2[i * 3 + 2]); }
const T1 = new Float32Array(tun);
// the pelt: the cut-off part pushed 1.5 cm outward from the body (a fur shell lying on the shoulder)
const pel = new Float32Array(pelt); for (let i = 0; i < pel.length; i += 3) { const dx = pel[i] - mA[0], dz = pel[i + 2] - mA[1]; pel[i] += 0.01 * u * Math.sign(dx); pel[i + 1] += 0.01 * u; pel[i + 2] += 0.005 * u * Math.sign(dz); }

// 2. bare in the cut, under a pelt: read as two shoulders, not sure (break coverbelts: only belts looked at, reads one)
{ let a, b, err = null; try { a = G.readTunic(F, u, BP, T1, []); b = G.readTunic(F, u, BP, T1, [], { covers: [pel], coverNames: ["Pelt"] }); } catch (e) { err = e.message; }
  ok("pelt: a shoulder bare in the cut but under a pelt reads two shoulders, not sure, with a note naming the pelt (one without the pelt; break coverbelts reads one)",
    !!a && !!b && a.type.shoulders === "one" && b.type.shoulders === "two" && b.type.sure === false && b.readings.notes.some(t => /Pelt/.test(t)),
    err ? "read threw: " + err : "without " + a.type.shoulders + ", under the pelt " + b.type.shoulders + (b.type.sure === false ? " (not sure)" : " (sure)") + ", covers per side " + b.readings.covers.join("/")); }

// 3. bare in the cut, under a narrow strap (4 cm wide, front to back over the shoulder): a strap decides nothing, one shoulder
//    (break strapcovers: any piece over the shoulder counts, reads two)
{ const xs = mA[0] - 0.6 * wA, st = [];
  for (let i = 0; i < BP.length; i += 3) if (Math.abs(BP[i] - xs) < 0.02 * u && BP[i + 1] > L.armpit - 0.12 * H && BP[i + 1] < L.neck) { const dz = BP[i + 2] - mA[1]; st.push(BP[i], BP[i + 1] + 0.006 * u, BP[i + 2] + 0.006 * u * Math.sign(dz)); }
  for (let x = -0.02; x <= 0.02; x += 0.004) { const y = bodyTopAt(xs + x * u); if (isFinite(y)) for (let z = -0.04; z <= 0.04; z += 0.004) st.push(xs + x * u, y + 0.006 * u, mA[1] + z * u); }
  let r, err = null; try { r = G.readTunic(F, u, BP, T1, [], { covers: [new Float32Array(st)], coverNames: ["Strap"] }); } catch (e) { err = e.message; }
  ok("strap: a bare shoulder under a narrow strap still reads one shoulder (break strapcovers reads two)", !!r && r.type.shoulders === "one" && r.type.sure !== false,
    err ? "read threw: " + err : r.type.shoulders + " shoulder, covers per side " + r.readings.covers.join("/") + ", " + st.length / 3 + " strap points"); }

// 4. a type set by hand stays sure (the card is not asked again for a kept type)
{ let r; try { r = G.readTunic(F, u, BP, T1, [], { covers: [pel], shoulders: "two" }); } catch (e) {}
  ok("kept: a type kept with the cut reads sure", !!r && r.type.shoulders === "two" && r.type.sure === true, r ? r.type.shoulders + (r.type.sure ? " sure" : " not sure") : "read threw"); }

console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " read cover check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " read cover checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
