#!/usr/bin/env node
// Moves the finger knuckles of a file exported before the knuckle fix (MeshTailor 4 Dec 2026) to their measured place,
// with the skin round them, exactly as the page now does (BodyCore.fixKnuckles). Everything else in the file is kept
// byte for byte: the points, the pictures, the other pieces, the other bones. Only the four knuckle bones a hand, the
// next bone under each (its place relative to the knuckle changes, its place in the world does not), their inverse bind
// matrices, and the body's weights are written again; the thumbs are fixed the same way (BodyCore.fixThumbs) and the palm's
// two bones a hand added (BodyCore.addPalmBones: new nodes, the ring and little fingers moved under them, the body's skin
// given their inverse bind matrices); and the shoulder joints and collarbone starts moved (BodyCore.fixShoulders).
//   node tools/fix_knuckles.js <in.glb> <out.glb>
"use strict";
const fs = require("fs"), path = require("path"), DIR = path.join(__dirname, "..");
global.window = global; global.THREE = require(path.join(DIR, "vendor/three.min.js"));
const BC = require(path.join(DIR, "body_core.js"));

function fixFile(buf) {
  const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString()), binLen = buf.readUInt32LE(20 + jl); let bin = Buffer.from(buf.slice(28 + jl, 28 + jl + binLen));
  const M4 = THREE.Matrix4, local = n => n.matrix ? new M4().fromArray(n.matrix) : new M4().compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1])));
  const parent = new Map(); J.nodes.forEach((n, i) => (n.children || []).forEach(c => parent.set(c, i)));
  const world = i => { const m = local(J.nodes[i]); for (let p = parent.get(i); p !== undefined; p = parent.get(p)) m.premultiply(local(J.nodes[p])); return m; };
  const view = a => { const acc = J.accessors[a], v = J.bufferViews[acc.bufferView]; return { acc, off: (v.byteOffset || 0) + (acc.byteOffset || 0), stride: v.byteStride || 0 }; };
  const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, N = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };
  const get = (a, i, c) => { const { acc, off, stride } = view(a), s = SIZE[acc.componentType], n = N[acc.type], o = off + i * (stride || s * n) + c * s;
    const x = acc.componentType === 5126 ? bin.readFloatLE(o) : acc.componentType === 5121 ? bin.readUInt8(o) : acc.componentType === 5123 ? bin.readUInt16LE(o) : bin.readUInt32LE(o);
    return acc.normalized ? x / (acc.componentType === 5121 ? 255 : 65535) : x; };
  const set = (a, i, c, x) => { const { acc, off, stride } = view(a), s = SIZE[acc.componentType], n = N[acc.type], o = off + i * (stride || s * n) + c * s;
    if (acc.componentType === 5126) bin.writeFloatLE(x, o); else { const v = acc.normalized ? Math.round(x * (acc.componentType === 5121 ? 255 : 65535)) : Math.round(x); if (s === 1) bin.writeUInt8(v, o); else if (s === 2) bin.writeUInt16LE(v, o); else bin.writeUInt32LE(v, o); } };
  const report = [], fixed = [];
  // the skin under the clothes ("<body>_under_clothes") is a part of the body on the body's own bones, not a second body: taken as
  // one, the shared thumb and finger joints were moved twice (MeshPoses thread, 21 Dec 2026). It takes the body's new weights below
  const nameOf = n => (n.name || "") + " " + ((J.meshes[n.mesh] || {}).name || ""), isUnder = n => /_under_clothes/i.test(nameOf(n));
  const hasBody = J.nodes.some(n => n.mesh !== undefined && n.skin !== undefined && /body/i.test(nameOf(n)) && !isUnder(n));
  J.nodes.forEach((node, ni) => {
    if (node.mesh === undefined || node.skin === undefined || (hasBody && isUnder(node))) return;
    const sk = J.skins[node.skin], prim = J.meshes[node.mesh].primitives[0], at = prim.attributes; if (!sk.joints.some(j => /^index_01_[lr]$/.test(J.nodes[j].name))) return;
    if (!/body/i.test(node.name || "") && !/body/i.test(J.meshes[node.mesh].name || "")) return;
    const nj = sk.joints.length, IBM = Array.from({ length: nj }, (_, j) => new M4().fromArray(Array.from({ length: 16 }, (_, c) => get(sk.inverseBindMatrices, j, c))));
    const W = sk.joints.map(world), bones = sk.joints.map((j, b) => ({ name: J.nodes[j].name, parent: sk.joints.indexOf(parent.get(j)), world: W[b].toArray() }));
    // the points where the bones put them at rest (through the first bone: its world times its inverse bind)
    const n = J.accessors[at.POSITION].count, B0 = W[0].clone().multiply(IBM[0]), P = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.set(get(at.POSITION, i, 0), get(at.POSITION, i, 1), get(at.POSITION, i, 2)).applyMatrix4(B0); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
    const sets = [["JOINTS_0", "WEIGHTS_0"], ["JOINTS_1", "WEIGHTS_1"]].filter(([a, b]) => at[a] !== undefined && at[b] !== undefined), k = sets.length * 4, idx = new Uint16Array(n * k), w = new Float32Array(n * k);
    for (let i = 0; i < n; i++) sets.forEach(([ja, wa], s) => { for (let c = 0; c < 4; c++) { idx[i * k + s * 4 + c] = get(at[ja], i, c); w[i * k + s * 4 + c] = get(at[wa], i, c); } });
    let T = null; if (prim.indices !== undefined) { const m = J.accessors[prim.indices].count; T = new Uint32Array(m); for (let i = 0; i < m; i++) T[i] = get(prim.indices, i, 0); }
    const f0 = BC.fixKnuckles(bones, P, idx, w, k, T), f1 = BC.fixThumbs(f0.bones, P, f0.idx, f0.w, k, T), f = BC.addPalmBones(f1.bones, P, f1.idx, f1.w, k, T);
    const f2 = BC.fixShoulders(f.bones, P); f.bones = f2.bones;
    f.moved = f0.moved.concat(f1.moved, f2.moved); if (!f.moved.length && !f.added.length) return;
    for (let i = 0; i < n; i++) sets.forEach(([ja, wa], s) => { for (let c = 0; c < 4; c++) { set(at[ja], i, c, f.idx[i * k + s * 4 + c]); set(at[wa], i, c, f.w[i * k + s * 4 + c]); } });
    const Wn = f.bones.map(b => new M4().fromArray(b.world)), changed = new Set();
    f.bones.forEach((b, j) => { if (j < nj && b.world.some((x, c) => Math.abs(x - bones[j].world[c]) > 1e-9)) changed.add(j); });
    const write = (j, m) => { const node = J.nodes[sk.joints[j]], p = parent.get(sk.joints[j]), pw = p === undefined ? new M4() : (sk.joints.includes(p) ? Wn[sk.joints.indexOf(p)] : world(p)), l = pw.clone().invert().multiply(m);
      if (node.matrix || !(node.translation || node.rotation || node.scale)) node.matrix = l.toArray(); else { const t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); l.decompose(t, q, s); node.translation = t.toArray(); node.rotation = q.toArray(); node.scale = s.toArray(); } };
    for (const j of changed) {
      write(j, Wn[j]);
      // its children keep their place in the world
      (J.nodes[sk.joints[j]].children || []).forEach(c => { const cj = sk.joints.indexOf(c); if (cj >= 0 && !changed.has(cj)) write(cj, Wn[cj]); });
      // every skin on this bone (the clothes share the body's bones) keeps its bind: the same place in the world at rest
      J.skins.forEach(s2 => { const j2 = s2.joints.indexOf(sk.joints[j]); if (j2 < 0 || s2.inverseBindMatrices === undefined) return;
        const old = new M4().fromArray(Array.from({ length: 16 }, (_, c) => get(s2.inverseBindMatrices, j2, c))), ib = Wn[j].clone().invert().multiply(W[j]).multiply(old).toArray();
        for (let c = 0; c < 16; c++) set(s2.inverseBindMatrices, j2, c, ib[c]); });
    }
    // the palm's bones (BodyCore.addPalmBones): new nodes under the hands, the ring and little fingers moved under them
    // (each keeps its place in the world), and the body's skin given their inverse bind matrices
    if (f.added.length) {
      const B0 = W[0].clone().multiply(IBM[0]), ibm = [];
      for (let j = 0; j < nj; j++) ibm.push(...Array.from({ length: 16 }, (_, c) => get(sk.inverseBindMatrices, j, c)));
      const nodeOf = j => sk.joints[j], localTo = (pj, m) => Wn[pj].clone().invert().multiply(m).toArray();
      for (let j = nj; j < f.bones.length; j++) { const b = f.bones[j], ni2 = J.nodes.length; J.nodes.push({ name: b.name, matrix: localTo(b.parent, Wn[j]) });
        const pn = J.nodes[nodeOf(b.parent)]; (pn.children = pn.children || []).push(ni2); sk.joints.push(ni2); ibm.push(...Wn[j].clone().invert().multiply(B0).toArray()); }
      f.bones.forEach((b, j) => { if (j >= nj || b.parent === bones[j].parent) return;
        const cn = nodeOf(j), old = J.nodes[nodeOf(bones[j].parent)], nw = J.nodes[nodeOf(b.parent)]; old.children = old.children.filter(c => c !== cn); if (!old.children.length) delete old.children;
        (nw.children = nw.children || []).push(cn); const node = J.nodes[cn]; delete node.translation; delete node.rotation; delete node.scale; node.matrix = localTo(b.parent, Wn[j]); });
      while (bin.length % 4) bin = Buffer.concat([bin, Buffer.alloc(1)]);
      const data = Buffer.from(new Float32Array(ibm).buffer); J.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: data.length }); bin = Buffer.concat([bin, data]);
      J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: 5126, count: ibm.length / 16, type: "MAT4" }); sk.inverseBindMatrices = J.accessors.length - 1; J.buffers[0].byteLength = bin.length;
    }
    fixed.push({ sk, skin: node.skin, at, n, nj });
    report.push((node.name || "body") + ": " + f.moved.map(m => m.bone + " " + m.mm + " mm").concat(f.added.map(a => a + " added")).join(", "));
  });
  if (fixed.length && hasBody) J.nodes.forEach(node => { if (node.mesh === undefined || node.skin === undefined || !isUnder(node)) return;
    const b = fixed[0], s2 = J.skins[node.skin], at = J.meshes[node.mesh].primitives[0].attributes, n = J.accessors[at.POSITION].count;
    // its skin gets the palm's bones too, when it is not the body's own (same bind, so the same inverse bind matrices)
    if (node.skin !== b.skin && b.sk.joints.length > b.nj) { const add = b.sk.joints.slice(b.nj).filter(j => !s2.joints.includes(j)), ibm = [], m0 = s2.joints.length;
      for (let j = 0; j < m0; j++) for (let c = 0; c < 16; c++) ibm.push(get(s2.inverseBindMatrices, j, c)); for (const j of add) for (let c = 0; c < 16; c++) ibm.push(get(b.sk.inverseBindMatrices, b.sk.joints.indexOf(j), c));
      s2.joints.push(...add); while (bin.length % 4) bin = Buffer.concat([bin, Buffer.alloc(1)]); const data = Buffer.from(new Float32Array(ibm).buffer); J.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: data.length }); bin = Buffer.concat([bin, data]);
      J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: 5126, count: ibm.length / 16, type: "MAT4" }); s2.inverseBindMatrices = J.accessors.length - 1; J.buffers[0].byteLength = bin.length; }
    // its points are the body's own, by place (it usually shares the body's weights outright, and then nothing is left to do)
    const key = (a, i) => [0, 1, 2].map(c => get(a, i, c).toFixed(6)).join(), where = new Map(); for (let i = 0; i < b.n; i++) where.set(key(b.at.POSITION, i), i);
    for (const [ja, wa] of [["JOINTS_0", "WEIGHTS_0"], ["JOINTS_1", "WEIGHTS_1"]]) { if (at[ja] === undefined || b.at[ja] === undefined || at[wa] === b.at[wa]) continue;
      for (let i = 0; i < n; i++) { const q = where.get(key(at.POSITION, i)); if (q === undefined) continue; for (let c = 0; c < 4; c++) { set(at[ja], i, c, s2.joints.indexOf(b.sk.joints[get(b.at[ja], q, c)])); set(at[wa], i, c, get(b.at[wa], q, c)); } } }
  });
  J.asset.generator = (J.asset.generator || "") + " (knuckles moved by MeshTailor tools/fix_knuckles.js)";
  let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4E4F534A, 4); const c1 = Buffer.alloc(8); c1.writeUInt32LE(bin.length, 0); c1.writeUInt32LE(0x004E4942, 4);
  return { glb: Buffer.concat([head, c0, js, c1, bin]), report };
}
module.exports = { fixFile };
if (require.main === module) {
  const [src, dst] = process.argv.slice(2); if (!src || !dst) { console.error("node tools/fix_knuckles.js <in.glb> <out.glb>"); process.exit(1); }
  const r = fixFile(fs.readFileSync(src)); fs.writeFileSync(dst, r.glb); console.log(r.report.length ? r.report.join("\n") : "no body with the game skeleton's knuckles to move");
}
