// The band's outfit files in motion (tools/band_outfits.js; 21 Dec 2026): the cast body and every generated body of each file, at
// full weight, in the arm poses, lying, and through two walking steps (the poses and measures of walk_garments_page_checks.js), read
// from the files as the game reads them.   node test/band_outfit_pose_checks.js <file.glb> [<file.glb> ...]   (about 20 s a file)
//   node test/band_outfit_pose_checks.js <bodies dir> <dressed dir>     the checks
//   the first form prints each body's worst; exported: measure(file, only these bodies, called with each pose's points)
"use strict";
const fs = require("fs"), path = require("path"); global.self = global; global.window = global;
global.THREE = require("../vendor/three.min.js"); const IO = require("../tools/glb_io.js"); require("../rig_core.js"); const RC = global.RigCore || require("../rig_core.js");
const POSES = ["t", "armsup", "elbow90", "elbow130", "reach", "across", "armsdown", "lying"], M4 = THREE.Matrix4;
function walk() { const P = RC.POSES, A0 = P.a.all, st = P.stride, K = [{ L: A0, R: A0 }, { L: st.L, R: st.R }, { L: A0, R: A0 }, { L: st.R, R: st.L }], mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), out = [];
  for (let s = 0; s < 4; s++) for (let j = 0; j < 8; j += 2) { const t = 0.5 - 0.5 * Math.cos(Math.PI * j / 8), pose = { label: "walk", floor: true, L: {}, R: {} };
    for (const sd of ["L", "R"]) for (const p of ["upperarm", "forearm", "thigh", "shin"]) pose[sd][p] = mix(Object.assign({}, A0, K[s][sd])[p], Object.assign({}, A0, K[(s + 1) % 4][sd])[p], t); P["__w" + out.length] = pose; out.push("__w" + out.length); }
  return out; }
const WALK = walk();
// a file's bodies: the cast (no morph) and each morph at full weight: rest points, joints, weights
function bodies(file) { const g = IO.read(file), sk = IO.skinOf(g), ms = IO.meshes(g), rep = JSON.parse(fs.readFileSync(file.replace(/\.glb$/, ".bodies.json"), "utf8"));
  const b = ms.find(m => /body/i.test(m.name) && !/under/.test(m.name)), u = ms.find(m => /under/.test(m.name)), c = ms.find(m => !/body/i.test(m.name)), order = [], seen = new Set(), vis = j => { if (seen.has(j)) return; if (sk.bones[j].parent >= 0) vis(sk.bones[j].parent); seen.add(j); order.push(j); }; sk.bones.forEach((_, j) => vis(j));
  const T = new Uint32Array(b.T.length + (u ? u.T.length : 0)); T.set(b.T); if (u) T.set(u.T, b.T.length);
  return [null].concat(rep.morphs.map((_, q) => q)).map(q => { const dj = sk.bones.map(() => [0, 0, 0]), off = q === null ? {} : rep.morphs[q].offsets;
    for (const j of order) { const B = sk.bones[j]; if (B.parent < 0) continue; const R = sk.bones[B.parent].R, o = off[B.name] || [0, 0, 0]; for (let k = 0; k < 3; k++) dj[j][k] = dj[B.parent][k] + R[0][k] * o[0] + R[1][k] * o[1] + R[2][k] * o[2]; }
    const at = m => { const t = q === null ? null : IO.acc(g, g.J.meshes[m.mesh].primitives[0].targets[q].POSITION), x = new Float32Array(m.P); for (let i = 0; i < x.length / 3; i++) for (let k = 0; k < 3; k++) { let s = t ? t[i * 3 + k] : 0; for (let w = 0; w < m.k; w++) s += m.w[i * m.k + w] * dj[m.idx[i * m.k + w]][k]; x[i * 3 + k] += s; } return x; };
    return { name: q === null ? "cast" : rep.morphs[q].name, sk, dj, B: at(b), T, b, C: at(c), c }; }); }
function measure(file, only, posed) { return bodies(file).filter(F => !only || only.includes(F.name)).map(F => {
  // the skeleton as three.js bones at this body's joints
  const world = F.sk.bones.map((b, j) => { const m = new M4().fromArray(Array.from(b.world)); m.elements[12] += F.dj[j][0]; m.elements[13] += F.dj[j][1]; m.elements[14] += F.dj[j][2]; return m; }), inv = world.map(m => m.clone().invert());
  const names = F.sk.bones.map(b => ({ name: b.name, parent: b.parent, world: Array.from(b.world) })), map = RC.mapBones(names, null).map;
  const res = { name: F.name, armIn: 0, armPose: "", walkIn: 0, walkArm: 0, torn: 0, pose: {} };
  const fresh = () => { const root = new THREE.Group(), bn = names.map(b => { const o = new THREE.Bone(); o.name = b.name; return o; }); names.forEach((b, j) => { const l = b.parent < 0 ? world[j].clone() : inv[b.parent].clone().multiply(world[j]); l.decompose(bn[j].position, bn[j].quaternion, bn[j].scale); (b.parent < 0 ? root : bn[b.parent]).add(bn[j]); }); root.updateMatrixWorld(true); return { root, bn }; };
  const heads = world.map(m => new THREE.Vector3().setFromMatrixPosition(m)), toes = {}; for (const s of ["L", "R"]) { const j = map["toe_" + s] !== undefined ? map["toe_" + s] : names.findIndex(b => b.name === "ball_" + s.toLowerCase()); if (j >= 0) toes[s] = heads[j].clone(); }
  const fr = RC.bodyFrame(map, heads, toes), hc = heads[map.thigh_L].clone().add(heads[map.thigh_R]).multiplyScalar(0.5), up = i => (F.C[i * 3] - hc.x) * fr.up.x + (F.C[i * 3 + 1] - hc.y) * fr.up.y + (F.C[i * 3 + 2] - hc.z) * fr.up.z, T = F.c.T;
  const E = []; { const seen = new Set(); for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = Math.min(T[t + e], T[t + (e + 1) % 3]), b = Math.max(T[t + e], T[t + (e + 1) % 3]), k = a * 1e6 + b; if (seen.has(k)) continue; seen.add(k); const l = Math.hypot(F.C[a * 3] - F.C[b * 3], F.C[a * 3 + 1] - F.C[b * 3 + 1], F.C[a * 3 + 2] - F.C[b * 3 + 2]); if (l > 0.003) E.push([a, b, l]); } }
  for (const nm of POSES.concat(WALK)) { const { root, bn } = fresh(); RC.applyPose(nm, bn, map, toes); root.updateMatrixWorld(true); const Ms = bn.map((b, j) => new M4().multiplyMatrices(b.matrixWorld, inv[j]).elements);
    const BP = RC.skin(F.B, F.b.idx, F.b.w, Ms, F.b.k), X = RC.skin(F.C, F.c.idx, F.c.w, Ms, F.c.k); if (posed) posed(F, nm, BP, X); const ins = RC.insidePoints(BP, F.T, X, 0.002); let torn = 0; for (const [a, b, l] of E) if (Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]) > 3 * l) torn++;
    if (nm.startsWith("__w")) { const lo = ins.filter(i => up(i) < 0).length; res.walkIn = Math.max(res.walkIn, lo); res.walkArm = Math.max(res.walkArm, ins.length - lo); res.torn = Math.max(res.torn, torn); }
    else { res.pose[nm] = [ins.length, torn]; } }
  return res; }); }
module.exports = { measure };
if (require.main === module && process.argv[4] === undefined && !/\.glb$/.test(process.argv[2] || "")) {
  // checked: two bodies a file, made here from the dressed cast:   node test/band_outfit_pose_checks.js <bodies dir> <dressed dir>
  //   BREAK=outfitnorefit (the garment not refitted: the legs of a bigger body come through its skirt)
  process.env.DRAPE_BREAK = process.env.BREAK || ""; const os = require("os"), BO = require("../tools/band_outfits.js"), [dir, dressed] = process.argv.slice(2), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "outfit-pose-")); let fails = 0;
  if (!dressed) { console.error("usage: node test/band_outfit_pose_checks.js <bodies dir> <dressed dir>  |  <file.glb> ... x"); process.exit(2); }
  for (const [fo, stem, only] of [["adult", "Tobb_tunic", ["gen_01"]], ["adult_woman", "Mara_dress", ["gen_15"]], ["elder", "Hesk_robe", ["gen_05"]]]) { const f = path.join(tmp, fo + ".glb"); BO.build(dir, path.join(dressed, stem + ".glb"), fo, f, { only });
    const r = measure(f)[1], ok = r.walkIn <= 15; if (!ok) fails++;
    console.log((ok ? "PASS " : "FAIL ") + "walk, " + stem + " on " + r.name + ": at most 15 cloth points below the hips in the body in any frame (break outfitnorefit)  " + r.walkIn + "; reported: above the hips " + r.walkArm + ", edges past three times their length " + r.torn); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log(fails ? fails + " outfit pose check(s) FAILED" : "all outfit pose checks pass"); process.exit(fails ? 1 : 0);
} else if (require.main === module) { const files = process.argv.slice(2).filter(f => /\.glb$/.test(f)); for (const f of files) { console.log("== " + path.basename(f)); for (const r of measure(f)) console.log(r.name.padEnd(13) + " walk: skirt in body " + r.walkIn + ", above hips " + r.walkArm + ", torn " + r.torn + " | " + Object.entries(r.pose).map(([k, v]) => k + " " + v[0] + "/" + v[1]).join(" ")); } }
