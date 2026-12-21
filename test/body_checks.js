// New body and the game skeleton (body_core.js, body_shapes.js, game_skeleton.js and their part of app.js).
//   node test/body_checks.js        BREAK=<name> breaks one part on purpose; each must fail its check.
// Part 1 runs in node: bodies from MakeHuman's shapes, the MakeHuman-points test, and the skeleton fitted to a body
// stretched by a known amount. Part 2 runs the page (Chromium, opened from disk): New body, the skeleton put in by
// itself, the export with eight weights a point, and the poses on it.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  // the shapes are never added: every body is MakeHuman's plain base, whatever is asked
  bodyshapes: ["body_core.js", "if (!(root.__clothpin && root.__clothpin.noBodyShapes)) for (const [name, w] of stack(p || {})) {", "if (false) for (const [name, w] of stack(p || {})) {"],
  // any body with 13,380 points is taken for MakeHuman's, whatever its triangles
  mhpoints: ["body_core.js", "return n > 0 && ok / n > 0.98;", "return n > 0;"],
  // the joints are not moved to the body's own shape (only the whole skeleton is sized and placed)
  skelfit: ["body_core.js", "return h.clone().addScaledVector(m, 1 / sw);", "return h.clone();"],
  // the skeleton is not put into a MakeHuman body by itself
  autoskel: ["app.js", "if (S.noAutoSkeleton || !window.BodyCore || !window.MeshTailorSkeleton) return;", "return;"],
  // the finger knuckles are left where the game skeleton had them (about 2 cm out toward the fingertips)
  knuckles: ["body_core.js", "if (pin.noKnuckles) return { bones: out, idx, w, moved };", "return { bones: out, idx, w, moved };"],
  // the finger joints are left along the back of the fingers (or outside them), not sunk into them
  fingerdepth: ["body_core.js", "if (palm && !pin.noFingerDepth) {", "if (false) {"],
  // the knuckles are moved but the skin round them is not evened out
  knucklesmooth: ["body_core.js", "      if (any && T) {", "      if (false) {"],
  // the knuckles are moved but the weights at the next two finger joints still change about 1 cm early
  fingerjoints: ["body_core.js", "      for (const d of done) {\n        const r = Math.max(1e-4, 0.32 * d.C.distanceTo(d.B));", "      for (const d of []) {\n        const r = Math.max(1e-4, 0.32 * d.C.distanceTo(d.B));"],
  // a body that comes with the game skeleton (Tobb's, an earlier export) keeps its old knuckles
  rigknuckles: ["app.js", "if (S.noKnuckleFix || !window.BodyCore || !r || r.knuckles ||", "if (true ||"],
  // the thumbs keep the game skeleton's old joints (base pivot 13 mm too far from the wrist)
  thumbs: ["body_core.js", "if (pin.noThumbs || !T) return { bones: out, idx, w, moved };", "return { bones: out, idx, w, moved };"],
  // the thumb's joints stay in the middle of its cross-section (too near the pad: a bent thumb folds as if at an extra joint)
  thumbback: ["body_core.js", "if (!pin.noThumbBack && !pin.noThumbBase) {", "if (false) {"],
  // the body is saved out with the thumb's base as coarse as MakeHuman made it (about 38 skin points on the ball of the thumb)
  handdetail: ["body_core.js", "if (pin.noHandDetail || !T) return none;", "return none;"],
  // the export splits the thumb's base again on a body saved this way before
  handdetailtwice: ["app.js", "&& !(p.mesh.userData && p.mesh.userData.handDetail)) {", ") {"],
  // no hair slots and no thumb pad helpers are added (155 bones, as before 19 Dec 2026)
  thumbhelpers: ["body_core.js", "if (pin.noThumbHelpers || out.some(b => b.name === \"h_thenar_l\")) return { bones: out, idx, w, added };", "return { bones: out, idx, w, added };"],
  // the helpers are added but none of the skin follows them
  helperweights: ["body_core.js", "const pw = pin.noThumbHelperWeights ? { idx, w } : paintThumbHelpers(out, P, T, idx, w, k);", "const pw = { idx, w };"],
  // the helpers' skin is evened out but its middle is not brought back to full (the pad rises about a quarter as far)
  helperpeak: ["body_core.js", "if (mx > 1e-6 && !pin.noHelperPeak)", "if (false)"],
  // the helper rule reads the thumb's turn in the wrong order (its squares first): the tables no longer fit
  helperrule: ["body_core.js", "f.push(...x, ...x.map(v => v * v)); }", "f.push(...x.map(v => v * v), ...x); }"],
  // the tables taught on a thumb that only spreads (never comes across the palm): the pad never rises
  helpertable: ["tools/teach_thumb_helpers.js", "for (let al = -20; al <= 70; al += 10)", "for (let al = 0; al <= 0; al += 10)"],
  // no palm bones are added
  palm: ["body_core.js", "if (pin.noPalm || out.some(", "if (true || out.some("],
  // the shoulder joints are not moved forward to the centre of the shoulder's cap
  shoulderfwd: ["body_core.js", "      if (x - S0[0] > SHOULDER.maxFwd * z) x = S0[0];", "      x = S0[0];"],
  // the forward limit back at 20 mm (scaled): about one generated girl in five keeps her old shoulder joints
  girlshoulders: ["body_core.js", "maxFwd: 0.03, scDepth", "maxFwd: 0.02, scDepth"],
  // the collarbone's start is left where it is, even outside the skin
  clavback: ["body_core.js", "      if (back > 1e-6 * z) {", "      if (false) {"],
  // tools/fix_knuckles.js leaves the shoulders of an old file as they were
  fixshoulders: ["tools/fix_knuckles.js", "const f2 = BC.fixShoulders(f.bones, P);", "const f2 = { bones: f.bones, moved: [] };"],
  // the palm bones are added but carry no skin (the palm stays flat when they turn)
  // the fingers' own skin is not evened out (the fist folds its skin at the little finger's middle joint)
  fingersmooth: ["body_core.js", "if (!pin.noFingerSmooth && T) smoothFingers(", "if (false) smoothFingers("],
  palmweights: ["body_core.js", "      if (pin.noPalmWeights) continue;", "      continue;"],
  // the palm bones are added but the ring and little fingers stay under the hand (they do not follow the cup)
  palmparent: ["body_core.js", "if (!pin.noPalmParent) NEW.forEach", "if (false) NEW.forEach"],
  // tools/fix_knuckles.js adds the palm bones to a file but leaves the ring and little fingers under the hand
  fixpalm: ["tools/fix_knuckles.js", "(nw.children = nw.children || []).push(cn);", "old.children.push(cn);"],
  // tools/fix_knuckles.js takes the skin under the clothes for a second body and moves the shared hand joints twice
  fixunder: ["tools/fix_knuckles.js", "|| (hasBody && isUnder(node))) return;", ") return;"],
  // tools/fix_knuckles.js moves the knuckle bones in a file but leaves their inverse bind matrices as they were
  fixfile: ["tools/fix_knuckles.js", "for (let c = 0; c < 16; c++) set(s2.inverseBindMatrices, j2, c, ib[c]); });", "});"],
  // the export keeps only four of the eight weights a point
  // the bones go out with the game skeleton's 0.01 scale (Blender shows the body 100 times too big at rest)
  bonescale: ["app.js", "if (!S.keepBoneScale) for (const m of W)", "if (false) for (const m of W)"],
  eight: ["app.js", "if (exact && K > 4 && !S.noEightWeights) {", "if (false) {"],
  // no swing bones are added (a robe's skirt and sleeves have nothing to hang on but the legs and arms)
  // the skirt's chains made in another order, so the bones leave the slots the shared hand-off file names
  swingorder: ["body_core.js", 'dirs: ["f", "fl", "l", "bl", "b", "br", "r", "fr"]', 'dirs: ["fl", "f", "l", "bl", "b", "br", "r", "fr"]'],
  swingslots: ["body_core.js", "if (pin.noSwing || out.some(b => /^sw_/.test(b.name)))", "if (true || out.some(b => /^sw_/.test(b.name)))"],
  // the skirt's chains hang straight down from the hips (not out round the legs: the side chains run inside the legs)
  swingwide: ["body_core.js", "const r = Math.max(widest(d, -dr), k ? 0 : 0);", "const r = widest(d, 0);"],
  // New body leaves the old body in place as a second body
  nbreplace: ["app.js", '      for (const p of S.pieces) if (p.role === "body") p.role = "hidden";\n', ""],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-body-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    for (const [file, from, to] of Array.isArray(br[0]) ? br : [br]) { const f = path.join(tmp, file), s = fs.readFileSync(f, "utf8"); if (!s.includes(from)) throw new Error("BREAK " + B + " not found in " + file); fs.writeFileSync(f, s.replace(from, to)); } }

  /* ---------- part 1: node ---------- */
  global.window = global; const ff = require(path.join(tmp, "vendor/fflate.min.js")); global.fflate = ff.unzlibSync ? ff : window.fflate;
  global.atob = s => Buffer.from(s, "base64").toString("binary");
  global.THREE = require(path.join(tmp, "vendor/three.min.js"));
  require(path.join(tmp, "body_shapes.js")); require(path.join(tmp, "game_skeleton.js"));
  const BC = require(path.join(tmp, "body_core.js")), RC = require(path.join(tmp, "rig_core.js"));
  const h = v => BC.makeBody(v).height;
  const man = h({ gender: 1, age: 0.5 }), woman = h({ gender: 0, age: 0.5 }), child = h({ gender: 1, age: 0.19 }), tall = h({ gender: 1, age: 0.5, height: 0.6 }), short = h({ gender: 1, age: 0.5, height: 0.3 });
  check("bodyshapes: a man is taller than a woman, a child is shorter still, and the height slider moves height", man > woman + 0.08 && child < woman - 0.2 && tall > man + 0.05 && short < man - 0.05,
    [man, woman, child, short, tall].map(x => x.toFixed(2) + " m").join(", "));
  { const b = BC.makeBody({ gender: 1, age: 0.5, weight: 1 }), c = BC.makeBody({ gender: 1, age: 0.5, weight: 0 });
    const girth = P => { let s = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - 1.05) < 0.03 && Math.abs(P[i]) < 0.17) s = Math.max(s, Math.hypot(P[i], P[i + 2])); return s; };   // the waist, arms left out
    let y0 = Infinity; for (let i = 1; i < b.P.length; i += 3) y0 = Math.min(y0, b.P[i]);
    check("bodyshapes: weight widens the waist, and every body stands on the floor", girth(b.P) > girth(c.P) * 1.08 && Math.abs(y0) < 1e-6, "waist " + girth(c.P).toFixed(3) + " -> " + girth(b.P).toFixed(3) + " m, lowest point " + y0.toFixed(4)); }
  { const rv = ["man", "woman", "child", "elder"].map(k => [k, h(BC.randomValues(k, 12345))]);
    check("New body kinds: random man, woman, child and elder come out at believable heights", rv[0][1] > 1.5 && rv[0][1] < 1.95 && rv[1][1] > 1.4 && rv[1][1] < 1.8 && rv[2][1] > 1.0 && rv[2][1] < 1.6 && rv[3][1] > 1.4 && rv[3][1] < 1.95, rv.map(x => x[0] + " " + x[1].toFixed(2) + " m").join(", ")); }
  // the MakeHuman points test
  const nb = BC.makeBody({ gender: 0.5, age: 0.5 }), shuffled = Uint32Array.from(nb.T); for (let t = 0; t < shuffled.length; t += 3) shuffled[t] = (shuffled[t] + 17) % 13380;
  check("mhpoints: a body on MakeHuman's points is known, and one with 13,380 points but other triangles is not", BC.onMakeHumanPoints(13380, nb.T) && !BC.onMakeHumanPoints(13380, shuffled) && !BC.onMakeHumanPoints(13379, nb.T));
  // the skeleton fitted to its own body gives itself back; to a body stretched by a known amount, the joints move with it
  const K = BC.loadSkeleton(), heads = K.bones.map(b => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(b.world)));
  { const f = BC.fitSkeleton(K.P); let worst = 0; f.bones.forEach((b, i) => { if (/^(index|middle|ring|pinky|thumb)_0[123]_|_metacarpal_|^(upperarm|upperarm_twist_01|clavicle)_[lr]$|^sw_/.test(b.name) || !heads[i]) return; worst = Math.max(worst, new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(b.world)).distanceTo(heads[i])); });
    check("skelfit: on the body it was made on, the skeleton comes back where it was (within 0.5 mm; the fingers', thumbs' and shoulders' joints are moved on purpose, see knuckles, fingerdepth, thumbs and shoulderfwd, and the palm bones are new)", worst < 5e-4, (worst * 1000).toFixed(3) + " mm"); }
  { // legs 20% longer below the hips, arms 15% longer out from the shoulders, the whole turned 90 degrees and moved
    const hipY = heads[K.bones.findIndex(b => b.name === "pelvis")].y, shX = Math.abs(heads[K.bones.findIndex(b => b.name === "upperarm_l")].x);
    const warp = v => { const o = v.clone(); if (o.y < hipY) o.y = hipY - (hipY - o.y) * 1.2; if (Math.abs(o.x) > shX) o.x = Math.sign(o.x) * (shX + (Math.abs(o.x) - shX) * 1.15); o.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); o.x += 0.4; return o; };
    const P = new Float32Array(K.P.length); for (let i = 0; i < P.length; i += 3) { const v = warp(new THREE.Vector3(K.P[i], K.P[i + 1], K.P[i + 2])); P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; }
    const f = BC.fitSkeleton(P), want = heads.map(warp); let worst = 0, who = "";
    const main = ["pelvis", "spine_02", "neck_01", "head", "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r", "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"];
    for (const n of main) { const i = K.bones.findIndex(b => b.name === n), d = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(f.bones[i].world)).distanceTo(want[i]); if (d > worst) { worst = d; who = n; } }
    // and the forearm bone points down the stretched forearm
    const iE = K.bones.findIndex(b => b.name === "lowerarm_l"), iW = K.bones.findIndex(b => b.name === "hand_l"), M = new THREE.Matrix4().fromArray(f.bones[iE].world), y = new THREE.Vector3().setFromMatrixColumn(M, 1).normalize();
    const along = want[iW].clone().sub(want[iE]).normalize().dot(y);
    check("skelfit: on a body with longer legs and arms, turned and moved, every main joint lands within 1.5 cm of where it should, and the forearm bone points down the forearm", worst < 0.015 && along > 0.995, "worst " + (worst * 100).toFixed(2) + " cm (" + who + "), forearm aim " + along.toFixed(4)); }
  { const f = BC.fitSkeleton(nb.P), r = RC.mapBones(f.bones.map(b => ({ name: b.name, parent: b.parent })));
    check("game skeleton: its limbs are read by name for the pose check", r.ok, r.missing.join(",")); }

  /* ---------- the finger knuckles (BodyCore.fixKnuckles, in fitSkeleton) ---------- */
  // ContactPose (50 people's measured hands): where the knuckle sits along wrist -> joints -> fingertip, 5th to 95th
  // percentile of the people (median in body_core.js KNUCKLE)
  const KN_RANGE = { index: [0.477, 0.531], middle: [0.444, 0.495], ring: [0.445, 0.516], pinky: [0.496, 0.591] };
  const pos = (bones, n) => { const W = bones.find(b => b.name === n).world; return new THREE.Vector3(W[12], W[13], W[14]); };
  const tipOf = (f, n) => { const c = f.bones.findIndex(b => b.name === n), C = pos(f.bones, n); let best = null, far = -1;
    for (let i = 0; i < f.idx.length / f.k; i++) { let x = 0; for (let j = 0; j < f.k; j++) if (f.idx[i * f.k + j] === c) x += f.w[i * f.k + j]; if (x < 0.5) continue; const p = new THREE.Vector3(f.P[i * 3], f.P[i * 3 + 1], f.P[i * 3 + 2]), d = p.distanceToSquared(C); if (d > far) { far = d; best = p; } } return best; };
  // each finger on each hand: the knuckle's share of the way from the wrist to the tip, and its first bone over its second
  const knuckleNumbers = f => { const out = [];
    for (const s of ["l", "r"]) for (const g of ["index", "middle", "ring", "pinky"]) { const H = pos(f.bones, "hand_" + s), A = pos(f.bones, g + "_01_" + s), B = pos(f.bones, g + "_02_" + s), C = pos(f.bones, g + "_03_" + s), T = tipOf(f, g + "_03_" + s);
      const L = A.distanceTo(H) + B.distanceTo(A) + C.distanceTo(B) + T.distanceTo(C); out.push({ g, s, at: A.distanceTo(H) / L, ratio: B.distanceTo(A) / C.distanceTo(B) }); } return out; };
  const bodies = [["the body it was made on", K.P], ["a man", BC.makeBody({ gender: 1, age: 0.5 }).P], ["a woman", BC.makeBody({ gender: 0, age: 0.5, weight: 0.3 }).P], ["a child", BC.makeBody(BC.randomValues("child", 7)).P], ["an elder", BC.makeBody(BC.randomValues("elder", 3)).P]];
  { const bad = [], seen = []; for (const [label, P] of bodies) { const f = Object.assign(BC.fitSkeleton(P), { P }); for (const r of knuckleNumbers(f)) { const [lo, hi] = KN_RANGE[r.g]; if (!(r.at >= lo && r.at <= hi && r.ratio >= 1.4)) bad.push(label + " " + r.g + "_" + r.s + " " + r.at.toFixed(3) + " x" + r.ratio.toFixed(2)); }
      const ix = knuckleNumbers(f).find(r => r.g === "index" && r.s === "l"); seen.push(label + " index " + ix.at.toFixed(3) + ", first bone x" + ix.ratio.toFixed(2)); }
    check("knuckles: on a man, a woman, a child, an elder and the skeleton's own body, every finger's knuckle sits where measured hands have it (ContactPose, 5th to 95th percentile of the way from wrist to fingertip) and its first bone is at least 1.4 times its second", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join("; ")); }
  // each finger joint's place across its finger: where the line through it toward the pad meets the skin, measured
  // from the back skin toward the pad (the palm's side read from the wrist and the index and little
  // fingertips, toward the resting curl); the joint's share of the way in
  // the palm's bones (BodyCore.addPalmBones) count with the hand where the skin passes from the hand to a finger
  const palmOf = (f, s) => ["ring", "pinky"].map(g => f.bones.findIndex(b => b.name === g + "_metacarpal_" + s)).filter(x => x >= 0);
  const depthOf = (f, g, s, k) => { const nm3 = ["hand_" + s, g + "_01_" + s, g + "_02_" + s, g + "_03_" + s], H = pos(f.bones, nm3[0]), J = pos(f.bones, nm3[k]), prev = pos(f.bones, nm3[k - 1]);
    const ti = tipOf(f, "index_03_" + s), tp = tipOf(f, "pinky_03_" + s), palm = new THREE.Vector3().crossVectors(ti.sub(H), tp.sub(H)).normalize(); let curl = 0;
    for (const x of ["index", "middle", "ring", "pinky"]) curl += pos(f.bones, x + "_03_" + s).sub(pos(f.bones, x + "_01_" + s)).dot(palm); if (curl < 0) palm.negate();
    const back = J.clone().sub(prev).normalize(), u = k < 3 ? pos(f.bones, nm3[k + 1]).sub(J).normalize().add(back).normalize() : back, nn = palm.clone().addScaledVector(u, -palm.dot(u)).normalize(), side = new THREE.Vector3().crossVectors(u, nn);
    const bj = f.bones.findIndex(b => b.name === nm3[k]), bp = f.bones.findIndex(b => b.name === nm3[k - 1]), palmB = k === 1 ? palmOf(f, s) : [], size = H.distanceTo(tipOf(f, g + "_03_" + s)) / 0.19, T = K.tri; let lo = Infinity, hi = -Infinity;
    const sh = i => { let x = 0; for (let j = 0; j < f.k; j++) if (f.idx[i * f.k + j] === bj || f.idx[i * f.k + j] === bp || palmB.includes(f.idx[i * f.k + j])) x += f.w[i * f.k + j]; return x; }, V = i => new THREE.Vector3(f.P[i * 3], f.P[i * 3 + 1], f.P[i * 3 + 2]);
    // where the line through the joint toward the pad meets the finger's skin (each triangle carried mostly by this bone and the one before)
    const ray = new THREE.Ray(), hit = new THREE.Vector3();
    for (let t = 0; t < T.length; t += 3) { if (sh(T[t]) + sh(T[t + 1]) + sh(T[t + 2]) < 1.5) continue; for (const d of [nn, nn.clone().negate()]) { ray.set(J, d); if (ray.intersectTriangle(V(T[t]), V(T[t + 1]), V(T[t + 2]), false, hit)) { const x = hit.sub(J).dot(nn); if (Math.abs(x) < 0.03 * size) { lo = Math.min(lo, x); hi = Math.max(hi, x); } } } }
    return -lo / (hi - lo); };
  { const bad = [], seen = []; for (const [label, P] of bodies) { const f = Object.assign(BC.fitSkeleton(P), { P }); let lo = 1, hi = 0;
      for (const s of ["l", "r"]) for (const g of ["index", "middle", "ring", "pinky"]) for (const k of [1, 2, 3]) { const x = depthOf(f, g, s, k); lo = Math.min(lo, x); hi = Math.max(hi, x); if (!(x >= 0.3 && x <= 0.5)) bad.push(label + " " + g + "_0" + k + "_" + s + " " + (x * 100).toFixed(0) + "%"); }
      seen.push(label + " " + (lo * 100).toFixed(0) + " to " + (hi * 100).toFixed(0) + "%"); }
    check("fingerdepth: on all five bodies every finger joint sits inside its finger, 30 to 50% of the way from the back skin to the pad (the game skeleton ran them along the back or up to 6 mm outside it)", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join("; ")); }
  // the weights: where a point's share passes from one bone to the next, measured along the finger near its middle line
  // (the points' shares averaged in 1 mm steps along the finger, and the place where they pass one half read between steps)
  const crossing = (f, par, ch, axis) => { const bp = f.bones.findIndex(b => b.name === par), palmB = /^hand_/.test(par) ? palmOf(f, par.slice(-1)) : [], bc = f.bones.findIndex(b => b.name === ch), A = pos(f.bones, ch), u = axis.clone().normalize(), bins = new Map();
    for (let i = 0; i < f.idx.length / f.k; i++) { let a = 0, c = 0; for (let j = 0; j < f.k; j++) { if (f.idx[i * f.k + j] === bp || palmB.includes(f.idx[i * f.k + j])) a += f.w[i * f.k + j]; if (f.idx[i * f.k + j] === bc) c += f.w[i * f.k + j]; }
      if (a + c < 0.6) continue; const p = new THREE.Vector3(f.P[i * 3], f.P[i * 3 + 1], f.P[i * 3 + 2]).sub(A), t = p.dot(u); if (Math.abs(t) > 0.04 || p.clone().addScaledVector(u, -t).length() > 0.025) continue;
      const k = Math.round(t * 1000), e = bins.get(k) || [0, 0, 0]; e[0] += t; e[1] += c / (a + c); e[2]++; bins.set(k, e); }
    const row = [...bins.values()].map(e => [e[0] / e[2], e[1] / e[2]]).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i + 1 < row.length; i++) if (row[i][1] < 0.5 && row[i + 1][1] >= 0.5) return row[i][0] + (row[i + 1][0] - row[i][0]) * (0.5 - row[i][1]) / (row[i + 1][1] - row[i][1]);
    return NaN; };
  // a bend of the knuckles, the middle joints and the end joints of the four fingers by the given degrees, toward the
  // palm (the side the resting fingers curl to), skinned on the processor: the worst stretch or squash of a skin edge on
  // the hand, and the skin triangles turned over against the bone carrying them
  const bend = (f, deg, s) => { const at = new Map(f.bones.map((b, i) => [b.name, i])), D = f.bones.map(() => new THREE.Matrix4()), H = pos(f.bones, "hand_" + s);
    let n = new THREE.Vector3().crossVectors(pos(f.bones, "index_01_" + s).sub(H), pos(f.bones, "pinky_01_" + s).sub(H)).normalize(), curl = 0;
    for (const g of ["index", "middle", "ring", "pinky"]) curl += tipOf(f, g + "_03_" + s).sub(pos(f.bones, g + "_01_" + s)).dot(n); if (curl < 0) n.negate();
    const rot = (c, ax, a) => new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(ax, a)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    for (const g of ["index", "middle", "ring", "pinky"]) { const A = pos(f.bones, g + "_01_" + s), B = pos(f.bones, g + "_02_" + s), C = pos(f.bones, g + "_03_" + s), ax = new THREE.Vector3().crossVectors(B.clone().sub(A), n).normalize(), r = deg.map(x => x * Math.PI / 180);
      const d1 = rot(A, ax, r[0]), d2 = d1.clone().multiply(rot(B, ax, r[1])), d3 = d2.clone().multiply(rot(C, ax, r[2])); D[at.get(g + "_01_" + s)] = d1; D[at.get(g + "_02_" + s)] = d2; D[at.get(g + "_03_" + s)] = d3; }
    const Q = RC.skin(f.P, f.idx, f.w, D.map(m => m.elements), f.k), hand = new Set(["hand", "ring_metacarpal", "pinky_metacarpal", "index_01", "middle_01", "ring_01", "pinky_01", "index_02", "middle_02", "ring_02", "pinky_02", "index_03", "middle_03", "ring_03", "pinky_03"].map(x => at.get(x + "_" + s)));
    const onHand = i => { let x = 0; for (let j = 0; j < f.k; j++) if (hand.has(f.idx[i * f.k + j])) x += f.w[i * f.k + j]; return x > 0.5; }, P = f.P, T = K.tri, V = (X, i) => new THREE.Vector3(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    let worst = 0, over = 0; for (let t = 0; t < T.length; t += 3) { const a = T[t], b = T[t + 1], c = T[t + 2]; if (!onHand(a) || !onHand(b) || !onHand(c)) continue;
      for (const [i, j] of [[a, b], [b, c], [a, c]]) { const r = V(Q, i).distanceTo(V(Q, j)) / (V(P, i).distanceTo(V(P, j)) || 1e-9); worst = Math.max(worst, r, 1 / r); }
      const M = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); for (let j = 0; j < f.k; j++) { const x = f.w[a * f.k + j]; if (x) for (let q = 0; q < 16; q++) M.elements[q] += x * D[f.idx[a * f.k + j]].elements[q]; }
      const ex = V(P, b).applyMatrix4(M).sub(V(P, a).applyMatrix4(M)).cross(V(P, c).applyMatrix4(M).sub(V(P, a).applyMatrix4(M))), got = V(Q, b).sub(V(Q, a)).cross(V(Q, c).sub(V(Q, a)));
      if (ex.lengthSq() > 0 && got.lengthSq() > 0 && ex.dot(got) < 0) over++; }
    return { worst, over }; };
  { const man = bodies[1][1], f = Object.assign(BC.fitSkeleton(man), { P: man }); const bad = [], got = [];
    for (const s of ["l", "r"]) for (const g of ["index", "middle", "ring", "pinky"]) {
      const H = pos(f.bones, "hand_" + s), A = pos(f.bones, g + "_01_" + s), B = pos(f.bones, g + "_02_" + s), C = pos(f.bones, g + "_03_" + s);
      const x = [crossing(f, "hand_" + s, g + "_01_" + s, A.clone().sub(H).normalize().add(B.clone().sub(A).normalize())), crossing(f, g + "_01_" + s, g + "_02_" + s, B.clone().sub(A).normalize().add(C.clone().sub(B).normalize())), crossing(f, g + "_02_" + s, g + "_03_" + s, C.clone().sub(B))];
      if (!(Math.abs(x[0]) < 0.007 && Math.abs(x[1]) < 0.004 && Math.abs(x[2]) < 0.004)) bad.push(g + "_" + s + " " + x.map(v => (v * 1000).toFixed(1)).join("/") + " mm"); if (s === "l" && g === "index") got.push(x.map(v => (v * 1000).toFixed(1)).join(", ") + " mm"); }
    check("fingerjoints: on a man, the skin passes from the hand to each finger within 7 mm of the knuckle, and from bone to bone along the finger within 4 mm of the joint (the old skeleton: 17 to 23 mm and 9 to 13 mm before them)", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : "left index: " + got[0]);
    const k90 = ["l", "r"].map(s => bend(f, [90, 0, 0], s)), fist = ["l", "r"].map(s => bend(f, [90, 100, 70], s)), half = ["l", "r"].map(s => bend(f, [45, 45, 30], s));
    const b0 = Math.max(...k90.map(r => r.worst)), oF = Math.max(...fist.map(r => r.over)), oH = Math.max(...half.map(r => r.over)), wF = Math.max(...fist.map(r => r.worst));
    check("knucklesmooth: with the knuckles bent 90 degrees, no skin edge on the hand is stretched or squashed more than 7.5 times (the game skeleton's old knuckles: about 8; the joints moved without evening the skin: see the break)", b0 < 7.5, "worst " + b0.toFixed(2));
    check("fingersmooth: the fingers' own skin is evened out (BodyCore.addPalmBones step 3), so the same full fist turns over under 35 skin triangles a hand and the half fist none (before: 70 and 4; the little finger's middle joint folded into a ridge, MeshGrip's sword, 16 Dec 2026)", oF < 35 && oH === 0, "fist " + oF + ", half fist " + oH);
    check("fingerjoints: a full fist (90, 100, 70 degrees) and a half fist (45, 45, 30) turn over far fewer skin triangles on the hand than the game skeleton did (fist about 490, half about 110; with the knuckles moved but the joints not sunk, 373 and 72: now under 150 and under 20), and no skin edge in the fist is squashed more than 12 times (old: about 27)", oF < 150 && oH < 20 && wF < 12, "fist " + oF + " turned over, worst " + wF.toFixed(2) + "; half fist " + oH);
    const again = BC.fixKnuckles(f.bones, man, f.idx, f.w, f.k, K.tri); let same = true; for (let i = 0; i < f.w.length; i++) if (again.w[i] !== f.w[i] || again.idx[i] !== f.idx[i]) { same = false; break; }
    check("knuckles: a second run on a skeleton already fixed changes nothing (an earlier export opened again keeps its knuckles)", !again.moved.length && same, again.moved.length + " moved"); }

  /* ---------- the thumbs (BodyCore.fixThumbs) and the palm (BodyCore.addPalmBones), in fitSkeleton ---------- */
  // ContactPose (2,597 measured hands, MIT): the thumb's base pivot in the hand's frame, 5th to 95th percentile, in units
  // of the wrist to the middle knuckle (x toward the middle knuckle, y across toward the index, z out of the back)
  const TH_RANGE = { x: [0.18, 0.33], y: [0.12, 0.30], z: [-0.33, -0.12] };
  const handFrame = (f, s) => { const H = pos(f.bones, "hand_" + s), xa0 = pos(f.bones, "middle_01_" + s).sub(H), L = xa0.length(), xa = xa0.clone().normalize();
    const ya = pos(f.bones, "index_01_" + s).sub(pos(f.bones, "pinky_01_" + s)); ya.addScaledVector(xa, -ya.dot(xa)).normalize(); const za = new THREE.Vector3().crossVectors(xa, ya);
    // z out of the back of the hand: away from the thumb's skin
    const tb = f.bones.findIndex(b => b.name === "thumb_02_" + s); let side = 0; for (let i = 0; i < f.idx.length / f.k; i++) { let x = 0; for (let j = 0; j < f.k; j++) if (f.idx[i * f.k + j] === tb) x += f.w[i * f.k + j]; if (x > 0.5) side += new THREE.Vector3(f.P[i * 3], f.P[i * 3 + 1], f.P[i * 3 + 2]).sub(H).dot(za); }
    if (side > 0) za.negate(); return { H, L, xa, ya, za }; };
  { const bad = [], seen = []; for (const [label, P] of bodies) { const f = Object.assign(BC.fitSkeleton(P), { P });
      for (const s of ["l", "r"]) { const F = handFrame(f, s), c = pos(f.bones, "thumb_01_" + s).sub(F.H), q = { x: c.dot(F.xa) / F.L, y: c.dot(F.ya) / F.L, z: c.dot(F.za) / F.L };
        if (!["x", "y", "z"].every(a => q[a] >= TH_RANGE[a][0] && q[a] <= TH_RANGE[a][1])) bad.push(label + " " + s + " " + ["x", "y", "z"].map(a => q[a].toFixed(3)).join("/"));
        if (s === "l") seen.push(label.split(" ").pop() + " " + ["x", "y", "z"].map(a => q[a].toFixed(2)).join("/")); } }
    check("thumbs: on all five bodies each thumb's base pivot sits where measured thumbs have it (ContactPose, 5th to 95th percentile in the hand's frame; the game skeleton had it level with the back of the hand)", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join("; ")); }
  // the thumb's joints toward its back (BodyCore.fixThumbs step 2b): along the line across the thumb toward the nail (the
  // end bone's skin is flattest across the nail), the knuckle and end joint 30 to 45% of the way from the nail-side skin
  // to the pad, like the fingers' joints (the cross-section's middle had them 52 to 62%, the bone too near the pad, so a
  // bent thumb folded its skin as if at an extra joint); the base pivot under 50%; a second run moves under 1 mm
  const thumbDepth = (f, s) => { const F = handFrame(f, s), J = [1, 2, 3].map(j => pos(f.bones, "thumb_0" + j + "_" + s)), bi = f.bones.findIndex(b => b.name === "thumb_03_" + s), P = f.P, V = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const sh = i => { let x = 0; for (let j = 0; j < f.k; j++) if (f.idx[i * f.k + j] === bi) x += f.w[i * f.k + j]; return x; }; let tip = null, far = -1; const ep = [];
    for (let i = 0; i < P.length / 3; i++) if (sh(i) > 0.5) { const p = V(i); ep.push(p); const d = p.distanceTo(F.H); if (d > far) { far = d; tip = p; } }
    const ue = tip.clone().sub(J[2]).normalize(), e1 = new THREE.Vector3().crossVectors(ue, F.za).normalize(), e2 = new THREE.Vector3().crossVectors(ue, e1); let a = 0, b = 0, c = 0;
    for (const p of ep) { const v = p.clone().sub(J[2]), x = v.dot(e1), y = v.dot(e2); a += x * x; b += x * y; c += y * y; }
    const an = 0.5 * Math.atan2(2 * b, a - c), nail = new THREE.Vector3().crossVectors(ue, e1.clone().multiplyScalar(Math.cos(an)).addScaledVector(e2, Math.sin(an))).normalize(); if (nail.dot(F.za.clone().add(F.ya)) < 0) nail.negate();
    const ray = new THREE.Ray(), hit = new THREE.Vector3(), T = K.tri;
    return J.map((j, k) => { const u = (k < 2 ? J[k + 1] : tip).clone().sub(j).normalize(); if (k) u.add(j.clone().sub(J[k - 1]).normalize()).normalize(); const d = nail.clone().addScaledVector(u, -nail.dot(u)).normalize(); let up = Infinity, dn = Infinity;
      for (let t = 0; t < T.length; t += 3) { const A = V(T[t]); if (A.distanceTo(j) > 0.05) continue; const B = V(T[t + 1]), C = V(T[t + 2]);
        ray.set(j, d); if (ray.intersectTriangle(A, B, C, false, hit)) up = Math.min(up, hit.distanceTo(j)); ray.set(j, d.clone().negate()); if (ray.intersectTriangle(A, B, C, false, hit)) dn = Math.min(dn, hit.distanceTo(j)); }
      return up / (up + dn); }); };
  { const bad = [], seen = []; for (const [label, P] of bodies) { const f = Object.assign(BC.fitSkeleton(P), { P });
      for (const s of ["l", "r"]) { const x = thumbDepth(f, s); if (!(x[0] < 0.5 && x[1] >= 0.3 && x[1] <= 0.45 && x[2] >= 0.3 && x[2] <= 0.45)) bad.push(label + " " + s + " " + x.map(v => (v * 100).toFixed(0) + "%").join("/"));
        if (s === "l") seen.push(label.split(" ").pop() + " " + x.map(v => (v * 100).toFixed(0)).join("/") + "%"); }
      if (label === "a man") { const g = BC.fixThumbs(f.bones, P, f.idx, f.w, f.k, K.tri); const worst = g.moved.reduce((m, q) => Math.max(m, q.mm), 0); if (worst >= 1) bad.push("a man: a second run moved " + worst + " mm"); } }
    check("thumbback: on all five bodies each thumb's knuckle and end joint sit 30 to 45% of the way from the nail-side skin to the pad, like the fingers' joints, and the base pivot nearer the nail than the pad (the middle of the thumb had them at 52 to 62%: a bent thumb folded as if at an extra joint); a second run moves nothing", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : "base/knuckle/end " + seen.join("; ")); }
  // the thumb's base, finer (BodyCore.addHandDetail, as a body is saved out; thenar plan stage 3, owner's card 18 Dec 2026)
  { const bad = [], seen = []; for (const [label, P] of bodies) { const f = BC.fitSkeleton(P), d = BC.addHandDetail(f.bones, P, K.tri, f.idx, f.w, f.k);
      const edges = T => { const E = new Map(); for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + (e + 1) % 3], q = a < b ? a * 1e6 + b : b * 1e6 + a; E.set(q, (E.get(q) || 0) + 1); } let open = 0, over = 0; for (const c of E.values()) { if (c === 1) open++; if (c > 2) over++; } return [open, over]; };
      const [o0] = edges(K.tri), [o1, ov] = edges(d.T); let moved = 0, wsum = 0, far = 0; for (let i = 0; i < P.length; i++) if (d.P[i] !== P[i]) moved++;
      for (let i = 0; i < d.P.length / 3; i++) { let x = 0; for (let j = 0; j < f.k; j++) x += d.w[i * f.k + j]; if (Math.abs(x - 1) > 1e-4) wsum++; }
      for (let j = 0; j < d.added; j++) { const a = d.pairs[j * 2], b = d.pairs[j * 2 + 1]; let e = 0; for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(d.P[(d.n0 + j) * 3 + c] - (P[a * 3 + c] + P[b * 3 + c]) / 2)); far = Math.max(far, e); }
      if (!(d.added >= 300 && d.added <= 700 && d.n0 === P.length / 3 && o1 === o0 && ov === 0 && moved === 0 && wsum === 0 && far < 1e-6)) bad.push(label + ": +" + d.added + " points, open edges " + o0 + " -> " + o1 + ", shared by 3+ " + ov + ", old points moved " + moved + ", weights off " + wsum);
      seen.push(label.split(" ").pop() + " +" + d.added); }
    check("handdetail: on all five bodies the ball of the thumb and the web get finer skin as the body is saved out (300 to 700 new points for both hands, after the old ones; the old points unmoved, no gaps or edges shared by three triangles, every weight summing to 1, each new point at its edge's middle)", !bad.length, bad.length ? bad.slice(0, 3).join("; ") : seen.join("; ")); }
  // the hair slots and the thumb pad's helpers (BodyCore.addThumbHelpers, in fitSkeleton; thenar plan stage 4, owner's card
  // 18 Dec 2026): 155-172 the 18 hair slots as handoff_core.js has them (bare, under head, no skin), 173-176 the helpers
  { const HC = require(path.join(tmp, "handoff_core.js")), bad = [], seen = [];
    for (const [label, P] of bodies) { const f = BC.fitSkeleton(P), nm = f.bones.map(b => b.name), used = new Set(); for (let i = 0; i < f.idx.length; i++) if (f.w[i] > 0) used.add(f.idx[i]);
      if (f.bones.length !== 177) { bad.push(label + ": " + f.bones.length + " bones"); continue; }
      HC.HAIR_SLOTS.forEach((h, j) => { const b = f.bones[155 + j], par = f.bones[b.parent] && f.bones[b.parent].name, want = h === "hair_root" ? "head" : /_01$/.test(h) ? "hair_root" : HC.HAIR_SLOTS[j - 1];
        if (b.name !== h || b.kind !== "slot" || par !== want || used.has(155 + j)) bad.push(label + ": slot " + (155 + j) + " " + b.name); });
      BC.THUMB_HELPERS.names.forEach((h, j) => { const b = f.bones[173 + j]; if (b.name !== h || b.kind !== "helper" || f.bones[b.parent].name !== "hand_" + h.slice(-1)) bad.push(label + ": helper " + (173 + j) + " " + b.name); });
      let wsum = 0; for (let i = 0; i < P.length / 3; i++) { let x = 0; for (let j = 0; j < f.k; j++) x += f.w[i * f.k + j]; if (Math.abs(x - 1) > 1e-4) wsum++; } if (wsum) bad.push(label + ": " + wsum + " points' weights off 1");
      const share = [173, 174, 175, 176].map(hi => { let c = 0, mx = 0; for (let i = 0; i < P.length / 3; i++) { let x = 0; for (let j = 0; j < f.k; j++) if (f.idx[i * f.k + j] === hi) x += f.w[i * f.k + j]; if (x > 0.02) c++; mx = Math.max(mx, x); } return [c, mx]; });
      share.forEach(([c, mx], j) => { if (!(c >= 40 && mx >= 0.6)) bad.push(label + ": " + nm[173 + j] + " on " + c + " points, most " + mx.toFixed(2)); });
      const again = BC.addThumbHelpers(f.bones, P, f.idx, f.w, f.k, K.tri); if (again.added.length) bad.push(label + ": a second run added " + again.added.length);
      seen.push(label.split(" ").pop() + " pad " + share[0][0] + " pts (most " + share[0][1].toFixed(2) + ")"); }
    check("thumbhelpers: on all five bodies bones 155-172 are the 18 hair slots as handoff_core.js names them (bare, under head, no skin) and 173-176 the thumb pad's four helpers under their hands, each on 40 or more skin points and at least 0.6 at its middle, every weight summing to 1; a second run adds nothing (breaks thumbhelpers, helperweights, helperpeak)", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join("; ")); }
  // the helper rule (SKELETON.md "Helper bones", BodyCore.helperWorld) with the taught tables: the thumb's base turned about
  // its own joint on a man; the pad rises out of the palm and the fold sinks only as the thumb comes across
  { const P = bodies[1][1], f = BC.fitSkeleton(P), at = new Map(f.bones.map((b, i) => [b.name, i])), rest = f.bones.map(b => b.world), T3 = THREE, bad = [], seen = [];
    let lo = Infinity, hi = -Infinity; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } const ts = 0.99862 * (hi - lo) / 1.7267;
    let tabs = {}; try { tabs = require(path.join(tmp, "tools/teach_thumb_helpers.js")).teach().tool; } catch (e) { tabs = { error: String(e) }; }
    for (const s of ["l", "r"]) { const pl = BC.thumbHelperPlaces(f.bones, s, P, f.idx, f.w, f.k), t1 = at.get("thumb_01_" + s), c0 = new T3.Vector3(...pl.cmc), n = new T3.Vector3(...pl.nrm);
      const ax = new T3.Vector3(...pl.mcp).sub(c0).normalize().cross(n).normalize(), lift = (axis, deg) => { const Q = new T3.Matrix4().makeRotationAxis(axis, deg * Math.PI / 180), M = new T3.Matrix4().makeTranslation(c0.x, c0.y, c0.z).multiply(Q).multiply(new T3.Matrix4().makeTranslation(-c0.x, -c0.y, -c0.z));
        const posed = rest.map(x => x.slice()); posed[t1] = M.multiply(new T3.Matrix4().fromArray(rest[t1])).toArray();
        return ["h_thenar_" + s, "h_thumbweb_" + s].map(h => { const i = at.get(h), tb = BC.THUMB_HELPERS.tables && BC.THUMB_HELPERS.tables[h]; if (!tb || i === undefined) return NaN; const G = BC.helperWorld(tb, rest[i], posed, rest, at, ts); return 1000 * ((G[12] - rest[i][12]) * n.x + (G[13] - rest[i][13]) * n.y + (G[14] - rest[i][14]) * n.z); }); };
      const r0 = lift(ax, 0), a60 = lift(ax, 60), sp = lift(n, 30), bk = lift(ax, -20), same = JSON.stringify(tabs) === JSON.stringify(BC.THUMB_HELPERS.tables);
      if (!(Math.abs(r0[0]) < 0.1 && Math.abs(r0[1]) < 0.1 && a60[0] >= 11 && a60[0] <= 20 && a60[1] <= -3 && a60[1] >= -6 && Math.abs(sp[0]) < 3 && bk[0] > -3.5 && same)) bad.push(s + ": rest " + r0.map(v => v.toFixed(1)) + ", across 60 " + a60.map(v => v.toFixed(1)) + ", spread 30 " + sp.map(v => v.toFixed(1)) + ", back 20 " + bk.map(v => v.toFixed(1)) + " mm" + (same ? "" : "; tables differ from a fresh teaching"));
      if (s === "l") seen.push("pad/fold mm: rest " + r0.map(v => v.toFixed(1)).join("/") + ", across 60 deg " + a60.map(v => v.toFixed(1)).join("/") + ", spread 30 " + sp.map(v => v.toFixed(1)).join("/") + ", back 20 " + bk.map(v => v.toFixed(1)).join("/")); }
    check("helperrule: with the taught tables (body_core.js, the same as a fresh teaching by tools/teach_thumb_helpers.js) the pad stays put at rest, rises 11 to 20 mm and the fold sinks 3 to 6 mm with the thumb 60 degrees across the palm, the pad moves under 3 mm with the thumb spread 30 degrees and sinks under 3.5 mm with it pulled back 20 (breaks helperrule, helpertable)", !bad.length, bad.length ? bad.join("; ") : seen.join("; ")); }
  // the palm: a cup (the little finger's palm bone 25 degrees, the ring finger's 12, toward the palm about their own
  // axis across the palm), skinned on the processor
  const cup = (f, s) => { const at = new Map(f.bones.map((b, i) => [b.name, i])), D = f.bones.map(() => new THREE.Matrix4()), F = handFrame(f, s), nrm = F.za.clone().negate();
    const kids = i => f.bones.map((b, j) => j).filter(j => { for (let p = j; p >= 0; p = f.bones[p].parent) if (p === i) return true; return false; });
    for (const [g, deg] of [["ring", 12], ["pinky", 25]]) { const m = at.get(g + "_metacarpal_" + s); if (m === undefined) continue; const c = pos(f.bones, g + "_metacarpal_" + s), u = pos(f.bones, g + "_01_" + s).sub(c), ax = new THREE.Vector3().crossVectors(u, nrm).normalize();
      let R = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(ax, deg * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
      if (u.clone().applyMatrix4(new THREE.Matrix4().extractRotation(R)).sub(u).dot(nrm) < 0) R = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(ax, -deg * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
      for (const j of kids(m)) D[j] = R; }
    const Q = RC.skin(f.P, f.idx, f.w, D.map(m => m.elements), f.k), V = (X, i) => new THREE.Vector3(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    const th = pos(f.bones, "thumb_01_" + s), tip = f.bones.findIndex(b => b.name === "pinky_03_" + s); let ti = -1, far = -1;
    for (let i = 0; i < f.P.length / 3; i++) { let x = 0; for (let j = 0; j < f.k; j++) if (f.idx[i * f.k + j] === tip) x += f.w[i * f.k + j]; if (x > 0.5) { const d = V(f.P, i).distanceTo(F.H); if (d > far) { far = d; ti = i; } } }
    const nearer = V(f.P, ti).distanceTo(th) - V(Q, ti).distanceTo(th);
    const kn = pos(f.bones, "pinky_01_" + s), mid = F.H.clone().lerp(kn, 0.5), r = 0.6 * kn.distanceTo(F.H), on = new Uint8Array(f.P.length / 3); for (let i = 0; i < on.length; i++) on[i] = V(f.P, i).distanceTo(mid) < r ? 1 : 0;
    let worst = 0; const T = K.tri; for (let t = 0; t < T.length; t += 3) for (const [a, b] of [[T[t], T[t + 1]], [T[t + 1], T[t + 2]], [T[t + 2], T[t]]]) if (on[a] && on[b]) worst = Math.max(worst, V(Q, a).distanceTo(V(Q, b)) / (V(f.P, a).distanceTo(V(f.P, b)) || 1e-9));
    const want = F.H.clone().lerp(kn, 0.75), under = [...on.keys()].filter(i => on[i]).sort((a, b) => V(f.P, a).distanceTo(want) - V(f.P, b).distanceTo(want)).slice(0, 12);
    const um = under.reduce((a, i) => a + V(Q, i).distanceTo(V(f.P, i)), 0) / under.length, km = kn.clone().applyMatrix4(D[at.get("pinky_01_" + s)]).distanceTo(kn);
    return { nearer, worst, um, km }; };
  { const bad = [], seen = []; for (const [label, P] of bodies) { const f = Object.assign(BC.fitSkeleton(P), { P }), at = new Map(f.bones.map((b, i) => [b.name, i]));
      for (const s of ["l", "r"]) { const ok = ["ring", "pinky"].every(g => at.has(g + "_metacarpal_" + s) && f.bones[at.get(g + "_metacarpal_" + s)].parent === at.get("hand_" + s) && f.bones[at.get(g + "_01_" + s)].parent === at.get(g + "_metacarpal_" + s) && f.bones[at.get(g + "_metacarpal_" + s)].kind === "main");
        if (!ok) { bad.push(label + " " + s + " bones"); continue; } const c = cup(f, s);
        if (!(c.nearer > 0.004)) bad.push(label + " " + s + " the little fingertip only " + (c.nearer * 1000).toFixed(1) + " mm nearer the thumb");
        if (s === "l") seen.push(label.split(" ").pop() + " " + (c.nearer * 1000).toFixed(1) + " mm"); } }
    check("palm: on all five bodies each hand has its two palm bones (main bones under the hand, the ring and little fingers under them, at the end of the list), and a cup of the palm brings the little fingertip at least 4 mm nearer the thumb's base", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join("; ")); }
  { const bad = [], seen = []; for (const [label, P] of bodies) { const f = Object.assign(BC.fitSkeleton(P), { P }); if (!f.bones.some(b => b.name === "pinky_metacarpal_l")) { bad.push(label + " no palm bones"); continue; }
      for (const s of ["l", "r"]) { const c = cup(f, s); if (!(c.worst < 1.6 && c.um > 0.5 * c.km)) bad.push(label + " " + s + " stretch " + c.worst.toFixed(2) + ", palm moves " + (c.um * 1000).toFixed(1) + " of " + (c.km * 1000).toFixed(1) + " mm");
        if (s === "l") seen.push(label.split(" ").pop() + " " + c.worst.toFixed(2) + "x, " + (c.um * 1000).toFixed(0) + "/" + (c.km * 1000).toFixed(0) + " mm"); } }
    check("palmweights: in that cup no palm skin edge stretches past 1.6 times, and the palm under the little finger's knuckle moves at least half as far as the knuckle", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join("; ")); }
  { const f = BC.fitSkeleton(K.P), n0 = f.bones.length, again = BC.addPalmBones(f.bones, K.P, f.idx, f.w, f.k, K.tri), old = K.bones.every((b, i) => f.bones[i].name === b.name);
    check("palm: the skeleton's first 121 bones keep their numbers (the four palm bones come next, then the 30 swing slots, the 18 hair slots and the thumb pad's four helpers), and a second run adds nothing", old && n0 === K.bones.length + 4 + f.bones.filter(b => b.kind === "swing").length + 18 + 4 && !again.added.length && again.bones.length === n0, n0 + " bones"); }
  /* ---------- the shoulders (BodyCore.fixShoulders), in fitSkeleton ---------- */
  // each shoulder joint at the front-back centre of the shoulder's round cap (a sphere fitted here, by the check's own
  // code, to the skin within 75 mm of it, scaled to the body), moved forward 0 to 30 mm; each collarbone's start at least
  // 8 mm (scaled) inside the front skin; frame from the hips and the spine
  { const bad = [], seen = [], pinS = global.__clothpin; for (const [label, P] of bodies) {
      global.__clothpin = Object.assign({}, pinS || {}, { noShoulders: true }); const f0 = BC.fitSkeleton(P); global.__clothpin = pinS; const f = BC.fitSkeleton(P);
      const L = pos(f.bones, "thigh_l").sub(pos(f.bones, "thigh_r")).normalize(), U0 = pos(f.bones, "neck_01").sub(pos(f.bones, "pelvis")), z = U0.length() / 0.52, U = U0.clone().addScaledVector(L, -U0.dot(L)).normalize(), Fw = new THREE.Vector3().crossVectors(L, U);
      const n = P.length / 3, X = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      for (const [s, sy] of [["l", 1], ["r", -1]]) {
        const S = pos(f.bones, "upperarm_" + s), S0 = pos(f0.bones, "upperarm_" + s), mv = S.clone().sub(S0), fw = mv.dot(Fw);
        // the cap: least squares |p|^2 = 2 c.p + d over its points, in the body frame, solved by the normal equations
        const A = Array.from({ length: 4 }, () => new Array(5).fill(0)); let cnt = 0;
        for (let i = 0; i < n; i++) { const d = X(i).sub(S); if (d.length() < 0.075 * z && d.dot(U) > -0.05 * z && sy * d.dot(L) > -0.015 * z) { const q = X(i), r = [2 * q.dot(Fw), 2 * q.dot(L), 2 * q.dot(U), 1], b = q.lengthSq(); cnt++;
          for (let a = 0; a < 4; a++) { for (let c = 0; c < 4; c++) A[a][c] += r[a] * r[c]; A[a][4] += r[a] * b; } } }
        for (let c = 0; c < 4; c++) { let pv = c; for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r; [A[c], A[pv]] = [A[pv], A[c]]; for (let r = 0; r < 4; r++) if (r !== c) { const k2 = A[r][c] / A[c][c]; for (let e = c; e < 5; e++) A[r][e] -= k2 * A[c][e]; } }
        const off = A[0][4] / A[0][0] - S.dot(Fw);
        const C = pos(f.bones, "clavicle_" + s); let front = -Infinity; for (let i = 0; i < n; i++) { const d = X(i).sub(C); if (Math.abs(d.dot(L)) < 0.012 * z && Math.abs(d.dot(U)) < 0.012 * z) front = Math.max(front, X(i).dot(Fw)); }
        const depth = front - C.dot(Fw);
        if (!(Math.abs(off) < 0.001 * z && fw > -1e-6 && fw < 0.03 * z && mv.length() - Math.abs(fw) < 1e-6 && depth > 0.0079 * z && cnt > 8)) bad.push(label + " " + s + ": cap centre " + (off * 1000).toFixed(1) + " mm, moved " + (fw * 1000).toFixed(1) + ", collarbone " + (depth * 1000).toFixed(1) + " mm in");
        if (s === "l") seen.push(label.split(" ").pop() + " +" + (fw * 1000).toFixed(1) + " mm, collar " + (depth * 1000).toFixed(0) + " in"); }
      const again = BC.fixShoulders(f.bones, P); if (again.moved.length) bad.push(label + " a second run moves " + JSON.stringify(again.moved)); }
    check("shoulderfwd/clavback: on all five bodies each shoulder joint sits at the front-back centre of the shoulder's cap (within 1 mm; moved forward only, under 30 mm), each collarbone starts at least 8 mm inside the front skin, and a second run moves nothing", !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join("; ")); }
  // swing bones (cloth plan stage 6, 16 Dec 2026): 30 slots after the palm bones (125 to 154) on a man, a woman, a child and an
  // elder; the body's own skin never on them; 8 skirt chains of 3 under pelvis round the hips, each joint outside the body's
  // skin at its height (the chain's end within 2 cm of the ankles' height), 3 sleeve bones a side under the upper arm and forearm
  { const bad = [], seen = [];
    for (const [label, v] of [["a man", { gender: 1, age: 0.5 }], ["a woman", { gender: 0, age: 0.5, weight: 0.3 }], ["a child", BC.randomValues("child", 7)], ["an elder", BC.randomValues("elder", 3)]]) {
      const P = BC.makeBody(v).P, f = BC.fitSkeleton(P), sw = f.bones.map((b, i) => [b, i]).filter(([b]) => b.kind === "swing");
      if (sw.length !== 30 || sw[0][1] !== 125 || sw[29][1] !== 154) { bad.push(label + ": " + sw.length + " swing bones from " + (sw[0] || [0, -1])[1]); continue; }
      // (each in the slot the shared hand-off file names for it, handoff_core.js SWING_SLOTS: the game finds them by number)
      const HCS = require("../handoff_core.js").SWING_SLOTS, off = sw.filter(([b, i]) => HCS[i - 125] !== b.name).map(([b, i]) => i + " " + b.name); if (off.length) bad.push(label + ": not in their slots: " + off.slice(0, 3).join(", "));
      let on = 0; for (let i = 0; i < f.w.length; i++) if (f.w[i] > 0 && f.idx[i] >= 125 && f.idx[i] < 173) on++; if (on) bad.push(label + ": " + on + " skin weights on swing bones");
      const L = pos(f.bones, "thigh_l").sub(pos(f.bones, "thigh_r")).normalize(), U0 = pos(f.bones, "neck_01").sub(pos(f.bones, "pelvis")), U = U0.clone().addScaledVector(L, -U0.dot(L)).normalize();
      const hc = pos(f.bones, "thigh_l").add(pos(f.bones, "thigh_r")).multiplyScalar(0.5), ank = 0.5 * (pos(f.bones, "foot_l").dot(U) + pos(f.bones, "foot_r").dot(U));
      const chains = new Map(); for (const [b, i] of sw) { if (!b.swing) { bad.push(label + ": " + b.name + " without its chain"); continue; } if (!chains.has(b.swing.chain)) chains.set(b.swing.chain, []); chains.get(b.swing.chain).push(i); }
      const skirts = [...chains].filter(([c]) => /^skirt_/.test(c)); if (skirts.length !== 8 || skirts.some(([, ids]) => ids.length !== 3)) bad.push(label + ": skirt chains " + skirts.map(([c, ids]) => c + ":" + ids.length).join(","));
      let inside = 0, endOff = 0;
      for (const [, ids] of skirts) { if (f.bones[ids[0]].name && f.bones[f.bones[ids[0]].parent].name !== "pelvis") bad.push(label + ": " + f.bones[ids[0]].name + " not under pelvis");
        const js = ids.map(i => pos(f.bones, f.bones[i].name)), e = f.bones[ids[2]].world, X = new THREE.Vector3(e[0], e[1], e[2]).normalize(); js.push(js[2].clone().addScaledVector(X, f.bones[ids[2]].swing.len * U0.length()));
        endOff = Math.max(endOff, Math.abs(js[3].dot(U) - ank));
        for (const j of js.slice(1)) { const d = j.clone().sub(hc), dir = d.clone().addScaledVector(U, -d.dot(U)), r = dir.length(); dir.normalize(); let wide = 0;
          for (let i = 0; i < P.length / 3; i++) { const q = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(hc); if (Math.abs(q.dot(U) - d.dot(U)) > 0.01) continue; const h = q.clone().addScaledVector(U, -q.dot(U)); if (h.length() && h.clone().normalize().dot(dir) > 0.995) wide = Math.max(wide, h.dot(dir)); }
          if (r < wide - 0.005) inside++; } }
      if (inside) bad.push(label + ": " + inside + " skirt joints inside the body's skin"); if (endOff > 0.02) bad.push(label + ": a skirt chain ends " + (endOff * 100).toFixed(1) + " cm from the ankles' height");
      for (const s of ["l", "r"]) { const up = f.bones.find(b => b.name === "sw_sleeve_up_01_" + s), lo = ["sw_sleeve_lo_01_" + s, "sw_sleeve_lo_02_" + s].map(n => f.bones.find(b => b.name === n));
        if (!up || f.bones[up.parent].name !== "upperarm_" + s || lo.some(b => !b) || f.bones[lo[0].parent].name !== "lowerarm_" + s) bad.push(label + ": sleeve bones " + s + " missing or misplaced"); }
      seen.push(label.split(" ").pop() + " " + chains.size + " chains"); }
    check("swingslots/swingwide: swing bones on a man, a woman, a child and an elder: 30, numbered 125 to 154 in the shared slots (handoff_core.js), none on the body's skin; 8 skirt chains of 3 under pelvis, every joint outside the skin, each ending at the ankles' height (within 2 cm); 3 sleeve bones a side",
      !bad.length, bad.length ? bad.slice(0, 4).join("; ") : seen.join(", ")); }
  // every generated child (40 from New body's own random child, girls and boys) gets the shoulder fix: none is left with its
  // joint more than 1 mm (scaled) behind the cap's centre. At the old 20 mm limit 9 of these 40 (all girls) were skipped.
  { const skipped = []; let most = 0;
    for (let seed = 1; seed <= 40; seed++) { const v = BC.randomValues("child", seed * 7919), P = BC.makeBody(v).P, f = BC.fitSkeleton(P);
      const L = pos(f.bones, "thigh_l").sub(pos(f.bones, "thigh_r")).normalize(), U0 = pos(f.bones, "neck_01").sub(pos(f.bones, "pelvis")), z = U0.length() / 0.52, U = U0.clone().addScaledVector(L, -U0.dot(L)).normalize(), Fw = new THREE.Vector3().crossVectors(L, U);
      for (const [s, sy] of [["l", 1], ["r", -1]]) { const S = pos(f.bones, "upperarm_" + s), A = Array.from({ length: 4 }, () => new Array(5).fill(0));
        for (let i = 0; i < P.length / 3; i++) { const q = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), d = q.clone().sub(S); if (d.length() < 0.075 * z && d.dot(U) > -0.05 * z && sy * d.dot(L) > -0.015 * z) { const r = [2 * q.dot(Fw), 2 * q.dot(L), 2 * q.dot(U), 1], b = q.lengthSq(); for (let a = 0; a < 4; a++) { for (let c = 0; c < 4; c++) A[a][c] += r[a] * r[c]; A[a][4] += r[a] * b; } } }
        for (let c = 0; c < 4; c++) { let pv = c; for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r; [A[c], A[pv]] = [A[pv], A[c]]; for (let r = 0; r < 4; r++) if (r !== c) { const k2 = A[r][c] / A[c][c]; for (let e = c; e < 5; e++) A[r][e] -= k2 * A[c][e]; } }
        const off = A[0][4] / A[0][0] - S.dot(Fw); most = Math.max(most, off / z); if (off > 0.001 * z) skipped.push("seed " + seed + " " + s + " " + (off * 1000).toFixed(1) + " mm behind"); } }
    check("girlshoulders: all 40 generated children get the shoulder fix (each joint within 1 mm of its cap's centre; at the old 20 mm limit 9 girls were skipped)", !skipped.length, skipped.length ? skipped.length + " sides: " + skipped.slice(0, 3).join("; ") : "worst " + (most * 1000).toFixed(2) + " mm (scaled)"); }
  // a collarbone planted 20 mm outside the chest (as Mara's game body had it, 8 mm out): it goes back to 8 mm inside
  { const f = BC.fitSkeleton(K.P), b = f.bones.map(x => Object.assign({}, x, { world: Array.from(x.world) })), ci = b.findIndex(x => x.name === "clavicle_l");
    const L = pos(b, "thigh_l").sub(pos(b, "thigh_r")).normalize(), U0 = pos(b, "neck_01").sub(pos(b, "pelvis")), U = U0.clone().addScaledVector(L, -U0.dot(L)).normalize(), Fw = new THREE.Vector3().crossVectors(L, U), z = U0.length() / 0.52;
    const C0 = pos(b, "clavicle_l"); let front = -Infinity; for (let i = 0; i < K.P.length / 3; i++) { const q = new THREE.Vector3(K.P[i * 3], K.P[i * 3 + 1], K.P[i * 3 + 2]), d = q.clone().sub(C0); if (Math.abs(d.dot(L)) < 0.012 * z && Math.abs(d.dot(U)) < 0.012 * z) front = Math.max(front, q.dot(Fw)); }
    const push = front - C0.dot(Fw) + 0.02; for (let a = 0; a < 3; a++) b[ci].world[12 + a] += Fw.getComponent(a) * push;
    const r = BC.fixShoulders(b, K.P), depth = front - pos(r.bones, "clavicle_l").dot(Fw);
    check("clavback: a collarbone planted 20 mm outside the chest goes back to 8 mm inside the front skin (Mara's game body had hers 8 mm outside)", Math.abs(depth - 0.008 * z) < 2e-4, (depth * 1000).toFixed(1) + " mm inside"); }
  // tools/fix_knuckles.js on a file whose hidden skin is its own part: the same file with "<body>_under_clothes" added (its own copy of
  // the points and weights, its own skin on the same bones) must come out with the bones exactly as without it
  { const FK = require(path.join(tmp, "tools/fix_knuckles.js")), src = fs.readFileSync(path.join(tmp, "test_model/tobb_body.js"), "utf8"), a = Buffer.from(src.match(/= "([^"]+)"/)[1], "base64");
    const open = b => { const jl = b.readUInt32LE(12); return { J: JSON.parse(b.slice(20, 20 + jl).toString()), bin: Buffer.from(b.slice(28 + jl)) }; };
    const twin = share => { const { J, bin } = open(a), ni = J.nodes.findIndex(n => n.skin !== undefined), nd = J.nodes[ni], me = JSON.parse(JSON.stringify(J.meshes[nd.mesh])); let B = bin; while (B.length % 4) B = Buffer.concat([B, Buffer.alloc(1)]);
      const copy = k => { const A = J.accessors[k], V = J.bufferViews[A.bufferView], o = V.byteOffset || 0; J.bufferViews.push(Object.assign({}, V, { byteOffset: B.length })); B = Buffer.concat([B, B.slice(o, o + V.byteLength), Buffer.alloc((4 - V.byteLength % 4) % 4)]); J.accessors.push(Object.assign({}, A, { bufferView: J.bufferViews.length - 1 })); return J.accessors.length - 1; };
      const name = (nd.name || me.name || "body") + "_under_clothes", at = me.primitives[0].attributes; me.name = name; let skin = nd.skin;
      if (!share) { for (const k of Object.keys(at)) if (/POSITION|JOINTS|WEIGHTS/.test(k)) at[k] = copy(at[k]); const s2 = JSON.parse(JSON.stringify(J.skins[skin])); s2.inverseBindMatrices = copy(s2.inverseBindMatrices); J.skins.push(s2); skin = J.skins.length - 1; }
      J.meshes.push(me); J.nodes.push({ name, mesh: J.meshes.length - 1, skin }); J.scenes[J.scene || 0].nodes.push(J.nodes.length - 1); J.buffers[0].byteLength = B.length;
      let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]); const h = Buffer.alloc(20), c1 = Buffer.alloc(8); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + B.length, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4E4F534A, 16); c1.writeUInt32LE(B.length, 0); c1.writeUInt32LE(0x004E4942, 4); return Buffer.concat([h, js, c1, B]); };
    const read = (o, k, i, c, sz) => { const A = o.J.accessors[k], V = o.J.bufferViews[A.bufferView], b = (V.byteOffset || 0) + (A.byteOffset || 0), t = A.componentType, s = t === 5126 ? 4 : t === 5123 ? 2 : 1, q = b + i * (V.byteStride || s * sz) + c * s; return s === 4 ? o.bin.readFloatLE(q) : s === 2 ? o.bin.readUInt16LE(q) : o.bin.readUInt8(q); };
    const plain = open(FK.fixFile(a).glb), bad = [];
    for (const share of [true, false]) { const r = FK.fixFile(twin(share)), o = open(r.glb), what = share ? "shared" : "own copy"; let off = 0, dw = 0;
      for (const n of plain.J.nodes) { if (!n.name) continue; const m = o.J.nodes.find(q => q.name === n.name); for (const k of ["matrix", "translation", "rotation"]) if (n[k]) n[k].forEach((x, c) => { off = Math.max(off, Math.abs(x - ((m && m[k]) || [])[c]) || 0); }); }
      const sn = o.J.nodes.filter(n => n.skin !== undefined && n.mesh !== undefined), B0 = sn.find(n => !/_under_clothes/.test(n.name)), U = sn.find(n => /_under_clothes/.test(n.name)), ab = o.J.meshes[B0.mesh].primitives[0].attributes, au = o.J.meshes[U.mesh].primitives[0].attributes, sb = o.J.skins[B0.skin].joints, su = o.J.skins[U.skin].joints;
      for (let i = 0; i < o.J.accessors[ab.POSITION].count; i++) for (let c = 0; c < 4; c++) { const wb = read(o, ab.WEIGHTS_0, i, c, 4), wu = read(o, au.WEIGHTS_0, i, c, 4); if (Math.abs(wb - wu) > 1e-6 || (wb && sb[read(o, ab.JOINTS_0, i, c, 4)] !== su[read(o, au.JOINTS_0, i, c, 4)])) dw++; }
      if (r.report.length !== 1 || off > 1e-6 || dw) bad.push(what + ": " + r.report.length + " bodies moved, bones " + off.toFixed(5) + " off, " + dw + " weights unlike the body's"); }
    check("fixunder: tools/fix_knuckles.js moves the hands once on a file that carries the skin under the clothes as its own part, and that part takes the body's new weights (break fixunder)", bad.length === 0, bad.join("; ") || "bones as without it, weights the same"); }
  // tools/fix_knuckles.js on a file made before the fix (Tobb's body from the game, with the game skeleton of its own)
  { const FK = require(path.join(tmp, "tools/fix_knuckles.js")), src = fs.readFileSync(path.join(tmp, "test_model/tobb_body.js"), "utf8"), before = Buffer.from(src.match(/= "([^"]+)"/)[1], "base64");
    const r = FK.fixFile(before), again = FK.fixFile(r.glb);
    // the body at rest, as a file's bones and inverse bind matrices put it, and the knuckle's share of the way to the tip
    const rest = buf => { const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString()), bin = buf.slice(28 + jl), par = new Map(); J.nodes.forEach((n, i) => (n.children || []).forEach(c => par.set(c, i)));
      const loc = n => n.matrix ? new THREE.Matrix4().fromArray(n.matrix) : new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1])));
      const wor = i => { const m = loc(J.nodes[i]); for (let q = par.get(i); q !== undefined; q = par.get(q)) m.premultiply(loc(J.nodes[q])); return m; };
      const ni = J.nodes.findIndex(n => n.skin !== undefined), sk = J.skins[J.nodes[ni].skin], at = J.meshes[J.nodes[ni].mesh].primitives[0].attributes;
      const F = (a, i, c, size) => { const A = J.accessors[a], V = J.bufferViews[A.bufferView], o = (V.byteOffset || 0) + (A.byteOffset || 0), ct = A.componentType;
        const x = ct === 5126 ? bin.readFloatLE(o + (i * size + c) * 4) : ct === 5123 ? bin.readUInt16LE(o + (i * size + c) * 2) : bin.readUInt8(o + i * size + c); return A.normalized ? x / (ct === 5123 ? 65535 : 255) : x; };
      const J0 = (i, c) => { const A = J.accessors[at.JOINTS_0], V = J.bufferViews[A.bufferView], o = (V.byteOffset || 0) + (A.byteOffset || 0); return A.componentType === 5121 ? bin.readUInt8(o + i * 4 + c) : bin.readUInt16LE(o + (i * 4 + c) * 2); };
      const Mx = sk.joints.map((j, b) => wor(j).multiply(new THREE.Matrix4().fromArray(Array.from({ length: 16 }, (_, c) => F(sk.inverseBindMatrices, b, c, 16))))), n = J.accessors[at.POSITION].count, P = new Float32Array(n * 3), v = new THREE.Vector3(), o = new THREE.Vector3();
      for (let i = 0; i < n; i++) { o.set(0, 0, 0); let sw = 0; for (let c = 0; c < 4; c++) { const x = F(at.WEIGHTS_0, i, c, 4); sw += x; if (x) o.addScaledVector(v.set(F(at.POSITION, i, 0, 3), F(at.POSITION, i, 1, 3), F(at.POSITION, i, 2, 3)).applyMatrix4(Mx[J0(i, c)]), x); } o.multiplyScalar(1 / (sw || 1)); P[i * 3] = o.x; P[i * 3 + 1] = o.y; P[i * 3 + 2] = o.z; }
      const bones = sk.joints.map(j => ({ name: J.nodes[j].name, world: wor(j).toArray() })), idx = new Uint16Array(n * 4), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { idx[i * 4 + c] = J0(i, c); w[i * 4 + c] = F(at.WEIGHTS_0, i, c, 4); }
      const nums = knuckleNumbers({ bones, idx, w, k: 4, P }); return { P, at: nums.find(x => x.g === "index" && x.s === "l").at, all: nums }; };
    const A = rest(before), B = rest(r.glb); let moved = 0; for (let i = 0; i < A.P.length; i++) moved = Math.max(moved, Math.abs(A.P[i] - B.P[i]));
    const inRange = B.all.every(x => x.at >= KN_RANGE[x.g][0] && x.at <= KN_RANGE[x.g][1]);
    const Jf = (buf => JSON.parse(buf.slice(20, 20 + buf.readUInt32LE(12)).toString()))(r.glb), nm = new Map(Jf.nodes.map((n, i) => [n.name, i])), skf = Jf.skins[Jf.nodes.find(n => n.skin !== undefined).skin];
    const palmOk = ["l", "r"].every(s => ["ring", "pinky"].every(g => nm.has(g + "_metacarpal_" + s) && skf.joints.includes(nm.get(g + "_metacarpal_" + s)) && (Jf.nodes[nm.get("hand_" + s)].children || []).includes(nm.get(g + "_metacarpal_" + s)) && (Jf.nodes[nm.get(g + "_metacarpal_" + s)].children || []).includes(nm.get(g + "_01_" + s))));
    check("fixfile: tools/fix_knuckles.js on a file made before the fix (Tobb's body from the game) moves his eight knuckles to where measured hands have them, adds the palm's two bones a hand (the ring and little fingers under them), moves his shoulder joints (fixshoulders), the body at rest does not move (within 0.05 mm), and a second run finds nothing to move", r.report.length === 1 && inRange && palmOk && moved < 5e-5 && !again.report.length && /upperarm_l/.test(r.report[0] || ""), "index " + A.at.toFixed(3) + " -> " + B.at.toFixed(3) + ", " + skf.joints.length + " bones, rest moved " + (moved * 1000).toFixed(3) + " mm, " + (r.report[0] || "nothing moved").slice(0, 60)); }

  /* ---------- part 2: the page ---------- */
  const { chromium } = require("playwright");
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true }), pg = await ctx.newPage(), errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html"));
  await pg.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} const g = document.querySelector("#guide"); if (g) g.hidden = true; });
  await pg.selectOption("#nbKind", "woman"); await pg.click("#nbRandom");
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body"), null, { timeout: 120000 }); await pg.waitForTimeout(300);
  const s1 = await pg.evaluate(() => { const A = window.__clothpinApi, b = A.rigBody(); return { bodies: window.__clothpin.pieces.filter(p => p.role === "body").length, auto: !!(b && b.rig.auto), bones: b ? b.rig.skel.bones.length : 0, k: b ? b.rig.k : 0, status: document.getElementById("poseStatus").textContent, kept: window.__clothpin.files.some(f => /^new_body_/.test(f.name)) }; });
  check("autoskel: New body makes a body with the game skeleton in it (177 bones: the palm's four, the 30 swing bones, the 18 hair slots and the thumb pad's four helpers; eight weights a point) and the card says so", s1.bodies === 1 && s1.auto && s1.bones === 177 && s1.k === 8 && /game skeleton/.test(s1.status), JSON.stringify(s1));
  check("New body: the body is kept with the work like any loaded file", s1.kept);
  // a second New body replaces the first
  await pg.selectOption("#nbKind", "child"); await pg.click("#nbRandom"); await pg.waitForTimeout(300);
  await pg.waitForFunction(() => window.__clothpin.pieces.filter(p => /new_body_child/.test(p.file)).length > 0, null, { timeout: 120000 }).catch(() => {});
  const s2 = await pg.evaluate(() => { const S = window.__clothpin, body = S.pieces.filter(p => p.role === "body"); const bb = body[0] ? new THREE.Box3().setFromObject(body[0].mesh) : null; return { bodies: body.length, file: body[0] && body[0].file, height: bb ? bb.max.y - bb.min.y : 0, hidden: S.pieces.filter(p => p.role === "hidden").length }; });
  check("nbreplace: a second New body replaces the first (the old one hidden), and a child is a child's height", s2.bodies === 1 && /child/.test(s2.file) && s2.hidden === 1 && s2.height > 1.0 && s2.height < 1.6, JSON.stringify(s2));
  // the export: 121 bones and all eight weights a point
  const [dl] = await Promise.all([pg.waitForEvent("download", { timeout: 60000 }).catch(() => null), pg.click("#export")]);
  const glb = dl ? fs.readFileSync(await dl.path()) : null;
  const ex = glb ? await pg.evaluate(async b64 => {
    const u8 = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), gltf = await new Promise((res, rej) => new THREE.GLTFLoader().parse(u8.buffer, "", res, rej));
    let body = null; gltf.scene.traverse(o => { if (o.isSkinnedMesh && o.name === "body") body = o; }); if (!body) return { none: true };
    const g = body.geometry, w0 = g.attributes.skinWeight, w1 = g.attributes.weights_1, names = body.skeleton.bones.map(b => b.name); let bad = 0, used8 = 0;
    return { bones: names.length, twist: names.includes("upperarm_twist_01_l"), helper: names.includes("h_bicep_l"), second: !!w1, points: g.attributes.position.count, mark: body.userData.handDetail || 0 };
  }, glb.toString("base64")) : { none: true };
  // the thumb's base, finer, in the file (marked), and a body saved this way before is not split again
  { await pg.evaluate(() => { const b = window.__clothpin.pieces.find(p => p.role === "body"); b.mesh.userData.handDetail = 1; });
    const [dl2] = await Promise.all([pg.waitForEvent("download", { timeout: 60000 }).catch(() => null), pg.click("#export")]);
    const g2 = dl2 ? fs.readFileSync(await dl2.path()) : null; let p2 = -1;
    if (g2) { const jl = g2.readUInt32LE(12), J = JSON.parse(g2.slice(20, 20 + jl).toString()), node = J.nodes.find(n => n.name === "body" && n.mesh !== undefined); p2 = J.accessors[J.meshes[node.mesh].primitives[0].attributes.POSITION].count; }
    await pg.evaluate(() => { const b = window.__clothpin.pieces.find(p => p.role === "body"); delete b.mesh.userData.handDetail; });
    check("handdetail: the saved body has the finer thumb base (13,380 points and 300 to 700 more, marked in the file), and a body saved this way before is saved as it is (break handdetailtwice)", ex.points === 13380 + ex.mark && ex.mark >= 300 && ex.mark <= 700 && p2 === 13380, "points " + ex.points + ", marked +" + ex.mark + "; again " + p2); }
  // the weights as written in the file (three.js rescales the first four to 1 when it loads, so they are read here)
  if (glb) { const jl = glb.readUInt32LE(12), J = JSON.parse(glb.slice(20, 20 + jl).toString()), bin = glb.slice(20 + jl + 8);
    const acc = i => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0); return new Float32Array(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * 16)); };
    const m = J.meshes[J.nodes.find(n => n.name === "body" && n.mesh !== undefined).mesh].primitives[0].attributes, a0 = acc(m.WEIGHTS_0), a1 = m.WEIGHTS_1 !== undefined ? acc(m.WEIGHTS_1) : null;
    let bad = 0, used8 = 0; for (let i = 0; i < a0.length / 4; i++) { let s = a0[i * 4] + a0[i * 4 + 1] + a0[i * 4 + 2] + a0[i * 4 + 3]; if (a1) { const t = a1[i * 4] + a1[i * 4 + 1] + a1[i * 4 + 2] + a1[i * 4 + 3]; s += t; if (t > 1e-4) used8++; } if (Math.abs(s - 1) > 2e-3) bad++; }
    Object.assign(ex, { bad, used8 }); }
  // every bone at scale 1 in the file, so other tools show the body its real size at rest
  if (glb) { const jl = glb.readUInt32LE(12), J = JSON.parse(glb.slice(20, 20 + jl).toString()), bin = glb.slice(20 + jl + 8), sk = J.skins[0], a = J.accessors[sk.inverseBindMatrices], v = J.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0);
    const I = new Float32Array(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * 64)); let worst = 0;
    for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(Math.hypot(I[i * 16 + c * 4], I[i * 16 + c * 4 + 1], I[i * 16 + c * 4 + 2]) - 1));
    for (const n of J.nodes) if (n.scale) worst = Math.max(worst, ...n.scale.map(x => Math.abs(x - 1)));
    check("bonescale: every bone in the export is at scale 1 (other tools show the body its real size at rest)", worst < 1e-4, "worst " + worst.toExponential(2)); }
  check("eight: the export carries the 177 bones (twist, helper, palm, swing, hair slot and thumb pad bones too) and all eight weights a point, summing to 1", ex.bones === 177 && ex.twist && ex.helper && ex.second && ex.bad === 0 && ex.used8 > 1000, JSON.stringify(ex));
  // the knuckles in the page and in the file: the child's rig has them where measured hands do, and the file's bones
  // (read back from its inverse bind matrices) have the same wrist-to-knuckle lengths as the page's
  const kn = await pg.evaluate(() => { const b = window.__clothpinApi.rigBody(), sk = b.rig.skel.bones, at = n => { const W = sk.find(x => x.name === n).world; return new THREE.Vector3(W[12], W[13], W[14]); };
    return { moved: (b.rig.knuckles || []).length, len: ["index", "middle", "ring", "pinky"].map(f => at("hand_l").distanceTo(at(f + "_01_l"))) }; });
  if (glb) { const jl = glb.readUInt32LE(12), J = JSON.parse(glb.slice(20, 20 + jl).toString()), bin = glb.slice(20 + jl + 8), sk = J.skins[0], a = J.accessors[sk.inverseBindMatrices], v = J.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0);
    const I = new Float32Array(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * 64)), at = n => { const j = sk.joints.findIndex(x => J.nodes[x].name === n); return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(I.slice(j * 16, j * 16 + 16)).invert()); };
    kn.file = ["index", "middle", "ring", "pinky"].map(f => at("hand_l").distanceTo(at(f + "_01_l"))); }
  check("knuckles: in the page, New body's child has its eight knuckles and sixteen other finger joints moved, and the exported file's bones have the same wrist-to-knuckle lengths (within 0.1 mm)", kn.moved === 24 && kn.file && kn.len.every((x, i) => Math.abs(x - kn.file[i]) < 1e-4), "moved " + kn.moved + ", page " + kn.len.map(x => (x * 1000).toFixed(1)).join("/") + " mm, file " + (kn.file || []).map(x => (x * 1000).toFixed(1)).join("/") + " mm");
  // a body that comes with the game skeleton of its own (Tobb's, from the game) gets the same knuckles, once
  const tk = await pg.evaluate(async () => { const A = window.__clothpinApi, S = window.__clothpin; await new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "test_model/tobb_body.js"; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
    const b64 = window.MeshTailorTestModel["Tobb_body.glb"], u8 = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); for (const p of S.pieces) if (p.role === "body") p.role = "hidden";
    await A.openFiles([new File([u8], "Tobb_body.glb")], { inPlace: true, quiet: true }); const b = A.rigBody(); if (!b) return { none: true };
    const sk = b.rig.skel.bones, at = n => { const W = sk.find(x => x.name === n).world; return new THREE.Vector3(W[12], W[13], W[14]); }, P = b.mesh.geometry.attributes.position.array, K = b.rig.k || 4, c = sk.findIndex(x => x.name === "index_03_l");
    let tip = null, far = -1; for (let i = 0; i < P.length / 3; i++) { let x = 0; for (let j = 0; j < K; j++) if (b.rig.idx[i * K + j] === c) x += b.rig.w[i * K + j]; if (x < 0.5) continue; const p = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), d = p.distanceToSquared(at("index_03_l")); if (d > far) { far = d; tip = p; } }
    const H = at("hand_l"), A1 = at("index_01_l"), B = at("index_02_l"), C = at("index_03_l"), L = A1.distanceTo(H) + B.distanceTo(A1) + C.distanceTo(B) + tip.distanceTo(C);
    A.rigBody(); return { own: !b.rig.auto, moved: (b.rig.knuckles || []).length, at: A1.distanceTo(H) / L, again: sk.find(x => x.name === "index_01_l").world[12] === at("index_01_l").x }; });
  check("rigknuckles: Tobb's body, which comes with the game skeleton of its own, gets his eight knuckles moved to where measured hands have them (index 0.477 to 0.531 of the way from wrist to fingertip) and his other finger joints sunk into his fingers (24 joints in all)", tk.own && tk.moved === 24 && tk.at > 0.477 && tk.at < 0.531, JSON.stringify(tk));
  // the poses work on it
  await pg.click('#poseList button[data-pose="crouch"]'); await pg.waitForTimeout(300);
  const pv = await pg.evaluate(() => { const v = window.__clothpinApi.poseView(); return v ? v.name : document.getElementById("poseStatus").textContent; });
  check("game skeleton: the pose check poses the new body", pv === "crouch", pv);
  // a body with 13,380 points but other triangles gets no skeleton
  const s3 = await pg.evaluate(async () => { const A = window.__clothpinApi, S = window.__clothpin;
    const b = BodyCore.makeBody({ gender: 1, age: 0.5 }), T = Uint32Array.from(b.T); for (let t = 0; t < T.length; t += 3) T[t] = (T[t] + 17) % 13380;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(b.P, 3)); g.setIndex(new THREE.BufferAttribute(T, 1)); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); m.name = "body";
    const bytes = await A.glbOf(m); for (const p of S.pieces) if (p.role === "body") p.role = "hidden"; await A.openFiles([new File([bytes], "other_body.glb")], { inPlace: true, quiet: true });
    return { rig: !!A.rigBody() }; });
  check("mhpoints: in the page, a body with 13,380 points but its own triangles is left without bones", !s3.rig, JSON.stringify(s3));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all body checks pass");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
