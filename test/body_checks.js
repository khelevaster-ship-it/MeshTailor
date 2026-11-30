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
  // the export keeps only four of the eight weights a point
  // the bones go out with the game skeleton's 0.01 scale (Blender shows the body 100 times too big at rest)
  bonescale: ["app.js", "if (!S.keepBoneScale) for (const m of W)", "if (false) for (const m of W)"],
  eight: ["app.js", "if (exact && K > 4 && !S.noEightWeights) {", "if (false) {"],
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
  { const f = BC.fitSkeleton(K.P); let worst = 0; f.bones.forEach((b, i) => { worst = Math.max(worst, new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(b.world)).distanceTo(heads[i])); });
    check("skelfit: on the body it was made on, the skeleton comes back where it was (within 0.5 mm)", worst < 5e-4, (worst * 1000).toFixed(3) + " mm"); }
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
  check("autoskel: New body makes a body with the game skeleton in it (121 bones, eight weights a point) and the card says so", s1.bodies === 1 && s1.auto && s1.bones === 121 && s1.k === 8 && /game skeleton/.test(s1.status), JSON.stringify(s1));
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
    return { bones: names.length, twist: names.includes("upperarm_twist_01_l"), helper: names.includes("h_bicep_l"), second: !!w1 };
  }, glb.toString("base64")) : { none: true };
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
  check("eight: the export carries the 121 bones (twist and helper bones too) and all eight weights a point, summing to 1", ex.bones === 121 && ex.twist && ex.helper && ex.second && ex.bad === 0 && ex.used8 > 1000, JSON.stringify(ex));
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
