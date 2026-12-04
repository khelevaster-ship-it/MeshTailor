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
    // the finger knuckles to their measured place, and the skin round them to match (fixKnuckles)
    const kn = fixKnuckles(out, P, K.idx, K.w, K.k, K.tri);
    return { bones: kn.bones, idx: kn.idx, w: kn.w, k: K.k, scale: sim.s, knuckles: kn.moved };
  }

  /* ---------- the finger knuckles ---------- */
  // Where each finger's first joint (the knuckle, index_01 .. pinky_01) sits along the line from the wrist through the
  // finger's joints to its tip, as a share of that line: measured on 50 people's hands in ContactPose (Brahmbhatt et
  // al., ECCV 2020, MIT licence; 21 measured joints a hand, one hand a person, the median). The game skeleton had the
  // knuckles 16 to 19 mm out toward the fingertips (where the fingers part, not where they bend: the index at 0.60 of
  // the way, against the measured 0.51), so a finger bent from inside itself and its tip never reached the middle of
  // the palm. Along the finger, the next two joints were where measured hands have them (within 2 mm).
  const KNUCKLE = { index: 0.506, middle: 0.467, ring: 0.469, pinky: 0.529 };
  // how far into the finger, from the back skin toward the pad, its joints sit: the bones lie nearer the back (thin skin
  // over the back, the soft pad under the bone); MakeHuman's own rig puts them at 44 to 55%
  const SINK = 0.4;
  // bones: [{ name, parent, world (16, column major) }], P: the body's points (flat xyz, the bones' frame), idx/w: k
  // weights a point, T: the body's triangles. For each finger on each hand:
  //  1. its knuckle bone goes back along the wrist-to-knuckle line to its measured place (lengths seen from the
  //     palm's side); then its three joints go down into the finger, to SINK of its depth in from the back skin (the
  //     game skeleton ran them along the back of the finger or up to 6 mm outside it, so a finger bent about a pivot
  //     outside itself, its pad swung out and struck the other fingers, and the fist stopped early). Each bone keeps its
  //     turn, re-aimed at its next joint (a bone's world matrix holds its own place, so nothing else moves);
  //  2. the skin round the knuckle: the weights shared by the hand and the four knuckle bones are evened out over the
  //     skin's neighbours, near the knuckles only (they already changed from hand to finger round the real knuckle;
  //     evening them stops single points being dragged across the bend);
  //  3. the two finger joints beyond: the weights there changed to the next bone about 1 cm before its joint, so skin
  //     in front of a joint turned with the bone past it and folded into the crease; they now change from one bone to
  //     the next evenly across the joint (a third of the middle finger bone's length each way).
  // A knuckle already within 3 mm of its place, and a joint within 1 mm of its depth, is left as it is, so a second run
  // changes nothing.
  // Returns { bones (a new list), idx, w (new arrays), moved: [{ bone, mm }] }; a skeleton without these bones comes
  // back unchanged.
  function fixKnuckles(bones, P, idx, w, k, T) {
    const V = root.THREE.Vector3, Q = root.THREE.Quaternion, M4 = root.THREE.Matrix4, at = new Map(bones.map((b, i) => [b.name, i]));
    const out = bones.map(b => Object.assign({}, b, { world: Array.from(b.world) })), moved = [], n = P.length / 3;
    idx = Uint16Array.from(idx); w = Float32Array.from(w);
    const pin = root.__clothpin || {}; if (pin.noKnuckles) return { bones: out, idx, w, moved };
    const head = i => new V(out[i].world[12], out[i].world[13], out[i].world[14]), pt = i => new V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const share = (i, b) => { let x = 0; for (let j = 0; j < k; j++) if (idx[i * k + j] === b) x += w[i * k + j]; return x; };
    let nb = null;   // the skin's neighbours, made when first needed
    const neighbours = () => { if (nb) return nb; nb = Array.from({ length: n }, () => []); const add = (a, b) => { if (a !== b && !nb[a].includes(b)) nb[a].push(b); };
      if (T) for (let t = 0; t + 2 < T.length; t += 3) { const a = T[t], b = T[t + 1], c = T[t + 2]; add(a, b); add(b, a); add(b, c); add(c, b); add(a, c); add(c, a); } return nb; };
    // a point's weights rewritten: its share of the bones in grp replaced by the given amounts (the rest kept), the k
    // biggest kept and summing to 1
    const rewrite = (i, grp, amounts) => {
      const m = new Map(); for (let j = 0; j < k; j++) { const b = idx[i * k + j], x = w[i * k + j]; if (x > 0 && !grp.includes(b)) m.set(b, (m.get(b) || 0) + x); }
      grp.forEach((b, g) => { if (amounts[g] > 1e-6) m.set(b, (m.get(b) || 0) + amounts[g]); });
      const top = [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, k), s = top.reduce((a, e) => a + e[1], 0) || 1;
      for (let j = 0; j < k; j++) { idx[i * k + j] = j < top.length ? top[j][0] : 0; w[i * k + j] = j < top.length ? top[j][1] / s : 0; }
    };
    for (const s of ["l", "r"]) {
      const hand = at.get("hand_" + s), done = [];
      if (hand === undefined) continue;
      // the fingertips: the point on each finger's last bone farthest from the wrist (skin, so it never moves)
      const H0 = head(hand), tips = {};
      for (const f in KNUCKLE) { const c = at.get(f + "_03_" + s); if (c === undefined) continue; let far = -1;
        for (let i = 0; i < n; i++) { if (share(i, c) < 0.5) continue; const d = pt(i).distanceToSquared(H0); if (d > far) { far = d; tips[f] = pt(i); } } }
      // the palm's side of the hand: square to the wrist-to-index-tip and wrist-to-little-tip lines, toward where the
      // resting fingers curl (from the skin only, so a second run reads the same)
      let palm = null;
      if (tips.index && tips.pinky) { palm = new V().crossVectors(tips.index.clone().sub(H0), tips.pinky.clone().sub(H0)).normalize(); let curl = 0;
        for (const f in KNUCKLE) { const x = at.get(f + "_01_" + s), y = at.get(f + "_03_" + s); if (x !== undefined && y !== undefined) curl += head(y).sub(head(x)).dot(palm); } if (curl < 0) palm.negate(); }
      // a joint's place across its finger: the line through the joint toward the pad (dir, square to the finger's
      // length) meets the skin on the back and on the pad; returns how far to move the joint along it so it sits SINK
      // of the way in from the back skin, or null when the line does not cross the finger's skin twice. Only skin
      // carried mostly by the bones in carry counts (they share the same skin before and after the weights are redone,
      // so a second run reads the same), and only within reach
      const across = (carry, J, along, dir, size) => { const sh = i => { let x = 0; for (const b of carry) x += share(i, b); return x; };
        const u = along.clone().normalize(), nn = dir.clone().addScaledVector(u, -dir.dot(u)).normalize(), reach = 0.03 * size / 0.19; let lo = Infinity, hi = -Infinity, hits = 0;
        if (!T) return null;
        const e1 = new V(), e2 = new V(), pv = new V(), tv = new V(), qv = new V();
        for (let t = 0; t + 2 < T.length; t += 3) { const ia = T[t], ib = T[t + 1], ic = T[t + 2];
          if (sh(ia) + sh(ib) + sh(ic) < 1.5) continue;
          const A0 = pt(ia); e1.copy(pt(ib)).sub(A0); e2.copy(pt(ic)).sub(A0); pv.crossVectors(nn, e2); const det = e1.dot(pv); if (Math.abs(det) < 1e-14) continue;
          tv.copy(J).sub(A0); const uu = tv.dot(pv) / det; if (uu < 0 || uu > 1) continue; qv.crossVectors(tv, e1); const vv = nn.dot(qv) / det; if (vv < 0 || uu + vv > 1) continue;
          const d = e2.dot(qv) / det; if (Math.abs(d) > reach) continue; lo = Math.min(lo, d); hi = Math.max(hi, d); hits++; }
        return hits >= 2 && hi - lo > 0.004 * size / 0.19 ? nn.multiplyScalar(lo + SINK * (hi - lo)) : null; };
      // a bone re-aimed: kept turned about its own length, its length's direction turned from 'from' to 'to'
      const aim = (i, at0, from, to) => { const M = new M4().fromArray(out[i].world), p = new V(), q = new Q(), sc = new V(); M.decompose(p, q, sc);
        if (from.lengthSq() > 1e-16 && to.lengthSq() > 1e-16) q.premultiply(new Q().setFromUnitVectors(from.clone().normalize(), to.clone().normalize())); out[i].world = new M4().compose(at0, q, sc).toArray(); };
      for (const f in KNUCKLE) {
        const a = at.get(f + "_01_" + s), b = at.get(f + "_02_" + s), c = at.get(f + "_03_" + s);
        if ([a, b, c].some(x => x === undefined)) continue;
        const C = head(c), tip = tips[f]; if (!tip) continue;
        const H = head(hand), A = head(a), B = head(b);
        // lengths seen from the palm's side (without their depth across the hand, which step 1b sets), so the depth
        // never moves the knuckle's share of the way
        const flat = (x, y) => { const d = y.clone().sub(x); if (palm) d.addScaledVector(palm, -d.dot(palm)); return d.length(); };
        const L1 = flat(H, A), L = L1 + flat(A, B) + flat(B, C) + flat(C, tip), want = KNUCKLE[f] * L;
        // 1a. the knuckle back along the wrist-to-knuckle line to its measured place
        let nA = A.clone(); if (L1 > 1e-6 && L1 - want >= 0.003 * L / 0.19) nA = H.clone().lerp(A, want / L1);   // (3 mm on a hand 19 cm from wrist to fingertip)
        // 1b. the three joints down into the finger: the game skeleton ran its finger joints along the back of the
        // finger or outside it (about 6 mm above the back skin at the middle and end joints), so a finger bent about a
        // pivot outside itself and its pad swung out and struck the others. Each joint goes to SINK of the finger's
        // depth in from the back, toward the pad
        const P3 = [nA, B.clone(), C.clone()], bones3 = [a, b, c], par3 = [hand, a, b];
        if (palm && !pin.noFingerDepth) { const Q3 = P3.map(x => x.clone()), mvs = [0, 1, 2].map(k => {   // (all measured first, then moved)
            const prev = k ? Q3[k - 1] : H, back = Q3[k].clone().sub(prev).normalize(), along = k < 2 ? Q3[k + 1].clone().sub(Q3[k]).normalize().add(back) : back;
            return across(k ? [bones3[k], par3[k]] : [hand, a, b].concat(["index", "middle", "ring", "pinky"].map(x => at.get(x + "_01_" + s)).filter(x => x !== undefined && x !== a)), Q3[k], along, palm, L); });   // (the knuckle: across the palm)
          mvs.forEach((mv, k) => { if (mv && mv.length() >= 0.001 * L / 0.19) P3[k].add(mv); }); }
        const shift = [P3[0].distanceTo(A), P3[1].distanceTo(B), P3[2].distanceTo(C)];
        if (shift.every(x => x < 1e-9)) continue;
        // each bone keeps its turn, re-aimed from its new place to its next joint (the last one to the fingertip)
        aim(a, P3[0], B.clone().sub(A), P3[1].clone().sub(P3[0])); aim(b, P3[1], C.clone().sub(B), P3[2].clone().sub(P3[1])); aim(c, P3[2], tip.clone().sub(C), tip.clone().sub(P3[2]));
        bones3.forEach((x, k) => { if (shift[k] > 1e-9) moved.push({ bone: out[x].name, mm: +(shift[k] * 1000).toFixed(1) }); });
        done.push({ f, a, b, c, nA: P3[0], B: P3[1], C: P3[2] });
      }
      if (!done.length || pin.noKnuckleWeights) continue;
      // 2. round the knuckles: the hand and knuckle bones' weights evened out over the neighbours, four rounds, fully
      // within reach of a moved knuckle and fading out to twice that (reach: 0.45 of that finger's first bone)
      const grp = [hand].concat(["index", "middle", "ring", "pinky"].map(f => at.get(f + "_01_" + s)).filter(x => x !== undefined)), G = grp.length;
      const near = new Float32Array(n); let any = false;
      for (let i = 0; i < n; i++) { const x = pt(i); let v = 0; for (const d of done) { const R = 0.45 * d.B.distanceTo(d.nA), e = x.distanceTo(d.nA); v = Math.max(v, e < R ? 1 : e < 2 * R ? (2 * R - e) / R : 0); } near[i] = v; if (v) any = true; }
      if (any && T) {
        const NB = neighbours(), tot = new Float32Array(n); let sh = Array.from({ length: n }, (_, i) => { const m = grp.map(g => share(i, g)), t = m.reduce((x, y) => x + y, 0); tot[i] = t; return t > 0 ? m.map(x => x / t) : m; });
        for (let r = 0; r < 4; r++) { const nx = sh.slice(); for (let i = 0; i < n; i++) { if (!near[i] || tot[i] < 0.5) continue; const avg = new Float64Array(G); let cnt = 0;
            for (const j of NB[i]) { if (tot[j] < 0.5) continue; for (let g = 0; g < G; g++) avg[g] += sh[j][g]; cnt++; }
            if (!cnt) continue; const al = 0.5 * near[i]; nx[i] = sh[i].map((x, g) => (1 - al) * x + al * avg[g] / cnt); } sh = nx; }
        for (let i = 0; i < n; i++) if (near[i] && tot[i] >= 0.5) rewrite(i, grp, sh[i].map(x => x * tot[i]));
      }
      // 3. the finger's next two joints: the change from one bone to the next laid evenly across each joint
      for (const d of done) {
        const r = Math.max(1e-4, 0.32 * d.C.distanceTo(d.B));
        for (const [par, ch, J, dir] of [[d.a, d.b, d.B, d.C.clone().sub(d.B).normalize().add(d.B.clone().sub(d.nA).normalize()).normalize()], [d.b, d.c, d.C, d.C.clone().sub(d.B).normalize()]]) {
          for (let i = 0; i < n; i++) { const x0 = share(i, par), x1 = share(i, ch), t0 = x0 + x1; if (t0 < 0.05) continue;
            const t = pt(i).sub(J).dot(dir); if (Math.abs(t) > 3 * r) continue;
            const u = Math.min(1, Math.max(0, (t + r) / (2 * r))), e = u * u * (3 - 2 * u); rewrite(i, [par, ch], [t0 * (1 - e), t0 * e]); }
        }
      }
    }
    return { bones: out, idx, w, moved };
  }

  const api = { N, KNUCKLE, SINK, fixKnuckles, makeBody, randomValues, stack, loadShapes, loadSkeleton, onMakeHumanPoints, fitSkeleton, similarity };
  if (typeof module === "object" && module.exports) module.exports = api; else root.BodyCore = api;
})(typeof window !== "undefined" ? window : globalThis);
