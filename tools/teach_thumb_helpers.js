#!/usr/bin/env node
// Teaches the four hand helpers (h_thenar_l/r, h_thumbweb_l/r: BodyCore.THUMB_HELPERS) their rule tables, on the
// skeleton's own body, for the skeleton's helper rule (SKELETON.md "Helper bones"; driver thumb_01 against hand).
// What they should do: shift by THUMB_HELPERS.pad (the pad, out of the palm) and .fold (the fold, into the palm) times
// the share s, how far thumb_02 has moved toward the palm over THUMB_HELPERS.span (0 to 1). The thumb's base is turned
// through a grid of turns (toward the palm and back, sideways, about its own length), s measured for each, and the
// twelve numbers of the rule fitted to s (least squares with a small ridge). Turns are left at none.
// Turns taught: toward the palm -20 to 70 degrees (pulled back behind the palm to across it), sideways -20 to 40,
// about its own length -20 to 20, every 10. Measured (19 Dec 2026, man): rest 0, across 30 deg 8 mm, across 60 16 mm,
// spread 2 mm, pulled back 20 deg -2 mm (taught from 0 only, pulled back sank the pad 6.5 mm).
// Two copies: one in the tool's own frame (glTF, Y up) written into body_core.js (THUMB_HELPERS.tables), one in the
// game's frame (Z up, front +x, left +y) written into skeleton_rules.json "hand_helpers" (the same format as "helpers",
// with each helper's rest matrix, since it is not among the file's 121 bones).
//   node tools/teach_thumb_helpers.js          prints the fit
//   node tools/teach_thumb_helpers.js --write  writes both copies
//   node tools/teach_thumb_helpers.js --check  exits 1 if either written copy differs from a fresh teaching
"use strict";
const fs = require("fs"), path = require("path"), DIR = path.join(__dirname, "..");
global.window = global; global.THREE = require(path.join(DIR, "vendor/three.min.js"));
const ff = require(path.join(DIR, "vendor/fflate.min.js")); global.fflate = ff.unzlibSync ? ff : window.fflate;
require(path.join(DIR, "body_shapes.js")); require(path.join(DIR, "game_skeleton.js"));
const BC = require(path.join(DIR, "body_core.js")), H = BC.THUMB_HELPERS;

// the tool's frame (x left, y up, z front) to the game's (x front, y left, z up)
const toGame = v => [v[2], v[0], v[1]], Cg = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
const mat3mul = (A, B) => A.map(r => [0, 1, 2].map(c => r[0] * B[0][c] + r[1] * B[1][c] + r[2] * B[2][c]));
const tr = A => [0, 1, 2].map(r => [0, 1, 2].map(c => A[c][r]));
const axisAngle = (u, a) => { const [x, y, z] = u, c = Math.cos(a), s = Math.sin(a), C = 1 - c; return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]; };
const feats = R => { const x = [R[0][0] - 1, R[1][0], R[2][0], R[0][1], R[1][1] - 1, R[2][1]]; return x.concat(x.map(v => v * v)); };
const r6 = v => +v.toPrecision(6);

function teach() {
  const K = BC.loadSkeleton(), f = BC.fitSkeleton(K.P), body = f;
  const at = new Map(body.bones.map((b, i) => [b.name, i])), out = { tool: {}, game: [], fit: {} };
  // the body's height (its skin's top to bottom) for tscale, as the game measures it
  let lo = Infinity, hi = -Infinity; for (let i = 1; i < K.P.length; i += 3) { lo = Math.min(lo, K.P[i]); hi = Math.max(hi, K.P[i]); }
  const rules = JSON.parse(fs.readFileSync(path.join(DIR, "skeleton_rules.json"), "utf8")), tscale = rules.tscale * (hi - lo) / rules.reference_height_m;
  for (const s of ["l", "r"]) {
    const pl = BC.thumbHelperPlaces(body.bones, s, K.P, body.idx, body.w, f.k), d = pl.mcp.map((v, i) => v - pl.cmc[i]);
    const a = d.map(v => v / Math.hypot(...d)), b = pl.nrm, c0 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], c = c0.map(v => v / Math.hypot(...c0));
    const Xt = [], Xg = [], S = [];
    for (let al = -20; al <= 70; al += 10) for (let be = -20; be <= 40; be += 10) for (let ga = -20; ga <= 20; ga += 10) {
      const Q = mat3mul(mat3mul(axisAngle(c, al * Math.PI / 180), axisAngle(b, be * Math.PI / 180)), axisAngle(a, ga * Math.PI / 180));
      const q = [0, 1, 2].map(r => Q[r][0] * d[0] + Q[r][1] * d[1] + Q[r][2] * d[2]), mv = (q[0] - d[0]) * b[0] + (q[1] - d[1]) * b[1] + (q[2] - d[2]) * b[2];
      S.push(Math.max(0, Math.min(1, mv / (H.span * pl.sz)))); Xt.push(feats(Q)); Xg.push(feats(mat3mul(mat3mul(Cg, Q), tr(Cg))));
    }
    const coefT = ridge(Xt, S), coefG = ridge(Xg, S), err = (X, cf) => { let e = 0, m = 0; X.forEach((x, i) => { const p = x.reduce((u, v, j) => u + v * cf[j], 0) - S[i]; e += p * p; m = Math.max(m, Math.abs(p)); }); return [Math.sqrt(e / X.length), m]; };
    out.fit[s] = { poses: S.length, tool: err(Xt, coefT), game: err(Xg, coefG) };
    for (const [nm, amt, dir] of [["h_thenar_" + s, H.pad, 1], ["h_thumbweb_" + s, H.fold, -1]]) {
      const shift = b.map(v => v * dir * amt * pl.sz / tscale), A = (sh, cf) => [0, 1, 2].map(() => new Array(24).fill(0)).concat(sh.map(v => cf.map(x => r6(v * x)).concat(new Array(12).fill(0))));
      out.tool[nm] = { name: nm, parent: "hand_" + s, drivers: [["thumb_01_" + s, "hand_" + s]], A: A(shift, coefT) };
      const hb = body.bones[at.get(nm)], W = new THREE.Matrix4().fromArray(hb.world).elements, rest = [0, 1, 2].map(r => [0, 1, 2].map(cc => r6(W[cc * 4 + r])));
      // the rest matrix in the game's frame: C W (SKELETON.md "Frames"; the bone's own axes and 0.01 scale kept), the place C p
      const Rg = mat3mul(Cg, rest), pg = toGame([W[12], W[13], W[14]]).map(r6);
      out.game.push({ name: nm, parent: "hand_" + s, drivers: [["thumb_01_" + s, "hand_" + s]], pos: pg, rest: [...Rg.map((r, i) => r.concat(pg[i])), [0, 0, 0, 1]], A: A(toGame(shift), coefG) });
    }
  }
  out.game.sort((x, y) => H.names.indexOf(x.name) - H.names.indexOf(y.name));
  return out;
}
function ridge(X, S) {
  const d = X[0].length, n = X.length, lam = 1e-4, A = Array.from({ length: d }, () => new Array(d + 1).fill(0));
  for (let i = 0; i < n; i++) for (let p = 0; p < d; p++) { A[p][d] += X[i][p] * S[i]; for (let q = 0; q < d; q++) A[p][q] += X[i][p] * X[i][q]; }
  for (let p = 0; p < d; p++) A[p][p] += lam * n;
  for (let c = 0; c < d; c++) { let p = c; for (let r = c + 1; r < d; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < d; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k <= d; k++) A[r][k] -= f * A[c][k]; } }
  return A.map((r, i) => r[d] / r[i]);
}

const BCF = path.join(DIR, "body_core.js"), RF = path.join(DIR, "skeleton_rules.json");
const MARK = /( {2}THUMB_HELPERS\.tables = )[^\n]*\n/;
if (require.main === module) {
  const t = teach(), mode = process.argv[2] || "";
  for (const s of ["l", "r"]) console.log("hand " + s + ": " + t.fit[s].poses + " thumb turns; s fitted within " + t.fit[s].tool[0].toFixed(3) + " rms (worst " + t.fit[s].tool[1].toFixed(3) + "), game frame " + t.fit[s].game[0].toFixed(3) + " rms");
  const toolLine = JSON.stringify(t.tool), src = fs.readFileSync(BCF, "utf8"), R = JSON.parse(fs.readFileSync(RF, "utf8"));
  if (mode === "--write") {
    if (!MARK.test(src)) { console.error("no THUMB_HELPERS.tables line in body_core.js"); process.exit(1); }
    fs.writeFileSync(BCF, src.replace(MARK, (m, a) => a + toolLine + ";\n")); // only the "hand_helpers" key is written; the rest of the file is kept byte for byte
    const txt = fs.readFileSync(RF, "utf8"), body = JSON.stringify(t.game, null, 1).split("\n").map((l, i) => i ? " " + l : l).join("\n");
    const cut = R.hand_helpers ? txt.slice(0, txt.indexOf(',\n "hand_helpers"')) : txt.replace(/\s*\}\s*$/, "");
    fs.writeFileSync(RF, cut + ',\n "hand_helpers": ' + body + "\n}");
    console.log("written: body_core.js THUMB_HELPERS.tables, skeleton_rules.json hand_helpers");
  } else if (mode === "--check") {
    const m = src.match(MARK), okT = m && m[0].trim() === (m[1] + toolLine + ";").trim(), okG = JSON.stringify(R.hand_helpers) === JSON.stringify(t.game);
    console.log((okT ? "PASS" : "FAIL") + " body_core.js tables match a fresh teaching\n" + (okG ? "PASS" : "FAIL") + " skeleton_rules.json hand_helpers match a fresh teaching");
    if (!okT || !okG) process.exit(1);
  }
}
module.exports = { teach };
