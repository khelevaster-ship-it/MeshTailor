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
(function trimCoreSource(root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || "";
  const SHOES = typeof module !== "undefined" && module.exports ? require("./shoe_core.js") : root.ShoeCore;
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
    if (which === "top") return by(e => e.y).slice(0, 1); if (which === "hem") return by(e => -e.y).slice(0, 1); if (which === "cuffs") { const l = by(e => Math.abs(e.x)).slice(0, 2); return l.length === 2 && l[0].x * l[1].x < 0 && Math.abs(l[1].x) > 0.12 * 1 * (edges.u || 1) ? l : []; } if (which === "face") return by(e => e.y1 - e.y0).slice(0, 1); return []; }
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
  // a strip's outer side faces away from what it lies on (break insideout)
  const faceOut = (F, r) => { const s = [0, 0, 0, 0], x = r.x, T = r.T; let a = 0; if (BRK === "insideout") return r; for (let t = 0; t < T.length; t += 3) { const [i, j, k] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3]; if (!F.sample(x[i], x[i + 1], x[i + 2], s)) continue; const n = cross([x[j] - x[i], x[j + 1] - x[i + 1], x[j + 2] - x[i + 2]], [x[k] - x[i], x[k + 1] - x[i + 1], x[k + 2] - x[i + 2]]); a += dot(n, [s[1], s[2], s[3]]); } if (a < 0) for (let t = 0; t < T.length; t += 3) { const q = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = q; } return r; };
  function join(l, F) { if (F) l.forEach(r => faceOut(F, r)); const x = [], uv = [], T = []; l.forEach((r, i) => { const n0 = x.length / 3; for (const v of r.x) x.push(v); for (let k = 0; k < r.uv.length; k += 2) uv.push(r.uv[k] + 0.12 * i, r.uv[k + 1]); for (const t of r.T) T.push(t + n0); }); return { x: new Float32Array(x), T: new Uint32Array(T), uv: new Float32Array(uv) }; }
  function legWraps(P, F, L, u, o) {
    o = o || {}; const H = L.H, wide = (o.wide || 0.062) * u, up = wide * 0.72, y0 = L.ly + 0.055 * H, y1 = L.ly + (o.to || 0.255) * H, turns = (y1 - y0 - wide) / up, c = L.mid(L.crotch), out = [];
    for (const sg of [1, -1]) { const mid = new Map(), middle = y => { const k = Math.round(y / (0.02 * u)); if (!mid.has(k)) { let a = Infinity, b = -Infinity, f = Infinity, g = -Infinity; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - k * 0.02 * u) < 0.03 * u && sg * (P[i] - c[0]) > 0) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); f = Math.min(f, P[i + 2]); g = Math.max(g, P[i + 2]); } mid.set(k, [(a + b) / 2, (f + g) / 2]); } return mid.get(k); };
      const cen = y => { const k = Math.floor(y / (0.02 * u)), w = y / (0.02 * u) - k, a = middle(k * 0.02 * u), b = middle((k + 1) * 0.02 * u); return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]; };
      const long = turns * 2 * Math.PI * 0.055 * u; out.push(strip(Math.ceil(turns * 28), 4, (a, b0) => { const e = Math.max(0, Math.min(1, (a - 1) * turns / 0.55 + 1)), b = b0 * (1 - 0.7 * e * e * (3 - 2 * e)), th = a * turns * 2 * Math.PI, y = y0 + Math.min(a * turns, turns - 0.45 * e) * up + b * wide,   // (the end runs out narrow and level, tucked against the turn before)
        m = cen(y), dx = Math.sin(sg * th), dz = -Math.cos(th), r = BRK === "wraploose" ? 0.09 * u : reach(F, m[0], y, m[1], dx, dz, 0.12 * u, 0.0015 * u, u) + (0.0055 - 0.003 * b) * u + 0.0012 * u * Math.sin(9 * th + 5 * b); return [m[0] + dx * r, y, m[1] + dz * r]; }, wide, long)); }
    return join(out, F);
  }
  function sashEnd(F, sash, L, u, o) {
    o = o || {}; const S = sash.x, n = S.length / 3; let y0 = Infinity, y1 = -Infinity; const c = [0, 0]; for (let i = 0; i < n; i++) { y0 = Math.min(y0, S[i * 3 + 1]); y1 = Math.max(y1, S[i * 3 + 1]); c[0] += S[i * 3] / n; c[1] += S[i * 3 + 2] / n; }
    const wide = (o.wide || 0.07) * u, long = (o.long || 0.17) * L.H + (y1 - y0), ang = o.at === undefined ? 0.55 : o.at, rows = Math.ceil(long / (0.012 * u)), cols = 6, R0 = new Float64Array(cols + 1);
    // (it comes over the belt, lies on what is under it, and lower down hangs straight from the furthest it has been pushed out)
    const dirs = Array.from({ length: cols + 1 }, (_, q) => { const mx = c[0] + Math.sin(ang) * 0.13 * u, a = ang + (q / cols - 0.5) * wide / (0.17 * u); return [Math.sin(a), Math.cos(a)]; }), grid = [];
    for (let k = 0; k <= rows; k++) { const y = y1 + 0.002 * u - k / rows * long, row = []; for (let q = 0; q <= cols; q++) { const [dx, dz] = dirs[q]; let r = BRK === "endfree" ? 0 : reach(F, c[0], y, c[1], dx, dz, 0.45 * u, 0.002 * u); if (y > y0 - 0.004 * u) for (let i = 0; i < n; i++) { const X = S[i * 3] - c[0], Z = S[i * 3 + 2] - c[1], w = X * dx + Z * dz; if (w > 0 && Math.abs(X * dz - Z * dx) < 0.012 * u) r = Math.max(r, w); } R0[q] = Math.max(R0[q] - 0.0004 * u, r + 0.005 * u); row.push([y, R0[q]]); } grid.push(row); }
    for (let pass = 0; pass < 3; pass++) { const G = grid.map(r => r.map(v => v.slice())); for (let k = 0; k <= rows; k++) for (let q = 0; q <= cols; q++) { const m = (G[Math.max(0, k - 1)][q][1] + G[Math.min(rows, k + 1)][q][1] + G[k][Math.max(0, q - 1)][1] + G[k][Math.min(cols, q + 1)][1]) / 4; grid[k][q][1] = Math.max(G[k][q][1], m); } }
    return join([strip(rows, cols, (a, b) => { const g = grid[Math.round(a * rows)][Math.round(b * cols)], q = Math.round(b * cols), r = g[1] + 0.0025 * u * Math.sin(q * 1.9 + 0.6) * a; return [c[0] + dirs[q][0] * r, g[0], c[1] + dirs[q][1] * r]; }, wide, long)], F);
  }
  // a flat band laid over what is worn, along a line of places it must pass (pins, as a cord is tied): drawn taut between them it
  // rides over whatever is in the way, `off` clear of the cloth, and lies flat to it (break bandtaut: straight from place to place)
  function layBand(F, pins, u, o) {
    const wide = o.wide * u, off = (o.off || 0.004) * u, s = [0, 0, 0, 0], fixed = [], P = [], hold = BRK === "bandtaut" ? [] : null; pins.forEach((p, i) => { if (i) { const q = pins[i - 1], n = Math.max(1, Math.round(Math.hypot(...sub(p, q)) / (0.015 * u))); for (let k = 1; k < n; k++) P.push(q.map((v, c) => v + (p[c] - v) * k / n)); } fixed.push(P.length); P.push(p.slice()); });
    const out = p => { for (let k = 0; k < 6; k++) { if (!F.sample(p[0], p[1], p[2], s) || s[0] >= off) return; const d = off - s[0]; for (let c = 0; c < 3; c++) p[c] += s[c + 1] * d; } }, is = new Set(fixed);
    if (!hold) for (let it = 0; it < 400; it++) { for (let i = 1; i < P.length - 1; i++) if (!is.has(i)) for (let c = 0; c < 3; c++) P[i][c] += 0.5 * ((P[i - 1][c] + P[i + 1][c]) / 2 - P[i][c]); if (it % 2) for (let i = 0; i < P.length; i++) if (!is.has(i)) out(P[i]); }
    if (!hold) P.forEach(out);
    // (the way out from the cloth at each place, smoothed along the band so it does not flutter; where nothing is near, as beside it)
    let N = P.map(p => F.sample(p[0], p[1], p[2], s) && s[0] < 0.05 * u ? [s[1], s[2], s[3]] : null); for (let i = 1; i < N.length; i++) if (!N[i]) N[i] = N[i - 1]; for (let i = N.length - 2; i >= 0; i--) if (!N[i]) N[i] = N[i + 1]; N = N.map(n => n || [0, 0, 1]); for (let k = 0; k < 12; k++) N = N.map((n, i) => unit([0, 1, 2].map(c => N[Math.max(0, i - 1)][c] + 2 * n[c] + N[Math.min(N.length - 1, i + 1)][c])));
    const cols = Math.max(2, Math.round(wide / (0.014 * u))), rows = P.length - 1; let long = 0; for (let i = 1; i < P.length; i++) long += Math.hypot(...sub(P[i], P[i - 1]));
    const r = strip(rows, cols, (a, b) => { const i = Math.round(a * rows), t = unit(sub(P[Math.min(rows, i + 1)], P[Math.max(0, i - 1)])), w = unit(cross(N[i], t)), p = P[i].map((v, c) => v + w[c] * (b - 0.5) * wide); if (!hold) out(p); return p; }, wide, long); return r;
  }
  // the top of the shoulder at a place beside the neck: up from inside the chest until out of what is worn, so neither the jaw, the ear
  // nor a hood standing over it is taken for the shoulder (break strapear: looked for from above)
  function shoulderAt(F, L, X, Z, off, u) {
    const s = [0, 0, 0, 0], top = L.neck + 0.05 * L.H, inn = y => F.sample(X, y, Z, s) && s[0] < off; let y = L.armpit;
    if (BRK === "strapear" || !inn(y)) { y = top; while (y > L.armpit && !inn(y)) y -= 0.002 * u; } else while (y < top && inn(y + 0.002 * u)) y += 0.002 * u; return [X, y, Z];
  }
  // the crafter's apron: its two straps from the bib's corners over the shoulders, crossed behind, to the waist's corners
  function apronStraps(F, A, L, u, o) {
    const c = L.mid(L.crotch), x = A.x, n = x.length / 3, at = f => { let b = -Infinity, k = 0; for (let i = 0; i < n; i++) { const v = f(x[i * 3] - c[0], x[i * 3 + 1], x[i * 3 + 2] - c[1]); if (v > b) { b = v; k = i; } } return [x[k * 3], x[k * 3 + 1], x[k * 3 + 2]]; }; let top = -Infinity; for (let i = 0; i < n; i++) top = Math.max(top, x[i * 3 + 1]); const s = [0, 0, 0, 0], H = L.H, yw = o.waist, cn = L.mid(L.neck), l = [];
    // (over the shoulder clear of the neck, however narrow the bib is)
    const over = (X, sg) => shoulderAt(F, L, BRK === "strapear" ? X : cn[0] + sg * Math.max(sg * (X - cn[0]), L.neckHalf + 0.022 * H), cn[1], 0.004 * u, u);
    for (const sg of [1, -1]) { const bib = at((X, Y) => sg * X + 3 * Math.min(0, Y - top + 0.012 * u)), tie = at((X, Y, Z) => -Z + 0.3 * -sg * X - 6 * Math.max(0, Math.abs(Y - yw) - 0.012 * u) - (sg * X > 0 ? 9 : 0)), mid = [c[0], L.armpit - 0.03 * H, 0]; { let z = c[1] - 0.3 * u; while (z < c[1] && !(F.sample(mid[0], mid[1], z, s) && s[0] < 0.006 * u)) z += 0.002 * u; mid[2] = z - (sg > 0 ? 0 : 0.004 * u); }
      bib[0] -= sg * 0.5 * (o.wide || 0.045) * u; bib[1] -= 0.012 * u; l.push(layBand(F, [bib, over(bib[0], sg), mid, tie], u, { wide: o.wide || 0.045, off: sg > 0 ? 0.004 : 0.008 })); }
    return join(l, F);
  }
  // the keeper's stole: a long strip of cloth round the back of the neck, its two ends hanging down in front to the hem (o.to: share of height)
  function stole(F, L, u, o) {
    const H = L.H, cn = L.mid(L.neck), s = [0, 0, 0, 0], off = 0.004 * u, X0 = L.neckHalf + 0.030 * H, y1 = L.ly + (o.to || 0.1) * H, down = (X, Z) => shoulderAt(F, L, X, Z, off, u);
    const behind = [0.8, 0.45, 0, -0.45, -0.8].map(e => { const y = down(cn[0] + X0, cn[1])[1] - 0.012 * H * Math.sqrt(1 - e * e), p = [cn[0] + e * X0, y, cn[1] - 0.2 * u]; while (p[2] < cn[1] && !(F.sample(p[0], p[1], p[2], s) && s[0] < off)) p[2] += 0.002 * u; return p; });
    // (round the back of the neck in an even curve: no place further forward than a half ring through the middle one)
    behind.forEach((p, i) => { const e = [0.8, 0.45, 0, -0.45, -0.8][i]; p[2] = Math.min(p[2], cn[1] + (behind[2][2] - cn[1]) * Math.sqrt(1 - e * e)); });
    const front = sg => { const X = cn[0] + sg * X0 * 0.92, l = []; let z = -Infinity; const y0 = down(X, cn[1] + 0.03 * H)[1]; for (let y = y0; y > y1; y -= 0.03 * u) { let r = -Infinity; for (let d = cn[1] - 0.1 * u; d < cn[1] + 0.45 * u; d += 0.003 * u) if (F.sample(X, y, d, s) && s[0] < 0) r = d; z = Math.max(z - 0.004 * u, r + off); l.push([X, y, z]); } return l; };
    const A = front(1), B = front(-1), soft = l => { for (let k = 0; k < 4; k++) for (let i = 1; i < l.length - 1; i++) l[i][2] = Math.max(l[i][2], (l[i - 1][2] + l[i + 1][2]) / 2); return l; };
    return join([layBand(F, soft(A).slice().reverse().concat([down(cn[0] + X0, cn[1]), ...behind, down(cn[0] - X0, cn[1])], soft(B)), u, { wide: o.wide || 0.085, off: 0.004 })], F);
  }
  // the hunter's arm guards: a piece of hide laced round each forearm, from under the elbow to the wrist, close to the arm; a rolled
  // sleeve ends above them, over a long one (F: what is worn) they lie on the sleeve
  // (break guardloose: they stand clear of the arm)
  function armGuards(P, F, G, L, u, o) {
    const arms = G.armLines(L, P), wr = arms && G.armWrist(L, P, arms); if (!wr) return null; const s = [0, 0, 0, 0], l = [], t0 = (o.from || 0.68) * wr, t1 = 0.985 * wr;
    for (const sd of [1, -1]) { const A = arms[sd], NA = 28, NR = 10, pts = []; for (let i = 0; i < P.length; i += 3) { const d = [P[i] - A.o[0], P[i + 1] - A.o[1], P[i + 2] - A.o[2]], t = dot(d, A.a); if (t > t0 - 0.02 * u && t < t1 + 0.02 * u && sd * d[0] > 0) pts.push([t, dot(d, A.up), dot(d, A.fw)]); } if (pts.length < 20) return null;
      const mid = t => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const q of pts) if (Math.abs(q[0] - t) < 0.02 * u) { a = Math.min(a, q[1]); b = Math.max(b, q[1]); c = Math.min(c, q[2]); d = Math.max(d, q[2]); } return [(a + b) / 2, (c + d) / 2]; };
      let R = []; for (let k = 0; k <= NR; k++) { const t = t0 + (t1 - t0) * k / NR, m = mid(t), row = []; for (let q = 0; q < NA; q++) { const a = 2 * Math.PI * q / NA, dir = [0, 1, 2].map(c => A.up[c] * Math.cos(a) + A.fw[c] * Math.sin(a)), o0 = [0, 1, 2].map(c => A.o[c] + A.a[c] * t + A.up[c] * m[0] + A.fw[c] * m[1]); let b = 0; for (let r = 0.01 * u; r < 0.11 * u; r += 0.0015 * u) if (F.sample(o0[0] + dir[0] * r, o0[1] + dir[1] * r, o0[2] + dir[2] * r, s) && s[0] < 0) b = r; row.push({ o0, dir, r: (BRK === "guardloose" ? 0.09 * u : b + 0.0045 * u) }); } R.push(row); }
      for (let k = 0; k < 2; k++) R = R.map((row, i) => row.map((v, q) => Object.assign({}, v, { r: Math.max(v.r, (row[(q + 1) % NA].r + row[(q + NA - 1) % NA].r + R[Math.max(0, i - 1)][q].r + R[Math.min(NR, i + 1)][q].r) / 4) })));
      l.push(strip(NR, NA, (a, b) => { const v = R[Math.round(a * NR)][Math.round(b * NA) % NA]; return v.o0.map((z, c) => z + v.dir[c] * v.r); }, 0.24 * u, t1 - t0)); }
    return join(l, F);
  }
  // every trim an outfit asks for (GarmentCore.OUTFITS), on its garments as they were made: list the outfit's garments, made their
  // points [{ x, T }] in the same order, body { P, T }. Returns [{ name, cloth, dye, x, T, uv, on (which garment it is sewn to) }]
  // (on: the garment a trim is sewn on, it comes and goes with that; bend: the one it moves with, the same but for a sash's end, which
  // lies on the skirt under the sash)
  // the shoes of an outfit (ShoeCore) are made with its trims: they bend with the body. Trousers and leg wraps are tucked into a boot;
  // the garments so changed are in the answer's `tucked`: [{ on, x }], x the garment's points as they then lie
  function shoesOf(D, G, list, made, body, u, out) {
    const i = list.findIndex(l => l.shoes), S = i < 0 ? null : list[i].shoes; out.tucked = []; if (!S || !SHOES) return;
    const legs = list.map((l, k) => k).filter(k => made[k] && G.layerOf(list[k].pattern) === 0), sh = SHOES.make({ D, G, u, body, pattern: S.kind, tailor: { to: S.to }, under: legs.map(k => made[k]) });
    for (const k of legs) { const x = new Float32Array(made[k].x); if (SHOES.tuckInto(x, sh, u)) out.tucked.push({ on: k, x, tuck: y => SHOES.tuckInto(y, sh, u) }); } for (const t of out) if (t.name === "Leg wraps") SHOES.tuckInto(t.x, sh, u);
    out.push({ name: SHOES.KINDS[S.kind], cloth: S.cloth || "hide", dye: S.dye, on: i, bend: null, x: sh.x, T: sh.T, uv: sh.uv, part: sh.part });
    // (under a robe that hangs past them the fur tops would stand through it: they are left off. A cloak is open in front and hides nothing. Break bootfur)
    const hem = Math.min(...list.map((l, k) => { if (!made[k] || G.layerOf(l.pattern) === 0 || l.pattern === "roman_cloak") return Infinity; const y = []; for (let v = 1; v < made[k].x.length; v += 3) y.push(made[k].x[v]); return y.sort((p, q) => p - q)[Math.floor(0.03 * y.length)]; }));
    let rim = 0, rn = 0; for (const t of sh.tops) for (let v = 1; v < t.x.length; v += 3) { rim += t.x[v]; rn++; }
    if (S.fur && sh.tops.length && (hem > rim / rn || BRK === "bootfur")) { const l = sh.tops.map(t => furEdge(t, "top", u, { wide: 0.05, thick: 0.03 })).filter(Boolean); if (l.length) { const g = join(l); out.push({ name: "Fur boot tops", cloth: "fur", dye: null, on: i, bend: null, x: g.x, T: g.T, uv: g.uv }); } }
  }
  function forOutfit(G, D, list, made, body, u) {
    const out = [], child = list.some(l => l.fur) && G.bodyLandmarks(new D.BodyField(body.P, body.T, 0.01 * u, 0.15 * u), u, body.P).H < 1.45 * u, k = child ? 0.8 : 1, add = (name, cloth, dye, on, g, bend) => { if (g && g.T.length) out.push({ name, cloth, dye, on, bend: bend === undefined ? on : bend, x: g.x, T: g.T, uv: g.uv }); };
    const over = n => { const F = G.wornOver(D, u, body, made.slice(0, n)); return [F, F.marks || G.bodyLandmarks(F, u, body.P)]; }, FUR = { face: [0.055, 0.04], hem: [0.06, 0.03], cuffs: [0.05, 0.03] };
    list.forEach((l, i) => { const g = made[i]; if (!g) return;
      for (const e of l.fur || []) add("Fur " + (e === "face" ? "hood edge" : e), "fur", null, i, furEdge(g, e, u, { wide: k * FUR[e][0], thick: k * FUR[e][1] }));
      if (l.band) add("Cap band", l.cloth, l.band, i, furEdge(g, "hem", u, { flat: true, wide: 0.036, thick: 0.012 }));
      if (l.wraps) { const [F, L] = over(i + 1); add("Leg wraps", l.wraps.cloth || "wool", l.wraps.dye, i, legWraps(body.P, F, L, u, { wide: l.wraps.wide })); }
      if (l.straps) { const [F, L] = over(i + 1), u0 = l.straps; add("Apron straps", l.cloth, l.dye, i, apronStraps(F, g, L, u, { wide: u0.wide, waist: G.waistAt(F, L, u) })); }
      if (l.guards) { const [F, L] = over(l.tailor && l.tailor.sleeve ? 0 : i + 1); add("Arm guards", "hide", l.guards.dye, i, armGuards(body.P, F, G, L, u, l.guards) || { T: [] }); }
      if (l.stole) { let n = i + 1; while (list[n] && /^(sash|fitted_hood)$/.test(list[n].pattern)) n++; const [F, L] = over(n); add("Stole", l.stole.cloth, l.stole.dye, i, stole(F, L, u, l.stole)); }
      if (l.end) { const [F, L] = over(i); add("Sash end", l.cloth, l.dye, i, sashEnd(F, g, L, u, { wide: l.end.wide }), i ? i - 1 : i); } });
    shoesOf(D, G, list, made, body, u, out);
    return out;
  }
  const api = { openEdges, furEdge, legWraps, sashEnd, layBand, apronStraps, stole, armGuards, shoesOf, forOutfit };
  api.source = "(" + trimCoreSource.toString() + ")(self);";
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TrimCore = api;
})(typeof self !== "undefined" ? self : this);
