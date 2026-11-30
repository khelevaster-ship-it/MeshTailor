// Heal core: finds the holes in a garment and closes them with new cloth joined to the hole's own edge, textured from
// the cloth around it. Plain JavaScript, no libraries, so the same file runs in the page and in the checks.
//
// A garment's edge breaks into loops. Big loops are its openings (neck, armholes, hem) and stay open unless asked.
// A small loop is a hole: it is filled. Two loops that run side by side a little apart are a gap (a belt cut out of a
// dress leaves one): they are bridged. New faces get their own copy of the edge points, so the texture of the patch
// can come from anywhere without touching the garment's own.
(function (root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || "";
  const BREAK_REFINE = BRK === "healrefine", BREAK_HEALUV = BRK === "healuv", BREAK_GAP = BRK === "healgap", BREAK_KIND = BRK === "healkind";

  const sub = (P, a, b) => [P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]];
  const len3 = v => Math.hypot(v[0], v[1], v[2]);
  const dist = (P, a, b) => len3(sub(P, a, b));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // positions that meet (within a millionth of the garment's size) become one point
  function weld(P) {
    const n = P.length / 3; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < P.length; i++) { if (P[i] < lo) lo = P[i]; if (P[i] > hi) hi = P[i]; }
    const q = 1e6 / Math.max(1e-9, hi - lo), map = new Map(), id = new Uint32Array(n), first = [];
    for (let i = 0; i < n; i++) {
      const k = Math.round(P[i * 3] * q) + "," + Math.round(P[i * 3 + 1] * q) + "," + Math.round(P[i * 3 + 2] * q);
      let w = map.get(k); if (w === undefined) { w = first.length; map.set(k, w); first.push(i); } id[i] = w;
    }
    const W = new Float64Array(first.length * 3); first.forEach((i, w) => { W[w * 3] = P[i * 3]; W[w * 3 + 1] = P[i * 3 + 1]; W[w * 3 + 2] = P[i * 3 + 2]; });
    return { id, first, W, n: first.length };
  }

  // the garment's edge as closed loops of welded points, each with the original face on it
  function findLoops(P, T) {
    const w = weld(P), nt = T.length / 3, ek = new Map(), key = (a, b) => a < b ? a * w.n + b : b * w.n + a;
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const a = w.id[T[t * 3 + k]], b = w.id[T[t * 3 + (k + 1) % 3]]; if (a === b) continue;
      const kk = key(a, b), e = ek.get(kk);
      if (e) e.c++; else ek.set(kk, { a, b, c: 1, t });
    }
    const next = new Map(); // boundary edges, walked a -> b in the face's own winding
    for (const e of ek.values()) if (e.c === 1) { let l = next.get(e.a); if (!l) next.set(e.a, l = []); l.push(e); }
    const used = new Set(), loops = [];
    for (const [start, list] of next) for (const e0 of list) {
      if (used.has(e0)) continue;
      const pts = [], faces = []; let e = e0, guard = 0;
      while (e && !used.has(e) && guard++ < 1e6) {
        used.add(e); pts.push(e.a); faces.push(e.t);
        const l = next.get(e.b); e = l ? l.find(x => !used.has(x)) : null;
        if (e && e.a === start && pts.length > 2) break;
      }
      if (pts.length >= 3) loops.push({ pts, faces });
    }
    // where cloth meets at a single corner (a slot cut on a slant, in steps), the walk passes the same point twice:
    // the loop is cut there into simple loops, each its own hole or opening
    if (!BRK.includes("healcorner")) for (let q = 0; q < loops.length; q++) {
      const L = loops[q], seen = new Map();
      for (let k = 0; k < L.pts.length; k++) {
        const a = seen.get(L.pts[k]);
        if (a === undefined) { seen.set(L.pts[k], k); continue; }
        const inner = { pts: L.pts.slice(a, k), faces: L.faces.slice(a, k) };
        L.pts.splice(a, k - a); L.faces.splice(a, k - a);
        if (inner.pts.length >= 3) loops.push(inner);
        q--; break; // look at what is left again
      }
    }
    for (let q = loops.length - 1; q >= 0; q--) if (loops[q].pts.length < 3) loops.splice(q, 1);
    for (const L of loops) { let s = 0; for (let i = 0; i < L.pts.length; i++) s += dist(w.W, L.pts[i], L.pts[(i + 1) % L.pts.length]); L.around = s; }
    loops.sort((a, b) => b.around - a.around);
    return { weld: w, loops, T };
  }

  // a cut that runs into an opening (a strap's slot ending in the armhole) makes one loop of both. Where the loop
  // nearly meets itself (closer than pinchMax) and the part beyond is long and thin, that part is a slot of its own:
  // it is added as a loop to heal, and the opening keeps the rest
  function pinchSplit(found, pinchMax) {
    const W = found.weld.W, add = [];
    for (const L of found.loops) {
      const m0 = L.pts.length; if (m0 < 16 || L.slot) continue;
      const step = Math.max(1, Math.floor(m0 / 400)), idx = []; for (let k = 0; k < m0; k += step) idx.push(k);
      const m = idx.length, p = k => L.pts[idx[k]], arc = new Float64Array(m + 1), C = new Float64Array((m + 1) * 3);
      for (let k = 0; k < m; k++) {
        const a = p(k) * 3, b = p((k + 1) % m) * 3; arc[k + 1] = arc[k] + Math.hypot(W[b] - W[a], W[b + 1] - W[a + 1], W[b + 2] - W[a + 2]);
        C[(k + 1) * 3] = C[k * 3] + W[a + 1] * W[b + 2] - W[a + 2] * W[b + 1]; C[(k + 1) * 3 + 1] = C[k * 3 + 1] + W[a + 2] * W[b] - W[a] * W[b + 2]; C[(k + 1) * 3 + 2] = C[k * 3 + 2] + W[a] * W[b + 1] - W[a + 1] * W[b];
      }
      const total = arc[m]; let best = null;
      for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) {
        const a = p(i) * 3, b = p(j) * 3, d = Math.hypot(W[b] - W[a], W[b + 1] - W[a + 1], W[b + 2] - W[a + 2]);
        if (d > pinchMax) continue;
        const inner = arc[j] - arc[i], outer = total - inner;
        if (inner < 4 * d + 1e-9 || outer < 4 * d + 1e-9) continue;
        // the part from i to j, closed by the straight line back: its area against its length says how thin it is
        const cx = C[j * 3] - C[i * 3] + W[b + 1] * W[a + 2] - W[b + 2] * W[a + 1], cy = C[j * 3 + 1] - C[i * 3 + 1] + W[b + 2] * W[a] - W[b] * W[a + 2], cz = C[j * 3 + 2] - C[i * 3 + 2] + W[b] * W[a + 1] - W[b + 1] * W[a];
        const area = Math.hypot(cx, cy, cz) / 2, len = inner + d, thinIn = area / (len * len);
        // and the other part, for when the slot is that way round
        const ox = C[m * 3] - cx, oy = C[m * 3 + 1] - cy, oz = C[m * 3 + 2] - cz, areaO = Math.hypot(ox, oy, oz) / 2, lenO = outer + d, thinOut = areaO / (lenO * lenO);
        const inSlot = thinIn < thinOut, thin = inSlot ? thinIn : thinOut, slotLen = inSlot ? inner : outer, other = inSlot ? thinOut : thinIn;
        if (thin > 0.03 || other < 0.04 || (inSlot ? outer : inner) < 0.3 * total) continue; // the slot is thin, the rest is a big round opening
        if (!best || slotLen > best.len) best = { i, j, inSlot, len: slotLen };
      }
      if (!best) continue;
      const a0 = idx[best.i], b0 = idx[best.j], pts = [], faces = [];
      if (best.inSlot) for (let k = a0; k <= b0; k++) { pts.push(L.pts[k]); faces.push(L.faces[k]); }
      else for (let k = b0; k !== (a0 + 1) % m0; k = (k + 1) % m0) { pts.push(L.pts[k]); faces.push(L.faces[k]); }
      let around = 0; for (let k = 0; k < pts.length; k++) around += dist(W, pts[k], pts[(k + 1) % pts.length]);
      add.push({ pts, faces, around, slot: true, of: L });
    }
    for (const L of add) found.loops.push(L);
  }

  // a cut that joins two openings (a strap's slot running from the armhole to the neck) makes one loop of all three.
  // The slot is the stretch where the loop's two sides run side by side, closer than pinchMax: that stretch is taken
  // out as a slot of its own (healed), and each opening keeps only its own round part, closed across the slot's mouth
  function corridorSplit(found, pinchMax) {
    const W = found.weld.W, keep = [];
    const D = (a, b) => Math.hypot(W[b * 3] - W[a * 3], W[b * 3 + 1] - W[a * 3 + 1], W[b * 3 + 2] - W[a * 3 + 2]);
    const make = (L, from, to) => { const pts = [], faces = [], m0 = L.pts.length; for (let k = from; ; k = (k + 1) % m0) { pts.push(L.pts[k]); faces.push(L.faces[k]); if (k === to) break; } let around = 0; for (let k = 0; k < pts.length; k++) around += D(pts[k], pts[(k + 1) % pts.length]); return { pts, faces, around }; };
    for (const L of found.loops) {
      const m0 = L.pts.length; if (m0 < 24 || L.slot) { keep.push(L); continue; }
      const step = Math.max(1, Math.floor(m0 / 400)), idx = []; for (let k = 0; k < m0; k += step) idx.push(k);
      const m = idx.length, arc = new Float64Array(m + 1);
      for (let k = 0; k < m; k++) arc[k + 1] = arc[k] + D(L.pts[idx[k]], L.pts[idx[(k + 1) % m]]);
      const total = arc[m], partner = new Int32Array(m).fill(-1);
      for (let i = 0; i < m; i++) { let bd = pinchMax;
        for (let j = 0; j < m; j++) { const sep = Math.abs(arc[j] - arc[i]), along = Math.min(sep, total - sep); if (along < 4 * pinchMax) continue;
          const d = D(L.pts[idx[i]], L.pts[idx[j]]); if (d < bd) { bd = d; partner[i] = j; } } }
      // a slot cut on a slant has stepped sides, a little wider at each step: short breaks in a run are bridged when
      // the partners on both sides of the break are close along the loop too
      if (!BRK.includes("healstep")) for (let i = 0; i < m; i++) {
        if (partner[i] < 0 || partner[(i + 1) % m] >= 0) continue;
        let k = (i + 1) % m, n = 0; while (partner[k] < 0 && n < m) { k = (k + 1) % m; n++; }
        if (n >= m || k === i) continue;
        const gapArc = (arc[k] - arc[i] + total) % total, pa = arc[partner[i]], pb = arc[partner[k]], back = (pa - pb + total) % total;
        if (gapArc <= 2.5 * pinchMax && back <= gapArc + 3 * pinchMax) for (let r = (i + 1) % m; r !== k; r = (r + 1) % m) partner[r] = partner[i];
      }
      // runs of points that have a partner across; a corridor is a run whose partners run back the other way
      let best = null;
      for (let i0 = 0; i0 < m; i0++) {
        if (partner[i0] < 0 || partner[(i0 - 1 + m) % m] >= 0) continue;
        let i1 = i0; while (partner[(i1 + 1) % m] >= 0 && (i1 + 1) % m !== i0) i1 = (i1 + 1) % m;
        const len = (arc[i1] - arc[i0] + total) % total; if (len < 3 * pinchMax) continue;
        const j0 = partner[i1], j1 = partner[i0]; // the other side, in the loop's own order
        const lenB = (arc[j1] - arc[j0] + total) % total; if (lenB < 0.5 * len || lenB > 2 * len) continue;
        // the two sides must be apart along the loop: the parts left over on each end are what the openings keep
        const restA = (arc[j0] - arc[i1] + total) % total, restB = (arc[i0] - arc[j1] + total) % total;
        if (restA + restB + len + lenB > total * 1.01) continue; // the runs overlap: not a corridor
        if (!best || len > best.len) best = { i0, i1, j0, j1, len, restA, restB };
      }
      if (!best) { keep.push(L); continue; }
      const { i0, i1, j0, j1 } = best, I0 = idx[i0], I1 = idx[i1], J0 = idx[j0], J1 = idx[j1];
      const small = 6 * pinchMax; // a leftover this short is only the slot's dead end, not an opening
      const endA = best.restA < small, endB = best.restB < small;
      if (endA && endB) { keep.push(L); continue; } // a closed slot: an ordinary hole
      // the slot: one side, (its dead end), the other side
      let slot;
      if (endA) slot = make(L, I0, J1); else if (endB) slot = make(L, J0, I1);
      else { const A = make(L, I0, I1), B = make(L, J0, J1); slot = { pts: A.pts.concat(B.pts), faces: A.faces.concat(B.faces) }; let s2 = 0; for (let k = 0; k < slot.pts.length; k++) s2 += D(slot.pts[k], slot.pts[(k + 1) % slot.pts.length]); slot.around = s2; }
      slot.slot = true; slot.of = L; keep.push(slot);
      const from = L.trimmed || L;
      if (!endA) keep.push(Object.assign(make(L, I1, J0), { trimmed: from }));
      if (!endB) keep.push(Object.assign(make(L, J1, I0), { trimmed: from }));
    }
    found.loops = keep; found.loops.sort((a, b) => b.around - a.around);
  }

  // holes, gaps and openings.
  // A gap: most of the shorter of two loops runs within `gapMax` of the other (a belt cut out leaves one). Two loops
  // closer than `rimMax` all along are the two faces of a thick garment's edge (its outside and its inside), not a
  // gap: each is healed on its own side. An opening is where the body passes through (opts.through(loop) says so,
  // neck, armholes, hem); without a body, a loop over a quarter as long as the longest one.
  function classify(found, gapMax, opts) {
    opts = opts || {};
    if (!found._pinched) { found._pinched = true; if (!BRK.includes("healcorridor") && !BRK.includes("healpinch")) for (let k = 0, n = -1; k < 4 && n !== found.loops.length; k++) { n = found.loops.length; corridorSplit(found, gapMax * 0.5); } if (!BRK.includes("healpinch")) pinchSplit(found, gapMax * 0.5); }
    const { loops, weld: w } = found, W = w.W, out = [], rimMax = opts.rimMax === undefined ? gapMax * 0.2 : opts.rimMax;
    const fit = (A, B) => { // share of A's points within gapMax of B, and their mean distance
      let k = 0, sum = 0, m = 0; const step = Math.max(1, Math.floor(A.pts.length / 120)), stepB = Math.max(1, Math.floor(B.pts.length / 600));
      for (let i = 0; i < A.pts.length; i += step) { let best = Infinity; for (let j = 0; j < B.pts.length; j += stepB) best = Math.min(best, dist(W, A.pts[i], B.pts[j])); m++; if (best < gapMax) { k++; sum += best; } }
      return { share: k / m, mean: k ? sum / k : Infinity };
    };
    const cands = [];
    // a loop the body passes through (neck, armhole) is an opening, never one side of a gap
    const thru = loops.map(L => !!opts.through && !L.slot && opts.through(L));
    if (!BREAK_GAP) for (let i = 0; i < loops.length; i++) for (let j = i + 1; j < loops.length; j++) {
      if (!BRK.includes("healgapopen") && (thru[i] || thru[j])) continue;
      // two loops that meet at a corner are parts of one slot cut in steps: each is healed as a hole of its own
      if (!BRK.includes("healcorner")) { const set = new Set(loops[i].pts); if (loops[j].pts.some(q => set.has(q))) continue; }
      const a = loops[i], b = loops[j], s = a.around < b.around ? a : b, l = s === a ? b : a;
      if (s.around < l.around * 0.3) continue;
      const f = fit(s, l); if (f.share > 0.6 && f.mean >= rimMax) cands.push({ i, j, share: f.share, mean: f.mean, around: s.around });
    }
    cands.sort((x, y) => y.share - x.share || x.mean - y.mean);
    const paired = new Set();
    for (const c of cands) { if (paired.has(c.i) || paired.has(c.j)) continue; paired.add(c.i); paired.add(c.j); out.push({ kind: "gap", loops: [c.i, c.j], around: c.around, heal: true }); }
    const longest = loops.length ? loops[0].around : 0;
    loops.forEach((L, i) => {
      if (paired.has(i)) return;
      if (L.slot) { out.push({ kind: "hole", loops: [i], around: L.around, heal: true, slot: true }); return; }
      // what is left of a big loop once a slot is taken out of it is judged as that loop was (without a body)
      const opening = !BREAK_KIND && (opts.through ? thru[i] : L.around > longest * 0.25 || !!L.trimmed && L.trimmed.around > longest * 0.25);
      out.push({ kind: opening ? "opening" : "hole", loops: [i], around: L.around, heal: !opening });
    });
    return out;
  }

  // ---------- making the new cloth ----------
  // ear clipping on the loop's own best plane; a fan from the middle when the loop folds over itself there
  function planeOf(W, ids) {
    let cx = 0, cy = 0, cz = 0; for (const i of ids) { cx += W[i * 3]; cy += W[i * 3 + 1]; cz += W[i * 3 + 2]; }
    cx /= ids.length; cy /= ids.length; cz /= ids.length;
    let nx = 0, ny = 0, nz = 0; // Newell's normal
    for (let k = 0; k < ids.length; k++) { const a = ids[k] * 3, b = ids[(k + 1) % ids.length] * 3; nx += (W[a + 1] - W[b + 1]) * (W[a + 2] + W[b + 2]); ny += (W[a + 2] - W[b + 2]) * (W[a] + W[b]); nz += (W[a] - W[b]) * (W[a + 1] + W[b + 1]); }
    let l = Math.hypot(nx, ny, nz) || 1; const n = [nx / l, ny / l, nz / l];
    const t = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = cross(n, t); l = len3(u); u[0] /= l; u[1] /= l; u[2] /= l; const v = cross(n, u);
    return { c: [cx, cy, cz], n, u, v };
  }
  function earClip(xy) {
    const n = xy.length / 2, idx = []; for (let i = 0; i < n; i++) idx.push(i);
    let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += xy[i * 2] * xy[j * 2 + 1] - xy[j * 2] * xy[i * 2 + 1]; }
    const sgn = area >= 0 ? 1 : -1, tris = [];
    const cr = (a, b, c) => ((xy[b * 2] - xy[a * 2]) * (xy[c * 2 + 1] - xy[a * 2 + 1]) - (xy[b * 2 + 1] - xy[a * 2 + 1]) * (xy[c * 2] - xy[a * 2])) * sgn;
    const inside = (p, a, b, c) => cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0;
    let guard = 0;
    while (idx.length > 3 && guard++ < n * n) {
      let cut = false;
      for (let k = 0; k < idx.length; k++) {
        const a = idx[(k + idx.length - 1) % idx.length], b = idx[k], c = idx[(k + 1) % idx.length];
        if (cr(a, b, c) <= 1e-14) continue;
        let ok = true; for (const p of idx) if (p !== a && p !== b && p !== c && inside(p, a, b, c)) { ok = false; break; }
        if (!ok) continue;
        tris.push(a, b, c); idx.splice(k, 1); cut = true; break;
      }
      if (!cut) return null;
    }
    if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
    return tris;
  }

  // A patch: points (the first ones are copies of edge points, which never move), faces, and the edges that belong to
  // the garment's own edge (never split, or the patch would not meet the garment).
  function fillHole(W, ids) {
    const pl = planeOf(W, ids), xy = [];
    for (const i of ids) { const d = [W[i * 3] - pl.c[0], W[i * 3 + 1] - pl.c[1], W[i * 3 + 2] - pl.c[2]]; xy.push(dot(d, pl.u), dot(d, pl.v)); }
    const pts = []; for (const i of ids) pts.push(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]);
    // a long slot (where a strap was cut away) is closed edge to edge, so it does not fold over on a curved body
    // both ways are tried and the one with the shorter new edges is kept: zipping wins on a long slot over a curve
    let tris = earClip(xy);
    const z = BRK === "healslot" ? null : zipSlot(W, ids);
    const span = t => { let s = 0; for (let k = 0; k < t.length; k += 3) for (let e = 0; e < 3; e++) s += dist(W, ids[t[k + e]], ids[t[k + (e + 1) % 3]]); return s; };
    if (z && (!tris || span(z) < span(tris))) tris = z;
    if (!tris) { const m = ids.length; pts.push(pl.c[0], pl.c[1], pl.c[2]); tris = []; for (let k = 0; k < m; k++) tris.push(k, (k + 1) % m, m); }
    const locked = new Set(); for (let k = 0; k < ids.length; k++) locked.add(ekey(k, (k + 1) % ids.length));
    return { pts, tris, fixed: ids.length, locked, edge: ids.slice() };
  }
  // close a loop by zipping its two sides: split it at the two points farthest apart, walk both sides together
  function zipSlot(W, ids) {
    const m = ids.length; if (m < 4) return null;
    let a = 0, b = 1, D = -1; const step = Math.max(1, Math.floor(m / 300));
    for (let i = 0; i < m; i += step) for (let j = i + 1; j < m; j += step) { const d = dist(W, ids[i], ids[j]); if (d > D) { D = d; a = i; b = j; } }
    const s1 = [], s2 = []; for (let k = a; k !== b; k = (k + 1) % m) s1.push(k); s1.push(b);
    for (let k = a; k !== b; k = (k - 1 + m) % m) s2.push(k); s2.push(b);
    const tris = []; let i = 0, j = 0;
    while (i < s1.length - 1 || j < s2.length - 1) {
      const goA = j >= s2.length - 1 || (i < s1.length - 1 && dist(W, ids[s1[i + 1]], ids[s2[j]]) <= dist(W, ids[s1[i]], ids[s2[j + 1]]));
      if (goA) { if (s1[i + 1] !== s2[j]) tris.push(s1[i], s1[i + 1], s2[j]); i++; } else { if (s1[i] !== s2[j + 1]) tris.push(s1[i], s2[j + 1], s2[j]); j++; }
    }
    return tris.length ? tris : null;
  }
  const ekey = (a, b) => a < b ? a + ":" + b : b + ":" + a;

  // a gap between two loops: walk the part of each that faces the other and zip them together
  function bridge(W, A, B, gapMax) {
    const nA = A.length, nB = B.length, nb = new Int32Array(nA), nd = new Float64Array(nA);
    for (let i = 0; i < nA; i++) { let best = -1, bd = Infinity; for (let j = 0; j < nB; j++) { const d = dist(W, A[i], B[j]); if (d < bd) { bd = d; best = j; } } nb[i] = best; nd[i] = bd; }
    // the run of A that faces B (all of A when it is a full ring)
    const near = i => nd[i] < gapMax;
    let s = 0; if (A.every((_, i) => near(i))) s = -1; else { while (near(s)) s = (s + 1) % nA; while (!near(s)) s = (s + 1) % nA; }
    const run = []; if (s < 0) for (let i = 0; i < nA; i++) run.push(i); else { let i = s; while (near(i) && run.length < nA) { run.push(i); i = (i + 1) % nA; } }
    const full = s < 0;
    // B walked the opposite way to A (the two edges of a gap face each other)
    let dirB = -1; { const j0 = nb[run[0]], j1 = nb[run[Math.min(run.length - 1, 3)]]; const fwd = (j1 - j0 + nB) % nB, back = (j0 - j1 + nB) % nB; dirB = fwd < back ? 1 : -1; }
    const bRun = []; { const j0 = nb[run[0]], j1 = nb[run[run.length - 1]]; let j = j0, g = 0; const stop = full ? null : j1; bRun.push(j); while (g++ < nB) { j = (j + dirB + nB) % nB; if (full ? j === j0 : false) break; bRun.push(j); if (!full && j === stop) break; } }
    const pts = [], tris = [], locked = new Set();
    for (const i of run) pts.push(W[A[i] * 3], W[A[i] * 3 + 1], W[A[i] * 3 + 2]);
    const off = run.length; for (const j of bRun) pts.push(W[B[j] * 3], W[B[j] * 3 + 1], W[B[j] * 3 + 2]);
    const P = new Float64Array(pts);
    for (let k = 0; k + 1 < run.length; k++) locked.add(ekey(k, k + 1));
    for (let k = 0; k + 1 < bRun.length; k++) locked.add(ekey(off + k, off + k + 1));
    if (full) { locked.add(ekey(run.length - 1, 0)); locked.add(ekey(off + bRun.length - 1, off)); }
    // zipper: step along whichever side gives the shorter new edge
    let i = 0, j = 0; const ni = run.length, nj = bRun.length, endI = full ? ni : ni - 1, endJ = full ? nj : nj - 1;
    while (i < endI || j < endJ) {
      const a = i % ni, a2 = (i + 1) % ni, b = off + j % nj, b2 = off + (j + 1) % nj;
      const goA = j >= endJ || (i < endI && dist(P, a2, b) <= dist(P, a, b2));
      if (goA) { tris.push(a, a2, b); i++; } else { tris.push(a, b2, b); j++; }
    }
    return { pts, tris, fixed: pts.length / 3, locked, edgeA: run.map(i => A[i]), edgeB: bRun.map(j => B[j]) };
  }

  // two open runs of edge (a patch brushed across a gap by hand): B is turned to run the same way as A, then the two
  // are zipped together from end to end
  function zipRuns(W, A, B) {
    const d = (a, b) => dist(W, a, b), nA = A.length, nB = B.length;
    if (!BRK.includes("patchturn") && d(A[0], B[0]) + d(A[nA - 1], B[nB - 1]) > d(A[0], B[nB - 1]) + d(A[nA - 1], B[0])) B = B.slice().reverse();
    const pts = [], tris = [], locked = new Set();
    for (const i of A) pts.push(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]);
    for (const j of B) pts.push(W[j * 3], W[j * 3 + 1], W[j * 3 + 2]);
    const P = new Float64Array(pts), off = nA;
    for (let k = 0; k + 1 < nA; k++) locked.add(ekey(k, k + 1));
    for (let k = 0; k + 1 < nB; k++) locked.add(ekey(off + k, off + k + 1));
    let i = 0, j = 0;
    while (i < nA - 1 || j < nB - 1) {
      const goA = j >= nB - 1 || (i < nA - 1 && dist(P, i + 1, off + j) <= dist(P, i, off + j + 1));
      if (goA) { tris.push(i, i + 1, off + j); i++; } else { tris.push(i, off + j + 1, off + j); j++; }
    }
    return { pts, tris, fixed: pts.length / 3, locked, edgeA: A, edgeB: B };
  }

  // split every new edge longer than `target` (both faces on it), then let the new points settle between their
  // neighbours, so the patch is as fine as the garment and curves with it instead of lying flat
  function refine(patch, target) {
    let pts = patch.pts.slice(); const tris = patch.tris.slice(), locked = patch.locked, fixed = patch.fixed;
    if (!BREAK_REFINE) {
      for (let round = 0; round < 12; round++) {
        const P = pts, edges = new Map();
        for (let t = 0; t < tris.length / 3; t++) for (let k = 0; k < 3; k++) {
          const a = tris[t * 3 + k], b = tris[t * 3 + (k + 1) % 3], kk = ekey(a, b);
          if (locked.has(kk)) continue;
          const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
          if (d > target) edges.set(kk, { a, b, d });
        }
        if (!edges.size || pts.length / 3 > 200000) break;
        const list = [...edges.values()].sort((x, y) => y.d - x.d), split = new Map(), busy = new Set();
        // one split per face per round keeps every face whole
        const faceOf = new Map(); for (let t = 0; t < tris.length / 3; t++) for (let k = 0; k < 3; k++) { const kk = ekey(tris[t * 3 + k], tris[t * 3 + (k + 1) % 3]); let l = faceOf.get(kk); if (!l) faceOf.set(kk, l = []); l.push(t); }
        for (const e of list) {
          const fs = faceOf.get(ekey(e.a, e.b)) || []; if (fs.some(f => busy.has(f))) continue;
          fs.forEach(f => busy.add(f));
          const m = pts.length / 3; pts.push((P[e.a * 3] + P[e.b * 3]) / 2, (P[e.a * 3 + 1] + P[e.b * 3 + 1]) / 2, (P[e.a * 3 + 2] + P[e.b * 3 + 2]) / 2);
          split.set(ekey(e.a, e.b), { m, fs });
        }
        for (const [kk, s] of split) for (const f of s.fs) {
          const t = [tris[f * 3], tris[f * 3 + 1], tris[f * 3 + 2]];
          for (let k = 0; k < 3; k++) if (ekey(t[k], t[(k + 1) % 3]) === kk) {
            const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3];
            tris[f * 3] = a; tris[f * 3 + 1] = s.m; tris[f * 3 + 2] = c; tris.push(s.m, b, c);
            // a split edge on the patch's free side stays free (locked stays only on the garment's edge)
            break;
          }
        }
      }
    }
    // settle: each new point moves to the middle of its neighbours (edge points stay put)
    const n = pts.length / 3, nbr = []; for (let i = 0; i < n; i++) nbr.push(new Set());
    for (let t = 0; t < tris.length / 3; t++) for (let k = 0; k < 3; k++) { const a = tris[t * 3 + k], b = tris[t * 3 + (k + 1) % 3]; nbr[a].add(b); nbr[b].add(a); }
    const free = new Uint8Array(n); { const cnt = new Map(); for (let t = 0; t < tris.length / 3; t++) for (let k = 0; k < 3; k++) { const kk = ekey(tris[t * 3 + k], tris[t * 3 + (k + 1) % 3]); cnt.set(kk, (cnt.get(kk) || 0) + 1); }
      for (const [kk, c] of cnt) if (c === 1) { const [a, b] = kk.split(":").map(Number); free[a] = 1; free[b] = 1; } }
    for (let it = 0; it < 60; it++) for (let i = fixed; i < n; i++) {
      if (free[i]) continue; let x = 0, y = 0, z = 0; for (const j of nbr[i]) { x += pts[j * 3]; y += pts[j * 3 + 1]; z += pts[j * 3 + 2]; }
      const c = nbr[i].size; if (c) { pts[i * 3] = x / c; pts[i * 3 + 1] = y / c; pts[i * 3 + 2] = z / c; }
    }
    return Object.assign({}, patch, { pts, tris });
  }

  // ---------- texture for the patch ----------
  // The patch borrows the texture of one face next to the hole, stretched straight on across the patch (3D to picture
  // by that face's own mapping). Several faces round the hole are tried; the one whose mapping lands the patch on
  // picture that belongs to cloth near the hole wins, so the patch looks like the cloth around it.
  function patchUV(P, T, UV, ringFaces, patch, nearFaces, opts) {
    const n = patch.pts.length / 3, out = new Float32Array(n * 2);
    const map = f => {
      const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2];
      const e1 = sub(P, b, a), e2 = sub(P, c, a), nn = cross(e1, e2), l = len3(nn); if (l < 1e-20) return null;
      // solve p - a = s e1 + t e2 (least squares in the face's plane), then uv = uva + s (uvb - uva) + t (uvc - uva)
      const g11 = dot(e1, e1), g12 = dot(e1, e2), g22 = dot(e2, e2), det = g11 * g22 - g12 * g12; if (Math.abs(det) < 1e-24) return null;
      return (x, y, z, o) => {
        const d = [x - P[a * 3], y - P[a * 3 + 1], z - P[a * 3 + 2]], r1 = dot(d, e1), r2 = dot(d, e2);
        const s = (g22 * r1 - g12 * r2) / det, t = (g11 * r2 - g12 * r1) / det;
        out[o] = UV[a * 2] + s * (UV[b * 2] - UV[a * 2]) + t * (UV[c * 2] - UV[a * 2]);
        out[o + 1] = UV[a * 2 + 1] + s * (UV[b * 2 + 1] - UV[a * 2 + 1]) + t * (UV[c * 2 + 1] - UV[a * 2 + 1]);
      };
    };
    // the picture the cloth near the hole uses, as a coarse grid of covered cells
    const G = 256, cov = new Uint8Array(G * G);
    for (const f of nearFaces) {
      let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
      for (let k = 0; k < 3; k++) { const i = T[f * 3 + k]; u0 = Math.min(u0, UV[i * 2]); u1 = Math.max(u1, UV[i * 2]); v0 = Math.min(v0, UV[i * 2 + 1]); v1 = Math.max(v1, UV[i * 2 + 1]); }
      for (let gx = Math.max(0, Math.floor(u0 * G)); gx <= Math.min(G - 1, Math.floor(u1 * G)); gx++) for (let gy = Math.max(0, Math.floor(v0 * G)); gy <= Math.min(G - 1, Math.floor(v1 * G)); gy++) cov[gx * G + gy] = 1;
    }
    // with the picture at hand (colourAt), the patch should also look like the cloth round the hole: its colours are
    // compared with the colours of the faces on the hole's edge
    const colourAt = opts && opts.colourAt, ringCol = [0, 0, 0];
    if (colourAt) { let m = 0; const st = Math.max(1, Math.floor(ringFaces.length / 80)); for (let r = 0; r < ringFaces.length; r += st) { const f = ringFaces[r]; const u = (UV[T[f * 3] * 2] + UV[T[f * 3 + 1] * 2] + UV[T[f * 3 + 2] * 2]) / 3, v = (UV[T[f * 3] * 2 + 1] + UV[T[f * 3 + 1] * 2 + 1] + UV[T[f * 3 + 2] * 2 + 1]) / 3, c = colourAt(u, v); ringCol[0] += c[0]; ringCol[1] += c[1]; ringCol[2] += c[2]; m++; } ringCol[0] /= m; ringCol[1] /= m; ringCol[2] /= m; }
    const score = () => {
      let k = 0; for (let i = 0; i < n; i++) { const u = out[i * 2], v = out[i * 2 + 1]; if (u >= 0 && u < 1 && v >= 0 && v < 1 && cov[Math.floor(u * G) * G + Math.floor(v * G)]) k++; }
      if (!colourAt) return k / n;
      let d = 0, m = 0; const st = Math.max(1, Math.floor(n / 120));
      for (let i = 0; i < n; i += st) { const c = colourAt(out[i * 2], out[i * 2 + 1]); d += Math.abs(c[0] - ringCol[0]) + Math.abs(c[1] - ringCol[1]) + Math.abs(c[2] - ringCol[2]); m++; }
      return k / n * 0.25 - d / m / 255;
    };
    const tries = BREAK_HEALUV ? [] : ringFaces.filter((_, i) => i % Math.max(1, Math.floor(ringFaces.length / 32)) === 0);
    let best = -1, bestF = -1;
    for (const f of tries) { const m = map(f); if (!m) continue; for (let i = 0; i < n; i++) m(patch.pts[i * 3], patch.pts[i * 3 + 1], patch.pts[i * 3 + 2], i * 2); const s = score(); if (s > best) { best = s; bestF = f; } }
    if (bestF >= 0) { const m = map(bestF); for (let i = 0; i < n; i++) m(patch.pts[i * 3], patch.pts[i * 3 + 1], patch.pts[i * 3 + 2], i * 2); }
    return { uv: out, score: best, face: bestF };
  }

  // ---------- the patch brush ----------
  // `picked`: the welded edge points the hand went over. A loop picked all round is a hole and is filled. Otherwise the
  // two longest runs of picked edge (on one loop or two) are the two sides of a gap and are zipped together.
  // -> choices for heal(), or [] when the hand found nothing to join
  function brushRuns(found, picked, maxGap, surf) {
    const holes = [], runs = [];
    found.loops.forEach((L, li) => {
      const m = L.pts.length, on = L.pts.map(p => picked.has(p)), n = on.filter(Boolean).length;
      if (n === 0) return;
      if (n === m) { holes.push(li); return; }
      let s = on.indexOf(false); // start just after an unpicked point so no run wraps
      for (let k = 1; k <= m; k++) {
        const i = (s + k) % m; if (!on[i]) continue;
        const pts = [], faces = []; let j = i, c = 0;
        while (on[j] && c++ < m) { pts.push(L.pts[j]); faces.push(L.faces[j]); j = (j + 1) % m; }
        if (pts.length >= 2) runs.push({ pts, faces, li });
        k += pts.length - 1;
      }
    });
    // a ragged cut edge breaks into many small loops: those the hand covers whole are filled, and the gap between the
    // two long edges is still joined
    const filled = holes.map(li => ({ kind: "hole", heal: true, loops: [li], around: found.loops[li].around }));
    if (BRK.includes("patchragged") && filled.length) return filled;
    if (runs.length < 2) return rimJoin(found, runs, surf, maxGap || Infinity, filled);
    // the two sides of the gap are two runs that face each other within reach (maxGap): each run is cut down to the
    // points that have the other run that near, and the pair with the most such points wins. Edges farther off (the
    // far side of an opening, a sleeve's rim) are never joined
    const W = found.weld.W, reach = BRK.includes("patchreach") ? Infinity : (maxGap || Infinity);
    const nearOf = (R, S) => R.pts.map(p => { let d = Infinity; for (const q of S.pts) d = Math.min(d, dist(W, p, q)); return d; });
    const trim = (R, dd) => { let s = 0, e = R.pts.length - 1; while (s <= e && dd[s] > reach) s++; while (e >= s && dd[e] > reach) e--; return { pts: R.pts.slice(s, e + 1), faces: R.faces.slice(s, e + 1), li: R.li }; };
    let best = null, bestN = 0;
    const cand = runs.slice().sort((a, b) => b.pts.length - a.pts.length).slice(0, 12);
    for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
      const A = trim(cand[i], nearOf(cand[i], cand[j])), B = trim(cand[j], nearOf(cand[j], cand[i]));
      if (A.pts.length < 2 || B.pts.length < 2) continue;
      const n = Math.min(A.pts.length, B.pts.length); if (n > bestN) { bestN = n; best = [A, B]; }
    }
    if (!best) return rimJoin(found, runs, surf, reach, filled);
    const [A, B] = best;
    return filled.concat([{ kind: "gap", heal: true, runs: [A.pts, B.pts], ringFaces: A.faces.concat(B.faces), loops: [A.li, B.li] }]);
  }

  // where one side of the gap has no open edge (Meshy often closes a cut part's top into a rounded rim), the edge the
  // hand picked is joined to that rim: the cloth under the hand that is near the edge across the gap but far from it
  // along the cloth (so not its own side). surf = the points under the hand (welded ids)
  function meshAdj(found) {
    if (found.adj) return found.adj;
    const w = found.weld, T = found.T, n = w.n, deg = new Uint32Array(n + 1), faceOf = new Int32Array(n).fill(-1);
    for (let t = 0; t < T.length / 3; t++) for (let k = 0; k < 3; k++) { const a = w.id[T[t * 3 + k]]; deg[a + 1] += 2; faceOf[a] = t; }
    for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
    const nb = new Uint32Array(deg[n]), fill = deg.slice();
    for (let t = 0; t < T.length / 3; t++) for (let k = 0; k < 3; k++) { const a = w.id[T[t * 3 + k]], b = w.id[T[t * 3 + (k + 1) % 3]], c = w.id[T[t * 3 + (k + 2) % 3]]; nb[fill[a]++] = b; nb[fill[a]++] = c; }
    return (found.adj = { deg, nb, faceOf });
  }
  function alongCloth(found, from, cutoff) {   // distance along the cloth from the points `from`, up to cutoff
    const W = found.weld.W, A = meshAdj(found), g = new Map(), heap = [];
    const push = (d, v) => { heap.push([d, v]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    for (const v of from) { g.set(v, 0); push(0, v); }
    while (heap.length) {
      const [d, v] = pop(); if (d > g.get(v)) continue;
      for (let r = A.deg[v]; r < A.deg[v + 1]; r++) { const u = A.nb[r], nd = d + dist(W, v, u); if (nd > cutoff) continue; const o = g.get(u); if (o === undefined || nd < o) { g.set(u, nd); push(nd, u); } }
    }
    return g;
  }
  function rimJoin(found, runs, surf, reach, filled) {
    if (BRK.includes("patchrim") || !surf || !surf.size || !runs.length || !found.T || !isFinite(reach)) return filled;
    const W = found.weld.W, A = runs.slice().sort((a, b) => b.pts.length - a.pts.length)[0];
    const geo = alongCloth(found, A.pts, 4 * reach), cand = [];
    for (const c of surf) {
      let eu = Infinity; for (const a of A.pts) eu = Math.min(eu, dist(W, a, c));
      if (eu > reach || eu < 1e-9) continue;
      const gd = geo.get(c); if (gd !== undefined && gd <= 2.5 * eu + 1e-9) continue;   // its own side
      cand.push(c);
    }
    if (!cand.length) return filled;
    const keepA = [], keepF = [], B = [];
    A.pts.forEach((a, k) => {
      let bd = Infinity, bc = -1; for (const c of cand) { const d = dist(W, a, c); if (d < bd) { bd = d; bc = c; } }
      if (bd > reach) return; keepA.push(a); keepF.push(A.faces[k]); if (B[B.length - 1] !== bc) B.push(bc);
    });
    if (keepA.length < 2 || B.length < 2) return filled;
    const ringFaces = keepF;   // the picture comes from the open edge's side: a rim's points also touch its inside, often a plain grey
    return filled.concat([{ kind: "gap", heal: true, rim: true, runs: [keepA, B], ringFaces, loops: [A.li] }]);
  }

  // ---------- sewing: two lines drawn on the cloth, one each side of a gap ----------
  // the points a stroke passed over (welded ids, in drawing order) become one unbroken line on the cloth: where the hand
  // jumped, the shortest way along the cloth joins them (never across empty space)
  function strokeLine(found, ids) {
    const W = found.weld.W, out = [];
    for (const id of ids) {
      if (!out.length) { out.push(id); continue; }
      const a = out[out.length - 1]; if (a === id) continue;
      const d = dist(W, a, id), A = meshAdj(found), prev = new Map([[a, -1]]), g = new Map([[a, 0]]), heap = [[0, a]];
      let found_ = false;
      while (heap.length && !BRK.includes("sewpath")) {   // a small search: the next point is near
        let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
        const [dd, v] = heap[bi]; heap.splice(bi, 1); if (dd > g.get(v)) continue;
        if (v === id) { found_ = true; break; }
        for (let r = A.deg[v]; r < A.deg[v + 1]; r++) { const u = A.nb[r], nd = dd + dist(W, v, u); if (nd > 3 * d + 1e-9) continue; const o = g.get(u); if (o === undefined || nd < o) { g.set(u, nd); prev.set(u, v); heap.push([nd, u]); } }
        if (heap.length > 20000) break;
      }
      if (found_) { const back = []; for (let v = id; v !== a; v = prev.get(v)) back.push(v); for (let k = back.length - 1; k >= 0; k--) out.push(back[k]); }
      else out.push(id);
    }
    return out;
  }
  function sewRuns(found, strokeA, strokeB) {
    const A = strokeLine(found, strokeA), B = strokeLine(found, strokeB);
    if (A.length < 2 || B.length < 2 || BRK.includes("sewoff")) return [];
    const fo = meshAdj(found).faceOf, ring = A.concat(B).map(v => fo[v]).filter(f => f >= 0);
    return [{ kind: "gap", heal: true, sew: true, runs: [A, B], ringFaces: ring, loops: [] }];
  }

  // ---------- all of it ----------
  // P positions (3 a point), T faces, UV (2 a point, or null). choices: the list from classify() with `heal` set.
  // Returns new arrays with the patches added (the garment's own points and faces keep their order and come first).
  function heal(P, T, UV, found, choices, opts) {
    opts = opts || {};
    const W = found.weld.W, w = found.weld, target = opts.target || 0.02, gapMax = opts.gapMax || 0.08;
    const nP = P.length / 3, addP = [], addUV = [], addT = [], parts = []; let healed = 0;
    // faces near a spot, for the texture choice
    const centroidOf = f => [0, 1, 2].map(k => (P[T[f * 3] * 3 + k] + P[T[f * 3 + 1] * 3 + k] + P[T[f * 3 + 2] * 3 + k]) / 3);
    for (const ch of choices) {
      if (!ch.heal || ch.kind === "opening" && !ch.force) continue;
      const loops = ch.runs ? [] : ch.loops.map(i => found.loops[i]);
      let patch = ch.runs ? zipRuns(W, ch.runs[0], ch.runs[1]) : ch.kind === "gap" ? bridge(W, loops[0].pts, loops[1].pts, gapMax) : fillHole(W, loops[0].pts);
      patch = refine(patch, target);
      const ring = ch.runs ? ch.ringFaces : [].concat(...loops.map(L => L.faces));
      let uv = null, srcFace = ring[0];
      if (UV) {
        const pc = [0, 0, 0]; for (let i = 0; i < patch.pts.length / 3; i++) for (let k = 0; k < 3; k++) pc[k] += patch.pts[i * 3 + k] / (patch.pts.length / 3);
        let rad = 0; for (let i = 0; i < patch.pts.length / 3; i++) rad = Math.max(rad, Math.hypot(patch.pts[i * 3] - pc[0], patch.pts[i * 3 + 1] - pc[1], patch.pts[i * 3 + 2] - pc[2]));
        const near = []; for (let f = 0; f < T.length / 3; f++) { const c = centroidOf(f); if (Math.hypot(c[0] - pc[0], c[1] - pc[1], c[2] - pc[2]) < rad * 1.5 + target * 2) near.push(f); }
        const pu = patchUV(P, T, UV, ring, patch, near, opts); uv = pu.uv; if (pu.face >= 0) srcFace = pu.face;
      }
      // faces facing the same way as the garment's faces on the edge
      const base = nP + addP.length / 3;
      for (let i = 0; i < patch.pts.length; i++) addP.push(patch.pts[i]);
      if (uv) for (let i = 0; i < uv.length; i++) addUV.push(uv[i]); else for (let i = 0; i < patch.pts.length / 3; i++) addUV.push(0, 0);
      const flip = faceAgrees(P, T, ring[0], patch) ? false : true;
      parts.push({ start: T.length / 3 + addT.length / 3, count: patch.tris.length / 3, from: srcFace, kind: ch.kind });
      for (let t = 0; t < patch.tris.length; t += 3) { const a = patch.tris[t], b = patch.tris[t + 1], c = patch.tris[t + 2]; if (flip) addT.push(base + a, base + c, base + b); else addT.push(base + a, base + b, base + c); }
      healed++;
    }
    const P2 = new Float32Array(P.length + addP.length); P2.set(P); P2.set(addP, P.length);
    const T2 = new Uint32Array(T.length + addT.length); T2.set(T); T2.set(addT, T.length);
    let UV2 = null; if (UV) { UV2 = new Float32Array(UV.length + addUV.length); UV2.set(UV); UV2.set(addUV, UV.length); }
    return { P: P2, T: T2, UV: UV2, healed, added: addT.length / 3, parts };
  }
  // the patch face nearest the garment's face on the edge should point the same way as it
  function faceAgrees(P, T, f, patch) {
    const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2], ng = cross(sub(P, b, a), sub(P, c, a));
    const gc = [0, 1, 2].map(k => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3), X = patch.pts;
    let best = 0, bd = Infinity;
    for (let t = 0; t < patch.tris.length; t += 3) { const q = patch.tris[t] * 3; const d = Math.hypot(X[q] - gc[0], X[q + 1] - gc[1], X[q + 2] - gc[2]); if (d < bd) { bd = d; best = t; } }
    const i = patch.tris[best] * 3, j = patch.tris[best + 1] * 3, k = patch.tris[best + 2] * 3;
    const np = cross([X[j] - X[i], X[j + 1] - X[i + 1], X[j + 2] - X[i + 2]], [X[k] - X[i], X[k + 1] - X[i + 1], X[k + 2] - X[i + 2]]);
    return dot(ng, np) >= 0;
  }

  const api = { weld, findLoops, classify, fillHole, bridge, zipRuns, brushRuns, strokeLine, sewRuns, refine, patchUV, heal };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HealCore = api;
})(typeof self !== "undefined" ? self : this);
