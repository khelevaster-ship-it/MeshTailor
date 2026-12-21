// GLB core: reads a .glb's own bytes. three.js r128 keeps only the first four bone weights of a point and rescales them
// to add up to 1 when it opens a file (docs/findings.md, 2), so MeshGrip reads the skin from the file itself: all eight
// weights (JOINTS_0/WEIGHTS_0 and JOINTS_1/WEIGHTS_1), the joints, the bind matrices and the node tree, untouched.
// Stage 1 only reads; writing additions (stage 2) will copy every existing byte through.
// Plain JavaScript, no libraries: the same file runs in the page and in the checks (node).
(function glbCoreSource(root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.MESHGRIP_BREAK) || (root && root.MESHGRIP_BREAK) || "";
  const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

  class GlbError extends Error {}

  // parse(bytes) -> { json, bin, accessor(i) -> Float64Array (normalized ints scaled to 0..1), raw(i) -> typed array, count, size }
  function parse(input) {
    const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (u8.length < 20) throw new GlbError("This is not a .glb file (too short).");
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new GlbError("This is not a .glb file. Export it from MeshTailor as dressed.glb.");
    if (dv.getUint32(4, true) !== 2) throw new GlbError("This .glb is not glTF 2.0.");
    let off = 12, json = null, bin = null;
    while (off + 8 <= u8.length) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true), start = off + 8;
      if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(u8.subarray(start, start + len)));
      else if (type === 0x004e4942 && !bin) bin = u8.subarray(start, start + len);
      off = start + len + ((4 - (len % 4)) % 4);
    }
    if (!json) throw new GlbError("This .glb has no description inside it.");
    const used = json.extensionsRequired || [];
    if (used.includes("KHR_draco_mesh_compression") || used.includes("EXT_meshopt_compression"))
      throw new GlbError("This .glb is packed (Draco or meshopt), so its points cannot be read as they are. In MeshTailor, export it again as dressed.glb (it is never packed).");
    const cache = new Map();
    function raw(i) {
      const a = json.accessors[i]; if (!a) throw new GlbError("The file points at a missing accessor " + i + ".");
      const [T, bytes] = COMP[a.componentType], n = SIZE[a.type], count = a.count;
      if (a.bufferView === undefined) return new T(count * n);
      const bv = json.bufferViews[a.bufferView];
      if ((bv.buffer || 0) !== 0 || !bin) throw new GlbError("This .glb keeps its data in a separate file. Export a single .glb.");
      const base = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * bytes;
      const out = new T(count * n), d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
      const get = { 1: T === Int8Array ? (o) => d.getInt8(o) : (o) => d.getUint8(o), 2: T === Int16Array ? (o) => d.getInt16(o, true) : (o) => d.getUint16(o, true),
        4: T === Float32Array ? (o) => d.getFloat32(o, true) : (o) => d.getUint32(o, true) }[bytes];
      for (let k = 0; k < count; k++) for (let c = 0; c < n; c++) out[k * n + c] = get(base + k * stride + c * bytes);
      return out;
    }
    function accessor(i) {
      if (cache.has(i)) return cache.get(i);
      const a = json.accessors[i], r = raw(i), out = new Float64Array(r.length), s = a.normalized && NORM[a.componentType];
      for (let k = 0; k < r.length; k++) out[k] = s ? Math.max(r[k] / s, -1) : r[k];
      cache.set(i, out); return out;
    }
    return { json, bin, bytes: u8, raw, accessor, size: i => SIZE[json.accessors[i].type], count: i => json.accessors[i].count };
  }

  // 4x4 matrices as column-major arrays of 16 (glTF's order)
  function mul(a, b) {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
    return o;
  }
  // the inverse of a 4x4 (Gauss-Jordan with partial pivoting, column-major in and out); null if it has none
  function invert(m) {
    const A = [];
    for (let r = 0; r < 4; r++) { const row = []; for (let c = 0; c < 4; c++) row.push(m[c * 4 + r]); for (let c = 0; c < 4; c++) row.push(r === c ? 1 : 0); A.push(row); }
    for (let c = 0; c < 4; c++) {
      let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-300) return null; [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c]; for (let k = 0; k < 8; k++) A[c][k] /= d;
      for (let r = 0; r < 4; r++) if (r !== c && A[r][c]) { const f = A[r][c]; for (let k = 0; k < 8; k++) A[r][k] -= f * A[c][k]; }
    }
    const o = new Float64Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = A[r][4 + c];
    return o;
  }
  function identity() { const o = new Float64Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; }
  function nodeLocal(n) {
    if (n.matrix) return Float64Array.from(n.matrix);
    const t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
    const [x, y, z, w] = q, o = new Float64Array(16);
    o[0] = (1 - 2 * (y * y + z * z)) * s[0]; o[1] = 2 * (x * y + z * w) * s[0]; o[2] = 2 * (x * z - y * w) * s[0];
    o[4] = 2 * (x * y - z * w) * s[1]; o[5] = (1 - 2 * (x * x + z * z)) * s[1]; o[6] = 2 * (y * z + x * w) * s[1];
    o[8] = 2 * (x * z + y * w) * s[2]; o[9] = 2 * (y * z - x * w) * s[2]; o[10] = (1 - 2 * (x * x + y * y)) * s[2];
    o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o;
  }
  // every node's parent and world matrix (the pose stored in the file)
  function nodeWorlds(json) {
    const nodes = json.nodes || [], parent = new Int32Array(nodes.length).fill(-1), world = new Array(nodes.length);
    nodes.forEach((n, i) => (n.children || []).forEach(c => { parent[c] = i; }));
    const visit = i => { if (world[i]) return world[i]; const L = nodeLocal(nodes[i]); world[i] = parent[i] < 0 ? L : mul(visit(parent[i]), L); return world[i]; };
    for (let i = 0; i < nodes.length; i++) visit(i);
    return { parent, world };
  }

  // the skinned meshes: for each mesh node with a skin, each triangle primitive's points, triangles and all eight weights.
  // Weights are read exactly as stored (WEIGHTS_1 included); the break weights4 drops JOINTS_1/WEIGHTS_1, as three.js does.
  function skinnedMeshes(g) {
    const json = g.json, out = [];
    (json.nodes || []).forEach((n, ni) => {
      if (n.mesh === undefined || n.skin === undefined) return;
      const mesh = json.meshes[n.mesh];
      mesh.primitives.forEach((p, pi) => {
        if (p.mode !== undefined && p.mode !== 4) return;
        const A = p.attributes; if (A.POSITION === undefined || A.JOINTS_0 === undefined || A.WEIGHTS_0 === undefined) return;
        const P = g.accessor(A.POSITION), nv = P.length / 3;
        const sets = [[A.JOINTS_0, A.WEIGHTS_0]];
        if (A.JOINTS_1 !== undefined && A.WEIGHTS_1 !== undefined && BRK !== "weights4") sets.push([A.JOINTS_1, A.WEIGHTS_1]);
        const k = sets.length * 4, J = new Uint16Array(nv * k), W = new Float64Array(nv * k);
        sets.forEach(([ja, wa], s) => { const jj = g.raw(ja), ww = g.accessor(wa); for (let v = 0; v < nv; v++) for (let c = 0; c < 4; c++) { J[v * k + s * 4 + c] = jj[v * 4 + c]; W[v * k + s * 4 + c] = ww[v * 4 + c]; } });
        let T; if (p.indices !== undefined) T = Uint32Array.from(g.raw(p.indices)); else { T = new Uint32Array(nv); for (let i = 0; i < nv; i++) T[i] = i; }
        out.push({ node: ni, name: n.name || mesh.name || "mesh " + n.mesh, mesh: n.mesh, primitive: pi, skin: n.skin, P, T, J, W, k, n: nv });
      });
    });
    return out;
  }


  // ---------- writing: the body copied through, the prop added ----------
  // A .glb from a description and its data (the binary chunk padded to 4 bytes).
  function build(json, bin) {
    const enc = new TextEncoder(), js = enc.encode(JSON.stringify(json)), jp = (4 - (js.length % 4)) % 4, bp = (4 - (bin.length % 4)) % 4;
    const total = 12 + 8 + js.length + jp + 8 + bin.length + bp, out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, js.length + jp, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + js.length + jp);
    const o = 20 + js.length + jp; dv.setUint32(o, bin.length + bp, true); dv.setUint32(o + 4, 0x004e4942, true); out.set(bin, o + 8);
    return out;
  }

  // graft(body, prop, { parent, matrix, name }): the body file with the prop added under one of its nodes (the hand
  // bone), as a plain mesh: not skinned, not merged into the body, its own materials and pictures.
  // Nothing already in the body is rewritten: its accessors, buffer views, pictures, skins, joints and their matrices
  // keep their indices and bytes; the prop's data is appended after them. The only edits to the body's description are
  // the parent node's children list (one new child) and the buffer's length.
  //   body, prop: parsed (parse()); parent: node index; matrix: the prop's place relative to that node (column-major 16)
  // Returns the new .glb bytes and where things went.
  function graft(body, prop, opt) {
    const BR = BRK, json = JSON.parse(JSON.stringify(body.json)), pj = prop.json;
    const base = body.bin ? body.bin.length + ((4 - (body.bin.length % 4)) % 4) : 0;
    const pbin = prop.bin || new Uint8Array(0), bin = new Uint8Array(base + pbin.length);
    if (body.bin) bin.set(body.bin); bin.set(pbin, base);
    if (BR === "glbtouch" && json.accessors[0]) json.accessors[0].count = Math.max(1, json.accessors[0].count - 1);   // (the break: an old accessor rewritten)
    if (BR === "ibmmove" && json.skins && json.skins[0]) { const v = json.bufferViews[json.accessors[json.skins[0].inverseBindMatrices].bufferView]; for (let i = 0; i < 4; i++) bin[(v.byteOffset || 0) + 48 + i] ^= 0x01; }
    if (BR === "reorder") { const a = json.accessors[json.meshes[0].primitives[0].indices]; if (a) { const v = json.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0), w = a.componentType === 5125 ? 4 : 2; for (let i = 0; i < w; i++) { const t = bin[o + i]; bin[o + i] = bin[o + w + i]; bin[o + w + i] = t; } } }
    const off = k => (json[k] = json[k] || []).length;
    const map = { bufferViews: off("bufferViews"), accessors: off("accessors"), images: off("images"), samplers: off("samplers"), textures: off("textures"), materials: off("materials"), meshes: off("meshes"), nodes: off("nodes") };
    for (const v of pj.bufferViews || []) json.bufferViews.push(Object.assign({}, v, { buffer: 0, byteOffset: (v.byteOffset || 0) + base }));
    for (const a of pj.accessors || []) { const c = Object.assign({}, a); if (c.bufferView !== undefined) c.bufferView += map.bufferViews; if (c.sparse) delete c.sparse; json.accessors.push(c); }
    for (const im of pj.images || []) { const c = Object.assign({}, im); if (c.bufferView !== undefined) c.bufferView += map.bufferViews; json.images.push(c); }
    for (const s of pj.samplers || []) json.samplers.push(Object.assign({}, s));
    for (const t of pj.textures || []) { const c = Object.assign({}, t); if (c.source !== undefined) c.source += map.images; if (c.sampler !== undefined) c.sampler += map.samplers; json.textures.push(c); }
    const retex = o => { if (!o || typeof o !== "object") return; for (const k in o) { if (/Texture$/.test(k) && o[k] && o[k].index !== undefined) o[k].index += map.textures; else retex(o[k]); } };
    for (const m of pj.materials || []) { const c = JSON.parse(JSON.stringify(m)); retex(c); json.materials.push(c); }
    for (const m of pj.meshes || []) {
      const c = JSON.parse(JSON.stringify(m));
      for (const p of c.primitives) {
        for (const k in p.attributes) p.attributes[k] += map.accessors;
        if (p.indices !== undefined) p.indices += map.accessors; if (p.material !== undefined) p.material += map.materials;
        if (p.targets) delete p.targets; if (BR !== "propskin") { delete p.attributes.JOINTS_0; delete p.attributes.WEIGHTS_0; delete p.attributes.JOINTS_1; delete p.attributes.WEIGHTS_1; }
      }
      json.meshes.push(c);
    }
    for (const n of pj.nodes || []) { const c = Object.assign({}, n); if (BR !== "propskin") delete c.skin; delete c.camera; if (c.mesh !== undefined) c.mesh += map.meshes; if (c.children) c.children = c.children.map(i => i + map.nodes); json.nodes.push(c); }
    const roots = (pj.scenes && pj.scenes[pj.scene || 0] ? pj.scenes[pj.scene || 0].nodes : (pj.nodes || []).map((_, i) => i)).map(i => i + map.nodes);
    // the prop's own node, on the hand: its place is the seat
    json.nodes.push({ name: opt.name || "grip_prop", matrix: Array.from(opt.matrix), children: roots });
    const gripNode = json.nodes.length - 1; addPoints(json, opt.points).forEach(i => json.nodes[gripNode].children.push(i));
    if (BR === "propmerge") { const bodyMesh = json.nodes.find(n => n.mesh !== undefined && n.skin !== undefined); const pm = json.meshes[json.nodes[roots[0]].mesh]; if (bodyMesh && pm) json.meshes[bodyMesh.mesh].primitives.push(...pm.primitives); }
    if (BR === "proproot") { const sc = json.scenes[json.scene || 0]; sc.nodes = sc.nodes.concat([gripNode]); }
    else { const p = json.nodes[opt.parent]; p.children = (p.children || []).concat([gripNode]); }
    for (const k of ["extensionsUsed"]) if (pj[k]) json[k] = Array.from(new Set((json[k] || []).concat(pj[k])));
    for (const k of Object.keys(map)) if (!json[k].length) delete json[k];
    json.buffers = [{ byteLength: bin.length }];
    return { bytes: build(json, bin), gripNode, map };
  }

  // a matrix as translation, rotation [x, y, z, w] and scale (glTF's order)
  function trsOf(m) {
    const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
    const r00 = m[0] / sx, r10 = m[1] / sx, r20 = m[2] / sx, r01 = m[4] / sy, r11 = m[5] / sy, r21 = m[6] / sy, r02 = m[8] / sz, r12 = m[9] / sz, r22 = m[10] / sz, tr = r00 + r11 + r22;
    let x, y, z, w;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (r21 - r12) / s; y = (r02 - r20) / s; z = (r10 - r01) / s; }
    else if (r00 > r11 && r00 > r22) { const s = Math.sqrt(1 + r00 - r11 - r22) * 2; w = (r21 - r12) / s; x = s / 4; y = (r01 + r10) / s; z = (r02 + r20) / s; }
    else if (r11 > r22) { const s = Math.sqrt(1 + r11 - r00 - r22) * 2; w = (r02 - r20) / s; x = (r01 + r10) / s; y = s / 4; z = (r12 + r21) / s; }
    else { const s = Math.sqrt(1 + r22 - r00 - r11) * 2; w = (r10 - r01) / s; x = (r02 + r20) / s; y = (r12 + r21) / s; z = s / 4; }
    const l = Math.hypot(x, y, z, w), out = { translation: [m[12], m[13], m[14]], rotation: [x / l, y / l, z / l, w / l] };
    if (Math.abs(sx - 1) > 1e-7 || Math.abs(sy - 1) > 1e-7 || Math.abs(sz - 1) > 1e-7) out.scale = [sx, sy, sz];
    return out;
  }
  // addClip(glb, { name, keys: [{ node, rotation: [x, y, z, w] }], extras }): the file with one more animation clip,
  // holding the hand's pose as rotation keys on the bones that moved (two equal keys, at 0 and 1/30 s, because some
  // importers drop a clip of no length), and the grip's description in the file's extras ("meshgrip").
  // Like graft, nothing already in the file is rewritten: the data is appended; clips already there are kept.
  function addClip(g, opt) {
    const json = JSON.parse(JSON.stringify(g.json)), base = g.bin ? g.bin.length + ((4 - (g.bin.length % 4)) % 4) : 0;
    const keys = opt.keys || [], floats = new Float32Array(2 + keys.length * 8);
    floats[0] = 0; floats[1] = 1 / 30;
    keys.forEach((k, i) => { for (let t = 0; t < 2; t++) floats.set(k.rotation, 2 + i * 8 + t * 4); });
    const add = new Uint8Array(floats.buffer), bin = new Uint8Array(base + add.length);
    if (g.bin) bin.set(g.bin); bin.set(add, base);
    json.bufferViews = json.bufferViews || []; json.accessors = json.accessors || [];
    json.bufferViews.push({ buffer: 0, byteOffset: base, byteLength: add.length }); const bv = json.bufferViews.length - 1;
    json.accessors.push({ bufferView: bv, byteOffset: 0, componentType: 5126, count: 2, type: "SCALAR", min: [0], max: [1 / 30] }); const input = json.accessors.length - 1;
    const anim = { name: opt.name || "grip", channels: [], samplers: [] };
    keys.forEach((k, i) => {
      json.accessors.push({ bufferView: bv, byteOffset: 8 + i * 32, componentType: 5126, count: 2, type: "VEC4" });
      anim.samplers.push({ input, output: json.accessors.length - 1, interpolation: "LINEAR" });
      anim.channels.push({ sampler: i, target: { node: k.node, path: BRK === "keymove" ? "translation" : "rotation" } });
    });
    if (BRK === "keymove" && keys.length) { // the break: a translation key (its values are the rotation's first three numbers)
      json.accessors[json.accessors.length - keys.length].type = "VEC3"; }
    if (keys.length) (json.animations = json.animations || []).push(anim);
    // glTF lets a clip move only a node written as translation, rotation and scale, not as one matrix. A keyed bone
    // written as a matrix is written again as those three: the same rest place, only spelled the other way.
    for (const k of keys) { const n = json.nodes[k.node]; if (n.matrix) { Object.assign(n, trsOf(n.matrix)); delete n.matrix; } }
    if (BRK === "bakepose") for (const k of keys) json.nodes[k.node].rotation = Array.from(k.rotation); // the break: the pose baked into the rest
    if (opt.extras) { json.extras = Object.assign({}, json.extras || {}, { meshgrip: opt.extras }); }
    json.buffers = [{ byteLength: bin.length }];
    return build(json, bin);
  }

  // seated(prop, matrix, name): the prop's own file with one new top node over its scene, placed by `matrix`, so the
  // file's origin is the grip point (for a socket in a game engine). The prop's data is copied as it is.
  // points: [{ name, matrix }] empty nodes beside the prop, placed from the grip point (a second hand's place, grip_off)
  function addPoints(json, points) { return BRK === "nogripoff" ? [] : (points || []).map(p => json.nodes.push({ name: p.name, matrix: Array.from(p.matrix) }) - 1); }
  function seated(g, matrix, name, points) {
    const json = JSON.parse(JSON.stringify(g.json)), sc = json.scenes && json.scenes[json.scene || 0];
    const roots = sc ? sc.nodes.slice() : (json.nodes || []).map((_, i) => i);
    (json.nodes = json.nodes || []).push({ name: name || "prop", matrix: Array.from(matrix), children: roots });
    const top = json.nodes.length - 1, tops = [top].concat(addPoints(json, points));
    if (sc) sc.nodes = tops; else { json.scenes = [{ nodes: tops }]; json.scene = 0; }
    return build(json, g.bin || new Uint8Array(0));
  }

  const api = { parse, skinnedMeshes, nodeWorlds, nodeLocal, mul, invert, identity, GlbError, build, graft, addClip, seated, trsOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.GlbCore = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
