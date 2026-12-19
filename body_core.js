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
    // the thumbs' joints to where measured thumbs have them (fixThumbs), then the palm's two bones a hand (addPalmBones)
    const th = fixThumbs(kn.bones, P, kn.idx, kn.w, K.k, K.tri), pa = addPalmBones(th.bones, P, th.idx, th.w, K.k, K.tri);
    // the shoulder joint forward to the centre of the shoulder's cap, the collarbone's start inside the skin (fixShoulders)
    const sh = fixShoulders(pa.bones, P);
    // the swing bones' slots for loose cloth, last (addSwingBones; the body's own skin never uses them)
    const sw = addSwingBones(sh.bones, P, pa.idx, pa.w, K.k);
    // the hair slots (bare, no skin) and the thumb pad's two helpers a hand, with their skin (addThumbHelpers): 177 bones
    const tp = addThumbHelpers(sw.bones, P, pa.idx, pa.w, K.k, K.tri);
    return { bones: tp.bones, idx: tp.idx, w: tp.w, k: K.k, scale: sim.s, knuckles: kn.moved, thumbs: th.moved, palm: pa.added, shoulders: sh.moved, swing: sw.added, thumbHelpers: tp.added };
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

  /* ---------- the thumbs ---------- */
  // The game skeleton's thumb had its base pivot (thumb_01) about 13 mm too far from the wrist, level with the back of the
  // hand instead of inside the ball of the thumb, its knuckle (thumb_02) too near the base, and the skin changing from
  // its middle bone to its end bone 6 to 8 mm before the end joint; a bent thumb then folded where no joint is and looked
  // as if it had an extra joint. Where measured thumbs have their joints, from ContactPose (2,597 measured hands; MIT;
  // the median), in a frame on the hand: the wrist; x toward the middle finger's knuckle; y across the palm toward the
  // index knuckle; z out of the back of the hand; lengths in units of the wrist to the middle knuckle:
  const THUMB = { base: [0.255, 0.210, -0.250], knuckle: 0.389, end: 0.729, back: 0.38, baseBack: 0.09 };   // knuckle, end: shares of the straight way base - knuckle - end - tip
  // bones: [{ name, parent, world (16, column major) }], P: the body's points (flat xyz), idx/w: k weights a point, T: the
  // body's triangles. For each hand:
  //  1. the base pivot to its measured place in the hand's frame (if that is not inside the skin, to the middle of the
  //     hand's depth there);
  //  2. the thumb's middle line, from its own skin (middles of slices across the base-to-tip line, of the skin within
  //     14 mm of it, twice), and the knuckle and end joint at their measured shares of the way along it, each then put
  //     in the middle of the thumb's cross-section (the middle of the first skin met in 12 directions across the bone,
  //     at most 16 mm away so the palm does not pull it off). Each bone keeps its turn, re-aimed at its next joint;
  //  3. the skin: along the first bone the ball of the thumb passes from the hand to thumb_01 (from its base to 45% of
  //     its length), fading out away from the thumb's line (fully within 16 mm, none past 30 mm) and toward the index
  //     finger's line; evened out over the skin's neighbours, six rounds; then from bone to bone evenly across the
  //     knuckle and the end joint (a quarter of the next bone's length each way at the knuckle, 0.45 at the end joint).
  // (Lengths for a hand 89 mm from the wrist to the middle knuckle; scaled with the hand.) A joint within 1 mm of its
  // place is left, and the skin is read the same way twice, so a second run changes nothing.
  // Returns { bones (a new list), idx, w (new arrays), moved: [{ bone, mm }] }.
  function fixThumbs(bones, P, idx, w, k, T) {
    const at = new Map(bones.map((b, i) => [b.name, i])), out = bones.map(b => Object.assign({}, b, { world: Array.from(b.world) })), moved = [], n = P.length / 3;
    idx = Uint16Array.from(idx); w = Float32Array.from(w);
    const pin = root.__clothpin || {}; if (pin.noThumbs || !T) return { bones: out, idx, w, moved };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = a => Math.hypot(a[0], a[1], a[2]), nz = a => mul(a, 1 / (len(a) || 1)), pt = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const head = i => [out[i].world[12], out[i].world[13], out[i].world[14]];
    const share = (i, b) => { let x = 0; for (let j = 0; j < k; j++) if (idx[i * k + j] === b) x += w[i * k + j]; return x; };
    const sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const rewrite = (i, grp, amounts) => {
      const m = new Map(); for (let j = 0; j < k; j++) { const b = idx[i * k + j], x = w[i * k + j]; if (x > 0 && !grp.includes(b)) m.set(b, (m.get(b) || 0) + x); }
      grp.forEach((b, g) => { if (amounts[g] > 1e-6) m.set(b, (m.get(b) || 0) + amounts[g]); });
      const top = [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, k), s = top.reduce((a, e) => a + e[1], 0) || 1;
      for (let j = 0; j < k; j++) { idx[i * k + j] = j < top.length ? top[j][0] : 0; w[i * k + j] = j < top.length ? top[j][1] / s : 0; }
    };
    // a point's place along a polyline (before its start: negative, from the start) and its distance from it
    const along = (p, cl, cs) => { let best = Infinity, tt = 0;
      for (let i = 0; i + 1 < cl.length; i++) { const v = sub(cl[i + 1], cl[i]), L2 = dot(v, v); if (!L2) continue; const raw = dot(sub(p, cl[i]), v) / L2, a = Math.min(1, Math.max(0, raw)), d = len(sub(sub(p, cl[i]), mul(v, a))); if (d < best) { best = d; tt = cs[i] + (i === 0 && raw < 0 ? raw : a) * Math.sqrt(L2); } }
      return [tt, best]; };
    const cums = cl => { const cs = [0]; for (let i = 1; i < cl.length; i++) cs.push(cs[i - 1] + len(sub(cl[i], cl[i - 1]))); return cs; };
    // the skin's triangles near a point, once a hand; every place a line from o along d (both ways) crosses them
    let near = null;
    const crossings = (o, d) => { const hits = [];
      for (let t = 0; t < near.length; t += 3) { const A0 = pt(near[t]), e1 = sub(pt(near[t + 1]), A0), e2 = sub(pt(near[t + 2]), A0), pv = cross(d, e2), det = dot(e1, pv); if (Math.abs(det) < 1e-14) continue;
        const tv = sub(o, A0), u = dot(tv, pv) / det; if (u < 0 || u > 1) continue; const qv = cross(tv, e1), v = dot(d, qv) / det; if (v < 0 || u + v > 1) continue; hits.push(dot(e2, qv) / det); }
      return hits.sort((a, b) => a - b); };
    for (const s of ["l", "r"]) {
      const hand = at.get("hand_" + s), tb = [1, 2, 3].map(j => at.get("thumb_0" + j + "_" + s)), mid = at.get("middle_01_" + s), ind = at.get("index_01_" + s), pin1 = at.get("pinky_01_" + s), i3 = at.get("index_03_" + s);
      if ([hand, mid, ind, pin1, i3].concat(tb).some(x => x === undefined)) continue;
      // the hand's frame (z away from the side the thumb's skin is on: read from the skin, the same on every run)
      const H = head(hand), xa0 = sub(head(mid), H), Lm = len(xa0), xa = nz(xa0); let ya = sub(head(ind), head(pin1)); ya = nz(sub(ya, mul(xa, dot(ya, xa)))); let za = cross(xa, ya);
      const sz = Lm / 0.089, cols = [hand].concat(tb);
      let sideSum = 0, tipFar = -1, tip = null, itipFar = -1, itip = null; const hs = [];
      for (let i = 0; i < n; i++) { const p = pt(i), th = share(i, tb[1]) + share(i, tb[2]); if (th > 0.5) sideSum += dot(sub(p, H), za);
        if (share(i, tb[2]) > 0.5) { const d = len(sub(p, H)); if (d > tipFar) { tipFar = d; tip = p; } }
        if (share(i, i3) > 0.5) { const d = len(sub(p, H)); if (d > itipFar) { itipFar = d; itip = p; } }
        if (cols.reduce((a, b) => a + share(i, b), 0) > 0.5) hs.push(i); }
      if (!tip || !itip) continue; if (sideSum > 0) za = mul(za, -1);
      near = []; for (let t = 0; t + 2 < T.length; t += 3) if ([T[t], T[t + 1], T[t + 2]].some(v => len(sub(pt(v), H)) < 2.2 * Lm)) near.push(T[t], T[t + 1], T[t + 2]);
      // 1. the base pivot
      let cmc = pin.noThumbBase ? head(tb[0]) : add(H, add(add(mul(xa, THUMB.base[0] * Lm), mul(ya, THUMB.base[1] * Lm)), mul(za, THUMB.base[2] * Lm)));
      if (!pin.noThumbBase) { const up = crossings(cmc, za).filter(x => x > 0), dn = crossings(cmc, za).filter(x => x < 0);
        if (!(up.length % 2 === 1 && dn.length % 2 === 1 && Math.min(up[0], -dn[dn.length - 1]) > 0.003 * sz)) { const o = add(H, add(mul(xa, THUMB.base[0] * Lm), mul(ya, THUMB.base[1] * Lm))), c = crossings(o, za); if (c.length >= 2) cmc = add(o, mul(za, (c[0] + c[c.length - 1]) / 2)); } }
      // 2. the thumb's middle line, and its knuckle and end joint
      const icl = [H, head(ind), itip], ics = cums(icl), Lt = len(sub(tip, cmc)), u0 = nz(sub(tip, cmc)), R0 = 0.014 * sz;
      const pts = hs.map(i => { const p = pt(i); return { i, p, t0: dot(sub(p, cmc), u0), r0: along(p, [cmc, tip], [0, Lt])[1], ir: along(p, icl, ics)[1] }; });
      const own = pts.filter(q => q.t0 > 0 && q.r0 < q.ir);
      let cl = [cmc, tip], cs = [0, Lt];
      for (let it = 0; it < 2; it++) { const rr = own.map(q => along(q.p, cl, cs)[1]); let mids = [];
        for (let x = 0.004 * sz; x < Lt - 0.004 * sz; x += 0.002 * sz) { let c = [0, 0, 0], m = 0; own.forEach((q, j) => { if (Math.abs(q.t0 - x) < 0.004 * sz && rr[j] < R0) { c = add(c, q.p); m++; } }); if (m >= 6) mids.push(mul(c, 1 / m)); }
        for (let r = 0; r < 2; r++) if (mids.length > 4) mids = mids.map((p, j) => j < 2 || j >= mids.length - 2 ? p : mul(add(add(add(mids[j - 2], mids[j - 1]), add(mids[j], mids[j + 1])), mids[j + 2]), 0.2));
        cl = [cmc].concat(mids, [tip]); cs = cums(cl); }
      const Ltot = cs[cs.length - 1], atL = x => { x = Math.min(Ltot, Math.max(0, x)); let i = 0; while (i + 2 < cs.length && cs[i + 1] < x) i++; const f = (x - cs[i]) / ((cs[i + 1] - cs[i]) || 1); return add(cl[i], mul(sub(cl[i + 1], cl[i]), f)); };
      const SH = [THUMB.knuckle, THUMB.end]; let pos = SH.map(f => f * Ltot);
      const fix = (pos, step, cj) => { const seg = [len(sub(cj[1], cj[0])), len(sub(cj[2], cj[1])), len(sub(cj[3], cj[2]))], S = seg[0] + seg[1] + seg[2], fr = [seg[0] / S, (seg[0] + seg[1]) / S];
        return pos.map((u, j) => Math.min(Math.max(u + step * (SH[j] - fr[j]) * S, 0.005), Ltot - 0.005)); };
      for (let it = 0; it < 80; it++) pos = fix(pos, 0.5, [cmc, atL(pos[0]), atL(pos[1]), tip]);
      const centre = (c, u) => { u = nz(u); const e1 = nz(cross(u, za)), e2 = nz(cross(u, e1));
        for (let it = 0; it < 2; it++) { let m = [0, 0, 0]; for (let a = 0; a < 12; a++) { const an = a * Math.PI / 6, dv = add(mul(e1, Math.cos(an)), mul(e2, Math.sin(an))), h = crossings(c, dv).filter(x => x > 0);
          m = add(m, add(c, mul(dv, Math.min(h.length ? h[0] : 0.016 * sz, 0.016 * sz)))); } c = mul(m, 1 / 12); }
        return c; };
      let cj = [cmc, atL(pos[0]), atL(pos[1]), tip];
      if (!pin.noThumbBase) { for (let it = 0; it < 6; it++) { cj = [cmc, centre(atL(pos[0]), sub(cj[2], cj[0])), centre(atL(pos[1]), sub(cj[3], cj[1])), tip]; pos = fix(pos, 1, cj); }
        cj = [cmc, centre(atL(pos[0]), sub(cj[2], cj[0])), centre(atL(pos[1]), sub(cj[3], cj[1])), tip]; }
      // 2b. the knuckle and end joint toward the back of the thumb: a thumb's joints, like a finger's, lie nearer its
      //     back (nail side) than its pad (THUMB.back of the way from the nail-side skin to the pad, as the fingers'
      //     knuckles here); the base pivot toward the back by THUMB.baseBack. The nail side: the end bone's skin is
      //     flattest across the nail (its slices' least spread), the side away from the palm and the fingers.
      if (!pin.noThumbBack && !pin.noThumbBase) {
        const ue = nz(sub(tip, cj[2])), e1 = nz(cross(ue, za)), e2 = nz(cross(ue, e1)); let a = 0, b = 0, c = 0, m = 0;
        for (const q of pts) { if (share(q.i, tb[2]) < 0.5) continue; const v = sub(q.p, cj[2]), x = dot(v, e1), y = dot(v, e2); a += x * x; b += x * y; c += y * y; m++; }
        if (m >= 8) {
          const ang = 0.5 * Math.atan2(2 * b, a - c), big = add(mul(e1, Math.cos(ang)), mul(e2, Math.sin(ang)));
          let nail = nz(cross(ue, big)); if (dot(nail, add(za, ya)) < 0) nail = mul(nail, -1);
          const across = (p, u) => { u = nz(u); const d = nz(sub(nail, mul(u, dot(nail, u)))), h = crossings(p, d), up = h.filter(x => x > 0), dn = h.filter(x => x < 0);
            if (!up.length || !dn.length) return p; const fa = up[0], fb = -dn[dn.length - 1]; return add(p, mul(d, fa - THUMB.back * (fa + fb))); };
          const u1 = add(nz(sub(cj[1], cj[0])), nz(sub(cj[2], cj[1]))), u2 = add(nz(sub(cj[2], cj[1])), nz(sub(tip, cj[2])));
          const nb = (p, u) => { u = nz(u); const d = nz(sub(nail, mul(u, dot(nail, u)))); return add(p, mul(d, THUMB.baseBack * Lm)); };
          cj = [nb(cj[0], sub(cj[1], cj[0])), across(cj[1], u1), across(cj[2], u2), tip];
        }
      }
      const old = tb.map(head), nw = [cj[0], cj[1], cj[2]].map((p, j) => len(sub(p, old[j])) < 0.001 ? old[j] : p);
      // each bone keeps its turn, re-aimed from its new place at its next joint (the last at the tip)
      const aim = (i, p0, from, to) => { const T3 = root.THREE, M = new T3.Matrix4().fromArray(out[i].world), pp = new T3.Vector3(), q = new T3.Quaternion(), sc = new T3.Vector3(); M.decompose(pp, q, sc);
        if (len(from) > 1e-8 && len(to) > 1e-8) q.premultiply(new T3.Quaternion().setFromUnitVectors(new T3.Vector3(...nz(from)), new T3.Vector3(...nz(to)))); out[i].world = new T3.Matrix4().compose(new T3.Vector3(...p0), q, sc).toArray(); };
      const tgt = [old[1], old[2], tip], ntgt = [nw[1], nw[2], tip];
      if (nw.some((p, j) => p !== old[j])) { tb.forEach((b, j) => { aim(b, nw[j], sub(tgt[j], old[j]), sub(ntgt[j], nw[j])); const mv = len(sub(nw[j], old[j])); if (mv > 0) moved.push({ bone: out[b].name, mm: +(mv * 1000).toFixed(1) }); }); }
      if (pin.noThumbWeights) continue;
      // 3. the skin, along the bones as they now are
      const C = [nw[0], nw[1], nw[2], tip], ccs0 = cums(C), L1 = ccs0[1] - ccs0[0], L2 = ccs0[2] - ccs0[1], L3 = ccs0[3] - ccs0[2];
      const ccs = pin.earlyThumbSteps ? [0, ccs0[1] - 0.007 * sz, ccs0[2] - 0.007 * sz, ccs0[3]] : ccs0;
      const loc = new Map(hs.map((i, j) => [i, j])), m = hs.length, band = new Uint8Array(m), hold = new Uint8Array(m), s1 = new Float64Array(m), tt = new Float64Array(m);
      pts.forEach((q, j) => { const [t, r] = along(q.p, C, ccs0); tt[j] = t; band[j] = t > -0.012 * sz && r < 0.030 * sz && r < 1.5 * q.ir ? 1 : 0;
        const cur = tb.reduce((a, b) => a + share(q.i, b), 0) / Math.max(cols.reduce((a, b) => a + share(q.i, b), 0), 1e-9);
        s1[j] = band[j] ? sm(t / (0.45 * L1)) * sm((0.030 * sz - r) / (0.014 * sz)) * sm((1.5 - r / Math.max(q.ir, 1e-9)) / 0.8) : cur;
        const firm = t > L1 && r < 0.016 * sz; if (band[j] && firm) s1[j] = 1; hold[j] = !band[j] || firm ? 1 : 0; });
      const nb = Array.from({ length: m }, () => []); for (let t = 0; t + 2 < T.length; t += 3) { const a = loc.get(T[t]), b = loc.get(T[t + 1]), c = loc.get(T[t + 2]); if (a === undefined || b === undefined || c === undefined) continue;
        for (const [x, y] of [[a, b], [b, c], [c, a]]) { if (!nb[x].includes(y)) nb[x].push(y); if (!nb[y].includes(x)) nb[y].push(x); } }
      for (let r = 0; r < 6; r++) { const nx = Float64Array.from(s1); for (let j = 0; j < m; j++) { if (hold[j] || !nb[j].length) continue; let a = 0; for (const q of nb[j]) a += s1[q]; nx[j] = 0.5 * s1[j] + 0.5 * a / nb[j].length; } s1.set(nx); }
      pts.forEach((q, j) => { if (!band[j]) return; const t = tt[j], s2 = sm((t - (ccs[1] - 0.25 * L2)) / (0.5 * L2)), s3 = sm((t - (ccs[2] - 0.45 * L3)) / (0.9 * L3)), tot = cols.reduce((a, b) => a + share(q.i, b), 0);
        rewrite(q.i, cols, [1 - s1[j], s1[j] * (1 - s2), s1[j] * s2 * (1 - s3), s1[j] * s2 * s3].map(x => x * tot)); });
    }
    return { bones: out, idx, w, moved };
  }

  /* ---------- the thumb's base, finer (the thenar) ---------- */
  // The ball of the thumb (the thenar) and the web between thumb and index had about 38 skin points a hand, some 9 mm
  // apart: too few to show the pad's mound or the crease beside it when the thumb comes across the palm (the owner's
  // photos, 18 Dec 2026). So when a body is saved out, each skin edge there is split at its middle, once (an edge with
  // one end outside the area is left whole; a triangle with one or two split edges is cut into two or three, so no
  // gaps): the old points keep their numbers and places, the new ones come after them, each at its edge's middle,
  // with the mean of its two ends' weights (evening them out over neighbours was measured and changed nothing seen in a
  // thumb bent across the palm, so it is not done). The finer skin is for the pad's helper bone to shape. The area, for
  // each hand: skin carried at least 30% by the hand and the thumb's first two bones (at most 30% by its middle bone),
  // within the given distances of the lines from the thumb's base to its knuckle, the knuckle to the index finger's,
  // the base to the index knuckle and the wrist to the base (lengths for a hand 89 mm from the wrist to the middle
  // knuckle; scaled). A body already saved this way (HAND_DETAIL.mark in its file) is not split again.
  const HAND_DETAIL = { mark: "handDetail", near: { baseKnuckle: 0.028, knuckleIndex: 0.020, baseIndex: 0.022, wristBase: 0.020 } };
  // bones: [{ name, world }], P: points (flat xyz), T: triangles, idx/w: k weights a point.
  // Returns { P, T, idx, w, n0, pairs (each new point's two ends, flat), added, from (each triangle's old triangle) } (the
  // same arrays when nothing is added).
  function addHandDetail(bones, P, T, idx, w, k) {
    const n0 = P.length / 3, none = { P, T, idx, w, n0, pairs: new Uint32Array(0), added: 0 }, pin = root.__clothpin || {};
    if (pin.noHandDetail || !T) return none;
    const at = new Map(bones.map((b, i) => [b.name, i])), head = i => [bones[i].world[12], bones[i].world[13], bones[i].world[14]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
    const segd = (p, a, b) => { const v = sub(b, a), L2 = dot(v, v), t = L2 ? Math.max(0, Math.min(1, dot(sub(p, a), v) / L2)) : 0; return len(sub(p, [a[0] + v[0] * t, a[1] + v[1] * t, a[2] + v[2] * t])); };
    const share = (i, b) => { let x = 0; for (let j = 0; j < k; j++) if (idx[i * k + j] === b) x += w[i * k + j]; return x; };
    const reg = new Uint8Array(n0); let any = false;
    for (const s of ["l", "r"]) {
      const hand = at.get("hand_" + s), t1 = at.get("thumb_01_" + s), t2 = at.get("thumb_02_" + s), mid = at.get("middle_01_" + s), ind = at.get("index_01_" + s);
      if ([hand, t1, t2, mid, ind].some(x => x === undefined)) continue;
      const wr = head(hand), cmc = head(t1), mcp = head(t2), i0 = head(ind), sz = len(sub(head(mid), wr)) / 0.089, N = HAND_DETAIL.near;
      for (let i = 0; i < n0; i++) { if (reg[i]) continue; const a = share(i, hand) + share(i, t1) + share(i, t2); if (a <= 0.3 || share(i, t2) >= 0.3) continue;
        const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
        if (segd(p, cmc, mcp) < N.baseKnuckle * sz || segd(p, mcp, i0) < N.knuckleIndex * sz || segd(p, cmc, i0) < N.baseIndex * sz || segd(p, wr, cmc) < N.wristBase * sz) { reg[i] = 1; any = true; } }
    }
    if (!any) return none;
    const key = (a, b) => a < b ? a * n0 + b : b * n0 + a, mid = new Map(), pairs = [];
    const split = (a, b) => reg[a] === 1 && reg[b] === 1, midOf = (a, b) => { const q = key(a, b); let m = mid.get(q); if (m === undefined) { m = n0 + pairs.length / 2; mid.set(q, m); pairs.push(a < b ? a : b, a < b ? b : a); } return m; };
    const NT = [], from = [], put = (t, a) => { for (const x of a) NT.push(x); for (let q = 0; q < a.length / 3; q++) from.push(t / 3); };
    for (let t = 0; t + 2 < T.length; t += 3) {
      const v = [T[t], T[t + 1], T[t + 2]], e = [0, 1, 2].map(j => split(v[j], v[(j + 1) % 3])), ns = e.filter(Boolean).length;
      if (!ns) { put(t, [v[0], v[1], v[2]]); continue; }
      if (ns === 3) { const a = midOf(v[0], v[1]), b = midOf(v[1], v[2]), c = midOf(v[2], v[0]); put(t, [v[0], a, c, a, v[1], b, c, b, v[2], a, b, c]); continue; }
      if (ns === 1) { const j = e.indexOf(true), a = v[j], b = v[(j + 1) % 3], c = v[(j + 2) % 3], m = midOf(a, b); put(t, [a, m, c, m, b, c]); continue; }
      const j = e.indexOf(false), a = v[j], b = v[(j + 1) % 3], c = v[(j + 2) % 3], mb = midOf(b, c), mc = midOf(c, a); put(t, [a, b, mb, a, mb, mc, mb, c, mc]);
    }
    const na = pairs.length / 2, n = n0 + na, P2 = new Float32Array(n * 3); P2.set(P);
    for (let j = 0; j < na; j++) for (let c = 0; c < 3; c++) P2[(n0 + j) * 3 + c] = (P[pairs[j * 2] * 3 + c] + P[pairs[j * 2 + 1] * 3 + c]) / 2;
    // weights: the mean of the two ends' (the top k kept)
    const Wm = v => { const m = new Map(); for (let j = 0; j < k; j++) { const x = w[v * k + j]; if (x > 0) m.set(idx[v * k + j], (m.get(idx[v * k + j]) || 0) + x / 2); } return m; };
    const idx2 = new Uint16Array(n * k), w2 = new Float32Array(n * k); idx2.set(idx); w2.set(w);
    for (let v = n0; v < n; v++) { const m = Wm(pairs[(v - n0) * 2]); for (const [b, x] of Wm(pairs[(v - n0) * 2 + 1])) m.set(b, (m.get(b) || 0) + x); const top = [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, k), s = top.reduce((a, e) => a + e[1], 0) || 1;
      top.forEach(([b, x], j) => { idx2[v * k + j] = b; w2[v * k + j] = x / s; }); }
    return { P: P2, T: Uint32Array.from(NT), idx: idx2, w: w2, n0, pairs: Uint32Array.from(pairs), added: na, from: Uint32Array.from(from) };
  }
  // any other per-point values (texture places, colours) for the new points: the middle of their two ends
  function handDetailAttr(A, size, pairs, n0) { const na = pairs.length / 2, out = new A.constructor((n0 + na) * size); out.set(A.subarray(0, n0 * size));
    for (let j = 0; j < na; j++) for (let c = 0; c < size; c++) out[(n0 + j) * size + c] = (A[pairs[j * 2] * size + c] + A[pairs[j * 2 + 1] * size + c]) / 2; return out; }

  /* ---------- the thumb pad's helper bones (the thenar) ---------- */
  // As the thumb comes across the palm the ball of the thumb (the thenar) bulges and a fold forms between it and the palm
  // (the owner's photos, 18 Dec 2026; thenar plan stage 4). Two helper bones a hand do this, by the skeleton's own helper
  // rule (SKELETON.md "Helper bones"; driver thumb_01 against hand): h_thenar_<s> lifts the pad out of the palm and
  // h_thumbweb_<s> sinks the fold line, both only as the thumb's knuckle moves toward the palm (the share s: how far
  // thumb_02 has moved toward the palm, over THUMB_HELPERS.span, 0 to 1; spreading the thumb flat or bending only its end
  // gives none). Shifts at s = 1 for a hand 89 mm from wrist to middle knuckle: pad, fold (scaled with the hand).
  // The pad's skin: on the palm side, fully within `full` of the pad's centre (cmc 0.45, mcp 0.40, middle knuckle 0.15),
  // fading to none at `reach`. The fold's: on the palm side, within `width` of the fold's line (a curve from the web,
  // between index and thumb knuckles, to the wrist, bowed away from the thumb's base), across the palm. Both evened out
  // over the skin's neighbours `smooth` times, and taken from the hand's and thumb_01's own share of each point.
  // Before them come the 18 hair slots (155-172, handoff_core.js HAIR_SLOTS; bare bones under head, no skin; agreed with
  // the hair thread 19 Dec 2026), so the hand helpers are bones 173-176 of the skeleton of record: h_thenar_l, h_thenar_r,
  // h_thumbweb_l, h_thumbweb_r. Their rule tables (`tables`) were taught on the skeleton's own body by
  // tools/teach_thumb_helpers.js and are also in skeleton_rules.json "hand_helpers" for the game.
  const HAIR_NAMES = ["hair_root"].concat(...[["back_l", 4], ["back_r", 4], ["side_l", 3], ["side_r", 3], ["beard", 3]].map(([c, k]) => Array.from({ length: k }, (_, i) => "hair_" + c + "_0" + (i + 1))));
  const THUMB_HELPERS = { pad: 0.014, fold: 0.004, span: 0.025, full: 0.010, reach: 0.026, palmSide: 0.002, width: 0.006, smooth: 6, first: 173,
    names: ["h_thenar_l", "h_thenar_r", "h_thumbweb_l", "h_thumbweb_r"], tables: null };
  // written by tools/teach_thumb_helpers.js --write (never by hand)
  THUMB_HELPERS.tables = {"h_thenar_l":{"name":"h_thenar_l","parent":"hand_l","drivers":[["thumb_01_l","hand_l"]],"A":[[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0.00140777,-0.00185055,-0.0056199,-0.000343956,-0.00317124,-0.00668348,0.0129526,-0.00509239,-0.0106758,0.000348876,0.0168707,-0.0108771,0,0,0,0,0,0,0,0,0,0,0,0],[0.00100016,-0.00131473,-0.00399268,-0.000244365,-0.00225302,-0.0047483,0.00920224,-0.00361791,-0.00758465,0.00024786,0.0119859,-0.00772771,0,0,0,0,0,0,0,0,0,0,0,0],[0.0000962304,-0.000126497,-0.000384156,-0.0000235116,-0.000216774,-0.000456859,0.000885395,-0.000348098,-0.000729758,0.0000238479,0.00115322,-0.000743523,0,0,0,0,0,0,0,0,0,0,0,0]]},"h_thumbweb_l":{"name":"h_thumbweb_l","parent":"hand_l","drivers":[["thumb_01_l","hand_l"]],"A":[[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[-0.000402221,0.000528728,0.00160569,0.0000982731,0.000906067,0.00190957,-0.00370075,0.00145497,0.00305022,-0.0000996789,-0.00482021,0.00310776,0,0,0,0,0,0,0,0,0,0,0,0],[-0.00028576,0.000375637,0.00114076,0.0000698185,0.000643719,0.00135666,-0.00262921,0.00103369,0.00216704,-0.0000708172,-0.00342454,0.00220792,0,0,0,0,0,0,0,0,0,0,0,0],[-0.0000274944,0.000036142,0.000109759,0.0000067176,0.0000619355,0.000130531,-0.00025297,0.0000994565,0.000208502,-0.00000681369,-0.000329492,0.000212435,0,0,0,0,0,0,0,0,0,0,0,0]]},"h_thenar_r":{"name":"h_thenar_r","parent":"hand_r","drivers":[["thumb_01_r","hand_r"]],"A":[[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0.00171201,0.000526174,-0.00848443,-0.00175161,0.000247807,0.00340362,-0.0185601,0.00301628,0.0121198,0.000805986,-0.011368,0.0100664,0,0,0,0,0,0,0,0,0,0,0,0],[-0.00121827,-0.000374426,0.00603753,0.00124644,-0.00017634,-0.00242202,0.0132074,-0.00214639,-0.00862445,-0.000573541,0.00808945,-0.00716323,0,0,0,0,0,0,0,0,0,0,0,0],[-0.000117784,-0.0000362001,0.000583719,0.000120508,-0.0000170488,-0.000234165,0.00127691,-0.000207516,-0.000833827,-0.0000554509,0.000782102,-0.000692554,0,0,0,0,0,0,0,0,0,0,0,0]]},"h_thumbweb_r":{"name":"h_thumbweb_r","parent":"hand_r","drivers":[["thumb_01_r","hand_r"]],"A":[[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[-0.000489146,-0.000150335,0.00242412,0.000500459,-0.0000708019,-0.000972463,0.00530288,-0.000861793,-0.0034628,-0.000230282,0.00324799,-0.0028761,0,0,0,0,0,0,0,0,0,0,0,0],[0.000348077,0.000106979,-0.00172501,-0.000356127,0.0000503827,0.000692006,-0.00377354,0.000613253,0.00246413,0.000163869,-0.00231127,0.00204664,0,0,0,0,0,0,0,0,0,0,0,0],[0.0000336527,0.0000103429,-0.000166777,-0.000034431,0.00000487109,0.0000669043,-0.000364832,0.0000592903,0.000238236,0.0000158431,-0.000223458,0.000197872,0,0,0,0,0,0,0,0,0,0,0,0]]}};
  // the pad's centre and the fold's line, from the joints (bones: [{ name, world }]), and the palm's normal (toward the palm)
  function thumbHelperPlaces(bones, s, P, idx, w, k) {
    const at = new Map(bones.map((b, i) => [b.name, i])), need = ["hand", "thumb_01", "thumb_02", "index_01", "middle_01", "pinky_01"].map(b => at.get(b + "_" + s));
    if (need.some(x => x === undefined)) return null; const [hand, t1, t2, ind, mid, pk] = need, hd = i => [bones[i].world[12], bones[i].world[13], bones[i].world[14]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, f) => [a[0] * f, a[1] * f, a[2] * f];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nz = a => mul(a, 1 / (Math.hypot(...a) || 1));
    const wr = hd(hand), cmc = hd(t1), mcp = hd(t2), i0 = hd(ind), m0 = hd(mid), p0 = hd(pk), L = Math.hypot(...sub(m0, wr)), sz = L / 0.089;
    // toward the palm: square to the knuckles' line and the wrist-to-middle line, on the pad's side of the fingers: a finger's
    // joints sit nearer its back than its pad (fixKnuckles, SINK), so the skin round the middle finger's second bone lies
    // mostly palmward of its joint (the thumb's own skin can lie either side of the wrist, and gave the back on some bodies)
    let nrm = nz(cross(sub(m0, wr), sub(i0, p0)));
    const m2 = at.get("middle_02_" + s);
    if (P && idx && m2 !== undefined) { const j2 = hd(m2); let side = 0; for (let i = 0; i < P.length / 3; i++) { let x = 0; for (let j = 0; j < k; j++) if (idx[i * k + j] === m2) x += w[i * k + j]; if (x > 0.5) side += dot(sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], j2), nrm); } if (side < 0) nrm = mul(nrm, -1); }
    const pad = add(add(mul(cmc, 0.45), mul(mcp, 0.40)), mul(m0, 0.15));
    let S0 = add(mul(i0, 0.62), mul(mcp, 0.38)); S0 = add(S0, mul(sub(wr, S0), 0.18)); const E = add(mul(wr, 0.85), mul(p0, 0.15)), Mi = mul(add(S0, E), 0.5), bow = nz(sub(Mi, cmc)), C = add(Mi, mul(bow, 0.35 * L * 0.3));
    const curve = []; for (let i = 0; i <= 40; i++) { const t = i / 40; curve.push(add(add(mul(S0, (1 - t) * (1 - t)), mul(C, 2 * t * (1 - t))), mul(E, t * t))); }
    return { hand, t1, t2, wr, cmc, mcp, nrm, pad, curve, fold: curve[20], sz, L };
  }
  // the helpers' skin (bones must hold the four helpers): any old helper share goes back to the hand first, so this can
  // be run again on finer skin (as the body is saved out, after BodyCore.addHandDetail)
  function paintThumbHelpers(bones, P, T, idx, w, k) {
    const at = new Map(bones.map((b, i) => [b.name, i])), n = P.length / 3, H = THUMB_HELPERS, pin = root.__clothpin || {};
    idx = Uint16Array.from(idx); w = Float32Array.from(w);
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
    const segd2 = (p, a, b, nrm) => { const q = x => sub(x, nrm.map(v => v * dot(x, nrm))), pp = q(p), aa = q(a), bb = q(b), v = sub(bb, aa), L2 = dot(v, v), t = L2 ? Math.max(0, Math.min(1, dot(sub(pp, aa), v) / L2)) : 0; return len(sub(pp, [aa[0] + v[0] * t, aa[1] + v[1] * t, aa[2] + v[2] * t])); };
    const nb = Array.from({ length: n }, () => []); if (T) for (let t = 0; t + 2 < T.length; t += 3) for (let a = 0; a < 3; a++) nb[T[t + a]].push(T[t + (a + 1) % 3], T[t + (a + 2) % 3]);
    for (const s of ["l", "r"]) {
      const hp = at.get("h_thenar_" + s), hf = at.get("h_thumbweb_" + s); if (hp === undefined || hf === undefined) continue;
      const pl = thumbHelperPlaces(bones, s, P, idx, w, k); if (!pl) continue;
      const own = i => { let a = 0; for (let j = 0; j < k; j++) { const b = idx[i * k + j]; if (b === pl.hand || b === pl.t1 || b === hp || b === hf) a += w[i * k + j]; } return a; };
      const fp = new Float64Array(n), ff = new Float64Array(n), sz = pl.sz, sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
      for (let i = 0; i < n; i++) { if (own(i) < 0.05) continue; const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
        if (dot(sub(p, pl.pad), pl.nrm) >= H.palmSide * sz) { const r = len(sub(p, pl.pad)); fp[i] = r <= H.full * sz ? 1 : sm(1 - (r - H.full * sz) / ((H.reach - H.full) * sz)); }
        if (dot(sub(p, pl.wr), pl.nrm) >= 0.004 * sz) { let d = Infinity; for (let c = 0; c < 40; c++) d = Math.min(d, segd2(p, pl.curve[c], pl.curve[c + 1], pl.nrm)); if (d < H.width * sz) ff[i] = (1 - d / (H.width * sz)) ** 2; } }
      for (const f of [fp, ff]) { for (let r = 0; r < H.smooth; r++) { const B = Float64Array.from(f); for (let i = 0; i < n; i++) { if (!nb[i].length || own(i) < 0.05) continue; let x = 0, any = B[i] > 0; for (const u of nb[i]) { x += B[u]; if (B[u] > 0) any = true; } if (any) f[i] = 0.5 * B[i] + 0.5 * x / nb[i].length; } }
        // the evening out lowers the middle (more on coarse skin): the middle back to full, so the shift is the same on any skin
        let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, f[i]); if (mx > 1e-6 && !pin.noHelperPeak) for (let i = 0; i < n; i++) f[i] = Math.min(1, f[i] / mx); }
      for (let i = 0; i < n; i++) { const o = own(i); if (o < 0.05 && !fp[i] && !ff[i]) continue;
        const m = new Map(); let hx = 0; for (let j = 0; j < k; j++) { const b = idx[i * k + j], x = w[i * k + j]; if (!(x > 0)) continue; if (b === hp || b === hf) hx += x; else m.set(b, (m.get(b) || 0) + x); }
        if (hx > 0) m.set(pl.hand, (m.get(pl.hand) || 0) + hx);
        const a = Math.min(1, fp[i]) * o, c = Math.min(1 - Math.min(1, fp[i]), Math.min(1, ff[i])) * o;
        if (a + c > 1e-4) { // taken from the hand's and thumb_01's share, in proportion
          const ht = (m.get(pl.hand) || 0) + (m.get(pl.t1) || 0); if (ht > 1e-9) { const f = Math.max(0, 1 - (a + c) / ht); for (const b of [pl.hand, pl.t1]) if (m.has(b)) m.set(b, m.get(b) * f); }
          if (a > 1e-4) m.set(hp, a); if (c > 1e-4) m.set(hf, c); }
        const top = [...m].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, k), tot = top.reduce((q, e) => q + e[1], 0) || 1;
        for (let j = 0; j < k; j++) { idx[i * k + j] = j < top.length ? top[j][0] : 0; w[i * k + j] = j < top.length ? top[j][1] / tot : 0; } }
    }
    return { idx, w };
  }
  // the hair slots (if missing) and the four hand helpers, at the end of the list; their skin
  function addThumbHelpers(bones, P, idx, w, k, T) {
    let out = bones.map(b => Object.assign({}, b, { world: Array.from(b.world) })); const added = [], pin = root.__clothpin || {};
    if (pin.noThumbHelpers || out.some(b => b.name === "h_thenar_l")) return { bones: out, idx, w, added };
    let at = new Map(out.map((b, i) => [b.name, i])); const head = at.get("head");
    if (head === undefined || !at.has("hand_l") || !at.has("hand_r")) return { bones: out, idx, w, added };
    if (!at.has("hair_root")) { if (out.length !== 155) return { bones: out, idx, w, added };
      HAIR_NAMES.forEach(nm => { const par = nm === "hair_root" ? head : /_01$/.test(nm) ? at.get("hair_root") : out.length - 1;
        out.push({ name: nm, parent: par, kind: "slot", world: Array.from(out[head].world) }); at.set(nm, out.length - 1); added.push(nm); }); }
    if (out.length !== THUMB_HELPERS.first) return { bones: out, idx, w, added };
    for (const nm of THUMB_HELPERS.names) { const s = nm.slice(-1), pl = thumbHelperPlaces(out, s, P, idx, w, k), hand = at.get("hand_" + s);
      const W = Array.from(out[hand].world), c = /thenar/.test(nm) ? pl.pad : pl.fold; W[12] = c[0]; W[13] = c[1]; W[14] = c[2];
      out.push({ name: nm, parent: hand, kind: "helper", world: W, helper: THUMB_HELPERS.tables ? THUMB_HELPERS.tables[nm] : null }); at.set(nm, out.length - 1); added.push(nm); }
    const pw = pin.noThumbHelperWeights ? { idx, w } : paintThumbHelpers(out, P, T, idx, w, k);
    return { bones: out, idx: pw.idx, w: pw.w, added };
  }
  // the helper rule for one helper (SKELETON.md "Helper bones"): its world matrix (16, column major) in a pose, from the
  // posed and rest worlds of its parent, driver and reference; tscale = THUMB_HELPERS taught scale x the body's size
  function helperWorld(h, restH, posed, rest, at, tscale) {
    const T3 = root.THREE, turn = i => { const m = new T3.Matrix4().fromArray(posed[i]).multiply(new T3.Matrix4().fromArray(rest[i]).invert()); return m; };
    const f = []; for (const [drv, ref] of h.drivers) { const Rd = turn(at.get(drv)).elements, Rf = turn(at.get(ref)).elements;
      const D = (m, r, c) => m[c * 4 + r], R = (r, c) => D(Rf, 0, r) * D(Rd, 0, c) + D(Rf, 1, r) * D(Rd, 1, c) + D(Rf, 2, r) * D(Rd, 2, c);
      const x = [R(0, 0) - 1, R(1, 0), R(2, 0), R(0, 1), R(1, 1) - 1, R(2, 1)]; f.push(...x, ...x.map(v => v * v)); }
    while (f.length < 24) f.push(0);
    const o = h.A.map(row => row.reduce((a, v, j) => a + v * f[j], 0)), ang = Math.hypot(o[0], o[1], o[2]);
    const R = ang > 1e-12 ? new T3.Matrix4().makeRotationAxis(new T3.Vector3(o[0] / ang, o[1] / ang, o[2] / ang), ang) : new T3.Matrix4();
    const pi = at.get(h.parent), Dp = turn(pi), c = new T3.Vector3().setFromMatrixPosition(new T3.Matrix4().fromArray(restH)), t = new T3.Vector3(o[3], o[4], o[5]).multiplyScalar(tscale);
    const Dr = new T3.Matrix4().extractRotation(Dp), shift = c.clone().add(t).sub(c.clone().applyMatrix4(R)).applyMatrix4(Dr);
    const pp = new T3.Vector3().setFromMatrixPosition(new T3.Matrix4().fromArray(posed[pi])), pr = new T3.Vector3().setFromMatrixPosition(new T3.Matrix4().fromArray(rest[pi]));
    // p_helper = D_parent (c + t - R c) + p_parent, with D_parent the parent's turn about its own point
    const p = shift.add(pp).sub(pr.clone().applyMatrix4(Dr)), G = Dr.clone().multiply(R).setPosition(p.x, p.y, p.z);
    return G.multiply(new T3.Matrix4().fromArray(restH)).toArray();
  }

  /* ---------- the palm ---------- */
  // A real palm cups: the ring and little fingers' palm bones (metacarpals) tip toward the thumb, so the thumb can meet
  // the little fingertip. The game skeleton had no bone for that (the thumb's pad stopped 23 mm short of the little
  // fingertip). For each hand two bones are added under the hand, ring_metacarpal and pinky_metacarpal (at the end of the list), each placed
  // PALM.base of the way from the wrist to its finger's knuckle and turned like that finger's first bone; ring_01 and
  // pinky_01 move under them. They are main bones (animated): the skeleton has 125 bones, 58 main. Their skin: the hand's
  // weight across the palm, by where a point lies between the knuckles' lines (fanning out from near the wrist), the
  // little finger's bone from its line out to the palm's edge, sharing with the ring finger's bone toward the ring line,
  // fading out by the middle finger's line; ramping in over PALM.ramp of the way past the pivot; then evened out over the
  // skin's neighbours PALM.smooth rounds. The same step makes the game's own bodies (palm_fix, 16 Dec 2026).
  // Then (step 3) the fingers' and thumbs' own skin: every bone's weight evened out over the skin's neighbours
  // PALM.fingerSmooth rounds, on points led by a finger or thumb bone of that hand (their neighbours outside stay as they
  // are). The game skeleton's finger weights changed unevenly along a finger (a row of points near the little finger's
  // middle joint with a fifth of its weight on the next bone, the row past it with none), so a closed fist folded the
  // skin over the middle joint into a sharp ridge (30 skin triangles turned over at the little finger alone; 66 on a
  // hand). Evened, the same fist turns 12 (MeshGrip, sword try 1, 16 Dec 2026).
  const PALM = { base: 0.2, ramp: 0.45, smooth: 8, fingerSmooth: 16, fingerFrom: 0.5 };
  // bones: [{ name, parent, kind, world (16, column major) }], P: points (flat xyz), idx/w: k weights a point, T: triangles.
  // Returns { bones, idx, w, added }; a skeleton that has the bones already comes back unchanged.
  function addPalmBones(bones, P, idx, w, k, T) {
    let out = bones.map(b => Object.assign({}, b, { world: Array.from(b.world) })), added = [];
    idx = Uint16Array.from(idx); w = Float32Array.from(w);
    const pin = root.__clothpin || {}; if (pin.noPalm || out.some(b => /^(ring|pinky)_metacarpal_[lr]$/.test(b.name))) return { bones: out, idx, w, added };
    const n = P.length / 3, NEW = ["ring", "pinky"];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const nz = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, pt = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    for (const s of ["l", "r"]) {
      let at = new Map(out.map((b, i) => [b.name, i])); const head = nm => { const x = out[at.get(nm)].world; return [x[12], x[13], x[14]]; };
      if (["hand", "index_01", "middle_01", "ring_01", "pinky_01"].some(b => !at.has(b + "_" + s))) continue;
      // 1. the bones, added at the end of the list so every other bone keeps its number (the list already has a parent
      //    after its children: spine_04)
      const wr = head("hand_" + s), h0 = at.get("hand_" + s);
      const piv = {}, add = NEW.map(f => { const kn = head(f + "_01_" + s); piv[f] = kn.map((x, c) => wr[c] + PALM.base * (x - wr[c]));
        const W4 = Array.from(out[at.get(f + "_01_" + s)].world); W4[12] = piv[f][0]; W4[13] = piv[f][1]; W4[14] = piv[f][2];
        return { name: f + "_metacarpal_" + s, parent: h0, kind: "main", world: W4 }; });
      out = out.concat(add);
      at = new Map(out.map((b, i) => [b.name, i]));
      if (!pin.noPalmParent) NEW.forEach(f => { out[at.get(f + "_01_" + s)].parent = at.get(f + "_metacarpal_" + s); });
      added.push(...add.map(b => b.name));
      if (pin.noPalmWeights) continue;
      // 2. the skin: across the palm (toward the index side) and along it (wrist 0, knuckles 1)
      const hand = at.get("hand_" + s), rm = at.get("ring_metacarpal_" + s), pm = at.get("pinky_metacarpal_" + s);
      const mk = head("middle_01_" + s), ax0 = sub(mk, wr), L = Math.hypot(...ax0), ax = nz(ax0);
      let yv = sub(head("index_01_" + s), head("pinky_01_" + s)); yv = nz(sub(yv, ax.map(x => x * dot(yv, ax))));
      const across = p => dot(sub(p, wr), yv), cp = across(head("pinky_01_" + s)), cr = across(head("ring_01_" + s)), cm = across(mk), p0 = across(piv.pinky), r0 = across(piv.ring);
      const sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
      const wh = new Float64Array(n), fr = new Float64Array(n), fp = new Float64Array(n);
      for (let i = 0; i < n; i++) { for (let j = 0; j < k; j++) if (idx[i * k + j] === hand) wh[i] += w[i * k + j]; if (wh[i] <= 1e-6) continue;
        const p = pt(i), t = Math.min(1.2, Math.max(0, dot(sub(p, wr), ax) / L)), c = across(p), fa = Math.min(1, Math.max(0, (t - PALM.base) / (1 - PALM.base)));
        const Cp = p0 + fa * (cp - p0), Cr = r0 + fa * (cr - r0), Cm = fa * cm;
        const gp = c <= Cp ? 1 : Math.min(1, Math.max(0, (Cr - c) / Math.max(Cr - Cp, 1e-6)));
        const gr = c <= Cr ? 1 - gp : Math.min(1, Math.max(0, (c - Cm) / Math.min(Cr - Cm, -1e-6)));
        const ramp = sm((t - PALM.base) / (PALM.ramp * (1 - PALM.base))); fr[i] = ramp * gr; fp[i] = ramp * gp; }
      // evened out: each round a point goes halfway to its neighbours' mean (points on the hand's own weight only)
      const sum = new Float64Array(n), cnt = new Float64Array(n), E = [];
      if (T) for (let t = 0; t + 2 < T.length; t += 3) for (const [a, b] of [[T[t], T[t + 1]], [T[t + 1], T[t + 2]], [T[t + 2], T[t]]]) if (wh[a] > 1e-6 && wh[b] > 1e-6) { E.push(a, b); cnt[a]++; cnt[b]++; }
      for (let r = 0; r < PALM.smooth; r++) for (const f of [fr, fp]) { sum.fill(0); for (let e = 0; e < E.length; e += 2) { sum[E[e]] += f[E[e + 1]]; sum[E[e + 1]] += f[E[e]]; }
        for (let i = 0; i < n; i++) if (cnt[i] > 0) f[i] = 0.5 * f[i] + 0.5 * sum[i] / cnt[i]; }
      for (let i = 0; i < n; i++) { if (wh[i] <= 1e-6 || fr[i] + fp[i] <= 0) continue;
        const m = new Map(); for (let j = 0; j < k; j++) { const b = idx[i * k + j], x = w[i * k + j]; if (x > 0 && b !== hand) m.set(b, (m.get(b) || 0) + x); }
        for (const [b, x] of [[hand, wh[i] * (1 - fr[i] - fp[i])], [rm, wh[i] * fr[i]], [pm, wh[i] * fp[i]]]) if (x > 1e-6) m.set(b, (m.get(b) || 0) + x);
        const top = [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, k), tot = top.reduce((a, e) => a + e[1], 0) || 1;
        for (let j = 0; j < k; j++) { idx[i * k + j] = j < top.length ? top[j][0] : 0; w[i * k + j] = j < top.length ? top[j][1] / tot : 0; } }
      // 3. the fingers' own skin, evened out (see PALM.fingerSmooth)
      if (!pin.noFingerSmooth && T) smoothFingers(out, P, idx, w, k, T, s, n);
    }
    return { bones: out, idx, w, added };
  }
  function smoothFingers(bones, P_, idx, w, k, T, s, n) {
    const fb = new Set(); bones.forEach((b, i) => { if (new RegExp("^(thumb|index|middle|ring|pinky)_0[123]_" + s + "$").test(b.name)) fb.add(i); });
    // the knuckles keep their own weights (fixKnuckles set them): only skin past the middle of a finger's first bone
    const hd = i => [bones[i].world[12], bones[i].world[13], bones[i].world[14]], nextOf = new Map();
    bones.forEach((b, i) => { const m = b.name.match(/^(thumb|index|middle|ring|pinky)_01_/); if (m) { const c = bones.findIndex(x => x.name === m[1] + "_02_" + s); if (c >= 0) nextOf.set(i, c); } });
    const on = new Uint8Array(n); for (let i = 0; i < n; i++) { let bw = -1, lb = -1; for (let j = 0; j < k; j++) if (w[i * k + j] > bw) { bw = w[i * k + j]; lb = idx[i * k + j]; } if (!fb.has(lb)) continue;
      if (nextOf.has(lb)) { const a = hd(lb), b = hd(nextOf.get(lb)), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [P_[i * 3] - a[0], P_[i * 3 + 1] - a[1], P_[i * 3 + 2] - a[2]];
        if ((q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) < PALM.fingerFrom) continue; }
      on[i] = 1; }
    const nb = new Map(); const link = (a, b) => { if (!on[a]) return; if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
    for (let t = 0; t + 2 < T.length; t += 3) { const a = T[t], b = T[t + 1], c = T[t + 2]; link(a, b); link(a, c); link(b, a); link(b, c); link(c, a); link(c, b); }
    let cur = new Map(); const of = i => { if (cur.has(i)) return cur.get(i); const m = new Map(); for (let j = 0; j < k; j++) { const x = w[i * k + j]; if (x > 0) m.set(idx[i * k + j], (m.get(idx[i * k + j]) || 0) + x); } return m; };
    const pts = [...nb.keys()].sort((a, b) => a - b);
    // each round every point goes halfway to its neighbours' mean, all points at once (the order never matters)
    for (let r = 0; r < PALM.fingerSmooth; r++) { const next = new Map();
      for (const i of pts) { const m = new Map(), own = of(i), L = nb.get(i); for (const [b, x] of own) m.set(b, 0.5 * x);
        for (const u of L) for (const [b, x] of of(u)) m.set(b, (m.get(b) || 0) + 0.5 * x / L.size); next.set(i, m); }
      cur = next; }
    for (const i of pts) { const top = [...of(i)].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, k), tot = top.reduce((a, e) => a + e[1], 0) || 1;
      for (let j = 0; j < k; j++) { idx[i * k + j] = j < top.length ? top[j][0] : 0; w[i * k + j] = j < top.length ? top[j][1] / tot : 0; } }
  }

  /* ---------- swing bones ---------- */
  // Loose cloth (a robe's skirt, a wide sleeve) can't be carried by the body's own bones: the skirt stretches between the
  // legs in a stride and the sleeve has no room between the arm and the hip (measured 16 Dec 2026). Swing bones hang inside
  // such cloth and the game gives them a spring, so they lag, swing and are pushed off the legs and hips (Joel 16 Dec 03:48 UTC:
  // "do what's best"; plan notes/plans/meshtailor_swing_bones_2026-12-16). They are a fourth kind of bone, "swing": never
  // keyed by an animation and never on the body's own skin (its weights on them are 0), only on a garment's free cloth.
  // Garments follow the body by leader pose, which moves only bones the body has, so the slots are in every body's skeleton:
  //  - skirt: 8 chains round the hips (SWING.dirs: front, front-left, left, back-left, back, back-right, right, front-right),
  //    3 bones each under pelvis, sw_skirt_<dir>_01 to _03: joints at the hip joints', knees', mid-shins' and ankles' heights,
  //    each at the body's widest at that height in its direction (SWING.slab of the torso's length up or down, within half the
  //    angle between chains; arms and hands not counted), so a chain hangs outside the hips and the legs; each joint of a
  //    chain over the gap between the legs stays out at least SWING.minR of the joint above;
  //  - sleeves: sw_sleeve_up_01_<s> under upperarm (from the upper arm's middle to the elbow), sw_sleeve_lo_01_<s> and
  //    _02_<s> under lowerarm (from SWING.lo[0] and SWING.lo[1] of the forearm to the wrist), each hanging on the arm's
  //    under side (straight down across the arm), its skin's median distance from the arm's line out from it.
  // They come last in the bone list (bones 125 to 154: the skirt, then the left sleeve, then the right), so every other bone
  // keeps its number. Each bone's x axis runs down its chain, its z axis outward (skirt) or down across the arm (sleeve);
  // it keeps the skeleton's scale. Each also carries swing: { chain, seg, len } (its chain, its place in it from 1, its length
  // in units of the pelvis-to-neck length, so it holds at any size and in any frame).
  const SWING = { dirs: ["f", "fl", "l", "bl", "b", "br", "r", "fr"], slab: 0.04, lo: [0.25, 0.65], minR: 0.9 };
  function addSwingBones(bones, P, idx, w, k) {
    let out = bones.map(b => Object.assign({}, b, { world: Array.from(b.world) })); const added = [];
    const pin = root.__clothpin || {}; if (pin.noSwing || out.some(b => /^sw_/.test(b.name))) return { bones: out, added };
    const at = new Map(out.map((b, i) => [b.name, i])), need = ["pelvis", "neck_01", "thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r", "ball_l", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r"];
    if (need.some(nm => !at.has(nm))) return { bones: out, added };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = a => Math.hypot(a[0], a[1], a[2]), nz = a => mul(a, 1 / (len(a) || 1)), orth = (a, n) => sub(a, mul(n, dot(a, n)));
    const head = nm => { const x = out[at.get(nm)].world; return [x[12], x[13], x[14]]; }, pt = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = P.length / 3;
    const pw = out[at.get("pelvis")].world, sc = Math.hypot(pw[0], pw[1], pw[2]);
    const up = nz(sub(head("neck_01"), head("pelvis"))), side = nz(orth(sub(head("thigh_l"), head("thigh_r")), up)); let fwd = cross(side, up);
    if (dot(sub(head("ball_l"), head("foot_l")), fwd) < 0) fwd = mul(fwd, -1);
    const z = len(sub(head("neck_01"), head("pelvis")));
    // the skin's main bone a point: arms and hands are left out of the skirt's ring
    const armish = new Set(); out.forEach((b, i) => { if (/(clavicle|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|elbow|bicep|forearm|delt|armtop)/.test(b.name)) armish.add(i); });
    const lead = new Int32Array(n); for (let i = 0; i < n; i++) { let bw = -1; for (let j = 0; j < k; j++) if (w[i * k + j] > bw) { bw = w[i * k + j]; lead[i] = idx[i * k + j]; } }
    const mk = (name, parent, h, xAx, zAx, chain, seg, L) => { const X = nz(xAx), Y = nz(cross(nz(orth(zAx, X)), X)), Z = cross(X, Y);
      const W = [X[0] * sc, X[1] * sc, X[2] * sc, 0, Y[0] * sc, Y[1] * sc, Y[2] * sc, 0, Z[0] * sc, Z[1] * sc, Z[2] * sc, 0, h[0], h[1], h[2], 1];
      out.push({ name, parent, kind: "swing", world: W, swing: { chain, seg, len: L / z } }); added.push(name); return out.length - 1; };
    // the skirt
    const hc = mul(add(head("thigh_l"), head("thigh_r")), 0.5), h0 = dot(hc, up), hk = 0.5 * (dot(head("calf_l"), up) + dot(head("calf_r"), up)), ha = 0.5 * (dot(head("foot_l"), up) + dot(head("foot_r"), up));
    const drops = [0, h0 - hk, h0 - 0.5 * (hk + ha), h0 - ha], half = Math.PI / SWING.dirs.length;
    // (at each joint's height the body's widest in that direction, so a chain hangs outside the legs as well as the hips; a
    // chain over a gap (between the legs) keeps the widest above it)
    const widest = (d, hgt0) => { let r = 0; for (let i = 0; i < n; i++) { if (armish.has(lead[i])) continue; const q = sub(pt(i), hc), hgt = dot(q, up); if (Math.abs(hgt - hgt0) > SWING.slab * z) continue;
      const hq = orth(q, up), rq = len(hq); if (rq <= 0 || dot(hq, d) / rq < Math.cos(half)) continue; r = Math.max(r, dot(hq, d)); } return r; };
    SWING.dirs.forEach((dn, c) => { const a = c * 2 * half, d = add(mul(fwd, Math.cos(a)), mul(side, Math.sin(a)));
      const js = drops.map((dr, k) => { const r = Math.max(widest(d, -dr), k ? 0 : 0); return sub(add(hc, mul(d, r)), mul(up, dr)); });
      for (let k = 1; k < js.length; k++) { const r0 = dot(orth(sub(js[k - 1], hc), up), d), rk = dot(orth(sub(js[k], hc), up), d); if (rk < SWING.minR * r0) js[k] = add(js[k], mul(d, SWING.minR * r0 - rk)); }
      let par = at.get("pelvis");
      for (let s = 0; s < 3; s++) par = mk("sw_skirt_" + dn + "_0" + (s + 1), par, js[s], sub(js[s + 1], js[s]), d, "skirt_" + dn, s + 1, len(sub(js[s + 1], js[s]))); });
    // the sleeves
    for (const s of ["l", "r"]) {
      const a0 = head("upperarm_" + s), a1 = head("lowerarm_" + s), a2 = head("hand_" + s), bU = at.get("upperarm_" + s), bL = at.get("lowerarm_" + s);
      const hang = ax => { let h = orth(mul(up, -1), nz(ax)); if (len(h) < 0.2) h = orth(mul(fwd, -1), nz(ax)); return nz(h); };
      // the arm's skin out from its line at a share t of the way from p to q (points led by bone b, within a tenth of the way)
      const rad = (p, q, t, b) => { const ax = sub(q, p), L2 = dot(ax, ax), ds = []; for (let i = 0; i < n; i++) { if (lead[i] !== b) continue; const v = sub(pt(i), p), tt = dot(v, ax) / L2; if (Math.abs(tt - t) > 0.1) continue; ds.push(len(orth(v, nz(ax)))); }
        ds.sort((x, y) => x - y); return ds.length ? ds[ds.length >> 1] : 0.05 * z; };
      const hu = hang(sub(a1, a0)), hl = hang(sub(a2, a1)), ru = rad(a0, a1, 0.5, bU), rl0 = rad(a1, a2, SWING.lo[0], bL), rl1 = rad(a1, a2, SWING.lo[1], bL);
      const pu = add(add(a0, mul(sub(a1, a0), 0.5)), mul(hu, ru)), pe = add(a1, mul(hu, ru));
      mk("sw_sleeve_up_01_" + s, bU, pu, sub(a1, a0), hu, "sleeve_up_" + s, 1, len(sub(pe, pu)));
      const q0 = add(add(a1, mul(sub(a2, a1), SWING.lo[0])), mul(hl, rl0)), q1 = add(add(a1, mul(sub(a2, a1), SWING.lo[1])), mul(hl, rl1)), q2 = add(a2, mul(hl, rl1));
      const l1 = mk("sw_sleeve_lo_01_" + s, bL, q0, sub(q1, q0), hl, "sleeve_lo_" + s, 1, len(sub(q1, q0)));
      mk("sw_sleeve_lo_02_" + s, l1, q1, sub(q2, q1), hl, "sleeve_lo_" + s, 2, len(sub(q2, q1)));
    }
    return { bones: out, added };
  }

  /* ---------- the shoulders ---------- */
  // Villager shoulder plan, stage 3 (16 Dec 2026): two joints a side moved, nothing else (weights and bone turns kept).
  //  1. The shoulder joint (upperarm_<s>, with upperarm_twist_01_<s> where it sits on it) moves FORWARD only, to the
  //     front-back centre of the shoulder's round cap: a sphere fitted to the skin within SHOULDER.cap of the joint
  //     (above it less SHOULDER.below, outward of it less SHOULDER.out), refitted round the moved joint until it stops;
  //     a centre over SHOULDER.maxFwd ahead is a body unlike ours: left alone (0.03: young girls need up to 24 mm, scaled;
  //     at 0.02 one generated child in five was skipped, MeshTailor fitting check 16 Dec 2026). Anatomy puts the joint 0-8 mm in front of the AC joint; the skeleton had it 9-12 mm behind
  //     the cap's centre on three of the four game bodies. With the collarbone rule on (rig_core GIRDLE), 10 mm forward
  //     loses 11-16% less volume over seven arm poses.
  //  2. The collarbone's start (clavicle_<s>) moves back until it is at least SHOULDER.scDepth inside the front skin.
  // Lengths are for a body whose pelvis-to-neck bone length is SHOULDER.refTorso and scale with its own. Frame from bones this step never moves (left
  // from the right hip to the left, up from the pelvis to the neck). Moving the joint inward or up/down, and any weight change,
  // measured worse and is left out. A second run changes nothing. The same step makes the game's bodies
  // (shoulder_2026-12-16/stage3_joints). Returns { bones, moved: [{ bone, mm }] }.
  const SHOULDER = { cap: 0.075, below: 0.05, out: 0.015, maxFwd: 0.03, scDepth: 0.008, scBand: 0.012, refTorso: 0.52 };
  function fixShoulders(bones, P) {
    const out = bones.map(b => Object.assign({}, b, { world: Array.from(b.world) })), moved = [], pin = root.__clothpin || {};
    const at = new Map(out.map((b, i) => [b.name, i])), n = P.length / 3;
    if (pin.noShoulders || ["upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "clavicle_l", "clavicle_r", "pelvis", "neck_01", "thigh_l", "thigh_r"].some(b => !at.has(b))) return { bones: out, moved };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
    const nz = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, head = i => [out[i].world[12], out[i].world[13], out[i].world[14]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let L = nz(sub(head(at.get("thigh_l")), head(at.get("thigh_r")))), U = sub(head(at.get("neck_01")), head(at.get("pelvis")));
    U = nz(sub(U, L.map(x => x * dot(U, L)))); const F = cross(L, U);
    // every point in the body frame: forward, left, up
    const X = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; X[i * 3] = dot(p, F); X[i * 3 + 1] = dot(p, L); X[i * 3 + 2] = dot(p, U); }
    const fr = q => [dot(q, F), dot(q, L), dot(q, U)];
    // least-squares sphere through points (|p|^2 = 2 c.p + d): its centre
    const sphereX = ids => { const A = Array.from({ length: 4 }, () => new Float64Array(5));
      for (const i of ids) { const r = [2 * X[i * 3], 2 * X[i * 3 + 1], 2 * X[i * 3 + 2], 1], b = X[i * 3] ** 2 + X[i * 3 + 1] ** 2 + X[i * 3 + 2] ** 2;
        for (let a = 0; a < 4; a++) { for (let c = 0; c < 4; c++) A[a][c] += r[a] * r[c]; A[a][4] += r[a] * b; } }
      for (let c = 0; c < 4; c++) { let pv = c; for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r; [A[c], A[pv]] = [A[pv], A[c]];
        for (let r = 0; r < 4; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k2 = c; k2 < 5; k2++) A[r][k2] -= f * A[c][k2]; } }
      return A[0][4] / A[0][0]; };
    const capX = (S, sy, z) => { const ids = [];
      for (let i = 0; i < n; i++) { const d0 = X[i * 3] - S[0], d1 = X[i * 3 + 1] - S[1], d2 = X[i * 3 + 2] - S[2];
        if (Math.hypot(d0, d1, d2) < SHOULDER.cap * z && d2 > -SHOULDER.below * z && sy * d1 > -SHOULDER.out * z) ids.push(i); }
      return ids.length > 8 ? sphereX(ids) : S[0]; };
    for (const [s, sy] of [["l", 1], ["r", -1]]) {
      const u = at.get("upperarm_" + s), t1 = at.get("upperarm_twist_01_" + s), c = at.get("clavicle_" + s);
      const Sw = head(u), S0 = fr(Sw), z = len(sub(head(at.get("neck_01")), head(at.get("pelvis")))) / SHOULDER.refTorso;
      // the fixed point (a joint already at the centre stays); a centre more than SHOULDER.maxFwd ahead means a body
      // unlike ours, and the joint is left where it is
      let x = S0[0];
      for (let it = 0; it < 100; it++) { const nx = Math.max(capX([x, S0[1], S0[2]], sy, z), S0[0]); if (Math.abs(nx - x) < 1e-7 * z) { x = nx; break; } x = nx; if (x - S0[0] > SHOULDER.maxFwd * z) break; }
      if (x - S0[0] > SHOULDER.maxFwd * z) x = S0[0];
      const dx = x - S0[0];
      if (dx > 1e-6 * z) { const sameT = t1 !== undefined && len(sub(head(t1), Sw)) < 1e-6 * z;
        for (const b of sameT ? [u, t1] : [u]) for (let a = 0; a < 3; a++) out[b].world[12 + a] += F[a] * dx;
        moved.push({ bone: "upperarm_" + s, mm: Math.round(dx * 10000) / 10 }); }
      const C = fr(head(c)); let front = -Infinity;
      for (let i = 0; i < n; i++) if (Math.abs(X[i * 3 + 1] - C[1]) < SHOULDER.scBand * z && Math.abs(X[i * 3 + 2] - C[2]) < SHOULDER.scBand * z) front = Math.max(front, X[i * 3]);
      const back = front > -Infinity ? C[0] - (front - SHOULDER.scDepth * z) : 0;
      if (back > 1e-6 * z) { for (let a = 0; a < 3; a++) out[c].world[12 + a] -= F[a] * back; moved.push({ bone: "clavicle_" + s, mm: Math.round(back * 10000) / 10 }); }
    }
    return { bones: out, moved };
  }

  const api = { N, KNUCKLE, SINK, THUMB, fixKnuckles, fixThumbs, THUMB_HELPERS, HAIR_NAMES, thumbHelperPlaces, paintThumbHelpers, addThumbHelpers, helperWorld, HAND_DETAIL, addHandDetail, handDetailAttr, PALM, addPalmBones, SHOULDER, fixShoulders, SWING, addSwingBones, makeBody, randomValues, stack, loadShapes, loadSkeleton, onMakeHumanPoints, fitSkeleton, similarity };
  if (typeof module === "object" && module.exports) module.exports = api; else root.BodyCore = api;
})(typeof window !== "undefined" ? window : globalThis);
