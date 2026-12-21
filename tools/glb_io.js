// A small GLB reader and writer for the node tools (no three.js): read a file's JSON and binary chunk, read any accessor as a
// typed array, find each skin's bind (rest) joints, add accessors, write the file back.
"use strict";
const fs = require("fs");
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function read(file) {
  const buf = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546C67) throw new Error("not a GLB: " + file);
  const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString()), bl = buf.readUInt32LE(20 + jl);
  const bin = Buffer.from(buf.slice(28 + jl, 28 + jl + bl));
  return { J, bin, extra: [] };
}

// an accessor's values as a flat typed array (strides and normalised ints read plainly)
function acc(g, i) {
  const a = g.J.accessors[i], v = g.J.bufferViews[a.bufferView], T = COMP[a.componentType], nc = NC[a.type], n = a.count * nc;
  const off = (v.byteOffset || 0) + (a.byteOffset || 0), es = T.BYTES_PER_ELEMENT, stride = v.byteStride || es * nc, out = new T(n);
  const dv = new DataView(g.bin.buffer, g.bin.byteOffset);
  const rd = { 5120: o => dv.getInt8(o), 5121: o => dv.getUint8(o), 5122: o => dv.getInt16(o, true), 5123: o => dv.getUint16(o, true), 5125: o => dv.getUint32(o, true), 5126: o => dv.getFloat32(o, true) }[a.componentType];
  for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) out[k * nc + c] = rd(off + k * stride + c * es);
  return out;
}

// 4x4 column-major helpers
function inv4(m) {
  const a = m, o = new Float64Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}

// a skin's bind joints: names, parent (index in the skin, -1 at the top), world bind matrix (inverse of the inverse bind),
// head place and unit rotation (columns)
function skinOf(g, si) {
  const J = g.J, s = J.skins[si || 0], ibm = acc(g, s.inverseBindMatrices), parentNode = new Map();
  J.nodes.forEach((n, i) => (n.children || []).forEach(c => parentNode.set(c, i)));
  const at = new Map(s.joints.map((nd, j) => [nd, j]));
  const bones = s.joints.map((nd, j) => { const W = inv4(ibm.subarray(j * 16, j * 16 + 16)), R = [];
    for (let c = 0; c < 3; c++) { const l = Math.hypot(W[c * 4], W[c * 4 + 1], W[c * 4 + 2]); R.push([W[c * 4] / l, W[c * 4 + 1] / l, W[c * 4 + 2] / l]); }
    let p = parentNode.get(nd); while (p !== undefined && !at.has(p)) p = parentNode.get(p);
    return { name: J.nodes[nd].name, node: nd, parent: p === undefined ? -1 : at.get(p), world: W, head: [W[12], W[13], W[14]], R }; });
  return { skin: s, bones, index: new Map(bones.map((b, j) => [b.name, j])) };
}

// every mesh node with a skin: its first primitive's points, triangles, uv and weights (k = 4 or 8 a point)
function meshes(g) {
  const J = g.J;
  return J.nodes.map((n, ni) => [n, ni]).filter(([n]) => n.mesh !== undefined).map(([n, ni]) => { const pr = J.meshes[n.mesh].primitives[0], at = pr.attributes;
    const P = acc(g, at.POSITION), cnt = P.length / 3, sets = [["JOINTS_0", "WEIGHTS_0"], ["JOINTS_1", "WEIGHTS_1"]].filter(([a, b]) => at[a] !== undefined && at[b] !== undefined);
    const k = sets.length * 4, idx = new Uint16Array(cnt * k), w = new Float32Array(cnt * k);
    sets.forEach(([ja, wa], s) => { const jj = acc(g, at[ja]), ww = acc(g, at[wa]), norm = J.accessors[at[wa]].normalized ? (J.accessors[at[wa]].componentType === 5121 ? 255 : 65535) : 1;
      for (let i = 0; i < cnt; i++) for (let c = 0; c < 4; c++) { idx[i * k + s * 4 + c] = jj[i * 4 + c]; w[i * k + s * 4 + c] = ww[i * 4 + c] / norm; } });
    return { name: n.name || ("mesh" + n.mesh), node: ni, mesh: n.mesh, skin: n.skin, prim: pr, P, T: pr.indices !== undefined ? acc(g, pr.indices) : null, k, idx, w }; });
}

// add a float accessor (data appended to the binary chunk at write); returns its index
function addFloat(g, arr, type, withMinMax) {
  const J = g.J, nc = NC[type], b = Buffer.from(new Float32Array(arr).buffer), pad = (4 - (g.bin.length + g.extra.reduce((s, x) => s + x.length, 0)) % 4) % 4;
  if (pad) g.extra.push(Buffer.alloc(pad));
  const off = g.bin.length + g.extra.reduce((s, x) => s + x.length, 0); g.extra.push(b);
  J.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length });
  const a = { bufferView: J.bufferViews.length - 1, componentType: 5126, count: arr.length / nc, type };
  if (withMinMax) { const mn = Array(nc).fill(Infinity), mx = Array(nc).fill(-Infinity); for (let i = 0; i < arr.length; i++) { const c = i % nc; if (arr[i] < mn[c]) mn[c] = arr[i]; if (arr[i] > mx[c]) mx[c] = arr[i]; }
    a.min = mn.map(v => Math.fround(v)); a.max = mx.map(v => Math.fround(v)); }
  J.accessors.push(a); return J.accessors.length - 1;
}

function write(g, file) {
  const bin = Buffer.concat([g.bin, ...g.extra]), bpad = (4 - bin.length % 4) % 4, binP = Buffer.concat([bin, Buffer.alloc(bpad)]);
  g.J.buffers = [{ byteLength: binP.length }];
  let js = Buffer.from(JSON.stringify(g.J)); const jpad = (4 - js.length % 4) % 4; js = Buffer.concat([js, Buffer.alloc(jpad, 0x20)]);
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binP.length, 8);
  const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4E4F534A, 4);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(binP.length, 0); c1.writeUInt32LE(0x004E4942, 4);
  const out = Buffer.concat([h, c0, js, c1, binP]); if (file) fs.writeFileSync(file, out); return out;
}

module.exports = { read, acc, skinOf, meshes, addFloat, write, inv4 };
