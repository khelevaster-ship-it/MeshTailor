// MeshTailor body core: new bodies from MakeHuman's shapes, and the game skeleton fitted onto any body built on
// MakeHuman's 13,380 skin points (the same points in the same order).
//  - makeBody({ gender, age, muscle, weight, height }) blends MakeHuman's macro shapes the way MakeHuman does
//    (each value split onto its key shapes; height on top) and stands the body on the floor, in metres, facing +Z.
//  - fitSkeleton(points) moves every joint of the skeleton to that body: first the whole skeleton by the best
//    fit of the two bodies (size, turn, place), then each joint by how the surface round it moved. Bones keep their
//    turn, re-aimed down their own length to their child. The weights belong to the points, so they carry over.
// Data: body_shapes.js (window.MeshTailorBodyShapes) and game_skeleton.js (window.MeshTailorSkeleton), unpacked
// with fflate. Plain arrays out.
"use strict";
(function (root) {
  const N = 13380;
  const unpack = (b64, Type) => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); const raw = root.fflate.unzlibSync(u8); return new Type(raw.buffer, raw.byteOffset, raw.byteLength / Type.BYTES_PER_ELEMENT); };

  /* ---------- new bodies ---------- */
  let shapes = null;
  function loadShapes() {
    if (shapes) return shapes; const D = root.MeshTailorBodyShapes; if (!D) return null;
    const base = unpack(D.base, Float32Array), tri = unpack(D.tri, Uint16Array), idx = unpack(D.idx, Uint16Array), d = unpack(D.d, Int16Array), T = new Map();
    let o = 0; for (const [name, n] of D.targets) { T.set(name, { o, n }); o += n; }
    return (shapes = { base, tri, idx, d, unit: D.unit, T });
  }
  const clamp = v => Math.min(1, Math.max(0, +v || 0));
  // MakeHuman's split of each value onto its key shapes. Age runs child (0) .. young (0.5 of MakeHuman's scale,
  // 25 years) .. old (1, 90 years); a child here is MakeHuman's 10 years, the youngest kept
  function parts(p) {
    const g = clamp(p.gender), a = Math.max(0.1875, clamp(p.age)), c = {};
    c.gender = [["female", 1 - g], ["male", g]];
    c.age = a < 0.5 ? [["child", 1 - (a - 0.1875) / 0.3125], ["young", (a - 0.1875) / 0.3125]] : [["young", 1 - (a - 0.5) / 0.5], ["old", (a - 0.5) / 0.5]];
    for (const [k, lo, mid, hi] of [["muscle", "minmuscle", "averagemuscle", "maxmuscle"], ["weight", "minweight", "averageweight", "maxweight"]]) {
      const v = clamp(p[k] === undefined ? 0.5 : p[k]); c[k] = v < 0.5 ? [[lo, 1 - 2 * v], [mid, 2 * v]] : [[mid, 2 - 2 * v], [hi, 2 * v - 1]]; }
    const h = clamp(p.height === undefined ? 0.5 : p.height); c.height = [["minheight", Math.max(0, 1 - 2 * h)], ["maxheight", Math.max(0, 2 * h - 1)]];
    return c;
  }
  // the shapes and their weights for these values
  function stack(p) {
    const c = parts(p), out = [];
    for (const [g, gw] of c.gender) for (const [a, aw] of c.age) {
      if (gw * aw > 0) out.push(["race-" + g + "-" + a, gw * aw]);
      for (const [m, mw] of c.muscle) for (const [w, ww] of c.weight) {
        const b = gw * aw * mw * ww; if (!(b > 0)) continue;
        out.push(["universal-" + [g, a, m, w].join("-"), b]);
        for (const [h, hw] of c.height) if (hw > 0) out.push(["height-" + [g, a, m, w, h].join("-"), b * hw]);
      }
    }
    return out;
  }
  // a new body: { P (metres, flat xyz), T (triangles), height (m) }
  function makeBody(p) {
    const S = loadShapes(); if (!S) return null;
    const P = Float64Array.from(S.base);
    if (!(root.__clothpin && root.__clothpin.noBodyShapes)) for (const [name, w] of stack(p || {})) {
      const t = S.T.get(name); if (!t) continue; const f = w * S.unit;
      for (let j = 0; j < t.n; j++) { const i = S.idx[t.o + j] * 3, k = (t.o + j) * 3; P[i] += f * S.d[k]; P[i + 1] += f * S.d[k + 1]; P[i + 2] += f * S.d[k + 2]; }
    }
    let y0 = Infinity, y1 = -Infinity, cx = 0, cz = 0; for (let i = 0; i < N; i++) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); cx += P[i * 3]; cz += P[i * 3 + 2]; } cx /= N; cz /= N;
    const out = new Float32Array(N * 3); for (let i = 0; i < N; i++) { out[i * 3] = P[i * 3] - cx; out[i * 3 + 1] = P[i * 3 + 1] - y0; out[i * 3 + 2] = P[i * 3 + 2] - cz; }
    return { P: out, T: Uint32Array.from(S.tri), height: y1 - y0 };
  }
  // a seeded random body of a kind ("man", "woman", "child", "elder"): the values, from a seed
  function randomValues(kind, seed) {
    let s = (seed >>> 0) || 1; const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    const between = (a, b) => a + (b - a) * r();
    const v = { muscle: between(0.25, 0.75), weight: between(0.2, 0.8), height: between(0.3, 0.6) };   // height 0.3 .. 0.6: a man about 1.57 .. 1.84 m, a woman 1.44 .. 1.70 m
    if (kind === "woman") Object.assign(v, { gender: between(0, 0.1), age: between(0.5, 0.7) });
    else if (kind === "child") Object.assign(v, { gender: r() < 0.5 ? between(0, 0.1) : between(0.9, 1), age: between(0.19, 0.38) });
    else if (kind === "elder") Object.assign(v, { gender: r() < 0.5 ? between(0, 0.1) : between(0.9, 1), age: between(0.8, 0.95), muscle: between(0.15, 0.5) });
    else Object.assign(v, { gender: between(0.9, 1), age: between(0.5, 0.7) });
    return v;
  }

  /* ---------- the skeleton ---------- */
  let skel = null;
  function loadSkeleton() {
    if (skel) return skel; const D = root.MeshTailorSkeleton; if (!D) return null;
    const q = unpack(D.w, Uint16Array), w = new Float32Array(q.length); for (let i = 0; i < q.length; i++) w[i] = q[i] / 65535;
    return (skel = { bones: D.bones, k: D.k, idx: Uint16Array.from(unpack(D.idx, Uint8Array)), w, P: unpack(D.points, Float32Array), tri: unpack(D.tri, Uint16Array) });
  }
  // a body is on MakeHuman's points when it has 13,380 points and its triangles are the skeleton body's own
  function onMakeHumanPoints(count, index) {
    const K = loadSkeleton(); if (!K || count !== N || !index) return false;
    const key = (a, b, c) => { const s = [a, b, c].sort((x, y) => x - y); return s[0] * 1e10 + s[1] * 1e5 + s[2]; };
    const have = new Set(); for (let t = 0; t < K.tri.length; t += 3) have.add(key(K.tri[t], K.tri[t + 1], K.tri[t + 2]));
    let n = 0, ok = 0; for (let t = 0; t + 2 < index.length; t += 3) { if (index[t] === index[t + 1] || index[t + 1] === index[t + 2]) continue; n++; if (have.has(key(index[t], index[t + 1], index[t + 2]))) ok++; }
    return n > 0 && ok / n > 0.98;
  }
  // best size, turn and place taking the points A onto B (Umeyama), as { s, R (3x3 rows), ta, tb }: x -> s R (x - ta) + tb
  function similarity(A, B) {
    const n = A.length / 3, ma = [0, 0, 0], mb = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { ma[c] += A[i * 3 + c] / n; mb[c] += B[i * 3 + c] / n; }
    const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let va = 0;
    for (let i = 0; i < n; i++) { const a = [A[i * 3] - ma[0], A[i * 3 + 1] - ma[1], A[i * 3 + 2] - ma[2]], b = [B[i * 3] - mb[0], B[i * 3 + 1] - mb[1], B[i * 3 + 2] - mb[2]]; va += a[0] * a[0] + a[1] * a[1] + a[2] * a[2]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) H[r][c] += b[r] * a[c]; }
    // the turn: polar part of H, by repeated averaging with its inverse transpose (a 3x3 needs only a few rounds)
    let R = H.map(r => r.slice()); const det = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    for (let it = 0; it < 30; it++) { const d = det(R); if (Math.abs(d) < 1e-30) break; const iT = [[(R[1][1] * R[2][2] - R[1][2] * R[2][1]) / d, (R[1][2] * R[2][0] - R[1][0] * R[2][2]) / d, (R[1][0] * R[2][1] - R[1][1] * R[2][0]) / d], [(R[0][2] * R[2][1] - R[0][1] * R[2][2]) / d, (R[0][0] * R[2][2] - R[0][2] * R[2][0]) / d, (R[0][1] * R[2][0] - R[0][0] * R[2][1]) / d], [(R[0][1] * R[1][2] - R[0][2] * R[1][1]) / d, (R[0][2] * R[1][0] - R[0][0] * R[1][2]) / d, (R[0][0] * R[1][1] - R[0][1] * R[1][0]) / d]];
      R = R.map((r, i) => r.map((x, j) => 0.5 * (x + iT[i][j]))); }
    let tr = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) tr += R[r][c] * H[r][c];
    return { s: va > 0 ? tr / va : 1, R, ta: ma, tb: mb };
  }
  // the skeleton's bones fitted to a body on MakeHuman's points (flat xyz, any size, place and turn). Returns
  // { bones: [{ name, parent, kind, world (16, column major) }], idx, w, k, scale }
  function fitSkeleton(P) {
    const T = root.THREE, K = loadSkeleton(); if (!K || P.length !== N * 3) return null;
    const noFit = !!(root.__clothpin && root.__clothpin.noSkeletonFit);
    const sim = similarity(K.P, P), Rm = new T.Matrix4().set(sim.R[0][0], sim.R[0][1], sim.R[0][2], 0, sim.R[1][0], sim.R[1][1], sim.R[1][2], 0, sim.R[2][0], sim.R[2][1], sim.R[2][2], 0, 0, 0, 0, 1);
    const place = v => v.sub(new T.Vector3(...sim.ta)).applyMatrix4(Rm).multiplyScalar(sim.s).add(new T.Vector3(...sim.tb));
    const Q = new Float32Array(N * 3), v = new T.Vector3(); for (let i = 0; i < N; i++) { place(v.set(K.P[i * 3], K.P[i * 3 + 1], K.P[i * 3 + 2])); Q[i * 3] = v.x; Q[i * 3 + 1] = v.y; Q[i * 3 + 2] = v.z; }
    const W = K.bones.map(b => new T.Matrix4().fromArray(b.world)), heads = W.map(m => place(new T.Vector3().setFromMatrixPosition(m)));
    // each joint moves with the surface round it: the nearest points, nearer counting more
    const KN = 32, moved = heads.map(h => {
      if (noFit) return h.clone();
      const best = []; for (let i = 0; i < N; i++) { const d = (Q[i * 3] - h.x) ** 2 + (Q[i * 3 + 1] - h.y) ** 2 + (Q[i * 3 + 2] - h.z) ** 2; if (best.length < KN || d < best[best.length - 1][0]) { best.push([d, i]); best.sort((a, b) => a[0] - b[0]); if (best.length > KN) best.pop(); } }
      let sw = 0; const m = new T.Vector3(); for (const [d, i] of best) { const wt = 1 / (Math.sqrt(d) + 0.005); sw += wt; m.x += wt * (P[i * 3] - Q[i * 3]); m.y += wt * (P[i * 3 + 1] - Q[i * 3 + 1]); m.z += wt * (P[i * 3 + 2] - Q[i * 3 + 2]); }
      return h.clone().addScaledVector(m, 1 / sw);
    });
    // turns: the whole skeleton's turn, then each bone re-aimed down its length to its child (a bone with no child of
    // its own takes its parent's re-aim)
    const kids = K.bones.map(() => []); K.bones.forEach((b, i) => { if (b.parent >= 0) kids[b.parent].push(i); });
    const Rq = new T.Quaternion().setFromRotationMatrix(Rm), fix = [], out = [];
    K.bones.forEach((b, i) => {
      const pos = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3(); W[i].decompose(pos, q, sc); q.premultiply(Rq);
      const c = kids[i].filter(j => K.bones[j].kind === "main" && heads[j].distanceTo(heads[i]) > 0.01 * sim.s)[0];
      let f = new T.Quaternion();
      if (c !== undefined && !noFit) { const a = heads[c].clone().sub(heads[i]).normalize(), bb = moved[c].clone().sub(moved[i]).normalize(); f.setFromUnitVectors(a, bb); }
      else if (b.parent >= 0 && fix[b.parent]) f = fix[b.parent].clone();
      fix[i] = f; q.premultiply(f);
      out.push({ name: b.name, parent: b.parent, kind: b.kind, world: new T.Matrix4().compose(moved[i], q, sc).toArray() });
    });
    return { bones: out, idx: K.idx, w: K.w, k: K.k, scale: sim.s };
  }

  const api = { N, makeBody, randomValues, stack, loadShapes, loadSkeleton, onMakeHumanPoints, fitSkeleton, similarity };
  if (typeof module === "object" && module.exports) module.exports = api; else root.BodyCore = api;
})(typeof window !== "undefined" ? window : globalThis);
