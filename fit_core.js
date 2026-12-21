// Fit core: the accessory fitting stage (belts, straps, pelts, boots, rigid gear) put onto the garment and the body under
// them. Step 3 of the fitting plan (30 Nov 2026): what each piece is (its kind), by name, else guessed from its shape and
// where it sits on the body, and a piece's connected parts after welding coincident points. Plain JavaScript, no
// libraries: the same file runs in the page, in the garment worker (from .source) and in the checks.
(function fitCoreSource(root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || "";
  // the kinds, in the order the chooser shows them; "none" is Leave alone
  const KINDS = ["belt", "footwear", "strap", "pelt", "gear", "soft", "none"];
  const KIND_TEXT = { belt: "Belt, sash", footwear: "Boots, shoes, wraps", strap: "Strap, baldric", pelt: "Pelt, cape", gear: "Rigid gear (knife, pouch, bag)", soft: "Other soft piece", none: "Leave alone" };
  // rigid gear is tested before belts ("Belt pouch" is a pouch, "knife belt hanger" a hanger) and footwear covers Meshy's
  // own "Footwear" and leg wraps (both fell into the gear path on 30 Nov; break kindname: the old belt/boot test only)
  const NAME_RULES = [
    ["gear", /bag|pouch|purse|knife|dagger|sheath|scabbard|tool|axe|hammer|horn|cup|flask|bead|buckle|herb|amulet|pendant|hanger|quiver/i],
    ["belt", /belt|sash|girdle|cinch/i],
    ["footwear", /boot|shoe|sandal|footwear|foot ?wrap|leg ?wrap|puttee|slipper|moccasin|^wraps?\b/i],
    ["strap", /strap|baldric|sling|bandolier/i],
    ["pelt", /pelt|cape|mantle|cloak|shawl|stole|fur\b|hide/i],
  ];
  function kindByName(name) {
    const s = String(name || "").replace(/[_\-.]+/g, " ");
    if (BRK === "kindname") return /belt|sash|girdle|cinch/i.test(s) ? "belt" : /boot|shoe|sandal/i.test(s) ? "footwear" : null;
    for (const [k, re] of NAME_RULES) if (re.test(s)) return k;
    // (a garment by its name is not an accessory: it is left alone and is what straps lie on. Tobb's Tunic was guessed a strap
    // and his underwear rigid gear on 1 Dec, so a strap fitted in the page lay on neither; break kindgarment: guessed)
    if (BRK !== "kindgarment" && (garmentByName(name) || /under ?wear|under ?garment|braies|drawers|knickers|briefs/i.test(s))) return "none";
    return null;
  }

  // weld points closer than tol (a cut piece often has every triangle's corners apart, or the two walls of a belt joined
  // only at points that lie on top of each other), then its connected parts. Returns { id: Int32Array part per point,
  // parts: [{ n, verts }] largest first, welded: the number of distinct points } (break partweld: no welding)
  function pieceParts(P, T, tol) {
    const n = P.length / 3, rep = new Int32Array(n), cell = tol > 0 ? tol : 1e-6, H = new Map();
    for (let i = 0; i < n; i++) {
      if (BRK === "partweld") { rep[i] = i; continue; }
      const x = Math.floor(P[i * 3] / cell), y = Math.floor(P[i * 3 + 1] / cell), z = Math.floor(P[i * 3 + 2] / cell); let found = -1;
      for (let dx = -1; dx <= 1 && found < 0; dx++) for (let dy = -1; dy <= 1 && found < 0; dy++) for (let dz = -1; dz <= 1 && found < 0; dz++) {
        const b = H.get((x + dx) + "," + (y + dy) + "," + (z + dz)); if (!b) continue;
        for (const j of b) if (Math.abs(P[j * 3] - P[i * 3]) <= tol && Math.abs(P[j * 3 + 1] - P[i * 3 + 1]) <= tol && Math.abs(P[j * 3 + 2] - P[i * 3 + 2]) <= tol) { found = j; break; } }
      if (found >= 0) rep[i] = rep[found]; else { rep[i] = i; const k = x + "," + y + "," + z; (H.get(k) || H.set(k, []).get(k)).push(i); }
    }
    const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let t = 0; t < T.length; t += 3) { const a = find(rep[T[t]]), b = find(rep[T[t + 1]]), c = find(rep[T[t + 2]]); if (a !== b) par[a] = b; const b2 = find(b); if (find(c) !== b2) par[find(c)] = b2; }
    const used = new Uint8Array(n); for (let t = 0; t < T.length; t++) used[T[t]] = 1;
    const groups = new Map(); let welded = 0;
    for (let i = 0; i < n; i++) { if (rep[i] === i) welded++; if (!used[i] && T.length) continue; const r = find(rep[i]); (groups.get(r) || groups.set(r, []).get(r)).push(i); }
    const parts = Array.from(groups.values()).sort((a, b) => b.length - a.length).map(v => ({ n: v.length, verts: Int32Array.from(v) }));
    const id = new Int32Array(n).fill(-1); parts.forEach((p, k) => { for (const i of p.verts) id[i] = k; });
    return { id, parts, welded, rep };
  }

  // a piece's kind from its shape and where it sits on the body (L: the garment core's bodyLandmarks of the body it is on,
  // P the piece's points in the same frame, model units, the figure facing +z). Sizes are fractions of the body's height,
  // so a child is read the same as a man. Returns { kind, why } (break kindguess: always "soft")
  function guessKind(P, L, bodyP, u) {
    if (BRK === "kindguess") return { kind: "soft", why: "not guessed" };
    const H = L.H, n = P.length / 3; if (!n) return { kind: "none", why: "empty" };
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = P[i * 3 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
    const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], big = Math.max(...ext), yl = (lo[1] - L.ly) / H, yh = (hi[1] - L.ly) / H;
    // round the trunk: from how many of 36 directions about the trunk's middle at the piece's height it is seen
    const ringSeen = () => { const ym = (lo[1] + hi[1]) / 2, m = L.mid(Math.max(L.crotch, Math.min(L.armpit, ym))), seen = new Uint8Array(36);
      for (let i = 0; i < n; i++) { const a = Math.atan2(P[i * 3 + 2] - m[1], P[i * 3] - m[0]); seen[Math.min(35, Math.floor((a + Math.PI) / (2 * Math.PI) * 36))] = 1; }
      return seen.reduce((a, b) => a + b, 0); };
    // on the floor round a foot: its lowest point within 8% of the height of the ground, its top below the knee-ish 45%
    if (yl < 0.08 && yh < 0.45) return { kind: "footwear", why: "on the floor, up to " + Math.round(100 * yh) + "% of the height" };
    // a ring round the trunk, between the hip and the armpit, not tall
    if (lo[1] > L.crotch - 0.1 * H && hi[1] < L.armpit + 0.02 * H && ext[1] < 0.14 * H && ringSeen() >= 27) return { kind: "belt", why: "a ring round the trunk" };
    // over a shoulder: at the three shoulder stations (as the tunic read uses): all three on a side is a pelt, fewer a strap
    const mA = L.mid(L.armpit), wA = L.half(L.armpit + 0.01 * H); let best = 0;
    for (const sd of [1, -1]) { let st = 0;
      for (const f of [0.35, 0.6, 0.85]) { const xs = mA[0] + sd * f * wA; let topY = -Infinity; for (let i = 0; i < bodyP.length; i += 3) if (Math.abs(bodyP[i] - xs) < 0.01 * u && bodyP[i + 1] < L.neck) topY = Math.max(topY, bodyP[i + 1]);
        let c = 0; for (let i = 0; i < n; i++) if (Math.abs(P[i * 3] - xs) < 0.015 * u && P[i * 3 + 1] > topY - 0.01 * u && P[i * 3 + 1] < topY + 0.08 * u) c++; if (c > 5) st++; }
      best = Math.max(best, st); }
    if (best === 3) return { kind: "pelt", why: "wide over a shoulder" };
    if (best > 0 && big > 0.25 * H) return { kind: "strap", why: "long and narrow over a shoulder" };
    // small and compact, below the shoulders: rigid gear (a knife, a pouch, a buckle)
    if (big < 0.2 * H && hi[1] < L.shoulder) return { kind: "gear", why: "small and compact (" + Math.round(100 * big / H) + "% of the height)" };
    return { kind: "soft", why: "none of the above" };
  }

  // the garment's pattern from the label it was given while cutting (MeshShears names each piece's file after its label):
  // the label indexes MeshTailor's patterns, so a labelled cut is never asked about (Joel, 1 Dec 2026: "its automatic ...
  // anything unlabeled will ask"). Returns { family, shoulders, label } for a pattern MeshTailor has, { family, missing: true }
  // for a garment it has no pattern for yet, or null for no garment label (break labelindex: always null)
  const GARMENT_RULES = [
    // (a skirt or a kilt: cloth plan stage 5, 21 Dec 2026; break skirtlabel: no pattern for it, as before)
    ...(BRK === "skirtlabel" ? [] : [[/\b(under|over)?skirt|\bkilt/i, { family: "skirt", shoulders: "skirt" }]]),
    [/toga|one ?shoulder|sari/i, { family: "tunic", shoulders: "one" }],
    [/tunic|shirt|blouse|dress|gown|robe|smock|chemise|kirtle|tabard|frock|jerkin|vest|top\b/i, { family: "tunic", shoulders: "two" }],
    [/pants|trousers|breeches|shorts|leggings|skirt|kilt|loincloth|sleeve|hood|hat|cap\b|glove|mitten|coat|jacket/i, { missing: true }],
  ];
  function garmentByName(name) {
    if (BRK === "labelindex") return null;
    const s = String(name || "").replace(/[_\-.]+/g, " ");
    for (const [re, v] of GARMENT_RULES) { const m = s.match(re); if (m) return Object.assign({ label: m[0].toLowerCase() }, v, v.missing ? { family: m[0].toLowerCase() } : {}); }
    return null;
  }

  // ---------- step 4: the measures every fit is judged by ----------
  const GC = () => (typeof module !== "undefined" && module.exports ? require("./garment_core.js") : root.GarmentCore);
  // the best rigid move (rotation + shift) taking A onto B (Horn's quaternion method; idx: the points to use, all if left out)
  function bestRigid(A, B, idx) {
    const ids = idx || Array.from({ length: A.length / 3 }, (_, i) => i), n = ids.length, ca = [0, 0, 0], cb = [0, 0, 0];
    for (const i of ids) for (let c = 0; c < 3; c++) { ca[c] += A[i * 3 + c] / n; cb[c] += B[i * 3 + c] / n; }
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const i of ids) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) S[a][b] += (A[i * 3 + a] - ca[a]) * (B[i * 3 + b] - cb[b]);
    const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
    const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
    // largest eigenvector of the 4 x 4 (Jacobi)
    const M = N.map(r => r.slice()), V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    for (let sweep = 0; sweep < 30; sweep++) { let off = 0; for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += M[p][q] * M[p][q]; if (off < 1e-30) break;
      for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) { if (Math.abs(M[p][q]) < 1e-300) continue;
        const th = (M[q][q] - M[p][p]) / (2 * M[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), sn = t * c;
        for (let k = 0; k < 4; k++) { const a = M[k][p], b = M[k][q]; M[k][p] = c * a - sn * b; M[k][q] = sn * a + c * b; }
        for (let k = 0; k < 4; k++) { const a = M[p][k], b = M[q][k]; M[p][k] = c * a - sn * b; M[q][k] = sn * a + c * b; }
        for (let k = 0; k < 4; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - sn * b; V[k][q] = sn * a + c * b; } } }
    let bi = 0; for (let k = 1; k < 4; k++) if (M[k][k] > M[bi][bi]) bi = k;
    const [w, x, y, z] = [V[0][bi], V[1][bi], V[2][bi], V[3][bi]];
    const R = [[w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z]];
    const t = [0, 1, 2].map(r => cb[r] - (R[r][0] * ca[0] + R[r][1] * ca[1] + R[r][2] * ca[2]));
    const apply = (P, out) => { const O = out || new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { const a = P[i], b = P[i + 1], c = P[i + 2]; for (let r = 0; r < 3; r++) O[i + r] = R[r][0] * a + R[r][1] * b + R[r][2] * c + t[r]; } return O; };
    return { R, t, apply };
  }
  const quant = (arr, q) => { if (!arr.length) return 0; const a = Float64Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };
  // the points of each wall paired across it, read on the piece as drawn (a point and the nearest point facing the other way
  // within 3 cm): the thickness at those pairs is compared after a fit (a crushed boot's walls come together)
  function wallPairs(P, T, u, all) {
    const n = P.length / 3, N = new Float32Array(P.length);
    for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; for (const i of [a, b, c]) { N[i] += nx; N[i + 1] += ny; N[i + 2] += nz; } }
    for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
    const cs = 0.015 * u, grid = new Map(), key = (x, y, z) => x + "," + y + "," + z, g = v => Math.floor(v / cs);
    for (let i = 0; i < n; i++) { const k = key(g(P[i * 3]), g(P[i * 3 + 1]), g(P[i * 3 + 2])); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    const pairs = []; const step = all ? 1 : Math.max(1, Math.floor(n / 4000));
    for (let i = 0; i < n; i += step) { let best = -1, bd = 0.03 * u; const gx = g(P[i * 3]), gy = g(P[i * 3 + 1]), gz = g(P[i * 3 + 2]);
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (const j of grid.get(key(gx + dx, gy + dy, gz + dz)) || []) {
        if (N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] > -0.5) continue;
        const d = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]); if (d > 1e-6 * u && d < bd) { bd = d; best = j; } }
      if (best >= 0) pairs.push(i, best, bd); }
    return pairs;
  }
  // cells round the piece's own axis: per 1 cm of height and 64 directions round the middle of what is under it there, the
  // piece's outermost and innermost reach and the outermost reach of what is under it (body and lower layers). Under that the
  // ring form of the plan: belts, boots, a strap round the trunk; a pelt's top is read in step 9
  function cellsOf(P, under, u, opts, T) {
    const hy = (opts && opts.hstep || 0.01) * u, NA = 64; let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i + c]); hi[c] = Math.max(hi[c], P[i + c]); }
    const pad = 0.01 * u, yb = y => Math.floor((y - lo[1]) / hy), nY = yb(hi[1]) + 1;
    const inBox = (x, y, z) => x > lo[0] - pad && x < hi[0] + pad && z > lo[2] - pad && z < hi[2] + pad && y >= lo[1] && y <= hi[1];
    // the axis at each height: the middle of what is under the piece there
    const ax = Array.from({ length: nY }, () => [0, 0, 0]);
    for (const U of under) for (let i = 0; i < U.length; i += 3) if (inBox(U[i], U[i + 1], U[i + 2])) { const a = ax[yb(U[i + 1])]; a[0] += U[i]; a[1] += U[i + 2]; a[2]++; }
    for (let k = 0; k < nY; k++) { if (ax[k][2]) { ax[k][0] /= ax[k][2]; ax[k][1] /= ax[k][2]; } else ax[k] = null; }
    // (or one axis given: a half belt's box holds only half of what it goes round, so its own middle is off to one side)
    if (opts && opts.axis) for (let k = 0; k < nY; k++) ax[k] = [opts.axis[0], opts.axis[1], 1];
    for (let k = 0; k < nY; k++) if (!ax[k]) { let j = 1; while (!ax[k] && j < nY) { const a = ax[k - j] || ax[k + j]; if (a && a[2] !== undefined) ax[k] = [a[0], a[1], a[2]]; j++; } }
    const cell = (x, y, z) => { const k = yb(y); if (k < 0 || k >= nY || !ax[k]) return -1; const a = Math.atan2(z - ax[k][1], x - ax[k][0]); return k * NA + Math.min(NA - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * NA)); };
    const rad = (x, y, z) => { const k = yb(y); return Math.hypot(x - ax[k][0], z - ax[k][1]); };
    const pMax = new Map(), pMin = new Map(), uMax = new Map(), fine = new Map(), uOut = new Map(), FA = 4 * NA;
    const fcell = (x, y, z) => { const k = yb(y); const a = Math.atan2(z - ax[k][1], x - ax[k][0]); return k * FA + Math.min(FA - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * FA)); };
    for (let i = 0; i < P.length; i += 3) { const c = cell(P[i], P[i + 1], P[i + 2]); if (c < 0) continue; const r = rad(P[i], P[i + 1], P[i + 2]); pMax.set(c, Math.max(pMax.has(c) ? pMax.get(c) : -Infinity, r)); pMin.set(c, Math.min(pMin.has(c) ? pMin.get(c) : Infinity, r));
      const f = fcell(P[i], P[i + 1], P[i + 2]); fine.set(f, Math.max(fine.has(f) ? fine.get(f) : -Infinity, r)); }
    // the piece's triangles by cell (every cell between their corners'), for the look outward from each point under it
    const triAt = new Map();
    if (T && T.length) for (let t = 0; t < T.length; t += 3) { const ks = [], as = [];
      for (let q = 0; q < 3; q++) { const j = T[t + q] * 3, k = yb(P[j + 1]); if (k < 0 || k >= nY || !ax[k]) { ks.length = 0; break; } ks.push(k); as.push(Math.floor((Math.atan2(P[j + 2] - ax[k][1], P[j] - ax[k][0]) + Math.PI) / (2 * Math.PI) * NA)); }
      if (ks.length < 3) continue; const k0 = Math.min(...ks), k1 = Math.max(...ks); let a0 = Math.min(...as), a1 = Math.max(...as); if (a1 - a0 > NA / 2) { const w = as.map(a => a < NA / 2 ? a + NA : a); a0 = Math.min(...w); a1 = Math.max(...w); }
      for (let k = k0; k <= k1; k++) for (let a = a0 - 1; a <= a1 + 1; a++) { const c = k * NA + ((a % NA) + NA) % NA; (triAt.get(c) || triAt.set(c, []).get(c)).push(t); } }
    // from a point under the piece, straight out from the axis: does it meet the piece at all (Moller-Trumbore)
    const rayHits = (x, y, z, c) => { const k = yb(y); let dx = x - ax[k][0], dz = z - ax[k][1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      for (const t of triAt.get(c) || []) { const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3;
        const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[d] - P[a], P[d + 1] - P[a + 1], P[d + 2] - P[a + 2]];
        const pv = [-dz * e2[1], dz * e2[0] - dx * e2[2], dx * e2[1]];   // dir x e2, dir = (dx, 0, dz)
        const det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2]; if (Math.abs(det) < 1e-18) continue;
        const iv = 1 / det, tv = [x - P[a], y - P[a + 1], z - P[a + 2]], uu = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) * iv; if (uu < -1e-6 || uu > 1 + 1e-6) continue;
        const qv = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]], vv = (dx * qv[0] + dz * qv[2]) * iv; if (vv < -1e-6 || uu + vv > 1 + 1e-6) continue;
        const dist = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) * iv; if (dist > -0.0005 * u) return true; }
      return false; };
    for (const U of under) for (let i = 0; i < U.length; i += 3) { if (!inBox(U[i], U[i + 1], U[i + 2])) continue; const c = cell(U[i], U[i + 1], U[i + 2]); if (c < 0 || !pMax.has(c)) continue; const r = rad(U[i], U[i + 1], U[i + 2]);
      if (r > pMax.get(c) + 0.01 * u) continue;   // (more than 1 cm past the piece is beside it, not under it: the other foot was 12 mm off a boot)
      if (T && T.length) { if (!rayHits(U[i], U[i + 1], U[i + 2], c)) uOut.set(c, (uOut.get(c) || 0) + 1); }   // seen from outside: nothing of the piece on the way out
      else { const f = fcell(U[i], U[i + 1], U[i + 2]), lim = fine.has(f) ? fine.get(f) : pMax.get(c); if (r > lim + 0.0005 * u) uOut.set(c, (uOut.get(c) || 0) + 1); }
      uMax.set(c, Math.max(uMax.has(c) ? uMax.get(c) : -Infinity, r)); }
    return { pMax, pMin, uMax, uOut, NA, nY, y0: lo[1], hy };
  }
  // measureWorn(inp): how well a piece sits. inp: { P (now), T, src (as drawn; null = same as P), u, field (the body's
  // D.BodyField), under: [Float32Array] what lies beneath (body points, garment, lower layers), rigid, secs }
  // Returns { inside, cells, show, showShare, showCells, gapP50, gapP90, sunkP90, stretchP95, stretchMax, thickP95, flipped,
  // parts, partsSrc, crossings, crossingsSrc, rigidErr, secs } with lengths in mm (show: footprint cells where what is under
  // the piece reaches out past the piece itself: seen from outside, the cloth or skin shows through)
  function measureWorn(inp) {
    const t0 = Date.now(), u = inp.u || 1, P = inp.P, T = inp.T || new Uint32Array(0), S = inp.src || P, mm = v => 1000 * v / u, out = {};
    out.inside = inp.field && BRK !== "noinside" ? inp.field.insideCount(P, 0.001 * u) : 0;   // (break noinside)
    const C = cellsOf(P, inp.under || [], u, inp.axis ? { axis: inp.axis } : null, T), gaps = [], showCells = [];
    let show = 0, cells = 0;
    for (const [c, mx] of C.pMax) { if (!C.uMax.has(c)) continue; cells++; const um = C.uMax.get(c); if (C.uOut.has(c) && BRK !== "noshow" /* break noshow */) { show++; showCells.push(c); } gaps.push(mm(C.pMin.get(c) - um)); }
    out.cells = cells; out.show = show; out.showShare = cells ? show / cells : 0; out.showCells = showCells; out.cellNA = C.NA; out.cellY0 = C.y0; out.cellH = C.hy;
    out.gapP50 = quant(gaps, 0.5); out.gapP90 = quant(gaps, 0.9); out.sunkP90 = -quant(gaps, 0.1);
    // edges: stretch after taking out one even scale
    if (T.length) { const r = []; for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k] * 3, b = T[t + (k + 1) % 3] * 3;
        const l0 = Math.hypot(S[a] - S[b], S[a + 1] - S[b + 1], S[a + 2] - S[b + 2]); if (l0 < 1e-9 * u) continue; r.push(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) / l0); }
      const sc = quant(r, 0.5) || 1, dev = r.map(v => Math.abs(v / sc - 1)); out.scale = sc; out.stretchP95 = quant(dev, 0.95); out.stretchMax = dev.reduce((a, b) => b > a ? b : a, 0); }
    else { out.scale = 1; out.stretchP95 = 0; out.stretchMax = 0; }
    // wall thickness at the pairs read on the piece as drawn
    { const pr = inp.pairs || (T.length ? wallPairs(S, T, u) : []), d = [];
      for (let k = 0; k < pr.length; k += 3) { const i = pr[k] * 3, j = pr[k + 1] * 3, l = Math.hypot(P[i] - P[j], P[i + 1] - P[j + 1], P[i + 2] - P[j + 2]); d.push(Math.abs(l / (pr[k + 2] * (out.scale || 1)) - 1)); }
      out.thickP95 = BRK === "nothick" ? 0 : quant(d, 0.95); out.pairs = pr.length / 3; }   // (break nothick)
    // faces turned over (after the piece's own best rigid turn is taken out)
    if (T.length) { const R = bestRigid(S, P).R; let f = 0;
      for (let t = 0; t < T.length; t += 3) { const n = Q => { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, e1 = [Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]], e2 = [Q[c] - Q[a], Q[c + 1] - Q[a + 1], Q[c + 2] - Q[a + 2]];
          return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; };
        const n0 = n(S), n1 = n(P), m0 = [0, 1, 2].map(r => R[r][0] * n0[0] + R[r][1] * n0[1] + R[r][2] * n0[2]); if (m0[0] * n1[0] + m0[1] * n1[1] + m0[2] * n1[2] < 0) f++; }
      out.flipped = f; }
    else out.flipped = 0;
    if (T.length) { out.parts = pieceParts(P, T, 0.0005 * u).parts.length; out.partsSrc = inp.partsSrc !== undefined ? inp.partsSrc : pieceParts(S, T, 0.0005 * u).parts.length;
      if (!inp.noCross) { const G = GC(); out.crossings = G.selfCrossings(P, T); out.crossingsSrc = inp.crossingsSrc !== undefined ? inp.crossingsSrc : G.selfCrossings(S, T); } }
    // a rigid piece: how far it is from a rigid move of itself as drawn, as a share of its size
    { const m = bestRigid(S, P), Q = m.apply(S); let e = 0, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) { e += (P[i] - Q[i]) ** 2 + (P[i + 1] - Q[i + 1]) ** 2 + (P[i + 2] - Q[i + 2]) ** 2; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], S[i + c]); hi[c] = Math.max(hi[c], S[i + c]); } }
      out.rigidErr = BRK === "norigid" ? 0 : Math.sqrt(e / Math.max(1, P.length / 3)) / (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1); }   // (break norigid)
    // seated on what is under it (any shape, not only round the trunk): how high the piece's underside is above the body and
    // the lower layers (per 1.5 cm neighbourhood, the lowest point), and how many points are below the top of what is under
    // them (the cloth comes through the piece there)
    if (inp.field && inp.layers) { const hf = heightField(inp.field, inp.layers, u), n = P.length / 3, st = Math.max(1, Math.floor(n / 6000)), ids = [], hv = [];
      for (let i = 0; i < n; i += st) { ids.push(i); hv.push(hf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); }
      let below = 0; for (const h of hv) if (h < -0.0005 * u) below++; out.below = Math.round(below * st);
      const cs = 0.015 * u, g = new Map(); ids.forEach((i, j) => { const k = Math.floor(P[i * 3] / cs) + "," + Math.floor(P[i * 3 + 1] / cs) + "," + Math.floor(P[i * 3 + 2] / cs); g.set(k, Math.min(g.has(k) ? g.get(k) : Infinity, hv[j])); });
      const seat = Array.from(g.values()).filter(isFinite).map(mm); out.seatP50 = quant(seat, 0.5); out.seatP90 = quant(seat, 0.9); out.seatP10 = quant(seat, 0.1); }
    out.secs = (Date.now() - t0) / 1000;
    return out;
  }

  // ---------- step 5: the smooth seat (B), shared by every soft piece ----------
  // how high a point is above everything under it: the body (its distance field) and each lower layer (the nearest of its
  // points, the height taken along the body's way out there, so an open garment needs no facing). Negative: under or inside
  function heightField(field, layers, u) {
    const cs = 0.02 * u, grids = layers.map(L => { const g = new Map(); for (let i = 0; i < L.length; i += 3) { const k = Math.floor(L[i] / cs) + "," + Math.floor(L[i + 1] / cs) + "," + Math.floor(L[i + 2] / cs); (g.get(k) || g.set(k, []).get(k)).push(i); } return g; });
    const s = [0, 0, 0, 0];
    return (x, y, z, out) => { field.sample(x, y, z, s); let h = s[0], nx = s[1], ny = s[2], nz = s[3]; if (!isFinite(h)) { h = 1e9; nx = 0; ny = 0; nz = 0; }
      const gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs);
      layers.forEach((L, li) => { let bd = Infinity, bi = -1; const g = grids[li];
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const i of g.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) { const d = (L[i] - x) ** 2 + (L[i + 1] - y) ** 2 + (L[i + 2] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
        if (bi < 0) return; const hl = (x - L[bi]) * nx + (y - L[bi + 1]) * ny + (z - L[bi + 2]) * nz; if (hl < h) h = hl; });
      if (out) { out[0] = nx; out[1] = ny; out[2] = nz; } return h; };
  }
  // seatSoft: a proximity wrap with a smoothed offset (Blender's Shrinkwrap + Surface Deform idea, Houdini point deform from a
  // coarse capture). Up to 1,200 handles spread over the piece; each reads how far the piece's underside within its footprint
  // is from what lies under it, and asks for the move that leaves it `clear` above; the asks are smoothed over the handles
  // (never less than a handle's own push, never more than its own pull), and every point takes the blend of its nearest
  // handles' moves. Both walls and every wrap move together, so a thick shell keeps its thickness (break seatpoint: each point
  // by its own need, the crush of 30 Nov); it pulls a floating piece in as well as pushing a sunk one out (break nopullin).
  // opts: { field, layers: [Float32Array], u, clear (mm, default 2), foot (footprint radius, fraction of height), smooth (the
  // same), H (the body's height), rounds }
  function seatSoft(P0, opts) {
    const u = opts.u || 1, H = opts.H || 1.75 * u, clear = (opts.clear === undefined ? 2 : opts.clear) / 1000 * u, rf = (opts.foot || 0.015) * H, rs = (opts.smooth || 0.025) * H;
    const hf = heightField(opts.field, opts.layers || [], u), n = P0.length / 3, P = new Float32Array(P0), nrm = [0, 0, 0];
    if (BRK === "seatpoint") { for (let r = 0; r < (opts.rounds || 3); r++) for (let i = 0; i < n; i++) { const h = hf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nrm), m = clear - h; if (m <= 0) continue; P[i * 3] += m * nrm[0]; P[i * 3 + 1] += m * nrm[1]; P[i * 3 + 2] += m * nrm[2]; } return { P, handles: n }; }
    // handles: one point per voxel, voxel sized for about 1,200
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i * 3 + c]); hi[c] = Math.max(hi[c], P[i * 3 + c]); }
    let vs = Math.max(0.004 * u, Math.cbrt(((hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) || 1e-9) / 1200)), hs = [];
    for (let tries = 0; tries < 8; tries++) { const seen = new Map(); hs = []; for (let i = 0; i < n; i++) { const k = Math.floor(P[i * 3] / vs) + "," + Math.floor(P[i * 3 + 1] / vs) + "," + Math.floor(P[i * 3 + 2] / vs); if (!seen.has(k)) { seen.set(k, 1); hs.push(i); } } if (hs.length <= 1500) break; vs *= 1.25; }
    const nh = hs.length, grid = (cs, ids, X) => { const g = new Map(); ids.forEach((i, j) => { const k = Math.floor(X[i * 3] / cs) + "," + Math.floor(X[i * 3 + 1] / cs) + "," + Math.floor(X[i * 3 + 2] / cs); (g.get(k) || g.set(k, []).get(k)).push(j); }); return g; };
    const near = (g, cs, X, ids, x, y, z, R) => { const out = [], r = Math.ceil(R / cs), gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs);
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (const j of g.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) { const i = ids[j], d = Math.hypot(X[i * 3] - x, X[i * 3 + 1] - y, X[i * 3 + 2] - z); if (d <= R) out.push([j, d]); }
      return out; };
    // the points each handle's footprint reads (a sample of the piece, up to 6,000)
    const st = Math.max(1, Math.floor(n / 6000)), samp = []; for (let i = 0; i < n; i += st) samp.push(i);
    const pairs = opts.T && opts.T.length && BRK !== "nopairs" ? (opts.pairs || wallPairs(P0, opts.T, u, true)) : null;
    // copies of one point (a seam or picture edge split in the file) always take one move, so a seam never opens (break seamopen)
    const wrep = opts.T && BRK !== "seamopen" ? pieceParts(P0, opts.T, 0.0001 * u).rep : null, same = mv => { if (wrep) for (let i = 0; i < n; i++) { const r = wrep[i]; if (r !== i) for (let c = 0; c < 3; c++) mv[i * 3 + c] = mv[r * 3 + c]; } };
    for (let round = 0; round < (opts.rounds || 3); round++) {
      const hsY = grid(rf, samp, P), hh = new Float64Array(samp.length), hn = new Float64Array(samp.length * 3);
      samp.forEach((i, j) => { hh[j] = hf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nrm); hn[j * 3] = nrm[0]; hn[j * 3 + 1] = nrm[1]; hn[j * 3 + 2] = nrm[2]; });
      const need = new Float64Array(nh), dir = new Float64Array(nh * 3);
      for (let k = 0; k < nh; k++) { const i = hs[k]; let mn = Infinity, bj = -1; for (const [j] of near(hsY, rf, P, samp, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], rf)) if (hh[j] < mn) { mn = hh[j]; bj = j; }
        if (bj < 0) { need[k] = 0; continue; } need[k] = clear - mn; if (need[k] < 0 && BRK === "nopullin") need[k] = 0;
        dir[k * 3] = hn[bj * 3]; dir[k * 3 + 1] = hn[bj * 3 + 1]; dir[k * 3 + 2] = hn[bj * 3 + 2]; }
      // smoothed over the handles: a Gaussian mean, never less than a handle's own push nor more than its own pull
      const gH = grid(rs, hs, P), sm = new Float64Array(nh), sd = new Float64Array(nh * 3);
      for (let k = 0; k < nh; k++) { const i = hs[k]; let w = 0, a = 0, dx = 0, dy = 0, dz = 0;
        for (const [j, d] of near(gH, rs, P, hs, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], rs)) { const wt = Math.exp(-(d * d) / (0.25 * rs * rs)); w += wt; a += wt * need[j]; dx += wt * dir[j * 3]; dy += wt * dir[j * 3 + 1]; dz += wt * dir[j * 3 + 2]; }
        sm[k] = w ? Math.max(a / w, need[k] > 0 ? need[k] : need[k]) : need[k]; if (need[k] > 0) sm[k] = Math.max(sm[k], need[k]); else sm[k] = Math.max(sm[k], need[k]);
        const l = Math.hypot(dx, dy, dz) || 1; sd[k * 3] = dx / l; sd[k * 3 + 1] = dy / l; sd[k * 3 + 2] = dz / l; }
      // every point: a Gaussian blend of the handles' moves within two widths (the width at least 1% of the height and two
      // handle spacings, so the two walls of a shell, a few mm apart, take the same move)
      const sg = Math.max(2 * vs, 0.01 * H), gP = grid(sg, hs, P), mv = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { let cand = near(gP, sg, P, hs, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 2 * sg); if (!cand.length) cand = near(gP, sg, P, hs, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 5 * sg);
        let w = 0; const m = [0, 0, 0];
        for (const [j, d] of cand) { const wt = Math.exp(-(d * d) / (sg * sg)) + 1e-12; w += wt; for (let c = 0; c < 3; c++) m[c] += wt * sm[j] * sd[j * 3 + c]; }
        if (w) for (let c = 0; c < 3; c++) mv[i * 3 + c] = m[c] / w; }
      // a point and its partner across the wall (read once on the piece as drawn) take the same move: the wall keeps its thickness
      if (pairs) for (let k = 0; k < pairs.length; k += 3) { const a = pairs[k] * 3, b = pairs[k + 1] * 3; for (let c = 0; c < 3; c++) { const m = 0.5 * (mv[a + c] + mv[b + c]); mv[a + c] = m; mv[b + c] = m; } }
      same(mv); let moved = 0; for (let i = 0; i < n * 3; i++) { P[i] += mv[i]; moved = Math.max(moved, Math.abs(mv[i])); }
      if (moved < 0.0002 * u) break;
    }
    // the last few points the smooth moves left under what they rest on (an edge curling round a shoulder's sharp turn) are
    // lifted out on their own, their wall partner with them: at most a few, and only out (break seatout: left inside)
    if (BRK !== "seatout") { const lift = new Float32Array(n * 3); let any = false;
      for (let i = 0; i < n; i++) { const h = hf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nrm); if (h < 0.5 * clear) { const m = clear - h; any = true; for (let c = 0; c < 3; c++) lift[i * 3 + c] = m * nrm[c]; } }
      if (any && pairs) for (let k = 0; k < pairs.length; k += 3) { const a = pairs[k] * 3, b = pairs[k + 1] * 3; for (let c = 0; c < 3; c++) { const m = Math.abs(lift[a + c]) > Math.abs(lift[b + c]) ? lift[a + c] : lift[b + c]; lift[a + c] = lift[b + c] = m; } }
      if (any) { same(lift); for (let i = 0; i < n * 3; i++) P[i] += lift[i]; } }
    return { P, handles: nh };
  }

  // fitRing (fitting plan step 6): a belt drawn onto the garment's crests as a ring. The piece is welded and split into
  // parts; a part seen from 27 of 36 directions round the waist is the ring, the rest (hangers, a buckle cut apart) ride it
  // rigidly (break beltparts: every part wrapped as ring). Each ring point keeps its angle, its height above the ring's lower
  // edge and its depth above the inner face; the ring moves to the band and its inner face goes onto the cloth's outermost
  // reach (its fold crests) over the middle 60% of its width, interpolated round the ring, plus 1.5 mm; a fold that still
  // rises through is lifted over. o: { clothX, clothT, band, field, u, clear (mm) }. Returns { P, ring, riders }
  function fitRing(A, T, o) {
    const u = o.u || 1, n = A.length / 3, G = GC(), clear = (o.clear === undefined ? 1.5 : o.clear) / 1000 * u, NA = 360, TAU = 2 * Math.PI;
    if (BRK === "oldbelt") return { P: G.fitBelt(A, o.clothX, o.band, u, o.clothT, o.field), ring: n, riders: 0, old: true };
    const pp = T && T.length ? pieceParts(A, T, 0.0005 * u) : { parts: [{ n, verts: Int32Array.from({ length: n }, (_, i) => i) }] };
    // the middle round which it goes: the cloth's middle over the piece's height (a belt cut in halves, front and back, has
    // its own middle off to one side); with no cloth there, the piece's own
    let cx = 0, cz = 0, py0 = Infinity, py1 = -Infinity; for (let i = 0; i < n; i++) { cx += A[i * 3] / n; cz += A[i * 3 + 2] / n; py0 = Math.min(py0, A[i * 3 + 1]); py1 = Math.max(py1, A[i * 3 + 1]); }
    { const C = o.clothX; let sx = 0, sz = 0, sn = 0; for (let i = 0; i < C.length; i += 3) if (C[i + 1] >= py0 && C[i + 1] <= py1) { sx += C[i]; sz += C[i + 2]; sn++; } if (sn >= 20) { cx = sx / sn; cz = sz / sn; } }
    // the parts: one seen from 27 of 36 directions round that middle is a ring; failing that, the largest seen from 9 or more
    // (a quarter round) is an arc of one (a half belt); the rest ride (break beltparts: every part wrapped)
    const isRing = new Uint8Array(n), riders = [], cov = pp.parts.map(part => { const seen = new Uint8Array(36); for (const i of part.verts) seen[Math.min(35, Math.floor((Math.atan2(A[i * 3 + 2] - cz, A[i * 3] - cx) + Math.PI) / TAU * 36))] = 1; let k = 0; for (const v of seen) k += v; return k; });
    let arc = false; const band = pp.parts.map((p2, k) => cov[k] >= 27 || BRK === "beltparts");
    if (!band.some(Boolean)) { let best = -1; pp.parts.forEach((p2, k) => { if (cov[k] >= 9 && (best < 0 || p2.n > pp.parts[best].n)) best = k; }); if (best >= 0) { band[best] = true; arc = true; } }
    pp.parts.forEach((part, k) => { if (band[k]) for (const i of part.verts) isRing[i] = 1; else riders.push(part.verts); });
    let nr = 0; for (let i = 0; i < n; i++) nr += isRing[i];
    // no part goes even a quarter round (a hanger or buckle cut as its own piece): not a ring, not wrapped
    if (!nr) return { P: new Float32Array(A), ring: 0, riders: riders.length, noRing: true };
    // (a whole ring goes round its own middle)
    if (!arc) { cx = cz = 0; for (let i = 0; i < n; i++) if (isRing[i]) { cx += A[i * 3] / nr; cz += A[i * 3 + 2] / nr; } }
    const binOf = a => (((a + Math.PI) / TAU * NA) % NA + NA) % NA, ang = new Float64Array(n), rad = new Float64Array(n);
    let y0 = Infinity, y1 = -Infinity, ym = 0;
    for (let i = 0; i < n; i++) { ang[i] = Math.atan2(A[i * 3 + 2] - cz, A[i * 3] - cx); rad[i] = Math.hypot(A[i * 3] - cx, A[i * 3 + 2] - cz); if (isRing[i]) { y0 = Math.min(y0, A[i * 3 + 1]); y1 = Math.max(y1, A[i * 3 + 1]); ym += A[i * 3 + 1] / nr; } }
    // a per-bin curve round the ring: gaps filled from the neighbours, then read by linear interpolation between bin centres
    const fill = (r, pick) => { for (let it = 0; it < NA; it++) { let left = 0; for (let b = 0; b < NA; b++) if (!isFinite(r[b])) { const l = r[(b + NA - 1) % NA], q = r[(b + 1) % NA]; if (isFinite(l) || isFinite(q)) r[b] = isFinite(l) && isFinite(q) ? pick(l, q) : isFinite(l) ? l : q; else left++; } if (!left) break; } return r; };
    const at = (r, a) => { const f = binOf(a) - 0.5, b = Math.floor(f), t = f - b; return r[(b + NA) % NA] * (1 - t) + r[(b + 1 + NA) % NA] * t; };
    const rin = new Float64Array(NA).fill(Infinity); for (let i = 0; i < n; i++) if (isRing[i]) { const b = Math.floor(binOf(ang[i])); rin[b] = Math.min(rin[b], rad[i]); }
    { const got = []; for (let b = 0; b < NA; b++) if (isFinite(rin[b])) got.push(b);
      for (let b = 0; b < NA; b++) if (!isFinite(rin[b])) { let l = got[got.length - 1] - NA, h = got[0] + NA; for (const g of got) { if (g < b) l = g; else { h = g; break; } } const t = (b - l) / (h - l); rin[b] = rin[(l + NA) % NA] * (1 - t) + rin[h % NA] * t; } }
    // (opened: a bin that caught only the outer wall, its inner point in the next bin, would read as a bump in the inner face)
    { const op = (X, f) => { const O = new Float64Array(NA); for (let b = 0; b < NA; b++) { let m = X[b]; for (let d = -2; d <= 2; d++) m = f(m, X[(b + d + NA) % NA]); O[b] = m; } return O; }; rin.set(op(op(rin, Math.min), Math.max));
      // (a braided or knotted belt's inner face is bumpy at the bins' scale: read against that, each point's height off it
      // jumped from bin to bin and the short edges of Tobb's braid stretched to 3 times their length (ring fit 32%, so it
      // stayed as drawn, on his cut tunic and on a made one). The inner face is eased over 6 mm of the way round; a belt whose
      // eased fit is not kept is fitted again as read (o.asRead: a smooth two-wall belt over a pelt); break beltbumps: as read)
      if (BRK !== "beltbumps" && !o.asRead) { let rm0 = 0; for (let b = 0; b < NA; b++) rm0 += rin[b] / NA; const hb = Math.max(2, Math.round(0.006 * u / Math.max(rm0, 1e-9) / TAU * NA));
        for (let it = 0; it < 3; it++) { const c2 = Float64Array.from(rin); for (let b = 0; b < NA; b++) { let sm = 0; for (let d = -hb; d <= hb; d++) sm += c2[(b + d + NA) % NA]; rin[b] = sm / (2 * hb + 1); } } } }
    // the band: the ring's middle onto the band's middle (no band: where it is)
    const dy = o.band ? (o.band[0] + o.band[1]) / 2 - ym : 0, w = y1 - y0, lo = y0 + dy + (o.onBody ? -0.05 : 0.2) * w, hi = y0 + dy + (o.onBody ? 1.05 : 0.8) * w;   // (on bare skin, its whole width: the body is not gathered)
    // the cloth's outermost reach per angle over the ring's middle, gaps filled between the angles read; then closed (the
    // largest within a fold's width, then the least of those): the ring bridges a gather's valley and rests on its crests,
    // but follows any wider shape (the small of the back); then eased round, never under that
    const S = o.clothX, R = new Float64Array(NA).fill(-Infinity), H = o.H || 1.75 * u;
    const take = (x, y, z) => { if (y < lo || y > hi) return; const b = Math.floor(binOf(Math.atan2(z - cz, x - cx))); R[b] = Math.max(R[b], Math.hypot(x - cx, z - cz)); };
    for (let i = 0; i < S.length; i += 3) take(S[i], S[i + 1], S[i + 2]);
    // (the cloth's faces read too, not only its points: a coarse cloth bulges between them)
    if (o.clothT) { const CT = o.clothT, k = 6; for (let t = 0; t < CT.length; t += 3) { const a = CT[t] * 3, b = CT[t + 1] * 3, c = CT[t + 2] * 3;
      if (Math.max(S[a + 1], S[b + 1], S[c + 1]) < lo || Math.min(S[a + 1], S[b + 1], S[c + 1]) > hi) continue;
      for (let i = 0; i <= k; i++) for (let j = 0; i + j <= k; j++) { const wa = i / k, wb = j / k, wc = 1 - wa - wb; take(wa * S[a] + wb * S[b] + wc * S[c], wa * S[a + 1] + wb * S[b + 1] + wc * S[c + 1], wa * S[a + 2] + wb * S[b + 2] + wc * S[c + 2]); } } }
    const got = []; for (let b = 0; b < NA; b++) if (R[b] > -Infinity) got.push(b);
    if (!got.length) for (let b = 0; b < NA; b++) R[b] = rin[b] - clear;
    else for (let b = 0; b < NA; b++) if (R[b] === -Infinity) { let l = got[got.length - 1] - NA, h = got[0] + NA; for (const g of got) { if (g < b) l = g; else { h = g; break; } } const t = (b - l) / (h - l); R[b] = R[(l + NA) % NA] * (1 - t) + R[h % NA] * t; }
    let rm = 0; for (let b = 0; b < NA; b++) rm += R[b] / NA;
    const hw = BRK === "belttight" ? 0 : Math.max(1, Math.round((0.02 * H / Math.max(rm, 1e-9)) / TAU * NA)), win = (X, f) => { const O = new Float64Array(NA); for (let b = 0; b < NA; b++) { let m = X[b]; for (let d = -hw; d <= hw; d++) m = f(m, X[(b + d + NA) % NA]); O[b] = m; } return O; };
    const crest = win(win(R, Math.max), Math.min);
    for (let it = 0; it < (o.ease !== undefined ? o.ease : Math.round(hw * hw)); it++) { const c2 = Float64Array.from(crest); for (let b = 0; b < NA; b++) crest[b] = Math.max(crest[b], (c2[(b + NA - 1) % NA] + c2[b] + c2[(b + 1) % NA]) / 3); }
    // each point keeps its place along the band by length: a whole ring is let out or taken in evenly (its share of the way
    // round kept), an arc keeps its own length, laid along the new line from its middle (break beltangle: each point keeps its
    // angle instead, and the band stretches where the new line bends differently)
    const tgt = Float64Array.from(crest, v => v + clear), wrap = a => ((a + 3 * Math.PI) % TAU) - Math.PI, newAng = new Float64Array(n);
    let start = 0; if (arc) { const occ = new Uint8Array(NA); for (let i = 0; i < n; i++) if (isRing[i]) occ[Math.floor(binOf(ang[i]))] = 1; let run = 0, bestRun = -1, end = 0;
      for (let b = 0; b < 2 * NA; b++) { if (!occ[b % NA]) { run++; if (run > bestRun) { bestRun = run; end = b % NA; } } else run = 0; } start = (end + 1) % NA; }
    const cum = r => { const L = new Float64Array(NA + 1); for (let k = 0; k < NA; k++) { const b = (start + k) % NA, b1 = (b + 1) % NA, a0 = (b + 0.5) / NA * TAU, a1 = a0 + TAU / NA; L[k + 1] = L[k] + Math.hypot(r[b1] * Math.cos(a1) - r[b] * Math.cos(a0), r[b1] * Math.sin(a1) - r[b] * Math.sin(a0)); } return L; };
    const Ld = cum(rin), Ln = cum(tgt), posOf = a => (binOf(a) - 0.5 - start + 2 * NA) % NA, lenAt = (L, f) => { const k = Math.min(NA - 1, Math.floor(f)), t = f - k; return L[k] + (L[k + 1] - L[k]) * t; };
    const angAt = (L, len) => { len = Math.max(0, Math.min(L[NA] - 1e-12, len)); let lo2 = 0, hi2 = NA; while (hi2 - lo2 > 1) { const m = (lo2 + hi2) >> 1; if (L[m] <= len) lo2 = m; else hi2 = m; } const t = (len - L[lo2]) / ((L[lo2 + 1] - L[lo2]) || 1e-12); return wrap((start + lo2 + t + 0.5) / NA * TAU - Math.PI); };
    if (BRK === "beltangle") newAng.set(ang);
    else if (arc) { let f0 = Infinity, f1 = -Infinity; for (let i = 0; i < n; i++) if (isRing[i]) { const f = posOf(ang[i]); f0 = Math.min(f0, f); f1 = Math.max(f1, f); }
      const fm = (f0 + f1) / 2, d0 = lenAt(Ld, fm), n0 = lenAt(Ln, fm); for (let i = 0; i < n; i++) newAng[i] = isRing[i] ? angAt(Ln, n0 + lenAt(Ld, posOf(ang[i])) - d0) : ang[i]; }
    else { const k = Ln[NA] / Ld[NA], shareTo = (sh) => { sh = ((sh % 1) + 1) % 1; return angAt(Ln, sh * Ln[NA]); }; let best = 0, bestE = Infinity; void k;
      for (let kk = -40; kk <= 40; kk++) { const c = kk / 800; let e = 0; for (let i = 0; i < n; i += 7) if (isRing[i]) e += Math.abs(wrap(shareTo(lenAt(Ld, posOf(ang[i])) / Ld[NA] + c) - ang[i])); if (e < bestE) { bestE = e; best = c; } }
      for (let i = 0; i < n; i++) newAng[i] = isRing[i] ? shareTo(lenAt(Ld, posOf(ang[i])) / Ld[NA] + best) : ang[i]; }
    const P = new Float32Array(A);
    for (let i = 0; i < n; i++) { if (!isRing[i]) continue; const a2 = newAng[i], r = at(tgt, a2) + (rad[i] - at(rin, ang[i]));
      P[i * 3] = cx + r * Math.cos(a2); P[i * 3 + 1] = A[i * 3 + 1] + dy; P[i * 3 + 2] = cz + r * Math.sin(a2); }
    // each rider moved whole, as the ring points nearest it moved (best rigid fit of those)
    for (const vs of riders) { let mx = 0, my = 0, mz = 0; for (const i of vs) { mx += A[i * 3] / vs.length; my += A[i * 3 + 1] / vs.length; mz += A[i * 3 + 2] / vs.length; }
      const near = []; for (let i = 0; i < n; i++) if (isRing[i]) near.push([Math.hypot(A[i * 3] - mx, A[i * 3 + 1] - my, A[i * 3 + 2] - mz), i]);
      near.sort((a, b) => a[0] - b[0]); const idx = near.slice(0, 40).map(x => x[1]), m = bestRigid(A, P, idx), Q = m.apply(A);
      for (const i of vs) for (let c = 0; c < 3; c++) P[i * 3 + c] = Q[i * 3 + c];
      // (clearing a rider off the cloth under it, by swinging it on where it hangs, is step 7's rider fit)
 }
    return { P, ring: nr, riders: riders.length, isRing, c: [cx, cz], arc };
  }

  // ---------- step 8: boots (footwear) ----------
  // legMarks: the legs from the body's slices below the knee and a little over (4 mm grid, 6 mm apart), each leg followed
  // down from the top row by its nearest part, so neither the side of the body nor x = 0 is assumed. Returns { ly, H, legs:
  // [{ rows: [{ y, c: [x, z], pts }] (top down), sole (its foot's lowest point) }] }
  function legMarks(field, u, bodyP) {
    const G = GC(); let ly = Infinity, hy = -Infinity; for (let i = 1; i < bodyP.length; i += 3) { ly = Math.min(ly, bodyP[i]); hy = Math.max(hy, bodyP[i]); }
    const H = hy - ly, step = 0.006 * u, legs = [];
    for (let y = ly + 0.33 * H; y > ly + 0.002 * u; y -= step) { const ps = G.sliceParts(field, y, 0.004 * u).filter(p => p.n > 8);
      if (!legs.length) { if (ps.length < 2) continue; ps.slice(0, 2).forEach(p => legs.push({ rows: [{ y, c: [p.cx, p.cz], pts: p.pts }] })); continue; }
      for (const L of legs) { const last = L.rows[L.rows.length - 1].c; let best = null, bd = 0.08 * u;
        for (const p of ps) { const d = Math.hypot(p.cx - last[0], p.cz - last[1]); if (d < bd) { bd = d; best = p; } }
        if (best) L.rows.push({ y, c: [best.cx, best.cz], pts: best.pts }); } }
    // each foot's own lowest point (a foot lifted off the ground keeps its boot under it, not on the floor): the body's points
    // nearer this leg's lowest row than the other's, near the bottom
    for (const L of legs) { const r = L.rows[L.rows.length - 1]; L.sole = r.y; for (let i = 0; i < bodyP.length; i += 3) { if (bodyP[i + 1] > r.y + 0.02 * u) continue;
      let mine = true; for (const M of legs) { if (M === L) continue; const q = M.rows[M.rows.length - 1]; if (Math.hypot(bodyP[i] - q.c[0], bodyP[i + 2] - q.c[1]) < Math.hypot(bodyP[i] - r.c[0], bodyP[i + 2] - r.c[1])) mine = false; }
      if (mine) L.sole = Math.min(L.sole, bodyP[i + 1]); } }
    return { ly, H, step, legs };
  }
  // skinNear: the exact distance from the skin (the body's own triangles below yMax, binned on a 2 cm grid), signed by the face's
  // way out, and the way out from the nearest skin point: out = [d, nx, ny, nz]; false when no skin is within 2 cm. (The body's
  // distance field is read on a 1 cm grid: on a child's shin, a quarter of its radius, it was off by 2-3 mm and the boot was eased
  // for nothing)
  function skinNear(bodyP, bodyT, yMax, u) {
    const g = 0.02 * u, cells = new Map(), key = (a, b, c) => a + "," + b + "," + c, N = [], inc = [];
    for (let t = 0; t < bodyT.length; t += 3) { const a = bodyT[t] * 3, b = bodyT[t + 1] * 3, c = bodyT[t + 2] * 3; if (Math.min(bodyP[a + 1], bodyP[b + 1], bodyP[c + 1]) > yMax) continue;
      const e1 = [bodyP[b] - bodyP[a], bodyP[b + 1] - bodyP[a + 1], bodyP[b + 2] - bodyP[a + 2]], e2 = [bodyP[c] - bodyP[a], bodyP[c + 1] - bodyP[a + 1], bodyP[c + 2] - bodyP[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(n[0], n[1], n[2]) || 1; N[t / 3] = [n[0] / l, n[1] / l, n[2] / l]; inc.push(t);
      const lo = [0, 1, 2].map(k => Math.floor(Math.min(bodyP[a + k], bodyP[b + k], bodyP[c + k]) / g)), hi = [0, 1, 2].map(k => Math.floor(Math.max(bodyP[a + k], bodyP[b + k], bodyP[c + k]) / g));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z); (cells.get(k) || cells.set(k, []).get(k)).push(t); } }
    const cp = (px, py, pz, t) => { const A = bodyT[t] * 3, B = bodyT[t + 1] * 3, C = bodyT[t + 2] * 3, a = [bodyP[A], bodyP[A + 1], bodyP[A + 2]], b = [bodyP[B], bodyP[B + 1], bodyP[B + 2]], c = [bodyP[C], bodyP[C + 1], bodyP[C + 2]], p = [px, py, pz];
      const sub = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]], dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], ad = (x, y, s2) => [x[0] + s2 * y[0], x[1] + s2 * y[1], x[2] + s2 * y[2]];
      const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return a;
      const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return b; const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return ad(a, ab, d1 / (d1 - d3));
      const cpp = sub(p, c), d5 = dot(ab, cpp), d6 = dot(ac, cpp); if (d6 >= 0 && d5 <= d6) return c; const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return ad(a, ac, d2 / (d2 - d6));
      const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return ad(b, sub(c, b), (d4 - d3) / ((d4 - d3) + (d5 - d6)));
      const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]; };
    // inside or not by counting the skin crossed along three level rays (the majority): for a point whose nearest skin is where
    // faces of both sides meet (a body joined from pieces, its foot's two sides touching at a point), where no normal can tell
    const crossings = (x, y, z, ax) => { let c = 0; const o = ax === 2 ? 2 : 0, q = ax === 2 ? 0 : 2, sg = ax === 1 ? -1 : 1;
      for (const t of inc) { const A = bodyT[t] * 3, B = bodyT[t + 1] * 3, C = bodyT[t + 2] * 3, y0 = bodyP[A + 1] - y, q0 = bodyP[A + q] - (q ? z : x), y1 = bodyP[B + 1] - y, q1 = bodyP[B + q] - (q ? z : x), y2 = bodyP[C + 1] - y, q2 = bodyP[C + q] - (q ? z : x);
        const d = (y1 - y0) * (q2 - q0) - (y2 - y0) * (q1 - q0); if (Math.abs(d) < 1e-18) continue; const l1 = (-y0 * (q2 - q0) + (y2 - y0) * q0) / d, l2 = (-(y1 - y0) * q0 + y0 * (q1 - q0)) / d;
        if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue; const h = bodyP[A + o] + l1 * (bodyP[B + o] - bodyP[A + o]) + l2 * (bodyP[C + o] - bodyP[A + o]); if (sg * (h - (o ? z : x)) > 0) c++; } return c & 1; };
    return (x, y, z, out) => { const ix = Math.floor(x / g), iy = Math.floor(y / g), iz = Math.floor(z / g); let bd = Infinity, bq = null, bt = -1; const seen = new Set(), near = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const L = cells.get(key(ix + a, iy + b, iz + c)); if (!L) continue;
        for (const t of L) { if (seen.has(t)) continue; seen.add(t); const q = cp(x, y, z, t), d = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2; near.push(t, d); if (d < bd) { bd = d; bq = q; bt = t; } } }
      if (!bq || bd > g * g) return false; const d = Math.sqrt(bd);
      // the side: by the faces that share the nearest point, each weighted by its angle there (an edge's two alike, a corner's
      // ring by their angles: the angle-weighted normal, whose side is always right), not the first face found (one face of a
      // corner can face away: a boot point 6 mm out read 6 mm inside; break skinsign)
      let n = N[bt / 3]; if (BRK !== "skinsign") { const e2 = (Math.sqrt(bd) + 1e-6 * u) ** 2, tol = 1e-6 * u, m = [0, 0, 0];
        for (let k = 0; k < near.length; k += 2) { if (near[k + 1] > e2) continue; const t = near[k], f = N[t / 3]; let w = Math.PI;
          for (let c = 0; c < 3; c++) { const A = bodyT[t + c] * 3; if (Math.hypot(bodyP[A] - bq[0], bodyP[A + 1] - bq[1], bodyP[A + 2] - bq[2]) > tol) continue;
            const B1 = bodyT[t + (c + 1) % 3] * 3, C1 = bodyT[t + (c + 2) % 3] * 3, p1 = [bodyP[B1] - bodyP[A], bodyP[B1 + 1] - bodyP[A + 1], bodyP[B1 + 2] - bodyP[A + 2]], p2 = [bodyP[C1] - bodyP[A], bodyP[C1 + 1] - bodyP[A + 1], bodyP[C1 + 2] - bodyP[A + 2]];
            w = Math.acos(Math.max(-1, Math.min(1, (p1[0] * p2[0] + p1[1] * p2[1] + p1[2] * p2[2]) / (Math.hypot(p1[0], p1[1], p1[2]) * Math.hypot(p2[0], p2[1], p2[2]) || 1)))); break; }
          m[0] += w * f[0]; m[1] += w * f[1]; m[2] += w * f[2]; }
        if (Math.hypot(m[0], m[1], m[2]) > 1e-9) n = m;
        if (d > 1e-7 * u) { let pos = 0, neg = 0; for (let k = 0; k < near.length; k += 2) if (near[k + 1] <= e2) { const f = N[near[k] / 3]; ((x - bq[0]) * f[0] + (y - bq[1]) * f[1] + (z - bq[2]) * f[2] >= 0) ? pos++ : neg++; }
          if (pos && neg) { const ins = crossings(x, y, z, 0) + crossings(x, y, z, 1) + crossings(x, y, z, 2) >= 2, vv = [(x - bq[0]) / d, (y - bq[1]) / d, (z - bq[2]) / d]; n = ins ? [-vv[0], -vv[1], -vv[2]] : vv; } } }
      let v = d > 1e-7 * u ? [(x - bq[0]) / d, (y - bq[1]) / d, (z - bq[2]) / d] : n;
      const sg = v[0] * n[0] + v[1] * n[1] + v[2] * n[2] >= 0 ? 1 : -1; if (sg < 0) v = [-v[0], -v[1], -v[2]]; out[0] = sg * d; out[1] = v[0]; out[2] = v[1]; out[3] = v[2]; return true; };
  }
  const pca2 = pts => { let mx = 0, mz = 0; for (const p of pts) { mx += p[0]; mz += p[1]; } mx /= pts.length; mz /= pts.length; let a = 0, b = 0, c = 0;
    for (const p of pts) { const x = p[0] - mx, z = p[1] - mz; a += x * x; b += x * z; c += z * z; } const th = 0.5 * Math.atan2(2 * b, a - c), tr = (a + c) / 2, dt = Math.sqrt(((a - c) / 2) ** 2 + b * b); return { m: [mx, mz], e: [Math.cos(th), Math.sin(th)], long: (tr + dt) / Math.max(1e-18, tr - dt) }; };
  // fitFootwear (fitting plan step 8): each boot on its own leg, every cross-section moved as a whole (so wraps stay whole):
  // 1. turned about the up axis to the foot's own direction (past 6 degrees: a boot that fits reads up to about 3 off its foot; only when foot and sole are both clearly long: a round sole has no direction), 2. one even scale up to the foot's length (only
  // past 5%, capped 1.15), set over the foot, then moved level till its foot is over the foot (past 6 mm), 3. the sole stood 3 mm under its foot (into the ground), 4. each section above the ankle
  // shifted to where the shin sits in it (the shear: only where the leg would come through, never further than it must),
  // 5. eased out, both walls alike, where the leg would still come through (2 mm clear of the skin, at most 15 mm), smoothly round and
  // up the boot. o: { field (the body's D.BodyField), bodyP, bodyT (with it the skin is read exactly; without, from the field), u }. Returns { P, boots: [{ leg, turn (deg), scale, sole (mm),
  // shear (mm), ease (mm) }], legs }. Breaks: oldboot (the finish step's old fitBoot), bootpair (all parts one boot),
  // noshear, noease
  function fitFootwear(P0, T, o) {
    const u = o.u || 1, G = GC(), n = P0.length / 3, P = new Float32Array(P0), clear = 0.002 * u, NA = 48, slack = 0.001 * u;   // (2 mm clear of the skin; under 1 mm short is let be)
    if (BRK === "oldboot") { let mx = 0; for (let i = 0; i < P0.length; i += 3) mx += P0[i]; return { P: G.fitBoot(P0, o.bodyP, Math.sign(mx) || 1, o.field, u), boots: [], old: true }; }
    const LM = o.legs || legMarks(o.field, u, o.bodyP), ly = LM.ly, H = LM.H;
    if (LM.legs.length < 2) return { P, boots: [], note: "the legs could not be found" };
    // the boots: parts of at least 15% of the biggest; smaller bits (laces, a buckle) go with the nearest boot
    const pp = T && T.length ? pieceParts(P0, T, 0.0001 * u) : { parts: [{ n, verts: Int32Array.from({ length: n }, (_, i) => i) }] };
    const cen = vs => { let x = 0, y = 0, z = 0; for (const i of vs) { x += P0[i * 3]; y += P0[i * 3 + 1]; z += P0[i * 3 + 2]; } return [x / vs.length, y / vs.length, z / vs.length]; };
    let boots = pp.parts.filter(p => p.n >= 0.15 * pp.parts[0].n).map(p => ({ verts: Array.from(p.verts), c: cen(p.verts) }));
    if (BRK === "bootpair") boots = [{ verts: Array.from({ length: n }, (_, i) => i), c: cen(Array.from({ length: n }, (_, i) => i)) }];
    else for (const p of pp.parts) { if (p.n >= 0.15 * pp.parts[0].n) continue; const c = cen(p.verts); let b = boots[0], bd = Infinity; for (const q of boots) { const d = Math.hypot(c[0] - q.c[0], c[1] - q.c[1], c[2] - q.c[2]); if (d < bd) { bd = d; b = q; } } b.verts.push(...p.verts); }
    const rowAt = (L, y) => { let best = null, bd = Infinity; for (const r of L.rows) { const d = Math.abs(r.y - y); if (d < bd) { bd = d; best = r; } } return bd <= LM.step ? best : null; };
    const out = [];
    for (const b of boots) {
      const V = b.verts; let y0 = Infinity, y1 = -Infinity; for (const i of V) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
      // its leg: the one whose shin is nearest the boot's shaft (40-70% up the boot)
      const sh = V.filter(i => P[i * 3 + 1] > y0 + 0.4 * (y1 - y0) && P[i * 3 + 1] < y0 + 0.7 * (y1 - y0)), sc = cen(sh.length ? sh : V);
      let leg = 0, ld = Infinity; LM.legs.forEach((L, k) => { const r = rowAt(L, sc[1]) || L.rows[L.rows.length - 1]; const d = Math.hypot(r.c[0] - sc[0], r.c[1] - sc[2]); if (d < ld) { ld = d; leg = k; } });
      const L = LM.legs[leg], rep = { leg, turn: 0, scale: 1, slide: 0, sole: 0, shear: 0, ease: 0 };
      // 1-2. the foot: its rows in the lowest 3% of the height, its ankle 8% up
      const footPts = []; for (const r of L.rows) if (r.y < ly + 0.03 * H) footPts.push(...r.pts);
      const ank = rowAt(L, ly + 0.08 * H) || L.rows[L.rows.length - 1];
      const solePts = V.filter(i => P[i * 3 + 1] < y0 + 0.03 * H).map(i => [P[i * 3], P[i * 3 + 2]]);
      const bAnk = V.filter(i => Math.abs(P[i * 3 + 1] - (y0 + 0.08 * H)) < 0.006 * u), ba = bAnk.length ? cen(bAnk) : sc, bc = [ba[0], ba[2]];
      if (footPts.length > 20 && solePts.length > 20) {
        const f = pca2(footPts), s = pca2(solePts), toe = (q, c, e) => { let t = 0; for (const p of q) t += (p[0] - c[0]) * e[0] + (p[1] - c[1]) * e[1]; return t >= 0 ? e : [-e[0], -e[1]]; };
        const ef = toe(footPts, ank.c, f.e), es = toe(solePts, bc, s.e); let th = Math.atan2(es[0] * ef[1] - es[1] * ef[0], es[0] * ef[0] + es[1] * ef[1]);
        if (f.long > 2 && s.long > 2 && Math.abs(th) > 6 * Math.PI / 180 && Math.abs(th) < Math.PI / 3) { const cs = Math.cos(th), sn = Math.sin(th);
          for (const i of V) { const x = P[i * 3] - bc[0], z = P[i * 3 + 2] - bc[1]; P[i * 3] = bc[0] + cs * x - sn * z; P[i * 3 + 2] = bc[1] + sn * x + cs * z; } rep.turn = th * 180 / Math.PI; }
        // length along the foot's line, and where its middle is
        const ext = (q, c) => { let lo = Infinity, hi = -Infinity; for (const p of q) { const t = (p[0] - c[0]) * ef[0] + (p[1] - c[1]) * ef[1]; lo = Math.min(lo, t); hi = Math.max(hi, t); } return [lo, hi]; };
        const sp = V.filter(i => P[i * 3 + 1] < y0 + 0.03 * H).map(i => [P[i * 3], P[i * 3 + 2]]), fe = ext(footPts, ank.c), se = ext(sp, ank.c);
        let k = (fe[1] - fe[0] + 0.02 * u) / Math.max(1e-9, se[1] - se[0]); k = Math.max(1, Math.min(1.15, k)); if (!(k > 1.05)) k = 1;   // (only made bigger: a foot longer than the boot; a boot carried from a bigger body is sized by the carry)
        // (scaled about the sole's middle, which stays put: the boot is never slid along the foot, a sole longer at the toe is as drawn)
        const sm = (se[0] + se[1]) / 2, ox = ank.c[0] + ef[0] * sm, oz = ank.c[1] + ef[1] * sm;
        if (k !== 1) { for (const i of V) { P[i * 3] = ox + (P[i * 3] - ox) * k; P[i * 3 + 1] = y0 + (P[i * 3 + 1] - y0) * k; P[i * 3 + 2] = oz + (P[i * 3 + 2] - oz) * k; } rep.scale = k; }
        // and moved level so its foot is over the foot (the middle of the sole's points over the middle of the foot's, past 6 mm:
        // Tobb's boots were drawn on legs 4 cm nearer each other than his body's)
        { const sp2 = V.filter(i => P[i * 3 + 1] < y0 + 0.03 * H).map(i => [P[i * 3], P[i * 3 + 2]]), ep = [-ef[1], ef[0]];
          // (the middles of their reach along the foot and across it: a middle of points would follow how densely each is drawn)
          const mid = (q, e) => { let a = Infinity, b = -Infinity; for (const p of q) { const t = p[0] * e[0] + p[1] * e[1]; a = Math.min(a, t); b = Math.max(b, t); } return (a + b) / 2; };
          const da = mid(footPts, ef) - mid(sp2, ef), db = mid(footPts, ep) - mid(sp2, ep), dx = da * ef[0] + db * ep[0], dz = da * ef[1] + db * ep[1];
          if (BRK !== "nofootmove" && Math.hypot(dx, dz) > 0.006 * u) { for (const i of V) { P[i * 3] += dx; P[i * 3 + 2] += dz; } rep.slide = 1000 * Math.hypot(dx, dz) / u; } }
      }
      // 3. the sole 3 mm under its own foot's lowest point (into the ground when the foot stands on it)
      { let lo = Infinity; for (const i of V) lo = Math.min(lo, P[i * 3 + 1]); const dy = (BRK === "bootpair" ? ly : L.sole) - 0.003 * u - lo; for (const i of V) P[i * 3 + 1] += dy; rep.sole = 1000 * dy / u; y0 += dy; y1 += dy; }
      // the sections: 6 mm bins up the boot, each with the leg's reach and the boot's inner reach per angle about the leg's centre
      const skin = o.bodyT ? skinNear(o.bodyP, o.bodyT, y1 + 0.03 * u, u) : (x, y, z, out) => o.field.sample(x, y, z, out);
      const hb = 0.006 * u, nB = Math.max(1, Math.ceil((y1 - y0) / hb) + 1), bin = y => Math.max(0, Math.min(nB - 1, Math.floor((y - y0) / hb)));
      const legC = [], legR = [];
      for (let k = 0; k < nB; k++) { const y = y0 + (k + 0.5) * hb, r = rowAt(L, y); if (!r) { legC.push(null); legR.push(null); continue; }
        const R = new Float64Array(NA).fill(-1); for (const dk of [-1, 0, 1]) { const q = rowAt(L, y + dk * LM.step); if (!q) continue; for (const p of q.pts) { const a = Math.atan2(p[1] - r.c[1], p[0] - r.c[0]), j = Math.min(NA - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * NA)); R[j] = Math.max(R[j], Math.hypot(p[0] - r.c[0], p[1] - r.c[1])); } }
        legC.push(r.c); legR.push(R); }
      // (only from 2.5% of the height up, over the instep and ankle: the toes and sole are closed in the boot's own foot, sized by
      // steps 1-3; round them the nearest skin is under or over the point, and easing there stretched the toe's short edges by half)
      // per section and angle (about the leg's centre): how far the boot's nearest point is inside `clear` of the skin (the body's
      // distance field, not the slices' grid), and the skin's way out there (level part): a shift d of the section changes it by -d.n
      const inner = () => { const I = { pk: Array.from({ length: nB }, () => new Float64Array(NA).fill(-Infinity)), nx: Array.from({ length: nB }, () => new Float64Array(NA)), nz: Array.from({ length: nB }, () => new Float64Array(NA)) }, sm = [0, 0, 0, 0];
        for (const i of V) { const k = bin(P[i * 3 + 1]), c = legC[k]; if (!c || P[i * 3 + 1] < L.sole + 0.025 * H) continue; if (!skin(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], sm) || sm[0] > 0.03 * u) continue;
          const a = Math.atan2(P[i * 3 + 2] - c[1], P[i * 3] - c[0]), j = Math.min(NA - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * NA)), pk = clear - sm[0];
          const l = Math.hypot(sm[1], sm[3]); if (l < 0.5) continue;   // (skin facing up or down, under the foot or over the instep: a level move cannot clear it, the sole stands it)
          if (pk > I.pk[k][j]) { I.pk[k][j] = pk; I.nx[k][j] = sm[1] / l; I.nz[k][j] = sm[3] / l; } }
        return I; };
      const dirs = Array.from({ length: NA }, (_, j) => { const a = -Math.PI + (j + 0.5) / NA * 2 * Math.PI; return [Math.cos(a), Math.sin(a)]; });
      const pokeMax = (k, I, dx, dz) => { let m = -Infinity; for (let j = 0; j < NA; j++) { if (!isFinite(I.pk[k][j])) continue; m = Math.max(m, I.pk[k][j] - (dx * I.nx[k][j] + dz * I.nz[k][j])); } return m; };
      // 4. the shear: per section above the ankle, the shift (2 mm steps, up to 4 cm) that leaves the least leg coming through
      const D = Array.from({ length: nB }, () => [0, 0]);
      if (BRK !== "noshear") { const I = inner(), aY = ly + 0.06 * H;
        for (let k = 0; k < nB; k++) { const y = y0 + (k + 0.5) * hb; if (!legC[k] || y < aY) continue; const p0 = pokeMax(k, I, 0, 0); if (!(p0 > slack)) continue;
          let best = [0, 0], bv = p0; for (let a = -20; a <= 20; a++) for (let c = -20; c <= 20; c++) { const dx = a * 0.002 * u, dz = c * 0.002 * u, v = pokeMax(k, I, dx, dz); if (v < bv - 1e-9 || (Math.abs(v - bv) < 1e-9 && Math.hypot(dx, dz) < Math.hypot(best[0], best[1]))) { bv = v; best = [dx, dz]; } }
          if (bv < p0 - 0.0005 * u) { const w = Math.min(1, (y - aY) / (0.04 * H)); D[k] = [best[0] * w, best[1] * w]; } }
        // smoothed up the boot (each section's shift, never undone by its neighbours' none: a running max of size, then a mean)
        const avg = (A, w) => A.map((_, k) => { let sx = 0, sz = 0, c = 0; for (let d = -w; d <= w; d++) { const q = A[k + d]; if (!q) continue; sx += q[0]; sz += q[1]; c++; } return [sx / c, sz / c]; });
        for (let pass = 0; pass < 3; pass++) { const Sm = avg(D, 6); for (let k = 0; k < nB; k++) { const l0 = Math.hypot(D[k][0], D[k][1]), l1 = Math.hypot(Sm[k][0], Sm[k][1]); D[k] = l1 > 1e-12 && l0 > l1 ? [Sm[k][0] * l0 / l1, Sm[k][1] * l0 / l1] : Sm[k]; } }
        { const Sm = avg(D, 3); for (let k = 0; k < nB; k++) D[k] = Sm[k]; }
        for (const i of V) { const t = (P[i * 3 + 1] - y0) / hb - 0.5, k0 = Math.max(0, Math.min(nB - 1, Math.floor(t))), k1 = Math.min(nB - 1, k0 + 1), f = Math.max(0, Math.min(1, t - k0));
          P[i * 3] += D[k0][0] * (1 - f) + D[k1][0] * f; P[i * 3 + 2] += D[k0][1] * (1 - f) + D[k1][1] * f; }
        rep.shear = 1000 * Math.max(...D.map(d => Math.hypot(d[0], d[1]))) / u; }
      // 5. eased out where the leg would still come through
      if (BRK !== "noease") { const I = inner(), E = Array.from({ length: nB }, () => new Float64Array(NA));
        for (let k = 0; k < nB; k++) { if (!legC[k]) continue; for (let j = 0; j < NA; j++) { if (!isFinite(I.pk[k][j])) continue; { const pk = I.pk[k][j]; E[k][j] = pk > slack ? Math.min(0.015 * u, pk) : 0; } } }
        const smooth = (E2, axis) => { const O = E2.map(r => new Float64Array(NA));
          for (let k = 0; k < nB; k++) for (let j = 0; j < NA; j++) { let m = 0; for (let d = -1; d <= 1; d++) { const v = axis ? (E2[k + d] ? E2[k + d][j] : 0) : E2[k][(j + d + NA) % NA]; m = Math.max(m, v); } O[k][j] = m; }
          const O2 = O.map(r => new Float64Array(NA)); for (let k = 0; k < nB; k++) for (let j = 0; j < NA; j++) { let s = 0, c = 0; for (let d = -3; d <= 3; d++) { const v = axis ? (O[k + d] ? O[k + d][j] : null) : O[k][(j + d + NA) % NA]; if (v === null) continue; s += v; c++; } O2[k][j] = Math.max(E2[k][j], s / c); } return O2; };
        const Es = smooth(smooth(E, 0), 1); let mx = 0;
        // each cell's move: its ease along the skin's way out there (level part; where only the smoothing reached, straight out
        // from the leg's middle), the same for every point in it, so both walls move alike
        // (the way out smoothed over 5 x 5 cells, weighted by need, so neighbouring cells move alike and the walls stay together)
        const NX = Array.from({ length: nB }, () => new Float64Array(NA)), NZ = Array.from({ length: nB }, () => new Float64Array(NA));
        for (let k = 0; k < nB; k++) for (let j = 0; j < NA; j++) { let sx = 0, sz = 0; for (let dk = -2; dk <= 2; dk++) for (let dj = -2; dj <= 2; dj++) { const kk = k + dk, jj = (j + dj + NA) % NA; if (kk < 0 || kk >= nB) continue;
            const w = Math.max(0, E[kk][jj]) + 1e-6 * u, hasN = isFinite(I.pk[kk][jj]); sx += w * (hasN ? I.nx[kk][jj] : dirs[jj][0]); sz += w * (hasN ? I.nz[kk][jj] : dirs[jj][1]); }
          const l = Math.hypot(sx, sz) || 1; NX[k][j] = sx / l; NZ[k][j] = sz / l; }
        const VX = Es.map((r, k) => r.map((e, j) => e * NX[k][j])), VZ = Es.map((r, k) => r.map((e, j) => e * NZ[k][j]));
        for (const i of V) { const t = (P[i * 3 + 1] - y0) / hb - 0.5, k0 = Math.max(0, Math.min(nB - 1, Math.floor(t))), k1 = Math.min(nB - 1, k0 + 1), f = Math.max(0, Math.min(1, t - k0)), ca = legC[k0] || legC[k1], cb = legC[k1] || legC[k0]; if (!ca) continue; const c = [ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f];
          const a = (Math.atan2(P[i * 3 + 2] - c[1], P[i * 3] - c[0]) + Math.PI) / (2 * Math.PI) * NA - 0.5, j0 = ((Math.floor(a) % NA) + NA) % NA, j1 = (j0 + 1) % NA, g = a - Math.floor(a);
          const at = (A) => (A[k0][j0] * (1 - g) + A[k0][j1] * g) * (1 - f) + (A[k1][j0] * (1 - g) + A[k1][j1] * g) * f, mxv = at(VX), mzv = at(VZ), e = Math.hypot(mxv, mzv); if (e <= 0) continue;
          const fw = Math.max(0, Math.min(1, (P[i * 3 + 1] - (L.sole + 0.02 * H)) / (0.015 * H))); if (!fw) continue;
          P[i * 3] += fw * mxv; P[i * 3 + 2] += fw * mzv; mx = Math.max(mx, fw * e); }
        rep.ease = 1000 * mx / u; }
      out.push(rep);
    }
    return { P, boots: out, legs: LM };
  }

  // fitStrap (fitting plan step 9): a strap or baldric laid as a strap hangs, not pressed into every fold: read along its
  // length (stations every 1 cm, by the distance along the strap from one end), each station moved whole (so its width and
  // thickness are kept) along the way out of what lies under it: pulled in as far as the cloth lets it, taut over the fold
  // crests (each station lifted to the straight line between any two stations up to 15 cm apart, so it bridges the valleys
  // between crests instead of dipping in: break notaut follows the cloth), sagging under its weight between the crests it
  // rests on (2.5% of the span at the middle, at most 15 mm, as much of it as gravity presses toward what lies under: break nosag), and never
  // into the cloth (1 mm clear: break strapclear lets it 4 mm in). o: { sup (the height above what lies under it: clothField
  // or heightField, (x, y, z, out) -> h, out = the way out), u, clear }. Returns { P, rep: { len, stations, contacts, bridged
  // (mm, the most), sag (mm, the most), lift (mm, most out), pull (mm, most in) } }
  // rayHeights(surfs, u): how far a point is above the outermost of the given surfaces ([{ X, T }]) along a given way: the
  // line through the point that way, 6 cm either side; the last surface it crosses going out is the one under it.
  // Returns (x, y, z, d) -> height (less than nothing: under that surface), or null when the line meets none
  function rayHeights(surfs, u, up) {
    const cs = 0.02 * u, g = new Map(), tri = [];
    for (const S of surfs) { const X = S.X, T = S.T; for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, id = tri.length; tri.push([X[a], X[a + 1], X[a + 2], X[b], X[b + 1], X[b + 2], X[c], X[c + 1], X[c + 2]]);
      const lo = [0, 1, 2].map(k => Math.floor(Math.min(X[a + k], X[b + k], X[c + k]) / cs)), hi = [0, 1, 2].map(k => Math.floor(Math.max(X[a + k], X[b + k], X[c + k]) / cs));
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const key = i + "," + j + "," + k; (g.get(key) || g.set(key, []).get(key)).push(id); } } }
    const reach = 0.06 * u;
    return (x, y, z, d) => { const seen = new Set(); let best = -Infinity;
      for (let s = -reach; s <= reach + 1e-12; s += 0.01 * u) { const key = Math.floor((x + d[0] * s) / cs) + "," + Math.floor((y + d[1] * s) / cs) + "," + Math.floor((z + d[2] * s) / cs);
        for (const id of g.get(key) || []) { if (seen.has(id)) continue; seen.add(id); const q = tri[id], e1 = [q[3] - q[0], q[4] - q[1], q[5] - q[2]], e2 = [q[6] - q[0], q[7] - q[1], q[8] - q[2]];
          const pv = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2]; if (Math.abs(det) < 1e-18) continue;
          const tv = [x - q[0], y - q[1], z - q[2]], uu = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) / det; if (uu < 0 || uu > 1) continue;
          const qv = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]], vv = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) / det; if (vv < 0 || uu + vv > 1) continue;
          const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) / det; if (t >= -reach && t <= (up === undefined ? reach : up) && t > best) best = t; } }
      return best > -Infinity ? -best : null; };
  }
  function fitStrap(P0, T, o) {
    const u = o.u || 1, n = P0.length / 3, clear = (o.clear === undefined ? 0.001 : o.clear) * u, hs = 0.01 * u, P = new Float32Array(P0), sup = o.sup, nrm = [0, 0, 0];
    const rep0 = pieceParts(P0, T, 0.0001 * u).rep, adj = new Map(), add = (a, b) => { if (a === b) return; (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); };
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep0[T[t + e]], b = rep0[T[t + (e + 1) % 3]]; add(a, b); add(b, a); }
    const d3 = (a, b) => Math.hypot(P0[a * 3] - P0[b * 3], P0[a * 3 + 1] - P0[b * 3 + 1], P0[a * 3 + 2] - P0[b * 3 + 2]);
    const dij = src => { const D = new Float64Array(n).fill(Infinity); D[src] = 0; const hp = [[0, src]]; const push = x => { hp.push(x); let i = hp.length - 1; while (i) { const q = (i - 1) >> 1; if (hp[q][0] <= hp[i][0]) break; [hp[q], hp[i]] = [hp[i], hp[q]]; i = q; } };
      const pop = () => { const top = hp[0], last = hp.pop(); if (hp.length) { hp[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hp.length && hp[l][0] < hp[m][0]) m = l; if (r < hp.length && hp[r][0] < hp[m][0]) m = r; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; i = m; } } return top; };
      while (hp.length) { const [d, a] = pop(); if (d > D[a]) continue; for (const b of adj.get(a) || []) { const nd = d + d3(a, b); if (nd < D[b]) { D[b] = nd; push([nd, b]); } } } return D; };
    const far = D => { let b = -1, m = -1; for (let i = 0; i < n; i++) if (rep0[i] === i && isFinite(D[i]) && D[i] > m) { m = D[i]; b = i; } return b; };
    const S0 = dij(rep0[T[0]]), end = far(S0), S = dij(end);
    // (the distance from one end's corner reads the two sides of the strap up to 2 cm apart: each point then takes its place on
    // the line through the middles of 1 cm steps of that distance, three times over, so a cross-section keeps one place along the strap)
    const sG = new Float64Array(n); for (let i = 0; i < n; i++) sG[i] = S[rep0[i]]; let line;
    { let lg = 0; for (let i = 0; i < n; i++) if (isFinite(sG[i])) lg = Math.max(lg, sG[i]);
      const nb = Math.max(2, Math.ceil(lg / hs) + 1), M = Array.from({ length: nb }, () => [0, 0, 0, 0]);
      for (let i = 0; i < n; i++) if (isFinite(sG[i])) { const k = Math.min(nb - 1, Math.round(sG[i] / hs)); for (let c = 0; c < 3; c++) M[k][c] += P0[i * 3 + c]; M[k][3]++; }
      for (let k = 0; k < nb; k++) if (M[k][3]) for (let c = 0; c < 3; c++) M[k][c] /= M[k][3];
      for (let k = 0; k < nb; k++) if (!M[k][3]) { let a = k, b = k; while (a >= 0 && !M[a][3]) a--; while (b < nb && !M[b][3]) b++; const A = a >= 0 ? M[a] : M[b], B2 = b < nb ? M[b] : M[a], f = a >= 0 && b < nb ? (k - a) / (b - a) : 0; for (let c = 0; c < 3; c++) M[k][c] = A[c] + (B2[c] - A[c]) * f; }
      // (the middles smoothed along the strap, the ends kept: the steps mix cross-sections a little)
      // (near each end the steps run across the strap, its end's corners being up to a width apart in that distance: the line
      // there is carried on straight from the middle part; the width from the strap's area over its length, its two walls)
      { let A = 0; for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, e1 = [P0[b] - P0[a], P0[b + 1] - P0[a + 1], P0[b + 2] - P0[a + 2]], e2 = [P0[c] - P0[a], P0[c + 1] - P0[a + 1], P0[c + 2] - P0[a + 2]];
          A += 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]); }
        const e = Math.min(Math.floor((nb - 2) / 3), Math.ceil(A / (2 * Math.max(lg, 1e-9)) / hs));
        if (e > 0) { const a = M[e], a2 = M[e + 1], b = M[nb - 1 - e], b2 = M[nb - 2 - e];
          for (let k = 0; k < e; k++) for (let c = 0; c < 3; c++) M[k][c] = a[c] + (a[c] - a2[c]) * (e - k);
          for (let k = nb - e; k < nb; k++) for (let c = 0; c < 3; c++) M[k][c] = b[c] + (b[c] - b2[c]) * (k - (nb - 1 - e)); } }
      line = M.map(q => [q[0], q[1], q[2]]); for (let pass = 0; pass < 3; pass++) line = line.map((q, k) => { if (k === 0 || k === nb - 1) return q; const v = [0, 0, 0]; let c = 0; for (let d = -2; d <= 2; d++) { const w = line[k + d]; if (!w) continue; for (let j = 0; j < 3; j++) v[j] += w[j]; c++; } return v.map(x => x / c); });
      for (let i = 0; i < n; i++) { if (!isFinite(sG[i])) continue; const x = P0[i * 3], y = P0[i * 3 + 1], z = P0[i * 3 + 2]; let bd = Infinity, bs = sG[i];
        const kc = Math.round(sG[i] / hs), k0 = Math.max(0, kc - 5), k1 = Math.min(nb - 1, kc + 5);
        for (let k = k0; k < k1; k++) { const a = line[k], b = line[k + 1], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-18;
          const f = Math.max(k === 0 ? -3 : 0, Math.min(k + 2 >= nb ? 4 : 1, ((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / l2)), q = [a[0] + ab[0] * f - x, a[1] + ab[1] * f - y, a[2] + ab[2] * f - z], d = q[0] * q[0] + q[1] * q[1] + q[2] * q[2];
          if (d < bd) { bd = d; bs = (k + f) * hs; } }
        sG[i] = Math.max(0, bs); } }
    const sOf = i => sG[i];
    let len = 0; for (let i = 0; i < n; i++) if (isFinite(sOf(i))) len = Math.max(len, sOf(i));
    const nS = Math.max(2, Math.ceil(len / hs) + 1), C = Array.from({ length: nS }, () => [0, 0, 0, 0]), St = Array.from({ length: nS }, () => []);
    for (let i = 0; i < n; i++) { const s = sOf(i); if (!isFinite(s)) continue; const k = Math.min(nS - 1, Math.round(s / hs)); St[k].push(i); for (let c = 0; c < 3; c++) C[k][c] += P0[i * 3 + c]; C[k][3]++; }
    // (the stations' middles as drawn, each its own points' middle (Cd, with the folds it was drawn into), and the smoothed line
    // the points were placed on (C: the frames))
    const Cd = C.map(q => q[3] ? [q[0] / q[3], q[1] / q[3], q[2] / q[3]] : null);
    for (let k = 0; k < nS; k++) { const q = line[Math.min(line.length - 1, k)]; C[k][0] = q[0]; C[k][1] = q[1]; C[k][2] = q[2]; if (!Cd[k]) Cd[k] = q.slice(); }
    const tan = k => { const a = C[Math.max(0, k - 1)], b = C[Math.min(nS - 1, k + 1)], v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const Tg = C.map((_, k) => tan(k)), N = C.map((c, k) => { sup(c[0], c[1], c[2], nrm); const t = Tg[k], d = nrm[0] * t[0] + nrm[1] * t[1] + nrm[2] * t[2], v = [nrm[0] - d * t[0], nrm[1] - d * t[1], nrm[2] - d * t[2]], l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; });
    // (each station's way out: the cloth's under it, smoothed along the strap (it turns with every crease), so neighbouring
    // stations move alike)
    for (let pass = 0; pass < 3; pass++) { const M = N.map((_, k) => { const v = [0, 0, 0]; for (let d = -3; d <= 3; d++) { const q = N[k + d]; if (q) for (let c = 0; c < 3; c++) v[c] += q[c]; } const t = Tg[k], dd = v[0] * t[0] + v[1] * t[1] + v[2] * t[2]; for (let c = 0; c < 3; c++) v[c] -= dd * t[c]; const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }); for (let k = 0; k < nS; k++) N[k] = M[k]; }
    // full width (Joel 2 Dec, his pins on Tobb's strap: "does not join"): Meshy draws a strap thinner where another piece covers
    // it (Tobb's is 22 mm over the shoulder under the pelt, 35 to 40 mm in front and behind). Each station's width across the
    // strap; a station under 80% of the strap's full width (the 85th percentile of its stations, the last 2 cm at each end left
    // out) is spread about its middle to that width (2.5 times at most), eased over the stations round it, before it is fitted.
    // Break nowiden (flag o.noWiden): fitted as thin as drawn
    let widened = null;
    if (BRK !== "nowiden" && !o.noWiden && nS >= 10) {
      const B = Tg.map((t, k) => { const m = N[k]; return [m[1] * t[2] - m[2] * t[1], m[2] * t[0] - m[0] * t[2], m[0] * t[1] - m[1] * t[0]]; }), lat = (Q, i, k) => (Q[i * 3] - C[k][0]) * B[k][0] + (Q[i * 3 + 1] - C[k][1]) * B[k][1] + (Q[i * 3 + 2] - C[k][2]) * B[k][2];
      const lo = new Float64Array(nS).fill(Infinity), hi = new Float64Array(nS).fill(-Infinity);
      for (let k = 0; k < nS; k++) for (const i of St[k]) { const l = lat(P0, i, k); if (l < lo[k]) lo[k] = l; if (l > hi[k]) hi[k] = l; }
      const wd = Array.from(lo, (v, k) => hi[k] - v), mid = []; for (let k = 2; k < nS - 2; k++) if (isFinite(wd[k])) mid.push(wd[k]);
      if (mid.length >= 6) { mid.sort((a, b) => a - b); const full = mid[Math.floor(0.85 * (mid.length - 1))];
        const want = wd.map((v, k) => k >= 2 && k < nS - 2 && isFinite(v) && v > 0.25 * full && v < 0.8 * full ? Math.min(2.5, full / v) : 1);
        // (eased: each station takes the most of its neighbours' up to 3 away, falling off with distance, so the widening has no step)
        const sc = want.map((_, k) => { let m = 1; for (let d = -3; d <= 3; d++) { const v = want[k + d]; if (v && v > 1) m = Math.max(m, 1 + (v - 1) * (0.5 + 0.5 * Math.cos(Math.PI * Math.abs(d) / 4))); } return Math.min(m, want[k] > 1 ? want[k] : isFinite(wd[k]) && wd[k] > 0 ? Math.max(1, full / wd[k]) : 1); });
        if (sc.some(v => v > 1.01)) { const Q = new Float32Array(P0); let nw = 0, w0 = Infinity;
          for (let k = 0; k < nS; k++) if (sc[k] > 1.01) { nw++; w0 = Math.min(w0, wd[k]); const c = (lo[k] + hi[k]) / 2;
            for (const i of St[k]) { const f = (lat(P0, i, k) - c) * (sc[k] - 1); for (let j = 0; j < 3; j++) Q[i * 3 + j] += f * B[k][j]; } }
          P0 = Q; P.set(Q); widened = { stations: nw, from: 1000 * w0 / u, to: 1000 * full / u }; } } }
    // (each point's height over what lies under it along its station's way out: a station moved d that way rises exactly d)
    const rh = o.surfs ? rayHeights(o.surfs, u) : null, Dp = C.map(() => [0, 0, 0]), at = (Q, i, D, k) => rh ? rh(Q[i * 3] + D[0], Q[i * 3 + 1] + D[1], Q[i * 3 + 2] + D[2], N[k]) : sup(Q[i * 3] + D[0], Q[i * 3 + 1] + D[1], Q[i * 3 + 2] + D[2]);
    // the need per station: how far its lowest point must go out to be `clear` (less than nothing: how far it can come in)
    const need = D => St.map((v, k) => { if (!v.length) return null; let m = Infinity; for (const i of v) { const h = at(P0, i, D[k], k); if (h !== null) m = Math.min(m, h); } return isFinite(m) && m < 0.2 * u ? clear - m : null; });
    let r = need(Dp); for (let k = 0; k < nS; k++) if (r[k] === null) { let a = k, b = k; while (a >= 0 && r[a] === null) a--; while (b < nS && r[b] === null) b++; r[k] = a >= 0 && b < nS ? Math.max(r[a] === null ? -Infinity : r[a], r[b] === null ? -Infinity : r[b]) : a >= 0 ? r[a] : b < nS ? r[b] : 0; }
    if (BRK === "strapclear") r = r.map(v => v - 0.004 * u);
    // taut: the strap's line as drawn, less its long bends (the trunk's own: the line smoothed over 13 cm, four times), is how
    // much it wiggles in and out with the folds it was drawn into; the lowest it may go at each station is that wiggle plus the
    // need. The new line is the tightest one above those lows: each station lifted to the straight line between any two
    // stations up to 15 cm apart, so it rests on the crests and bridges the valleys between (break notaut: each station only its need)
    let Rf = Cd.map(c => c.slice(0, 3)); for (let pass = 0; pass < 4; pass++) Rf = Rf.map((q, k) => { const v = [0, 0, 0]; let c = 0; for (let d = -6; d <= 6; d++) { const w2 = Rf[k + d]; if (!w2) continue; for (let j = 0; j < 3; j++) v[j] += w2[j]; c++; } return v.map(x => x / c); });
    const off = Cd.map((c, k) => (c[0] - Rf[k][0]) * N[k][0] + (c[1] - Rf[k][1]) * N[k][1] + (c[2] - Rf[k][2]) * N[k][2]), lb = r.map((v, k) => off[k] + v);
    const sx = k => k * hs, span = 0.15 * u, w = Math.round(span / hs);
    const del = lb.map((v, k) => { if (BRK === "notaut") return r[k]; let m = v; for (let i = Math.max(0, k - w); i <= k; i++) for (let j = k; j <= Math.min(nS - 1, i + w); j++) { if (i === j) continue; const f = (sx(k) - sx(i)) / (sx(j) - sx(i)); m = Math.max(m, lb[i] + (lb[j] - lb[i]) * f); } return m - off[k]; });
    const contact = del.map((v, k) => v - r[k] < 0.0005 * u);
    let bridged = 0; for (let k = 0; k < nS; k++) bridged = Math.max(bridged, del[k] - r[k]);
    for (let k = 0; k < nS; k++) for (let c = 0; c < 3; c++) Dp[k][c] = del[k] * N[k][c];
    // the sag between the crests it rests on: straight down, less what lies along the strap
    let sagMax = 0;
    if (BRK !== "nosag") { const cs = []; for (let k = 0; k < nS; k++) if (contact[k]) cs.push(k);
      for (let q = 0; q + 1 < cs.length; q++) { const i = cs[q], j = cs[q + 1], L = sx(j) - sx(i); if (L < 0.03 * u) continue;
        for (let k = i + 1; k < j; k++) { const f = (sx(k) - sx(i)) / L, amt = Math.min(0.015 * u, 0.025 * L) * 4 * f * (1 - f), t = Tg[k], g = [t[1] * t[0], -1 + t[1] * t[1], t[1] * t[2]], gl = Math.hypot(g[0], g[1], g[2]); if (gl < 0.2) continue;
          // (only the part of it into what lies under: where that faces up (a shoulder, a sloping chest) the strap dips toward it
          // between the crests; where it is upright the strap is held flat against it and does not swing aside, which would bare
          // what it covered; and into it only as far as it bridged)
          const sn0 = (g[0] * N[k][0] + g[1] * N[k][1] + g[2] * N[k][2]) / gl * amt, sn = Math.max(-(del[k] - r[k]), Math.min(0, sn0)), sg = N[k].map(v => v * sn);
          for (let c = 0; c < 3; c++) Dp[k][c] += sg[c]; sagMax = Math.max(sagMax, Math.hypot(sg[0], sg[1], sg[2])); } } }
    // never into the cloth: what is still short (the frame's turns, the sag) made up along the way out, then smoothed (a running max)
    // (the moves eased along the strap once, a station each way: the tight line's corners on the crests would shear the walls)
    { const M = Dp.map((_, k) => { const v = [0, 0, 0]; let c = 0; for (let d = -1; d <= 1; d++) { const q = Dp[k + d]; if (!q) continue; for (let j = 0; j < 3; j++) v[j] += q[j]; c++; } return v.map(x => x / c); }); for (let k = 0; k < nS; k++) Dp[k] = M[k]; }
    // never into the cloth: what is still short made up along the way out, each shortfall spread over 3 stations each side
    // with a smooth fall-off (the most of any reaching a station), so the strap rises over a crest instead of kinking
    if (BRK !== "strapclear") for (let it = 0; it < 4; it++) { const r2 = need(Dp), up = r2.map(v => v !== null && v > 0.0002 * u ? v : 0); if (!up.some(v => v > 0)) break;
      const lf = up.map((_, j) => { let m = 0; for (let d = -3; d <= 3; d++) { const v = up[j + d]; if (v) m = Math.max(m, v * (0.5 + 0.5 * Math.cos(Math.PI * Math.abs(d) / 4))); } return m; });
      for (let k = 0; k < nS; k++) if (lf[k] > 0) for (let c = 0; c < 3; c++) Dp[k][c] += lf[k] * N[k][c]; }
    // (the last 2 cm at each end moved as one: the end's corners read up to a step apart along the strap)
    for (const [a, b] of [[0, 2], [nS - 1, nS - 3]]) if (b >= 0 && b < nS) { const lo = Math.min(a, b), hi = Math.max(a, b); for (let k = lo; k <= hi; k++) Dp[k] = Dp[b].slice(); }
    for (let i = 0; i < n; i++) { const s = sOf(i); if (!isFinite(s)) continue; const t = s / hs, k0 = Math.max(0, Math.min(nS - 1, Math.floor(t))), k1 = Math.min(nS - 1, k0 + 1), f = Math.max(0, Math.min(1, t - k0));
      for (let c = 0; c < 3; c++) P[i * 3 + c] += Dp[k0][c] * (1 - f) + Dp[k1][c] * f; }
    let lift = 0, pull = 0; for (let k = 0; k < nS; k++) { const v = Dp[k][0] * N[k][0] + Dp[k][1] * N[k][1] + Dp[k][2] * N[k][2]; lift = Math.max(lift, v); pull = Math.max(pull, -v); }
    return { P, W: widened ? P0 : null, rep: { widened, len: 1000 * len / u, stations: nS, contacts: contact.filter(Boolean).length, bridged: 1000 * bridged / u, sag: 1000 * sagMax / u, lift: 1000 * lift / u, pull: 1000 * pull / u }, C, N, S: sOf };
  }

  // fitWorn(inp): the single entry every accessory fit goes through, and what it measured. For now it calls the finish
  // step's old fits (fitBelt, fitBoot, gearOutside), so the numbers show today's state; the steps after this replace them
  // kind by kind. inp: { kind, P, T, rigid, u, cloth: { x, T, belt }, body: { P, field }, side }. Returns { P, report, method }
  // the rigid seat (the chain's second rung): the piece moved whole along the body's way out under it, so its lowest
  // neighbourhood sits `clear` above what is under it
  function rigidSeat(P0, opts) {
    const u = opts.u || 1, clear = (opts.clear === undefined ? 2 : opts.clear) / 1000 * u, hf = heightField(opts.field, opts.layers || [], u), n = P0.length / 3, st = Math.max(1, Math.floor(n / 3000)), nr = [0, 0, 0], hs = [], d = [0, 0, 0];
    for (let i = 0; i < n; i += st) { hs.push(hf(P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2], nr)); d[0] += nr[0]; d[1] += nr[1]; d[2] += nr[2]; }
    const l = Math.hypot(d[0], d[1], d[2]) || 1, m = clear - quant(hs, 0.02), P = new Float32Array(P0);
    for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) P[i + c] += m * d[c] / l;
    return { P };
  }
  // the graded seat (a pelt or pad drawn on a bigger or smaller figure): the piece moved whole, turned and graded (one scale,
  // 0.7 to 1.1) so its underside lies `clear` over what is under it: each round the underside points (of each pair across the
  // wall the one nearer what is under it) ask to move along the way out by their height less `clear`, the 40% asking most are
  // set aside (edges hanging past the shoulder; a point inside is never set aside: break gradetrim), and the best turn, shift and scale is taken (Horn, then the least-squares
  // scale). Never bends the piece, so it keeps its shape and thickness; the smooth seat then lays it down from there
  // (Tobb's pad, drawn on the wider Meshy shoulder, sat 65 mm off the tunic moved whole, 2 Dec; break nograde: not graded)
  function gradedSeat(P0, opts) {
    const u = opts.u || 1, clear = (opts.clear === undefined ? 2 : opts.clear) / 1000 * u, hf = heightField(opts.field, opts.layers || [], u), n = P0.length / 3;
    const partner = new Int32Array(n).fill(-1), pairs = opts.T && opts.T.length ? wallPairs(P0, opts.T, u, true) : null;
    if (pairs) for (let k = 0; k < pairs.length; k += 3) { partner[pairs[k]] = pairs[k + 1]; partner[pairs[k + 1]] = pairs[k]; }
    const st = Math.max(1, Math.floor(n / 3000)), samp = []; for (let i = 0; i < n; i += st) samp.push(i);
    const P = new Float32Array(P0), B = new Float32Array(n * 3), nr = [0, 0, 0], nr2 = [0, 0, 0]; let sTot = 1;
    for (let round = 0; round < 15; round++) {
      const pts = [], res = [];
      for (const i of samp) { const h = hf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nr); if (!(h < 1e8)) continue; const j = partner[i];
        if (j >= 0 && hf(P[j * 3], P[j * 3 + 1], P[j * 3 + 2], nr2) < h) continue;
        const r = h - clear; for (let c = 0; c < 3; c++) B[i * 3 + c] = P[i * 3 + c] - r * nr[c]; pts.push(i); res.push(r); }
      if (pts.length < 20) break;
      const lim = quant(BRK === "gradetrim" ? res.map(Math.abs) : res, 0.6), idx = pts.filter((_, k) => (BRK === "gradetrim" ? Math.abs(res[k]) : res[k]) <= lim); if (idx.length < 10) break;
      const rg = bestRigid(P, B, idx), ca = [0, 0, 0], cb = [0, 0, 0];
      for (const i of idx) for (let c = 0; c < 3; c++) { ca[c] += P[i * 3 + c] / idx.length; cb[c] += B[i * 3 + c] / idx.length; }
      const R = rg.R, rot = (x, y, z) => [R[0][0] * x + R[0][1] * y + R[0][2] * z, R[1][0] * x + R[1][1] * y + R[1][2] * z, R[2][0] * x + R[2][1] * y + R[2][2] * z];
      let num = 0, den = 0; for (const i of idx) { const a = rot(P[i * 3] - ca[0], P[i * 3 + 1] - ca[1], P[i * 3 + 2] - ca[2]); for (let c = 0; c < 3; c++) { num += a[c] * (B[i * 3 + c] - cb[c]); den += a[c] * a[c]; } }
      const s = Math.max(0.7 / sTot, Math.min(1.1 / sTot, den ? num / den : 1)); sTot *= s; let moved = 0;
      for (let i = 0; i < n; i++) { const a = rot(P[i * 3] - ca[0], P[i * 3 + 1] - ca[1], P[i * 3 + 2] - ca[2]); for (let c = 0; c < 3; c++) { const v = cb[c] + s * a[c]; moved = Math.max(moved, Math.abs(v - P[i * 3 + c])); P[i * 3 + c] = v; } }
      if (moved < 0.0005 * u) break;
    }
    // the piece as drawn at the same grade (what its stretch is judged against: grading is not stretch)
    const c0 = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) c0[c] += P0[i * 3 + c] / n;
    const S = new Float32Array(P0.length); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) S[i * 3 + c] = c0[c] + sTot * (P0[i * 3 + c] - c0[c]);
    return { P, scale: sTot, src: S };
  }
  // what a fit must never do (the chain falls back when it does): more points inside the body or under the layers than as drawn,
  // a face turned over, stretch past the cap (30% by default), more self-crossings (10 spare), a part split off
  function worse(m, m0, cap, ring) {
    // (ring === "whole": a piece moved whole (turned, shifted, one scale) cannot turn a face over or cross itself, so the
    // counts of those, which wander as the measure's grid moves (Tobb's pelt: 8 drawn, 29 moved whole), are not held against
    // it: his pelt fell back to the rigid seat 34 mm off the made tunic, 4 Dec; break wholecross)
    const why = [], whole = ring === "whole"; if (whole) ring = false;
    if (m.inside > m0.inside) why.push(m.inside + " points inside the body (as drawn " + m0.inside + ")");
    // (a ring is judged by what shows through it, not by points under the cloth: the skirt flaring out under a belt's lower
    // edge reads as under the cloth there, as it does on a real belt)
    // (the show-through count on a belt wanders by a fifth between fits that look the same (Tobb's front half: 54, 52, 53 of
    // about 110 as drawn, ring fit and rigid seat, 1 Dec), so a ring is turned down only past that; ring === "rigid" is a belt
    // moved whole, judged by the points under the cloth as well, as a rigid seat can leave a belt sunk in the gathers)
    // (and only when the share of its footprint showing rises too: a belt drawn sunk in the body covers few cells, so its count is
    // low however much of it shows: Mara's, 1,436 points in the body as drawn, 59 of 75 cells showing; ring fit clear of the body,
    // 105 of 271; it was turned down for the rigid seat, 862 points in the body and hidden in the tunic, 4 Dec; break showcount)
    if (ring && m.show > m0.show + Math.max(5, 0.2 * m0.show) && (BRK === "showcount" || (m.showShare || 0) > (m0.showShare || 0) + 0.05)) why.push(m.show + " spots showing through (as drawn " + m0.show + ")");
    if ((!ring || ring === "rigid") && m.below !== undefined && m.below > Math.max(m0.below || 0, 0) + 10) why.push(m.below + " points under the cloth (as drawn " + m0.below + ")");
    // (a ring of a few thousand faces laid round the gathers may turn one or two at a seam: up to 3 more than drawn are let by)
    if (!whole && m.flipped > m0.flipped + (ring ? 3 : 0)) why.push(m.flipped + " faces turned over");
    if (m.stretchP95 > cap) why.push("stretch " + (100 * m.stretchP95).toFixed(0) + "%");
    // (a belt's two walls drawn close cross here and there wherever it is laid: a ring is allowed up to twice as many as drawn)
    if (!whole && m.crossings !== undefined && m.crossings > (m0.crossings || 0) + (ring ? Math.max(10, m0.crossings || 0) : 10)) why.push(m.crossings + " self-crossings (as drawn " + m0.crossings + ")");
    if (m.parts !== undefined && m.parts !== m0.parts) why.push(m.parts + " parts (as drawn " + m0.parts + ")");
    return why;
  }
  // fitWorn(inp): the single entry every accessory fit goes through, and what it measured. Soft pieces (strap, pelt, other
  // soft) take the smooth seat, then the chain: kept only if it is not worse than the piece as drawn (break nokeep), else the
  // rigid seat, else as drawn, with the reason. Belts, boots and rigid gear still take the finish step's old fits (fitBelt,
  // fitBoot, gearOutside) until steps 6-8 replace them. A refit always starts from the piece as drawn (inp.P, kept with the
  // piece as q.fit.src), never from where the last fit left it (break refitdrift: from inp.now). inp: { kind, P, T, rigid, u,
  // cloth: { x, T, belt }, layers: [Float32Array] (lower layers besides the new garment), body: { P, field, H }, now, opts }
  function fitWorn(inp) {
    const G = GC(), u = inp.u || 1, F = inp.body.field, c = inp.cloth || {}, o = inp.opts || {}; let P, method, fellBack = null;
    const from = BRK === "refitdrift" && inp.now ? inp.now : inp.P;
    // (a pelt or other soft piece lies on what was fitted before it as well: the strap under Tobb's pelt; break layerorder: on the
    // garment alone, through the strap)
    const layers = (c.x ? [c.x] : []).concat(inp.layers || []).concat(BRK === "layerorder" || inp.kind === "strap" ? [] : (inp.under || []).filter(q => q && q.X).map(q => q.X));
    let axisOut = null, widenedRep = null, widenedSrc = null, gradedSrc = null; const measure = (Q, src) => measureWorn({ P: Q, src: src || inp.P, T: inp.T, u, field: F, under: [inp.body.P].concat(layers), layers, axis: axisOut, noCross: !inp.T || inp.T.length > 60000 });
    if (inp.kind === "belt") {   // (no garment yet: drawn onto the body)
      const ro = { clothX: c.x || inp.body.P, clothT: c.x ? c.T : inp.body.T || null, onBody: !c.x, field: c.x ? F : null, band: c.belt, u, H: inp.body.H };
      // (on a copy: the retry below starts again from the drawn place)
      let r = fitRing(new Float32Array(from), inp.T, ro); const so = { field: F, layers, u, H: inp.body.H, T: inp.T };
      if (r.noRing) { P = rigidSeat(inp.P, so).P; method = "rigid seat"; fellBack = "not a ring (no part goes round the waist): moved whole"; }
      else { P = r.P; method = r.old ? "old fitBelt" : "ring fit";
        // a ring fit worse than as drawn is not kept (the same chain as a soft piece's)
        // (judged on the ring alone: the riders are step 7's)
        const sub = (() => { if (!r.isRing || !r.riders) return null; const map = new Int32Array(r.isRing.length).fill(-1); let k = 0; for (let i = 0; i < map.length; i++) if (r.isRing[i]) map[i] = k++;
          const T2 = []; for (let t = 0; t < inp.T.length; t += 3) { const a2 = map[inp.T[t]], b2 = map[inp.T[t + 1]], c2 = map[inp.T[t + 2]]; if (a2 >= 0 && b2 >= 0 && c2 >= 0) T2.push(a2, b2, c2); }
          const pick = Q => { const O = new Float32Array(k * 3); for (let i = 0; i < map.length; i++) if (map[i] >= 0) for (let c = 0; c < 3; c++) O[map[i] * 3 + c] = Q[i * 3 + c]; return O; }; return { T: new Uint32Array(T2), pick }; })();
        const mr = Q => sub ? measureWorn({ P: sub.pick(Q), src: sub.pick(inp.P), T: sub.T, u, field: F, under: [inp.body.P].concat(layers), layers, axis: r.c }) : measureWorn({ P: Q, src: inp.P, T: inp.T, u, field: F, under: [inp.body.P].concat(layers), layers, axis: r.c, noCross: inp.T.length > 60000 });
        axisOut = r.c;
        if (!r.old && BRK !== "nokeep" && inp.T) { const m0 = mr(inp.P); let why = worse(mr(P), m0, o.stretchCap || 0.3, true);
          // (the eased fit not kept: fitted again with the inner face as read, and that one kept if it is)
          if (why.length && !r.noRing && BRK !== "noeaseretry") { const r2 = fitRing(new Float32Array(from), inp.T, Object.assign({}, ro, { asRead: true }));
            if (!r2.noRing && !r2.old) { const why2 = worse(mr(r2.P), m0, o.stretchCap || 0.3, true); if (!why2.length) { r = r2; P = r2.P; why = why2; } } }
          if (why.length) { fellBack = "ring fit: " + why.join(", "); P = rigidSeat(inp.P, so).P; method = "rigid seat"; why = worse(mr(P), m0, o.stretchCap || 0.3, BRK === "rigidbelow" ? true : "rigid");
            if (why.length) { fellBack += "; rigid seat: " + why.join(", "); P = new Float32Array(inp.P); method = "as drawn"; } } } } }
    else if (inp.kind === "footwear") { const r = fitFootwear(from, inp.T, { field: F, bodyP: inp.body.P, bodyT: inp.body.T, u }); P = r.P; method = r.old ? "old fitBoot" : "boot fit";
      // (kept only if not worse than as drawn: the same chain as a soft piece's; a boot moved whole is not tried, the as-drawn place is)
      if (!r.old && BRK !== "nokeep" && inp.T) { const why = worse(measure(P), measure(inp.P), o.stretchCap || 0.3); if (why.length) { fellBack = "boot fit: " + why.join(", "); P = new Float32Array(inp.P); method = "as drawn"; } } }
    else if (inp.kind === "strap" && inp.T && inp.T.length && BRK !== "oldstrap") {
      // (what it lies on: the new garment and the worn pieces that are not being fitted (a tunic as drawn); with neither, the body)
      const parts = (c.x && c.T ? [{ X: c.x, T: c.T }] : []).concat((inp.under || []).filter(q => q && q.X && q.T && q.T.length));
      let sup, surfs; if (parts.length) { let nP = 0, nT = 0; for (const q of parts) { nP += q.X.length; nT += q.T.length; } const X = new Float32Array(nP), Tt = new Uint32Array(nT); let oP = 0, oT = 0;
        for (const q of parts) { X.set(q.X, oP); for (let t = 0; t < q.T.length; t++) Tt[oT + t] = q.T[t] + oP / 3; oP += q.X.length; oT += q.T.length; } sup = clothField(F, X, Tt, u, true); surfs = [{ X, T: Tt }]; }
      else { sup = heightField(F, [], u); surfs = inp.body.T ? [{ X: inp.body.P, T: inp.body.T }] : null; }
      const r = fitStrap(from, inp.T, { sup, surfs, u, noWiden: o.noWiden }); P = r.P; method = "strap: taut over the crests"; if (r.rep.widened) { widenedRep = r.rep.widened; widenedSrc = r.W; }
      // (judged against the strap as drawn at its full width when it was widened)
      const m0 = measure(r.W || inp.P, r.W); if (BRK !== "nokeep") { let why = worse(measure(P, r.W), m0, o.stretchCap || 0.3); if (why.length) { fellBack = "strap fit: " + why.join(", ");
        // (a strap drawn on a bigger or smaller figure: turned and sized onto this one first, then laid as a strap, as a pad is
        // (the graded seat). The back of Tobb's fused strap, drawn up to 7 cm off his tunic, stretched by half when it was only
        // pulled in; it then hung from the pad 23 mm off the tunic (21 Dec, since clothes start fitted); break strapgrade)
        if (BRK !== "strapgrade" && !o.noGrade) { const gr = gradedSeat(from, { field: F, layers, u, H: inp.body.H, T: inp.T }), r2 = fitStrap(gr.P, inp.T, { sup, surfs, u, noWiden: o.noWiden }), src = r2.W ? null : gr.src;
          const g0 = r2.W || gr.src, why2 = worse(measure(r2.P, g0), measure(g0, g0), o.stretchCap || 0.3);
          if (why2.length) fellBack += "; graded first: " + why2.join(", "); else { P = r2.P; method = "strap: graded, taut over the crests"; why = why2; widenedRep = r2.rep.widened || null; widenedSrc = r2.W; gradedSrc = src; } }
        if (why.length) { P = new Float32Array(inp.P); method = "as drawn"; } } } }
    else if (inp.kind === "none") { P = new Float32Array(inp.P); method = "left alone"; }
    else if (inp.kind === "gear" || !inp.T) { P = c.x ? G.gearOutside(from, c.x, c.T, F, !!inp.rigid, u) : new Float32Array(from); method = "old gearOutside"; }
    else {
      const so = { field: F, layers, u, H: inp.body.H, T: inp.T, clear: o.clear, foot: o.foot || (inp.kind === "strap" ? 0.01 : 0.015), smooth: o.smooth || (inp.kind === "strap" ? 0.015 : 0.025), rounds: o.rounds || 5 };
      const m0 = measure(inp.P), cap = o.stretchCap || 0.3;
      P = seatSoft(from, so).P; method = "smooth seat";
      if (BRK !== "nokeep") { let why = worse(measure(P), m0, cap);
        // (a smooth seat not kept: graded, then laid down: a pelt or pad drawn on another figure's shoulder is turned and sized
        // onto this one first (Tobb's pad, drawn on the wider Meshy shoulder, was moved whole 65 mm off the tunic, 2 Dec; break
        // nograde: straight to the rigid seat))
        if (why.length) { fellBack = "smooth seat: " + why.join(", ");
          const gr = BRK === "nograde" ? null : gradedSeat(from, so);
          if (gr) { P = seatSoft(gr.P, so).P; method = "graded seat"; gradedSrc = gr.src; why = worse(measure(P, gr.src), m0, cap);
            if (why.length) { fellBack += "; graded seat: " + why.join(", "); P = new Float32Array(gr.P); method = "graded, moved whole"; why = worse(measure(P, gr.src), m0, cap, BRK === "wholecross" ? false : "whole"); } }
          if (why.length) { if (gr) fellBack += "; moved whole: " + why.join(", "); P = rigidSeat(inp.P, so).P; method = "rigid seat"; gradedSrc = null; why = worse(measure(P), m0, cap);
            if (why.length) { fellBack += "; rigid seat: " + why.join(", "); P = new Float32Array(inp.P); method = "as drawn"; } } } }
    }
    const report = inp.T && !inp.noMeasure ? measure(P, method !== "as drawn" ? widenedSrc || gradedSrc : null) : null;
    if (report) { delete report.showCells; report.method = method; report.kind = inp.kind; if (fellBack) report.fellBack = fellBack; if (widenedRep && method !== "as drawn") report.widened = widenedRep; }
    return { P, report, method, fellBack };
  }

  // rideRigid (fitting plan step 7, path C): a rigid piece (a knife, a hanger, a pouch) hosted by the piece it touched as
  // drawn takes the best rigid move of the host's points it touched (before and after the host's fit), then swings on where
  // it hangs (about the level line along the host at that point) until its back rests 1 to 4 mm off the cloth. Never bent.
  // o: { field, cloth (points), u, clear, far }. Returns { P, host: true, swing (degrees) } or null when it touched nothing
  // clothField: how far a point is above the cloth along the cloth's own way out (each cloth point's normal, from its faces, turned
  // to agree with the body's way out there), or above the body, whichever is less. heightField's plane through the nearest cloth
  // point with the body's normal misreads gear at the side of the body, where the two ways out part; a rigid piece pushed out by
  // it ran on and on (87 mm on 1 Dec, before the push was capped at 4 mm). The checks read rigid gear with it, apart from the
  // fit's own heightField, so the two disagreeing shows. Same call shape as heightField: (x, y, z, out) -> height, out = the way out there
  function clothField(field, X, T, u, clothOnly) {
    if (!X || !T) return heightField(field, X ? [X] : [], u);
    const n = X.length / 3, N = new Float32Array(X.length), cs = 0.02 * u, g = new Map(), s = [0, 0, 0, 0];
    for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, e1 = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], e2 = [X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v + k] += cr[k]; }
    for (let i = 0; i < n; i++) { field.sample(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], s); let l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
      if (isFinite(s[0]) && N[i * 3] * s[1] + N[i * 3 + 1] * s[2] + N[i * 3 + 2] * s[3] < 0) l = -l; for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
      const key = Math.floor(X[i * 3] / cs) + "," + Math.floor(X[i * 3 + 1] / cs) + "," + Math.floor(X[i * 3 + 2] / cs); (g.get(key) || g.set(key, []).get(key)).push(i); }
    return (x, y, z, out) => { field.sample(x, y, z, s); let h = s[0], nx = s[1], ny = s[2], nz = s[3]; if (!isFinite(h) || clothOnly) { h = 1e9; nx = 0; ny = 0; nz = 0; }
      const gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs); let bd = Infinity, bi = -1;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const i of g.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) { const d = (X[i * 3] - x) ** 2 + (X[i * 3 + 1] - y) ** 2 + (X[i * 3 + 2] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
      if (bi >= 0) { const hl = (x - X[bi * 3]) * N[bi * 3] + (y - X[bi * 3 + 1]) * N[bi * 3 + 1] + (z - X[bi * 3 + 2]) * N[bi * 3 + 2]; if (hl < h) { h = hl; nx = N[bi * 3]; ny = N[bi * 3 + 1]; nz = N[bi * 3 + 2]; } }
      if (out) { out[0] = nx; out[1] = ny; out[2] = nz; } return h; };
  }
  function riderHeights(P, hf, st) { let mn = Infinity; const nrm = [0, 0, 0], at = [0, 0, 0], n = P.length / 3; let lowI = 0;
    for (let i = 0; i < n; i += st) { const h = hf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nrm); if (h < mn) { mn = h; lowI = i; at[0] = nrm[0]; at[1] = nrm[1]; at[2] = nrm[2]; } } return { min: mn, n: at, low: lowI }; }
  function rideRigid(P0, hostSrc, hostNow, o) {
    const u = o.u || 1, n = P0.length / 3, R = 0.015 * u, cs = R, g = new Map();
    for (let i = 0; i < n; i++) { const k = Math.floor(P0[i * 3] / cs) + "," + Math.floor(P0[i * 3 + 1] / cs) + "," + Math.floor(P0[i * 3 + 2] / cs); if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
    const touch = [];
    for (let j = 0; j < hostSrc.length / 3; j++) { const x = hostSrc[j * 3], y = hostSrc[j * 3 + 1], z = hostSrc[j * 3 + 2], gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs); let hit = false;
      for (let dx = -1; dx <= 1 && !hit; dx++) for (let dy = -1; dy <= 1 && !hit; dy++) for (let dz = -1; dz <= 1 && !hit; dz++) for (const i of g.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) if (Math.hypot(P0[i * 3] - x, P0[i * 3 + 1] - y, P0[i * 3 + 2] - z) < R) { hit = true; break; }
      if (hit) touch.push(j); }
    // (counted from the rider's side too: a hanger drawn as a few corners touches a knife at only those corners, while many of
    // the knife's points touch the hanger; a rider is hosted with 3 or more contacts either way)
    let near = 0; { const hg = new Map(); for (let j = 0; j < hostSrc.length / 3; j++) { const k = Math.floor(hostSrc[j * 3] / cs) + "," + Math.floor(hostSrc[j * 3 + 1] / cs) + "," + Math.floor(hostSrc[j * 3 + 2] / cs); if (!hg.has(k)) hg.set(k, []); hg.get(k).push(j); }
      for (let i = 0; i < n; i++) { const x = P0[i * 3], y = P0[i * 3 + 1], z = P0[i * 3 + 2], gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs); let hit = false;
        for (let dx = -1; dx <= 1 && !hit; dx++) for (let dy = -1; dy <= 1 && !hit; dy++) for (let dz = -1; dz <= 1 && !hit; dz++) for (const j of hg.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) if (Math.hypot(hostSrc[j * 3] - x, hostSrc[j * 3 + 1] - y, hostSrc[j * 3 + 2] - z) < R) { hit = true; break; }
        if (hit) near++; } }
    const contacts = touch.length + near;
    if (!touch.length || contacts < 3) return null;
    // (the move is read from the host around the contact: its 40 nearest points as drawn, so a few corners still give a steady fit)
    const cc = [0, 0, 0]; for (const j of touch) for (let c = 0; c < 3; c++) cc[c] += hostSrc[j * 3 + c] / touch.length;
    let pool = touch; if (touch.length < 40) { const nh = hostSrc.length / 3, dd = new Float64Array(nh), id = []; for (let j = 0; j < nh; j++) { dd[j] = Math.hypot(hostSrc[j * 3] - cc[0], hostSrc[j * 3 + 1] - cc[1], hostSrc[j * 3 + 2] - cc[2]); id.push(j); }
      id.sort((a, b) => dd[a] - dd[b]); pool = id.slice(0, Math.min(40, nh)); }
    const m = bestRigid(hostSrc, hostNow, pool); let P = m.apply(P0);
    // (a rider lying in or along its host, touching it over a third of its points or more (a knife in its sheath), is carried as
    // its host moves and never swung or pushed on its own)
    if (near >= n / 3 && o.field && BRK !== "rigidbend") return { P, host: true, swing: 0, slide: 0, touch: contacts, carried: true };
    if (!o.field || BRK === "rigidbend") return { P: BRK === "rigidbend" && o.cloth ? GC().gearOutside(P, o.cloth, o.clothT, o.field, false, u) : P, host: true, swing: 0, touch: contacts };
    // where it hangs: the middle of the host points it touched, now; the swing turns about the level line through it that runs
    // along the host (across the body's way out there)
    const pv = [0, 0, 0]; for (const j of touch) for (let c = 0; c < 3; c++) pv[c] += hostNow[j * 3 + c] / touch.length;
    const hf = heightField(o.field, o.cloth ? [o.cloth] : [], u), nrm = [0, 0, 0]; hf(pv[0], pv[1], pv[2], nrm);
    let ax = [nrm[2], 0, -nrm[0]]; const al = Math.hypot(ax[0], ax[2]) || 1; ax = [ax[0] / al, 0, ax[2] / al];
    const turn = (Q, th) => { const c = Math.cos(th), s2 = Math.sin(th), O = new Float32Array(Q.length);
      for (let i = 0; i < Q.length; i += 3) { const v = [Q[i] - pv[0], Q[i + 1] - pv[1], Q[i + 2] - pv[2]], d = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2], cr = [ax[1] * v[2] - ax[2] * v[1], ax[2] * v[0] - ax[0] * v[2], ax[0] * v[1] - ax[1] * v[0]];
        for (let k = 0; k < 3; k++) O[i + k] = pv[k] + v[k] * c + cr[k] * s2 + ax[k] * d * (1 - c); } return O; };
    // how it rests: its back may press into the cloth up to 3 mm (cloth is soft and gives under a knife; a rigid piece swung until
    // nothing of it touched the skirt stood out 42 degrees like a wing on Tobb, 1 Dec), swinging at most 15 degrees and pushed out at
    // most 4 mm; what is still deeper after that is reported as pressing the cloth (break wideswing: up to 45 degrees, no press)
    const wide = BRK === "wideswing", st = Math.max(1, Math.floor(n / 2000)), lo = wide ? 0.001 * u : -0.003 * u, hi = 0.004 * u, maxK = wide ? 90 : 30, maxSlide = wide ? Infinity : 0.004 * u, h0 = riderHeights(P, hf, st).min;
    if (h0 >= lo && h0 <= hi) return { P, host: true, swing: 0, slide: 0, press: 0, touch: contacts };
    // every swing within the limit, each with the slide out along the cloth's way out that its lowest point would still need:
    // the least slide wins, then the least swing
    let best = null;
    for (let k = 0; k <= maxK; k++) for (const sg of (k ? [1, -1] : [1])) { const th = sg * k * 0.5 * Math.PI / 180, Q = th ? turn(P, th) : P, hh = riderHeights(Q, hf, st), slide = Math.max(0, lo - hh.min);
      if (hh.min > hi) continue;
      if (!best || slide < best.slide - 1e-6 * u) best = { Q, th, slide }; }
    if (!best) return { P, host: true, swing: 0, slide: 0, press: 0, touch: contacts };
    let Q = best.Q, slid = 0; if (best.slide > 0) { Q = new Float32Array(Q); let need = Math.min(best.slide, maxSlide); const nn = [nrm[0], nrm[1], nrm[2]];
      // (along the cloth's way out where it hangs, one steady direction, in a few rounds until its lowest point is clear or the
      // slide is spent: the way out at the lowest point swings about at the side of the body)
      for (let it = 0; it < 6 && need > 1e-5 * u; it++) { for (let i = 0; i < Q.length; i += 3) for (let c = 0; c < 3; c++) Q[i + c] += need * nn[c]; slid += need; const hh = riderHeights(Q, hf, st); need = Math.min(Math.max(0, lo + 0.0002 * u - hh.min), maxSlide - slid); } }
    const press = Math.max(0, -riderHeights(Q, hf, st).min);
    return { P: Q, host: true, swing: best.th * 180 / Math.PI, slide: slid, press, touch: contacts };
  }
  // fitRigid: rigid gear hosted by nothing: moved whole just clear of what is under it when it is in it; a bag hanging beside
  // the skirt (clear of it already) is left where it was drawn (break gearfar: laid on the cloth whatever)
  function fitRigid(P0, o) {
    const u = o.u || 1, hf = heightField(o.field, o.cloth ? [o.cloth] : [], u), st = Math.max(1, Math.floor(P0.length / 3 / 3000)), h = riderHeights(P0, hf, st), clear = 0.002 * u;
    if (h.min >= clear && BRK !== "gearfar") return { P: new Float32Array(P0), moved: 0 };
    const m = clear - h.min, P = new Float32Array(P0); for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) P[i + c] += m * h.n[c]; return { P, moved: m };
  }
  // fitBatch: every worn piece in the order they rest on each other (boots, belts, straps, pelts and soft pieces, then the
  // rigid gear, each riding what it touched as drawn once that is fitted: a sheath, then the knife in it). items: [{ kind, P,
  // T, rigid }]; ctx: { u, body: { P, T, field, H }, cloth: { x, T, belt } }. Returns { P: [], reports: [] } in items' order
  // strap halves joined (Joel 1 Dec, his pins on the made tunic: "strap dooesnt connect"): a strap cut in two pieces (Tobb's
  // front half goes over the shoulder and stops 4 cm short of the back half, the gap hidden under his pelt as drawn) has each
  // half fitted on its own; two strap ends that face each other within 6 cm are drawn together, each end's last 12 cm eased
  // half the way (all of it when the other piece is not being fitted), tips meeting 2 mm over, the later piece 1 mm out over
  // the first. Returns [{ a, b, gap }] (indices into items). Break nojoin: left apart
  function strapEnds(P, T, u) {
    const n = P.length / 3, rep = pieceParts(P, T, 0.0001 * u).rep, adj = new Map(), add = (a, b) => { if (a !== b) (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); };
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[T[t + e]], b = rep[T[t + (e + 1) % 3]]; add(a, b); add(b, a); }
    const d3 = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    const dij = src => { const D = new Float64Array(n).fill(Infinity); D[src] = 0; const q = [src]; let h = 0; const inq = new Uint8Array(n); inq[src] = 1;
      while (h < q.length) { const a = q[h++]; inq[a] = 0; for (const b of adj.get(a) || []) { const nd = D[a] + d3(a, b); if (nd < D[b] - 1e-12) { D[b] = nd; if (!inq[b]) { inq[b] = 1; q.push(b); } } } } return D; };
    const far = D => { let b = -1, m = -1; for (let i = 0; i < n; i++) if (rep[i] === i && isFinite(D[i]) && D[i] > m) { m = D[i]; b = i; } return b; };
    if (!T.length) return null; const e1 = far(dij(rep[T[0]])), S1 = dij(e1), e2 = far(S1), S2 = dij(e2), L = S1[e2]; if (!(L > 0.15 * u)) return null;
    const end = (S, Sf) => { const c = [0, 0, 0], p = [0, 0, 0]; let nc = 0, np = 0; const dist = new Float64Array(n);
      for (let i = 0; i < n; i++) { const d = S[rep[i]]; dist[i] = d; if (d < 0.04 * u) { for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k]; nc++; } else if (d > 0.08 * u && d < 0.12 * u) { for (let k = 0; k < 3; k++) p[k] += P[i * 3 + k]; np++; } }
      if (!nc || !np) return null; for (let k = 0; k < 3; k++) { c[k] /= nc; p[k] /= np; } const t = [c[0] - p[0], c[1] - p[1], c[2] - p[2]], tl = Math.hypot(...t) || 1; for (let k = 0; k < 3; k++) t[k] /= tl;
      let mx = 0; for (let i = 0; i < n; i++) if (dist[i] < 0.08 * u) mx = Math.max(mx, (P[i * 3] - c[0]) * t[0] + (P[i * 3 + 1] - c[1]) * t[1] + (P[i * 3 + 2] - c[2]) * t[2]);
      // (the tip: the middle of the end edge, the points within 6 mm of the farthest out along the strap; the way along is read
      // from the middles 4 cm and 10 cm in, far enough from the corner the distances start at to lie across the strap)
      const tp = [0, 0, 0]; let nt = 0; for (let i = 0; i < n; i++) if (dist[i] < 0.08 * u && (P[i * 3] - c[0]) * t[0] + (P[i * 3 + 1] - c[1]) * t[1] + (P[i * 3 + 2] - c[2]) * t[2] > mx - 0.006 * u) { for (let k = 0; k < 3; k++) tp[k] += P[i * 3 + k]; nt++; }
      return { tip: tp.map(v => v / nt), t, dist }; };
    const A = end(S1), B = end(S2); return A && B ? [A, B] : null;
  }
  function joinStraps(items, P, moving, u, field) {
    if (BRK === "nojoin") return []; const ends = [], out = [], s = [0, 0, 0, 0];
    items.forEach((q, k) => { if (q.kind !== "strap" || !P[k] || !q.T || !q.T.length) return; const e = strapEnds(P[k], q.T, u); if (e) e.forEach((x, j) => ends.push(Object.assign(x, { k, j }))); });
    const used = new Set();
    for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) { const A = ends[a], B = ends[b]; if (A.k === B.k || used.has(a) || used.has(b) || (!moving[A.k] && !moving[B.k])) continue;
      const g = [B.tip[0] - A.tip[0], B.tip[1] - A.tip[1], B.tip[2] - A.tip[2]], gl = Math.hypot(...g); if (gl > 0.06 * u || gl < 1e-9) continue;
      const gd = g.map(v => v / gl); if (gl > 0.005 * u && (A.t[0] * gd[0] + A.t[1] * gd[1] + A.t[2] * gd[2] < 0.3 || -(B.t[0] * gd[0] + B.t[1] * gd[1] + B.t[2] * gd[2]) < 0.3)) continue;
      used.add(a); used.add(b); out.push({ a: A.k, b: B.k, gap: gl });
      const over = 0.002 * u, fa = moving[B.k] ? (moving[A.k] ? 0.5 : 0) : 1, fb = moving[A.k] ? (moving[B.k] ? 0.5 : 0) : 1, Lw = 0.12 * u;
      const pull = (E, f, dir, lift) => { if (!f) return; const X = P[E.k] = new Float32Array(P[E.k]), d = [dir[0] * (gl * f + over), dir[1] * (gl * f + over), dir[2] * (gl * f + over)];
        for (let i = 0; i < X.length / 3; i++) { const t = E.dist[i]; if (t >= Lw) continue; const w = 0.5 + 0.5 * Math.cos(Math.PI * t / Lw); let lx = 0, ly = 0, lz = 0;
          if (lift && field) { field.sample(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], s); if (isFinite(s[0])) { lx = s[1] * lift; ly = s[2] * lift; lz = s[3] * lift; } }
          X[i * 3] += w * (d[0] + lx); X[i * 3 + 1] += w * (d[1] + ly); X[i * 3 + 2] += w * (d[2] + lz); } };
      pull(A, fa, gd, 0); pull(B, fb, gd.map(v => -v), 0.001 * u); }
    return out;
  }

  // a strap with a pad (Joel 2 Dec: Tobb's shoulder pad fused into his strap in MeshShears, one piece): along the piece from
  // one end, 1 cm steps of its area; steps over 2.2 times the median step are the pad (at least 3 in a row, at least 15% of
  // its area, and the band at least 40% of the steps). Returns null, or { band: [face ids], pad: [face ids] }. The band is
  // fitted as a strap and the pad as a pelt over it (fitBatch); break nopad: the whole piece fitted as one strap (it falls back
  // to as drawn: the pad drags the strap's line)
  function strapPad(P, T, u) {
    if (BRK === "nopad" || !T || T.length < 300) return null;
    const n = P.length / 3, rep = pieceParts(P, T, 0.0001 * u).rep, adj = new Map(), add = (a, b) => { if (a === b) return; (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); };
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[T[t + e]], b = rep[T[t + (e + 1) % 3]]; add(a, b); add(b, a); }
    const d3 = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    const dij = src => { const D = new Float64Array(n).fill(Infinity); D[src] = 0; const hp = [[0, src]];
      const push = x => { hp.push(x); let i = hp.length - 1; while (i) { const q = (i - 1) >> 1; if (hp[q][0] <= hp[i][0]) break; [hp[q], hp[i]] = [hp[i], hp[q]]; i = q; } };
      const pop = () => { const top = hp[0], last = hp.pop(); if (hp.length) { hp[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hp.length && hp[l][0] < hp[m][0]) m = l; if (r < hp.length && hp[r][0] < hp[m][0]) m = r; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; i = m; } } return top; };
      while (hp.length) { const [d, a] = pop(); if (d > D[a]) continue; for (const b of adj.get(a) || []) { const nd = d + d3(a, b); if (nd < D[b]) { D[b] = nd; push([nd, b]); } } } return D; };
    const far = D => { let b = -1, m = -1; for (let i = 0; i < n; i++) if (rep[i] === i && isFinite(D[i]) && D[i] > m) { m = D[i]; b = i; } return b; };
    const D = dij(far(dij(rep[T[0]]))), hs = 0.01 * u, nF = T.length / 3, fb = new Int32Array(nF).fill(-1); let nb = 0;
    for (let f = 0; f < nF; f++) { const d = D[rep[T[f * 3]]]; if (!isFinite(d)) return null; fb[f] = Math.floor(d / hs); nb = Math.max(nb, fb[f] + 1); }
    if (nb < 10) return null;
    const A = new Float64Array(nb); for (let f = 0; f < nF; f++) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3, e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      A[fb[f]] += 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]); }
    const med = Array.from(A).sort((a, b) => a - b)[Math.floor(nb / 2)], wide = Array.from(A, v => v > 2.2 * med);
    // (runs shorter than 3 steps are not a pad: a buckle, a fold)
    for (let k = 0; k < nb;) { if (!wide[k]) { k++; continue; } let j = k; while (j < nb && wide[j]) j++; if (j - k < 3) for (let q = k; q < j; q++) wide[q] = false; k = j; }
    // (the pad grown by 5 cm along the piece each way: the band's ragged end where it goes under the pad edge rides with the pad)
    const padS = wide.map((w, k) => { for (let d = -5; d <= 5; d++) if (wide[k + d]) return true; return false; });
    let band = [], pad = []; for (let f = 0; f < nF; f++) (padS[fb[f]] ? pad : band).push(f);
    let aW = 0, aAll = 0; for (let k = 0; k < nb; k++) { aAll += A[k]; if (wide[k]) aW += A[k]; }
    if (aW < 0.15 * aAll || wide.filter(x => !x).length < 0.4 * nb) return null;
    // (the band in its parts either side of the pad, each a strap of its own (joined again where they face each other);
    // crumbs under 5% of the band go with the pad)
    const par = new Int32Array(n).map((_, i) => i), fd = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    for (const f of band) { const a = fd(rep[T[f * 3]]); for (let c = 1; c < 3; c++) { const b = fd(rep[T[f * 3 + c]]); if (a !== b) par[b] = a; } }
    const G = new Map(); for (const f of band) { const r = fd(rep[T[f * 3]]); (G.get(r) || G.set(r, []).get(r)).push(f); }
    const bands = []; for (const F of G.values()) { if (F.length >= 0.05 * band.length) bands.push(F); else pad = pad.concat(F); }
    return { band: bands.flat(), bands, pad };
  }
  // a sub-piece of the faces F: its points (renumbered) and the map back
  function subPiece(P, T, F) { const map = new Map(), back = [], Ts = new Uint32Array(F.length * 3);
    F.forEach((f, j) => { for (let c = 0; c < 3; c++) { const v = T[f * 3 + c]; let w = map.get(v); if (w === undefined) { w = back.length; map.set(v, w); back.push(v); } Ts[j * 3 + c] = w; } });
    const Ps = new Float32Array(back.length * 3); back.forEach((v, i) => { Ps[i * 3] = P[v * 3]; Ps[i * 3 + 1] = P[v * 3 + 1]; Ps[i * 3 + 2] = P[v * 3 + 2]; }); return { P: Ps, T: Ts, back }; }
  // each band of a strap with a pad brought back to the pad's edge it was cut from: the band and the pad are fitted apart, so
  // their shared edge parts (the back of Tobb's fused strap 48 mm short of his pad, the front 25 mm, 21 Dec). The move is spread
  // evenly along the band, all of it at the pad and none at the far end, and the band laid as a strap again from there. Kept only
  // if neither is worse for it (break meetpad: left apart)
  function meetPad(e, sub, r, ctx) {
    if (BRK === "meetpad") return; const u = ctx.u || 1, c = ctx.cloth || {}, key = (P, i) => Math.round(P[i * 3] / (0.0001 * u)) + "," + Math.round(P[i * 3 + 1] / (0.0001 * u)) + "," + Math.round(P[i * 3 + 2] / (0.0001 * u));
    const padAt = new Map(); for (let i = 0; i < e.pd.P.length / 3; i++) padAt.set(key(e.pd.P, i), i);
    e.bs.forEach((b, q) => { const j = e.bands[q], rep = r.reports[j]; if (!rep || !/^strap:/.test(rep.method || "")) return;
      const seam = []; for (let i = 0; i < b.P.length / 3; i++) { const w = padAt.get(key(b.P, i)); if (w !== undefined) seam.push([i, w]); } if (seam.length < 3) return;
      const ends = strapEnds(b.P, b.T, u); if (!ends) return; const at = [0, 0, 0]; for (const [i] of seam) for (let k = 0; k < 3; k++) at[k] += b.P[i * 3 + k] / seam.length;
      const off = E => Math.hypot(E.tip[0] - at[0], E.tip[1] - at[1], E.tip[2] - at[2]), dist = (off(ends[0]) <= off(ends[1]) ? ends[0] : ends[1]).dist; let L = 0; for (const d of dist) if (isFinite(d)) L = Math.max(L, d); if (!(L > 0.05 * u)) return;
      const gap = Q => { const g = [0, 0, 0]; for (const [i, w] of seam) for (let k = 0; k < 3; k++) g[k] += (r.P[e.pad][w * 3 + k] - Q[i * 3 + k]) / seam.length; return g; };
      const move = (Q, g, wt) => { const O = new Float32Array(Q); for (let i = 0; i < O.length / 3; i++) { const w = isFinite(dist[i]) ? wt(dist[i]) : 0; for (let k = 0; k < 3; k++) O[i * 3 + k] += w * g[k]; } return O; };
      const g0 = gap(r.P[j]), l0 = Math.hypot(...g0); if (l0 < 0.002 * u) return;
      const under = (ctx.under || []).concat(sub.map((s, k) => ({ s, k })).filter(({ s, k }) => k < j && s.kind === "strap" && r.P[k]).map(({ s, k }) => ({ X: r.P[k], T: s.T })));
      const lay = fitWorn({ kind: "strap", P: move(r.P[j], g0, d => 1 - d / L), T: b.T, u, cloth: c, under, body: ctx.body, opts: { noGrade: true, noWiden: true } }); if (!/^strap:/.test(lay.method)) return;
      // (what is left is how far the pad's own stub of strap (5 cm, strapPad) lies deeper than the laid band: the pad's edge comes out
      // to the band, the stub whole, eased out over 4 cm of the pad past it; the back stub was 24 mm down in the tunic)
      const Q = lay.P, g1 = gap(Q), read = (X, src, T2) => measureWorn({ P: X, src, T: T2, u, field: ctx.body.field, under: [ctx.body.P].concat(c.x ? [c.x] : []), layers: c.x ? [c.x] : [], noCross: T2.length > 60000 });
      const m = read(Q, r.P[j], b.T); if (worse(m, read(r.P[j], r.P[j], b.T), 0.3).length) return;
      // (only out: where the pad's edge lies over the band, as at Tobb's front, it stays; pushed in it dented)
      const s4 = [0, 0, 0, 0], at1 = [0, 0, 0]; for (const [i] of seam) for (let k = 0; k < 3; k++) at1[k] += Q[i * 3 + k] / seam.length; ctx.body.field.sample(at1[0], at1[1], at1[2], s4);
      let pad = r.P[e.pad]; if (isFinite(s4[0]) && g1[0] * s4[1] + g1[1] * s4[2] + g1[2] * s4[3] < 0) { pad = new Float32Array(pad); for (let i = 0; i < pad.length / 3; i++) { let d = Infinity; for (let k = 0; k < seam.length; k += 3) { const w = seam[k][1]; d = Math.min(d, Math.hypot(e.pd.P[i * 3] - e.pd.P[w * 3], e.pd.P[i * 3 + 1] - e.pd.P[w * 3 + 1], e.pd.P[i * 3 + 2] - e.pd.P[w * 3 + 2])); }
        const f = Math.max(0, Math.min(1, (d / u - 0.05) / 0.04)), w = 0.5 + 0.5 * Math.cos(Math.PI * f); if (w > 0) for (let k = 0; k < 3; k++) pad[i * 3 + k] -= w * g1[k]; }
      if (worse(read(pad, r.P[e.pad], e.pd.T), read(r.P[e.pad], r.P[e.pad], e.pd.T), 0.3).length) return; }
      delete m.showCells; r.P[j] = Q; r.P[e.pad] = pad; r.reports[j] = Object.assign({}, rep, m, { method: rep.method + ", brought to its pad", toPad: 1000 * l0 / u }); });
  }
  function fitBatch(items, ctx, say) {
    // (a strap with a pad is fitted as its band, a strap, with the pad riding it, and put back together as one piece)
    if (!ctx.noPadSplit) { const sp = items.map(q => q.kind === "strap" && !q.fixed && q.T ? strapPad(q.P, q.T, ctx.u || 1) : null);
      if (sp.some(Boolean)) { const sub = [], back = [];
        items.forEach((q, k) => { if (!sp[k]) { back.push({ k, idx: sub.length }); sub.push(q); return; }
          const bs = sp[k].bands.map(F => subPiece(q.P, q.T, F)), pd = subPiece(q.P, q.T, sp[k].pad);
          back.push({ k, bands: bs.map((_, j) => sub.length + j), pad: sub.length + bs.length, bs, pd });
          bs.forEach((b, j) => sub.push({ kind: "strap", P: b.P, T: b.T, name: (q.name || "strap") + " band " + (j + 1) })); sub.push({ kind: "pelt", P: pd.P, T: pd.T, name: (q.name || "strap") + " pad" }); });
        let r = fitBatch(sub, Object.assign({}, ctx, { noPadSplit: true }), say);
        // (a band part that cannot be fitted as a strap rides whole instead of staying where it was drawn, under the new garment;
        // break padride: left as drawn)
        const failed = back.filter(e => e.bands).flatMap(e => e.bands).filter(j => r.reports[j] && r.reports[j].method === "as drawn");
        const firstWhy = new Map(failed.map(j => [j, r.reports[j] && r.reports[j].fellBack]));
        // (first laid as a soft piece, graded and seated: the back half of Tobb's strap, drawn off the wider Meshy back, could only
        // be fitted as a strap 50% short; break bandsoft: straight to riding whole)
        if (failed.length && BRK !== "padride" && BRK !== "bandsoft") { for (const j of failed) sub[j] = Object.assign({}, sub[j], { kind: "soft" }); r = fitBatch(sub, Object.assign({}, ctx, { noPadSplit: true }), say); }
        const softWhy = new Map(failed.map(j => [j, r.reports[j] && (r.reports[j].method + (r.reports[j].fellBack ? " (" + r.reports[j].fellBack + ")" : ""))]));
        const still = failed.filter(j => !r.reports[j] || !/seat|graded/.test(r.reports[j].method || "") || r.reports[j].method === "rigid seat");
        if (still.length && BRK !== "padride") { for (const j of still) sub[j] = Object.assign({}, sub[j], { kind: "gear", rigid: true }); r = fitBatch(sub, Object.assign({}, ctx, { noPadSplit: true }), say); }
        for (const e of back) if (e.bands) meetPad(e, sub, r, ctx);
        const out = { P: new Array(items.length), reports: new Array(items.length) };
        for (const e of back) { if (e.idx !== undefined) { out.P[e.k] = r.P[e.idx]; out.reports[e.k] = r.reports[e.idx]; continue; }
          const Q = new Float32Array(items[e.k].P);
          // (the pad first, then the band over it: a point on both takes the band's place)
          for (const [part, sp2] of [[e.pd, e.pad]].concat(e.bs.map((b, j) => [b, e.bands[j]]))) part.back.forEach((v, i) => { for (let c2 = 0; c2 < 3; c2++) Q[v * 3 + c2] = r.P[sp2][i * 3 + c2]; });
          const rbs = e.bands.map(j => r.reports[j] || {}), rp = r.reports[e.pad] || {}, rb = rbs[0];
          out.P[e.k] = Q; out.reports[e.k] = Object.assign({}, rb, { method: "strap with a pad: " + rbs.map(x => x.method || "?").join(", ") + "; pad " + String(rp.method || "?").replace(/ \(.*$/, ""), kind: "strap",
            joined: rbs.some(x => x.joined) ? "its own parts" : undefined, pad: { bands: e.bs.map(b => b.T.length / 3), pad: e.pd.T.length / 3, method: rp.method, fellBack: rp.fellBack, bandFellBack: rbs.map(x => x.fellBack || null), bandFirst: e.bands.map(j => firstWhy.get(j) || null), bandSoft: e.bands.map(j => softWhy.get(j) || null) } }); }
        return out; } }
    const u = ctx.u || 1, c = ctx.cloth || {}, out = { P: new Array(items.length), reports: new Array(items.length) }, rank = { footwear: 0, belt: 1, strap: 2, pelt: 3, soft: 3, none: 5, gear: 9 };
    const order = items.map((q, k) => k).sort((a, b) => (rank[items[a].kind] || 4) - (rank[items[b].kind] || 4) || a - b), done = [];
    // (a strap or pelt lies on the soft pieces fitted before it as well: a second strap over the first, the pelt over the strap)
    const lower = () => (ctx.under || []).concat(done.filter(h => ["strap", "pelt", "soft"].includes(items[h].kind) && items[h].T && items[h].T.length && out.P[h]).map(h => ({ X: out.P[h], T: items[h].T })));
    const one = k => { const q = items[k], r = fitWorn({ kind: q.kind, P: q.P, T: q.T, rigid: !!q.rigid, u, cloth: c, under: lower(), body: ctx.body }); out.P[k] = r.P; out.reports[k] = r.report || { method: r.method, kind: q.kind, fellBack: r.fellBack || undefined }; done.push(k); };
    // (a piece fitted before and not fitted now comes as { P: as drawn, fixed: where it is }: a host only)
    for (const k of order) if (items[k].fixed) { out.P[k] = items[k].fixed; out.reports[k] = null; done.push(k); }
    const todo = order.filter(k => !items[k].fixed);
    let i = 0; for (; i < todo.length && items[todo[i]].kind !== "gear"; i++) { if (say) say(i, items.length); one(todo[i]); }
    // (strap halves that face each other drawn together, before anything rides on them)
    { const mv = items.map(q => !q.fixed); for (const j of joinStraps(items, out.P, mv, u, ctx.body.field)) for (const k of [j.a, j.b]) if (out.reports[k]) out.reports[k].joined = (out.reports[k].joined ? out.reports[k].joined + ", " : "") + (items[k === j.a ? j.b : j.a].name || "piece " + ((k === j.a ? j.b : j.a) + 1)) + " (" + (1000 * j.gap / u).toFixed(0) + " mm)"; }
    let pend = todo.slice(i);
    while (pend.length) { let moved = false;
      for (const k of pend.slice()) { const q = items[k]; let r = null;
        // (the host: of the pieces already fitted, the one it touched most as drawn)
        if (BRK !== "noride") for (const h of done) { if (items[h].kind === "none") continue; const t = rideRigid(q.P, items[h].P, out.P[h], { field: ctx.body.field, cloth: c.x || null, clothT: c.T, u }); if (t && (!r || t.touch > r.touch)) { r = t; r.hostIdx = h; } }
        if (!r) continue;
        out.P[k] = r.P; const m = q.T ? measureWorn({ P: r.P, src: q.P, T: q.T, u, field: ctx.body.field, under: [ctx.body.P].concat(c.x ? [c.x] : []), layers: c.x ? [c.x] : [], noCross: q.T.length > 60000 }) : { };
        delete m.showCells; m.method = "rides " + (items[r.hostIdx].name || "piece " + (r.hostIdx + 1)) + (r.swing ? ", swung " + r.swing.toFixed(1) + "°" : "") + (r.slide > 0.0005 * u ? ", pushed out " + (1000 * r.slide / u).toFixed(1) + " mm (drawn deeper than it can hang)" : "") + (r.press > 0.0005 * u ? ", presses the cloth " + (1000 * r.press / u).toFixed(1) + " mm" : ""); m.kind = "gear"; m.host = r.hostIdx; out.reports[k] = m;
        done.push(k); pend = pend.filter(x => x !== k); moved = true; }
      if (!moved) { for (const k of pend) { const q = items[k], r = fitRigid(q.P, { field: ctx.body.field, cloth: c.x || null, clothT: c.T, u }); out.P[k] = r.P;
          const m = q.T ? measureWorn({ P: r.P, src: q.P, T: q.T, u, field: ctx.body.field, under: [ctx.body.P].concat(c.x ? [c.x] : []), layers: c.x ? [c.x] : [], noCross: q.T.length > 60000 }) : {};
          delete m.showCells; m.method = r.moved ? "moved whole, clear of the cloth" : "left where drawn (clear already)"; m.kind = "gear"; out.reports[k] = m; done.push(k); } pend = []; } }
    return out;
  }

  // the page's Fit accessories run: every piece fitted from the place it was drawn in, in one go (the body's field built once).
  // inp: { D (the drape core), u, body: { P, T }, cloth: { x, T, belt } or null, pieces: [{ kind, P, T, rigid }], onStep }
  function fitPieces(inp) {
    const u = inp.u || 1, say = inp.onStep || (() => {}), B = inp.body, F = new inp.D.BodyField(B.P, B.T, 0.01 * u, 0.15 * u);
    let lo = Infinity, hi = -Infinity; for (let i = 1; i < B.P.length; i += 3) { lo = Math.min(lo, B.P[i]); hi = Math.max(hi, B.P[i]); }
    return fitBatch(inp.pieces, { u, cloth: inp.cloth ? { x: inp.cloth.x, T: inp.cloth.T, belt: inp.cloth.belt || null } : {}, under: inp.under || [], body: { P: B.P, T: B.T, field: F, H: hi - lo } },
      (k, n) => say("Fitting piece " + (k + 1) + " of " + n, (k + 0.5) / n));
  }

  const api = { fitStrap, strapPad, strapEnds, joinStraps, rayHeights, legMarks, fitFootwear, skinNear, KINDS, KIND_TEXT, kindByName, garmentByName, pieceParts, guessKind, measureWorn, bestRigid, wallPairs, cellsOf, fitWorn, fitPieces, fitRing, fitBatch, rideRigid, fitRigid, seatSoft, heightField, clothField, rigidSeat };
  api.source = "(" + fitCoreSource.toString() + ")(self);";
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.FitCore = api;
})(typeof self !== "undefined" ? self : this);
