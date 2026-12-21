// The band's outfit files for the game (tools/band_outfits.js; 20 Dec 2026): read back as the game reads them, each morph at
// full weight and mixed, skinned with its joint offsets.
//   node test/band_outfit_checks.js <bodies dir> <dressed dir>      (about 1 minute)
//     <bodies dir>: the final bodies (project files art/villager_week/body/thumb_port_2026-12-20), <dressed dir>: the cast
//     dressed by tools/band_dress_page.js (Tobb_tunic.glb, Mara_dress.glb, Hesk_robe.glb, Ena_tunic.glb)
//   BREAK=<name>: outfitnoskinback (targets not skinned back by the joint moves)   outfitnorefit (the garment not refitted)
//   outfitnames (the morphs named after the cast body, not the game's names)
//   refituntangle (GarmentCore.refitOnBody's untangling off)
"use strict";
const BREAK = process.env.BREAK || ""; process.env.DRAPE_BREAK = BREAK;
const fs = require("fs"), path = require("path"), os = require("os");
global.self = global.self || global; global.window = global.window || global;
const IO = require("../tools/glb_io.js"), BO = require("../tools/band_outfits.js"), D = require("../drape_core.js"), G = require("../garment_core.js");
const [dir, dressed] = process.argv.slice(2);
if (!dressed) { console.error("usage: node test/band_outfit_checks.js <bodies dir> <dressed dir>"); process.exit(2); }
let fails = 0; function ok(name, c, info) { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "outfit-"));
const CASES = [["adult", "Tobb_tunic", ["gen_03", "gen_07"]], ["adult_woman", "Mara_dress", ["gen_11", "gen_16"]], ["elder", "Hesk_robe", ["gen_02"]], ["child_11", "Ena_tunic", ["gen_21_child", "gen_01_soft", "gen_11_soft"]]];
const body = f => { const g = IO.read(f), sk = IO.skinOf(g); return { P: IO.meshes(g)[0].P, T: IO.meshes(g)[0].T, size: sk.bones[sk.index.get("head")].head[1] }; };
const res = [];
for (const [folder, stem, only] of CASES) {
  const out = path.join(tmp, folder + ".glb"); BO.build(dir, path.join(dressed, stem + ".glb"), folder, out, { only });
  const g = IO.read(out), sk = IO.skinOf(g), ms = IO.meshes(g), rep = JSON.parse(fs.readFileSync(out.replace(/\.glb$/, ".bodies.json"), "utf8")), mesh0 = g.J.meshes[ms[0].mesh];
  // each mesh's morph: its point moves; the joints' moves rebuilt from the local offsets, parents first
  const tg = ms.map(m => g.J.meshes[m.mesh].primitives[0].targets.map(t => IO.acc(g, t.POSITION)));
  const order = [], seen = new Set(), visit = j => { if (seen.has(j)) return; const p = sk.bones[j].parent; if (p >= 0) visit(p); seen.add(j); order.push(j); }; sk.bones.forEach((_, j) => visit(j));   // (parents first: the palm bones, 121-124, are the fingers' parents)
  const djOf = wts => { const dj = sk.bones.map(() => [0, 0, 0]);
    order.forEach(j => { const b = sk.bones[j]; if (b.parent < 0) return; const R = sk.bones[b.parent].R, o = [0, 0, 0];
      rep.morphs.forEach((mo, q) => { const f = mo.offsets[b.name]; if (f && wts[q]) for (let c = 0; c < 3; c++) o[c] += wts[q] * f[c]; });
      for (let c = 0; c < 3; c++) dj[j][c] = dj[b.parent][c] + R[0][c] * o[0] + R[1][c] * o[1] + R[2][c] * o[2]; }); return dj; };
  const posed = (mi, wts, dj) => { const m = ms[mi], n = m.P.length / 3, x = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const s = [0, 0, 0]; for (let c = 0; c < m.k; c++) { const w = m.w[i * m.k + c]; if (w) { const d = dj[m.idx[i * m.k + c]]; for (let a = 0; a < 3; a++) s[a] += w * d[a]; } }
      for (let a = 0; a < 3; a++) { let v = m.P[i * 3 + a] + s[a]; wts.forEach((w, q) => { if (w) v += w * tg[mi][q][i * 3 + a]; }); x[i * 3 + a] = v; } } return x; };
  const [baseName] = BO.FOLDERS[folder], base = body(path.join(dir, "glb", baseName + "_body.glb")), nb = base.P.length / 3;
  const bi = ms.findIndex(m => m.name === ms[0].name), ci = ms.findIndex(m => !/body/.test(m.name)), names = mesh0.extras.targetNames;
  const r = { folder, names, want: only, err: [], inside: [], mix: [] };
  rep.morphs.forEach((mo, q) => { const wts = names.map((_, k) => +(k === q)), dj = djOf(wts), xb = posed(bi, wts, dj), xc = posed(ci, wts, dj);
    const gen = body(path.join(dir, "generated", "glb", mo.from + ".glb")), src = body(path.join(dir, "glb", mo.source + "_body.glb")), sg = src.size / gen.size, kk = mo.scale * base.size / src.size;
    let e = 0; for (let i = 0; i < nb * 3; i++) e = Math.max(e, Math.abs(xb[i] - (base.P[i] + (gen.P[i] * sg - src.P[i]) * kk)));
    r.err.push(e); r.inside.push(new D.BodyField(xb.subarray(0, nb * 3), base.T, 0.01, 0.15).insideCount(xc, 0.001)); });
  for (let q = 0; q + 1 < names.length; q++) { const wts = names.map((_, k) => (k === q || k === q + 1) ? 0.5 : 0), dj = djOf(wts), xb = posed(bi, wts, dj), xc = posed(ci, wts, dj);
    r.mix.push(new D.BodyField(xb.subarray(0, nb * 3), base.T, 0.01, 0.15).insideCount(xc, 0.001)); }
  // (counted on the read-back cloth itself, not taken from the maker's report: how far each crossing edge has gone through)
  r.cross = names.map((_, q) => { const x = posed(ci, names.map((_, k) => +(k === q)), djOf(names.map((_, k) => +(k === q)))), L = []; G.selfCrossings(x, ms[ci].T, L); const v = i => [x[i * 3], x[i * 3 + 1], x[i * 3 + 2]], sub = (a, b) => a.map((w, k) => w - b[k]);
    return L.filter(h => { const A = v(h[5]), e = sub(v(h[6]), A), f = sub(v(h[7]), A), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, d = i => Math.abs(sub(v(i), A).reduce((s, w, k) => s + w * n[k], 0)) / l; return Math.min(d(h[3]), d(h[4])) > 0.001; }).length; });
  r.meshes = ms.map((m, i) => m.name + " " + tg[i].length); r.swing = fs.existsSync(out.replace(/\.glb$/, ".swing.json")); res.push(r);
}
const line = f => res.map(r => r.folder + ": " + f(r)).join(" | ");
ok("named: each file carries its folder's morphs by the game's names (gen_NN, gen_NN_soft, gen_21_child) on every piece, with the swing hand-off beside it (break outfitnames)",
  res.every(r => r.names.join() === r.want.join() && r.meshes.every(s => +s.split(" ").pop() === r.want.length) && r.swing), line(r => r.names.join(", ") + " on " + r.meshes.join(", ")));
ok("rebuilt: each body morph at full weight, skinned with its joint offsets, is the generated body at the game's size (within 0.5 mm) (break outfitnoskinback)",
  res.every(r => r.err.every(e => e < 0.0005)), line(r => r.err.map(e => (1000 * e).toFixed(2) + " mm").join(", ")));
ok("clothed: on each morph at full weight the garment is clear of that body (break outfitnorefit)", res.every(r => r.inside.every(v => v === 0)), line(r => "inside " + r.inside.join(", ")));
ok("mixed: two morphs half and half: the garment clear of the mixed body (break outfitnorefit)", res.every(r => r.mix.every(v => v === 0)), line(r => "inside " + r.mix.join(", ")));
ok("unfolded: on no morph does the garment go more than 1 mm through itself anywhere (break refituntangle)", res.every(r => r.cross.every(v => v === 0)), line(r => "folds " + r.cross.join(", ")));
fs.rmSync(tmp, { recursive: true, force: true });
console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
console.log(fails ? fails + " outfit check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all outfit checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fails ? 1 : 0);
