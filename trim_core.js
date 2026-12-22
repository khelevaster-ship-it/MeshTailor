// Fur edges for a finished garment (22 Dec 2026; the cold forest coat in the climate plan has them on its hood, hem and cuffs): a
// strip of pelt folded over an open edge, a soft roll that follows the edge all the way round, its hair in locks that lie outward.
// TrimCore.furEdge(garment, which, u, o): garment { x, T } as makeGarment gives it, which "hem" | "cuffs" | "face" (the open edge
// of a hood that goes round the face); o { wide, thick (metres), seed }. Returns { x, T, uv (metres along the edge and round the roll),
// from (the garment's point each of its points moves with) } or null when the garment has no such edge.
// Breaks (DRAPE_BREAK): furopen (the roll does not close on itself), furlocks (a smooth pipe with no locks)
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
    const R = 14, x = [], uv = [], from = [], T = [], lockW = 0.011 * u, nl = Math.max(4, Math.round(L / lockW));
    for (let k = 0; k <= m; k++) { const r = k % m, t = unit(sub(at[mod(r + 1, m)], at[mod(r - 1, m)])), d0 = way[r], d = unit(sub(d0, t.map(v => v * dot(d0, t)))), nn = cross(d, t); let turn = 0;
      for (let q = 0; q <= R; q++) { const a = 2 * Math.PI * (q % R) / R - Math.PI / 2, ls = k / m * nl, lq = (q % R) / R * 7, cell = Math.floor(ls), row = Math.floor(lq), jit = hash(mod(cell, nl), row, seed), across = Math.abs(2 * (ls - cell) - 1), down = lq - row;
        // (a lock: a tuft that lifts toward its end and falls back to the next one's root)
        const lock = BRK === "furlocks" ? 0 : (0.10 + 0.34 * jit) * (1 - across * across) * down - 0.08 * across, f = 1 + lock + (BRK === "furlocks" ? 0 : 0.10 * (hash(k % m, q % R, seed + 9) - 0.5));
        const p = at[r].map((v, c) => v + nn[c] * thick * Math.cos(a) * f + d[c] * (wide * Math.sin(a) * f)); x.push(p[0], p[1], p[2]); uv.push(k / m * L, q / R * Math.PI * (wide + thick)); from.push(src[r]); turn++; } }
    const row = R + 1, last = BRK === "furopen" ? m - 1 : m; for (let k = 0; k < last; k++) for (let q = 0; q < R; q++) { const a = k * row + q, b = a + 1, c = a + row, e2 = c + 1; T.push(a, b, c, b, e2, c); }
    return { x, uv, from, T, long: L };
  }
  function furEdge(g, which, u, o) {
    u = u || 1; const E = openEdges(g.x, g.T, u); E.u = u; const l = pick(E, which); if (!l.length) return null; const x = [], uv = [], from = [], T = []; let shift = 0; for (const e of l) { const r = roll(e, u, o || {}), n0 = x.length / 3; for (const v of r.x) x.push(v); for (let i = 0; i < r.uv.length; i += 2) uv.push(r.uv[i], r.uv[i + 1] + shift); for (const v of r.from) from.push(v); for (const v of r.T) T.push(v + n0); shift += 0.2 * u; }
    return { x: new Float32Array(x), T: new Uint32Array(T), uv: new Float32Array(uv), from: new Uint32Array(from), edges: l.length };
  }
  const api = { openEdges, furEdge };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TrimCore = api;
})(typeof self !== "undefined" ? self : this);
