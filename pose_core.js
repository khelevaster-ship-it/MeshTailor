// PoseCore: clothes hung again in a pose (25 Dec 2026, Joel on the villager page's fixes: "and thse fixes g int the tls right?").
// Weights alone carry a garment into a pose; they cannot let it hang there, go round what the hands hold, or lie over the piece under
// it. Here the body goes to the pose in steps; at each the cloth is first carried by its own weights and then hangs, held off the body
// and off what is worn under it, so a knee pushes a skirt instead of cutting it. Then, for every outfit and every thing held:
//   prop      what the hands hold is solid to the cloth, where the hands have it; a prop never presses cloth into the body
//   drawback  a cloak is drawn back from the hand that holds something, behind that arm, and then hangs
//   folds     sharp corners left in a cloak, a cape or a mantle (faces folded by more than 75 degrees) are eased, never into the body
//   stole     a stole is laid again down the front, over the belt; an upright trunk only, else it is carried and smoothed
//   sleeves   what goes round the trunk (a tunic's body, a mantle, an apron) is held off the trunk and the legs, not off an arm that lies at
//             the side; sleeves, capes and cloaks off all of it
//   through   where a layer shows as a spot inside the one over it, from any of 26 sides, it is laid back under it; the best of the rounds is kept
// PoseCore.hang({ D, G, R, TR, u, body: { P, T, idx, w, k }, names, at, pieces, prop, frames, settle }) -> { P, pieces, report }
//   at(s): the skinning matrices (16 numbers a bone) with the body s of the way to the pose, 0 to 1; pathOf makes it from local turns
//   (or path: { nodes, joints, bind, base, rise }, what pathOf takes, for a worker, which cannot be sent a function)
//   pieces: [{ key, name, x, T, trim, stole }] in the order they are worn, at rest; key: the pattern (none for a trim)
//   prop: { P, T } in the pose, or null. hanging(o) is the same as a generator: it yields the share done, so a page stays alive
// Breaks (DRAPE_BREAK), each told in test/pose_checks.js: propghost  propbody  nodrawback  sharpfolds  stoleunder  showthrough  onesided
// keepbest  sideways  posecarry  oversleeve  bodyonly
(function poseCoreSource(root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || "";
  const SET = { frames: 45, settle: 40, sub: 4, gap: 0.004, propGap: 0.005, pull: 14, fold: 0.26, armHold: 0.05, floor: -0.014 };
  // ---- small matrix work (column by column, as three.js and glTF keep them)
  const unitQ = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return q.map(v => v / l); };
  function slerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map(v => -v); d = -d; }
    if (d > 0.9995) return unitQ(a.map((v, i) => v + (b[i] - v) * t));
    const o = Math.acos(d), s = Math.sin(o); return a.map((v, i) => (v * Math.sin((1 - t) * o) + b[i] * Math.sin(t * o)) / s);
  }
  function trs(t, q, s) {
    const [x, y, z, w] = q;
    return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
      2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
  }
  function mul(a, b) { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
  function inverse(m) {
    const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C);
    const o = [A * k, (c * h - b * i) * k, (b * f - c * e) * k, 0, B * k, (a * i - c * g) * k, (c * d - a * f) * k, 0, C * k, (b * g - a * h) * k, (a * e - b * d) * k, 0, 0, 0, 0, 1];
    for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * x + o[4 + r] * y + o[8 + r] * z); return o;
  }
  // the way to a pose: nodes = [{ parent, rest: { t, q, s }, to: { t, q } }], joints = [node index], bind = [inverse bind matrix]; every
  // joint turns evenly from its rest to its pose
  // (base: what stands over the first bone; rise: how far the whole figure moves, so its lowest foot stays on the ground)
  function pathOf(nodes, joints, bind, base, rise) {
    return s => { const W = new Map(), world = i => { if (W.has(i)) return W.get(i); const n = nodes[i], to = n.to || {}, t1 = to.t || n.rest.t, m = trs(n.rest.t.map((v, c) => v + (t1[c] - v) * s), slerp(n.rest.q, to.q || n.rest.q, s), n.rest.s || [1, 1, 1]);
      const w = n.parent >= 0 ? mul(world(n.parent), m) : base ? mul(base, m) : m; W.set(i, w); return w; }; return joints.map((j, k) => { const m = mul(world(j), bind[k]); if (rise) for (let q = 0; q < 3; q++) m[12 + q] += rise[q] * s; return m; }); };
  }
  // ---- the cloth
  // points of a seam, one on each panel, are one point of the cloth
  function weld(x, T, u) {
    const m = new Map(), to = new Uint32Array(x.length / 3), P = []; for (let i = 0; i < to.length; i++) { const k = [0, 1, 2].map(c => Math.round(x[i * 3 + c] / u * 1e5)).join(); if (!m.has(k)) { m.set(k, P.length / 3); P.push(x[i * 3], x[i * 3 + 1], x[i * 3 + 2]); } to[i] = m.get(k); }
    const W = []; for (let t = 0; t < T.length; t += 3) { const a = to[T[t]], b = to[T[t + 1]], c = to[T[t + 2]]; if (a !== b && b !== c && c !== a) W.push(a, b, c); }
    return { P: new Float32Array(P), T: new Uint32Array(W), to };
  }
  const unweld = (W, X, n) => { const x = new Float32Array(n); W.to.forEach((v, i) => { for (let k = 0; k < 3; k++) x[i * 3 + k] = X[v * 3 + k]; }); return x; };
  // a trim's points in the frames of the triangles near the nearest one of what it lies on; gives the points for that surface moved
  function bindTo(R, x, S, T, u, cap) {
    const sf = R.surface(S, T), n = x.length / 3, B = [];
    const frame = (P, t) => { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, e = [0, 1, 2].map(k => P[b + k] - P[a + k]), f = [0, 1, 2].map(k => P[c + k] - P[a + k]), N = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...N) || 1, l1 = Math.hypot(...e) || 1,
      Z = N.map(v => v / l), X = e.map(v => v / l1); return [X, [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], Z, [0, 1, 2].map(k => (P[a + k] + P[b + k] + P[c + k]) / 3)]; };
    const adj = new Map(), key = (a, b) => a < b ? a + "_" + b : b + "_" + a; for (let t = 0; t < T.length / 3; t++) for (let k = 0; k < 3; k++) { const e = key(T[t * 3 + k], T[t * 3 + (k + 1) % 3]); if (!adj.has(e)) adj.set(e, []); adj.get(e).push(t); }
    const near = t => { const s = new Set([t]); for (let r = 0; r < 2; r++) for (const q of [...s]) for (let k = 0; k < 3; k++) for (const z of adj.get(key(T[q * 3 + k], T[q * 3 + (k + 1) % 3]))) s.add(z); return [...s]; };
    for (let i = 0; i < n; i++) { const p = [x[i * 3], x[i * 3 + 1], x[i * 3 + 2]], h = R.nearest(sf, p[0], p[1], p[2]);
      B.push(near(h.t).map(t => { const [X, Y, Z, o] = frame(S, t), d = p.map((v, k) => v - o[k]); return [t, d[0] * X[0] + d[1] * X[1] + d[2] * X[2], d[0] * Y[0] + d[1] * Y[1] + d[2] * Y[2], Math.min(cap || Infinity, d[0] * Z[0] + d[1] * Z[1] + d[2] * Z[2]), 1 / (0.01 + Math.hypot(...d) / u) ** 3]; })); }
    return Q => { const o = new Float32Array(n * 3), C = new Map(), f = t => { if (!C.has(t)) C.set(t, frame(Q, t)); return C.get(t); };
      B.forEach((L, i) => { let w = 0; for (const [t, a, b, c, q] of L) { const [X, Y, Z, O] = f(t); w += q; for (let k = 0; k < 3; k++) o[i * 3 + k] += q * (O[k] + a * X[k] + b * Y[k] + c * Z[k]); } for (let k = 0; k < 3; k++) o[i * 3 + k] /= w; }); return o; };
  }
  const NOSLEEVE = /mantle|apron|tabard|skirt|sash/;
  const MID = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7], [0.75, 0.25, 0], [0.25, 0.75, 0], [0, 0.75, 0.25], [0, 0.25, 0.75], [0.75, 0, 0.25], [0.25, 0, 0.75]];
  // no face of the cloth dips into the body or the layer under it between its points: a knee, a knuckle
  function facesOut(x, T, F, gap, u) {
    const s = [0, 0, 0, 0], f = [0, 0, 0, 0], p = [0, 0, 0];
    for (let r = 0; r < 12; r++) { let k = 0;
      for (let t = 0; t < T.length; t += 3) for (const w of MID) { for (let q = 0; q < 3; q++) p[q] = w[0] * x[T[t] * 3 + q] + w[1] * x[T[t + 1] * 3 + q] + w[2] * x[T[t + 2] * 3 + q];
        if (!F.sample(p[0], p[1], p[2], s)) continue; F.sample(p[0], p[1], p[2], f, F.F); const d = Math.max(gap, f[0] + 0.001 * u) - s[0]; if (d <= 0 || d > 0.03 * u) continue; k++;
        const m = w[0] * w[0] + w[1] * w[1] + w[2] * w[2]; for (let v = 0; v < 3; v++) for (let q = 0; q < 3; q++) x[T[t + v] * 3 + q] += w[v] / m * s[q + 1] * d * 0.7; }
      if (!k) break; }
  }
  // sharp corners in hung cloth: points whose faces fold by more than about 75 degrees, and those next to them, are drawn to the middle
  // of their neighbours, never into what is under them. x: welded points. Returns how many edges were that sharp at the start
  function sharpEdges(x, T, lim) {
    const n = x.length / 3, E = new Map(), nr = t => { const [a, b, c] = [0, 1, 2].map(k => T[t + k] * 3), e = [0, 1, 2].map(q => x[b + q] - x[a + q]), f = [0, 1, 2].map(q => x[c + q] - x[a + q]), z = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...z) || 1; return z.map(v => v / l); };
    const N = []; for (let t = 0; t < T.length; t += 3) { N.push(nr(t)); for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], e = a < b ? a * n + b : b * n + a, l = E.get(e); if (l) l.push(t / 3); else E.set(e, [t / 3]); } }
    const out = []; for (const [e, l] of E) if (l.length === 2) { const A = N[l[0]], B = N[l[1]]; if (A[0] * B[0] + A[1] * B[1] + A[2] * B[2] < lim) out.push([Math.floor(e / n), e % n]); } out.E = E; return out;
  }
  function easeFolds(x, T, F, u, lim, skin) {   // (skin: held off the skin alone; what it then touches of the layer under it is laid back after, by layUnder)
    lim = lim === undefined ? SET.fold : lim; const n = x.length / 3, near = Array.from({ length: n }, () => new Set()), rim = new Uint8Array(n), s = [0, 0, 0, 0], f = [0, 0, 0, 0]; let first = 0;
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3]; near[a].add(b); near[b].add(a); }
    for (let r = 0; r < 30; r++) { const S = sharpEdges(x, T, lim), hot = new Set(); if (!r) { first = S.length; for (const [e, l] of S.E) if (l.length === 1) { rim[Math.floor(e / n)] = 1; rim[e % n] = 1; } }
      if (!S.length || BRK === "sharpfolds") break; for (const [a, b] of S) { hot.add(a); hot.add(b); } for (let g = 0; g < 2; g++) for (const i of [...hot]) for (const j of near[i]) hot.add(j);
      const Q = x.slice(); for (const i of hot) { let k = 0; const c = [0, 0, 0]; for (const j of near[i]) { if (rim[i] && !rim[j]) continue; k++; for (let q = 0; q < 3; q++) c[q] += Q[j * 3 + q]; } if (!k) continue; for (let q = 0; q < 3; q++) x[i * 3 + q] += 0.5 * (c[q] / k - x[i * 3 + q]);
        if (F && F.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], s)) { F.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], f, F.F); const d = (skin ? 0.004 * u : Math.max(0.004 * u, f[0] + 0.001 * u)) - s[0]; if (d > 0 && d < 0.04 * u) for (let q = 0; q < 3; q++) x[i * 3 + q] += s[q + 1] * d; } } }
    return first;
  }
  // ---- what shows through
  // the order of the layers from the skin out; trims by their name
  const RANK = { trousers: 0, leggings: 0, shorts: 0, wrap_skirt: 1, wrap_mantle: 2.5, tabard: 3, apron: 3.5, sash: 4, fitted_hood: 4.4, roman_cloak: 4.5, shoulder_cape: 5, hood_with_cape: 5.5, gored_cap: 9 };
  const TRIM = [[/stole/i, 4.2], [/strap/i, 3.6], [/sash end/i, 4.1], [/hood edge|mantle|cloak|cap/i, 9], [/shoe|boot|sandal|wrap|guard/i, 0.5]];
  const rankOf = q => { if (q.body) return -1; if (!q.trim) return RANK[q.key] === undefined ? 2 : RANK[q.key]; const t = TRIM.find(l => l[0].test(q.name || "")); return t ? t[1] : 2.1; };
  // 26 sides: level, from above and from below by 40 degrees all round, straight down and straight up; from: turns them all
  function sides(from, few) { const a = [], k = few || 8; if (BRK === "onesided") return [[0, 0]]; for (let i = 0; i < k; i++) for (const e of [0, 40, -40]) a.push([(i + (e ? 0.5 : 0)) * 2 * Math.PI / k + (from || 0), e * Math.PI / 180]); a.push([0, Math.PI / 2 - 0.01], [0, 0.01 - Math.PI / 2]); return a; }
  // one look at the layers (all: [{ x, T, rank, keep }]) from a side: spots of a lower layer wholly inside one upper layer that lies
  // close behind them. A hand in a sleeve's mouth, a foot under a hem: the cloth is not close behind, or not all round, so not spots
  function look(all, side, u, o) {
    o = Object.assign({ px: 0.002, far: 0.03, most: 0.01 }, o || {}); const [az, el] = side, px = o.px * u, fw = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], rt = [Math.cos(az), 0, -Math.sin(az)], up = [fw[1] * rt[2] - fw[2] * rt[1], fw[2] * rt[0] - fw[0] * rt[2], fw[0] * rt[1] - fw[1] * rt[0]];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const S = all.map(q => { const n = q.x.length, a = new Float32Array(n); for (let i = 0; i < n; i += 3) { const X = q.x[i], Y = q.x[i + 1], Z = q.x[i + 2], a0 = (X * rt[0] + Y * rt[1] + Z * rt[2]) / px, a1 = -(X * up[0] + Y * up[1] + Z * up[2]) / px; a[i] = a0; a[i + 1] = a1; a[i + 2] = X * fw[0] + Y * fw[1] + Z * fw[2]; if (a0 < x0) x0 = a0; if (a0 > x1) x1 = a0; if (a1 < y0) y0 = a1; if (a1 > y1) y1 = a1; } return a; });
    x0 = Math.floor(x0) - 2; y0 = Math.floor(y0) - 2; const W = Math.ceil(x1) - x0 + 3, H = Math.ceil(y1) - y0 + 3; for (const a of S) for (let i = 0; i < a.length; i += 3) { a[i] -= x0; a[i + 1] -= y0; }
    const draw = (A, T, Z, id, me, tri) => { for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ax = A[a], ay = A[a + 1], bx = A[b], by = A[b + 1], cx = A[c], cy = A[c + 1], den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (den < 1e-9 && den > -1e-9) continue;
      const l = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), r = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx))), m = Math.max(0, Math.ceil(Math.min(ay, by, cy))), e = Math.min(H - 1, Math.floor(Math.max(ay, by, cy)));
      for (let y = m; y <= e; y++) for (let x = l; x <= r; x++) { const v = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, w = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den; if (v < 0 || w < 0 || v + w > 1) continue; const z = v * A[a + 2] + w * A[b + 2] + (1 - v - w) * A[c + 2], k = y * W + x; if (z > Z[k]) { Z[k] = z; if (id) { id[k] = me; tri[k] = t; } } } } };
    const Z = new Float32Array(W * H).fill(-1e9), id = new Uint8Array(W * H), tri = new Int32Array(W * H), seen = new Uint8Array(W * H), spots = [], own = new Map(); all.forEach((q, i) => draw(S[i], q.T, Z, id, i + 1, tri));
    const depth = i => { if (!own.has(i)) { const z = new Float32Array(W * H).fill(-1e9); draw(S[i], all[i].T, z); own.set(i, z); } return own.get(i); }, most = o.most / (o.px * o.px);
    for (let i = 0; i < W * H; i++) { if (seen[i] || !id[i]) continue; const me = id[i], st = [i], L = [], by = {}; seen[i] = 1; let rim = 0;
      while (st.length) { const p = st.pop(); L.push(p); for (const q of [p - 1, p + 1, p - W, p + W]) if (id[q] === me) { if (!seen[q]) { seen[q] = 1; st.push(q); } } else { rim++; by[id[q]] = (by[id[q]] || 0) + 1; } }
      const best = Object.entries(by).sort((a, b) => b[1] - a[1])[0]; if (!best || L.length < 2 || L.length > most || !+best[0]) continue; const up2 = +best[0] - 1, lower = all[me - 1]; if (best[1] / rim < 0.9 || all[up2].rank <= lower.rank) continue;
      if (lower.keep) { let k = 0; for (const p of L) if (lower.keep[lower.T[tri[p]]]) k++; if (k > L.length / 2) continue; }
      let arm = 0; if (lower.arm) for (const p of L) if (lower.arm[lower.T[tri[p]]]) arm++;
      const z = depth(up2); let close = 0; for (const p of L) if (Z[p] - z[p] < o.far * u) close++; if (close < L.length / 2) continue; spots.push({ lower: me - 1, upper: up2, px: L, area: L.length * o.px * o.px * 1e6, arm: arm > L.length / 2 }); }
    return { spots, S, W, H, fw, depth };
  }
  const TURN = [0, 0.39, 0.1, 0.29, 0.49, 0.68];   // (each round looks from between the sides of the one before)
  // (a point goes straight in, square to its own cloth, never sideways, however slanting the look that found it: moved along the look,
  // a robe's back was dragged 8 cm across under an apron's straps and left a hole; at most 3 cm in all. Break sideways)
  // every layer laid back under the one it shows through, from every side in turn, until two rounds find none. Returns what is left (mm2)
  function normalsOf(x, T, u) { const W = weld(x, T, u), N = new Float32Array(W.P.length), P = W.P; for (let t = 0; t < W.T.length; t += 3) { const a = W.T[t] * 3, b = W.T[t + 1] * 3, c = W.T[t + 2] * 3, e = [0, 1, 2].map(q => P[b + q] - P[a + q]), f = [0, 1, 2].map(q => P[c + q] - P[a + q]), z = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (const v of [a, b, c]) for (let q = 0; q < 3; q++) N[v + q] += z[q]; }
    const o = new Float32Array(x.length); W.to.forEach((v, i) => { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; for (let q = 0; q < 3; q++) o[i * 3 + q] = N[v * 3 + q] / l; }); return o; }
  function layUnder(all, u, o) {
    o = Object.assign({ rounds: 10, from: 0 }, o || {}); const log = []; const gone = all.map(q => new Float32Array(q.x.length / 3)), Ns = all.map(() => null); let left = 0, clean = 0; if (BRK === "showthrough") return { log, left: -1 };
    // (the state with the least showing is the one kept: where two sheets lie folded into each other a round can make it worse; break keepbest)
    const shows = () => throughCount(all, u, o.from + 0.19).reduce((a, s) => a + s.area, 0), keep = n => ({ n, r: 0, x: all.map(q => q.x.slice()) }); let best = BRK === "keepbest" ? null : keep(shows());
    for (let r = 0; r < o.rounds; r++) { left = 0;
      for (const sd of sides(o.from + TURN[r % TURN.length])) for (let g = 0; g < 4; g++) { const k = look(all, sd, u, o); if (!g) for (const s of k.spots) left += s.area; if (!k.spots.length) break; const B = Math.ceil(0.016 / 0.002);
        // (what is still there after three rounds has gone in as far as it may: the piece over it gives way instead)
        if (r > 2) for (const s of k.spots) { const near = new Set(), A = k.S[s.upper], x = all[s.upper].x, N = Ns[s.upper] || (Ns[s.upper] = normalsOf(x, all[s.upper].T, u)); for (const p of s.px) for (let a = -B; a <= B; a++) for (let b = -B; b <= B; b++) near.add(p + a + b * k.W); const z = k.depth(s.lower);
          for (let v = 0; v < A.length; v += 3) { const p = Math.round(A[v + 1]) * k.W + Math.round(A[v]); if (!near.has(p) || z[p] < -1e8) continue; const d = z[p] + 0.003 * u - A[v + 2]; if (d <= 0 || d > 0.05 * u) continue; const sg = N[v] * k.fw[0] + N[v + 1] * k.fw[1] + N[v + 2] * k.fw[2] < 0 ? -1 : 1, by = Math.min(d, 0.004 * u, 0.03 * u - gone[s.upper][v / 3]); if (by > 0) { gone[s.upper][v / 3] += by; for (let c = 0; c < 3; c++) x[v + c] += sg * N[v + c] * by; } } }
        for (const s of k.spots) { if (!r && !g) log.push([s.lower, s.upper, s.area]); const z = k.depth(s.upper), near = new Set(), A = k.S[s.lower], x = all[s.lower].x; for (const p of s.px) for (let a = -B; a <= B; a++) for (let b = -B; b <= B; b++) near.add(p + a + b * k.W);
          for (let v = 0; v < A.length; v += 3) { const p = Math.round(A[v + 1]) * k.W + Math.round(A[v]); if (!near.has(p) || z[p] < -1e8) continue; const d = A[v + 2] - (z[p] - (0.003 + 0.0015 * (r + g)) * u); if (d <= 0 || d > 0.05 * u) continue; let n = k.fw, by = d;
            if (BRK !== "sideways") { const N = Ns[s.lower] || (Ns[s.lower] = normalsOf(x, all[s.lower].T, u)), dt = N[v] * k.fw[0] + N[v + 1] * k.fw[1] + N[v + 2] * k.fw[2], sg = dt < 0 ? -1 : 1; n = [N[v] * sg, N[v + 1] * sg, N[v + 2] * sg]; by = Math.min(d / Math.max(0.5, dt * sg), 0.008 * u, 0.03 * u - gone[s.lower][v / 3]); if (by <= 0) continue; gone[s.lower][v / 3] += by; }
            for (let c = 0; c < 3; c++) x[v + c] -= n[c] * by; } } }
      clean = left ? 0 : clean + 1; if (best) { const n = shows(); if (n <= best.n) { best = keep(n); best.r = r; } else if (r - best.r > 3) break; }
      if (clean === 2 || BRK === "onesided") break; }
    if (best) all.forEach((q, i) => q.x.set(best.x[i]));
    return { log, left };
  }
  // how much shows through, over other sides than the ones it was mended from
  function throughCount(all, u, from) { const l = []; for (const sd of sides(from === undefined ? 0.19 : from)) for (const s of look(all, sd, u).spots) l.push({ lower: s.lower, upper: s.upper, area: s.area, side: sd, arm: s.arm }); return l; }
  // ---- the thing held
  function propField(D, prop, u) { if (!prop || !prop.T.length || BRK === "propghost") return null; return new D.BodyField(new Float32Array(prop.P), new Uint32Array(prop.T), 0.006 * u, 0.07 * u); }
  // the cloth against the prop: a point in it, or a face lying across it, goes out by the nearest way, but never into the body: where
  // the prop lies on the body or presses it, the cloth stays between them on the body
  function offProp(PF, F, x, v, T, room, u) {
    const s = [0, 0, 0, 0], b = [0, 0, 0, 0], mv = (i, d) => { const j = i * 3; for (let q = 0; q < 3; q++) x[j + q] += s[q + 1] * d; if (BRK !== "propbody" && F.sample(x[j], x[j + 1], x[j + 2], b) && b[0] < 0.003 * u) for (let q = 0; q < 3; q++) x[j + q] += b[q + 1] * (0.003 * u - b[0]); };
    let k = 0; const n = x.length / 3; for (let i = 0; i < n; i++) if (PF.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], s) && s[0] < room) { k++; mv(i, (room - s[0]) * (room > 0.01 * u ? 0.3 : 1)); if (v) for (let q = 0; q < 3; q++) v[i * 3 + q] *= 0.5; }
    if (T) for (let t = 0; t < T.length; t += 3) { const p = [0, 1, 2].map(q => (x[T[t] * 3 + q] + x[T[t + 1] * 3 + q] + x[T[t + 2] * 3 + q]) / 3); if (PF.sample(p[0], p[1], p[2], s) && s[0] < 0.004 * u) { const d = 0.004 * u - s[0]; k++; for (let c = 0; c < 3; c++) mv(T[t + c], d); } }
    return k;
  }
  // cloth faces that the prop cuts: [how many, the deepest in m]
  function propCuts(PF, x, T, u) { const s = [0, 0, 0, 0]; let n = 0, deep = 0; for (let t = 0; t < T.length; t += 3) { let hit = false; for (const w of MID) { const p = [0, 1, 2].map(q => w[0] * x[T[t] * 3 + q] + w[1] * x[T[t + 1] * 3 + q] + w[2] * x[T[t + 2] * 3 + q]); if (PF.sample(p[0], p[1], p[2], s) && s[0] < -0.0005 * u) { hit = true; deep = Math.max(deep, -s[0] / u); } } if (hit) n++; } return [n, deep]; }
  // which hands hold it: the body's points of that hand within 3 cm of it. [right, left] by the sign of x at rest (the right side is x < 0)
  function holdingSides(PF, body, B, names, u) { const s = [0, 0, 0, 0], n = [0, 0], k = body.k || 4; for (let i = 0; i < B.length / 3; i++) { let h = 0; for (let q = 0; q < k; q++) if (/hand|thumb|index|middle|ring|pinky|finger|palm/i.test(names[body.idx[i * k + q]] || "")) h += body.w[i * k + q]; if (h > 0.5 && PF.sample(B[i * 3], B[i * 3 + 1], B[i * 3 + 2], s) && s[0] < 0.03 * u) n[body.P[i * 3] < 0 ? 0 : 1]++; } return [n[0] > 20 ? -1 : 0, n[1] > 20 ? 1 : 0].filter(Boolean); }

  function* hanging(o) {
    const { D, G, R, TR, u, body } = o, at = o.at || pathOf(o.path.nodes, o.path.joints, o.path.bind, o.path.base, o.path.rise), k8 = body.k || 4, names = o.names || [], NF = o.frames || SET.frames, ST = o.settle === undefined ? SET.settle : o.settle, SUB = SET.sub, S = o.set ? Object.assign({}, SET, o.set) : SET;
    const F0 = new D.BodyField(body.P, body.T, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F0, u, body.P), cN = L.mid(L.neck), cT = L.mid(L.armpit), cloths = o.pieces.filter(q => !q.trim), trims = o.pieces.filter(q => q.trim);
    // where the belt holds the cloth: the sash's own band, or none
    const sash = cloths.find(q => q.key === "sash"); let belt = null; if (sash) { let a = Infinity, b = -Infinity; for (let i = 1; i < sash.x.length; i += 3) { a = Math.min(a, sash.x[i]); b = Math.max(b, sash.x[i]); } belt = [a - 0.01 * u, b + 0.01 * u]; }
    const bw = { P: body.P, T: body.T, idx: body.idx, w: body.w, k: k8 }, kind = q => q.key || "";
    // how tightly each point goes with the body (0 hangs free, 1 is carried): the neck of a cape, a hood round the head, under the belt
    const layers = cloths.map(q => {
      const W = weld(q.x, q.T, u), K = kind(q), loose = !/^(trousers|leggings|shorts|gored_cap|sash)$/.test(K), wt = R.transferWeights(bw, W.P, W.T, loose ? { inpaint: true, smooth: 8 } : { smooth: 4 }), n = W.P.length / 3, hold = new Float32Array(n);
      for (let i = 0; i < n; i++) { const y = W.P[i * 3 + 1], neck = Math.hypot(W.P[i * 3] - cN[0], W.P[i * 3 + 2] - cN[1]), arm = Math.abs(W.P[i * 3] - cN[0]) > L.neckHalf + 0.13 * u;
        hold[i] = BRK === "posecarry" || /^(sash|gored_cap)$/.test(K) ? 1 : /hood/.test(K) ? (y > L.neck ? 0.6 : 0.15) : /cape|cloak/.test(K) ? (neck < L.neckHalf + 0.07 * u && y > L.armpit ? 0.7 : 0.004) : /^(trousers|leggings|shorts)$/.test(K) ? (y > L.crotch ? 0.6 : 0.12) : belt && y > belt[0] && y < belt[1] && !arm ? 0.85 : !belt || y >= belt[1] ? (K === "apron" ? 0.5 : arm ? S.armHold : 0.2) : 0; }
      const c = new D.Cloth({ P: W.P, tris: W.T }, { bend: 0.5, gap: S.gap * u, friction: 0.35, damping: 0.03, iters: 8, selfRing: 1, selfTri: true }); c.slack = new Uint8Array(c.L.length).fill(200);
      return { q, K, W, wt, hold, c, rigid: /^(sash|gored_cap)$/.test(K) || BRK === "posecarry", cloak: K === "roman_cloak", outer: /cloak|cape/.test(K), ease: /cloak|cape|mantle/.test(K) }; });
    const nw = layers.length ? layers[0].wt.k || 4 : 4, carried = (l, M) => R.skin(l.W.P, l.wt.idx, l.wt.w, M, nw), blend = (l, M, i) => { const r = new Float64Array(16); for (let k = 0; k < nw; k++) { const w = l.wt.w[i * nw + k]; if (w) { const m = M[l.wt.idx[i * nw + k]]; for (let e = 0; e < 16; e++) r[e] += w * m[e]; } } return r; };
    const armShare = (l, i) => { let a = 0; for (let k = 0; k < nw; k++) if (/arm|hand|elbow|wrist/i.test(names[l.wt.idx[i * nw + k]] || "")) a += l.wt.w[i * nw + k]; return a; };
    const PF = propField(D, o.prop, u), M1 = at(1), B1 = R.skin(body.P, body.idx, body.w, M1, k8), back = !PF || BRK === "nodrawback" ? [] : o.back || holdingSides(PF, body, B1, names, u);
    // fur at a cuff stands out from the sleeve: what goes over it lies on the fur
    const cloak = layers.some(l => l.cloak), cuffs = cloak ? (trims.find(q => /cuffs/i.test(q.name || "")) || {}).x || null : null;
    // each part of a garment is held off the part of the body it covers: what goes round the trunk (a tunic's body, a mantle, an apron, a
    // belt) off the body without its arms (from the elbow down in a mantle's outfit, which lies on the shoulder) and off the clothes
    // without their sleeves (a mantle lies on a sleeve too); sleeves, capes and cloaks off all of it. An arm that comes to rest against the side would else drive the cloth
    // between them out in crumples, and an apron laid over a sleeve hanging by the waist stood out like ears (break oversleeve)
    const free = BRK !== "oversleeve", mantle = layers.some(l => /mantle/.test(l.K)), ARMS = mantle ? /lowerarm|forearm|elbow|hand|wrist|thumb|index|middle|ring|pinky|finger|palm|metacarpal/i : /arm|elbow|hand|wrist|thumb|index|middle|ring|pinky|finger|palm|metacarpal/i;
    for (const l of layers) { const over = /cloak|cape|hood|cap$/.test(l.K); l.sleeve = Uint8Array.from({ length: l.c.n }, (_, i) => armShare(l, i) > 0.4 ? 1 : 0); l.zone = Uint8Array.from(l.sleeve, v => !free || over || v && !NOSLEEVE.test(l.K) ? 1 : 0); l.trunk = l.zone.map(v => 1 - v); l.T1 = l.W.T.filter((_, i) => l.zone[l.W.T[i - i % 3]]); l.T0 = l.W.T.filter((_, i) => !l.zone[l.W.T[i - i % 3]]); }
    let bareT = body.T; if (free) { const off = new Uint8Array(body.P.length / 3); for (let i = 0; i < off.length; i++) { let a = 0; for (let q = 0; q < k8; q++) if (ARMS.test(names[body.idx[i * k8 + q]] || "")) a += body.w[i * k8 + q]; off[i] = a > 0.5 ? 1 : 0; } const l = []; for (let t = 0; t < body.T.length; t += 3) if (!off[body.T[t]] && !off[body.T[t + 1]] && !off[body.T[t + 2]]) l.push(body.T[t], body.T[t + 1], body.T[t + 2]); bareT = Uint32Array.from(l); }
    let last = at(0), FA = null, FT = null, B = null; const total = NF + ST;
    for (let f = 1; f <= total; f++) {
      const moving = f <= NF, e = Math.min(1, f / NF), M = moving ? at(e * e * (3 - 2 * e)) : last;
      if (moving) { B = R.skin(body.P, body.idx, body.w, M, k8); FA = new D.BodyField(B, body.T, 0.012 * u, (cloak ? 0.13 : 0.06) * u); FT = free ? new D.BodyField(B, bareT, 0.012 * u, 0.06 * u) : FA; } FA.clearLayers(); FT.clearLayers();
      layers.forEach((l, k) => { const c = l.c, tg = carried(l, M), n = c.n, gap = l.K === "sash" ? 0.001 * u : S.gap * u; FT.pushOut(tg, gap, l.zone); FA.pushOut(tg, gap, l.trunk); c.opts.gap = gap; const OA = !moving && l.overA || FA, OT = !moving && l.overT || FT;
        if (l.rigid) { c.x.set(tg); c.v.fill(0); }
        else {
          if (moving) for (let i = 0; i < n; i++) { const m = mul(blend(l, M, i), inverse(blend(l, last, i))), x = c.x[i * 3], y = c.x[i * 3 + 1], z = c.x[i * 3 + 2]; for (let q = 0; q < 3; q++) c.x[i * 3 + q] = m[q] * x + m[4 + q] * y + m[8 + q] * z + m[12 + q]; }
          for (let j = 0; j < SUB; j++) {
            for (let i = 0; i < n; i++) if (l.hold[i]) for (let q = 0; q < 3; q++) { c.x[i * 3 + q] += l.hold[i] * (tg[i * 3 + q] - c.x[i * 3 + q]); if (l.hold[i] > 0.1) c.v[i * 3 + q] *= 1 - l.hold[i]; }
            // (the cloak's front on the side that holds something is drawn back behind that arm while the arm goes to its place)
            if (l.cloak && back.length && f > 0.15 * NF && f < total - 12) for (let i = 0; i < n; i++) { const sd = l.W.P[i * 3] < cN[0] ? -1 : 1; if (!back.includes(sd)) continue; const X = (l.W.P[i * 3] - cN[0]) * sd, Z = l.W.P[i * 3 + 2] - cT[1]; if (X < 0.02 * u || Z < -0.02 * u || l.W.P[i * 3 + 1] > L.neck - 0.08 * u) continue;
              const g = S.pull * u / (60 * SUB) * Math.min(1, (Z + 0.02 * u) / (0.08 * u)); c.v[i * 3 + 2] -= g; c.v[i * 3] += 0.35 * g * sd; }
            c.step(1 / (60 * SUB), { gravity: [0, -9.8 * u, 0], sdf: OT, sdf2: OA, zone: l.zone, floorY: S.floor * u, steps: 1, selfHit: j === SUB - 1 });
            if (PF && f > NF * 0.8) offProp(PF, FA, c.x, c.v, j === SUB - 1 ? l.W.T : null, (l.cloak && f < total - 4 ? 0.05 : S.propGap) * u, u);
          }
          // (at the end the cloth is set clear of the skin, the layer under it and the thing held. That can leave a loose outer garment
          // sharp where it lies on a sleeve, so its folds are eased before and after, the last time held off the skin and the prop alone)
          if (f === total) { const clear = () => { if (PF) for (let a = 0; a < 3; a++) if (!offProp(PF, FA, c.x, null, l.W.T, S.propGap * u, u)) break; }; if (l.ease) l.sharp = easeFolds(c.x, l.W.T, FA, u);
            { const x = c.x.slice(); FT.exactOut(x, 0.003 * u); FA.exactOut(c.x, 0.003 * u); for (let i = 0; i < n; i++) if (!l.zone[i]) for (let q = 0; q < 3; q++) c.x[i * 3 + q] = x[i * 3 + q]; }
            facesOut(c.x, l.T0, FT, 0.0025 * u, u); facesOut(c.x, l.T1, FA, 0.0025 * u, u); if (OT !== FT) facesOut(c.x, l.T0, OT, 0.001 * u, u); if (OA !== FA) facesOut(c.x, l.T1, OA, 0.001 * u, u); clear(); if (l.ease) for (let g = 0; g < 2; g++) { easeFolds(c.x, l.W.T, FA, u, undefined, true); clear(); } }
        }
        if (k < layers.length - 1 && l.K !== "gored_cap") {
          const T = l.W.T, X = [], Y = [], sl = l.sleeve, add = (i, p) => (sl[i] ? Y : X).push(p[0], p[1], p[2]); for (let i = 0; i < n; i++) add(i, [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]]);
          for (let t = 0; t < T.length; t += 3) add(T[t], [0, 1, 2].map(q => (c.x[T[t] * 3 + q] + c.x[T[t + 1] * 3 + q] + c.x[T[t + 2] * 3 + q]) / 3)); if (FT !== FA) FT.addLayer(mantle && Y.length ? X.concat(Y) : X, 0.002 * u, 0.012 * u); FA.addLayer(X, 0.002 * u, 0.012 * u); if (Y.length) FA.addLayer(Y, 0.002 * u, 0.012 * u);
          if (cuffs && rankOf(l.q) === 2) { if (!l.furAt) { l.furAt = []; for (let i = 0; i < n; i++) { const p = [0, 1, 2].map(q => l.W.P[i * 3 + q]); if (Math.abs(p[0] - cN[0]) < 0.2 * u) continue; for (let j = 0; j < cuffs.length; j += 3) if (Math.hypot(p[0] - cuffs[j], p[1] - cuffs[j + 1], p[2] - cuffs[j + 2]) < 0.03 * u) { l.furAt.push(i); break; } } }
            const Y = [], s = [0, 0, 0, 0]; for (const i of l.furAt) if (FA.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s, FA.F)) for (const h of [0.012, 0.024]) for (let q = 0; q < 3; q++) Y.push(c.x[i * 3 + q] + s[q + 1] * h * u); if (Y.length) FA.addLayer(Y, 0.002 * u, 0.012 * u); } }
        if (!moving && (f - NF) % 5 === 1 && k < layers.length - 1 && !layers[k + 1].rigid) { const q = layers[k + 1]; if (q.T0.length) q.overT = wornField(FT); if (q.T1.length) q.overA = wornField(FA); }
      }); last = M; yield f / (total + 4);
    }
    const F = FA;
    // a stole or an apron's straps lie under a hood's cape: the cape is lifted by their thickness, from the neck down
    if (trims.some(q => q.stole || /stole|straps/i.test(q.name || ""))) for (const l of layers) if (l.K === "hood_with_cape") { const x = l.c.x, T = l.W.T, N = new Float32Array(x.length);
      for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, e = [0, 1, 2].map(q => x[b + q] - x[a + q]), f = [0, 1, 2].map(q => x[c + q] - x[a + q]), m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (const v of [a, b, c]) for (let q = 0; q < 3; q++) N[v + q] += m[q]; }
      let up = 0; for (let i = 0; i < l.c.n; i++) if (l.W.P[i * 3 + 1] < L.neck) up += N[i * 3 + 1]; const sg = up < 0 ? -1 : 1; for (let i = 0; i < l.c.n; i++) { const w = Math.max(0, Math.min(1, (L.neck + 0.04 * u - l.W.P[i * 3 + 1]) / (0.05 * u))), k = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let q = 0; q < 3; q++) x[i * 3 + q] += sg * N[i * 3 + q] / k * 0.015 * u * w; } }
    const done = new Map(); for (const l of layers) done.set(l.q, unweld(l.W, l.c.x, l.q.x.length)); yield (total + 1) / (total + 4);
    // trims go with what they are sewn on or lie on; shoes and leg wraps with the leg
    const bodyish = /tunic|robe|shift|mantle|dress/;
    // (an upright trunk: its line from the hips to the neck still points up)
    const trunk = (P => { let hy = [0, 0, 0], ny = [0, 0, 0], a = 0, b = 0; for (let i = 0; i < body.P.length; i += 3) { const y = body.P[i + 1], X = Math.abs(body.P[i] - cN[0]); if (X > 0.12 * u) continue; if (Math.abs(y - L.crotch - 0.05 * u) < 0.03 * u) { a++; for (let q = 0; q < 3; q++) hy[q] += P[i + q]; } else if (Math.abs(y - L.neck) < 0.03 * u) { b++; for (let q = 0; q < 3; q++) ny[q] += P[i + q]; } } const d = [0, 1, 2].map(q => ny[q] / b - hy[q] / a); return d[1] / Math.hypot(...d); })(B);
    for (const t of trims) { const nm = t.name || ""; let X = null, T1 = null, uv = null;
      if (t.stole && TR && trunk > 0.94 && BRK !== "stoleunder") { const n = cloths.findIndex(q => RANK[q.key] > 4.4 || q.key === "roman_cloak"), under = cloths.slice(0, n < 0 ? cloths.length : n).filter(q => rankOf(q) <= 4.4), FS = G.wornOver(D, u, { P: B, T: body.T }, under.map(q => ({ x: done.get(q), T: q.T }))), r = TR.stole(FS, FS.marks, u, t.stole); if (r && r.T.length) { X = r.x; T1 = r.T; uv = r.uv; } }
      if (!X && (rankOf(t) === 0.5 || t.onBody)) X = bindTo(R, t.x, body.P, body.T, u)(B);
      if (!X) { const on = /hood edge/i.test(nm) ? /hood/ : /cap band/i.test(nm) ? /cap$/ : /cloak/i.test(nm) ? /cloak/ : null, hs = layers.filter(l => on ? on.test(l.K) : l === layers.find(q => q.q === t.on) || !t.on && (bodyish.test(l.K) || /sash end/i.test(nm) && /sash|skirt/.test(l.K) || /strap/i.test(nm) && l.K === "apron")), use = hs.length ? hs : layers.slice(0, 1), P0 = [], P1 = [], TT = [], skip = !/cuff/i.test(nm);
        for (const l of use) { const b = P0.length / 3; for (const v of l.W.P) P0.push(v); for (const v of l.c.x) P1.push(v); const arm = Array.from({ length: l.c.n }, (_, i) => skip && armShare(l, i) > 0.3); for (let q = 0; q < l.W.T.length; q += 3) if (!(arm[l.W.T[q]] && arm[l.W.T[q + 1]] && arm[l.W.T[q + 2]])) TT.push(l.W.T[q] + b, l.W.T[q + 1] + b, l.W.T[q + 2] + b); }
        const strip = t.stole || /stole|sash end/i.test(nm); X = bindTo(R, t.x, Float32Array.from(P0), Uint32Array.from(TT), u, strip ? 0.01 * u : /strap/i.test(nm) && layers.some(l => /hood_with_cape/.test(l.K)) ? 0.0015 * u : 0)(Float32Array.from(P1)); if (strip) X = smoothStrip(t, X, F, u); }
      done.set(t, X); if (T1) { t.T1 = T1; t.uv1 = uv; } }
    yield (total + 2) / (total + 4);
    // from every side: no layer through the one over it. The hands, the feet and the head are the body's own to show
    const keep = new Uint8Array(body.P.length / 3); for (let i = 0; i < keep.length; i++) { let a = 0; for (let q = 0; q < k8; q++) if (/hand|thumb|index|middle|ring|pinky|finger|palm|foot|toe|ball|head|neck|jaw|eye/i.test(names[body.idx[i * k8 + q]] || "")) a += body.w[i * k8 + q]; keep[i] = a > 0.5 ? 1 : 0; }
    const arm = Uint8Array.from(keep, (_, i) => { let a = 0; for (let q = 0; q < k8; q++) if (/arm|elbow/i.test(names[body.idx[i * k8 + q]] || "")) a += body.w[i * k8 + q]; return a > 0.5 ? 1 : 0; });
    const PB = Float32Array.from(B), all = [{ x: PB, T: body.T, rank: -1, keep, arm }].concat(o.pieces.map(q => ({ x: done.get(q), T: q.T1 || q.T, rank: rankOf(q) })));
    const before = o.report ? throughCount(all, u) : null, mend = layUnder(all, u), after = o.report ? throughCount(all, u) : null; yield (total + 3) / (total + 4);
    const label = i => i ? o.pieces[i - 1].name || o.pieces[i - 1].key : "body", sum = l => l && l.map(s => ({ lower: label(s.lower), upper: label(s.upper), area: s.area, side: s.side, arm: s.arm }));
    const report = { back, trunk, through: { before: sum(before), after: sum(after), left: mend.left }, sharp: layers.filter(l => l.ease).map(l => ({ key: l.K, before: l.sharp, after: sharpEdges(l.c.x, l.W.T, S.fold).length })),
      prop: PF ? cloths.map(q => [q.key].concat(propCuts(PF, done.get(q), q.T, u))) : null, stretch: layers.map(l => { let n = 0; const c = l.c; for (let e = 0; e < c.L.length; e++) { const a = c.E[e * 2] * 3, b = c.E[e * 2 + 1] * 3; if (Math.hypot(c.x[a] - c.x[b], c.x[a + 1] - c.x[b + 1], c.x[a + 2] - c.x[b + 2]) > 1.5 * c.L[e]) n++; } return [l.K, n, c.L.length]; }) };
    return { P: B, shown: PB, pieces: o.pieces.map(q => ({ key: q.key, name: q.name, trim: q.trim, x: done.get(q), T: q.T1 || q.T, uv: q.uv1 || null })), report };
  }
  // a hanging strip keeps its own smoothness: the folds it crosses are not all pressed into it
  function smoothStrip(t, X, F, u) {
    const W = weld(t.x, t.T, u), n = W.P.length / 3, D0 = new Float32Array(n * 3), c0 = new Float32Array(n), nb = Array.from({ length: n }, () => new Set()); W.to.forEach((v, i) => { c0[v]++; for (let q = 0; q < 3; q++) D0[v * 3 + q] += X[i * 3 + q] - t.x[i * 3 + q]; });
    for (let v = 0; v < n; v++) for (let q = 0; q < 3; q++) D0[v * 3 + q] /= c0[v] || 1; for (let e = 0; e < W.T.length; e += 3) for (let k = 0; k < 3; k++) { nb[W.T[e + k]].add(W.T[e + (k + 1) % 3]); nb[W.T[e + (k + 1) % 3]].add(W.T[e + k]); }
    const Y = new Float32Array(n * 3), lay = () => { for (let v = 0; v < n * 3; v++) Y[v] = W.P[v] + D0[v]; if (BRK !== "stoleunder") F.pushOut(Y, 0.006 * u); for (let v = 0; v < n * 3; v++) D0[v] = Y[v] - W.P[v]; };
    for (let r = 0; r < 60; r++) { const N = Float32Array.from(D0); for (let v = 0; v < n; v++) if (nb[v].size) for (let q = 0; q < 3; q++) { let a = 0; for (const z of nb[v]) a += D0[z * 3 + q]; N[v * 3 + q] = 0.5 * D0[v * 3 + q] + 0.5 * a / nb[v].size; } D0.set(N); if (r % 15 === 14) lay(); }
    return unweld(W, Y, t.x.length);
  }
  // the body and what is worn on it so far as one shape: between two legs the way out of the body alone does not lead out of a skirt,
  // and what hangs over the skirt fell through it there (break bodyonly)
  function wornField(F) { if (BRK === "bodyonly") return F; const M = Object.create(F), H = F.F; F.F = H.slice(); F.smoothLayers(0.7); const S = F.F; F.F = H; const D = new Float32Array(F.D.length); for (let k = 0; k < D.length; k++) D[k] = F.D[k] - S[k]; M.D = D; M.F = new Float32Array(D.length); return M; }
  function hang(o) { const g = hanging(o); let r = g.next(); while (!r.done) { if (o.progress) o.progress(r.value); r = g.next(); } return r.value; }

  const api = { hang, hanging, pathOf, trs, mul, inverse, easeFolds, sharpEdges, weld, look, sides, layUnder, throughCount, propField, offProp, propCuts, wornField, rankOf, RANK, SET };
  api.source = "(" + poseCoreSource.toString() + ")(self);";
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PoseCore = api;
})(typeof self !== "undefined" ? self : this);
