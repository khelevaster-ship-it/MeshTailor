// Stage 6 checks (full tier, a few minutes): the new garment finished with the owner's own paint and gear.
//   node test/garment_finish_checks.js        BREAK=<name>: packscale nopaint paintslow nearfar hemloose gearall belttight beltout boottight gearout waistrow mirror (each must fail its check)
// The man's and the woman's cuts made anew on their own bodies (quick cloth), then finished with the painted garment and gear in fixtures/.
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const path = require("path"), fs = require("fs"), A = path.join(__dirname, ".."), D = require(A + "/drape_core.js"), G = require(A + "/garment_core.js");
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
let pass = 0, fail = 0; function ok(name, c, info) { if (c) pass++; else fail++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const t0 = Date.now(), ONLY = process.env.FIG ? [process.env.FIG] : ["man", "woman"];
for (const fig of ONLY) {
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", fig + "_cut.json"))), pc = n => j.pieces.find(p => p.name === n), b = pc("body");
  const body = { P: dec(b.P, Float32Array), T: dec(b.T, Uint32Array) }, pg = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", fig + "_paint_gear.json")));
  const g = G.makeGarment({ D, u: 1, body, cut: dec(pc("Tunic").P, Float32Array), extras: j.pieces.filter(p => /Belt|Pelt|Strap/.test(p.name)).map(p => dec(p.P, Float32Array)), shoulders: "two", fit: fig === "woman" ? 0.6 : 0, fine: 0 });
  ok(fig + " stretch: the new garment" + (fig === "woman" ? ", fitted 60% (the woman's tighter)," : "") + " stretches under 5% at the 95th percentile", g.report.strain95 < 0.05 && g.report.cross === 0 && g.report.inside === 0, (100 * g.report.strain95).toFixed(1) + "% stretch, " + g.report.cross + " through itself, " + g.report.inside + " inside");
  // skirttaper: fitted, the woman's skirt narrows below the hip (27 Nov "the dress needs to be a bit tighter"), not a column hung off the hip
  if (fig === "woman") { const sd = g.pattern.sides, hem = sd[sd.length - 1][1], hp = sd[sd.length - 2][1];
    ok("woman skirttaper: fitted, the hem is cut within 3% of the hip row (the skirt comes in toward the legs; a column hung off the hip is 8-9% wider)", hem < hp * 1.03, "hem " + (400 * hem).toFixed(1) + " cm round, hip row " + (400 * hp).toFixed(1) + " cm"); }
  const im = pg.paint.img, paint = { P: dec(pg.paint.P, Float32Array), T: dec(pg.paint.T, Uint32Array), UV: dec(pg.paint.UV, Float32Array), img: { w: im.w, h: im.h, ch: 3, data: Buffer.from(im.rgb, "base64") } };
  // BREAK=mirror reads the gear the wrong way round in x, as the 27 Nov prep did (the man's pelt, knife and boots on the wrong side): sides must fail
  const flipX = P => { if (BREAK === "mirror") for (let i = 0; i < P.length; i += 3) P[i] = -P[i]; return P; };
  const gp = k => pg.gear.filter(q => q.kind === k).map(q => ({ name: q.name, P: flipX(dec(q.P, Float32Array)), T: dec(q.T, Uint32Array), rigid: q.rigid }));
  const belts = gp("belt"), boots = gp("boot"), gear = gp("gear");
  const tf = Date.now(), r = G.finishGarment({ D, u: 1, g, body, paint, belts: belts.map(q => q.P), boots: boots.map(q => q.P), gear: gear.map(q => ({ P: q.P, T: q.T, rigid: q.rigid })), sz: 1024 });
  // paintspeed: the finishing (paint carried at 2048 px, belts, boots, gear) takes seconds, not half a minute (was 30 s; 27 Nov: 10 minutes for one garment)
  const finSecs = (Date.now() - tf) / 1000; ok(fig + " paintspeed: finishing the new garment (your paint at 2048 px, belts, boots, gear) takes under 12 s", finSecs < 12, finSecs.toFixed(1) + " s");
  // wearer: elders and children wear the belt and boots only, no other gear (27 Nov: "the child gets no gear", "the elder gets only a belt", "everyone gets boots")
  for (const who of ["elder", "child"]) { const rw = G.finishGarment({ D, u: 1, g, body, paint: null, belts: belts.map(q => q.P), boots: boots.map(q => q.P), gear: gear.map(q => ({ P: q.P, T: q.T, rigid: q.rigid })), sz: 256, wearer: who });
    ok(fig + " wearer: worn by " + (who === "elder" ? "an elder" : "a child") + ", the belt and boots go on and the other gear is left off", rw.belts.every(Boolean) && rw.boots.every(Boolean) && rw.belts.length && rw.boots.length && rw.gear.every(q => q === null),
      rw.belts.length + " belt(s), " + rw.boots.length + " boots, gear worn " + rw.gear.filter(Boolean).length + " of " + rw.gear.length); }
  // sides: every piece stays on the side of the body it has in the owner's own file (the man's pelt, knife and boots came out mirrored, 28 Nov: "the gear is mirrored")
  { const all = [[belts, r.belts], [boots, r.boots], [gear, r.gear]], wrong = [];
    for (const [src, out] of all) src.forEach((q, k) => { const sd = (pg.gear.find(x => x.name === q.name) || {}).side; if (!sd || !out[k]) return; let mx = 0; for (let i = 0; i < out[k].length; i += 3) mx += out[k][i]; if (Math.sign(mx) !== sd) wrong.push(q.name); });
    ok(fig + " sides: every piece stays on its side of the body as in the owner's own file", wrong.length === 0, wrong.length ? "on the wrong side: " + wrong.join(", ") : "all on their own side"); }
  // packscale: front and back panels in their own halves of the picture, at one scale (picture length per metre of cloth)
  const pk = r.pack, scl = [[], []]; let mixed = 0;
  for (let f = 0; f < pk.T.length / 3; f++) { const a = pk.T[f * 3], c = pk.T[f * 3 + 1], ux = [pk.U[a * 2], pk.U[c * 2]], half = ux.map(v => v >= 0.5 ? 1 : 0); if (half[0] !== half[1]) { mixed++; continue; }
    const dU = Math.hypot(pk.U[a * 2] - pk.U[c * 2], pk.U[a * 2 + 1] - pk.U[c * 2 + 1]), dX = Math.hypot(pk.P[a * 3] - pk.P[c * 3], pk.P[a * 3 + 1] - pk.P[c * 3 + 1], pk.P[a * 3 + 2] - pk.P[c * 3 + 2]); if (dX > 1e-5) scl[half[0]].push(dU / dX); }
  const med = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; }, s0 = med(scl[0]), s1 = med(scl[1]);
  ok(fig + " packscale: front and back panels laid apart in one picture at one scale", mixed === 0 && Math.abs(s1 / s0 - 1) < 0.03, "faces across the halves " + mixed + ", scale back/front " + (s1 / s0).toFixed(3));
  // paint: the picture is the owner's own (textured, not one flat colour), carried from his garment hung on the same body
  const px = r.picture.data, lum = []; for (let o = 0; o < px.length; o += 16) lum.push(0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2]);
  const m = med(lum.slice()), sd = Math.sqrt(lum.reduce((a, v) => a + (v - m) * (v - m), 0) / lum.length);
  const sl = []; for (let o = 0; o < im.w * im.h * 3; o += 3 * 7) { const d = paint.img.data; sl.push(0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]); } const ms = med(sl);
  ok(fig + " paint: the new garment wears the painted garment's picture (textured, its brightness, the two garments within 8 cm at the 95th percentile)", sd > 8 && Math.abs(m - ms) < 35 && r.picture.d95 < 0.08,
    "spread " + sd.toFixed(1) + ", middle " + m.toFixed(0) + " (painted garment " + ms.toFixed(0) + "), apart " + (100 * r.picture.d95).toFixed(1) + " cm at the 95th percentile");
  const grid = G.triGrid(g.x, g.T, 0.03), F = new D.BodyField(body.P, body.T, 0.01, 0.15), sm = [0, 0, 0, 0];
  // how many of a piece's points near the cloth are sunk into it more than `tol` (nearest cloth point, its side away from the body)
  const sunkIn = (Q, tol) => { let sunk = 0, n = 0;
    for (let i = 0; i < Q.length / 3; i++) { const h = grid.nearest(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2], 1); if (!h || h[3] > 0.02) continue; n++;
      const t = h[0], a = g.T[t * 3], bb = g.T[t * 3 + 1], c = g.T[t * 3 + 2], X = g.x, w0 = 1 - h[1] - h[2];
      const e1 = [X[bb * 3] - X[a * 3], X[bb * 3 + 1] - X[a * 3 + 1], X[bb * 3 + 2] - X[a * 3 + 2]], e2 = [X[c * 3] - X[a * 3], X[c * 3 + 1] - X[a * 3 + 1], X[c * 3 + 2] - X[a * 3 + 2]];
      let nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...nn) || 1; nn = nn.map(v => v / l);
      const qp = [0, 1, 2].map(cc => w0 * X[a * 3 + cc] + h[1] * X[bb * 3 + cc] + h[2] * X[c * 3 + cc]); F.sample(qp[0], qp[1], qp[2], sm); if (nn[0] * sm[1] + nn[1] * sm[2] + nn[2] * sm[3] < 0) nn = nn.map(v => -v);
      const ht = (Q[i * 3] - qp[0]) * nn[0] + (Q[i * 3 + 1] - qp[1]) * nn[1] + (Q[i * 3 + 2] - qp[2]) * nn[2]; if (ht < -tol) sunk++; }
    return { sunk, n }; };
  // beltfit: each belt lies on the cloth, 0.5 to 2.5 mm off it at the middle, almost nowhere inside
  for (let k = 0; k < belts.length; k++) { const Bt = r.belts[k]; let lo = Infinity, hi = -Infinity; for (let i = 1; i < Bt.length; i += 3) { lo = Math.min(lo, Bt[i]); hi = Math.max(hi, Bt[i]); }
    const Sx = []; for (let i = 0; i < g.x.length; i += 3) if (g.x[i + 1] > lo - 0.006 && g.x[i + 1] < hi + 0.006) Sx.push(g.x[i], g.x[i + 1], g.x[i + 2]);
    const q = G.ringGap(Bt, new Float32Array(Sx), 0.006, 64), sk = sunkIn(Bt, 0.001);
    ok(fig + " beltfit: the belt is drawn tight onto the new cloth at its belt band (gap 0.5-2.5 mm at the middle, no more than 2% of it sunk over 1 mm)", q.p50 > 0.0005 && q.p50 < 0.0025 && sk.sunk <= 0.02 * sk.n,
      "gap " + (1000 * q.p50).toFixed(1) + " mm (90%: " + (1000 * q.p90).toFixed(1) + "), sunk " + sk.sunk + " of " + sk.n + ", band " + (g.belt ? g.belt.map(v => v.toFixed(3)).join("-") : "none")); }
  // bootfit: from the ankle up each boot hugs its leg (gap under 4 mm at the middle, under 7 mm at the 90th percentile)
  for (let k = 0; k < boots.length; k++) { const Bt = r.boots[k]; let mx = 0, top = -Infinity; for (let i = 0; i < Bt.length; i += 3) { mx += Bt[i]; top = Math.max(top, Bt[i + 1]); } const sd2 = Math.sign(mx);
    const H = Math.max(...Array.from({ length: body.P.length / 3 }, (_, i) => body.P[i * 3 + 1])), up = [], leg = [];
    for (let i = 0; i < Bt.length; i += 3) if (Bt[i + 1] > 0.07 * H) up.push(Bt[i], Bt[i + 1], Bt[i + 2]);
    for (let i = 0; i < body.P.length; i += 3) if (Math.sign(body.P[i]) === sd2 && body.P[i + 1] > 0.065 * H && body.P[i + 1] < top) leg.push(body.P[i], body.P[i + 1], body.P[i + 2]);
    const q = G.ringGap(new Float32Array(up), new Float32Array(leg), 0.012, 32);
    ok(fig + " bootfit: " + boots[k].name + " hugs the leg from the ankle up (middle gap under 4 mm, 90% under 7 mm)", q.p50 < 0.004 && q.p90 < 0.007, "gap " + (1000 * q.p50).toFixed(1) + " mm, 90%: " + (1000 * q.p90).toFixed(1) + " mm"); }
  // gearout: the gear is kept outside the new cloth (no more than 2% of a piece's points sunk more than 1 mm into it)
  for (let k = 0; k < gear.length; k++) { const Q = r.gear[k], { sunk, n } = sunkIn(Q, 0.001);
    ok(fig + " gearout: the " + gear[k].name + " sits outside the new cloth (no more than 2% of its points sunk over 1 mm)", n === 0 || sunk / n <= 0.02, sunk + " of " + n + " near points sunk"); }
}
console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
console.log(fail ? fail + " finish check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " finish checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
