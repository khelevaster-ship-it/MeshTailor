// Fur edges for a finished garment (22 Dec 2026; the cold forest coat in the climate plan has them on its hood, hem and cuffs): a
// strip of pelt folded over an open edge, a soft roll that follows the edge all the way round, its hair in locks that lie outward.
// TrimCore.furEdge(garment, which, u, o): garment { x, T } as makeGarment gives it, which "hem" | "cuffs" | "face" (the open edge
// of a hood that goes round the face); o { wide, thick (metres), seed }. Returns { x, T, uv (metres along the edge and round the roll),
// from (the garment's point each of its points moves with) } or null when the garment has no such edge.
// o.flat: no locks, a flat binding turned over the edge (o.wide of it lying on the cloth), as the band of a tall felt cap.
// TrimCore.legWraps(body, F, L, u, o): a strip of cloth wound up each shin from the ankle to under the knee, each turn over the one
// below it; TrimCore.sashEnd(F, sash, L, u, o): the free end of a sash hanging down over the skirt. F: the body's field with the
// clothes already on laid in (GarmentCore.wornOver), L its landmarks (GarmentCore.bodyLandmarks)
// Breaks (DRAPE_BREAK): wraploose (the strip is wound clear of the leg)   endfree (the sash's end hangs straight through the skirt)   furopen (the roll does not close on itself), furlocks (a smooth pipe with no locks)
(function (root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || "";
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const hash = (a, b, s) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const mod = (a, n) => ((a % n) + n) % n;
  // the open edges of a garment, seams closed up: for each, its points in order, the way out past the edge at each and the garment's point there
  function openEdges(x, T, u) {
    const n = x.length / 3, id = new Map(), W = new Int32Array(n), P = [], src = []; for (let i = 0; i < n; i++) { const p = [x[i * 3], x[i * 3 + 1], x[i * 3 + 2]], k = p.map(v => Math.round(v / (1e-4 * u))).join(); if (!id.has(k)) { id.set(k, P.length); P.push(p); src.push(i); } W[i] = id.get(k); }
    const N = P.length, cnt = new Map(), third = new Map(); for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = W[T[t + k]], b = W[T[t + (k + 1) % 3]], c = W[T[t + (k + 2) % 3]], key = Math.min(a, b) * N + Math.max(a, b); cnt.set(key, (cnt.get(key) || 0) + 1); third.set(key, [a, b, c]); }
    const next = new Map(), away = new Map(); for (const [key, v] of cnt) if (v === 1) { const [a, b, c] = third.get(key); next.set(a, b); const e = sub(P[b], P[a]), l = dot(e, e) || 1, w = sub(P[a], P[c]), d = unit(sub(w, e.map(q => q * dot(w, e) / l))); for (const q of [a, b]) { const o = away.get(q) || [0, 0, 0]; for (let i = 0; i < 3; i++) o[i] += d[i]; away.set(q, o); } }
    const seen = new Set(), out = []; for (const a of next.keys()) { if (seen.has(a)) continue; const l = []; for (let c = a; c !== undefined && !seen.has(c); c = next.get(c)) { seen.add(c); l.push(c); } if (l.length > 8) out.push({ P: l.map(i => P[i]), away: l.map(i => unit(away.get(i))), src: l.map(i => src[i]) }); }
    for (const e of out) { e.y = e.P.reduce((s, p) => s + p[1], 0) / e.P.length; e.x = e.P.reduce((s, p) => s + p[0], 0) / e.P.length; e.y0 = Math.min(...e.P.map(p => p[1])); e.y1 = Math.max(...e.P.map(p => p[1])); } return out;
  }
  function pick(edges, which) { if (!edges.length) return []; const by = f => edges.slice().sort((a, b) => f(b) - f(a));
    if (which === "hem") return by(e => -e.y).slice(0, 1); if (which === "cuffs") { const l = by(e => Math.abs(e.x)).slice(0, 2); return l.length === 2 && l[0].x * l[1].x < 0 && Math.abs(l[1].x) > 0.12 * 1 * (edges.u || 1) ? l : []; } if (which === "face") return by(e => e.y1 - e.y0).slice(0, 1); return []; }
  function roll(e, u, o) {
    const n = e.P.length, wide = (o.wide || 0.05) * u / 2, thick = (o.thick || 0.034) * u / 2, seed = (o.seed || 1) | 0, S = [0]; for (let i = 0; i < n; i++) { const a = e.P[i], b = e.P[(i + 1) % n]; S.push(S[i] + Math.hypot(...sub(b, a))); }
    const L = S[n], m = Math.max(12, Math.round(L / (0.006 * u))), at = [], way = [], src = []; let i = 0; for (let k = 0; k < m; k++) { const s = k / m * L; while (S[i + 1] < s) i++; const w = (s - S[i]) / ((S[i + 1] - S[i]) || 1), j = (i + 1) % n; at.push(e.P[i].map((v, c) => v + (e.P[j][c] - v) * w)); way.push(e.away[i].map((v, c) => v + (e.away[j][c] - v) * w)); src.push(e.src[w < 0.5 ? i : j]); }
    // (the roll does not turn as sharply as the cloth's edge does: its line and its way out are smoothed over about 3 cm)
    const soft = (A, k) => { for (let q = 0; q < k; q++) { const B = A.map(v => v.slice()); for (let r = 0; r < m; r++) for (let c = 0; c < 3; c++) A[r][c] = (B[mod(r - 1, m)][c] + 2 * B[r][c] + B[mod(r + 1, m)][c]) / 4; } }; soft(at, 6); soft(way, 24);
    const inn = o.flat ? wide * 0.8 : 0; if (inn) for (let r = 0; r < m; r++) for (let c = 0; c < 3; c++) at[r][c] -= way[r][c] * inn;
    const plain = o.flat || BRK === "furlocks", R = 14, x = [], uv = [], from = [], T = [], lockW = 0.011 * u, nl = Math.max(4, Math.round(L / lockW));
    for (let k = 0; k <= m; k++) { const r = k % m, t = unit(sub(at[mod(r + 1, m)], at[mod(r - 1, m)])), d0 = way[r], d = unit(sub(d0, t.map(v => v * dot(d0, t)))), nn = cross(d, t); let turn = 0;
      for (let q = 0; q <= R; q++) { const a = 2 * Math.PI * (q % R) / R - Math.PI / 2, ls = k / m * nl, lq = (q % R) / R * 7, cell = Math.floor(ls), row = Math.floor(lq), jit = hash(mod(cell, nl), row, seed), across = Math.abs(2 * (ls - cell) - 1), down = lq - row;
        // (a lock: a tuft that lifts toward its end and falls back to the next one's root)
        const lock = plain ? 0 : (0.10 + 0.34 * jit) * (1 - across * across) * down - 0.08 * across, f = 1 + lock + (plain ? 0 : 0.10 * (hash(k % m, q % R, seed + 9) - 0.5));
        const p = at[r].map((v, c) => v + nn[c] * thick * Math.cos(a) * f + d[c] * (wide * Math.sin(a) * f)); x.push(p[0], p[1], p[2]); uv.push(k / m * L, q / R * Math.PI * (wide + thick)); from.push(src[r]); turn++; } }
    const row = R + 1, last = BRK === "furopen" ? m - 1 : m; for (let k = 0; k < last; k++) for (let q = 0; q < R; q++) { const a = k * row + q, b = a + 1, c = a + row, e2 = c + 1; T.push(a, b, c, b, e2, c); }
    return { x, uv, from, T, long: L };
  }
  function furEdge(g, which, u, o) {
    u = u || 1; const E = openEdges(g.x, g.T, u); E.u = u; const l = pick(E, which); if (!l.length) return null; const x = [], uv = [], from = [], T = []; let shift = 0; for (const e of l) { const r = roll(e, u, o || {}), n0 = x.length / 3; for (const v of r.x) x.push(v); for (let i = 0; i < r.uv.length; i += 2) uv.push(r.uv[i], r.uv[i + 1] + shift); for (const v of r.from) from.push(v); for (const v of r.T) T.push(v + n0); shift += 0.2 * u; }
    return { x: new Float32Array(x), T: new Uint32Array(T), uv: new Float32Array(uv), from: new Uint32Array(from), edges: l.length };
  }
  // how far out from a middle line the clothes reach, level, in a direction: the last place along it that is inside them
  function reach(F, cx, y, cz, dx, dz, far, step, first) { const s = [0, 0, 0, 0]; let b = 0; for (let r = 0; r < far; r += step) if (F.sample(cx + dx * r, y, cz + dz * r, s) && s[0] < 0) b = r; else if (first && r > 0.02 * first) break; return b; }   // (first: up to where they end the first time, so one leg's wrap does not take in the other leg)
  const strip = (rows, cols, at, wide, long) => { const x = [], uv = [], T = []; for (let k = 0; k <= rows; k++) for (let q = 0; q <= cols; q++) { x.push(...at(k / rows, q / cols)); uv.push(q / cols * wide, k / rows * long); } for (let k = 0; k < rows; k++) for (let q = 0; q < cols; q++) { const a = k * (cols + 1) + q, c = a + cols + 1; T.push(a, a + 1, c, a + 1, c + 1, c); } return { x, uv, T }; };
  function join(l) { const x = [], uv = [], T = []; l.forEach((r, i) => { const n0 = x.length / 3; for (const v of r.x) x.push(v); for (let k = 0; k < r.uv.length; k += 2) uv.push(r.uv[k] + 0.12 * i, r.uv[k + 1]); for (const t of r.T) T.push(t + n0); }); return { x: new Float32Array(x), T: new Uint32Array(T), uv: new Float32Array(uv) }; }
  function legWraps(P, F, L, u, o) {
    o = o || {}; const H = L.H, wide = (o.wide || 0.062) * u, up = wide * 0.72, y0 = L.ly + 0.055 * H, y1 = L.ly + (o.to || 0.255) * H, turns = (y1 - y0 - wide) / up, c = L.mid(L.crotch), out = [];
    for (const sg of [1, -1]) { const mid = new Map(), middle = y => { const k = Math.round(y / (0.02 * u)); if (!mid.has(k)) { let a = Infinity, b = -Infinity, f = Infinity, g = -Infinity; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - k * 0.02 * u) < 0.03 * u && sg * (P[i] - c[0]) > 0) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); f = Math.min(f, P[i + 2]); g = Math.max(g, P[i + 2]); } mid.set(k, [(a + b) / 2, (f + g) / 2]); } return mid.get(k); };
      const cen = y => { const k = Math.floor(y / (0.02 * u)), w = y / (0.02 * u) - k, a = middle(k * 0.02 * u), b = middle((k + 1) * 0.02 * u); return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]; };
      const long = turns * 2 * Math.PI * 0.055 * u; out.push(strip(Math.ceil(turns * 28), 4, (a, b) => { const th = a * turns * 2 * Math.PI, y = y0 + a * turns * up + b * wide, m = cen(y), dx = Math.sin(sg * th), dz = -Math.cos(th), r = BRK === "wraploose" ? 0.09 * u : reach(F, m[0], y, m[1], dx, dz, 0.12 * u, 0.0015 * u, u) + (0.0055 - 0.003 * b) * u + 0.0012 * u * Math.sin(9 * th + 5 * b); return [m[0] + dx * r, y, m[1] + dz * r]; }, wide, long)); }
    return join(out);
  }
  function sashEnd(F, sash, L, u, o) {
    o = o || {}; const S = sash.x, n = S.length / 3; let y0 = Infinity, y1 = -Infinity; const c = [0, 0]; for (let i = 0; i < n; i++) { y0 = Math.min(y0, S[i * 3 + 1]); y1 = Math.max(y1, S[i * 3 + 1]); c[0] += S[i * 3] / n; c[1] += S[i * 3 + 2] / n; }
    const wide = (o.wide || 0.07) * u, long = (o.long || 0.17) * L.H + (y1 - y0), ang = o.at === undefined ? 0.55 : o.at, rows = Math.ceil(long / (0.012 * u)), cols = 6, R0 = new Float64Array(cols + 1);
    // (it comes over the belt, lies on what is under it, and lower down hangs straight from the furthest it has been pushed out)
    const dirs = Array.from({ length: cols + 1 }, (_, q) => { const mx = c[0] + Math.sin(ang) * 0.13 * u, a = ang + (q / cols - 0.5) * wide / (0.17 * u); return [Math.sin(a), Math.cos(a)]; }), grid = [];
    for (let k = 0; k <= rows; k++) { const y = y1 + 0.002 * u - k / rows * long, row = []; for (let q = 0; q <= cols; q++) { const [dx, dz] = dirs[q]; let r = BRK === "endfree" ? 0 : reach(F, c[0], y, c[1], dx, dz, 0.45 * u, 0.002 * u); if (y > y0 - 0.004 * u) for (let i = 0; i < n; i++) { const X = S[i * 3] - c[0], Z = S[i * 3 + 2] - c[1], w = X * dx + Z * dz; if (w > 0 && Math.abs(X * dz - Z * dx) < 0.012 * u) r = Math.max(r, w); } R0[q] = Math.max(R0[q] - 0.0004 * u, r + 0.005 * u); row.push([y, R0[q]]); } grid.push(row); }
    for (let pass = 0; pass < 3; pass++) { const G = grid.map(r => r.map(v => v.slice())); for (let k = 0; k <= rows; k++) for (let q = 0; q <= cols; q++) { const m = (G[Math.max(0, k - 1)][q][1] + G[Math.min(rows, k + 1)][q][1] + G[k][Math.max(0, q - 1)][1] + G[k][Math.min(cols, q + 1)][1]) / 4; grid[k][q][1] = Math.max(G[k][q][1], m); } }
    return join([strip(rows, cols, (a, b) => { const g = grid[Math.round(a * rows)][Math.round(b * cols)], q = Math.round(b * cols), r = g[1] + 0.0025 * u * Math.sin(q * 1.9 + 0.6) * a; return [c[0] + dirs[q][0] * r, g[0], c[1] + dirs[q][1] * r]; }, wide, long)]);
  }
  // every trim an outfit asks for (GarmentCore.OUTFITS), on its garments as they were made: list the outfit's garments, made their
  // points [{ x, T }] in the same order, body { P, T }. Returns [{ name, cloth, dye, x, T, uv, on (which garment it is sewn to) }]
  // (on: the garment a trim is sewn on, it comes and goes with that; bend: the one it moves with, the same but for a sash's end, which
  // lies on the skirt under the sash)
  function forOutfit(G, D, list, made, body, u) {
    const out = [], child = list.some(l => l.fur) && G.bodyLandmarks(new D.BodyField(body.P, body.T, 0.01 * u, 0.15 * u), u, body.P).H < 1.45 * u, k = child ? 0.8 : 1, add = (name, cloth, dye, on, g, bend) => { if (g && g.T.length) out.push({ name, cloth, dye, on, bend: bend === undefined ? on : bend, x: g.x, T: g.T, uv: g.uv }); };
    const over = n => { const F = G.wornOver(D, u, body, made.slice(0, n)); return [F, F.marks || G.bodyLandmarks(F, u, body.P)]; }, FUR = { face: [0.055, 0.04], hem: [0.06, 0.03], cuffs: [0.05, 0.03] };
    list.forEach((l, i) => { const g = made[i]; if (!g) return;
      for (const e of l.fur || []) add("Fur " + (e === "face" ? "hood edge" : e), "fur", null, i, furEdge(g, e, u, { wide: k * FUR[e][0], thick: k * FUR[e][1] }));
      if (l.band) add("Cap band", l.cloth, l.band, i, furEdge(g, "hem", u, { flat: true, wide: 0.036, thick: 0.012 }));
      if (l.wraps) { const [F, L] = over(i + 1); add("Leg wraps", "wool", l.wraps.dye, i, legWraps(body.P, F, L, u, { wide: l.wraps.wide })); }
      if (l.end) { const [F, L] = over(i); add("Sash end", l.cloth, l.dye, i, sashEnd(F, g, L, u, { wide: l.end.wide }), i ? i - 1 : i); } });
    return out;
  }
  const api = { openEdges, furEdge, legWraps, sashEnd, forOutfit };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TrimCore = api;
})(typeof self !== "undefined" ? self : this);
