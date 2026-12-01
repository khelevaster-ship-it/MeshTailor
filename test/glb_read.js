// read a glb kept as a test_model/*.js file (base64): { J, meshes: [{ name, P, T }] }, positions as stored (the references have no node moves)
const fs = require("fs");
module.exports = function (jsFile) {
  const s = fs.readFileSync(jsFile, "utf8"), b64 = s.slice(s.indexOf('= "') + 3, s.lastIndexOf('"')), buf = Buffer.from(b64, "base64");
  const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString()), bin = buf.slice(20 + jl + 8);
  const acc = i => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], off = (v.byteOffset || 0) + (a.byteOffset || 0), n = a.count * ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 })[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]; return new T(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * T.BYTES_PER_ELEMENT)); };
  return { J, meshes: J.nodes.filter(n => n.mesh !== undefined).map(n => { const pr = J.meshes[n.mesh].primitives[0]; return { name: n.name, node: n, P: acc(pr.attributes.POSITION), T: Uint32Array.from(acc(pr.indices)) }; }) };
};
