// Body coverage: where can the body be seen through this piece? Plain JS, no three.js; runs in a page or under node.
// coverMap(body, piece, opts) -> { S (sample points), N, covered, dist, gap, blobs }
(function (root) {
  "use strict";
  const BREAK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || (root && root.DRAPE_BREAK) || "";
  function vnormals(P, T) {
    const N = new Float32Array(P.length);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) { N[i] += nx; N[i + 1] += ny; N[i + 2] += nz; }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return N;
  }
  // a uniform grid of triangles from several meshes; each triangle knows its mesh (tag)
  function Grid(meshes, cell) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const m of meshes) for (let i = 0; i < m.P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], m.P[i + k]); mx[k] = Math.max(mx[k], m.P[i + k]); }
    for (let k = 0; k < 3; k++) { mn[k] -= cell; mx[k] += cell; }
    const nx = Math.ceil((mx[0] - mn[0]) / cell), ny = Math.ceil((mx[1] - mn[1]) / cell), nz = Math.ceil((mx[2] - mn[2]) / cell);
    let n = 0; for (const m of meshes) n += m.T.length / 3;
    const tri = new Float32Array(n * 9), tag = new Uint8Array(n); let q = 0;
    const lists = new Map();
    meshes.forEach((m, mi) => {
      for (let t = 0; t < m.T.length; t += 3, q++) {
        let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const x = m.P[m.T[t + v] * 3 + k]; tri[q * 9 + v * 3 + k] = x; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }
        tag[q] = mi;
        const i0 = Math.floor((lo[0] - mn[0]) / cell), i1 = Math.floor((hi[0] - mn[0]) / cell), j0 = Math.floor((lo[1] - mn[1]) / cell), j1 = Math.floor((hi[1] - mn[1]) / cell), k0 = Math.floor((lo[2] - mn[2]) / cell), k1 = Math.floor((hi[2] - mn[2]) / cell);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) { const key = (i * ny + j) * nz + k; let l = lists.get(key); if (!l) lists.set(key, l = []); l.push(q); }
      }
    });
    const stamp = new Int32Array(n).fill(-1); let ray = 0;
    // first hit along o + s*d for s in (0, far]; returns [s, tag] or null
    function cast(ox, oy, oz, dx, dy, dz, far) {
      ray++;
      let best = far, btag = -1;
      let i = Math.floor((ox - mn[0]) / cell), j = Math.floor((oy - mn[1]) / cell), k = Math.floor((oz - mn[2]) / cell);
      const si = dx > 0 ? 1 : -1, sj = dy > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
      const tdx = Math.abs(cell / (dx || 1e-12)), tdy = Math.abs(cell / (dy || 1e-12)), tdz = Math.abs(cell / (dz || 1e-12));
      let tx = ((dx > 0 ? (i + 1) : i) * cell + mn[0] - ox) / (dx || 1e-12), ty = ((dy > 0 ? (j + 1) : j) * cell + mn[1] - oy) / (dy || 1e-12), tz = ((dz > 0 ? (k + 1) : k) * cell + mn[2] - oz) / (dz || 1e-12);
      if (!(tx >= 0)) tx = Infinity; if (!(ty >= 0)) ty = Infinity; if (!(tz >= 0)) tz = Infinity;
      let s0 = 0;
      while (s0 <= best && i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) {
        const l = lists.get((i * ny + j) * nz + k);
        if (l) for (const q of l) {
          if (stamp[q] === ray) continue; stamp[q] = ray;
          const b = q * 9;
          const e1x = tri[b + 3] - tri[b], e1y = tri[b + 4] - tri[b + 1], e1z = tri[b + 5] - tri[b + 2], e2x = tri[b + 6] - tri[b], e2y = tri[b + 7] - tri[b + 1], e2z = tri[b + 8] - tri[b + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-14) continue;
          const inv = 1 / det, sx = ox - tri[b], sy = oy - tri[b + 1], sz = oz - tri[b + 2], u = (sx * px + sy * py + sz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (s > 1e-5 && s < best) { best = s; btag = tag[q]; }
        }
        if (tx < ty && tx < tz) { s0 = tx; tx += tdx; i += si; } else if (ty < tz) { s0 = ty; ty += tdy; j += sj; } else { s0 = tz; tz += tdz; k += sk; }
      }
      return btag < 0 ? null : [best, btag];
    }
    // every hit along o + s*d for s in (0, far], nearest first: [[s, tag, triangle], ...] (triangle counts across meshes)
    function castAll(ox, oy, oz, dx, dy, dz, far) {
      ray++; const out = [];
      let i = Math.floor((ox - mn[0]) / cell), j = Math.floor((oy - mn[1]) / cell), k = Math.floor((oz - mn[2]) / cell);
      const si = dx > 0 ? 1 : -1, sj = dy > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
      const tdx = Math.abs(cell / (dx || 1e-12)), tdy = Math.abs(cell / (dy || 1e-12)), tdz = Math.abs(cell / (dz || 1e-12));
      let tx = ((dx > 0 ? (i + 1) : i) * cell + mn[0] - ox) / (dx || 1e-12), ty = ((dy > 0 ? (j + 1) : j) * cell + mn[1] - oy) / (dy || 1e-12), tz = ((dz > 0 ? (k + 1) : k) * cell + mn[2] - oz) / (dz || 1e-12);
      if (!(tx >= 0)) tx = Infinity; if (!(ty >= 0)) ty = Infinity; if (!(tz >= 0)) tz = Infinity;
      let s0 = 0;
      while (s0 <= far && i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) {
        const l = lists.get((i * ny + j) * nz + k);
        if (l) for (const q of l) {
          if (stamp[q] === ray) continue; stamp[q] = ray;
          const b = q * 9;
          const e1x = tri[b + 3] - tri[b], e1y = tri[b + 4] - tri[b + 1], e1z = tri[b + 5] - tri[b + 2], e2x = tri[b + 6] - tri[b], e2y = tri[b + 7] - tri[b + 1], e2z = tri[b + 8] - tri[b + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-14) continue;
          const inv = 1 / det, sx = ox - tri[b], sy = oy - tri[b + 1], sz = oz - tri[b + 2], u = (sx * px + sy * py + sz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (s > 1e-5 && s <= far) out.push([s, tag[q], q, u, v]);
        }
        if (tx < ty && tx < tz) { s0 = tx; tx += tdx; i += si; } else if (ty < tz) { s0 = ty; ty += tdy; j += sj; } else { s0 = tz; tz += tdz; k += sk; }
      }
      return out.sort((a, b) => a[0] - b[0]);
    }
    return { cast, castAll };
  }
  // body samples: every point plus every face centre; neighbours along the body; area each stands for
  function samples(body) {
    // points at one place (split for texture seams or a face-by-face file) are one point, or the body's net breaks
    const P0 = body.P, T0 = body.T, key = new Map(), remap = new Int32Array(P0.length / 3), keep = [];
    let mn = Infinity, mx = -Infinity; for (let i = 0; i < P0.length; i++) { mn = Math.min(mn, P0[i]); mx = Math.max(mx, P0[i]); }
    const q = 1e-5 * Math.max(1e-9, mx - mn);
    for (let i = 0; i < remap.length; i++) { const k = Math.round(P0[i * 3] / q) + "," + Math.round(P0[i * 3 + 1] / q) + "," + Math.round(P0[i * 3 + 2] / q); let j = BREAK === "coverweld" ? undefined : key.get(k); if (j === undefined) { j = keep.length; key.set(k, j); keep.push(i); } remap[i] = j; }
    const P = new Float32Array(keep.length * 3); keep.forEach((i, j) => { P[j * 3] = P0[i * 3]; P[j * 3 + 1] = P0[i * 3 + 1]; P[j * 3 + 2] = P0[i * 3 + 2]; });
    const Tl = []; for (let t = 0; t < T0.length; t += 3) { const a = remap[T0[t]], b = remap[T0[t + 1]], c = remap[T0[t + 2]]; if (a !== b && b !== c && c !== a) Tl.push(a, b, c); }
    const T = new Uint32Array(Tl), nv = P.length / 3, nf = T.length / 3, N0 = vnormals(P, T);
    const S = new Float32Array((nv + nf) * 3), N = new Float32Array((nv + nf) * 3), A = new Float32Array(nv + nf);
    S.set(P); N.set(N0);
    const nb = Array.from({ length: nv + nf }, () => []);
    const link = (a, b) => { const d = Math.hypot(S[a * 3] - S[b * 3], S[a * 3 + 1] - S[b * 3 + 1], S[a * 3 + 2] - S[b * 3 + 2]); nb[a].push(b, d); nb[b].push(a, d); };
    for (let f = 0; f < nf; f++) {
      const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2], s = nv + f;
      for (let k = 0; k < 3; k++) { S[s * 3 + k] = (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3; N[s * 3 + k] = N0[a * 3 + k] + N0[b * 3 + k] + N0[c * 3 + k]; }
      const l = Math.hypot(N[s * 3], N[s * 3 + 1], N[s * 3 + 2]) || 1; for (let k = 0; k < 3; k++) N[s * 3 + k] /= l;
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      A[s] += ar / 2; A[a] += ar / 6; A[b] += ar / 6; A[c] += ar / 6;
      link(s, a); link(s, b); link(s, c);
      if (a < b) link(a, b); if (b < c) link(b, c); if (c < a) link(c, a);   // each shared edge once from its lower end (soup edges twice: harmless)
    }
    // the usual step between neighbouring samples (the grid the grow and shrink below move on)
    const st = []; for (let i = 0; i < nb.length; i += 97) for (let k = 1; k < nb[i].length; k += 2) st.push(nb[i][k]);
    st.sort((a, b) => a - b); const step = st.length ? st[st.length >> 1] : 0.01;
    // separate parts that touch (a head set on a neck, a hand on a wrist) are joined where their points come close
    if (BREAK !== "coverjoin") {
      const comp = new Int32Array(nv).fill(-1); let nc = 0;
      for (let s0 = 0; s0 < nv; s0++) { if (comp[s0] >= 0) continue; const q = [s0]; comp[s0] = nc;
        for (let t = 0; t < q.length; t++) { const L = nb[q[t]]; for (let k = 0; k < L.length; k += 2) { let j = L[k]; if (j >= nv) { const f = j - nv; for (const v of [T[f * 3], T[f * 3 + 1], T[f * 3 + 2]]) if (comp[v] < 0) { comp[v] = nc; q.push(v); } } else if (comp[j] < 0) { comp[j] = nc; q.push(j); } } }
        nc++; }
      if (nc > 1) {
        const r = 1.5 * step, cell = new Map(), ck = (x, y, z) => Math.floor(x / r) + "," + Math.floor(y / r) + "," + Math.floor(z / r);
        for (let i = 0; i < nv; i++) { const k = ck(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]); let l = cell.get(k); if (!l) cell.set(k, l = []); l.push(i); }
        for (let i = 0; i < nv; i++) { const cx = Math.floor(S[i * 3] / r), cy = Math.floor(S[i * 3 + 1] / r), cz = Math.floor(S[i * 3 + 2] / r);
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = cell.get((cx + a) + "," + (cy + b) + "," + (cz + c)); if (l) for (const j of l) if (j > i && comp[j] !== comp[i]) { const d = Math.hypot(S[i * 3] - S[j * 3], S[i * 3 + 1] - S[j * 3 + 1], S[i * 3 + 2] - S[j * 3 + 2]); if (d < r) { nb[i].push(j, d); nb[j].push(i, d); } } } }
      }
    }
    return { S, N, A, nb, nv, step, T };
  }
  // shortest distance along the body from every sample in `from` (Dijkstra, binary heap), up to cutoff
  function spread(nb, from, cutoff) {
    const n = nb.length, d = new Float64Array(n).fill(Infinity), h = [];   // 64-bit: a 32-bit store rounds down and the heap then drops the entry as stale
    const push = (i, x) => { h.push([x, i]); let c = h.length - 1; while (c) { const p = (c - 1) >> 1; if (h[p][0] <= h[c][0]) break; [h[p], h[c]] = [h[c], h[p]]; c = p; } };
    const pop = () => { const t = h[0], e = h.pop(); if (h.length) { h[0] = e; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === c) break; [h[m], h[c]] = [h[c], h[m]]; c = m; } } return t; };
    for (const i of from) { d[i] = 0; push(i, 0); }
    while (h.length) { const [x, i] = pop(); if (x > d[i] || x > cutoff) continue; const L = nb[i]; for (let k = 0; k < L.length; k += 2) { const y = x + L[k + 1]; if (y < d[L[k]] && y <= cutoff) { d[L[k]] = y; push(L[k], y); } } }
    return d;
  }
  function coverMap(body, piece, opts) {
    opts = opts || {};
    const far = opts.far || 0.15, gapR = opts.gapWidth === undefined ? 0.03 : opts.gapWidth / 2, tilt = opts.tilt || 0.27;
    const sm = opts.samples || samples(body), { S, N, A, nb } = sm, n = A.length;
    // opts.also: the other garments being worn; they cover the body too, so a band cut out between a top and a skirt
    // made as two pieces is a hole closed in by the two of them, not an opening of each
    const grid = opts.grid || Grid([body, piece].concat(BREAK === "coveralso" ? [] : opts.also || []), opts.cell || 0.03);
    const covered = new Int8Array(n), dist = new Float32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      const ox = S[i * 3] + nx * 0.002, oy = S[i * 3 + 1] + ny * 0.002, oz = S[i * 3 + 2] + nz * 0.002;
      // two directions across the normal, for the tilted rays
      let ax = Math.abs(nx) < 0.9 ? 1 : 0, ay = ax ? 0 : 1, az = 0;
      let ux = ny * az - nz * ay, uy = nz * ax - nx * az, uz = nx * ay - ny * ax; const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
      const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
      let hits = 0, rays = 0, blocked = 0, dmin = Infinity;
      const dirs = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [a, b] of dirs) {
        let dx = nx + tilt * (a * ux + b * vx), dy = ny + tilt * (a * uy + b * vy), dz = nz + tilt * (a * uz + b * vz); const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
        const h = grid.cast(ox, oy, oz, dx, dy, dz, far); rays++;
        if (!h) continue;
        if (h[1] === 0) { blocked++; continue; }   // the body is in the way (arm against side, between the legs)
        hits++; dmin = Math.min(dmin, h[0]);
      }
      if (blocked * 2 > rays) covered[i] = -1;
      else if (hits * 2 > rays - blocked) { covered[i] = 1; dist[i] = dmin; }
      else covered[i] = 0;
    }
    return finish(sm, covered, dist, body, gapR, opts);
  }
  // group exposed body into blobs: holes (closed in), gaps (narrow strips that run into an opening), openings
  function finish(sm, covered, dist, body, gapR, opts) {
    const { S, A, nb } = sm, n = A.length;
    // the body's ends (head top, hands, feet) are never cloth's job
    let ymin = Infinity, ymax = -Infinity, xmax = 0;
    for (let i = 0; i < n; i++) { ymin = Math.min(ymin, S[i * 3 + 1]); ymax = Math.max(ymax, S[i * 3 + 1]); xmax = Math.max(xmax, Math.abs(S[i * 3])); }
    const H = ymax - ymin, end = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const y = S[i * 3 + 1] - ymin; if (y > H * 0.93 || y < H * 0.03 || (xmax > 0.3 * H && Math.abs(S[i * 3]) > xmax * 0.9)) end[i] = 1; }   // hands only when the arms reach out
    const cov = i => covered[i] !== 0;   // blocked counts as covered
    // close the cover by gapR: grow it, then shrink it; what became covered is a narrow gap
    let gap = new Uint8Array(n);
    if (gapR > 0 && BREAK !== "covergap") {
      const c0 = []; for (let i = 0; i < n; i++) if (cov(i)) c0.push(i);
      const dg = spread(nb, c0, gapR * 1.01);
      const out = []; for (let i = 0; i < n; i++) if (!(dg[i] <= gapR)) out.push(i);
      // shrink back two sample steps further than it grew: the shrink starts from the first samples past the grow, up
      // to a step beyond it, so an equal shrink would leave a sliver along every straight edge
      const back = gapR + 2 * (sm.step || 0.01), de = spread(nb, out, back * 1.01);
      for (let i = 0; i < n; i++) if (!cov(i) && dg[i] <= gapR && !(de[i] <= back) && !end[i]) gap[i] = 1;
    }
    // Flood the exposed body. A region that never reaches the body's ends (head top, hands, feet) is a hole, all of it,
    // narrow or not. A region that does is an opening, but the narrow strips in it (gaps) part it: a wide band closed
    // in by cloth and by gaps is a hole too (a belt band that runs into the front opening through a slit), and the
    // gaps themselves are listed as gaps
    const reg = new Int32Array(n).fill(-1), regEnd = [];
    for (let s = 0; s < n; s++) { if (covered[s] === 1 || reg[s] >= 0) continue; const ids = [s]; reg[s] = regEnd.length; let te = false;
      // the region goes on through spots the body hides (under the chin, between the legs): only cloth walls it in
      for (let q = 0; q < ids.length; q++) { const i = ids[q]; if (end[i]) te = true; const L = nb[i]; for (let k = 0; k < L.length; k += 2) { const j = L[k]; if (reg[j] < 0 && covered[j] !== 1) { reg[j] = regEnd.length; ids.push(j); } } }
      regEnd.push(te); }
    const lab = new Int32Array(n).fill(-1), blobs = [];
    for (let s = 0; s < n; s++) {
      if (cov(s) || lab[s] >= 0) continue;
      // the flood goes on through spots the body hides (blocked), but only exposed spots are listed and counted
      const g = gap[s], fl = [s], ids = []; lab[s] = blobs.length; let area = 0, cx = 0, cy = 0, cz = 0, te = false, byCloth = 0, byGap = 0;
      for (let q = 0; q < fl.length; q++) {
        const i = fl[q]; if (end[i]) te = true;
        if (covered[i] === 0) { ids.push(i); area += A[i]; cx += S[i * 3] * A[i]; cy += S[i * 3 + 1] * A[i]; cz += S[i * 3 + 2] * A[i]; }
        const L = nb[i]; for (let k = 0; k < L.length; k += 2) { const j = L[k]; if (lab[j] >= 0) continue;
          if (covered[j] === 1 || covered[j] === 2) byCloth++; else if (covered[j] === -1 ? g : gap[j] !== g) byGap++; else { lab[j] = blobs.length; fl.push(j); } }
      }
      if (!area) continue;
      // parted from the opening only by gaps along a small part of its edge (a slit), not ringed by them
      const walled = !te && byGap < 0.3 * (byCloth + byGap) && BREAK !== "coverbarrier";
      const kind = !regEnd[reg[s]] ? "hole" : g ? "gap" : walled ? "hole" : "opening";
      blobs.push({ kind, ids, area, centre: [cx / area, cy / area, cz / area] });
    }
    // blobs a little apart along the body (one strap cut broken by a scrap of cloth) are one place to close
    const mergeR = opts.mergeR === undefined ? 0.02 : opts.mergeR, seeds = [];
    blobs.forEach(b => { if (b.kind !== "opening") for (const i of b.ids) seeds.push(i); });
    const dm = BREAK === "covermerge" ? null : spread(nb, seeds, mergeR * 1.01), grp = new Int32Array(n).fill(-1), places = [];
    for (const b of blobs) {
      if (b.kind === "opening") continue;
      const s0 = b.ids[0];
      if (grp[s0] < 0) {   // flood the grown region from this blob
        const q = [s0]; grp[s0] = places.length;
        for (let t = 0; t < q.length; t++) { const L = nb[q[t]]; for (let k = 0; k < L.length; k += 2) { const j = L[k]; if (grp[j] < 0 && dm && dm[j] <= mergeR && lab[j] !== -2) { grp[j] = places.length; q.push(j); } } }
        places.push({ kind: "gap", ids: [], area: 0, centre: [0, 0, 0], blobs: 0 });
      }
      const pl = places[grp[s0]]; pl.blobs++; if (b.area > (pl.big || 0)) { pl.big = b.area; pl.kind = b.kind; }   // named after its biggest part
      for (const i of b.ids) pl.ids.push(i); for (let k = 0; k < 3; k++) pl.centre[k] += b.centre[k] * b.area; pl.area += b.area;
    }
    const minArea = opts.minArea === undefined ? 2e-4 : opts.minArea;   // 2 cm2
    for (const pl of places) { for (let k = 0; k < 3; k++) pl.centre[k] /= pl.area; pl.show = pl.area >= minArea; }
    places.sort((a, b) => b.area - a.area);
    for (const b of blobs) b.show = b.kind !== "opening" && b.area >= minArea;
    return { S, A, covered, dist, gap, lab, blobs, places, nSamples: n };
  }
  // ---------- closing a hole: cloth grown out from the body, tucked under the cut edge ----------
  // sm: samples(body); r: coverMap result; ids: the hole's samples. The patch covers the hole and reaches `tuck` further
  // along the body under the garment; there it sits `under` below the garment's own surface (so the cut edge lies on
  // top of it and a little slip never opens a gap), and across the hole its height is smoothed in from that edge.
  // Faces face out from the body. Returns { P, T, UV2 (a flat layout in metres), area } or null.
  function patchShape(sm, r, ids, opts) {
    opts = opts || {};
    const { S, N, nb, nv, step } = sm, T = sm.T, n = sm.A.length;
    const tuck = Math.max(opts.tuck || 0.012, 1.6 * step), under = opts.under === undefined ? 0.0015 : opts.under;
    const dt = spread(nb, ids, tuck * 1.01), inR = new Uint8Array(n), hole = new Uint8Array(n);
    for (const i of ids) hole[i] = 1;
    for (let i = 0; i < n; i++) if (dt[i] <= tuck) inR[i] = 1;
    // body faces wholly in the region (by their corners)
    const F = []; for (let t = 0; t < T.length; t += 3) if (inR[T[t]] && inR[T[t + 1]] && inR[T[t + 2]]) F.push(T[t], T[t + 1], T[t + 2]);
    if (!F.length) return null;
    const used = new Map(); for (const v of F) if (!used.has(v)) used.set(v, used.size);
    const vs = [...used.keys()], m = vs.length, h = new Float64Array(m), fixed = new Uint8Array(m);
    // the garment's height above the body where it covers (the tuck): just under it
    let hs = 0, hn = 0;
    vs.forEach((v, k) => { if (!hole[v] && r.covered[v] === 1 && r.dist[v] >= 0) { h[k] = Math.max(0.001, r.dist[v] + 0.002 - under); fixed[k] = 1; hs += h[k]; hn++; } });
    const h0 = hn ? hs / hn : (opts.standoff || 0.01);
    vs.forEach((v, k) => { if (!fixed[k]) h[k] = h0; });
    // across the hole: each height the mean of its neighbours', many rounds (the flattest fill between the edges)
    const vn = vs.map(v => { const L = nb[v], out = []; for (let k = 0; k < L.length; k += 2) { const j = L[k]; if (j < nv && used.has(j)) out.push(used.get(j)); } return out; });
    if (BREAK !== "patchheight") for (let it = 0; it < 300; it++) for (let k = 0; k < m; k++) { if (fixed[k] || !vn[k].length) continue; let s = 0; for (const j of vn[k]) s += h[j]; h[k] = s / vn[k].length; }
    const P = new Float32Array(m * 3);
    vs.forEach((v, k) => { for (let c = 0; c < 3; c++) P[k * 3 + c] = S[v * 3 + c] + N[v * 3 + c] * h[k]; });
    // faces out from the body
    const TT = new Uint32Array(F.length);
    for (let t = 0; t < F.length; t += 3) {
      let a = used.get(F[t]), b = used.get(F[t + 1]), c = used.get(F[t + 2]);
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, v = F[t];
      if (nx * N[v * 3] + ny * N[v * 3 + 1] + nz * N[v * 3 + 2] < 0 && BREAK !== "patchface") { const q = b; b = c; c = q; }
      TT[t] = a; TT[t + 1] = b; TT[t + 2] = c;
    }
    // a flat layout for its picture: round the body's up line when it wraps round (a band), else flat on its own plane
    let cx = 0, cz = 0, ny0 = 0, nxs = 0, nzs = 0; for (let k = 0; k < m; k++) { cx += P[k * 3]; cz += P[k * 3 + 2]; }
    cx /= m; cz /= m;
    let amin = Infinity, amax = -Infinity, rs = 0; const ang = new Float64Array(m);
    for (let k = 0; k < m; k++) { ang[k] = Math.atan2(P[k * 3] - cx, P[k * 3 + 2] - cz); rs += Math.hypot(P[k * 3] - cx, P[k * 3 + 2] - cz); }
    // the widest empty arc of angles tells whether it wraps right round
    const sorted = Array.from(ang).sort((a, b) => a - b); let gapA = sorted[0] + 2 * Math.PI - sorted[m - 1], gapAt = sorted[m - 1];
    for (let k = 1; k < m; k++) if (sorted[k] - sorted[k - 1] > gapA) { gapA = sorted[k] - sorted[k - 1]; gapAt = sorted[k - 1]; }
    const UV2 = new Float32Array(m * 2), R = rs / m;
    if (2 * Math.PI - gapA > 2.6) {   // spans more than ~150 degrees round: unroll round the up line, cut at the empty arc
      for (let k = 0; k < m; k++) { let a = ang[k] - gapAt; while (a <= 0) a += 2 * Math.PI; while (a > 2 * Math.PI) a -= 2 * Math.PI; UV2[k * 2] = a * R; UV2[k * 2 + 1] = P[k * 3 + 1]; }
    } else {
      let nx = 0, nyy = 0, nz = 0; vs.forEach(v => { nx += N[v * 3]; nyy += N[v * 3 + 1]; nz += N[v * 3 + 2]; }); const l = Math.hypot(nx, nyy, nz) || 1; nx /= l; nyy /= l; nz /= l;
      // side directions on that plane, with "up" kept up where it can be
      let ux = 0, uy = 1, uz = 0; const d = ux * nx + uy * nyy + uz * nz; ux -= d * nx; uy -= d * nyy; uz -= d * nz; let ul = Math.hypot(ux, uy, uz);
      if (ul < 0.3) { ux = 1; uy = 0; uz = 0; const d2 = nx; ux -= d2 * nx; uy -= d2 * nyy; uz -= d2 * nz; ul = Math.hypot(ux, uy, uz); }
      ux /= ul; uy /= ul; uz /= ul; const sx = uy * nz - uz * nyy, sy = uz * nx - ux * nz, sz = ux * nyy - uy * nx;
      for (let k = 0; k < m; k++) { UV2[k * 2] = P[k * 3] * sx + P[k * 3 + 1] * sy + P[k * 3 + 2] * sz; UV2[k * 2 + 1] = P[k * 3] * ux + P[k * 3 + 1] * uy + P[k * 3 + 2] * uz; }
    }
    return { P, T: TT, UV2, bodyIds: vs, height: h, tuckFixed: fixed };
  }

  // ---------- one layer: a garment remade as one sheet over the body ----------
  // From every body point a ray goes straight out; the garment's outermost surface along it (before the ray meets the
  // body again) is where the new sheet goes. Hits that jump far from their neighbours' (a tassel in front, a stray
  // inner wall) give way to the hit that agrees with them. Points that land on the same spot are one point; body
  // faces whose three points all found the garment become the sheet's faces, facing out. Each corner keeps where on
  // the garment it landed (triangle, u, v), so its picture can be read straight off the garment.
  // sm: samples(body); piece: { P, T } as shown now. Returns { P, T, hitTri, hitU, hitV, n, kept, dropped } or null.
  // the body near the piece, each face split until its edges are about `fine` long (rays every few mm, not every few cm)
  function fineBody(sm, piece, far, fine) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < piece.P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], piece.P[i + k]); mx[k] = Math.max(mx[k], piece.P[i + k]); }
    const S0 = sm.S, N0 = sm.N, T0 = sm.T, near = i => S0[i * 3] > mn[0] - far && S0[i * 3] < mx[0] + far && S0[i * 3 + 1] > mn[1] - far && S0[i * 3 + 1] < mx[1] + far && S0[i * 3 + 2] > mn[2] - far && S0[i * 3 + 2] < mx[2] + far;
    const S = [], N = [], map = new Map(); let T = [];
    const add = i => { let j = map.get(i); if (j === undefined) { j = S.length / 3; map.set(i, j); S.push(S0[i * 3], S0[i * 3 + 1], S0[i * 3 + 2]); N.push(N0[i * 3], N0[i * 3 + 1], N0[i * 3 + 2]); } return j; };
    for (let t = 0; t < T0.length; t += 3) if (near(T0[t]) || near(T0[t + 1]) || near(T0[t + 2])) T.push(add(T0[t]), add(T0[t + 1]), add(T0[t + 2]));
    for (let lv = 0; lv < 4; lv++) {
      let long = 0; for (let t = 0; t < T.length; t += 3) { const a = T[t], b = T[t + 1]; long = Math.max(long, Math.hypot(S[a * 3] - S[b * 3], S[a * 3 + 1] - S[b * 3 + 1], S[a * 3 + 2] - S[b * 3 + 2])); }
      if (long < 1.5 * fine) break;
      const mid = new Map(), T2 = [];
      const mp = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(k); if (m === undefined) { m = S.length / 3;
        let nx = N[a * 3] + N[b * 3], ny = N[a * 3 + 1] + N[b * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2]; const l = Math.hypot(nx, ny, nz) || 1;
        S.push((S[a * 3] + S[b * 3]) / 2, (S[a * 3 + 1] + S[b * 3 + 1]) / 2, (S[a * 3 + 2] + S[b * 3 + 2]) / 2); N.push(nx / l, ny / l, nz / l); mid.set(k, m); } return m; };
      for (let t = 0; t < T.length; t += 3) { const a = T[t], b = T[t + 1], c = T[t + 2], ab = mp(a, b), bc = mp(b, c), ca = mp(c, a); T2.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
      T = T2;
    }
    return { S: new Float32Array(S), N: new Float32Array(N), T: new Uint32Array(T) };
  }
  function oneLayer(sm0, body, piece, opts) {
    opts = opts || {};
    const far = opts.far || 0.12, sm = BREAK === "onelayerfine" ? { S: sm0.S, N: sm0.N, T: sm0.T } : fineBody(sm0, piece, far, opts.fine || 0.006);
    const S = sm.S, N = sm.N, T = sm.T, nv = S.length / 3;
    const nb = Array.from({ length: nv }, () => []); for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3]; nb[a].push(b, 0); nb[b].push(a, 0); }
    let es = 0, en = 0; for (let t = 0; t < T.length; t += 30) { const a = T[t], b = T[t + 1]; es += Math.hypot(S[a * 3] - S[b * 3], S[a * 3 + 1] - S[b * 3 + 1], S[a * 3 + 2] - S[b * 3 + 2]); en++; }
    const step = en ? es / en : 0.01, tol = opts.tol || Math.max(0.012, 2 * step), inside = opts.inside || 0.008;
    const grid = opts.grid || Grid([body, piece], opts.cell || 0.03), nBodyTri = body.T.length / 3;
    const cand = new Array(nv);
    for (let i = 0; i < nv; i++) {
      // from a little inside the skin, so cloth worn tight (or dipping just into the skin) is found too; the ray's own
      // way out through the skin is not "the body in the way"
      const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], o = BREAK === "onelayerinside" ? 0.002 : -inside;
      const hs = grid.castAll(S[i * 3] + nx * o, S[i * 3 + 1] + ny * o, S[i * 3 + 2] + nz * o, nx, ny, nz, far), c = [];
      for (const h of hs) { if (h[1] === 0) { if (h[0] < -o + 0.004) continue; break; } c.push(h); }
      cand[i] = c;
    }
    // first guess: the outermost; then each takes, of its own hits, the outermost that agrees with its neighbours
    const pick = new Int32Array(nv).fill(-1), hgt = new Float32Array(nv);
    for (let i = 0; i < nv; i++) if (cand[i].length) { pick[i] = cand[i].length - 1; hgt[i] = cand[i][pick[i]][0]; }
    const nbrs = i => { const L = nb[i], out = []; for (let k = 0; k < L.length; k += 2) if (L[k] < nv && pick[L[k]] >= 0) out.push(hgt[L[k]]); return out; };
    if (BREAK !== "onelayeragree") for (let it = 0; it < 4; it++) {
      const want = new Float32Array(nv);
      for (let i = 0; i < nv; i++) { if (pick[i] < 0) continue; const h = nbrs(i); if (h.length < 2) { want[i] = hgt[i]; continue; } h.sort((a, b) => a - b); want[i] = h[h.length >> 1]; }
      for (let i = 0; i < nv; i++) { const c = cand[i]; if (pick[i] < 0) continue; let best = -1;
        for (let k = c.length - 1; k >= 0; k--) if (Math.abs(c[k][0] - want[i]) < tol) { best = k; break; }
        if (best < 0) { let bd = Infinity; for (let k = 0; k < c.length; k++) { const d = Math.abs(c[k][0] - want[i]); if (d < bd) { bd = d; best = k; } } }
        pick[i] = best; hgt[i] = c[best][0]; }
    }
    // a point whose height still disagrees with nearly all its neighbours is dropped (a lone strand)
    for (let i = 0; i < nv; i++) { if (pick[i] < 0) continue; const h = nbrs(i); if (h.length >= 3 && h.filter(x => Math.abs(x - hgt[i]) < tol).length === 0) pick[i] = -1; }
    // a fringe (tassels, strands): found points and missed ones alternate closely there. The sheet leaves that band out
    // and the garment's own triangles there are kept as they are (24 Nov 23:00: "hitting one layer is what
    // destroys the tassels")
    const fringe = new Uint8Array(nv); let nFringe = 0;
    if (BREAK !== "onelayerfringe" && !opts.noFringe) {
      const hit0 = new Uint8Array(nv); for (let i = 0; i < nv; i++) hit0[i] = cand[i].length ? 1 : 0;
      const ring2 = i => { const set = new Set([i]); for (const a of [i]) { const L = nb[a]; for (let k = 0; k < L.length; k += 2) set.add(L[k]); } for (const a of [...set]) { const L = nb[a]; for (let k = 0; k < L.length; k += 2) set.add(L[k]); } return set; };
      const score = new Float32Array(nv);
      for (let i = 0; i < nv; i++) { const W = ring2(i); let H = 0, M = 0, B = 0; for (const a of W) { if (hit0[a]) H++; else M++; const L = nb[a]; for (let k = 0; k < L.length; k += 2) { const b = L[k]; if (b > a && W.has(b) && hit0[a] !== hit0[b]) B++; } }
        if (H >= 4 && M >= 4) score[i] = B / Math.sqrt(H * M); }   // a straight edge scores under 1; strands every step or two, 2 and up
      if (opts.debug) { const h = {}; for (let i = 0; i < nv; i++) if (score[i] > 0) { const k = Math.floor(score[i] * 4) / 4; h[k] = (h[k] || 0) + 1; } opts.debug.hist = h; }
      for (let i = 0; i < nv; i++) if (score[i] > (opts.fringeScore || 2.4)) fringe[i] = 1;
      // a lone spot is not a fringe: a fringe runs along an edge (at least a few such points joined)
      const seenF = new Uint8Array(nv); for (let i0 = 0; i0 < nv; i0++) { if (!fringe[i0] || seenF[i0]) continue; const q = [i0]; seenF[i0] = 1; for (let t = 0; t < q.length; t++) { for (const b of ring2(q[t])) if (fringe[b] && !seenF[b]) { seenF[b] = 1; q.push(b); } }
        if (q.length < (opts.fringeMin || 12)) for (const i of q) fringe[i] = 0; }
      // widened by a ring, so the band's edge does not leave strands half in the sheet
      for (let w = 0; w < (opts.fringeGrow || 3); w++) { const f2 = fringe.slice(); for (let i = 0; i < nv; i++) if (f2[i]) { const L = nb[i]; for (let k = 0; k < L.length; k += 2) fringe[L[k]] = 1; } }
      for (let i = 0; i < nv; i++) if (fringe[i]) { nFringe++; } }
    // where each point lands: its own hit, or (closing a pinhole) the nearest found point's
    const has = new Uint8Array(nv), src = new Int32Array(nv).fill(-1); for (let i = 0; i < nv; i++) if (pick[i] >= 0) { has[i] = 1; src[i] = i; hgt[i] = cand[i][pick[i]][0]; }
    // pinholes: a few missed points closed in all round by found ones (a ray slipping through a seam or a crease) are
    // filled from round them; a hole wider than about 1.5 cm is the garment's own and stays open
    let pinholes = 0;
    if (BREAK !== "onelayerpinhole") { const seen = new Uint8Array(nv), maxN = Math.max(3, Math.round(Math.PI * Math.pow((opts.pinhole || 0.015) / 2 / step, 2) * 2));
      for (let i0 = 0; i0 < nv; i0++) { if (has[i0] || seen[i0]) continue; const q = [i0]; seen[i0] = 1; let open = false;
        for (let t = 0; t < q.length; t++) { const L = nb[q[t]]; if (L.length < 8) open = true; for (let k = 0; k < L.length; k += 2) { const j = L[k]; if (!has[j] && !seen[j]) { seen[j] = 1; q.push(j); } } if (q.length > maxN) { open = true; } }
        if (open || q.length > maxN) continue;
        for (let it = 0; it < 30; it++) for (const i of q) { const L = nb[i]; let sh = 0, c = 0, best = -1; for (let k = 0; k < L.length; k += 2) { const j = L[k]; if (src[j] >= 0) { sh += hgt[j]; c++; if (best < 0) best = src[j]; } } if (c) { hgt[i] = sh / c; if (src[i] < 0) src[i] = best; } }
        for (const i of q) if (src[i] >= 0) { has[i] = 1; pinholes++; } } }
    // smoothing: each height becomes the middle of its own and its neighbours' (lone spikes and splinters go; a real
    // step, wider than a point or two, stays)
    if (BREAK !== "onelayersmooth") for (let it = 0; it < 2; it++) { const h2 = new Float32Array(hgt);
      for (let i = 0; i < nv; i++) { if (!has[i]) continue; const L = nb[i], v = [hgt[i]]; for (let k = 0; k < L.length; k += 2) if (has[L[k]]) v.push(hgt[L[k]]); if (v.length < 4) continue; v.sort((a, b) => a - b); h2[i] = v[v.length >> 1]; }
      hgt.set(h2); }
    // the sheet's points: one per hit spot (two body points landing within a third of a step share it)
    const id = new Int32Array(nv).fill(-1), P = [], hitTri = [], hitU = [], hitV = [], r = 0.35 * step, cells = new Map();
    const ck = (x, y, z) => Math.floor(x / r) + "," + Math.floor(y / r) + "," + Math.floor(z / r);
    for (let i = 0; i < nv; i++) {
      if (!has[i]) continue; const h = cand[src[i]][pick[src[i]]], s = hgt[i];
      const o0 = BREAK === "onelayerinside" ? 0.002 : -inside, x = S[i * 3] + N[i * 3] * (s + o0), y = S[i * 3 + 1] + N[i * 3 + 1] * (s + o0), z = S[i * 3 + 2] + N[i * 3 + 2] * (s + o0);
      let j = -1; const cx = Math.floor(x / r), cy = Math.floor(y / r), cz = Math.floor(z / r);
      if (BREAK !== "onelayerweld") for (let a = -1; a <= 1 && j < 0; a++) for (let b = -1; b <= 1 && j < 0; b++) for (let c = -1; c <= 1 && j < 0; c++) { const l = cells.get((cx + a) + "," + (cy + b) + "," + (cz + c)); if (l) for (const q of l) if (Math.hypot(P[q * 3] - x, P[q * 3 + 1] - y, P[q * 3 + 2] - z) < r) { j = q; break; } }
      if (j < 0) { j = P.length / 3; P.push(x, y, z); hitTri.push(h[2] - nBodyTri); hitU.push(h[3]); hitV.push(h[4]); const k = ck(x, y, z); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(j); }
      id[i] = j;
    }
    // faces: body faces with all three points on the garment, facing out. A step (a top hanging over a skirt) is
    // bridged so the sheet stays whole; only a jump of several centimetres (the edge of a strap) is left open
    const F = [], seen = new Set(); let dropped = 0;
    for (let t = 0; t < T.length; t += 3) {
      const A = T[t], B = T[t + 1], C = T[t + 2]; if (!has[A] || !has[B] || !has[C]) continue; if (fringe[A] || fringe[B] || fringe[C]) continue;
      let a = id[A], b = id[B], c = id[C]; if (a === b || b === c || c === a) continue;
      if (Math.max(Math.abs(hgt[A] - hgt[B]), Math.abs(hgt[B] - hgt[C]), Math.abs(hgt[C] - hgt[A])) > (BREAK === "onelayerstep" ? 1.5 : 4) * tol) { dropped++; continue; }
      const key = [a, b, c].sort((x, y) => x - y).join(","); if (seen.has(key)) continue; seen.add(key);
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2];
      const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
      if (fx * N[A * 3] + fy * N[A * 3 + 1] + fz * N[A * 3 + 2] < 0) { const q = b; b = c; c = q; }
      F.push(a, b, c);
    }
    if (!F.length) return null;
    // the garment's own triangles in the fringe: every one any ray there met, and those joined to them that hang
    // clear of the sheet (the strands' lower ends that no ray reached)
    let keepTri = null;
    if (nFringe) { const gT = piece.T, gP = piece.P, ngT = gT.length / 3, keep = new Uint8Array(ngT), q = [];
      for (let i = 0; i < nv; i++) if (fringe[i]) for (const h of cand[i]) { const tg = h[2] - nBodyTri; if (tg >= 0 && tg < ngT && !keep[tg]) { keep[tg] = 1; q.push(tg); } }
      // sheet points kept (outside the fringe), in a grid, to tell what is already covered by the sheet
      const used = new Uint8Array(P.length / 3); for (let f = 0; f < F.length; f++) used[F[f]] = 1; const gc = Math.max(1e-9, 2 * step), sg = new Map();
      for (let j = 0; j < used.length; j++) if (used[j]) { const k = Math.floor(P[j * 3] / gc) + "," + Math.floor(P[j * 3 + 1] / gc) + "," + Math.floor(P[j * 3 + 2] / gc); let l = sg.get(k); if (!l) sg.set(k, l = []); l.push(j); }
      const nearSheet = (x, y, z, r) => { const cx = Math.floor(x / gc), cy = Math.floor(y / gc), cz = Math.floor(z / gc), m = Math.ceil(r / gc); for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) for (let c = -m; c <= m; c++) { const l = sg.get((cx + a) + "," + (cy + b) + "," + (cz + c)); if (l) for (const j of l) if (Math.hypot(P[j * 3] - x, P[j * 3 + 1] - y, P[j * 3 + 2] - z) < r) return true; } return false; };
      // triangles of the garment joined by an edge (by place, so split points count as joined)
      const vq = Math.max(1e-12, 1e-3 * step), vk = new Map(), vid = new Int32Array(gP.length / 3); for (let i = 0; i < vid.length; i++) { const k = Math.round(gP[i * 3] / vq) + "," + Math.round(gP[i * 3 + 1] / vq) + "," + Math.round(gP[i * 3 + 2] / vq); let w = vk.get(k); if (w === undefined) { w = vk.size; vk.set(k, w); } vid[i] = w; }
      const byV = new Map(); for (let t = 0; t < ngT; t++) for (let j = 0; j < 3; j++) { const w = vid[gT[t * 3 + j]]; let l = byV.get(w); if (!l) byV.set(w, l = []); l.push(t); }
      const reach = opts.fringeReach || 2 * step;
      for (let k = 0; k < q.length; k++) { const t = q[k]; for (let j = 0; j < 3; j++) for (const u of byV.get(vid[gT[t * 3 + j]])) { if (keep[u]) continue; const a = gT[u * 3], b = gT[u * 3 + 1], c = gT[u * 3 + 2];
        const x = (gP[a * 3] + gP[b * 3] + gP[c * 3]) / 3, y = (gP[a * 3 + 1] + gP[b * 3 + 1] + gP[c * 3 + 1]) / 3, z = (gP[a * 3 + 2] + gP[b * 3 + 2] + gP[c * 3 + 2]) / 3;
        if (nearSheet(x, y, z, reach)) continue; keep[u] = 1; q.push(u); } }
      keepTri = []; for (let t = 0; t < ngT; t++) if (keep[t]) keepTri.push(t); keepTri = Int32Array.from(keepTri); }
    let kept = 0; for (let i = 0; i < nv; i++) if (has[i]) kept++;
    return { P: new Float32Array(P), T: new Uint32Array(F), hitTri: new Int32Array(hitTri), hitU: new Float32Array(hitU), hitV: new Float32Array(hitV), n: P.length / 3, kept, dropped, pinholes, fringe: nFringe, keepTri };
  }

  // A stand-in for the body, made from the garment alone (25 Nov: "make it so i do not need a body"): the space the
  // garment wraps round (a spot from which most ways out run into the garment within reach) is found on a grid, and its
  // outside is made a smooth closed skin a little inside the innermost cloth. One layer then looks out from that skin
  // just as it looks out from a body. opts: cell (grid size), reach (how far a look runs), need (of 14 looks, how many
  // must meet the garment), keep and keepMin (pockets smaller than this share of the biggest, or than this many cells, are left out).
  function standIn(piece, opts) {
    opts = opts || {}; const P = piece.P, T = piece.T, cell = opts.cell || 0.015, reach = opts.reach || 0.4, need = opts.need || 11, keepShare = BREAK === "standinkeep" ? 0.2 : opts.keep || 0.02, keepMin = opts.keepMin || 30;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < mn[k]) mn[k] = P[i + k]; if (P[i + k] > mx[k]) mx[k] = P[i + k]; }
    if (!(mx[0] > mn[0])) return null;
    const pad = 3, o = mn.map(v => v - pad * cell), n = [0, 1, 2].map(k => Math.ceil((mx[k] - mn[k]) / cell) + 2 * pad + 1), nx = n[0], ny = n[1], nz = n[2], N = nx * ny * nz;
    if (N > 6e6) return null;
    const id = (x, y, z) => (z * ny + y) * nx + x, occ = new Uint8Array(N);
    const mark = (x, y, z) => { const a = Math.floor((x - o[0]) / cell), b = Math.floor((y - o[1]) / cell), c = Math.floor((z - o[2]) / cell); if (a >= 0 && b >= 0 && c >= 0 && a < nx && b < ny && c < nz) occ[id(a, b, c)] = 1; };
    // the garment drawn into the grid (each face sampled finer than a cell)
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const L = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[b] - P[c], P[b + 1] - P[c + 1], P[b + 2] - P[c + 2]), Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]));
      const m = Math.min(200, Math.max(1, Math.ceil(L / (0.5 * cell))));
      for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m, w = 1 - u - v; mark(w * P[a] + u * P[b] + v * P[c], w * P[a + 1] + u * P[b + 1] + v * P[c + 1], w * P[a + 2] + u * P[b + 2] + v * P[c + 2]); }
    }
    // thickened by a cell, so no look slips between two cells that only meet at a corner
    if (BREAK !== "standinthick") { const o2 = occ.slice(); for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const i = id(x, y, z); if (o2[i]) continue; if (o2[i - 1] || o2[i + 1] || o2[i - nx] || o2[i + nx] || o2[i - nx * ny] || o2[i + nx * ny]) occ[i] = 1; } }
    // 14 ways out: along the three axes and the eight corner diagonals
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) dirs.push([a / Math.sqrt(3), b / Math.sqrt(3), c / Math.sqrt(3)]);
    const stepL = 0.5 * cell, nSteps = Math.ceil(reach / stepL), inside = new Uint8Array(N), miss = dirs.length - need;
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      if (occ[id(x, y, z)]) continue; let hit = 0, mis = 0;
      for (const d of dirs) { let met = false; for (let s = 1; s <= nSteps; s++) { const a = Math.floor(x + 0.5 + d[0] * s * 0.5), b = Math.floor(y + 0.5 + d[1] * s * 0.5), c = Math.floor(z + 0.5 + d[2] * s * 0.5);
          if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) break; if (occ[id(a, b, c)]) { met = true; break; } }
        if (met) hit++; else if (++mis > miss) break; }
      if (hit >= need) inside[id(x, y, z)] = 1;
    }
    // only the main spaces (a pocket in a fold or between two layers makes no stand-in of its own)
    const comp = new Int32Array(N).fill(-1), sizes = []; let nc = 0;
    for (let s0 = 0; s0 < N; s0++) { if (!inside[s0] || comp[s0] >= 0) continue; const q = [s0]; comp[s0] = nc;
      for (let t = 0; t < q.length; t++) { const i = q[t], x = i % nx, y = ((i / nx) | 0) % ny, z = (i / (nx * ny)) | 0;
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const a = x + dx, b = y + dy, c = z + dz; if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue; const j = id(a, b, c); if (inside[j] && comp[j] < 0) { comp[j] = nc; q.push(j); } } }
      sizes.push(q.length); nc++; }
    if (!nc) return null; const big = Math.max(...sizes);
    if (BREAK !== "standinpocket") for (let i = 0; i < N; i++) if (inside[i] && sizes[comp[i]] < Math.max(keepMin, keepShare * big)) inside[i] = 0;
    // a softened field (so the skin is smooth, not stepped) and its 0.5 level as a closed skin (surface nets)
    const f = new Float32Array(N); for (let i = 0; i < N; i++) f[i] = inside[i];
    for (let pass = 0; pass < 2; pass++) for (const st of [1, nx, nx * ny]) { const g = f.slice(); for (let i = st; i < N - st; i++) f[i] = 0.25 * g[i - st] + 0.5 * g[i] + 0.25 * g[i + st]; }
    const vid = new Int32Array(N).fill(-1), V = [];
    const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const v = corner.map(c => f[id(x + c[0], y + c[1], z + c[2])] - 0.5); if (v.every(a => a < 0) || v.every(a => a >= 0)) continue;
      let sx = 0, sy = 0, sz = 0, k = 0; for (const [a, b] of edges) { if ((v[a] < 0) === (v[b] < 0)) continue; const t = v[a] / (v[a] - v[b]); sx += corner[a][0] + t * (corner[b][0] - corner[a][0]); sy += corner[a][1] + t * (corner[b][1] - corner[a][1]); sz += corner[a][2] + t * (corner[b][2] - corner[a][2]); k++; }
      vid[id(x, y, z)] = V.length / 3; V.push(o[0] + (x + 0.5 + sx / k) * cell, o[1] + (y + 0.5 + sy / k) * cell, o[2] + (z + 0.5 + sz / k) * cell);
    }
    const F = [], quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip !== (BREAK === "standinface")) F.push(a, c, b, a, d, c); else F.push(a, b, c, a, c, d); };
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const i = id(x, y, z), here = f[i] >= 0.5;
      // the edge from this grid point to the next along each axis; its face is shared by the four cells round that edge
      if (x < nx - 1 && here !== (f[i + 1] >= 0.5)) quad(vid[id(x, y - 1, z - 1)], vid[id(x, y, z - 1)], vid[id(x, y, z)], vid[id(x, y - 1, z)], !here);
      if (y < ny - 1 && here !== (f[i + nx] >= 0.5)) quad(vid[id(x - 1, y, z - 1)], vid[id(x - 1, y, z)], vid[id(x, y, z)], vid[id(x, y, z - 1)], !here);
      if (z < nz - 1 && here !== (f[i + nx * ny] >= 0.5)) quad(vid[id(x - 1, y - 1, z)], vid[id(x, y - 1, z)], vid[id(x, y, z)], vid[id(x - 1, y, z)], !here);
    }
    if (!F.length) return null;
    // a few rounds of smoothing take out the grid's small steps
    const Vp = new Float32Array(V), nv = Vp.length / 3, nb = Array.from({ length: nv }, () => new Set());
    for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) { nb[F[t + k]].add(F[t + (k + 1) % 3]); nb[F[t + (k + 1) % 3]].add(F[t + k]); }
    for (let it = 0; it < 4; it++) { const Q = Vp.slice(); for (let i = 0; i < nv; i++) { if (!nb[i].size) continue; let x = 0, y = 0, z = 0; for (const j of nb[i]) { x += Q[j * 3]; y += Q[j * 3 + 1]; z += Q[j * 3 + 2]; } const m = nb[i].size; Vp[i * 3] = 0.5 * Q[i * 3] + 0.5 * x / m; Vp[i * 3 + 1] = 0.5 * Q[i * 3 + 1] + 0.5 * y / m; Vp[i * 3 + 2] = 0.5 * Q[i * 3 + 2] + 0.5 * z / m; } }
    return { P: Vp, T: new Uint32Array(F), cells: N, inside: inside.reduce((a, b) => a + b, 0), parts: sizes.filter(s => s >= Math.max(keepMin, keepShare * big)).length };
  }
  const api = { coverMap, samples, Grid, spread, vnormals, patchShape, oneLayer, standIn };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CoverCore = api;
})(typeof self !== "undefined" ? self : this);
