// The home band's outfits for the game (Joel 19 Dec 2026: "every villager in matching, fitted, finished clothes", "Not 4 red
// with texture and the rest plain white"; "All red ochre", no handprint, 20 Dec): one dressed file per body folder and outfit,
// the folder's cast body dressed once in the page (tools/band_dress_page.js), every generated body of the folder's kind added
// as a morph target on the body AND on the garment, the garment carried onto each body by GarmentCore.refitOnBody (the same
// cloth, the same paint, only its points move).
//
//   node tools/band_outfits.js <bodies dir> <dressed.glb> <folder> <out.glb>
//     <bodies dir>: the final bodies (project files art/villager_week/body/thumb_port_2026-12-20: glb/<Name>_body.glb,
//                   generated/glb/gen_NN.glb), <dressed.glb>: the folder's cast body dressed by the page (its .swing.json beside
//                   it is copied), <folder>: adult | adult_woman | elder | child_11 | child_06
//   writes <out.glb> (+ .swing.json, + .bodies.json: each morph's joint offsets and its fit report)
//
// The morph maths is the game's (god-game Tools/Scripts/villager40b_build.py morph_for, 40b/40c): the generated body scaled to
// its source cast body by the head joint's height, its change from that body (times the morph's scale) scaled to the base,
// and the result skinned back into the base's bind by the joint moves, so that base + mix of morphs, skinned with the mix of
// joint offsets, is the generated body (or the mix). The garment: refitted from the base body onto that target body, then
// skinned back by the same joint moves with its own weights. Its swing bones (slots 125-154) move with the cloth they carry
// (the weighted mean of their points' moves); every other bone as the body's joints.
"use strict";
const fs = require("fs"), path = require("path"), IO = require("./glb_io.js");
global.self = global.self || global; global.window = global.window || global;
const D = require("../drape_core.js"), G = require("../garment_core.js"), BRK = process.env.DRAPE_BREAK || "";
// breaks (test/band_outfit_checks.js): outfitnoskinback (the targets not skinned back by the joint moves: the joints' move
// counted twice), outfitnorefit (the garment left where it was made: no morph of its own),
// outfitnames (the morphs named after the cast body)

// the folders (40b folder_pools): base cast body, morphs (name, generated file, source cast body, scale of the change)
const MEN = Array.from({ length: 10 }, (_, i) => "gen_" + String(i + 1).padStart(2, "0")), WOMEN = Array.from({ length: 10 }, (_, i) => "gen_" + String(i + 11).padStart(2, "0"));
const CHILD_SOFT = 0.35, CHILD = [["gen_21_child", "gen_21_child", "Ena", 1]].concat(MEN.slice(0, 5).map(n => [n + "_soft", n, "Tobb", CHILD_SOFT]), WOMEN.slice(0, 5).map(n => [n + "_soft", n, "Mara", CHILD_SOFT]));
const FOLDERS = { adult: ["Tobb", MEN.map(n => [n, n, "Tobb", 1])], adult_woman: ["Mara", WOMEN.map(n => [n, n, "Mara", 1])],
  elder: ["Hesk", MEN.map(n => [n, n, "Tobb", 1])], child_11: ["Ena", CHILD], child_06: ["Ena", CHILD] };
const SWING = [125, 155];   // (the swing slots, SKELETON.md "Swing and hair slots")

function loadBody(file) { const g = IO.read(file), sk = IO.skinOf(g, 0), m = IO.meshes(g)[0];
  return { file, P: m.P, T: m.T, sk, size: sk.bones[sk.index.get("head")].head[1] }; }

function normals(P, T) { const N = new Float64Array(P.length);
  for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const v of [a, b, c]) { N[v] += nx; N[v + 1] += ny; N[v + 2] += nz; } }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N; }

// the dressed body's extra hand-detail points (BodyCore.addHandDetail: each at the middle of one old edge): their two ends
function detailPairs(P, n0, T0) { const pairs = [], cs = 1e-4, key = (i, j, k) => i + "," + j + "," + k, cell = new Map(), seen = new Set();
  for (let t = 0; t < T0.length; t += 3) for (let e = 0; e < 3; e++) { const a = Math.min(T0[t + e], T0[t + (e + 1) % 3]), b = Math.max(T0[t + e], T0[t + (e + 1) % 3]); if (seen.has(a * 65536 + b)) continue; seen.add(a * 65536 + b);
    const m = [0, 1, 2].map(c => (P[a * 3 + c] + P[b * 3 + c]) / 2), k = key(...m.map(v => Math.floor(v / cs))); let l = cell.get(k); if (!l) cell.set(k, l = []); l.push([a, b, m]); }
  for (let i = n0; i < P.length / 3; i++) { const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], c0 = p.map(v => Math.floor(v / cs)); let best = null, bd = 2e-5;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const [a, b, m] of cell.get(key(c0[0] + x, c0[1] + y, c0[2] + z)) || []) { const d = Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]); if (d < bd) { bd = d; best = [a, b]; } }
    if (!best) throw new Error("hand detail point " + i + " is on no edge of the base body"); pairs.push(best); }
  return pairs; }

function build(bodiesDir, dressedFile, folder, outFile, opt) {
  opt = opt || {}; const [baseName, morphs0] = FOLDERS[folder]; if (!baseName) throw new Error("no folder " + folder);
  const morphs = opt.only ? morphs0.filter(m => opt.only.includes(m[0])) : morphs0;
  const cast = {}, castOf = n => cast[n] || (cast[n] = loadBody(path.join(bodiesDir, "glb", n + "_body.glb"))), genOf = n => loadBody(path.join(bodiesDir, "generated", "glb", n + ".glb"));
  const base = castOf(baseName), g = IO.read(dressedFile), sk = IO.skinOf(g, 0), ms = IO.meshes(g), nb = base.P.length / 3, nj = sk.bones.length;
  if (nj !== base.sk.bones.length || sk.bones.some((b, j) => b.name !== base.sk.bones[j].name)) throw new Error("the dressed file's skeleton is not the base body's");
  const wt = sk.bones.map(b => b.head);
  // which meshes are the body (and its covered part: the same points), which are cloth
  const isBody = m => m.P.length / 3 >= nb && m.P.slice(0, nb * 3).every((v, i) => Math.abs(v - base.P[i]) < 2e-5);
  const bodyMs = ms.filter(isBody), cloth = ms.filter(m => !isBody(m));
  if (!bodyMs.length) throw new Error("no body in the dressed file matching " + baseName);
  const pairs = detailPairs(bodyMs[0].P, nb, base.T), FA = new D.BodyField(base.P, base.T, 0.01, 0.15);
  const targets = new Map(ms.map(m => [m.node, []])), names = [], report = { folder, base: baseName, dressed: path.basename(dressedFile), morphs: [] };
  for (const [name, genName, srcName, sc] of morphs) {
    const t0 = Date.now(), gen = genOf(genName), src = castOf(srcName), sGen = src.size / gen.size, sBase = base.size / src.size, k = sc * sBase;
    if (gen.P.length !== base.P.length) throw new Error(genName + ": not the base mesh");
    const tgt = new Float32Array(nb * 3); for (let i = 0; i < nb * 3; i++) tgt[i] = base.P[i] + (gen.P[i] * sGen - src.P[i]) * k;
    const dj = sk.bones.map((b, j) => { const gj = gen.sk.bones[gen.sk.index.get(b.name)].head, sj = src.sk.bones[src.sk.index.get(b.name)].head; return [0, 1, 2].map(c => (gj[c] * sGen - sj[c]) * k); });
    const FB = new D.BodyField(tgt, base.T, 0.01, 0.15), fits = {}, xt = new Map();
    // the cloth first: refitted, and its swing bones moved with it
    for (const m of cloth) { const r = BRK === "outfitnorefit" ? { x: Float32Array.from(m.P), report: { inside: -1, near: -1, cross: -1, stretch: { p01: 0, p99: 0 } } } : G.refitOnBody({ D, u: 1, x: m.P, T: m.T, from: { P: base.P, T: base.T }, to: { P: tgt, T: base.T }, fieldFrom: FA, fieldTo: FB });
      fits[m.name] = r.report; xt.set(m.node, r.x);
      const sw = new Map(); for (let i = 0; i < m.P.length / 3; i++) for (let c = 0; c < m.k; c++) { const b = m.idx[i * m.k + c], w = m.w[i * m.k + c]; if (w <= 0 || b < SWING[0] || b >= SWING[1]) continue;
        const s = sw.get(b) || [0, 0, 0, 0]; for (let a = 0; a < 3; a++) s[a] += w * (r.x[i * 3 + a] - m.P[i * 3 + a]); s[3] += w; sw.set(b, s); }
      for (const [b, s] of sw) dj[b] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; }
    for (const m of bodyMs) { const n = m.P.length / 3, x = new Float32Array(n * 3); x.set(tgt);
      pairs.forEach(([a, b], q) => { for (let c = 0; c < 3; c++) x[(nb + q) * 3 + c] = (tgt[a * 3 + c] + tgt[b * 3 + c]) / 2; }); xt.set(m.node, x); }
    // skinned back into the base's bind: the point the mesh holds is its target less its weighted joint moves
    for (const m of ms) { const x = xt.get(m.node), n = m.P.length / 3, dp = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const s = [0, 0, 0]; for (let c = 0; c < m.k; c++) { const w = m.w[i * m.k + c]; if (w) { const d = dj[m.idx[i * m.k + c]]; s[0] += w * d[0]; s[1] += w * d[1]; s[2] += w * d[2]; } }
        if (BRK === "outfitnoskinback") s[0] = s[1] = s[2] = 0;
        for (let a = 0; a < 3; a++) dp[i * 3 + a] = x[i * 3 + a] - s[a] - m.P[i * 3 + a]; }
      const N0 = normals(m.P, m.T), N1 = normals(x, m.T), dn = new Float32Array(n * 3); for (let i = 0; i < dn.length; i++) dn[i] = N1[i] - N0[i];
      targets.get(m.node).push({ dp, dn }); }
    // the joint offsets: each bone's local place in its parent's rest frame, target less base
    const off = {}; sk.bones.forEach((b, j) => { if (b.parent < 0) return; const p = b.parent, R = sk.bones[p].R, d = [0, 1, 2].map(c => dj[j][c] - dj[p][c]);
      const o = R.map(col => col[0] * d[0] + col[1] * d[1] + col[2] * d[2]); if (Math.hypot(...o) > 1e-7) off[b.name] = o.map(v => +v.toFixed(6)); });
    names.push(name); report.morphs.push({ name, from: genName, source: srcName, scale: sc, sizeGen: +sGen.toFixed(5), sizeBase: +sBase.toFixed(5), fit: fits, offsets: off });
    if (opt.log) opt.log(name + " (" + ((Date.now() - t0) / 1000).toFixed(0) + " s): " + Object.entries(fits).map(([k2, r]) => k2 + " inside " + r.inside + ", nearer " + r.near + ", folded " + r.cross + " (grazes under 1 mm: " + r.graze + "), stretch " + (100 * r.stretch.p01).toFixed(0) + "% to +" + (100 * r.stretch.p99).toFixed(0) + "%").join("; "));
  }
  // the targets into the file (meshes with the same points share them)
  const done = new Map();
  for (const m of ms) { const mesh = g.J.meshes[m.mesh], key = m.P.length + ":" + (bodyMs.includes(m) ? "body" : m.node);
    let acc = done.get(key); if (!acc) { acc = targets.get(m.node).map(t => ({ POSITION: IO.addFloat(g, t.dp, "VEC3", true), NORMAL: IO.addFloat(g, t.dn, "VEC3", false) })); done.set(key, acc); }
    for (const pr of mesh.primitives) pr.targets = acc; mesh.weights = names.map(() => 0); mesh.extras = Object.assign({}, mesh.extras, { targetNames: BRK === "outfitnames" ? names.map(n => baseName + "_" + n) : names }); }
  g.J.asset = Object.assign({}, g.J.asset, { extras: Object.assign({}, (g.J.asset || {}).extras, { bandOutfit: { folder, base: baseName, morphs: names } }) });
  IO.write(g, outFile);
  const sw = dressedFile.replace(/\.glb$/, ".swing.json"); if (fs.existsSync(sw)) fs.copyFileSync(sw, outFile.replace(/\.glb$/, ".swing.json"));
  fs.writeFileSync(outFile.replace(/\.glb$/, ".bodies.json"), JSON.stringify(report, null, 1));
  return report;
}

module.exports = { build, FOLDERS, CHILD_SOFT };
if (require.main === module) {
  const [dir, dressed, folder, out] = process.argv.slice(2), only = process.env.ONLY ? process.env.ONLY.split(",") : null;
  if (!out) { console.error("usage: node tools/band_outfits.js <bodies dir> <dressed.glb> <folder> <out.glb>"); process.exit(2); }
  build(dir, dressed, folder, out, { only, log: s => console.log(s) }); console.log("wrote " + out);
}
