// Reading a cut garment's pattern: node test/read_checks.js   (BREAK=<name> makes one feature wrong on purpose:
//   hemmedian easeclamp sideopen beltmedian legfollow neckease armease hiddenshoulder fitcontrol fitwaist fithem nowaist beltwaist scalesensor)
// The Boy's cut tunic and belt piece (as cut, thinned) on his body; a known pattern put round the same body, roughened,
// read back; a skirt's legs kept below the knee however far apart; one fitted hang against the cut's tape.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js"), G = require("../garment_core.js"), fs = require("fs"), path = require("path");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
const BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array), F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u);
// the real cuts: the man's (two shoulders, belted) and the woman's (a two-strap dress) from the cut page, each on the cast body it was cut on
const fix = n => { const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", n + "_cut.json"))), pc = k => j.pieces.find(p => p.name === k), b = pc("body");
  const P = dec(b.P, Float32Array), T = dec(b.T, Uint32Array); return { u: j.unit, BP: P, BT: T, F: new D.BodyField(P, T, 0.01 * j.unit, 0.15 * j.unit), tunic: dec(pc("Tunic").P, Float32Array),
    extras: j.pieces.filter(p => /Belt|Pelt|Strap/.test(p.name)).map(p => dec(p.P, Float32Array)) }; };
const C = fix("man"), M = fix("woman"), tunic = C.tunic, gear = C.extras;
const cm = v => (100 * v / u).toFixed(1) + " cm";
const t0 = Date.now();

// 1. The man's cut: two shoulders, side closed, belted where the belt is worn; hem at the cut's middle hem height
let rd;
try { rd = G.readTunic(C.F, C.u, C.BP, tunic, gear); } catch (e) { ok("read: the man's cut can be read at all", false, e.message); }
if (rd) {
  const m = rd.m, ty = rd.type, b = rd.belt;
  ok("read: the man's cut is a two-shoulder tunic, side closed, belted", ty.shoulders === "two" && !ty.openSide && !!b && !m.oneShoulder,
    ty.shoulders + " shoulders, side " + (ty.openSide ? "open" : "closed") + ", belt " + (b ? b.map(v => v.toFixed(3)).join("-") : "none"));
  ok("read: the hem is the cut's middle hem height (0.577 m), not its lowest point", Math.abs(m.hemY - 0.577) < 0.02 && m.hemY > rd.readings.hemLowest,
    "hem " + m.hemY.toFixed(3) + ", lowest point " + rd.readings.hemLowest.toFixed(3));
  ok("read: the belt sits where it is worn (1.02-1.06 m)", b && Math.abs(b[0] - 1.024) < 0.02 && Math.abs(b[1] - 1.058) < 0.02, "belt " + (b ? b.map(v => v.toFixed(3)).join("-") : "none"));
  const chest = m.sides[0][1] * 4, body = rd.readings.chestBody;
  ok("read: the chest goes round the body (at least body + 8%)", chest >= 1.079 * body, "chest tape " + (100 * chest).toFixed(1) + " cm, body " + (100 * body).toFixed(1) + " cm");
}
// 1b. the type kept with the cut (27 Nov: "the dresses aren't togas"): the woman's dress read alone passes for one shoulder;
//     with its type set to two shoulders it is cut as two (break toga)
{ let a, b2; try { a = G.readTunic(M.F, M.u, M.BP, M.tunic, M.extras); b2 = G.readTunic(M.F, M.u, M.BP, M.tunic, M.extras, { shoulders: "two" }); } catch (e) { ok("read: the woman's cut reads at all", false, e.message); }
  if (a && b2) ok("read: a cut whose type is kept as two shoulders is cut with two (the woman's, which read alone passes for one)", b2.type.shoulders === "two" && !b2.m.oneShoulder && b2.type.guessed === a.type.shoulders,
    "read alone " + a.type.shoulders + ", kept type gives " + b2.type.shoulders + (b2.m.oneShoulder ? " (one-shoulder line still there)" : "")); }

// 2. a known pattern put round the body, roughened (+-4 mm, 15% of points gone, a few tassels 8 cm long), reads back
{ const m0 = { top: [[0.075, 1.095], [0.10, 1.094], [0.14, 1.076], [0.18, 1.044], [0.22, 0.991], [0.26, 0.94]],
    sides: [[0.85, 0.19], [0.62, 0.21], [0.39, 0.24]], hemY: 0.39, armholeY: 0.77, armholeCtl: [0.03, 0.84], oneShoulder: { y: 0.84, neckCtl: [-0.02, 0.86] } };
  const r0 = G.dress(F, u, m0, { D, h: 0.015, secs: 1 / 60, yRef: 0.88 }), P0 = r0.coarse.P0, n = P0.length / 3;
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pts = []; for (let i = 0; i < n; i++) { if (rnd() < 0.15) continue; for (let c = 0; c < 3; c++) pts.push(P0[i * 3 + c] + (rnd() - 0.5) * 0.008 * u); }
  // tassels: short strings hanging 8 cm below the hem in 10 of the 72 directions round the body
  const hem = []; for (let i = 0; i < n; i++) if (r0.coarse.mesh.kind[i] === "hem") hem.push(i);
  for (let k = 0; k < 10; k++) { const i = hem[Math.floor(k * hem.length / 10)]; for (let d = 0; d <= 8; d++) pts.push(P0[i * 3], P0[i * 3 + 1] - d * 0.01 * u, P0[i * 3 + 2]); }
  let back; try { back = G.readTunic(F, u, BP, new Float32Array(pts), []); } catch (e) { ok("read: a known pattern reads back", false, e.message); }
  if (back) { const m = back.m;
    // widths: the pattern's half-width at each read height (sides are [y, half-width], top first)
    const W = y => { const s = m0.sides; if (y >= s[0][0]) return s[0][1]; for (let k = 1; k < s.length; k++) if (y >= s[k][0]) { const t = (y - s[k][0]) / (s[k - 1][0] - s[k][0]); return s[k][1] + t * (s[k - 1][1] - s[k][1]); } return s[s.length - 1][1]; };
    const werr = m.sides.filter(([y]) => !(back.readings.tapes || []).some(t => t[3] === "waist" && Math.abs(t[0] - y) < 1e-6)).map(([y, w]) => w / W(y) - 1), worst = Math.max(...werr.map(Math.abs));
    ok("read: a known pattern, roughened and with tassels, reads back (hem within 2 cm, widths within 10%, one shoulder, side open)",
      Math.abs(m.hemY - m0.hemY) < 0.02 * u && worst < 0.10 && back.type.shoulders === "one" && back.type.openSide && Math.abs(m.armholeY - m0.armholeY) < 0.05 * u,
      "hem " + m.hemY.toFixed(3) + " (cut 0.390), widths " + werr.map(e => (e >= 0 ? "+" : "") + (100 * e).toFixed(0) + "%").join(" ") + ", side closes " + m.armholeY.toFixed(3) + " (cut 0.770), " + back.type.shoulders + " shoulder"); }
}

// 3. legs far apart (a wide stance; here the gap allowed between parts is made 1 cm): every height below the crotch still
//    holds both legs, so a long skirt is put round both and never folds between them
{ const L = G.legHull(F, 0.24, 0.705, 0.0075 * u, { grid: 0.0065 * u, near: 0.01 * u, crotch: 0.616 }); let one = 0, tot = 0;
  if (L) for (const h of L.rows) { if (!h) continue; tot++; const xs = h.map(p => p[0]); if (!(Math.min(...xs) < -0.03 && Math.max(...xs) > 0.03)) one++; }
  ok("read: below the crotch both legs are kept however far apart (a long skirt goes round both)", L && tot > 40 && one === 0, tot + " heights, " + one + " with one leg only"); }

// 4. one fitted hang (coarse only) against the cut's own tape: hem within 2 cm, chest, hip and hem tapes within 8% (a one-shoulder chest tape is a hull round a half-wrap)
if (rd) { const girths = rd.m.sides.map(s => [s[0], s[1] * 4]);
  const r = G.dressFitted(C.F, C.u, rd.m, { D, h: 0.03, secs: 2, yRef: rd.yRef, belt: rd.belt, girths, crotch: rd.L.crotch }), x = r.cloth.x;
  let hy = []; for (let i = 0; i < r.mesh.n; i++) if (r.mesh.kind[i] === "hem") hy.push(x[i * 3 + 1]); hy.sort((a, b) => a - b); const hemAt = hy[hy.length >> 1];
  const ratios = girths.map(([y, g]) => G.hungGirth(x, y, C.u) / g - 1), worst = Math.max(...ratios.map(Math.abs));   // (no width rounds: on this cut they overshot, chest +5%, hem tape +8%)
  ok("read: hung once to the read pattern, the hem lands on the cut's hem and the chest, hip and hem tapes match the cut's", Math.abs(hemAt - rd.m.hemY) < 0.02 * C.u && worst < 0.08,
    "hem " + hemAt.toFixed(3) + " (cut " + rd.m.hemY.toFixed(3) + "), chest " + (100 * ratios[0]).toFixed(1) + "%, hip " + (100 * ratios[1]).toFixed(1) + "%, hem tape " + (100 * ratios[2]).toFixed(1) + "%, " + r.fit.rounds.length + " rounds"); }

// 5. room to wear it: the neck opening passes the head with room, the armhole stays clear of the armpit (a cut that hugs
//    either, read back, is opened up), and a shoulder bare only because a pelt was cut off it still counts as covered
{ const L = G.bodyLandmarks(F, u, BP), H = L.H;
  const tp = [[0.068, 1.091], [0.1, 1.09], [0.13, 1.075], [0.16, 1.055], [0.2, 1.009], [0.24, 0.963]], LC = G.bodyLandmarks(C.F, C.u, C.BP);
  const m2 = { top: tp, sides: [[0.85, 0.19], [0.62, 0.21], [0.39, 0.24]],
    hemY: 0.39, armholeY: L.armpit - 0.01 * H, neckDepth: 0.01 };
  const r2 = G.dress(F, u, m2, { D, h: 0.007, secs: 1 / 60, yRef: 0.88 }), P2 = r2.coarse.P0, n2 = P2.length / 3, mA = L.mid(L.armpit);
  let b2; try { b2 = G.readTunic(F, u, BP, P2, []); } catch (e) { ok("read: a tight two-shoulder cut reads at all", false, e.message); }
  // (the neck point from the man's real cut, against his own neck)
  const np = rd ? rd.m.top[0][0] : 0;
  if (b2) ok("read: a cut hugging the neck and armpit is opened up (neck point >= neck + 2.5% of height, front drop >= 7%, armhole >= 7% below the armpit)",
    np >= LC.neckHalf + 0.025 * LC.H - 1e-6 && b2.m.neckDepth >= 0.07 * H - 1e-6 && b2.m.armholeY <= L.armpit - 0.07 * H + 1e-6,
    "the man's neck point " + np.toFixed(3) + " (neck half-width " + LC.neckHalf.toFixed(3) + "), front drop " + b2.m.neckDepth.toFixed(3) + ", armhole " + b2.m.armholeY.toFixed(3) + " (armpit " + L.armpit.toFixed(3) + ")");
  // the same tunic with its left shoulder cut away as a separate piece (a pelt lying there)
  const tun = [], pelt = []; for (let i = 0; i < n2; i++) { const x = P2[i * 3] - mA[0], y = P2[i * 3 + 1]; (x < -0.04 * u && y > L.armpit - 0.02 * H ? pelt : tun).push(P2[i * 3], P2[i * 3 + 1], P2[i * 3 + 2]); }
  let a3, b3; try { a3 = G.readTunic(F, u, BP, new Float32Array(tun), []); b3 = G.readTunic(F, u, BP, new Float32Array(tun), [new Float32Array(pelt)]); } catch (e) { ok("read: a tunic with a pelt cut off its shoulder reads at all", false, e.message); }
  if (a3 && b3) ok("read: a shoulder bare only because a pelt was cut off it counts as covered (two shoulders; one without the pelt)", a3.type.shoulders === "one" && b3.type.shoulders === "two" && b3.m.top.length === 6 && b3.m.top[5][0] > b3.m.top[0][0] + 0.05 * u,
    "without the pelt " + a3.type.shoulders + " shoulder, with it " + b3.type.shoulders + " (shoulder line to " + b3.m.top[5][0].toFixed(3) + ")"); }

// 6. tighter or looser on request: the waist is read, and at form-fitting chest, waist and hip come to body + 2%; the hem is left
if (rd) { const t = rd.readings.tapes || [], waist = t.find(q => q[3] === "waist"), hip = t.find(q => q[3] === "hip"), f1 = G.fitPattern(rd.m, rd.readings, 1), fm = G.fitPattern(rd.m, rd.readings, -1);
  const tight = f1.sides.map(([y, w], k) => { const q = t.find(z => Math.abs(z[0] - y) < 1e-6); return q && q[3] !== "hem" && k < f1.sides.length - 1 ? w * 4 / q[2] - 1 : null; }).filter(v => v !== null);
  const hasWaist = !!waist && f1.sides.some(s => Math.abs(s[0] - waist[0]) < 1e-6), hem1 = f1.sides[f1.sides.length - 1][1], hem0 = rd.m.sides[rd.m.sides.length - 1][1], hemT = hip ? hip[2] * 1.02 / 4 * 1.05 : 0;
  ok("read: form-fitting takes the chest, waist and hip to body + 2% (a belted cut gets its waist row back), brings the hem in to 1.05 x the fitted hip, and loose widens the chest",
    hasWaist && tight.length >= 3 && tight.every(v => Math.abs(v - 0.02) < 0.005) && hem0 > hemT * 1.02 && Math.abs(hem1 - hemT) < 0.002 && fm.sides[0][1] > rd.m.sides[0][1],
    "waist row " + (hasWaist ? waist[0].toFixed(3) : "missing") + ", form-fitting " + tight.map(v => "+" + (100 * v).toFixed(1) + "%").join(" ") + ", hem half " + hem0.toFixed(3) + " -> " + hem1.toFixed(3) + " (target " + hemT.toFixed(3) + "), loose chest " + (4 * fm.sides[0][1]).toFixed(3) + " vs cut " + (4 * rd.m.sides[0][1]).toFixed(3)); }

// 6b. a belted cut fitted gets no waist row (its belt draws the waist in; a row under the belt stretched the cloth): break waistrow
if (rd) { const t = rd.readings.tapes || [], waist = t.find(q => q[3] === "waist"), fb = G.fitPattern(rd.m, rd.readings, 1, { belted: true });
  const has = !!waist && fb.sides.some(s => Math.abs(s[0] - waist[0]) < 1e-6) && !rd.m.sides.some(s => Math.abs(s[0] - waist[0]) < 1e-6);
  ok("read: a belted cut drawn toward fitted gets no extra waist row (the belt draws the waist in)", !!waist && !has, "waist row " + (has ? "added" : "not added")); }

// 7. the scale sensor: the same cut on a figure 15% narrower and 6% taller than the body (the generator's own figure) reads
//    back as on the body itself once that figure is given (hem within 1.5 cm, widths within 4%)
if (rd) { const L0 = G.bodyLandmarks(C.F, C.u, C.BP), c = L0.mid(L0.armpit - 0.12 * L0.H), sq = P => { const Q = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { Q[i] = c[0] + (P[i] - c[0]) * 0.85; Q[i + 1] = L0.ly + (P[i + 1] - L0.ly) * 1.06; Q[i + 2] = c[1] + (P[i + 2] - c[1]) * 0.85; } return Q; };
  const SP = sq(C.BP), SF = new D.BodyField(SP, C.BT, 0.01 * C.u, 0.15 * C.u);
  let rs; try { rs = G.readTunic(C.F, C.u, C.BP, sq(tunic), gear.map(sq), { source: { P: SP, field: SF } }); } catch (e) { ok("read: a cut on a narrower, taller figure reads at all", false, e.message); }
  if (rs) { const we = rs.m.sides.map(([y, w]) => { const k = rd.m.sides.findIndex(q => Math.abs(q[0] - y) < 0.02 * C.u); return k < 0 ? 9 : w / rd.m.sides[k][1] - 1; }), worst = Math.max(...we.map(Math.abs));
    ok("read: the scale sensor carries a cut from a narrower, taller figure onto the body (hem within 1.5 cm, widths within 4%)", Math.abs(rs.m.hemY - rd.m.hemY) < 0.015 * C.u && worst < 0.04 && rs.m.sides.length === rd.m.sides.length,
      "hem " + rs.m.hemY.toFixed(3) + " (on the body itself " + rd.m.hemY.toFixed(3) + "), widths " + we.map(e => (e >= 0 ? "+" : "") + (100 * e).toFixed(1) + "%").join(" ") + ", width ratio found " + (rs.readings.scale ? rs.readings.scale.widthRatio.toFixed(3) : "none")); } }

console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " read check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " read checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
