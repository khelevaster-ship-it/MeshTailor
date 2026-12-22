// Bones and pose check (rig_core.js and its part of app.js): the body's skeleton carried into the export with its
// weights copied onto every piece, and poses that work on any skeleton from any rest pose.
//   node test/rig_checks.js        BREAK=<name> breaks one part on purpose; each must fail its check.
// Part 1 runs in node: bone names of nine skeleton families, and the same pose on all of them (T and A rest, facing
// either way) puts the hands, knees and feet in the same places. Part 2 runs the page (Chromium, opened from disk):
// a test figure with a sleeve, a too-tight sleeve and a bracelet, exported, bent, posed, and joints clicked.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  // the body's bones are dropped when it loads (the old behaviour): nothing to rig
  rigkeep: ["app.js", "if (!S.noRig) rig = captureRig(src, g);", ""],
  // each bone kept where it sits in its parent, not in the world: the exported skeleton is in the wrong place
  rigrest: ["app.js", "world: b.matrixWorld.toArray()", "world: b.matrix.toArray()"],
  // no weights copied from the body: everything hangs on the first bone and stays behind when the arm moves
  rigcopy: ["rig_core.js", "if (h) for (let c = 0; c < 3; c++)", "if (false) for (let c = 0; c < 3; c++)"],
  // no smoothing: where two bones meet, a garment's weight jumps from one to the other and the cloth tears
  rigsmooth: ["rig_core.js", "const rounds = opts.smooth === undefined ? 6 : opts.smooth;", "const rounds = 0;"],
  // a solid piece gets mixed weights like cloth, so a bracelet bends
  rigsolid: ["app.js", 'const rigid = p.role === "solid" && !S.noRigidSolids && (p.fit', "const rigid = false && (p.fit"],
  // a garment still set to Solid (everything comes in Solid) goes out stiff on one bone, so a leg goes through a skirt
  garmentbend: ["app.js", 'p.guess !== "cloth" || !!S.noGarmentBend);', "true);"],
  // Mixamo's "UpLeg" is not read as a thigh
  rignames: ["rig_names.js", '["thigh", /^(thigh|upleg|', '["thigh", /^(thigh|'],
  // forward is not checked against the toes, so a figure facing the other way crouches backwards
  rigfacing: ["rig_core.js", "if (s < 0) fwd.negate();", ""],
  // the pose assumes a T rest pose instead of measuring where each bone points now
  rigrestpose: ["rig_core.js", "q.setFromUnitVectors(cur, want);", "q.setFromUnitVectors(F.side.clone().multiplyScalar(outSign), want);"],
  // Export facing +X does nothing: the figure goes out facing the standard way
  nofacex: ["app.js", "const R = exact && S.exportFaceX ?", "const R = false ?"],
  // a click takes the bone farthest from it, not the nearest
  rigclick: ["rig_names.js", "if (e < d) { d = e; k = i; }", "if (e > d || d === Infinity) { d = e; k = i; }"],
  // the clicked joints are not kept with the work
  rigsave: ["app.js", "joints: S.noJointSave ? null : S.jointsByClick,", "joints: null,"],
  // in the pose check a left click still reaches the tools (Grab picks a hidden piece up)
  posecalm: ["app.js", "    if (poseView) { drag = { kind: \"rotate\" }; return; }\n", ""],
  // the way the body's triangles face is taken as it comes, so a body wound inward has every fitted point "inside"
  rigwinding: ["rig_core.js", "facing: out < 0 && !S_noFacing() ? -1 : 1", "facing: 1"],
  // the posed copy is drawn in the rest pose (three.js r128 needs skinning switched on in the material)
  // Show me the joints is offered even where every bone is known by name
  jointshide: ["app.js", "on || S.alwaysJointsButton ?", "true ?"],
  // joint clicking and Pin a note can both be on, and joint clicking takes the clicks
  modeswap: [["app.js", "pinNotes.active() && !S.noModeSwap)", "pinNotes.active() && false)"], ["app.js", "S.jointClick && !S.noModeSwap)", "S.jointClick && false)"]],
  posedraw: ["app.js", "c.skinning = true;", ""],
  // the pose check never finds cloth in the body
  posecount: ["rig_core.js", "if (d < -tol) out.push(i);", ""],
  // the shoulder girdle never follows the arm (the old behaviour: the arm turns alone)
  girdleoff: ["rig_core.js", "const GIRDLE = { on: true,", "const GIRDLE = { on: false,"],
  // the girdle measured from a T rest instead of the arm's loaded rest, so a body loaded in an A pose moves its shoulders
  girdlerest: ["rig_core.js", "[e0, p0] = armAngles(rest0, F, out)", "[e0, p0] = [90, 0]"],
  // no limits on the collar
  girdlelimit: ["rig_core.js", "du = Math.min(Math.max(r1[0] - r0[0], GIRDLE.up[0]), GIRDLE.up[1]), df = Math.min(Math.max(r1[1] - r0[1], GIRDLE.fwd[0]), GIRDLE.fwd[1])", "du = r1[0] - r0[0], df = r1[1] - r0[1]"],
  // a tool key in the pose check leaves the posed copy up while the key edits the hidden fitting
  poseclose: ["app.js", "    if (poseView && !/^(Arrow|Page|Home|End|Shift|Control|Alt|Meta)/.test(k) && k !== \" \") closePose();\n", ""],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

// the test figure: bones (and, with opt.mesh, a body of tubes and three garments) built in THREE. Names from one
// skeleton family; rest "T" or "A"; facing 1 (+Z) or -1 (turned round). Must stay self-contained: it also runs in
// the page (passed as text)
function buildFigure(THREE, opt) {
  const NAMES = {
    makehuman: { hips: "root", spine: "spine03", chest: "spine01", neck: "neck01", head: "head", clav: "clavicle.{S}", upperarm: "upperarm01.{S}", twist: "upperarm02.{S}", forearm: "lowerarm01.{S}", hand: "wrist.{S}", thigh: "upperleg01.{S}", shin: "lowerleg01.{S}", foot: "foot.{S}", toe: "toe1-1.{S}" },
    mixamo: { hips: "mixamorig:Hips", spine: "mixamorig:Spine", chest: "mixamorig:Spine2", neck: "mixamorig:Neck", head: "mixamorig:Head", clav: "mixamorig:#Shoulder", upperarm: "mixamorig:#Arm", forearm: "mixamorig:#ForeArm", hand: "mixamorig:#Hand", thigh: "mixamorig:#UpLeg", shin: "mixamorig:#Leg", foot: "mixamorig:#Foot", toe: "mixamorig:#ToeBase" },
    mixamoplain: { hips: "Hips", spine: "Spine", chest: "Spine02", neck: "neck", head: "Head", clav: "#Shoulder", upperarm: "#Arm", forearm: "#ForeArm", hand: "#Hand", thigh: "#UpLeg", shin: "#Leg", foot: "#Foot", toe: "#ToeBase" },
    unreal: { hips: "pelvis", spine: "spine_01", chest: "spine_03", neck: "neck_01", head: "head", clav: "clavicle_{s}", upperarm: "upperarm_{s}", leaf: "upperarm_twist_01_{s}", forearm: "lowerarm_{s}", hand: "hand_{s}", thigh: "thigh_{s}", shin: "calf_{s}", foot: "foot_{s}", toe: "ball_{s}" },
    rigify: { hips: "DEF-spine", spine: "DEF-spine.001", chest: "DEF-spine.003", neck: "DEF-spine.004", head: "DEF-spine.006", clav: "DEF-shoulder.{S}", upperarm: "DEF-upper_arm.{S}", forearm: "DEF-forearm.{S}", hand: "DEF-hand.{S}", thigh: "DEF-thigh.{S}", shin: "DEF-shin.{S}", foot: "DEF-foot.{S}", toe: "DEF-toe.{S}" },
    vrm: { hips: "J_Bip_C_Hips", spine: "J_Bip_C_Spine", chest: "J_Bip_C_Chest", neck: "J_Bip_C_Neck", head: "J_Bip_C_Head", clav: "J_Bip_{S}_Shoulder", upperarm: "J_Bip_{S}_UpperArm", forearm: "J_Bip_{S}_LowerArm", hand: "J_Bip_{S}_Hand", thigh: "J_Bip_{S}_UpperLeg", shin: "J_Bip_{S}_LowerLeg", foot: "J_Bip_{S}_Foot", toe: "J_Bip_{S}_ToeBase" },
    vrm1: { hips: "hips", spine: "spine", chest: "chest", neck: "neck", head: "head", clav: "#Shoulder", upperarm: "#UpperArm", forearm: "#LowerArm", hand: "#Hand", thigh: "#UpperLeg", shin: "#LowerLeg", foot: "#Foot", toe: "#Toes" },
    cc: { hips: "CC_Base_Hip", spine: "CC_Base_Waist", chest: "CC_Base_Spine02", neck: "CC_Base_NeckTwist01", head: "CC_Base_Head", clav: "CC_Base_{S}_Clavicle", upperarm: "CC_Base_{S}_Upperarm", forearm: "CC_Base_{S}_Forearm", hand: "CC_Base_{S}_Hand", thigh: "CC_Base_{S}_Thigh", shin: "CC_Base_{S}_Calf", foot: "CC_Base_{S}_Foot", toe: "CC_Base_{S}_ToeBase" },
    biped: { hips: "Bip01 Pelvis", spine: "Bip01 Spine", chest: "Bip01 Spine2", neck: "Bip01 Neck", head: "Bip01 Head", clav: "Bip01 {S} Clavicle", upperarm: "Bip01 {S} UpperArm", forearm: "Bip01 {S} Forearm", hand: "Bip01 {S} Hand", thigh: "Bip01 {S} Thigh", shin: "Bip01 {S} Calf", foot: "Bip01 {S} Foot", toe: "Bip01 {S} Toe0" },
  };
  const scheme = NAMES[opt.names] || null, A = opt.rest === "A", F = opt.facing || 1, c45 = Math.SQRT1_2;
  let seq = 0;
  const nameOf = (role, side) => {
    if (!scheme) return "b" + String(seq++).padStart(2, "0");
    let n = scheme[role]; if (!n) return null; if (!side) return n; if (opt.swapLR) side = side === "L" ? "R" : "L";
    if (n.includes("#")) return n.replace("#", opt.names === "vrm1" ? (side === "L" ? "left" : "right") : (side === "L" ? "Left" : "Right"));
    return n.replace("{S}", side).replace("{s}", side.toLowerCase());
  };
  // joints in a T pose facing +Z
  const J = [["hips", null, [0, 1.0, 0]], ["spine", "hips", [0, 1.15, 0]], ["chest", "spine", [0, 1.35, 0]], ["neck", "chest", [0, 1.52, 0]], ["head", "neck", [0, 1.62, 0]]];
  for (const s of ["L", "R"]) { const x = s === "L" ? 1 : -1;
    J.push(["clav_" + s, "chest", [0.03 * x, 1.45, 0]], ["upperarm_" + s, "clav_" + s, [0.18 * x, 1.45, 0]]);
    if (scheme && scheme.twist) J.push(["twist_" + s, "upperarm_" + s, [0.32 * x, 1.45, 0]], ["forearm_" + s, "twist_" + s, [0.46 * x, 1.45, 0]]);
    else J.push(["forearm_" + s, "upperarm_" + s, [0.46 * x, 1.45, 0]]);
    if (scheme && scheme.leaf) J.push(["leaf_" + s, "upperarm_" + s, [0.3 * x, 1.45, 0]]);
    J.push(["hand_" + s, "forearm_" + s, [0.72 * x, 1.45, 0]], ["thigh_" + s, "hips", [0.1 * x, 0.95, 0]], ["shin_" + s, "thigh_" + s, [0.1 * x, 0.52, 0]], ["foot_" + s, "shin_" + s, [0.1 * x, 0.08, 0]], ["toe_" + s, "foot_" + s, [0.1 * x, 0.02, 0.14]]);
  }
  const ARM = new Set(["upperarm", "twist", "leaf", "forearm", "hand"]);
  const place = (p, role) => { let [x, y, z] = p; const s = role ? role.split("_")[1] : "";
    if (A && role && ARM.has(role.split("_")[0])) { const sx = s === "L" ? 0.18 : -0.18, dx = x - sx, dy = y - 1.45; x = sx + dx * c45 + 0 * dy; y = 1.45 - Math.abs(dx) * c45; }
    return [x * F, y, z * F]; };
  const ends = { head: [0, 1.8, 0], hand_L: [0.88, 1.45, 0], hand_R: [-0.88, 1.45, 0], toe_L: [0.1, 0.02, 0.2], toe_R: [-0.1, 0.02, 0.2] };
  const bones = [], byRole = {}, joints = {};
  for (const [role, par, p] of J) {
    const [base, side] = role.split("_"), b = new THREE.Bone(); b.name = nameOf(base === "twist" ? "twist" : base === "leaf" ? "leaf" : base, side) || role;
    const w = place(p, role); joints[role] = w; byRole[role] = bones.length; bones.push(b);
    if (par) { const pw = joints[par]; b.position.set(w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]); bones[byRole[par]].add(b); } else b.position.set(w[0], w[1], w[2]);
  }
  const out = { bones, byRole, joints, names: bones.map(b => b.name), toes: { L: new THREE.Vector3(...joints[opt.swapLR ? "toe_R" : "toe_L"]), R: new THREE.Vector3(...joints[opt.swapLR ? "toe_L" : "toe_R"]) } };
  if (!opt.mesh) return out;
  // the body: a tube round every bone, weighted to it (blended into the next and the one before near the ends,
  // unless opt.hard), and three garments on the left arm
  const P = [], T = [], SI = [], SW = [];
  const tube = (a, b, r, own, prev, next, ext, rows, around, into) => {
    const A0 = new THREE.Vector3(...a), B0 = new THREE.Vector3(...b), d = B0.clone().sub(A0), len = d.length(); d.normalize();
    const u = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(d).normalize() : new THREE.Vector3(1, 0, 0).cross(d).normalize(), v = d.clone().cross(u);
    const P2 = into ? into.P : P, T2 = into ? into.T : T, base = P2.length / 3;
    for (let i = 0; i <= rows; i++) { const t = -ext / len + (1 + 2 * ext / len) * i / rows, c = A0.clone().addScaledVector(d, t * len);
      for (let j = 0; j < around; j++) { const th = 2 * Math.PI * j / around, p = c.clone().addScaledVector(u, r * Math.cos(th)).addScaledVector(v, r * Math.sin(th)); P2.push(p.x, p.y, p.z);
        if (!into) { let wn = 0, wp = 0; if (!opt.hard) { if (next !== undefined && t > 0.8) wn = Math.min(0.5, (t - 0.8) / 0.4); if (prev !== undefined && t < 0.2) wp = Math.min(0.5, (0.2 - t) / 0.4); }
          SI.push(own, next !== undefined ? next : 0, prev !== undefined ? prev : 0, 0); SW.push(1 - wn - wp, wn, wp, 0); } } }
    for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) { const a0 = base + i * around + j, a1 = base + i * around + (j + 1) % around, b0 = a0 + around, b1 = a1 + around; { if (opt.inward && !into) T2.push(a0, b0, a1, a1, b0, b1); else T2.push(a0, a1, b0, a1, b1, b0); } }
  };
  const R = { hips: 0.13, spine: 0.13, chest: 0.09, neck: 0.05, head: 0.09, clav: 0.05, upperarm: 0.05, twist: 0.05, forearm: 0.04, hand: 0.035, thigh: 0.075, shin: 0.055, foot: 0.04, toe: 0.03 };
  const kids = {}; for (const [role, par] of J) if (par) (kids[par] = kids[par] || []).push(role);
  for (const [role, par] of J) {
    const base = role.split("_")[0]; if (base === "leaf") continue;
    const chainKid = (kids[role] || []).find(k => !/^(clav|thigh|leaf)/.test(k) || role === "chest" && false);
    const to = chainKid ? joints[chainKid] : ends[role] ? place(ends[role], role).map((x, i) => i === 1 ? x : x) : null; if (!to) continue;
    const toW = chainKid ? to : (role === "head" ? [0, 1.8, 0] : place(ends[role], role));
    const own = byRole[role], next = chainKid ? byRole[chainKid] : undefined, prev = par && !/^(clav|thigh)/.test(role) ? byRole[par] : undefined;
    tube(joints[role], toW, R[base], own, prev, next, R[base] * 0.5, 10, 16);
    if (base === "hips") for (const s of ["L", "R"]) tube(joints.hips, joints["thigh_" + s], 0.08, own, undefined, undefined, 0.04, 6, 16);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(T); geo.computeVertexNormals();
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(SI, 4)); geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(SW, 4));
  const body = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xd8b49a })); body.name = "body";
  const group = new THREE.Group(); group.add(bones[0]); group.add(body); group.updateMatrixWorld(true); body.bind(new THREE.Skeleton(bones));
  // garments along the left arm: from 10 cm past the shoulder to 20 cm past the elbow
  const sh = new THREE.Vector3(...joints.upperarm_L), el = new THREE.Vector3(...joints.forearm_L), wr = new THREE.Vector3(...joints.hand_L);
  const du = el.clone().sub(sh).normalize(), df = wr.clone().sub(el).normalize();
  const garment = (name, segs, r, rows) => { const g = { P: [], T: [] }; let k = 0;
    for (const [a, b, n] of segs) { const s0 = g.P.length; tube(a.toArray(), b.toArray(), r, 0, undefined, undefined, 0, n, 16, g); if (k++) { /* joined at the elbow by sharing a ring spot */ } }
    const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(g.P, 3)); gg.setIndex(g.T); gg.computeVertexNormals();
    const m = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ color: 0x4060a0 })); m.name = name; group.add(m); return m; };
  const s0 = sh.clone().addScaledVector(du, 0.1), s1 = el.clone().addScaledVector(df, 0.2);
  const arm = [[s0, el, 12], [el, s1, 12]];
  garment("sleeve", arm, 0.068); garment("tightsleeve", arm, 0.03);
  garment("bracelet", [[el.clone().addScaledVector(df, 0.21), el.clone().addScaledVector(df, 0.235), 2]], 0.052);
  out.group = group; out.body = body;
  return out;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-rig-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    for (const [file, from, to] of Array.isArray(br[0]) ? br : [br]) { const f = path.join(tmp, file), s = fs.readFileSync(f, "utf8"); if (!s.includes(from)) throw new Error("BREAK " + B + " not found in " + file); fs.writeFileSync(f, s.replace(from, to)); } }

  /* ---------- part 1: node ---------- */
  const THREE = require(path.join(tmp, "vendor/three.min.js")); globalThis.THREE = THREE;
  const RC = require(path.join(tmp, "rig_core.js"));
  const FAM = ["makehuman", "mixamo", "mixamoplain", "unreal", "rigify", "vrm", "vrm1", "cc", "biped"];
  const roleOk = [];
  for (const fam of FAM) { const f = buildFigure(THREE, { names: fam }), r = RC.mapBones(f.bones.map(b => ({ name: b.name, parent: f.bones.indexOf(b.parent) })));
    const right = r.ok && RC.NEEDED.every(k => r.map[k] === f.byRole[k]); roleOk.push(fam + (right ? "" : " (missing " + (r.missing.join(",") || "wrong bone") + ")")); if (!right) check("rignames: " + fam + " bones read right", false, JSON.stringify(r.missing)); }
  // the same names as three.js gives them after a glTF load (dots and colons taken out: upperarm01.L -> upperarm01L)
  for (const fam of FAM) { const f = buildFigure(THREE, { names: fam }), r = RC.mapBones(f.bones.map(b => ({ name: THREE.PropertyBinding.sanitizeNodeName(b.name), parent: f.bones.indexOf(b.parent) })));
    if (!(r.ok && RC.NEEDED.every(k => r.map[k] === f.byRole[k]))) roleOk.push(fam + " as loaded (missing " + (r.missing.join(",") || "wrong bone") + ")"); }
  check("rignames: every limb bone found by name in MakeHuman, Mixamo (with and without prefix), Unreal, Rigify, VRM 0 and 1, Character Creator and 3ds Max biped", roleOk.every(s => !s.includes("(")), roleOk.join("; "));
  { const f = buildFigure(THREE, { names: "none" }), r = RC.mapBones(f.bones.map(b => ({ name: b.name, parent: f.bones.indexOf(b.parent) })));
    check("rignames: bones whose names say nothing are not guessed (the user is asked to click the joints)", !r.ok, r.missing.length + " limbs unknown"); }
  // the same pose on every family, from T and A rest, facing either way: hands, knees and feet at the same places
  // in the body's own frame (relative to the hips, across / up / forward)
  const posed = (fam, rest, facing, pose, swapLR) => {
    const f = buildFigure(THREE, { names: fam, rest, facing, swapLR }), g = new THREE.Group(); g.add(f.bones[0]); g.updateMatrixWorld(true);
    const r = RC.mapBones(f.bones.map(b => ({ name: b.name, parent: f.bones.indexOf(b.parent) }))); if (!r.ok) return null;
    const heads = () => f.bones.map(b => b.getWorldPosition(new THREE.Vector3())), H0 = heads(), Fr = RC.bodyFrame(r.map, H0, f.toes);
    const left = H0[r.map.upperarm_L].clone().sub(H0[r.map.upperarm_R]).normalize(), fwd = new THREE.Vector3().crossVectors(left, Fr.up);
    // forward as the figure truly faces (its toes), so a figure named from the viewer's side is still judged right
    if (f.toes.L.clone().sub(H0[r.map.foot_L]).dot(fwd) < 0) fwd.negate();
    const res = RC.applyPose(pose, f.bones, r.map, f.toes); const H = heads(); const out = {};
    for (const k of ["hand_L", "hand_R", "shin_L", "shin_R", "foot_L", "foot_R"]) { const v = H[r.map[k]].clone().addScaledVector(res.up || Fr.up, res.lift || 0).sub(Fr.hips);
      out[k] = [v.dot(left), v.dot(Fr.up), v.dot(fwd)]; }
    return out;
  };
  // (the aim of each limb is checked with the girdle off: the test figures share one skeleton whether loaded in T or A, so
  // with it on an A-loaded figure rightly carries its shoulders differently; the girdle has its own checks below)
  const girdleWas = RC.GIRDLE.on; RC.GIRDLE.on = false;
  for (const pose of ["t", "a", "armsup", "crouch", "stride"]) {
    const ref = posed("makehuman", "T", 1, pose); let worst = 0, who = "";
    for (const fam of FAM) for (const rest of ["T", "A"]) for (const facing of [1, -1]) for (const swap of [false, true]) {
      const p = posed(fam, rest, facing, pose, swap); if (!p) { worst = Infinity; who = fam; continue; }
      for (const k in ref) { const d = Math.hypot(...ref[k].map((x, i) => x - p[k][i])); if (d > worst) { worst = d; who = fam + " " + rest + (facing < 0 ? " turned round" : "") + (swap ? " named from the viewer's side" : "") + " " + k; } }
    }
    check("rigrestpose/rigfacing: " + RC.POSES[pose].label + " puts hands, knees and feet in the same places on all 9 families, from T or A rest, facing either way, left and right named either way (within 1 cm)", worst <= 0.01, "worst " + (worst * 100).toFixed(2) + " cm" + (worst > 0.01 ? " at " + who : ""));
  }
  RC.GIRDLE.on = girdleWas;
  // the shoulder girdle follows the arm (villager shoulders, stage 2): measured where the upper arm starts
  { const shoulder = (fam, rest, facing, pose, swap) => {
      const f = buildFigure(THREE, { names: fam, rest, facing, swapLR: swap }), g = new THREE.Group(); g.add(f.bones[0]); g.updateMatrixWorld(true);
      const r = RC.mapBones(f.bones.map(b => ({ name: b.name, parent: f.bones.indexOf(b.parent) })));
      const heads = () => f.bones.map(b => b.getWorldPosition(new THREE.Vector3())), H0 = heads(), Fr = RC.bodyFrame(r.map, H0, f.toes);
      const left = H0[r.map.upperarm_L].clone().sub(H0[r.map.upperarm_R]).normalize(), fwd = new THREE.Vector3().crossVectors(left, Fr.up);
      if (f.toes.L.clone().sub(H0[r.map.foot_L]).dot(fwd) < 0) fwd.negate();
      const res = RC.applyPose(pose, f.bones, r.map, f.toes), H = heads(), out = {};
      for (const s of ["L", "R"]) { const i = r.map["upperarm_" + s], d = H[i].clone().sub(H0[i]), side = s === "L" ? left : left.clone().negate(), cl = f.bones[i].parent;
        const L = H0[i].distanceTo(cl.getWorldPosition(new THREE.Vector3()));
        const aim = H[r.map["forearm_" + s]].clone().sub(H[i]).normalize(); out[s] = { d: [d.dot(fwd) / L, d.dot(side) / L, d.dot(Fr.up) / L], aim: [aim.dot(side), aim.dot(Fr.up), aim.dot(fwd)] }; }
      return out; };
    const want = (el, pl, el0, pl0) => { const a = RC.girdleShift(el, pl), b = RC.girdleShift(el0, pl0); return a.map((v, i) => v - b[i]); };
    // arms up from a T rest: elevation of [0.32, 1, 0.05] is acos(-up)
    const dU = [0.32, 1, 0.05], nU = Math.hypot(...dU), elU = Math.acos(-dU[1] / nU) * 180 / Math.PI, plU = Math.atan2(dU[2], dU[0]) * 180 / Math.PI;
    const up = shoulder("makehuman", "T", 1, "armsup"), w = want(elU, plU, 90, 0);
    check("girdleoff: arms up lifts the shoulder joint as the measured path says (Sensors 2020; within 15%)", Math.abs(up.L.d[2] - w[2]) <= 0.15 * Math.abs(w[2]) && up.L.d[2] > 0.1,
      "up " + up.L.d[2].toFixed(3) + " of the collar length (rule " + w[2].toFixed(3) + "), back " + up.L.d[0].toFixed(3) + " (" + w[0].toFixed(3) + ")");
    check("girdleoff: the arm still points where the pose says after the girdle moves it", Math.hypot(...up.L.aim.map((x, i) => x - [dU[0] / nU, dU[1] / nU, dU[2] / nU][i])) < 1e-3, up.L.aim.map(x => x.toFixed(3)).join(", "));
    // a body loaded in an A pose and posed into its own A pose keeps its shoulders where they are
    const aa = shoulder("makehuman", "A", 1, "a"); const mv = Math.max(...["L", "R"].map(s => Math.hypot(...aa[s].d)));
    check("girdlerest: a body posed into the pose it was loaded in keeps its shoulders (the rule is measured from the arm's loaded rest)", mv < 0.02, "moved " + mv.toFixed(3) + " of the collar length");
    // the same on all 9 families, left and right, facing either way
    let worst = 0, who = "";
    for (const fam of FAM) for (const facing of [1, -1]) for (const swap of [false, true]) { const p = shoulder(fam, "T", facing, "armsup", swap);
      for (const s of ["L", "R"]) { const e = Math.hypot(...p[s].d.map((x, i) => x - up.L.d[i])); if (e > worst) { worst = e; who = fam + " " + s; } } }
    check("girdleoff: arms up moves both shoulders the same on all 9 families, facing either way, named either way", worst < 0.01, "worst " + worst.toFixed(4) + (who ? " at " + who : ""));
    // limits: 2000 random arm directions on a T-loaded figure never turn the collar past its limits
    let over = 0, f = buildFigure(THREE, { names: "unreal", rest: "T" }); const g = new THREE.Group(); g.add(f.bones[0]); g.updateMatrixWorld(true);
    const r = RC.mapBones(f.bones.map(b => ({ name: b.name, parent: f.bones.indexOf(b.parent) }))); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // the rule is pushed six times harder so its shifts reach past the limits; the limits must still hold
    const save = f.bones.map(b => b.quaternion.clone()), G0 = Object.assign({}, RC.GIRDLE); Object.assign(RC.GIRDLE, { planeBack: 6, acrossFwd: 1.5, behindBack: 0.6 });
    const cdir = s => { const ua = f.bones[r.map["upperarm_" + s]], c = ua.parent.getWorldPosition(new THREE.Vector3()); return ua.getWorldPosition(new THREE.Vector3()).sub(c).normalize(); };
    const angs = (u, s) => { const sd = s === "L" ? 1 : -1; return [Math.asin(Math.max(-1, Math.min(1, u.y))) * 180 / Math.PI, Math.atan2(u.z, u.x * sd) * 180 / Math.PI]; };
    const rest = { L: angs(cdir("L"), "L"), R: angs(cdir("R"), "R") }; let hit = 0;
    for (let k = 0; k < 2000; k++) { f.bones.forEach((b, i) => b.quaternion.copy(save[i])); g.updateMatrixWorld(true);
      RC.POSES.__rand = { label: "random", all: { upperarm: [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1] } }; RC.applyPose("__rand", f.bones, r.map, f.toes);
      for (const s of ["L", "R"]) { const a = angs(cdir(s), s), du = a[0] - rest[s][0], df = a[1] - rest[s][1];
        if (du > 35.5 || du < -10.5 || df > 30.5 || df < -25.5) over++; if (du > 34.5 || df > 29.5 || df < -24.5) hit++; } }
    Object.assign(RC.GIRDLE, G0); delete RC.POSES.__rand;
    if (hit === 0) over = -1;  // the harder rule never reached a limit: the check proves nothing
    check("girdlelimit: 2000 random arms never turn a collar past its limits (35 up, 30 forward or 25 back)", over === 0, over + " over (" + hit + " reached a limit)"); }
  { const c = posed("makehuman", "T", 1, "crouch"), t = posed("makehuman", "T", 1, "t");
    check("poses: crouch bends the knees forward and keeps the feet on the floor; T pose has the hands out level with the shoulders",
      c.shin_L[2] > 0.25 && Math.abs(c.foot_L[1] - t.foot_L[1]) < 0.12 && Math.abs(t.hand_L[1] - (1.45 - 1.0)) < 0.02 && t.hand_L[0] > 0.6,
      "knee forward " + c.shin_L[2].toFixed(2) + " m, foot height change " + (c.foot_L[1] - t.foot_L[1]).toFixed(3) + " m, T hand " + t.hand_L.map(x => x.toFixed(2))); }

  /* ---------- part 2: the page ---------- */
  const { chromium } = require("playwright");
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const errs = [];
  // a fresh page with the test figure loaded (each in its own browser storage, so no saved work comes back)
  const open = async opt => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true }), pg = await ctx.newPage();
    pg.on("pageerror", e => errs.push(e.message));
    await pg.goto("file://" + path.join(tmp, "index.html"));
    await pg.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} const g = document.querySelector("#guide"); if (g) g.hidden = true; });
    await pg.evaluate(async ([src, opt]) => {
      const build = eval("(" + src + ")"), f = build(THREE, Object.assign({ mesh: true }, opt));
      const bytes = await new Promise(res => new THREE.GLTFExporter().parse(f.group, r => res(r), { binary: true }));
      window.__fig = { joints: f.joints, names: f.names, byRole: f.byRole };
      await window.__clothpinApi.openFiles([new File([bytes], "test_rig.glb")], { inPlace: true, quiet: true });
      const S = window.__clothpin, A = window.__clothpinApi; A.setPaused && A.setPaused(true);
      for (const p of S.pieces) if (/sleeve/.test(p.name)) p.role = "cloth";
      A.afterPiecesChanged(true);
    }, [buildFigure.toString(), opt]);
    await pg.waitForTimeout(300);
    return { ctx, pg };
  };
  const { pg } = await open({ names: "makehuman", rest: "T", facing: 1 });
  const st = await pg.evaluate(() => { const A = window.__clothpinApi, b = A.rigBody(); return { rig: !!b, bones: b ? b.rig.skel.bones.length : 0, status: document.getElementById("poseStatus").textContent, roles: b ? A.boneRoles(b.rig.skel).ok : false }; });
  check("rigkeep: a body that comes with a skeleton keeps it, and the panel says so", st.rig && st.bones > 20 && /bones, every limb found/.test(st.status), JSON.stringify(st));

  // the export: bones where the body's were, weights on every piece
  const [dl] = await Promise.all([pg.waitForEvent("download", { timeout: 30000 }).catch(() => null), pg.click("#export")]);
  const glb = dl ? fs.readFileSync(await dl.path()) : null;
  check("export: Export saves dressed.glb", !!glb && dl.suggestedFilename() === "dressed.glb");
  const ex = glb ? await pg.evaluate(async b64 => {
    const u8 = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), gltf = await new Promise((res, rej) => new THREE.GLTFLoader().parse(u8.buffer, "", res, rej));
    const sc = gltf.scene; sc.updateMatrixWorld(true); const meshes = []; sc.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
    const F = window.__fig, out = { skinned: meshes.map(m => m.name).sort(), bones: meshes[0] ? meshes[0].skeleton.bones.length : 0, sameSkel: meshes.every(m => m.skeleton.bones.length === (meshes[0] && meshes[0].skeleton.bones.length)) };
    // bone places against the figure's joints
    let worst = 0; const sk = meshes[0] ? meshes[0].skeleton : null;
    if (sk) for (const role in F.byRole) { const b = sk.bones.find(x => x.name === THREE.PropertyBinding.sanitizeNodeName(F.names[F.byRole[role]])); if (!b) { worst = Infinity; continue; } const p = b.getWorldPosition(new THREE.Vector3()), j = F.joints[role]; worst = Math.max(worst, Math.hypot(p.x - j[0], p.y - j[1], p.z - j[2])); }
    out.boneOff = worst;
    // weights: four a point, summing to 1
    let badSum = 0; for (const m of meshes) { const w = m.geometry.attributes.skinWeight; for (let i = 0; i < w.count; i++) { const s = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i); if (Math.abs(s - 1) > 1e-3) badSum++; } } out.badSum = badSum;
    // the bracelet: all on one bone
    const br = meshes.find(m => m.name === "bracelet"); if (br) { const I = br.geometry.attributes.skinIndex, W = br.geometry.attributes.skinWeight, set = new Set(); let full = true; for (let i = 0; i < I.count; i++) { set.add(I.getX(i)); if (W.getX(i) < 0.999) full = false; } out.braceletBones = set.size; out.braceletFull = full; }
    // bend the elbow 45 degrees forward and up: the sleeve must go with the arm
    const bodyM = meshes.find(m => m.name === "body"), sl = meshes.find(m => m.name === "sleeve");
    if (bodyM && sl) {
      const bone = r => sk.bones.find(x => x.name === THREE.PropertyBinding.sanitizeNodeName(F.names[F.byRole[r]]));
      const pts = m => { const P = m.geometry.attributes.position, out = [], v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); m.boneTransform(i, v); v.applyMatrix4(m.matrixWorld); out.push(v.clone()); } return out; };
      const axis = () => ["upperarm_L", "forearm_L", "hand_L"].map(r => bone(r).getWorldPosition(new THREE.Vector3()));
      const distLine = (p, a) => { let d = Infinity; for (let k = 0; k < 2; k++) { const s = a[k], e = a[k + 1], se = e.clone().sub(s), t = Math.max(0, Math.min(1, p.clone().sub(s).dot(se) / se.lengthSq())); d = Math.min(d, p.distanceTo(s.clone().addScaledVector(se, t))); } return d; };
      sk.update(); const a0 = axis(), d0 = pts(sl).map(p => distLine(p, a0));
      const fb = bone("forearm_L"); fb.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 4)); sc.updateMatrixWorld(true); sk.update();
      const a1 = axis(), d1 = pts(sl).map(p => distLine(p, a1)), off = d1.map((d, i) => Math.abs(d - d0[i])).sort((x, y) => x - y);
      out.follow95 = off[Math.floor(off.length * 0.95)]; out.followMax = off[off.length - 1];
    }
    return out;
  }, glb.toString("base64")) : {};
  check("export: the body and every piece (and the skin under the clothes, its own piece) are skinned to one skeleton with the body's bones", JSON.stringify(ex.skinned.filter(n => n !== "body_under_clothes")) === JSON.stringify(["body", "bracelet", "sleeve", "tightsleeve"]) && ex.sameSkel && ex.bones === st.bones, JSON.stringify({ skinned: ex.skinned, bones: ex.bones }));
  check("rigrest: every exported bone sits where the body's bone was (within 0.1 mm)", ex.boneOff <= 1e-4, ex.boneOff !== undefined ? (ex.boneOff * 1000).toFixed(3) + " mm" : "");
  check("export: every point's four weights sum to 1", ex.badSum === 0, ex.badSum + " points off");
  check("rigsolid: the bracelet (a solid piece) is all on one bone, so it never bends", ex.braceletBones === 1 && ex.braceletFull, ex.braceletBones + " bones");
  const gb = await pg.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, sl = S.pieces.find(p => p.name === "sleeve"); const was = sl.role; sl.role = "solid";
    const rg = A.riggedGroup(true, null, true); sl.role = was; let bones = 0; if (rg) rg.group.traverse(o => { if (o.isSkinnedMesh && o.name === "sleeve") { const I = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight, set = new Set(); for (let i = 0; i < I.count; i++) for (let c = 0; c < 4; c++) if (W.array[i * 4 + c] > 0.01) set.add(I.array[i * 4 + c]); bones = set.size; } });
    return { guess: sl.guess, bones }; });
  // Export facing +X: every bone and point turned a quarter round the up axis (forward +Z goes to +X), the skin still at rest
  const fx = await pg.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin;
    const a = A.riggedGroup(true, null, true); S.exportFaceX = true; const b = A.riggedGroup(true, null, true); S.exportFaceX = false;
    const R = new THREE.Matrix4().makeRotationY(Math.PI / 2); let bone = 0, pt = 0, rest = 0;
    a.heads.forEach((h, i) => { bone = Math.max(bone, h.clone().applyMatrix4(R).distanceTo(b.heads[i])); });
    a.parts.forEach((q, k) => { const P = q.rest, Q = b.parts[k].rest; for (let i = 0; i < P.length; i += 3) pt = Math.max(pt, new THREE.Vector3(P[i], P[i + 1], P[i + 2]).applyMatrix4(R).distanceTo(new THREE.Vector3(Q[i], Q[i + 1], Q[i + 2]))); });
    b.group.updateMatrixWorld(true); b.skeleton.update();
    for (const q of b.parts) { const m = q.mesh, P = m.geometry.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < P.count; i += 7) { v.fromBufferAttribute(P, i); const w = v.clone(); m.boneTransform(i, w); rest = Math.max(rest, w.distanceTo(v)); } }
    return { bone, pt, rest, moved: a.heads.reduce((s, h, i) => Math.max(s, h.distanceTo(b.heads[i])), 0) }; });
  check("nofacex: Export facing +X turns every bone and point a quarter round the up axis (forward to +X, within 0.1 mm) and the skin still sits at rest on the turned bones (within 0.1 mm)",
    fx.moved > 0.01 && fx.bone <= 1e-4 && fx.pt <= 1e-4 && fx.rest <= 1e-4, "bones moved up to " + (fx.moved * 1000).toFixed(0) + " mm; off the turn: bones " + (fx.bone * 1000).toFixed(3) + " mm, points " + (fx.pt * 1000).toFixed(3) + " mm; skin at rest " + (fx.rest * 1000).toFixed(3) + " mm");
  check("garmentbend: a garment left on Solid still bends with the body when exported (only real solids go stiff on one bone)", gb.guess === "cloth" && gb.bones > 1, JSON.stringify(gb));
  check("rigcopy: with the elbow bent 45 degrees the sleeve goes with the arm (95% of its points within 2 cm of their place round the arm, none past 6 cm)", ex.follow95 <= 0.02 && ex.followMax <= 0.06, ex.follow95 !== undefined ? "95%: " + (ex.follow95 * 100).toFixed(2) + " cm, worst " + (ex.followMax * 100).toFixed(2) + " cm" : "");

  // the pose check: a copy in the pose, with the cloth that goes into the body counted; nothing in the fitting changes
  const before = await pg.evaluate(() => window.__clothpin.pieces.map(p => p.mesh.position.toArray().concat(Array.from(p.mesh.geometry.attributes.position.array.slice(0, 30)))).flat().join(","));
  await pg.click('#poseList button[data-pose="a"]'); await pg.waitForTimeout(300);
  const pv = await pg.evaluate(() => { const A = window.__clothpinApi, v = A.poseView(); return v ? { counts: v.counts, rootHidden: !window.__clothpin.pieces[0].mesh.parent.visible, status: document.getElementById("poseStatus").textContent } : null; });
  const cnt = n => pv && pv.counts.find(c => c.name === n);
  check("pose check: A pose shows a posed copy in place of the fitting", !!pv && pv.rootHidden, pv ? pv.status : "no pose view");
  check("posecount: the too-tight sleeve is found in the body (red) and the fitted sleeve is clear", cnt("tightsleeve") && cnt("tightsleeve").inside > 0.5 * cnt("tightsleeve").of && cnt("sleeve") && cnt("sleeve").inside === 0, JSON.stringify(pv && pv.counts));
  const drawn = await pg.evaluate(() => { const v = window.__clothpinApi.poseView(); let all = 0, on = 0; if (v) v.group.traverse(o => { if (o.isSkinnedMesh && o.visible) { all++; if ([].concat(o.material).every(m => m.skinning)) on++; } }); return { all, on, fitOwn: window.__clothpin.pieces.filter(p => p.role !== "body").every(p => [].concat(p.mesh.material).every(m => !m.skinning)) }; });
  check("posedraw: the posed copy is drawn posed (skinning on in its materials; the skin under the clothes left undrawn) and the fitting's own materials are untouched", drawn.all === 4 && drawn.on === 4 && drawn.fitOwn, JSON.stringify(drawn));
  // a left click in the pose view turns the view and reaches no tool
  const vb = await pg.locator("#view").boundingBox(), cx = vb.x + vb.width / 2, cy = vb.y + vb.height * 0.4;
  const az0 = await pg.evaluate(() => window.__clothpin.orbit.az);
  await pg.mouse.move(cx, cy); await pg.mouse.down(); await pg.mouse.move(cx + 120, cy, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(150);
  await pg.mouse.click(cx, cy); await pg.waitForTimeout(150);
  const calm = await pg.evaluate(() => ({ hold: !!window.__clothpin.hold, az: window.__clothpin.orbit.az, pose: !!window.__clothpinApi.poseView() }));
  check("posecalm: in the pose check a left drag turns the view and a click picks nothing up", !calm.hold && Math.abs(calm.az - az0) > 0.05 && calm.pose, JSON.stringify(calm));
  await pg.evaluate(() => { if (window.__clothpin.hold) window.__clothpinApi.putDown(); });
  // a tool key brings the fitting back first, then does its job
  await pg.locator("#view").focus(); await pg.keyboard.press("m"); await pg.waitForTimeout(150);
  const back = await pg.evaluate(() => ({ pose: !!window.__clothpinApi.poseView(), shown: window.__clothpin.pieces[0].mesh.parent.visible, tool: window.__clothpin.tool }));
  check("poseclose: a tool key (M) brings the fitting back and picks its tool", !back.pose && back.shown && back.tool === "move", JSON.stringify(back));
  await pg.evaluate(() => window.__clothpinApi.setTool("grab"));
  const after = await pg.evaluate(() => window.__clothpin.pieces.map(p => p.mesh.position.toArray().concat(Array.from(p.mesh.geometry.attributes.position.array.slice(0, 30)))).flat().join(","));
  check("pose check: the fitting is exactly as it was before the pose", before === after);
  for (const pose of ["t", "armsup", "crouch", "stride"]) { await pg.click('#poseList button[data-pose="' + pose + '"]'); await pg.waitForTimeout(200); }
  const allp = await pg.evaluate(() => { const v = window.__clothpinApi.poseView(); return v ? v.name : null; });
  await pg.click('#poseList button[data-pose="rest"]'); await pg.waitForTimeout(150);
  const rest = await pg.evaluate(() => ({ pose: !!window.__clothpinApi.poseView(), shown: window.__clothpin.pieces[0].mesh.parent.visible }));
  check("pose check: every pose button works and Rest brings the fitting back", allp === "stride" && !rest.pose && rest.shown, allp + " " + JSON.stringify(rest));
  // where each pose puts the joints here (MakeHuman names, T rest, facing +Z), to compare with the clicked figure
  // (the girdle off here: the figures compared share one skeleton whether loaded in T or A, see part 1)
  const jointsIn = async (p, pose) => p.evaluate(pose => { const A = window.__clothpinApi, g0 = RigCore.GIRDLE.on; RigCore.GIRDLE.on = false; const v = A.showPose(pose); RigCore.GIRDLE.on = g0; if (!v) return null; const F = window.__fig, out = {};
    const sk = v.rg.body.rig.skel, r = A.boneRoles(sk).map, H0 = v.rg.heads, hips = H0[r.thigh_L].clone().add(H0[r.thigh_R]).multiplyScalar(0.5);
    const left = H0[r.upperarm_L].clone().sub(H0[r.upperarm_R]).normalize(), up = H0[r.upperarm_L].clone().add(H0[r.upperarm_R]).multiplyScalar(0.5).sub(hips); up.addScaledVector(left, -up.dot(left)).normalize();
    const fwd = new THREE.Vector3().crossVectors(left, up), tj = F.joints.toe_L, fj = F.joints.foot_L; if ((tj[0] - fj[0]) * fwd.x + (tj[1] - fj[1]) * fwd.y + (tj[2] - fj[2]) * fwd.z < 0) fwd.negate();
    for (const k of ["hand_L", "hand_R", "shin_L", "shin_R", "foot_L", "foot_R"]) { const w = v.rg.bones[r[k]].getWorldPosition(new THREE.Vector3()).sub(hips); out[k] = [w.dot(left), w.dot(up), w.dot(fwd)]; }
    A.closePose(); return out; }, pose);
  const refCrouch = await jointsIn(pg, "crouch");

  // the weights are smoothed where two bones meet (a body weighted hard, bone by bone)
  // (its triangles also wound the other way round, facing in, as some models come)
  const { pg: pgH } = await open({ names: "unreal", rest: "T", facing: 1, hard: true, inward: true });
  const jump = await pgH.evaluate(() => { const A = window.__clothpinApi, rg = A.riggedGroup(true), q = rg.parts.find(x => x.p.name === "sleeve"); if (!q) return null;
    const T = q.T, idx = q.idx, w = q.w, vec = i => { const m = new Map(); for (let k = 0; k < 4; k++) m.set(idx[i * 4 + k], (m.get(idx[i * 4 + k]) || 0) + w[i * 4 + k]); return m; };
    let worst = 0; for (let t = 0; t < T.length; t += 3) for (const [a, b] of [[T[t], T[t + 1]], [T[t + 1], T[t + 2]]]) { const A1 = vec(a), B1 = vec(b), keys = new Set([...A1.keys(), ...B1.keys()]); let d = 0; for (const k of keys) d += Math.abs((A1.get(k) || 0) - (B1.get(k) || 0)); worst = Math.max(worst, d / 2); }
    return worst; });
  check("rigsmooth: on a body weighted bone by bone, the sleeve's weight changes by at most a third between neighbouring points (no tear at the elbow)", jump !== null && jump <= 0.34, jump !== null ? "biggest step " + jump.toFixed(2) : "no sleeve");

  const ci = await pgH.evaluate(() => { const v = window.__clothpinApi.showPose("a"); return v ? v.counts : null; });
  const cc = n => ci && ci.find(c => c.name === n);
  check("rigwinding: on a body whose triangles face inward, the pose check still finds the tight sleeve in the body and the fitted one clear", cc("tightsleeve") && cc("tightsleeve").inside > 0.5 * cc("tightsleeve").of && cc("sleeve") && cc("sleeve").inside === 0, JSON.stringify(ci));
  // a figure turned round, with Mixamo names and an A rest pose: the same crouch
  const { pg: pgM } = await open({ names: "mixamo", rest: "A", facing: -1, swapLR: true });
  const mCrouch = await jointsIn(pgM, "crouch");
  const diff = (a, b) => { if (!a || !b) return Infinity; let w = 0; for (const k in a) w = Math.max(w, Math.hypot(...a[k].map((x, i) => x - b[k][i]))); return w; };
  check("rigfacing: in the page, a Mixamo figure in A rest pose, facing the other way and named left/right from the viewer's side, crouches like the MakeHuman one (within 1 cm)", diff(refCrouch, mCrouch) <= 0.01, (diff(refCrouch, mCrouch) * 100).toFixed(2) + " cm");

  // bones whose names say nothing: the user clicks the twelve joints, and then the poses work
  const { pg: pgU } = await open({ names: "none", rest: "T", facing: 1 });
  const u0 = await pgU.evaluate(() => { const A = window.__clothpinApi; return { ok: A.boneRoles(A.rigBody().rig.skel).ok, status: document.getElementById("poseStatus").textContent, pose: !!A.showPose("crouch") }; });
  check("rigclick: with unknown bone names the panel asks for the joints and won't pose", !u0.ok && !u0.pose && /Show me the joints/.test(u0.status), u0.status);
  await pgU.click("#jointsGo");
  const order = await pgU.evaluate(() => RigCore.CLICKS.map(c => c[0]));
  for (const role of order) {
    const xy = await pgU.evaluate(role => { const F = window.__fig, j = F.joints[role], cam = window.__clothpinApi.camera, r = document.getElementById("view").getBoundingClientRect(), v = new THREE.Vector3(j[0], j[1], j[2]).project(cam);
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, role);
    await pgU.mouse.click(xy.x, xy.y); await pgU.waitForTimeout(60);
  }
  const u1 = await pgU.evaluate(() => { const A = window.__clothpinApi, F = window.__fig, r = A.boneRoles(A.rigBody().rig.skel); return { ok: r.ok, right: RigCore.NEEDED.every(k => r.map[k] === F.byRole[k]), hold: !!window.__clothpin.hold }; });
  check("rigclick: twelve clicks on the joints find the right bone for every limb (and pick nothing up)", u1.ok && u1.right && !u1.hold, JSON.stringify(u1));
  const uCrouch = await jointsIn(pgU, "crouch");
  check("rigclick: the clicked figure crouches like the named one (within 1 cm)", diff(refCrouch, uCrouch) <= 0.01, (diff(refCrouch, uCrouch) * 100).toFixed(2) + " cm");
  const kept = await pgU.evaluate(() => { const A = window.__clothpinApi, st = JSON.parse(JSON.stringify(A.stateJson())); window.__clothpin.jointsByClick = null; A.applyState(st); return A.boneRoles(A.rigBody().rig.skel).ok; });
  check("rigsave: the clicked joints are kept with the work", kept);

  // "Show me the joints" only where it is needed; joint clicking and Pin a note never both on
  const shown = async p => p.evaluate(() => { const el = document.getElementById("jointsGo"); return !!(el && el.offsetParent); });
  const named = await shown(pg), unnamed = await shown(pgU);
  check("jointshide: Show me the joints is hidden when every limb is known by name, and offered when it is not", !named && unnamed, JSON.stringify({ named, unnamed }));
  await pgU.click("#jointsGo"); await pgU.click("#pinNoteToggle");
  const mid = await pgU.evaluate(() => { const F = window.__fig, j = F.joints.hips, cam = window.__clothpinApi.camera, r = document.getElementById("view").getBoundingClientRect(), v = new THREE.Vector3(j[0], j[1], j[2] + 0.1).project(cam);
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, joints: JSON.stringify(window.__clothpin.jointsByClick) }; });
  await pgU.mouse.click(mid.x, mid.y); await pgU.waitForTimeout(80);
  const sw = await pgU.evaluate(() => ({ clicking: !!window.__clothpin.jointClick, pins: window.__clothpinApi.pinNotes().get().pins.length, joints: JSON.stringify(window.__clothpin.jointsByClick) }));
  check("modeswap: turning Pin a note on stops joint clicking, and the next click drops a pin (the joints stay as they were)", !sw.clicking && sw.pins === 1 && sw.joints === mid.joints, JSON.stringify(sw));
  await pgU.click("#jointsGo");
  const sw2 = await pgU.evaluate(() => ({ clicking: !!window.__clothpin.jointClick, pinOn: window.__clothpinApi.pinNotes().active() }));
  check("modeswap: Show me the joints turns Pin a note off", sw2.clicking && !sw2.pinOn, JSON.stringify(sw2));
  await pgU.keyboard.press("Escape");

  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all rig checks pass");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
