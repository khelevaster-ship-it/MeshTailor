// An outfit hung again in a pose, from files (PoseCore; the page does the same from the pose card):
//   node tools/hang_in_pose.js <body.glb> <outfit.json> <pose.json> <out.json> [held.glb]
// body.glb: the body at rest with its bones. outfit.json: { u, o: [{ n, x, T, trim, stole }] } in wearing order, at rest (n: the pattern's
// key, or a trim's name). pose.json: { bones: { name: [x, y, z, w] or { rotation, translation } }, prop_matrix }, turns from the bone above.
// held.glb: what the hands hold: every mesh in it but a body. It may be in its place already (its node carries the place) or as made (then
// prop_matrix of the pose places it), and is placed once, not twice (break proptwice: on 23 Dec every staff was moved twice and pushed the
// cloth from behind the back). out.json: { u, P, BT, o: the same pieces in the pose, report }
"use strict";
const fs = require("fs"), path = require("path"), MT = path.join(__dirname, ".."), D = require(MT + "/drape_core.js"), G = require(MT + "/garment_core.js"), R = require(MT + "/rig_core.js"), TR = require(MT + "/trim_core.js"), PC = require(MT + "/pose_core.js"), IO = require("./glb_io.js");
const BRK = process.env.DRAPE_BREAK || "";
function person(file, pose) {
  const g = IO.read(file), J = g.J, p = J.meshes[0].primitives[0], A = p.attributes, two = A.JOINTS_1 !== undefined, join8 = (x, y) => { const n = x.length / 4, o = new (x.constructor)(n * 8); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { o[i * 8 + k] = x[i * 4 + k]; o[i * 8 + 4 + k] = y[i * 4 + k]; } return o; };
  const idx = IO.acc(g, A.JOINTS_0), w = IO.acc(g, A.WEIGHTS_0), body = { P: IO.acc(g, A.POSITION), T: new Uint32Array(IO.acc(g, p.indices)), idx: new Uint16Array(two ? join8(idx, IO.acc(g, A.JOINTS_1)) : idx), w: two ? join8(w, IO.acc(g, A.WEIGHTS_1)) : w, k: two ? 8 : 4 };
  const sk = J.skins[0], ibm = IO.acc(g, sk.inverseBindMatrices), par = new Map(); J.nodes.forEach((n, i) => (n.children || []).forEach(c => par.set(c, i))); const bones = pose ? pose.bones || pose.rotations || pose : {};
  const nodes = J.nodes.map((n, i) => { const q = bones[n.name] || {}, to = Array.isArray(q) ? { q } : { q: q.rotation, t: q.translation }; if (!to.t && pose && pose.root && pose.root.bone === n.name) to.t = pose.root.translation; return { parent: par.has(i) ? par.get(i) : -1, rest: { t: n.translation || [0, 0, 0], q: n.rotation || [0, 0, 0, 1], s: n.scale }, to }; });
  return { body, names: sk.joints.map(j => J.nodes[j].name), at: PC.pathOf(nodes, sk.joints, sk.joints.map((_, k) => ibm.slice(k * 16, k * 16 + 16))) };
}
function heldThing(file, pose) {
  const g = IO.read(file), J = g.J, P = [], T = [], par = new Map(); J.nodes.forEach((n, i) => (n.children || []).forEach(c => par.set(c, i)));
  const own = n => n.matrix || PC.trs(n.translation || [0, 0, 0], n.rotation || [0, 0, 0, 1], n.scale || [1, 1, 1]), world = i => par.has(i) ? PC.mul(world(par.get(i)), own(J.nodes[i])) : own(J.nodes[i]), Q = pose && pose.prop_matrix;
  J.nodes.forEach((n, i) => { if (n.mesh === undefined || /body/i.test(n.name || "") || /LOD[1-9]/.test(n.name || "")) return; let m = world(i); const placed = Math.abs(m[12]) + Math.abs(m[13]) + Math.abs(m[14]) > 1e-6 || Math.abs(m[0] - 1) + Math.abs(m[5] - 1) + Math.abs(m[10] - 1) > 1e-6; if (Q && (!placed || BRK === "proptwice")) m = PC.mul(Q, m);
    for (const p of J.meshes[n.mesh].primitives) { const X = IO.acc(g, p.attributes.POSITION), I = IO.acc(g, p.indices), b = P.length / 3; for (let v = 0; v < X.length; v += 3) for (let k = 0; k < 3; k++) P.push(m[k] * X[v] + m[4 + k] * X[v + 1] + m[8 + k] * X[v + 2] + m[12 + k]); for (const v of I) T.push(v + b); } });
  return T.length ? { P: Float32Array.from(P), T: Uint32Array.from(T) } : null;
}
module.exports = { person, heldThing };
if (require.main === module) {
  const [, , bodyF, outfitF, poseF, outF, heldF] = process.argv, t0 = Date.now(), pose = JSON.parse(fs.readFileSync(poseF)), job = JSON.parse(fs.readFileSync(outfitF)), H = person(bodyF, pose);
  const r = PC.hang({ D, G, R, TR, u: job.u || 1, body: H.body, names: H.names, at: H.at, prop: heldF ? heldThing(heldF, pose) : null, report: true, frames: +process.env.FRAMES || undefined, pieces: job.o.map(q => ({ key: q.trim ? "" : q.n, name: q.n, x: Float32Array.from(q.x), T: Uint32Array.from(q.T), trim: q.trim, stole: q.stole })) });
  fs.writeFileSync(outF, JSON.stringify({ u: job.u, who: job.who, P: Array.from(r.shown), BT: Array.from(H.body.T), report: r.report, o: job.o.map((q, i) => Object.assign({}, q, { x: Array.from(r.pieces[i].x), T: Array.from(r.pieces[i].T) }, r.pieces[i].uv ? { uv: Array.from(r.pieces[i].uv) } : {})) }));
  const p = r.report, mm = l => Math.round(l.reduce((s, q) => s + q.area, 0)); console.log(path.basename(outF, ".json"), ((Date.now() - t0) / 1000).toFixed(0) + "s", "through", mm(p.through.before) + ">" + mm(p.through.after), "back", p.back.join("/") || "-", "sharp", p.sharp.map(q => q.key + " " + q.before + ">" + q.after).join(","), "prop", (p.prop || []).filter(q => q[1]).map(q => q[0] + " " + q[1] + "/" + (1000 * q[2]).toFixed(1)).join(",") || "clear", "stretch", p.stretch.filter(q => q[1]).map(q => q[0] + " " + q[1]).join(","));
}
