// The band's paint (cloth plan stage 6, painting; Joel 19 Dec 2026: "We need to make sure the villagers all get clothed in matching
// clothes too. Not 4 red with texture and the rest plain white not well fitted cloth"): every garment of the band painted from
// one swatch of Tobb's approved tunic paint (patterns/band_swatch.js, tools/make_band_swatch.py), in a dye of the palette.
//   node test/band_paint_checks.js   (about 3 minutes: the long robe made on the test man and on a child, the tunic on the man)
//   BREAK=<name> makes one part wrong on purpose; each must fail a check:
//   bandscale (the band drawn at the picture's scale, not the cloth's metres: too low on a big garment, too high on a small one)
//   bandseam (the back panel's band starts again at its own edge, so it breaks at the side seams)
//   dyepaint (the dye moves the band's light lines and the print too: they come out the dye's colour)
//   clothgrid (the cloth read once: its repeat shows as a grid of the same blotches on a big garment)
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js"), G = require("../garment_core.js"), X = require("./fit_fixtures.js"), PR = require("./png_read.js"), glb = require("./glb_read.js"), path = require("path");
global.window = global.window || {}; require("../patterns/long_robe.js"); const ROBE = window.MeshTailorPatterns.long_robe;
let fails = 0; function ok(name, c, info) { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const SW = PR.bandSwatch(path.join(__dirname, "..", "patterns", "band_swatch.js")), t0 = Date.now(), SZ = 1024;
const lumA = (d, o) => 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2];
// the garments: the long robe on the test man and on the test child (hem, neck and cuffs), Tobb's tunic on the man (hem, neck)
const made = {};
for (const who of ["man", "child"]) { const B = X.body(who); made["robe " + who] = { B, g: G.makeGarment({ D, u: B.u, body: { P: B.BP, T: B.BT }, pattern: Object.assign({ wearer: who }, ROBE), fine: 0, fit: 0.75 }) }; }
{ const B = X.body("man"), tm = f => path.join(__dirname, "..", "test_model", f), tb = glb(tm("tobb_body.js")).meshes[0], tp = glb(tm("tobb_pieces.js")).meshes;
  const hOf = P => { let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return hi - lo; }, s = hOf(B.BP) / hOf(tb.P), sc = P => P.map(v => v * s);
  made["tunic man"] = { B, g: G.makeGarment({ D, u: B.u, body: { P: B.BP, T: B.BT }, cut: sc(tp.find(m => m.name === "Tunic").P), from: { P: sc(tb.P), T: tb.T }, extras: [sc(tp.find(m => m.name === "Belt").P)], shoulders: "two", fine: 0, fit: 0.5 }) }; }
// each painted in red ochre (the cloth's own colour) and umber, at its body's size (Tobb 1.8 m)
const paint = (k, dye) => { const { B, g } = made[k], pk = G.packPanels(g.x, g.T, g.uv, g.side); return { pk, g, B, pic: G.bandPaint(g, pk, SW, { u: B.u, sz: SZ, dye: dye ? G.BAND_PALETTE[dye] : null, scale: B.H / (1.8 * B.u) }) }; };
const R = {}; for (const k in made) { R[k] = paint(k, null); R[k + " umber"] = paint(k, "umber"); }
// the pattern place (metres in the flat pattern) of a pixel, as bandPaint reads it, and back
const layout = g => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const uv = g.uv; for (let i = 0; i < uv.length; i += 2) { x0 = Math.min(x0, uv[i]); x1 = Math.max(x1, uv[i]); y0 = Math.min(y0, uv[i + 1]); y1 = Math.max(y1, uv[i + 1]); }
  const S = Math.max((x1 - x0) * 2.08, (y1 - y0) * 1.04); return { S, x0, y0, x1, toPx: (x, y, back) => [((x - x0) / S + 0.01 + (back ? 0.5 : 0)) * SZ, (1 - ((y - y0) / S + 0.01)) * SZ] }; };
// 1. no plain cloth: every garment's picture has the cloth's grain (spread of brightness over 3 inside the panels) and the
// cloth's colour (red ochre: the mean of its plain cloth within 12 of the swatch's in each channel)
{ const out = []; let good = true;
  for (const k of Object.keys(made)) { const { g, pic } = R[k], L = layout(g); let n = 0, s1 = 0, s2 = 0; const m = [0, 0, 0];
    for (let i = 0; i < g.uv.length; i += 2) { if (g.kind[i / 2] !== "") continue; const [px, py] = L.toPx(g.uv[i], g.uv[i + 1], g.side[i / 2] === -1), o = ((py | 0) * SZ + (px | 0)) * 4; const l = lumA(pic.data, o); n++; s1 += l; s2 += l * l; for (let c = 0; c < 3; c++) m[c] += pic.data[o + c]; }
    const sd = Math.sqrt(s2 / n - (s1 / n) ** 2), mm = m.map(v => v / n), dc = Math.max(...mm.map((v, c) => Math.abs(v - SW.clothMean[c])));
    if (!(sd > 3 && dc < 12)) good = false; out.push(k + ": spread " + sd.toFixed(1) + ", colour off by " + dc.toFixed(0)); }
  ok("painted: every garment (the robe, the tunic; man and child) wears the band's cloth with its grain and colour, none plain", good, out.join(" | ")); }
// 2. the band at the hem at its own size: the light lines of the band lie from the swatch's gap over the hem to its top (7 cm
// on Tobb, sized with the body), on the robe of the man and of the child (break bandscale)
{ const out = []; let good = true;
  for (const k of ["robe man", "robe child", "tunic man"]) { const { g, pic, B } = R[k], L = layout(g), sc = B.H / (1.8 * B.u), cx = 0; let hemY = Infinity;
    for (let i = 0; i < g.kind.length; i++) if (g.kind[i] === "hem" && g.side[i] !== -1) hemY = Math.min(hemY, g.uv[i * 2 + 1]);
    // the brightest rows over the hem along a 20 cm stretch of the back panel's middle: where the band's lines are
    const prof = []; for (let dy = 0; dy < 0.2 * B.u; dy += 0.002 * B.u) { let t = 0, c = 0; for (let dx = -0.1 * B.u; dx < 0.1 * B.u; dx += 0.003 * B.u) { const [px, py] = L.toPx(cx + dx, hemY + dy, true); t += lumA(pic.data, ((py | 0) * SZ + (px | 0)) * 4); c++; } prof.push([dy / B.u, t / c]); }
    const base = prof.slice(-20).reduce((a, q) => a + q[1], 0) / 20, lit = prof.filter(q => q[1] > base + 15), lo = lit.length ? Math.min(...lit.map(q => q[0])) : 0, hi = lit.length ? Math.max(...lit.map(q => q[0])) : 0;
    const want0 = SW.bandHemGap * sc, want1 = want0 + SW.band.h * SW.metresPerPixel * sc;
    if (!(lit.length && Math.abs(lo - want0) < 0.012 && Math.abs(hi - want1) < 0.012)) good = false;
    out.push(k + ": lines " + (100 * lo).toFixed(1) + "-" + (100 * hi).toFixed(1) + " cm over the hem (want " + (100 * want0).toFixed(1) + "-" + (100 * want1).toFixed(1) + ")"); }
  ok("band: the hem band's lines lie where the swatch has them, sized with the body (within 1.2 cm), on the man's and the child's robe and the tunic (break bandscale)", good, out.join(" | ")); }
// 3. the band runs on over the side seams: the front's and the back's band read the same along the seam (the panels share x)
{ const out = []; let good = true;
  for (const k of ["robe man", "tunic man"]) { const { g, pic, B } = R[k], L = layout(g); let hemY = Infinity, xr = -Infinity;
    for (let i = 0; i < g.kind.length; i++) if (g.kind[i] === "hem" && g.side[i] !== -1) { hemY = Math.min(hemY, g.uv[i * 2 + 1]); xr = Math.max(xr, g.uv[i * 2]); }
    let d = 0, n = 0; for (let dy = 0; dy < 0.12 * B.u; dy += 0.002 * B.u) for (const sd of [1, -1]) { const x = sd * (xr - 0.004 * B.u), a = L.toPx(x, hemY + dy, false), b = L.toPx(x, hemY + dy, true);
      d += Math.abs(lumA(pic.data, ((a[1] | 0) * SZ + (a[0] | 0)) * 4) - lumA(pic.data, ((b[1] | 0) * SZ + (b[0] | 0)) * 4)); n++; }
    if (!(d / n < 6)) good = false; out.push(k + ": front against back at the seam " + (d / n).toFixed(1)); }
  ok("seams: the band and the cloth meet across both side seams (front and back within 6 of each other in brightness; break bandseam)", good, out.join(" | ")); }
// 4. the dye moves the cloth and not the paint on it: the umber cloth's mean near umber's (within 14), the band's light lines
// keep their own light colour (their brightest tenth as bright as in red ochre, within 12%; break dyepaint)
{ const out = []; let good = true;
  for (const k of ["robe man", "tunic man"]) { const a = R[k], b = R[k + " umber"], g = a.g, L = layout(g); const m = [0, 0, 0]; let n = 0;
    for (let i = 0; i < g.uv.length; i += 2) { if (g.kind[i / 2] !== "") continue; const [px, py] = L.toPx(g.uv[i], g.uv[i + 1], g.side[i / 2] === -1), o = ((py | 0) * SZ + (px | 0)) * 4; for (let c = 0; c < 3; c++) m[c] += b.pic.data[o + c]; n++; }
    const dc = Math.max(...m.map((v, c) => Math.abs(v / n - G.BAND_PALETTE.umber[c])));
    // (the lines: the red ochre picture's brightest 1% of pixels; their colour in the umber picture at the same pixels)
    const ls = []; for (let o = 0; o < a.pic.data.length; o += 4 * 7) ls.push([lumA(a.pic.data, o), o]); ls.sort((x, y) => y[0] - x[0]); const tops = ls.slice(0, Math.floor(ls.length * 0.01));
    const col = pic => [0, 1, 2].map(c => tops.reduce((t, q) => t + pic.data[q[1] + c], 0) / tops.length), ca = col(a.pic), cb = col(b.pic), dl = Math.max(...ca.map((v, c) => Math.abs(v - cb[c])));
    if (!(dc < 14 && dl < 12)) good = false; out.push(k + ": umber off by " + dc.toFixed(0) + ", the lines' colour moved by " + dl.toFixed(0)); }
  ok("dye: umber moves the cloth to umber and leaves the band's light lines light (break dyepaint)", good, out.join(" | ")); }
// 5. no grid: on the man's robe the cloth's brightness one swatch repeat apart (across and down) is no closer than any other
// shift (its correlation at the repeat under 0.6; read once it is near 1; break clothgrid)
{ const { g, pic, B } = R["robe man"], L = layout(g), p = SW.metresPerPixel * (B.H / (1.8 * B.u)) * B.u, cy = 0.55 * B.H + (L.y0 || 0);
  const at = (x, y) => { const [px, py] = L.toPx(x, y, true); return lumA(pic.data, ((py | 0) * SZ + (px | 0)) * 4); };
  const corr = (dx, dy) => { const A = [], Bv = []; for (let x = -0.15 * B.u; x < 0.15 * B.u; x += 0.004 * B.u) for (let y = cy - 0.2 * B.u; y < cy + 0.2 * B.u; y += 0.004 * B.u) { A.push(at(x, y)); Bv.push(at(x + dx, y + dy)); }
    const ma = A.reduce((s, v) => s + v, 0) / A.length, mb = Bv.reduce((s, v) => s + v, 0) / Bv.length; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < A.length; i++) { sab += (A[i] - ma) * (Bv[i] - mb); saa += (A[i] - ma) ** 2; sbb += (Bv[i] - mb) ** 2; } return sab / Math.sqrt(saa * sbb); };
  const cw = corr(SW.cloth.w * p, 0), ch = corr(0, -SW.cloth.h * p);
  ok("nogrid: the cloth's repeat does not show on the man's robe (brightness one repeat across and one down correlates under 0.6; break clothgrid)", cw < 0.6 && ch < 0.6, "across " + cw.toFixed(2) + ", down " + ch.toFixed(2)); }
console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
console.log(fails ? fails + " band paint check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all band paint checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fails ? 1 : 0);
