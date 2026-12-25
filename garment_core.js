// Garment core: a brand-new garment cut from flat pieces, the way a tailor works. The cut garment is only a guide for the
// numbers (length, widths, where the sleeve and neck are); the new garment is two flat panels (front and back) with an even
// triangle mesh, joined at the shoulder and side seams, put round the body and left to hang on the cloth solver with its
// rest lengths taken from the flat panels. Plain JavaScript, no libraries: the same file runs in the page and the checks.
(function garmentCoreSource(root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || "";
  // the solver's settings for garments: substeps a frame and stretch passes a substep (a 1 m strip hung from its top edge
  // stretches under 1% at the fine level with these)
  const SOLVER = BRK === "substeps" ? { substeps: 2, iters: 1 } : { substeps: 30, iters: 4 };

  // ---------- 2D helpers ----------
  function inPoly(x, y, poly) {   // poly: [[x,y],...]
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  function polyDist(x, y, poly) { let d = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; d = Math.min(d, segDist(x, y, a[0], a[1], b[0], b[1])); } return d; }
  function bez(a, c, b, n) { const o = []; for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; o.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } return o; }

  // ---------- the pattern ----------
  // A tunic outline in flat coordinates (x across the panel, y up, both in the model's units; x = 0 is the panel's middle).
  // m: { top: the shoulder seam as points from the neck outward [[x,y],...] (the last one is the sleeve or cap end),
  //      sides: [[y, halfWidth], ...] from the armhole down to the hem (both sides use it), hemY,
  //      armholeY: where the open armhole edge meets the side seam, oneShoulder: { y: where the bare side's seam starts,
  //      neckCtl: [x,y] the neckline curve's pull } or null for two shoulders (then top is mirrored) }
  // Returns { outline: [[x,y]...] counter-clockwise, seam: [bool per segment i -> i+1], kinds: [name per segment] }
  function tunicOutline(m) {
    const W = y => { const s = m.sides; if (y >= s[0][0]) return s[0][1]; for (let k = 1; k < s.length; k++) if (y >= s[k][0]) { const t = (y - s[k][0]) / (s[k - 1][0] - s[k][0]); return s[k][1] + t * (s[k - 1][1] - s[k][1]); } return s[s.length - 1][1]; };
    // a skirt (m.skirt: cloth plan stage 5): the hem, a side seam up each side and an open waist edge at m.waistY; nothing above it
    if (m.skirt) { const wy = m.waistY, up = m.sides.filter(q => q[0] > m.hemY + 1e-9 && q[0] < wy - 1e-9).sort((a, b) => a[0] - b[0]), outline = [], seam = [], kinds = [];
      const put = (x, y, k, sm) => { outline.push([x, y]); kinds.push(k); seam.push(sm); };
      put(-W(m.hemY), m.hemY, "hem", false); put(W(m.hemY), m.hemY, "side", true); for (const [y, w] of up) put(w, y, "side", true);
      put(W(wy), wy, "waist", false); put(-W(wy), wy, "side", true); for (const [y, w] of up.slice().reverse()) put(-w, y, "side", true);
      return { outline, seam, kinds, W }; }
    const segs = [];   // [points, kind, seam]
    // (a flared skirt's hem is cut on a curve, as a tailor levels it: its slanted sides are longer than its middle, so cut
    // straight the hem hangs in points at the sides; break hempoints)
    const lift = x => { if (m.fullBelow === undefined || BRK === "hempoints") return 0; const d = m.fullBelow - m.hemY, e = Math.max(0, W(m.hemY) - W(m.fullBelow)) * x / W(m.hemY); return Math.hypot(d, e) - d; };
    const up = lift(W(m.hemY)), hemL = [-W(m.hemY + up), m.hemY + up], hemR = [W(m.hemY + up), m.hemY + up], arc = up > 0 ? Array.from({ length: 13 }, (_, k) => { const x = hemR[0] * k / 13; return [x, m.hemY + lift(x)]; }) : null;
    if (arc) m = Object.assign({}, m, { hemPts: arc });
    const sideR = []; for (let k = m.sides.length - 1; k >= 0; k--) if (m.sides[k][0] > m.hemY + up && m.sides[k][0] < m.armholeY) sideR.push([m.sides[k][1], m.sides[k][0]]);
    // (a drawn hem, armhole or neckline, m.hemPts, m.armholePts, m.neckPts, each on the right half from the outside in or the
    // middle out; m.openSides: the sides are not sewn, as on a tabard or a poncho)
    const sideKind = m.openSides ? "edge" : "side", sideSeam = !m.openSides, mir = pts => pts.map(q => [-q[0], q[1]]);
    segs.push([m.hemPts ? [hemL, ...mir(m.hemPts).reverse(), ...m.hemPts.filter(q => q[0] > 1e-9), hemR] : [hemL, hemR], "hem", false]);
    segs.push([[hemR, ...sideR, [W(m.armholeY), m.armholeY]], sideKind, sideSeam]);
    const top = m.top, tip = top[top.length - 1];
    // a sleeve: from the armpit a short seam runs under the arm to the cuff, the cuff is open, and the shoulder seam runs on
    // along the top of the arm to the cuff's other end (m.sleeve.width: the cuff's flat width, so its opening is twice that).
    // Without one the armhole is a plain open edge from the cap's end down to the side seam.
    let under = null;
    if (m.sleeve && BRK !== "nosleeve") { const a = top[top.length - 2], dx = tip[0] - a[0], dy = tip[1] - a[1], l = Math.hypot(dx, dy), w = m.sleeve.width;
      const sg = dx > 0 ? 1 : -1; under = [tip[0] + sg * dy / l * w, tip[1] - sg * dx / l * w];   // across the arm, toward its underside
      segs.push([[[W(m.armholeY), m.armholeY], under], "underarm", true]); segs.push([[under, tip], "cuff", false]); }
    // an opening (no sleeve): open from the cap's end down to where the side seam starts; m.armholeCtl pulls the edge in
    // (a deep opening, the side left bare between the cap and the belt)
    else segs.push([m.armholePts ? [[W(m.armholeY), m.armholeY], ...m.armholePts, tip] : m.armholeCtl ? bez([W(m.armholeY), m.armholeY], m.armholeCtl, tip, 14) : [[W(m.armholeY), m.armholeY], tip], "armhole", false]);
    segs.push([top.slice().reverse(), "shoulder", true]);
    if (m.oneShoulder) {
      const o = m.oneShoulder, start = [-W(o.y), o.y];
      segs.push([bez(top[0], o.neckCtl, start, 16), "neck", false]);
      const sideL = []; for (let k = 0; k < m.sides.length; k++) if (m.sides[k][0] > m.hemY && m.sides[k][0] < o.y) sideL.push([-m.sides[k][1], m.sides[k][0]]);
      segs.push([[start, ...sideL, hemL], "side", true]);
    } else {
      const mtop = top.map(p => [-p[0], p[1]]), mtip = mtop[mtop.length - 1];
      segs.push([m.neckPts ? [top[0], ...m.neckPts, ...mir(m.neckPts).reverse().filter(q => q[0] < -1e-9), mtop[0]] : bez(top[0], [0, top[0][1] - (m.neckDepth || 0.05)], mtop[0], 16), "neck", false]);
      segs.push([mtop, "shoulder", true]);
      // the sleeve on the other side too (break onesleeve: only the read side had one)
      if (under && BRK !== "onesleeve") { const mu = [-under[0], under[1]]; segs.push([[mtip, mu], "cuff", false]); segs.push([[mu, [-W(m.armholeY), m.armholeY]], "underarm", true]); }
      else segs.push([m.armholePts ? [mtip, ...mir(m.armholePts).reverse(), [-W(m.armholeY), m.armholeY]] : m.armholeCtl ? bez(mtip, [-m.armholeCtl[0], m.armholeCtl[1]], [-W(m.armholeY), m.armholeY], 14) : [mtip, [-W(m.armholeY), m.armholeY]], "armhole", false]);
      const sideL = []; for (let k = 0; k < m.sides.length; k++) if (m.sides[k][0] > m.hemY + up && m.sides[k][0] < m.armholeY) sideL.push([-m.sides[k][1], m.sides[k][0]]);
      segs.push([[[-W(m.armholeY), m.armholeY], ...sideL, hemL], sideKind, sideSeam]);
    }
    // join: each segment's first point is the last one's end
    const outline = [], seam = [], kinds = [];
    for (const [pts, kind, sm] of segs) for (let k = 0; k < pts.length - 1; k++) { outline.push(pts[k]); seam.push(sm); kinds.push(kind); }
    return { outline, seam, kinds, W };
  }

  // ---------- an even triangle mesh inside an outline (Bowyer-Watson Delaunay; triangles outside the outline dropped) ----------
  function delaunay(pts) {
    const n = pts.length; let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
    for (const p of pts) { lx = Math.min(lx, p[0]); ly = Math.min(ly, p[1]); hx = Math.max(hx, p[0]); hy = Math.max(hy, p[1]); }
    const d = Math.max(hx - lx, hy - ly) * 20, mx = (lx + hx) / 2, my = (ly + hy) / 2;
    const P = pts.concat([[mx - d, my - d], [mx + d, my - d], [mx, my + d]]);
    let tris = [[n, n + 1, n + 2]];
    const circ = t => { const [a, b, c] = t.map(i => P[i]); const D = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
      const a2 = a[0] * a[0] + a[1] * a[1], b2 = b[0] * b[0] + b[1] * b[1], c2 = c[0] * c[0] + c[1] * c[1];
      const ux = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / D, uy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / D;
      return [ux, uy, (a[0] - ux) ** 2 + (a[1] - uy) ** 2]; };
    let C = tris.map(circ);
    for (let i = 0; i < n; i++) {
      const p = P[i], bad = [], keepT = [], keepC = [];
      for (let k = 0; k < tris.length; k++) { const c = C[k]; if ((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 < c[2]) bad.push(tris[k]); else { keepT.push(tris[k]); keepC.push(c); } }
      const cnt = new Map();
      for (const t of bad) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], key = a < b ? a + "," + b : b + "," + a; const v = cnt.get(key); cnt.set(key, v ? [v[0] + 1, a, b] : [1, a, b]); }
      tris = keepT; C = keepC;
      for (const [, v] of cnt) if (v[0] === 1) { const t = [v[1], v[2], i]; tris.push(t); C.push(circ(t)); }
    }
    return tris.filter(t => t[0] < n && t[1] < n && t[2] < n);
  }
  // outline samples every h along the outline; returns the points and, per point, the segment kind it starts
  function sampleOutline(o, h) {
    const pts = [], seam = [], kinds = [], corner = [];
    for (let i = 0; i < o.outline.length; i++) {
      const a = o.outline[i], b = o.outline[(i + 1) % o.outline.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / h));
      for (let s = 0; s < k; s++) { pts.push([a[0] + (b[0] - a[0]) * s / k, a[1] + (b[1] - a[1]) * s / k]); seam.push(o.seam[i]); kinds.push(o.kinds[i]); corner.push(s === 0); }
    }
    // a point is on a seam when the segments on both sides of it are seams; the ends of a seam (where an open edge starts) too
    const n = pts.length, onSeam = new Uint8Array(n);
    for (let i = 0; i < n; i++) onSeam[i] = BRK !== "seamweld" && (seam[i] || seam[(i - 1 + n) % n]) ? 1 : 0;
    return { pts, seam, kinds, onSeam };
  }
  // jittered triangular lattice inside the outline, kept 0.55 h from it (a fixed jitter: no three favoured fold lines)
  function lattice(poly, h, seed) {
    let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
    for (const p of poly) { lx = Math.min(lx, p[0]); ly = Math.min(ly, p[1]); hx = Math.max(hx, p[0]); hy = Math.max(hy, p[1]); }
    let s = seed >>> 0 || 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const out = [], dy = h * Math.sqrt(3) / 2;
    for (let r = 0, y = ly; y <= hy; r++, y += dy) for (let x = lx + (r & 1 ? h / 2 : 0); x <= hx; x += h) {
      const px = x + (rnd() - 0.5) * 0.25 * h, py = y + (rnd() - 0.5) * 0.25 * h;
      if (inPoly(px, py, poly) && polyDist(px, py, poly) > 0.55 * h) out.push([px, py]);
    }
    return out;
  }
  function meshPanel(boundary, interior, poly) {
    const pts = boundary.concat(interior), T = delaunay(pts);
    if (BRK === "dropoutside") return T;
    return T.filter(t => { const cx = (pts[t[0]][0] + pts[t[1]][0] + pts[t[2]][0]) / 3, cy = (pts[t[0]][1] + pts[t[1]][1] + pts[t[2]][1]) / 3; return inPoly(cx, cy, poly); });
  }
  // the two panels; seam points are shared (one vertex used by both), so the garment starts joined.
  // Returns { uv: Float64Array (flat x,y per vertex), side: Int8Array (+1 front, -1 back, 0 seam), T: Uint32Array, open: Uint8Array
  //  (on an open edge), n, nb (outline samples) }
  function tunicMesh(o, h) {
    const so = sampleOutline(o, h);
    {
      const poly = so.pts, nb = poly.length, intF = lattice(poly, h, 7), intB = lattice(poly, h, 13);
      const TF = meshPanel(poly, intF, poly), TB = meshPanel(poly, intB, poly);
      // every outline segment must be an edge of both panels; if one is missing put a point in its middle and mesh again
      const has = T => { const s = new Set(); for (const t of T) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3]; s.add(a < b ? a * 1e6 + b : b * 1e6 + a); } return s; };
      const eF = has(TF), eB = has(TB), miss = [];
      for (let i = 0; i < nb; i++) { const j = (i + 1) % nb, key = i < j ? i * 1e6 + j : j * 1e6 + i; if (!eF.has(key) || !eB.has(key)) miss.push(i); }
      // (a missing outline edge is reported, not mended: the lattice keeps 0.55 h clear of the outline, so with an outline
      // sampled at h no Delaunay circle over an outline segment holds an inside point; the clean-mesh check asserts it)
      // vertex numbering: outline points (seam ones shared; open ones front, then a back copy), front inside, back inside
      const uv = [], side = [], open = [], kind = [], mapB = new Int32Array(nb);
      for (let i = 0; i < nb; i++) { uv.push(poly[i][0], poly[i][1]); side.push(so.onSeam[i] ? 0 : 1); open.push(so.onSeam[i] ? 0 : 1); kind.push(so.kinds[i]); mapB[i] = i; }
      for (let i = 0; i < nb; i++) if (!so.onSeam[i]) { mapB[i] = uv.length / 2; uv.push(poly[i][0], poly[i][1]); side.push(-1); open.push(1); kind.push(so.kinds[i]); }
      // a seam end (where the seam meets an open edge) is shared but also on the open edge
      for (let i = 0; i < nb; i++) if (so.onSeam[i] && (!so.seam[i] || !so.seam[(i - 1 + nb) % nb])) open[i] = 1;
      const f0 = uv.length / 2; for (const p of intF) { uv.push(p[0], p[1]); side.push(1); open.push(0); kind.push(""); }
      const b0 = uv.length / 2; for (const p of intB) { uv.push(p[0], p[1]); side.push(-1); open.push(0); kind.push(""); }
      const T = [];
      for (const t of TF) T.push(...t.map(i => i < nb ? i : f0 + i - nb));
      // the back panel is seen from behind: its triangles turn the other way so every face points out of the garment
      for (const t of TB) { const m = t.map(i => i < nb ? mapB[i] : b0 + i - nb); T.push(m[0], m[2], m[1]); }
      const oidx = new Int32Array(uv.length / 2).fill(-1); for (let i = 0; i < nb; i++) { oidx[i] = i; oidx[mapB[i]] = i; }
      return { uv: new Float64Array(uv), side: new Int8Array(side), open: new Uint8Array(open), kind, T: new Uint32Array(T), n: uv.length / 2, nb, missing: miss.length, h,
        oidx, oseam: so.seam.slice(), okind: so.kinds.slice(), nF: TF.length };
    }
  }

  // ---------- the fine level: every triangle split in four at its edges' middles ----------
  // The garment hangs first at the coarse size (fast), then each triangle becomes four and it hangs on at the fine size.
  // A new point sits exactly in the middle of its edge both on the flat panel and on the hung cloth, so every new edge has
  // the same stretch as the edge it came from: the change of level moves nothing. (A seam edge's middle is one point for
  // both panels, so the garment stays joined.) Returns { mesh, x } with x the hung positions at the fine level.
  function subdivide(mesh, x) {
    const n = mesh.n, T = mesh.T, nb = mesh.nb, uv = Array.from(mesh.uv), side = Array.from(mesh.side), kind = mesh.kind.slice(), oidx = Array.from(mesh.oidx);
    const X = Array.from(x), mid = new Map(), T2 = [], parent = [];
    const seg = (a, b) => { const ia = mesh.oidx[a], ib = mesh.oidx[b]; if (ia < 0 || ib < 0) return -1; if ((ia + 1) % nb === ib) return ia; if ((ib + 1) % nb === ia) return ib; return -1; };
    const nT = T.length / 3;
    for (let t = 0; t < nT; t++) {
      const ts = t < mesh.nF ? 1 : -1, v = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], m = [];
      for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3], sg = seg(a, b), shared = sg >= 0 && mesh.oseam[sg] && mesh.side[a] === 0 && mesh.side[b] === 0;
        const key = shared ? "s" + Math.min(a, b) + "," + Math.max(a, b) : ts + ":" + Math.min(a, b) + "," + Math.max(a, b);
        let q = mid.get(key);
        if (q === undefined) { q = uv.length / 2; mid.set(key, q);
          uv.push((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2);
          if (BRK === "subdivflat") { const c = v[(k + 2) % 3]; X.push((x[a * 3] + x[b * 3] + x[c * 3]) / 3, (x[a * 3 + 1] + x[b * 3 + 1] + x[c * 3 + 1]) / 3, (x[a * 3 + 2] + x[b * 3 + 2] + x[c * 3 + 2]) / 3); }
          else X.push((x[a * 3] + x[b * 3]) / 2, (x[a * 3 + 1] + x[b * 3 + 1]) / 2, (x[a * 3 + 2] + x[b * 3 + 2]) / 2);
          side.push(shared ? 0 : ts); kind.push(sg >= 0 ? mesh.okind[sg] : ""); oidx.push(-1); }
        m.push(q); }
      T2.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); parent.push(t, t, t, t);
    }
    // open: a point on an edge that only one triangle has
    const n2 = uv.length / 2, cnt = new Map(), open = new Uint8Array(n2);
    for (let t = 0; t < T2.length; t += 3) for (let k = 0; k < 3; k++) { const a = T2[t + k], b = T2[t + (k + 1) % 3], key = a < b ? a * n2 + b : b * n2 + a; cnt.set(key, (cnt.get(key) || 0) + 1); }
    for (const [key, c] of cnt) if (c === 1) { open[Math.floor(key / n2)] = 1; open[key % n2] = 1; }
    // (the fine outline is not numbered: one level of splitting is all that is done)
    return { mesh: { uv: new Float64Array(uv), side: new Int8Array(side), open, kind, T: new Uint32Array(T2), n: n2, nb: 0, missing: mesh.missing, h: mesh.h / 2, oidx: new Int32Array(n2).fill(-1), oseam: [], okind: [], nF: mesh.nF * 4, parent: new Uint32Array(parent) }, x: new Float32Array(X) };
  }

  // ---------- the body's cross-sections (for putting the panels round it) ----------
  // At each height: the body's inside cells on a grid (from the distance field), split into connected parts; the biggest part
  // and every part at least a quarter its size that is close to it (both legs, not a hand) are kept; their convex hull is the
  // section. Returns a table by height.
  function hull2(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop(); return lo.concat(up);   // counter-clockwise in (x, z)
  }
  function sectionAt(field, y, opts) {
    const g = opts.grid, near = opts.near, lo = field.lo, s = [0, 0, 0, 0];
    const x0 = lo[0], z0 = lo[2], nx = Math.floor(field.nx * field.cs / g), nz = Math.floor(field.nz * field.cs / g), inside = new Uint8Array(nx * nz);
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) if (field.sample(x0 + i * g, y, z0 + k * g, s) && s[0] < 0 && (!opts.within || inPoly(x0 + i * g, z0 + k * g, opts.within))) inside[i * nz + k] = 1;
    const lab = new Int32Array(nx * nz).fill(-1), parts = [];
    for (let c = 0; c < nx * nz; c++) if (inside[c] && lab[c] < 0) {
      const q = [c], cells = []; lab[c] = parts.length;
      while (q.length) { const a = q.pop(); cells.push(a); const i = (a / nz) | 0, k = a % nz;
        for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + di, K = k + dk; if (I < 0 || K < 0 || I >= nx || K >= nz) continue; const b = I * nz + K; if (inside[b] && lab[b] < 0) { lab[b] = parts.length; q.push(b); } } }
      let lx = Infinity, hx = -Infinity; for (const a of cells) { const x = x0 + ((a / nz) | 0) * g; lx = Math.min(lx, x); hx = Math.max(hx, x); }
      parts.push({ cells, lx, hx });
    }
    if (!parts.length) return null;  // (opts.parts: also say how many parts were kept)
    parts.sort((a, b) => b.cells.length - a.cells.length);
    // the biggest part, and every part at least a quarter its size that comes within `near` of those kept (both legs; not a
    // hand hanging out at the side)
    let keep = [parts[0]]; let klo = parts[0].lx, khi = parts[0].hx, grew = true;
    while (grew) { grew = false; for (const p of parts) { if (keep.includes(p) || p.cells.length < 0.25 * parts[0].cells.length) continue; const gap = Math.max(p.lx - khi, klo - p.hx); if (gap <= near) { keep.push(p); klo = Math.min(klo, p.lx); khi = Math.max(khi, p.hx); grew = true; } } }
    if (!keep.length) keep = [parts[0]];
    // opts.follow (x ranges of the parts kept a step above): below the crotch the legs spread apart as they go down, further
    // than `near`; a part that continues one kept above is a leg and is kept however far apart (a hand never continues a leg)
    if (opts.follow && BRK !== "legfollow") { const tol = 2 * g, f = parts.filter(p => p.cells.length >= 0.1 * parts[0].cells.length && opts.follow.some(r => p.lx <= r[1] + tol && p.hx >= r[0] - tol)); if (f.length) keep = f; }
    if (opts.out) opts.out.ranges = keep.map(p => [p.lx, p.hx]);
    const pts = []; for (const p of keep) for (const a of p.cells) pts.push([x0 + ((a / nz) | 0) * g, z0 + (a % nz) * g]);
    return opts.parts ? { hull: hull2(pts), parts: keep.length } : hull2(pts);
  }
  // sections at heights ys (ascending), worked out top down so that below the crotch (opts.crotch, or once the legs have
  // parted) each height keeps the parts that continue those kept above it
  function sectionsDown(field, ys, opts) {
    const out = new Array(ys.length); let follow = null;
    for (let k = ys.length - 1; k >= 0; k--) { const y = ys[k], o = Object.assign({}, opts, { out: {}, follow: follow && (opts.crotch === undefined || y < opts.crotch) ? follow : null });
      out[k] = sectionAt(field, y, o); const r = o.out.ranges;
      if (r && (follow || r.length >= 2 || opts.crotch !== undefined)) follow = r; }   // (with the crotch known, the trunk just above it leads the legs in)
    return out;
  }
  function inflate(h, by) {   // move every hull point out from the middle by `by`
    let cx = 0, cz = 0; for (const p of h) { cx += p[0]; cz += p[1]; } cx /= h.length; cz /= h.length;
    return { pts: h.map(p => { const dx = p[0] - cx, dz = p[1] - cz, l = Math.hypot(dx, dz) || 1; return [p[0] + dx / l * by, p[1] + dz / l * by]; }), cx, cz };
  }
  // split a closed (x,z) loop at its leftmost and rightmost points into a front arc and a back arc (both left to right)
  function arcs(loop, cz) {
    // split where the loop crosses the line through its middle (z = cz), left and right: a flat side of the loop then
    // still splits at its middle, not at whichever end is a hair further out
    if (cz !== undefined && BRK !== "arcsplit") { const L2 = [];
      for (let i = 0; i < loop.length; i++) { const a = loop[i], b = loop[(i + 1) % loop.length]; L2.push(a);
        if ((a[1] - cz) * (b[1] - cz) < 0) { const t = (cz - a[1]) / (b[1] - a[1]); L2.push([a[0] + t * (b[0] - a[0]), cz, 1]); } }
      loop = L2; }
    let il = -1, ir = -1;
    for (let i = 0; i < loop.length; i++) if (loop[i][2]) { if (il < 0 || loop[i][0] < loop[il][0]) il = i; if (ir < 0 || loop[i][0] > loop[ir][0]) ir = i; }
    if (il < 0 || il === ir) { il = 0; ir = 0; for (let i = 0; i < loop.length; i++) { if (loop[i][0] < loop[il][0]) il = i; if (loop[i][0] > loop[ir][0]) ir = i; } }
    const walk = (a, b) => { const o = [loop[a]]; for (let i = a; i !== b;) { i = (i + 1) % loop.length; o.push(loop[i]); } return o; };
    let A = walk(il, ir), B = walk(ir, il).reverse();
    const meanZ = a => a.reduce((s, p) => s + p[1], 0) / a.length;
    if (meanZ(A) < meanZ(B)) { const t = A; A = B; B = t; }
    const len = a => { const c = [0]; for (let i = 1; i < a.length; i++) c.push(c[i - 1] + Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1])); return c; };
    return { front: A, back: B, fl: len(A), bl: len(B) };
  }
  function along(arc, cum, t) {   // the point a fraction t along an arc
    const L = cum[cum.length - 1] * Math.max(0, Math.min(1, t));
    let k = 1; while (k < cum.length - 1 && cum[k] < L) k++;
    const f = (L - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1);
    return [arc[k - 1][0] + f * (arc[k][0] - arc[k - 1][0]), arc[k - 1][1] + f * (arc[k][1] - arc[k - 1][1])];
  }
  // sections every `step` from yLo to yHi; each inflated by `clear`, then widened if its front arc is shorter than the
  // panel's own width there (so the cloth starts at its natural size, not squeezed)
  function sectionTable(field, yLo, yHi, step, W, clear, opts) {
    const rows = [], ys = []; for (let y = yLo; y <= yHi + 1e-9; y += step) ys.push(y);
    const secs = sectionsDown(field, ys, opts);
    for (let k = 0; k < ys.length; k++) { const y = ys[k];
      const h = secs[k]; if (!h || h.length < 3) { rows.push(null); continue; }
      let inf = inflate(h, clear), a = arcs(inf.pts, inf.cz);
      const need = 2 * W(y), have = Math.min(a.fl[a.fl.length - 1], a.bl[a.bl.length - 1]);
      // more cloth than the body's girth: it stands out in front and behind, not out at the sides (where the hands hang)
      if (have < need) { const base = inf.pts; let f = 1;
        for (let it = 0; it < 40 && Math.min(a.fl[a.fl.length - 1], a.bl[a.bl.length - 1]) < need; it++) { f *= 1 + 0.5 * (need / Math.min(a.fl[a.fl.length - 1], a.bl[a.bl.length - 1]) - 1);
          const pts = base.map(p => [p[0], inf.cz + (p[1] - inf.cz) * f]); a = arcs(pts, inf.cz); } }
      rows.push({ y, a, cx: inf.cx, cz: inf.cz });
    }
    // fill gaps from the nearest row
    for (let i = 0; i < rows.length; i++) if (!rows[i]) { for (let d = 1; d < rows.length; d++) { if (rows[i - d]) { rows[i] = rows[i - d]; break; } if (rows[i + d]) { rows[i] = rows[i + d]; break; } } }
    if (!rows.some(Boolean)) throw new Error("no body found between the hem and the chest");
    return { rows, yLo, step };
  }

  // ---------- putting the panels round the body ----------
  // Below `yRef` each point goes to its fraction across the panel along the section's front (or back) arc at its height.
  // Above it, toward the shoulder seam, the arc at yRef is drawn in to the seam's own line (front and back meet on it).
  function place(mesh, o, tab, opts) {
    const n = mesh.n, P = new Float32Array(n * 3), uv = mesh.uv, W = o.W, top = opts.top, yRef = opts.yRef;
    const row = y => tab.rows[Math.max(0, Math.min(tab.rows.length - 1, Math.round((y - tab.yLo) / tab.step)))];
    const topY = x => { if (x <= top[0][0]) return top[0][1]; for (let k = 1; k < top.length; k++) if (x <= top[k][0]) { const t = (x - top[k - 1][0]) / (top[k][0] - top[k - 1][0]); return top[k - 1][1] + t * (top[k][1] - top[k - 1][1]); } return top[top.length - 1][1]; };
    const ridgeZ = opts.ridgeZ;
    for (let i = 0; i < n; i++) {
      const x = uv[i * 2], y = uv[i * 2 + 1], sd = mesh.side[i], r = row(Math.min(y, yRef)), w = W(Math.min(y, yRef));
      const t = (x + w) / (2 * w), arc = sd >= 0 ? r.a.front : r.a.back, cum = sd >= 0 ? r.a.fl : r.a.bl;
      let p = along(arc, cum, t);
      if (t > 1 || t < 0) { const end = t > 1 ? arc[arc.length - 1] : arc[0]; p = [end[0] + (t > 1 ? 1 : -1) * Math.abs(t > 1 ? t - 1 : t) * 2 * w, end[1]]; }
      let X = p[0], Z = p[1], Y = y;
      if (y > yRef) {
        const ty = topY(x), f = Math.max(0, Math.min(1, (ty - y) / Math.max(1e-6, ty - yRef))), s = f * f * (3 - 2 * f);
        // at the seam line: the flat x, on the ridge; at yRef: the arc
        X = x + (X - x) * s; Z = ridgeZ + (Z - ridgeZ) * s; Y = y + (opts.lift || 0) * (1 - s);   // lifted a little: it drops onto the shoulders
      }
      // out of the body the panel's own way: the front forward, the back backward, a seam point upward (never sideways
      // along the skin's slope, which splits neighbours apart)
      // a sleeve (opts.sleeve): laid flat it runs straight out from the shoulder; it is put on as a tube round the arm, along
      // the arm's own line (straight out, a long sleeve fell onto an arm angled down and bunched above the elbow; break sleevearm):
      // the shoulder line on top of the arm, the underarm seam under it, the front panel's half in front and the back's behind
      const sv = opts.sleeve, ax = sv && sv.arms[x > 0 ? 1 : -1];
      if (ax && BRK !== "sleevearm" && Math.abs(x) > sv.half) { const s0 = Math.abs(x) - sv.half, sl = sv.reach ? s0 * sv.reach / (sv.tip - sv.half) : s0, uy = sv.armholeY + (sv.underY - sv.armholeY) * Math.min(1, s0 / (sv.tip - sv.half)), ty = topY(Math.abs(x) * (x > 0 ? 1 : -1) * (x > 0 ? 1 : 1));
        if (y > uy - 1e-9) { const wS = Math.max(1e-6, ty - uy), f = Math.max(0, Math.min(1, (ty - y) / wS)), ph = f * Math.PI, R = 1.15 * wS / Math.PI, sd2 = sd || 0;
          const c = Math.cos(ph) * R, z = Math.sin(ph) * R * sd2;
          X = ax.o[0] + ax.a[0] * sl + ax.up[0] * c + ax.fw[0] * z; Y = ax.o[1] + ax.a[1] * sl + ax.up[1] * c + ax.fw[1] * z; Z = ax.o[2] + ax.a[2] * sl + ax.up[2] * c + ax.fw[2] * z; } }
      P[i * 3] = X; P[i * 3 + 1] = Y; P[i * 3 + 2] = Z;
    }
    // out of the body the panel's own way: the front forward, the back backward, a seam point upward (never along the skin's
    // slope, which splits neighbours apart). Each point's push is spread to its neighbours (fading 10% a step) so the panel
    // moves out as a sheet rather than tearing between points that were inside and points that were not
    if (opts.field && BRK !== "placeout") {
      const sm = [0, 0, 0, 0], step = opts.clear * 0.25, need = new Float32Array(n);
      for (let i = 0; i < n; i++) { const sd = mesh.side[i]; let X = P[i * 3], Y = P[i * 3 + 1], Z = P[i * 3 + 2], k = 0;
        if (sd === 0 && (mesh.kind[i] === "side" || mesh.kind[i] === "underarm")) continue;   // a side seam stands out at the side: only a hand can be there, and the cloth will slide off it
        for (; k < 200 && opts.field.sample(X, Y, Z, sm) && sm[0] < opts.clear; k++) { if (sd > 0) Z += step; else if (sd < 0) Z -= step; else Y += step; }
        need[i] = k * step; }
      const nb = Array.from({ length: n }, () => []), T = mesh.T;
      for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3]; if (mesh.side[a] === mesh.side[b]) { nb[a].push(b); nb[b].push(a); } }
      for (let it = 0; it < 40; it++) { let ch = false; for (let i = 0; i < n; i++) for (const j of nb[i]) { const v = need[j] - 0.3 * opts.clear; if (v > need[i]) { need[i] = v; ch = true; } } if (!ch) break; }
      for (let i = 0; i < n; i++) { const sd = mesh.side[i]; if (sd > 0) P[i * 3 + 2] += need[i]; else if (sd < 0) P[i * 3 + 2] -= need[i]; else P[i * 3 + 1] += need[i]; }
      // a point the spread pushed into a limb (the back of a cap that started in front of the arm) goes on through it
      for (let i = 0; i < n; i++) { const sd = mesh.side[i]; if (!sd || !need[i]) continue;
        for (let k = 0; k < 200 && opts.field.sample(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], sm) && sm[0] < 0; k++) P[i * 3 + 2] += sd * step; }
    }
    return P;
  }

  // ---------- rest lengths from the flat panels ----------
  // Every edge's length is its length on the flat panel. A bend (the two far corners of a pair of triangles) is measured with
  // the pair unfolded flat about their shared edge (across a seam, the back triangle is turned over onto the front's side).
  function flatRest(cloth, mesh) {
    const uv = mesh.uv, E = cloth.E, B = cloth.B, nE = cloth.L.length - (cloth.nTies || 0);
    for (let e = 0; e < nE; e++) { const a = E[e * 2], b = E[e * 2 + 1]; cloth.L[e] = Math.hypot(uv[a * 2] - uv[b * 2], uv[a * 2 + 1] - uv[b * 2 + 1]); }
    // which edge each bend crosses: find the shared pair of the two far corners
    const T = mesh.T, tri = new Map();
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], c = T[t + (k + 2) % 3], key = a < b ? a * mesh.n + b : b * mesh.n + a; const l = tri.get(key); if (l) l.push(c); else tri.set(key, [c]); }
    const cOf = new Map(); for (const [key, l] of tri) if (l.length === 2) { const a = Math.floor(key / mesh.n), b = key % mesh.n; cOf.set(l[0] < l[1] ? l[0] * mesh.n + l[1] : l[1] * mesh.n + l[0], [a, b]); }
    for (let k = 0; k < cloth.BL.length; k++) {
      const c = B[k * 2], d = B[k * 2 + 1], ab = cOf.get(c < d ? c * mesh.n + d : d * mesh.n + c); if (!ab) continue;
      const [a, b] = ab, ax = uv[a * 2], ay = uv[a * 2 + 1], ex = uv[b * 2] - ax, ey = uv[b * 2 + 1] - ay, el = Math.hypot(ex, ey) || 1, ux = ex / el, uy = ey / el;
      const lc = [(uv[c * 2] - ax) * ux + (uv[c * 2 + 1] - ay) * uy, (uv[c * 2] - ax) * -uy + (uv[c * 2 + 1] - ay) * ux];
      const ld = [(uv[d * 2] - ax) * ux + (uv[d * 2 + 1] - ay) * uy, (uv[d * 2] - ax) * -uy + (uv[d * 2 + 1] - ay) * ux];
      const dy = Math.sign(lc[1]) === Math.sign(ld[1]) ? -ld[1] : ld[1];   // unfolded: on the other side of the edge
      cloth.BL[k] = Math.hypot(lc[0] - ld[0], lc[1] - dy);
    }
  }

  // ---------- the belt ----------
  // Inside the belt's band the cloth is drawn in to the skin (closing over `secs` to `gap` off it), and the edges there may
  // shorten freely (the extra cloth gathers instead of fighting the belt).
  function beltBand(cloth, y0, y1) {   // which edges and bends are in the band now (they may shorten freely: the cloth bunches)
    const n = cloth.n, inBand = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const y = cloth.x[i * 3 + 1]; if (y >= y0 - 0.01 && y <= y1 + 0.01 && !(cloth.noBelt && cloth.noBelt[i])) inBand[i] = 1; }   // (cloth.noBelt: a sleeve's points, which pass the belt's height by the hips)
    const slack = cloth.slack || (cloth.slack = new Uint8Array(cloth.L.length)), slackB = cloth.slackB || (cloth.slackB = new Uint8Array(cloth.BL.length));
    for (let e = 0; e < cloth.L.length; e++) slack[e] = inBand[cloth.E[e * 2]] || inBand[cloth.E[e * 2 + 1]] ? 1 : cloth.buckle ? cloth.buckle[e] : 0;
    for (let b = 0; b < cloth.BL.length; b++) slackB[b] = inBand[cloth.B[b * 2]] || inBand[cloth.B[b * 2 + 1]] ? 1 : 0;
    if (cloth.IB) { const IB = cloth.IB, off = cloth.Ioff; for (let b = 0; b < off.length; b++) off[b] = inBand[IB[b * 4]] || inBand[IB[b * 4 + 1]] || inBand[IB[b * 4 + 2]] || inBand[IB[b * 4 + 3]] ? 1 : 0; }
    return { inBand, slack, slackB };
  }

  // the belt as a ring: the body's section at the belt (its hull, `by` out from the skin); a point in the band outside the
  // ring is drawn onto it (across the body only, never up or down), so the cloth gathers round the waist under it
  // rings every 5 mm through the band (the hips widen under a low belt), each the body's hull at that height
  function beltRing(field, y0, y1, opts) { const rows = []; for (let y = y0 - 0.01; y <= y1 + 0.01 + 1e-9; y += 0.005) rows.push(sectionAt(field, y, opts)); return { y0: y0 - 0.01, rows, band: [y0, y1] }; }
  function cinchRing(cloth, band, belt, by, fold) {   // fold: how far past the ring a fold may stand (so folds run on under the belt)
    if (BRK === "beltband") return 0;
    const x = cloth.x, cache = belt._c && belt._by === by ? belt._c : (belt._by = by, belt._c = belt.rows.map(h => h ? inflate(h, by).pts : null)); let moved = 0;
    for (let i = 0; i < cloth.n; i++) { const j = i * 3, py = x[j + 1]; if (py < belt.band[0] || py > belt.band[1]) continue;
      if (cloth.noBelt && cloth.noBelt[i]) continue;   // (a sleeve passing the belt's height is not drawn in; break sleevebelt)
      const ring = cache[Math.max(0, Math.min(cache.length - 1, Math.round((py - belt.y0) / 0.005)))]; if (!ring) continue; const px = x[j], pz = x[j + 2];
      if (inPoly(px, pz, ring)) continue;
      const F = BRK === "beltflat" ? 0 : (fold && fold.length ? fold[i] : fold || 0);   // (or each point's own)
      let best = Infinity, bx = px, bz = pz;
      for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0, qx = a[0] + t * dx, qz = a[1] + t * dz, d = (px - qx) ** 2 + (pz - qz) ** 2; if (d < best) { best = d; bx = qx; bz = qz; } }
      const ex = Math.sqrt(best); if (ex <= F) continue; const f = F / ex; x[j] = bx + (px - bx) * f; x[j + 2] = bz + (pz - bz) * f; moved++; }
    return moved;
  }
  function cinch(cloth, field, band, target, k) {
    const x = cloth.x, s = [0, 0, 0, 0];
    for (let i = 0; i < cloth.n; i++) { if (!band.inBand[i]) continue; const j = i * 3;
      if (!field.sample(x[j], x[j + 1], x[j + 2], s)) continue;
      if (s[0] > target) { const m = (s[0] - target) * k; x[j] -= s[1] * m; x[j + 1] -= s[2] * m * 0.2; x[j + 2] -= s[3] * m; } }
  }

  // ---------- measures for the checks ----------
  function strain(cloth) {   // per edge: placed length over flat length, minus one (stretch only counts outside the belt)
    const out = [], x = cloth.x, nE = cloth.L.length - (cloth.nTies || 0);
    for (let e = 0; e < nE; e++) { const a = cloth.E[e * 2], b = cloth.E[e * 2 + 1]; out.push(Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]) / cloth.L[e] - 1); }
    return out;
  }
  function openLoops(T, n) {   // count the loops of open edges (each edge used by one triangle)
    const cnt = new Map();
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], key = a < b ? a * n + b : b * n + a; cnt.set(key, (cnt.get(key) || 0) + 1); }
    const adj = new Map(); let bad = 0;
    for (const [key, c] of cnt) { if (c > 2) bad++; if (c !== 1) continue; const a = Math.floor(key / n), b = key % n; (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); }
    const seen = new Set(); let loops = 0;
    for (const v of adj.keys()) { if (seen.has(v)) continue; loops++; const q = [v]; seen.add(v); while (q.length) { const a = q.pop(); for (const b of adj.get(a)) if (!seen.has(b)) { seen.add(b); q.push(b); } } }
    return { loops, over: bad };
  }

  // flat strain of a placed or hung garment: each edge's length over its length on the flat panel, minus one
  function flatStrain(x, mesh, skip) {
    const out = [], T = mesh.T, uv = mesh.uv, seen = new Set();
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], key = a < b ? a * mesh.n + b : b * mesh.n + a; if (seen.has(key)) continue; seen.add(key);
      if (skip && (skip[a] || skip[b])) continue;
      const L = Math.hypot(uv[a * 2] - uv[b * 2], uv[a * 2 + 1] - uv[b * 2 + 1]); out.push(Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]) / L - 1); }
    return out;
  }

  // cloth through cloth: how many edges pass through a triangle they are not part of (0 for a garment that never crosses
  // itself)
  function selfCrossings(x, T, list) {   // (list: gets the middle of each crossing edge)
    const nT = T.length / 3; let me = 0; for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k] * 3, b = T[t * 3 + (k + 1) % 3] * 3; me += Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]); }
    const cs = 2 * me / (nT * 3), grid = new Map(), key = (i, j, k) => i + "," + j + "," + k;
    for (let t = 0; t < nT; t++) { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      const lo = [0, 1, 2].map(d => Math.floor(Math.min(x[a + d], x[b + d], x[c + d]) / cs)), hi = [0, 1, 2].map(d => Math.floor(Math.max(x[a + d], x[b + d], x[c + d]) / cs));
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const kk = key(i, j, k); let l = grid.get(kk); if (!l) grid.set(kk, l = []); l.push(t); } }
    const seen = new Set(); let hits = 0;
    for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) { const p = T[t * 3 + e], q = T[t * 3 + (e + 1) % 3], ek = p < q ? p + "_" + q : q + "_" + p; if (seen.has(ek)) continue; seen.add(ek);
      const P = p * 3, Q = q * 3, lo = [0, 1, 2].map(d => Math.floor(Math.min(x[P + d], x[Q + d]) / cs)), hi = [0, 1, 2].map(d => Math.floor(Math.max(x[P + d], x[Q + d]) / cs)), done = new Set();
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const l = grid.get(key(i, j, k)); if (!l) continue;
        for (const u of l) { if (done.has(u)) continue; done.add(u); const A = T[u * 3], B = T[u * 3 + 1], C = T[u * 3 + 2]; if (A === p || A === q || B === p || B === q || C === p || C === q) continue;
          if (segTri(x, P, Q, A * 3, B * 3, C * 3)) { hits++; if (list) list.push([(x[P] + x[Q]) / 2, (x[P + 1] + x[Q + 1]) / 2, (x[P + 2] + x[Q + 2]) / 2, p, q, A, B, C]); break; } } } }
    return hits;
  }
  function segTri(x, P, Q, A, B, C) {   // does segment PQ pass through triangle ABC (Moller-Trumbore, strictly inside)
    const dx = x[Q] - x[P], dy = x[Q + 1] - x[P + 1], dz = x[Q + 2] - x[P + 2], e1x = x[B] - x[A], e1y = x[B + 1] - x[A + 1], e1z = x[B + 2] - x[A + 2], e2x = x[C] - x[A], e2y = x[C + 1] - x[A + 1], e2z = x[C + 2] - x[A + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) return false;
    const inv = 1 / det, tx = x[P] - x[A], ty = x[P + 1] - x[A + 1], tz = x[P + 2] - x[A + 2], uu = (tx * px + ty * py + tz * pz) * inv; if (uu <= 0 || uu >= 1) return false;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, vv = (dx * qx + dy * qy + dz * qz) * inv; if (vv <= 0 || uu + vv >= 1) return false;
    const tt = (e2x * qx + e2y * qy + e2z * qz) * inv; return tt > 0 && tt < 1;
  }

  // ---------- the legs as one column (for a skirt) ----------
  // A skirt spans the legs; it never goes between them. Below the crotch each height has the convex hull of both legs'
  // section; a skirt point inside it is moved out to its edge, across the body only (never up or down) and with no grip,
  // so the hem rests on the legs as on one column and slides freely instead of falling into the gap between the knees and
  // catching there. Above the crotch the body is one piece and nothing is needed. Returns null when the legs never part.
  function legHull(field, y0, y1, step, opts) {
    const rows = [], ys = []; let crotch = null; for (let y = y0; y <= y1 + 1e-9; y += step) ys.push(y);
    const secs = sectionsDown(field, ys, Object.assign({ parts: true }, opts));
    for (let k = 0; k < ys.length; k++) { const y = ys[k], sec = secs[k]; rows.push(sec);
      if (sec && sec.parts < 2 && y > y0 + 4 * step && crotch === null && !(opts.crotch > y)) crotch = y; }   // (opts.crotch: known from the body's landmarks)
    if (crotch === null) return null;
    const n = Math.round((crotch - y0) / step); return { y0, step, rows: rows.slice(0, n).map(h => h ? h.hull : null), top: crotch };
  }
  function keepOffLegs(cloth, legs, gap) {
    if (!legs || BRK === "legcolumn") return 0;
    const x = cloth.x, R = legs.rows; let moved = 0;
    for (let i = 0; i < cloth.n; i++) { const j = i * 3, py = x[j + 1]; if (py >= legs.top || py < legs.y0) continue;
      const ring = R[Math.min(R.length - 1, Math.round((py - legs.y0) / legs.step))]; if (!ring) continue; const px = x[j], pz = x[j + 2];
      if (!inPoly(px, pz, ring)) continue;
      let best = Infinity, bx = px, bz = pz, ex = 0, ez = 0;
      for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0, qx = a[0] + t * dx, qz = a[1] + t * dz, d = (px - qx) ** 2 + (pz - qz) ** 2;
        if (d < best) { best = d; bx = qx; bz = qz; const l = Math.sqrt(l2) || 1; ex = dz / l; ez = -dx / l; } }
      // the hull runs counter-clockwise in (x, z), so (dz, -dx) points out of it
      x[j] = bx + ex * gap; x[j + 2] = bz + ez * gap; cloth.prev[j] = x[j]; cloth.prev[j + 2] = x[j + 2]; moved++; }
    return moved;
  }

  // ---------- reading a cut garment (Stage 3) ----------
  // Every number comes from slices: the garment's own points cut into bands, and the body's inside cells cut the same way.
  // Lumps, inner shells, holes, fringe and the strip where a belt was cut out do not move a hull or a median.

  // the body's parts in one horizontal slice: [{ n: cells, cx, cz, lx, hx, pts: [[x,z]...] }], biggest first
  function sliceParts(field, y, g) {
    const lo = field.lo, s = [0, 0, 0, 0], x0 = lo[0], z0 = lo[2], nx = Math.floor(field.nx * field.cs / g), nz = Math.floor(field.nz * field.cs / g), ins = new Uint8Array(nx * nz);
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) if (field.sample(x0 + i * g, y, z0 + k * g, s) && s[0] < 0) ins[i * nz + k] = 1;
    const lab = new Int32Array(nx * nz).fill(-1), parts = [];
    for (let c = 0; c < nx * nz; c++) if (ins[c] && lab[c] < 0) {
      const q = [c], pts = []; lab[c] = parts.length; let sx = 0, sz = 0, lx = Infinity, hx = -Infinity;
      while (q.length) { const a = q.pop(), i = (a / nz) | 0, k = a % nz, x = x0 + i * g, z = z0 + k * g; pts.push([x, z]); sx += x; sz += z; lx = Math.min(lx, x); hx = Math.max(hx, x);
        for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + di, K = k + dk; if (I < 0 || K < 0 || I >= nx || K >= nz) continue; const b = I * nz + K; if (ins[b] && lab[b] < 0) { lab[b] = parts.length; q.push(b); } } }
      parts.push({ n: pts.length, cx: sx / pts.length, cz: sz / pts.length, lx, hx, pts });
    }
    return parts.sort((a, b) => b.n - a.n);
  }
  // the garment's family, read from a cut as it lies on the body (cloth plan stage 5, the type chooser; the crotch rule): its top
  // above the armpits or at the waist, and at mid-thigh whether the cloth bridges the gap between the legs (a skirt, or a tunic's
  // or dress's skirt) or wraps each leg alone (trousers); at the waist, a gap of o.gap or more in the cloth round the trunk is an
  // open front (a coat or open robe). Returns { family: "tunic" | "skirt" | "trousers" | "open", why: [...] }: "tunic" covers
  // dresses and robes too (their length is read later); a wrap from the waist that stops above mid-thigh is a short skirt
  function readFamily(field, u, bodyP, G, o) {
    o = Object.assign({ gap: 35, near: 0.012, band: 0.25 }, o || {}); const L = bodyLandmarks(field, u, bodyP), H = L.H, n = G.length / 3, why = [];
    let top = -Infinity, bot = Infinity; for (let i = 0; i < n; i++) { top = Math.max(top, G[i * 3 + 1]); bot = Math.min(bot, G[i * 3 + 1]); }
    const upper = top > L.armpit - 0.05 * H, yT = L.crotch - 0.12 * H, yW = (L.crotch + L.armpit) / 2; why.push("top " + (upper ? "above the armpits" : "at or below the waist"));
    // mid-thigh: the two legs, and the cloth in the gap between their inner sides
    let legs = null, bridge = null;
    if (bot < yT) { const ps = sliceParts(field, yT, 0.0065 * u).slice(0, 2);
      if (ps.length === 2) { const [A, B] = ps[0].cx < ps[1].cx ? ps : [ps[1], ps[0]], inL = A.hx, inR = B.lx, mx = (inL + inR) / 2, half = Math.max(0.004 * u, o.band * (inR - inL) / 2);
        let k = 0; for (let i = 0; i < n; i++) if (Math.abs(G[i * 3 + 1] - yT) < o.near * u && Math.abs(G[i * 3] - mx) < half) k++;
        bridge = BRK === "crotchrule" ? true : k > 0; legs = { gap: +((inR - inL) / u).toFixed(3) }; why.push(bridge ? "at mid-thigh the cloth crosses between the legs (" + k + " points)" : "at mid-thigh each leg is wrapped alone"); } }
    else why.push("ends above mid-thigh");
    // the waist: the cloth's turn round the trunk, in 10 degree bins; the widest empty run
    let open = false; { const md = L.mid(yW), bins = new Uint8Array(36);
      for (let i = 0; i < n; i++) if (Math.abs(G[i * 3 + 1] - yW) < o.near * u) { const a = Math.atan2(G[i * 3 + 2] - md[1], G[i * 3] - md[0]); bins[((Math.floor((a + Math.PI) / (2 * Math.PI) * 36) % 36) + 36) % 36] = 1; }
      const any = bins.some(b => b); let run = 0, best = 0; if (any) for (let k = 0; k < 72; k++) { if (!bins[k % 36]) { run++; best = Math.max(best, run); } else run = 0; }
      if (any && best * 10 >= o.gap && BRK !== "openfront") { open = true; why.push("open at the waist (" + best * 10 + " degrees with no cloth)"); } else if (any) why.push("closed round the waist"); }
    const family = upper ? (open ? "open" : "tunic") : bridge === false ? "trousers" : "skirt";
    return { family, why, legs };
  }
  // landmarks from the body's slices: crotch (the legs join), armpit (the arms join the trunk), shoulder top, neck, and
  // the trunk's middle and half-width at each height
  function bodyLandmarks(field, u, P) { if (field.marks) return field.marks;
    let hy = -Infinity, ly = Infinity; for (let i = 1; i < P.length; i += 3) { hy = Math.max(hy, P[i]); ly = Math.min(ly, P[i]); }
    const H = hy - ly, g = 0.0065 * u, step = 0.005 * u, rows = [];
    for (let y = ly + 0.3 * H; y < hy - 0.02 * H; y += step) { const ps = sliceParts(field, y, g); rows.push({ y, ps }); }
    const big = r => r.ps.length ? r.ps[0] : null;
    let crotch = null, armpit = null, armsSeen = false;
    for (const r of rows) { const b = big(r); if (!b) continue; const legs = r.ps.filter(p => p.n >= 0.25 * b.n).length;
      if (crotch === null) { if (legs === 1 && r.y > ly + 0.35 * H) crotch = r.y; continue; }
      const arms = r.ps.filter(p => p !== b && p.n >= 0.03 * b.n && p.n >= 30).length;
      if (arms >= 2) armsSeen = true; else if (armsSeen && arms === 0 && r.y > crotch + 0.15 * H) { armpit = r.y; break; } }
    if (crotch === null || armpit === null) throw new Error("the body's legs or arms could not be found (crotch " + crotch + ", armpit " + armpit + ")");
    const at = y => rows[Math.max(0, Math.min(rows.length - 1, Math.round((y - rows[0].y) / step)))];
    const half = y => { const b = big(at(y)); return b ? (b.hx - b.lx) / 2 : 0; }, mid = y => { const b = big(at(y)); return b ? [b.cx, b.cz] : [0, 0]; };
    const wA = half(armpit + 0.01 * H); let shoulder = armpit; for (const r of rows) if (r.y > armpit && half(r.y) >= 0.7 * wA) shoulder = r.y;
    let neck = shoulder, nw = Infinity; for (const r of rows) if (r.y > shoulder && r.y < shoulder + 0.1 * H) { const w = half(r.y); if (w < nw) { nw = w; neck = r.y; } }
    return { ly, hy, H, crotch, armpit, shoulder, neck, neckHalf: nw, rows, at, half, mid, step };
  }
  // the trunk's or an arm's: which body part a point at height y is nearest to (below the armpit, the arms are parts of
  // their own; above it, a point further out than the trunk at the armpit is over the arm)
  function onArm(L, x, y, z) {
    if (y >= L.armpit) { const m = L.mid(L.armpit - 0.02 * L.H); return Math.abs(x - m[0]) > L.half(L.armpit - 0.02 * L.H) + 0.02 * L.H; }
    if (y <= L.crotch) return false;
    const r = L.at(y); if (!r.ps.length) return false; let best = Infinity, bi = 0;
    for (let k = 0; k < Math.min(r.ps.length, 6); k++) { const p = r.ps[k]; if (k && p.n < 30) continue; const d = Math.hypot(x - p.cx, z - p.cz) - Math.sqrt(p.n) * 0.3 * (r.ps[0].pts.length ? 1 : 1) * 0; if (d < best) { best = d; bi = k; } }
    return bi !== 0;
  }
  function perim(h) { let s = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; s += Math.hypot(a[0] - b[0], a[1] - b[1]); } return s; }
  // a band of an extra piece that goes all the way round the trunk (a belt or sash): [y0, y1] or null
  function readBelt(L, pieces) {
    // per direction round the trunk (36), the middle height of the piece's points near the trunk between crotch and armpit,
    // and how tall it is there; a piece seen in at least 27 directions goes round the body: the band is the median middle
    // plus and minus half the median height (a tilted belt reads as its mean height)
    // (the pieces read together too: a belt cut in halves, front and back, goes round only as a pair; Tobb's, 1 Dec; break
    // beltjoin: each piece alone)
    let best = null; const all = pieces.length > 1 && BRK !== "beltjoin" ? (() => { let n = 0; for (const P of pieces) n += P.length; const A = new Float32Array(n); let o = 0; for (const P of pieces) { A.set(P, o); o += P.length; } return A; })() : null;
    for (const P of all ? pieces.concat([all]) : pieces) { const ys = Array.from({ length: 36 }, () => []);
      for (let i = 0; i < P.length; i += 3) { const y = P[i + 1]; if (y < L.crotch || y > L.armpit) continue; const m = L.mid(y), dx = P[i] - m[0], dz = P[i + 2] - m[1];
        if (Math.hypot(dx, dz) > L.half(y) + 0.06 * L.H) continue; ys[Math.min(35, Math.floor((Math.atan2(dz, dx) + Math.PI) / (2 * Math.PI) * 36))].push(y); }
      const mids = [], tall = [];
      for (const a of ys) { if (a.length < 3) continue; a.sort((p, q) => p - q); const q = f => a[Math.floor(f * (a.length - 1))]; mids.push(q(0.5)); tall.push(q(0.9) - q(0.1)); }
      if (mids.length < 27) continue; mids.sort((a, b) => a - b); tall.sort((a, b) => a - b);
      if (BRK === "beltmedian") { const all = [].concat(...ys).sort((p, q) => p - q); mids.length = 0; mids.push(all[0], all[all.length - 1]); tall.length = 0; tall.push(all[all.length - 1] - all[0]); }
      const c = mids[mids.length >> 1], w = Math.max(0.02 * L.H, Math.min(0.06 * L.H, tall[tall.length >> 1])), band = [c - w / 2, c + w / 2];
      if (!best || mids.length > best.n) best = { band, n: mids.length }; }
    return best ? best.band : null;
  }
  // read a tunic-family garment: body { P, T } and its field, the garment's points, other pieces (belt candidates).
  // Returns { m: the pattern's numbers, yRef, belt, type, L, readings }
  // the scale sensor: the cut was made on the generator's own figure, which may be slimmer, shorter or longer in the body than
  // the body the new garment is for. Both are measured the same way (floor, armpit, neck; the trunk's width at the armpit)
  // and the garment's points (and the other pieces) are carried from the one to the other: heights piece by piece between
  // those marks, widths about the trunk's middle by the ratio of the two trunks. Returns the moved copies and what it found.
  // the trunk's girth at height y: the hull of the biggest piece of the body's slice there (arms and hands are pieces of
  // their own; a body section can take in a hand hanging close to the side, which made the cut's ease read under 1)
  function trunkGirth(L, y) { const r = L.at(y), b = r && r.ps.length ? r.ps[0] : null; return b && b.pts.length >= 12 ? perim(hull2(b.pts)) : null; }
  function warpToBody(srcL, L, pts) {
    const ks = [[srcL.ly, L.ly], [srcL.armpit, L.armpit], [srcL.neck, L.neck]], r = L.half(L.armpit + 0.01 * L.H) / (srcL.half(srcL.armpit + 0.01 * srcL.H) || 1);
    const mapY = y => { if (y <= ks[0][0]) return ks[0][1] + (y - ks[0][0]); for (let k = 1; k < ks.length; k++) if (y <= ks[k][0]) { const t = (y - ks[k - 1][0]) / (ks[k][0] - ks[k - 1][0]); return ks[k - 1][1] + t * (ks[k][1] - ks[k - 1][1]); } return ks[2][1] + (y - ks[2][0]); };
    // (one middle for every height, the trunk's at the chest: lower down the biggest slice may be one leg, not the trunk)
    const cS = srcL.mid(srcL.armpit - 0.12 * srcL.H), cD = L.mid(L.armpit - 0.12 * L.H);
    const out = pts.map(P => { const Q = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { const y = P[i + 1], y2 = mapY(y), ms = cS, md = cD;
      Q[i] = md[0] + (P[i] - ms[0]) * r; Q[i + 1] = y2; Q[i + 2] = md[1] + (P[i + 2] - ms[1]) * r; } return Q; });
    return { pts: out, ratio: r, heights: ks };
  }
  // grading: a pattern read once on the figure's own body (rdRef) carried to another body (rd: the same cut read there): each
  // read height keeps the width it has on the figure's body, times how much bigger or smaller the new body's trunk is at
  // the same height (chest, waist, hip; the hem keeps its flare over the hip), never under the body plus 8%, the way a
  // pattern is graded from size to size. (The scale sensor alone carries every height by the chest's ratio: a heavy body
  // got far more cloth at the hips than the cut, which the belt gathered into folds through each other; break grade)
  function gradeSides(rdRef, rd) {
    if (BRK === "grade") return rd.m;
    const T0 = rdRef.readings.tapes || [], T1 = rd.readings.tapes || [], Lr = rdRef.L, L = rd.L, w0 = y => { const s = rdRef.m.sides; if (y >= s[0][0]) return s[0][1]; for (let k = 1; k < s.length; k++) if (y >= s[k][0]) { const t = (y - s[k][0]) / (s[k - 1][0] - s[k][0]); return s[k][1] + t * (s[k - 1][1] - s[k][1]); } return s[s.length - 1][1]; };
    let hipR = null; const sides = rd.m.sides.map(([y, w]) => { const t1 = T1.find(q => Math.abs(q[0] - y) < 1e-6); if (!t1) return [y, w]; const t0 = T0.find(q => q[3] === t1[3]); if (!t0) return [y, w];
      if (t1[3] === "hem") return [y, hipR ? Math.max(w0(t0[0]) * hipR, 1.08 * t1[2] / 4) : w];
      const g0 = trunkGirth(Lr, t0[0]), g1 = trunkGirth(L, t1[0]); if (!g0 || !g1) return [y, w];
      const r = g1 / g0; if (t1[3] === "hip") hipR = r; return [y, Math.max(w0(t0[0]) * r, 1.08 * t1[2] / 4)]; });
    rd.readings.graded = sides.map((q, k) => [q[0], rd.m.sides[k][1], q[1]]);
    return Object.assign({}, rd.m, { sides });
  }

  // the whole pattern carried from the figure's own body to another, the way a size chart grades one garment: heights between
  // the body's marks (floor, crotch, armpit, shoulder, neck), widths at each height by the two trunks' girths there, the neck
  // and shoulder line by the shoulders' widths. The cut's style (one shoulder or two, the opening) is kept as read on its own
  // body (read on a small body through the warp, a strap could pass for a second shoulder; break gradefull)
  function gradePattern(rdRef, rd) {
    if (BRK === "gradefull") return gradeSides(rdRef, rd);
    const A = rdRef.L, B = rd.L, mk = L => [L.ly, L.crotch, L.armpit, L.shoulder, L.neck, L.ly + L.H];
    const a = mk(A), b = mk(B), Y = y => { let k = 0; while (k < a.length - 2 && y > a[k + 1]) k++; const t = (y - a[k]) / ((a[k + 1] - a[k]) || 1); return b[k] + t * (b[k + 1] - b[k]); };
    const wa = A.half(A.armpit + 0.01 * A.H), wb = B.half(B.armpit + 0.01 * B.H), sx = wb / wa;
    const m0 = rdRef.m, m = JSON.parse(JSON.stringify(m0));
    let hipR = null;
    m.sides = m0.sides.map(([y, w]) => { const y2 = Y(y), g0 = trunkGirth(A, Math.max(y, A.crotch + 0.02 * A.H)), g1 = trunkGirth(B, Math.max(y2, B.crotch + 0.02 * B.H)); const r = g0 && g1 ? g1 / g0 : sx; return [y2, w * r]; });
    m.hemY = Y(m0.hemY); m.armholeY = Y(m0.armholeY); if (m0.skirt && BRK !== "skirtgrade") m.waistY = Y(m0.waistY);
    m.top = m0.top.map(([x, y]) => [x * sx, Y(y)]);
    if (m0.neckDepth) m.neckDepth = m0.neckDepth * B.H / A.H;
    if (m0.oneShoulder) m.oneShoulder = { y: Y(m0.oneShoulder.y), neckCtl: [m0.oneShoulder.neckCtl[0] * sx, Y(m0.oneShoulder.neckCtl[1])] };
    if (m0.armholeCtl) m.armholeCtl = [m0.armholeCtl[0] * sx, Y(m0.armholeCtl[1])];
    if (m0.sleeve) m.sleeve = { width: m0.sleeve.width * sx };
    // the neck still passes the new body's head with room (the shoulder ratio alone made a child's neck too tight; break gradeneck)
    if (BRK !== "gradeneck" && B.neckHalf && m.top.length) { const nmin = B.neckHalf + 0.025 * B.H; if (m.top[0][0] < nmin) { const d = nmin - m.top[0][0], span = (m.top[m.top.length - 1][0] - m.top[0][0]) || 1, x0 = m.top[0][0];
      m.top = m.top.map(([x, y]) => [x + d * Math.max(0, 1 - (x - x0) / span), y]); } }
    // never under the new body plus 8% at a read height
    for (const q of m.sides) { const g = trunkGirth(B, Math.max(q[0], B.crotch + 0.02 * B.H)); if (g) q[1] = Math.max(q[1], 1.08 * g / 4); }
    return m;
  }
  function readTunic(field, u, bodyP, G, extras, opts) {
    const L = bodyLandmarks(field, u, bodyP), H = L.H;
    let scale = null;
    if (opts && opts.source && BRK !== "scalesensor") { const sL = bodyLandmarks(opts.source.field, u, opts.source.P), w = warpToBody(sL, L, [G].concat(extras || []));
      G = w.pts[0]; extras = w.pts.slice(1); scale = { widthRatio: w.ratio, heights: w.heights }; }
    // the other worn pieces (a pelt, a strap, a cape: everything but the belts), warped the same way when the cut is from another figure
    let covers = (opts && opts.covers) || [];
    if (covers.length && opts.source && BRK !== "scalesensor") covers = warpToBody(bodyLandmarks(opts.source.field, u, opts.source.P), L, covers).pts;
    const n = G.length / 3;
    const arm = new Uint8Array(n); for (let i = 0; i < n; i++) arm[i] = onArm(L, G[i * 3], G[i * 3 + 1], G[i * 3 + 2]) ? 1 : 0;
    const rd = { notes: [] };
    // hem: per direction round the trunk (72), the lowest garment point; the hem is their median (tassel ends included)
    const mh = L.mid(L.crotch + 0.05 * H), low = new Float64Array(72).fill(Infinity);
    for (let i = 0; i < n; i++) { if (arm[i] || G[i * 3 + 1] > L.armpit) continue; const a = Math.atan2(G[i * 3 + 2] - mh[1], G[i * 3] - mh[0]), k = Math.min(71, Math.floor((a + Math.PI) / (2 * Math.PI) * 72)); low[k] = Math.min(low[k], G[i * 3 + 1]); }
    const lows = Array.from(low).filter(isFinite).sort((a, b) => a - b); if (lows.length < 36) throw new Error("the garment does not go round the trunk");
    const hemY = BRK === "hemmedian" ? lows[0] : lows[lows.length >> 1]; rd.hemLowest = lows[0];   // (break hemmedian: the lowest point, a tassel's end)
    // girths: the hull of the garment's trunk points in a 2 cm band; the panel half-width is a quarter of it (front and back)
    const girth = y => { const pts = []; for (let i = 0; i < n; i++) if (!arm[i] && Math.abs(G[i * 3 + 1] - y) < 0.01 * u) pts.push([G[i * 3], G[i * 3 + 2]]); return pts.length >= 12 ? perim(hull2(pts)) : null; };
    // the waist: the trunk's narrowest section between the hip and the chest (where a fitted garment comes in)
    let waistY = null, wb = Infinity; for (let y = L.crotch + 0.12 * H; y < L.armpit - 0.08 * H; y += 0.01 * u) { const sec = sectionAt(field, y, { grid: 0.0065 * u, near: 0.15 * u }); const p = sec ? perim(sec) : Infinity; if (p < wb) { wb = p; waistY = y; } }
    const at = [["chest", L.armpit - 0.03 * H], ["hip", L.crotch + 0.06 * H], ["hem", hemY + 0.03 * H]], sides = [];
    if (waistY !== null && BRK !== "nowaist") at.splice(1, 0, ["waist", waistY]);
    rd.tapes = [];
    // never narrower than the body there plus 8% (a one-shoulder top only half-wraps the chest; the panel must still go round)
    for (const [nm, y] of at) { const gth = girth(y), sec = sectionAt(field, y, { grid: 0.0065 * u, near: 0.15 * u }), bt = sec ? perim(sec) : 0; rd[nm + "Girth"] = gth; rd[nm + "Body"] = bt;
      if (gth) { sides.push([y, (BRK === "easeclamp" ? gth : Math.max(gth, 1.08 * bt)) / 4]); rd.tapes.push([y, gth, bt, nm]); } }
    if (sides.length < 2) throw new Error("too few slices of the garment to measure its width");
    sides.sort((a, b) => b[0] - a[0]);
    // shoulders: is each covered (garment just over the top of the trunk halfway out to the arm)
    const mA = L.mid(L.armpit), wA = L.half(L.armpit + 0.01 * H), cover = [0, 0];
    // (also at the shoulder's tip, 85% out: a draped toga crosses the shoulder out there and leaves the top near the neck
    // bare, as the boy's toga made from Joel's sketch does; it read as covering neither shoulder; break shouldertip)
    for (const sd of [1, -1]) for (const f of BRK === "shouldertip" ? [0.6] : [0.6, 0.85]) { const xs = mA[0] + sd * f * wA; let topY = -Infinity, c = 0; for (let i = 0; i < bodyP.length; i += 3) if (Math.abs(bodyP[i] - xs) < 0.01 * u && bodyP[i + 1] < L.neck) topY = Math.max(topY, bodyP[i + 1]);
      for (let i = 0; i < n; i++) if (Math.abs(G[i * 3] - xs) < 0.015 * u && G[i * 3 + 1] > topY - 0.01 * u && G[i * 3 + 1] < topY + 0.05 * u) c++; cover[sd > 0 ? 0 : 1] = Math.max(cover[sd > 0 ? 0 : 1], c); }
    // a shoulder bare in the cut but under another piece there (a pelt, a strap: the cutter took that piece off the tunic)
    // counts as covered: the tunic went on under it
    const hid = [0, 0]; if (BRK !== "hiddenshoulder") for (const E of extras || []) for (const sd of [1, -1]) { const xs = mA[0] + sd * 0.6 * wA; let topY = -Infinity; for (let i = 0; i < bodyP.length; i += 3) if (Math.abs(bodyP[i] - xs) < 0.01 * u && bodyP[i + 1] < L.neck) topY = Math.max(topY, bodyP[i + 1]);
      for (let i = 0; i < E.length; i += 3) if (Math.abs(E[i] - xs) < 0.015 * u && E[i + 1] > topY - 0.01 * u && E[i + 1] < topY + 0.08 * u) hid[sd > 0 ? 0 : 1]++; }
    rd.hidden = hid;
    // (the figure faces +z, so +x is its left) the other worn pieces (opts.covers), read at three stations across each shoulder (0.35, 0.6 and 0.85 of the way out):
    // a piece over all three (a pelt, a cape) means the tunic most likely went on under it, so that shoulder counts as covered
    // but the read is "not sure" (the card asks); a narrow one (a strap, a baldric) decides nothing: a strap is worn over a
    // bare shoulder as often as over a sleeve (break coverbelts: the covers are not looked at, the old belts-only rule;
    // break strapcovers: a piece over any one station counts)
    const wide = [0, 0], coverNames = [[], []];
    if (BRK !== "coverbelts") covers.forEach((E, ci) => { for (const sd of [1, -1]) { let st = 0;
      for (const f of [0.35, 0.6, 0.85]) { const xs = mA[0] + sd * f * wA; let topY = -Infinity; for (let i = 0; i < bodyP.length; i += 3) if (Math.abs(bodyP[i] - xs) < 0.01 * u && bodyP[i + 1] < L.neck) topY = Math.max(topY, bodyP[i + 1]);
        let c = 0; for (let i = 0; i < E.length; i += 3) if (Math.abs(E[i] - xs) < 0.015 * u && E[i + 1] > topY - 0.01 * u && E[i + 1] < topY + 0.08 * u) c++; if (c > 5) st++; }
      if (st === 3 || (BRK === "strapcovers" && st > 0)) { wide[sd > 0 ? 0 : 1]++; coverNames[sd > 0 ? 0 : 1].push(ci); } } });
    rd.covers = wide;
    const own = [cover[0] > 10 || hid[0] > 10, cover[1] > 10 || hid[1] > 10], covered = [own[0] || wide[0] > 0, own[1] || wide[1] > 0];
    let sure = true;
    for (const k of [0, 1]) if (!own[k] && wide[k]) { sure = false; rd.notes.push("the " + (k ? "right" : "left") + " shoulder is bare in the cut but under another piece (" + coverNames[k].map(i => (opts.coverNames && opts.coverNames[i]) || "piece " + (i + 1)).join(", ") + "): read as covered, not sure"); }
    // a two-strap dress asked for (27 Nov: "the dresses aren't togas"): both shoulders covered, the cut's covered side read for both (break toga)
    // the garment's type is set once and saved with the cut (opts.shoulders "two" | "one"; left out: read from the cut).
    // Read alone, a two-strap dress whose second strap is thin passes for one shoulder (break toga)
    const wantType = opts && (opts.shoulders || (opts.twoShoulders ? "two" : null));
    const guessed = covered[0] && covered[1] ? "two" : "one";
    if (wantType === "two" && BRK !== "toga") { if (!covered[0] && !covered[1]) covered[0] = true; covered[0] = covered[1] = true; }
    if (wantType === "one" && covered[0] && covered[1]) covered[1] = false;
    if (!covered[0] && !covered[1]) throw new Error("neither shoulder is covered: not a tunic (a skirt or a wrap?)");
    const mirror = !(cover[0] > 10) && cover[1] > 10, S = mirror ? -1 : 1;   // (read the side the garment itself covers, not one hidden under a piece)   // the covered side is +x (mirrored when only the left is)
    // the shoulder line: per 1 cm out from the middle, the garment's top over the trunk and arm (below the neck)
    const bodyTop = new Map(), gTop = new Map(), b = x => Math.round((S * (x - mA[0])) / (0.01 * u));
    for (let i = 0; i < bodyP.length; i += 3) if (bodyP[i + 1] < L.neck && bodyP[i + 1] > L.armpit - 0.1 * H) { const k = b(bodyP[i]); bodyTop.set(k, Math.max(bodyTop.get(k) || -Infinity, bodyP[i + 1])); }
    for (let i = 0; i < n; i++) if (G[i * 3 + 1] > L.armpit - 0.1 * H) { const k = b(G[i * 3]); gTop.set(k, Math.max(gTop.get(k) || -Infinity, G[i * 3 + 1])); }
    // from the neck out: it starts where the garment's top first comes within 1 cm of its highest (the neck point) and runs
    // on while there is garment (gaps of 2 cm at most) to the cap's end
    // (never nearer the middle than the neck's half-width x 1.1: the opening must pass the head)
    const kMin = Math.ceil(1.1 * L.neckHalf / (0.01 * u));
    // a standing collar (the cut's top higher than the body's shoulder there by more than 2.5% of the height) is not the
    // shoulder line: clamped to the shoulder top + 2.5%, and the highest point is looked for only from the neck opening out
    // (it was taken over the collar too, nothing came within 1 cm of it and the read crashed; break collarmax)
    let clamped = 0;
    if (BRK !== "collarmax") for (const [k, v] of gTop) { const bt = bodyTop.get(k); if (bt !== undefined && v > bt + 0.025 * H) { gTop.set(k, bt + 0.025 * H); if (k >= kMin) clamped++; } }
    if (clamped) rd.notes.push("a standing collar or a high shoulder rose above the body's shoulder at " + clamped + " cm: the shoulder line is kept 2.5% of the height above the body there (a real high shoulder pad would be lost)");
    let gmax = -Infinity; for (const [k, v] of gTop) if (k >= (BRK === "collarmax" ? 0 : kMin) && k < 80) gmax = Math.max(gmax, v);
    const run = []; let k0 = -1;
    for (let k = kMin; k < 80; k++) { const gt = gTop.get(k); if (gt !== undefined && gt >= gmax - 0.01 * u) { k0 = k; break; } }
    if (k0 >= 0) for (let k = k0, miss = 0; k < 80 && miss <= 2; k++) { const gt = gTop.get(k); if (gt === undefined || gt < L.armpit - 0.1 * H) { miss++; continue; }
      if (run.length && gt < run[run.length - 1][1] - 0.03 * u) break;   // the line drops away: the opening's edge, not the shoulder
      miss = 0; run.push([k * 0.01 * u, gt]); }
    // the neck opening must pass the head with room: the neck point at least the neck's half-width + 2.5% of the height out
    // (a cut that hugs the neck, hung, pulls tight round it; the new garment has no fastening)
    { const nx = L.neckHalf + 0.025 * H; if (BRK !== "neckease" && run.length > 1 && run[0][0] < nx) { let k = 0; while (k + 1 < run.length && run[k + 1][0] <= nx) k++;
        const a = run[k], b = run[Math.min(k + 1, run.length - 1)], t = b[0] > a[0] ? (nx - a[0]) / (b[0] - a[0]) : 0; run.splice(0, k + 1, [nx, a[1] + Math.max(0, Math.min(1, t)) * (b[1] - a[1])]); } }
    // a line too short to read (fewer than 2 points): the body's own shoulder from the neck opening out to the arm, 1.5 cm above it
    if (run.length < 2 && BRK !== "collarmax") { run.length = 0; for (let k = kMin; k < kMin + 30; k++) { const bt = bodyTop.get(k); if (bt !== undefined) run.push([k * 0.01 * u, bt + 0.015 * u]); }
      rd.notes.push("the cut's shoulder line could not be read: the body's own shoulder was used"); if (run.length < 2) throw new Error("the body's shoulder could not be found"); }
    const top = []; const want = 6; for (let k = 0; k < want; k++) { const p = run[Math.round(k * (run.length - 1) / (want - 1))]; top.push([p[0], p[1] - 0.004 * u]); }
    // (a short run picks the same point twice: a zero-length outline edge, which made the cloth blow up on a small body)
    for (let k = top.length - 1; k > 0; k--) if (BRK !== "topdup" && Math.hypot(top[k][0] - top[k - 1][0], top[k][1] - top[k - 1][1]) < 1e-6 * u) top.splice(k, 1);
    // where the side is closed: from the armpit down, the first height under which the covered side is covered for 5 cm
    const sideCov = (y, sd) => { const m = L.mid(Math.min(y, L.armpit - 0.01 * H)); for (let i = 0; i < n; i++) { if (arm[i] || Math.abs(G[i * 3 + 1] - y) > 0.005 * u) continue; const a = Math.atan2(G[i * 3 + 2] - m[1], sd * (G[i * 3] - m[0])); if (Math.abs(a) < 0.35) return true; } return false; };
    const closedFrom = sd => { for (let y = L.armpit; y > L.crotch; y -= L.step) { let ok = true; for (let d = 0; d < 0.05 * u && ok; d += L.step) ok = sideCov(y - d, sd); if (ok) return y; } return L.crotch; };
    // (an armhole never closes less than 7% of the height below the armpit: room for the arm to move)
    const armholeY = BRK === "sideopen" ? L.armpit : Math.min(closedFrom(S), BRK === "armease" ? Infinity : L.armpit - 0.07 * H), yRef = L.armpit - 0.08 * H;
    const m = { top, sides, hemY, armholeY, mirror: mirror || undefined };
    // the front's top edge at the middle (the lowest point of a two-shoulder neckline, or the middle of a one-shoulder one)
    let ym = -Infinity; for (let i = 0; i < n; i++) if (Math.abs(G[i * 3] - mA[0]) < 0.015 * u && G[i * 3 + 2] > mA[1] && G[i * 3 + 1] < L.neck + 0.02 * H) ym = Math.max(ym, G[i * 3 + 1]);
    rd.neckFrontY = ym;
    const Wf = y => { const s = sides; if (y >= s[0][0]) return s[0][1]; for (let k = 1; k < s.length; k++) if (y >= s[k][0]) { const t = (y - s[k][0]) / (s[k - 1][0] - s[k][0]); return s[k][1] + t * (s[k - 1][1] - s[k][1]); } return s[s.length - 1][1]; };
    if (covered[0] && covered[1]) {
      // two shoulders: the same line both sides (their mean is not taken: the covered +x side is read)
      m.neckDepth = Math.max(BRK === "neckease" ? 0.01 * u : 0.07 * H, 2 * (top[0][1] - ym));
      rd.armholeYOther = closedFrom(-S);
    } else {
      // one shoulder: the bare side's seam starts at the highest garment point at that side
      let sy = -Infinity; for (let i = 0; i < n; i++) { if (arm[i]) continue; const y = G[i * 3 + 1]; if (y > L.armpit) continue; const mm = L.mid(y); if (-S * (G[i * 3] - mm[0]) > 0.8 * L.half(y)) sy = Math.max(sy, y); }
      const start = [-Wf(sy), sy], A = top[0], M = [0, ym];
      m.oneShoulder = { y: sy, neckCtl: [(4 * M[0] - A[0] - start[0]) / 2, (4 * M[1] - A[1] - start[1]) / 2] };
    }
    // the opening's front edge halfway between the side's closing and the cap's end: how far across the front it reaches
    { const tip = top[top.length - 1], y = (armholeY + tip[1]) / 2;
      if (y < yRef) { const tab = sectionTable(field, y, y, 0.0075 * u, Wf, 0.02 * u, { grid: 0.0065 * u, near: 0.15 * u }), r = tab.rows[0];
        let bx = -Infinity, bp = null; for (let i = 0; i < n; i++) { if (arm[i] || Math.abs(G[i * 3 + 1] - y) > 0.006 * u || G[i * 3 + 2] < L.mid(y)[1]) continue; if (S * G[i * 3] > bx) { bx = S * G[i * 3]; bp = [G[i * 3], G[i * 3 + 2]]; } }
        if (bp) { // its place along the front arc, as a fraction across the panel
          const arc = r.a.front, cum = r.a.fl; let bd = Infinity, bt = 0; for (let k = 0; k + 1 < arc.length; k++) { const a = arc[k], c = arc[k + 1], dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((bp[0] - a[0]) * dx + (bp[1] - a[1]) * dz) / l2)), d = Math.hypot(bp[0] - a[0] - t * dx, bp[1] - a[1] - t * dz); if (d < bd) { bd = d; bt = (cum[k] + t * (cum[k + 1] - cum[k])) / cum[cum.length - 1]; } }
          const px = S * (2 * bt - 1) * Wf(y), Aa = [Wf(armholeY), armholeY]; rd.openingEdge = [px, y];
          m.armholeCtl = [(4 * px - Aa[0] - tip[0]) / 2, (4 * y - Aa[1] - tip[1]) / 2]; } } }
    const belt = readBelt(L, extras || []);
    // a belted garment: the belt gathers the waist in (cinch), so the pattern keeps no waist row of its own (both together
    // left the hip short of cloth); the waist's tape stays in the readings for the fit control
    if (belt && BRK !== "beltwaist") { const k = m.sides.findIndex(q => rd.tapes.some(t => t[3] === "waist" && Math.abs(t[0] - q[0]) < 1e-6)); if (k >= 0) m.sides = m.sides.filter((q, i) => i !== k); }
    // what kind of garment: the tunic family only for now
    const type = { family: "tunic", guessed, sure: wantType ? true : sure, shoulders: covered[0] && covered[1] ? "two" : "one", openSide: armholeY < L.armpit - 0.08 * H, belt: !!belt };
    rd.scale = scale;
    return { m, yRef, belt, type, L, readings: rd };
  }

  // read a skirt (a wrap or kilt: cloth plan stage 5): cloth from the waist down, one loop round both legs. Its waist edge is the
  // median over directions of its highest point, its hem of its lowest (ragged ends and tassels do not move either); its widths
  // are the hull girths at the waist, hip and hem, never under the body + 4% at the waist and + 8% below. A belt that sits over the
  // cut's top edge hides the rest of it: the new skirt then runs on up under the belt. With no belt it is held by its own tie, a
  // band just under the waist edge (breaks skirtgirth: the cut's widths are not read; skirtunder: it stops at the belt's foot)
  function readSkirt(field, u, bodyP, G, extras, opts) {
    const L = bodyLandmarks(field, u, bodyP), H = L.H; let scale = null;
    if (opts && opts.source && BRK !== "scalesensor") { const w = warpToBody(bodyLandmarks(opts.source.field, u, opts.source.P), L, [G].concat(extras || [])); G = w.pts[0]; extras = w.pts.slice(1); scale = { widthRatio: w.ratio, heights: w.heights }; }
    const n = G.length / 3, arm = new Uint8Array(n), rd = { notes: [], tapes: [], scale }; for (let i = 0; i < n; i++) arm[i] = onArm(L, G[i * 3], G[i * 3 + 1], G[i * 3 + 2]) ? 1 : 0;
    const mh = L.mid(L.crotch + 0.05 * H), low = new Float64Array(72).fill(Infinity), high = new Float64Array(72).fill(-Infinity);
    for (let i = 0; i < n; i++) { const y = G[i * 3 + 1]; if (arm[i] || y > L.armpit) continue; const a = Math.atan2(G[i * 3 + 2] - mh[1], G[i * 3] - mh[0]), k = Math.min(71, Math.floor((a + Math.PI) / (2 * Math.PI) * 72)); low[k] = Math.min(low[k], y); high[k] = Math.max(high[k], y); }
    const med = a => { const b = Array.from(a).filter(isFinite).sort((p, q) => p - q); return b.length < 36 ? null : b[b.length >> 1]; }, hemY = med(low); let waistY = med(high);
    if (hemY === null) throw new Error("the skirt does not go round the body");
    rd.waistCut = waistY;
    const band = readBelt(L, extras || []);
    if (band && BRK !== "skirtunder" && waistY < band[1] + 0.005 * u && waistY > band[0] - 0.05 * H) { waistY = band[1] + 0.005 * u; rd.notes.push("the skirt's top edge is under the belt: it runs on up to the belt's top"); }
    // (a skirt cannot hang from the thighs: a waist edge under the hip has nothing to hold it)
    if (waistY < L.crotch + 0.03 * H) { waistY = L.crotch + 0.03 * H; rd.notes.push("the cut's top edge is below the hips: raised to where a skirt can be tied"); }
    if (waistY - hemY < 0.08 * H) throw new Error("too short to be a skirt (its top and hem are " + ((waistY - hemY) / u * 100).toFixed(0) + " cm apart)");
    const girth = y => { const pts = []; for (let i = 0; i < n; i++) if (!arm[i] && Math.abs(G[i * 3 + 1] - y) < 0.01 * u) pts.push([G[i * 3], G[i * 3 + 2]]); return pts.length >= 12 ? perim(hull2(pts)) : null; };
    const at = [["waist", waistY - 0.01 * u], ["hip", skirtHip(field, L, waistY, u)], ["hem", hemY + 0.03 * H]].filter(([nm, y]) => nm !== "hip" || (y > hemY + 0.05 * H)), sides = [];
    for (const [nm, y] of at) { const bt = skirtBody(field, L, y, u);
      // (at the waist the cut may start lower, under a belt: its first full girth below is taken)
      let g = girth(y); if (nm === "waist") for (let q = y; !g && q > hemY; q -= 0.005 * u) g = girth(q);
      if (BRK === "skirtgirth") g = null; const lo = (nm === "waist" ? 1.04 : 1.08) * bt; rd[nm + "Girth"] = g; rd[nm + "Body"] = bt;
      sides.push([y, Math.max(g || 0, lo) / 4]); rd.tapes.push([y, g || lo, bt, nm]); }
    const m = { skirt: true, top: [], sides, hemY, waistY, armholeY: waistY };
    const tie = band || skirtTie(waistY, u);
    return { m, yRef: waistY + 0.03 * u, belt: tie, type: { family: "skirt", guessed: "skirt", sure: true, shoulders: "skirt", belt: !!band }, L, readings: rd };
  }
  // a skirt's hip: where the body inside it is widest, from just under the waist to the tops of the thighs
  function skirtHip(field, L, waistY, u) { let b = 0, at = L.crotch + 0.02 * L.H; for (let y = L.crotch - 0.03 * L.H; y <= waistY - 0.035 * L.H; y += 0.01 * u) { const g = skirtBody(field, L, y, u); if (g > b) { b = g; at = y; } } return at; }
  // the body inside a skirt at height y: the trunk, or below the crotch both legs together however far apart they stand (a section
  // that joins only near parts took one leg of a wide stance; break skirtlegs)
  function skirtBody(field, L, y, u) { if (y >= L.crotch) return trunkGirth(L, y) || 0;
    const ps = sliceParts(field, y, 0.0065 * u), legs = ps.slice(0, BRK === "skirtlegs" ? 1 : 2).filter(p => p.n >= 0.25 * ps[0].n); return legs.length ? perim(hull2([].concat(...legs.map(p => p.pts)))) : 0; }
  function skirtTie(waistY, u) { return [waistY - 0.035 * u, waistY + 0.01 * u]; }

  // ---------- a pattern from the pattern index (Joel 4 Dec: "there is zero reason to work on Hesk without a robe pattern") ----------
  // A T-tunic-built pattern file (front, back, two sleeves, two underarm gussets, two side gores: the index's T-tunic, shift and
  // long robe) drafted for one of the index's bodies, as MeshTailor's own two-panel numbers on this body: laid flat the sewn
  // garment is a front and a back whose sides take half of each gore below its point, and whose shoulder line runs on along
  // the top of each sleeve to the cuff (the sleeve's top edge sewn round the armhole, its underarm seam down to the cuff).
  // Heights are carried by the shoulder's height over the floor (the index body's high shoulder point is its back length plus
  // its waist to floor), widths by the chest (this body's trunk at the chest against the index body's chest tape).
  // What does not carry over, said in the notes: the gusset (its cloth goes into the underarm seam's slope), the back neck
  // (one neckline for both panels, the mean of the front and back depths), and a neck too small for the head (widened to pass it).
  // pf: { pattern (the index's JSON for one body), body: { chest, hpsToWaistBack, waistToFloor } in mm }. Returns { m, notes, size }
  // a hand's skin edges (for BodyField.edgesOut): the body's triangle edges further out along each arm than 70% of its reach
  // (the hand and the wrist), the small parts a sleeve's faces can pass through between its points
  function handEdges(L, P, T) { const A = armLines(L, P); if (!A) return new Int32Array(0); const hand = new Uint8Array(P.length / 3);
    for (const sd of [1, -1]) { const a = A[sd], pr = i => (P[i * 3] - a.o[0]) * a.a[0] + (P[i * 3 + 1] - a.o[1]) * a.a[1] + (P[i * 3 + 2] - a.o[2]) * a.a[2]; let mx = 0;
      for (let i = 0; i < P.length / 3; i++) if (sd * (P[i * 3] - a.o[0]) > 0 && P[i * 3 + 1] > L.crotch) mx = Math.max(mx, pr(i));
      for (let i = 0; i < P.length / 3; i++) if (sd * (P[i * 3] - a.o[0]) > 0 && P[i * 3 + 1] > L.crotch && pr(i) > 0.7 * mx) hand[i] = 1; }
    const seen = new Set(), out = []; for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const i = T[t + k], j = T[t + (k + 1) % 3]; if (!hand[i] || !hand[j]) continue; const key = Math.min(i, j) * 4294967296 + Math.max(i, j); if (seen.has(key)) continue; seen.add(key); out.push(i, j); }
    return Int32Array.from(out); }
  // the body's high shoulder point: the top of the shoulder just out from the neck
  function shoulderTop(L, P, u) { const mA = L.mid(L.armpit), x0 = 1.1 * L.neckHalf; let y0 = -Infinity;
    for (let i = 0; i < P.length; i += 3) if (Math.abs(Math.abs(P[i] - mA[0]) - x0) < 0.01 * u && P[i + 1] < L.neck && P[i + 1] > L.armpit) y0 = Math.max(y0, P[i + 1]);
    if (!isFinite(y0)) throw new Error("the body's shoulder could not be found"); return y0; }
  // each arm's line: the body's points out past the trunk (wider than its armpit), their main direction, pointing out and down;
  // o is where it passes the trunk's side, up is level-up turned square to it, fw forward square to both
  function armLines(L, P) {
    const H = L.H, mA = L.mid(L.armpit), hw = 1.1 * L.half(L.armpit + 0.01 * H), out = {};
    for (const sd of [1, -1]) { const pts = []; for (let i = 0; i < P.length; i += 3) if (sd * (P[i] - mA[0]) > hw && P[i + 1] > L.crotch) pts.push([P[i], P[i + 1], P[i + 2]]);
      if (pts.length < 30) return null; const c = [0, 0, 0]; for (const p of pts) for (let k = 0; k < 3; k++) c[k] += p[k] / pts.length;
      const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (const p of pts) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (p[a] - c[a]) * (p[b] - c[b]);
      let v = [sd, -1, 0]; for (let it = 0; it < 60; it++) { const w = [0, 1, 2].map(a => C[a][0] * v[0] + C[a][1] * v[1] + C[a][2] * v[2]), l = Math.hypot(...w); v = w.map(q => q / l); }
      if (sd * v[0] < 0) v = v.map(q => -q);
      const t = (mA[0] + sd * L.half(L.armpit + 0.01 * H) - c[0]) / v[0], o = c.map((q, k) => q + t * v[k]);
      let up = [-v[1] * v[0], 1 - v[1] * v[1], -v[1] * v[2]]; const lu = Math.hypot(...up); up = up.map(q => q / lu);
      let fw = [v[1] * up[2] - v[2] * up[1], v[2] * up[0] - v[0] * up[2], v[0] * up[1] - v[1] * up[0]]; if (fw[2] < 0) fw = fw.map(q => -q);
      out[sd] = { o, a: v, up, fw }; }
    return out;
  }
  // the arm's girth, each side, measured across its own line (armLines): round the upper arm (a quarter of the way down)
  // and the most round the hand (the last fifth, the thumb included), for How close on a sleeve
  function armGirths(L, P, arms) {
    const H = L.H, mA = L.mid(L.armpit), hw = 1.1 * L.half(L.armpit + 0.01 * H), out = [];
    for (const sd of [1, -1]) { const A = arms && arms[sd]; if (!A) return null; const pts = [];
      for (let i = 0; i < P.length; i += 3) if (sd * (P[i] - mA[0]) > hw && P[i + 1] > L.crotch) { const d = [P[i] - A.o[0], P[i + 1] - A.o[1], P[i + 2] - A.o[2]];
        pts.push([d[0] * A.a[0] + d[1] * A.a[1] + d[2] * A.a[2], d[0] * A.up[0] + d[1] * A.up[1] + d[2] * A.up[2], d[0] * A.fw[0] + d[1] * A.fw[1] + d[2] * A.fw[2]]); }
      let len = 0; for (const q of pts) len = Math.max(len, q[0]); if (len <= 0) return null;
      const g = (t0, t1) => { const h = pts.filter(q => q[0] >= t0 * len && q[0] <= t1 * len).map(q => [q[1], q[2]]); return h.length >= 12 ? perim(hull2(h)) : 0; };
      let hand = 0; for (let t = 0.8; t < 0.99; t += 0.02) hand = Math.max(hand, g(t, t + 0.02));
      out.push({ upper: g(0.22, 0.28), hand, len }); }
    return { upper: Math.max(out[0].upper, out[1].upper), hand: Math.max(out[0].hand, out[1].hand) };
  }
  // How close on a sleeve (16 Dec 2026, Joel: "did the sleeves not get fitted tighter to match?"): the body came in but the
  // long robe's sleeves kept the pattern's full width (about 60 cm round at the armhole and the cuff on a man). Toward fitted,
  // the armhole's depth comes up toward the upper arm's girth + 25% (never above the body's armpit + 3% of the height, so the
  // arm still passes) and the cuff toward the hand's girth + 40% (the hand still passes: at +15% a child's fingers came through the cuff on the page); never wider than the pattern's.
  function fitSleeve(m, L, P, fit, arms) {
    if (!(fit > 0) || !m.sleeve || BRK === "fitsleeve") return m; const G = armGirths(L, P, arms); if (!G || !G.upper || !G.hand) return m;
    const f = Math.min(1, fit), tip = m.top[m.top.length - 1], d0 = tip[1] - m.armholeY, w0 = m.sleeve.width;
    const dT = Math.max(1.25 * G.upper / 2, tip[1] - L.armpit + 0.03 * L.H), wT = 1.4 * G.hand / 2;
    const d = d0 + (Math.min(dT, d0) - d0) * f, w = w0 + (Math.min(wT, w0) - w0) * f, ay = tip[1] - d;
    const sides = m.sides.map(q => Math.abs(q[0] - m.armholeY) < 1e-9 ? [ay, q[1]] : q).filter((q, k, a) => k === 0 || q[0] < a[0][0] - 1e-6);
    return Object.assign({}, m, { armholeY: ay, sides, sleeve: Object.assign({}, m.sleeve, { width: w }), sleeveFit: { upper: G.upper, hand: G.hand, depth: [d0, d], cuff: [w0, w] } });
  }
  // Sleeves end at the wrist (16 Dec 2026, Joel's card: "End sleeves at the wrist", after "thumb is through cloth"): the robe's
  // cuff reached past the wrist, so the hand stood inside the sleeve and its thumb came through the cloth in every arm pose.
  // Studios end a sleeve at the wrist with its cuff on the forearm's last twist bone; a sleeve longer than that is cut back so
  // its cuff sits at the wrist: the arm's narrowest round between 55% and 88% of its reach (measured across its own line);
  // a shorter sleeve is left as it is. Break wristcuff
  function armWrist(L, P, arms) {
    const H = L.H, mA = L.mid(L.armpit), hw = 1.1 * L.half(L.armpit + 0.01 * H); let best = Infinity;
    for (const sd of [1, -1]) { const A = arms && arms[sd]; if (!A) return null; const pts = [];
      for (let i = 0; i < P.length; i += 3) if (sd * (P[i] - mA[0]) > hw && P[i + 1] > L.crotch) { const d = [P[i] - A.o[0], P[i + 1] - A.o[1], P[i + 2] - A.o[2]];
        pts.push([d[0] * A.a[0] + d[1] * A.a[1] + d[2] * A.a[2], d[0] * A.up[0] + d[1] * A.up[1] + d[2] * A.up[2], d[0] * A.fw[0] + d[1] * A.fw[1] + d[2] * A.fw[2]]); }
      let len = 0; for (const q of pts) len = Math.max(len, q[0]); if (len <= 0) return null;
      const g = (t0, t1) => { const h = pts.filter(q => q[0] >= t0 * len && q[0] <= t1 * len).map(q => [q[1], q[2]]); return h.length >= 12 ? perim(hull2(h)) : Infinity; };
      let mn = Infinity, at = 0; for (let t = 0.55; t < 0.88; t += 0.01) { const v = g(t, t + 0.02); if (v < mn) { mn = v; at = (t + 0.01) * len; } }
      if (isFinite(mn)) best = Math.min(best, at); }
    return isFinite(best) ? best : null;
  }
  function wristCuff(m, L, P, arms) {
    if (!m.sleeve || m.sleeveAt || BRK === "wristcuff") return m; const wr = armWrist(L, P, arms); if (!wr) return m;
    const tip = m.top[m.top.length - 1], a = m.top[m.top.length - 2], half = m.sides[0][1], want = half + wr;
    if (!(tip[0] > want + 1e-6) || !(a[0] < want)) return Object.assign({}, m, { sleeveEnd: { wrist: wr, was: tip[0] - half, now: tip[0] - half } });
    const k = (want - a[0]) / (tip[0] - a[0]), nt = [want, a[1] + (tip[1] - a[1]) * k];
    return Object.assign({}, m, { top: m.top.slice(0, -1).concat([nt]), sleeveEnd: { wrist: wr, was: tip[0] - half, now: want - half } });
  }
  // How far down the arm a pattern's sleeve reaches (22 Dec 2026). The index measures a sleeve from the shoulder's point, with the
  // wide body's edge dropped onto the arm; the tool starts the sleeve at the arm's line past the trunk (armLines), so every
  // sleeve hung about 10 cm too low: the shift's elbow sleeves ended at the wrist (the robe's hid it, being cut at the wrist).
  // Now the pattern's own middle-to-cuff length is laid over the shoulder: what is left past that start is the sleeve's length.
  // It still ends at the wrist at most, and a sleeve cut there keeps the width the pattern has at that place, not its cuff's
  // (a tapered sleeve was as tight at the wrist as 20 cm further out). Breaks sleevereach, cuffwidth
  function shoulderPath(L, P, arms) {
    const H = L.H, mid = L.mid(L.armpit)[0], out = [];
    for (const sd of [1, -1]) { const A = arms && arms[sd]; if (!A) return null; const r = 0.5 * 0.08 * H, x1 = sd * (A.o[0] + A.up[0] * r - mid), x0 = 1.1 * L.neckHalf, N = 14, ys = new Array(N).fill(-Infinity); if (!(x1 > x0)) return null;
      for (let i = 0; i < P.length; i += 3) { const x = sd * (P[i] - mid), k = Math.floor((x - x0) / (x1 - x0) * N); if (k >= 0 && k < N && P[i + 1] < L.neck && P[i + 1] > L.crotch) ys[k] = Math.max(ys[k], P[i + 1]); }
      const q = ys.map((y, k) => [x0 + (k + 0.5) / N * (x1 - x0), y]).filter(v => isFinite(v[1])); if (q.length < 4) return null;
// (as cloth lies: a taut line over the highest places, not down into every dip; following the dips it was 4 cm long)
      const top = []; for (const p of q) { while (top.length > 1) { const a = top[top.length - 2], b = top[top.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) top.pop(); else break; } top.push(p); }
      let l = top[0][0]; for (let k = 1; k < top.length; k++) l += Math.hypot(top[k][0] - top[k - 1][0], top[k][1] - top[k - 1][1]); out.push(l + 0.5 * (x1 - x0) / N); }
    return (out[0] + out[1]) / 2;
  }
  function sleeveReach(m, L, P, arms) {
    if (!m.sleeve || m.sleeve.flat === undefined || BRK === "sleevereach" || BRK === "wristcuff") return m; const path = shoulderPath(L, P, arms), wr = armWrist(L, P, arms); if (!path || !wr) return m;
    const tip = m.top[m.top.length - 1], half = m.sides[0][1], e = Math.max(m.sleeve.flat - path, 0.04 * L.H), n = Math.min(e, wr * (m.sleeveCut || 1)), d0 = tip[1] - m.armholeY, w0 = m.sleeve.width, w = BRK === "cuffwidth" ? w0 : d0 + (w0 - d0) * n / e;
    // (the top edge is laid over the whole shoulder, middle to cuff, however far How close drew the body in under it: measured
    // from the drawn-in body a child's cuffs stopped 85% of the way to the wrist)
    const end = Math.max(half + 0.5 * n, path + n), top = m.top.filter(q => q[0] < half - 1e-6).concat([[half, tip[1]], [(half + end) / 2, tip[1]], [end, tip[1]]]);
    return Object.assign({}, m, { top, sleeve: Object.assign({}, m.sleeve, { width: w }), sleeveAt: { path, drawn: e, wrist: wr, now: n, cuff: [w0, w] } });
  }
  // The index's garments that are a front and a back joined at the shoulders (22 Dec 2026, Joel: "add patterns"): for each, its
  // parts and the corners where the shoulder seam starts and ends, the side seam starts (armhole) and ends (hem). open: sides not
  // sewn; belted: drawn in at the waist, as it is worn; the drawn neckline, armhole and hem are followed point by point
  const TWO_PANELS = {
    roman_tunic: { front: "tiberius.tunica", back: "tiberius.tunica", neck: "headLeft", cap: "topLeft", arm: "armholeLeft", hem: "bottomLeft", belted: true, full: true },
    chiton: { front: "front", back: "back", neck: "pinL1", cap: "tL", arm: "armL", hem: "bL", belted: true, full: true },
    tank_top: { front: "aaron.front", back: "aaron.back", neck: "strapLeft", cap: "strapRight", arm: "armhole", hem: "hem" },
    tabard: { front: "walburga.front", back: "walburga.back", neck: "headLeft", cap: "topLeft", arm: "hipsLeft", hem: "triangleLeft", open: true, belted: true },
    poncho: { front: "front", back: "back", neck: "gapL", cap: "tL", arm: "tL", hem: "bL", open: true },
  };
  // the outline points from corner a to corner b (the shorter way round), as [x out from the middle, y down] on one side
  function twoPanelM(sp, pf, L, bodyP, u) {
    const pat = pf.pattern, part = nm => { const q = pat.parts.find(z => z.name === nm); if (!q) throw new Error("the pattern has no " + nm); return q; }, F = part(sp.front), K = part(sp.back), H = L.H, mm = u / 1000, notes = [];
    const mid = q => { const xs = q.outline.map(z => z[0]); return (Math.min(...xs) + Math.max(...xs)) / 2; };
    const P = (q, c) => { const i = q.corners[c]; if (i === undefined) throw new Error("the pattern's " + q.name + " has no corner " + c); return i; };
    const run = (q, a, b) => { const n = q.outline.length, i = P(q, a), j = P(q, b), up = (j - i + n) % n, dn = (i - j + n) % n, d = up <= dn ? 1 : -1, k = Math.min(up, dn), c = mid(q), o = []; for (let s = 0; s <= k; s++) { const z = q.outline[(i + d * s + n) % n]; o.push([Math.abs(z[0] - c), z[1]]); } return o; };
    // the half of an open edge from a corner to the panel's middle line
    const half = (q, c) => { const n = q.outline.length, i = P(q, c), cx = mid(q), sg = Math.sign(q.outline[i][0] - cx), a = P(q, c === sp.neck ? sp.cap : sp.arm), d = ((a - i + n) % n) <= n / 2 ? -1 : 1, o = []; let last = q.outline[i];
      for (let s = 1; s < n; s++) { const z = q.outline[(i + d * s + n * s) % n]; if ((z[0] - cx) * sg <= 1e-6) { const t = (last[0] - cx) / ((last[0] - z[0]) || 1); o.push([0, last[1] + t * (z[1] - last[1])]); break; } o.push([Math.abs(z[0] - cx), z[1]]); last = z; } return o; };
    const y0 = shoulderTop(L, bodyP, u), B = pf.body, chest = trunkGirth(L, L.armpit - 0.03 * H);
    const sH = (y0 - L.ly) / ((B.hpsToWaistBack + B.waistToFloor) * mm), sW = chest ? chest / (B.chest * mm) : sH;
    const sh = run(F, sp.neck, sp.cap), topPy = Math.min(...sh.map(q => q[1])), at = q => [q[0] * sW * mm, y0 + 0.004 * u - (q[1] - topPy) * sH * mm], top = sh.map(at);
    const wide = L.neckHalf + 0.025 * H - top[0][0]; if (wide > 0) { const x1 = top[top.length - 1][0], x0 = top[0][0]; for (const q of top) q[0] += wide * (x1 - q[0]) / (x1 - x0); notes.push("the neck opening was widened so the head passes"); }
    const side = sp.arm === sp.cap ? run(F, sp.cap, sp.hem).map(at) : run(F, sp.arm, sp.hem).map(at), arm = sp.arm === sp.cap ? null : run(F, sp.arm, sp.cap).map(at).slice(1, -1);
    // (one neckline front and back, the mean of the two: the two panels share their outline)
    const nF = half(F, sp.neck).map(at), nB = half(K, sp.neck).map(at), yAt = (l, x) => { const e = [top[0], ...l]; for (let k = 1; k < e.length; k++) if (x >= e[k][0] - 1e-9) { const w = e[k - 1][0] - e[k][0]; return w > 1e-9 ? e[k][1] + (e[k - 1][1] - e[k][1]) * (x - e[k][0]) / w : e[k][1]; } return e[e.length - 1][1]; };
    let neckPts = []; for (let k = 1; k <= 8; k++) { const x = top[0][0] * (1 - k / 8); neckPts.push([x, (yAt(nF, x) + yAt(nB, x)) / 2]); }
    const dip = q => top[0][1] - Math.min(...q.map(z => z[1])); if (Math.abs(dip(nF) - dip(nB)) > 0.01 * u) notes.push("one neckline front and back, " + ((dip(nF) + dip(nB)) / 2 / u * 100).toFixed(1) + " cm deep (the pattern's front is " + (dip(nF) / u * 100).toFixed(1) + ", its back " + (dip(nB) / u * 100).toFixed(1) + ")");
    const hp = half(F, sp.hem).map(at).reverse(), hemY = side[side.length - 1][1], flat = hp.every(q => Math.abs(q[1] - hemY) < 0.002 * u), sides = side.map(q => [q[1], q[0]]);
    // (an open side runs up to the shoulder: its row at the seam's own height would be no side at all)
    if (sp.arm === sp.cap) sides[0][0] = top[top.length - 1][1] - 0.02 * u;
    const m = { top, sides, hemY, armholeY: sides[0][0], openSides: !!sp.open && BRK !== "sewnsides" }; if (BRK !== "drawnneck") m.neckPts = neckPts; if (arm && arm.length) m.armholePts = arm; if (top[top.length - 1][0] > 0.14 * H && BRK !== "capwings") m.capFrom = sp.full ? -1 : 0.09 * H; m.full = !!sp.full; if (!flat) m.hemPts = hp;
    return { m, notes, belted: !!sp.belted, size: { heightRatio: sH, widthRatio: sW, shoulderY: y0, chest } };
  }
  // the index size nearest this body, as indexPatternM picks it
  function nearestSize(pf, L, P, u) { const mm = u / 1000, y = shoulderTop(L, P, u), ch = trunkGirth(L, L.armpit - 0.03 * L.H), W = { man: /^man_/, woman: /^woman_/, elder: /_elder$/, child: /^(infant|toddler|child|teen)/ }[pf.wearer || ((L.H / u) < 1.45 ? "child" : "")] || /_(adult|elder)$/, own = pf.sizes.filter(z => W.test(z.id)); let best = null, bs = Infinity;
    for (const z of own.length ? own : pf.sizes) { const s = Math.abs(Math.log((y - L.ly) / ((z.body.hpsToWaistBack + z.body.waistToFloor) * mm))) + (ch ? Math.abs(Math.log(ch / (z.body.chest * mm))) : 0); if (s < bs) { bs = s; best = z; } } return best; }
  // pf.sizes: the same garment at several index bodies; the one nearest this body (its shoulder height and chest) is used
  function indexPatternM(pf, L, bodyP, u) {
    if (pf.sizes) { const H0 = L.H, y = shoulderTop(L, bodyP, u), ch = trunkGirth(L, L.armpit - 0.03 * H0), mm = u / 1000; let best = null, bs = Infinity;
      // (only the sizes for this wearer: a man is not given a teen girl's robe because she is as tall; pf.wearer man, woman,
      // elder or child, else a man or woman by height; break patwearer)
      const W = { man: /^man_/, woman: /^woman_/, elder: /_elder$/, child: /^(infant|toddler|child|teen)/ }[pf.wearer || ((L.H / u) < 1.45 ? "child" : "")] || /_(adult|elder)$/;
      const pool = BRK === "patwearer" ? pf.sizes : pf.sizes.filter(z => W.test(z.id)).concat(pf.sizes.some(z => W.test(z.id)) ? [] : pf.sizes);
      for (const z of (BRK === "patsize" ? pf.sizes.slice(-1) : pool)) { const sc = Math.abs(Math.log((y - L.ly) / ((z.body.hpsToWaistBack + z.body.waistToFloor) * mm))) + (ch ? Math.abs(Math.log(ch / (z.body.chest * mm))) : 0); if (sc < bs) { bs = sc; best = z; } }
      const r = indexPatternM({ pattern: best.pattern, body: best.body }, L, bodyP, u); r.size.from = best.id; r.notes.unshift("drafted for the index's " + best.label.toLowerCase() + ", sized to this body"); return r; }
    const two = TWO_PANELS[pf.garment || pf.pattern.garment]; if (two) return twoPanelM(two, pf, L, bodyP, u);
    const pat = pf.pattern, part = nm => pat.parts.find(q => q.name === nm), need = ["front", "back", "sleeve_right", "sleeve_left", "gore_right", "gore_left"];
    for (const nm of need) if (!part(nm)) throw new Error("the pattern has no " + nm.replace("_", " ") + ": only the T-tunic build (front, back, sleeves, gores) can be made so far");
    const at = (q, c) => { const k = q.corners[c]; if (k === undefined) throw new Error("the pattern's " + q.name + " has no corner " + c); return q.outline[k]; };
    const F = part("front"), SL = part("sleeve_right"), GO = part("gore_right"), GU = part("gusset_right");
    const tR = at(F, "tR"), tL = at(F, "tL"), bw = Math.abs(tL[0] - tR[0]), a = at(F, "armR")[1] - tR[1], g = GU ? at(F, "gussR")[1] - at(F, "armR")[1] : 0;
    const goreY = at(F, "goreR")[1] - tR[1], hem = at(F, "hemR")[1] - tR[1], gb = Math.abs(at(GO, "hemB")[0] - at(GO, "hemF")[0]);
    const sl = at(SL, "cuffF")[1] - at(SL, "topF")[1], cuff = Math.abs(at(SL, "cuffB")[0] - at(SL, "cuffF")[0]);
    const nR = F.corners.neckR, nL = F.corners.neckL, nw = Math.abs(at(F, "neckL")[0] - at(F, "neckR")[0]);
    const depth = q => { const i0 = Math.min(q.corners.neckR, q.corners.neckL), i1 = Math.max(q.corners.neckR, q.corners.neckL); let d = 0; for (let i = i0; i <= i1; i++) d = Math.max(d, q.outline[i][1] - tR[1]); return d; };
    const ndF = depth(F), ndB = depth(part("back"));
    // this body: its high shoulder point (the top of the shoulder just out from the neck) and its chest
    const H = L.H, y0 = shoulderTop(L, bodyP, u);
    const B = pf.body, mm = u / 1000, chest = trunkGirth(L, L.armpit - 0.03 * H);
    const sH = BRK === "patscale" ? 1 : (y0 - L.ly) / ((B.hpsToWaistBack + B.waistToFloor) * mm), sW = BRK === "patscale" ? 1 : chest ? chest / (B.chest * mm) : sH;
    const Y = py => y0 + 0.004 * u - py * sH * mm, half = bw / 2 * sW * mm, notes = [];
    let nx = nw / 2 * sW * mm; const nmin = L.neckHalf + 0.025 * H; if (nx < nmin && BRK !== "patneck") { notes.push("the neck opening was widened from " + (2 * nx / u * 100).toFixed(1) + " to " + (2 * nmin / u * 100).toFixed(1) + " cm so the head passes (the pattern has no slit)"); nx = nmin; }
    const tip = half + sl * sH * mm, top = [];
    for (let k = 0; k <= 3; k++) top.push([nx + (half - nx) * k / 3, Y(0)]);
    top.push([half + (tip - half) / 2, Y(0)], [tip, Y(0)]);
    const sides = [[Y(a + g), half], [Y(Math.max(goreY, a + g + 1)), half], [Y(hem), half + gb / 2 * sW * mm]];
    const m = { top, sides, hemY: Y(hem), armholeY: Y(a + g), neckDepth: (ndF + ndB) * sH * mm, sleeve: { width: cuff / 2 * sW * mm, flat: tip } };
    if (BRK === "patsleeve") delete m.sleeve;
    if (g) notes.push("the underarm gusset is part of the sleeve's underarm seam (two panels cannot hold it)");
    if (Math.abs(ndF - ndB) > 10) notes.push("one neckline front and back: " + ((ndF + ndB) / 2 / 10).toFixed(1) + " cm deep (the pattern's front is " + (ndF / 10).toFixed(1) + ", its back " + (ndB / 10).toFixed(1) + ")");
    return { m, notes, size: { heightRatio: sH, widthRatio: sW, shoulderY: y0, chest } };
  }

  // ---------- the whole step: pattern, mesh, round the body, hang, belt ----------
  // body: { P, T } (model units), field: its D.BodyField, u: model units per metre, m: the pattern's numbers (see tunicOutline),
  // opts: { h (edge, metres), secs, yRef, chestY, belt: [y0, y1] or null, D: the drape core }. Returns { cloth, mesh, P0, log }.
  // fit: hang it once coarse, see where the hem came to rest (the belt bloused some of the length away, the cloth settled),
  // lengthen or shorten the pattern by the difference, then hang it at full detail. Returns dress()'s result plus .fit
  // opts.girths + opts.fitWidths: [[y, girth]...] the cut garment's tape at those heights: each round the panel's width there is changed by
  // the ratio of that to the hung garment's tape (the hung cloth's hull is less than its cloth: folds)
  // tighter or looser than the cut: fit 0 = as cut, 1 = form-fitting (body + 2% at chest, waist and hip), -1 = twice as
  // loose as the cut; never under body + 2%; the hem row is left as cut (a long skirt must still let the legs walk)
  function fitPattern(m, rd, fit, opts) {
    if (!fit || BRK === "fitcontrol") return m; const T = rd.tapes || [], f = Math.min(1, Math.abs(fit));
    // toward form-fitting the chest and hip come in and the hem toward the fitted hip (+5%, so the legs still walk); toward
    // loose, the reverse. An unbelted cut gets a waist row; a belted one does not: its belt draws the waist in, and a waist row
    // under the belt stretched the woman's fitted dress 8-9% (27 Nov; without it 4%; break waistrow)
    const belted = opts && opts.belted && BRK !== "waistrow";
    let rows = m.sides.slice(); const w0 = T.find(q => q[3] === "waist");
    if (fit > 0 && w0 && !belted && !rows.some(q => Math.abs(q[0] - w0[0]) < 1e-6) && BRK !== "fitwaist") { rows.push([w0[0], Math.max(w0[1], 1.08 * w0[2]) / 4]); rows.sort((p, q) => q[0] - p[0]); }
    const tgtOf = t => t[2] * 1.02 / 4, hip = T.find(q => q[3] === "hip");
    const sides = rows.map(([y, w], k) => { const t = T.find(q => Math.abs(q[0] - y) < 1e-6), last = k === rows.length - 1;
      if (last || (t && t[3] === "hem")) { if (!(fit > 0) || !hip || BRK === "fithem") return [y, w];
        // fitted, the skirt narrows below the hip toward the legs: the hem goes to the legs' girth there plus 25% to walk, never
        // under 95% of the fitted hip (on the woman the 95% binds: hem 5.5% narrower, stretch stays under 5%; at 92% it went to 5.6%),
        // not hip + 5% (a straight column hung off the hip; 27 Nov: "the dress needs to be a bit tighter"; break hemloose)
        const hm = T.find(q => q[3] === "hem"), ht = hm && hm[2] > 0 && BRK !== "hemloose" ? Math.min(tgtOf(hip) * 1.05, Math.max(hm[2] * 1.25 / 4, tgtOf(hip) * 0.95)) : tgtOf(hip) * 1.05;
        // a skirt's hem never goes under the legs' own girth there plus 10% (on a figure standing with the feet apart the hip's
        // width is less than the legs': fitted, the hem was 18% stretched; break skirthem)
        const lo = m.skirt && hm && BRK !== "skirthem" ? hm[2] * 1.1 / 4 : 0;
        return [y, Math.max(ht, w + (ht - w) * f, lo)]; }
      if (!t) return [y, w];
      const tgt = tgtOf(t), nw = fit > 0 ? w + (tgt - w) * f : w + (w - tgt) * f; return [y, Math.max(tgt, nw)]; });
    return Object.assign({}, m, { sides });
  }
  // a tailor's changes to a drawn pattern, made to the whole of it before it is cut (inp.tailor): hem: the hem's height as a share
  // of the body's (0.38: over the knee, 0.04: at the ankle; the drawing's own sides are cut there, or run on to it; crop: it may end
  // over the hips, as a chest band does); oneShoulder: the left strap left off, the neckline running to that side's seam; flare: the
  // cloth round the hem as a multiple of the cloth round the hip, the extra let in as gores from the waist down, on both sides
  // and in front and back (it hangs in folds). Breaks hemcut, onestrap, flare
  function tailorPattern(m, L, field, u, t) {
    if (!t || m.openSides || m.skirt) return m; if (t.sleeve > 0 && BRK !== "rolledsleeve") m = Object.assign({}, m, { sleeveCut: t.sleeve }); let S = m.sides.slice().sort((a, b) => b[0] - a[0]), out = m;
    const w = y => { if (y >= S[0][0]) return S[0][1]; for (let k = 1; k < S.length; k++) if (y >= S[k][0]) return S[k][1] + (S[k - 1][1] - S[k][1]) * (y - S[k][0]) / (S[k - 1][0] - S[k][0]); const a = S[S.length - 2], b = S[S.length - 1]; return b[1] + Math.max(0, (b[1] - a[1]) * (b[0] - y) / (a[0] - b[0])); };
 if (t.oneShoulder && m.top && BRK !== "onestrap") { const yb = L.armpit - 0.015 * L.H; out = Object.assign({}, out, { oneShoulder: { y: yb, neckCtl: [m.top[0][0] * 0.15, yb + 0.012 * L.H] } }); }
    if (t.hem > 0 && BRK !== "hemcut") { const y = Math.min(t.crop ? L.armpit - 0.08 * L.H : L.crotch - 0.01 * L.H, L.ly + Math.max(0.015, t.hem) * L.H), r = [y, w(y)]; S = S.filter(q => q[0] > y + 0.01 * u).concat([r]); out = Object.assign({}, out, { hemY: y, sides: S }); }
    if (t.flare > 0 && BRK !== "flare") { const wy = waistAt(field, L, u), hy = L.crotch + 0.06 * L.H, hip = w(hy), hw = hip * t.flare, h0 = S[S.length - 1][0], ww = w(wy);
      if (hw > S[S.length - 1][1]) { const g = y => ww + (hw - ww) * (wy - y) / (wy - h0), ys = [wy, hy].filter(y => y < S[0][0] && y > h0 + 0.02 * u && !S.some(q => Math.abs(q[0] - y) < 1e-6)); S = S.concat(ys.map(y => [y, w(y)])).sort((a, b) => b[0] - a[0]).map(q => q[0] >= wy ? q : [q[0], Math.max(q[1], g(q[0]))]);
        out = Object.assign({}, out, { sides: S, fullBelow: wy }); } }
    return out;
  }
  // the height of the trunk's narrowest girth
  function waistAt(field, L, u) { const H = L.H; let y1 = null, b = Infinity; for (let y = L.crotch + 0.12 * H; y < L.armpit - 0.08 * H; y += 0.01 * u) { const sec = sectionAt(field, y, { grid: 0.0065 * u, near: 0.15 * u }), p = sec ? perim(sec) : Infinity; if (p < b) { b = p; y1 = y; } } return y1; }
  // a pattern's tape: its panel width (a quarter of the girth) at the body's chest, waist, hip and the hem, as readTunic takes a
  // cut's, so fitPattern can bring it in. Returns { m (its sides at those rows, never under the body + 8%), tapes }
  function patternTapes(m, field, u, P) {
    const L = bodyLandmarks(field, u, P), H = L.H, S0 = m.sides.slice().sort((a, b) => b[0] - a[0]);
    const w = y => { if (y >= S0[0][0]) return S0[0][1]; for (let k = 1; k < S0.length; k++) if (y >= S0[k][0]) { const t = (y - S0[k][0]) / (S0[k - 1][0] - S0[k][0]); return S0[k][1] + (S0[k - 1][1] - S0[k][1]) * t; } return S0[S0.length - 1][1]; };
    let waistY = null, wb = Infinity; for (let y = L.crotch + 0.12 * H; y < L.armpit - 0.08 * H; y += 0.01 * u) { const sec = sectionAt(field, y, { grid: 0.0065 * u, near: 0.15 * u }); const p = sec ? perim(sec) : Infinity; if (p < wb) { wb = p; waistY = y; } }
    const at = m.skirt ? [["waist", m.waistY - 0.01 * u], ["hip", skirtHip(field, L, m.waistY, u)], ["hem", m.hemY]].filter(([nm, y]) => nm !== "hip" || (y > m.hemY + 0.05 * H)) : [["chest", Math.min(L.armpit - 0.03 * H, S0[0][0])], ["hip", L.crotch + 0.06 * H], ["hem", m.hemY]]; if (waistY !== null && !m.skirt) at.splice(1, 0, ["waist", waistY]);
    const tapes = [], sides = [];
    for (const [nm, y] of at) { const sec = m.skirt ? null : sectionAt(field, y, { grid: 0.0065 * u, near: 0.15 * u }), bt = m.skirt ? skirtBody(field, L, y, u) : sec ? perim(sec) : 0, gw = w(y); sides.push([y, nm === "hem" ? gw : Math.max(gw, 1.08 * bt / 4)]); tapes.push([y, 4 * gw, bt, nm]); }
    sides.sort((a, b) => b[0] - a[0]);
    return { m: Object.assign({}, m, { sides }), tapes };
  }
  function hungGirth(x, y, u) { const pts = []; for (let i = 0; i < x.length / 3; i++) if (Math.abs(x[i * 3 + 1] - y) < 0.01 * u) pts.push([x[i * 3], x[i * 3 + 2]]); return pts.length >= 12 ? perim(hull2(pts)) : null; }
  // where a trial's cuffs came to rest: how far down the arm the top quarter of each cuff lies, the two sides' mean
  function cuffAt(x, mesh, arms) { let sum = 0, n = 0;
    for (const sd of [1, -1]) { const a = arms[sd], c = []; for (let i = 0; i < mesh.n; i++) if (mesh.kind[i] === "cuff" && sd * mesh.uv[i * 2] > 0) { const q = [0, 1, 2].map(k => x[i * 3 + k] - a.o[k]), d = v => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]; c.push([d(a.up), d(a.a)]); }
      c.sort((p, q) => q[0] - p[0]); const k = Math.ceil(c.length / 4); for (let i = 0; i < k; i++) { sum += c[i][1]; n++; } }
    return n ? sum / n : null; }
  function dressFitted(field, u, m, opts) {
    let mm = m, was = null, fit = { rounds: [] };
    if (BRK !== "fitloop") for (let r = 0; r < (opts.fitRounds === undefined ? 2 : opts.fitRounds); r++) {
      const pr = opts.progress, rr = r, c = dress(field, u, mm, Object.assign({}, opts, { h: 0.03, substeps: 20, fine: 0, onFrame: pr ? f => { if (f % 5 === 0) pr("fit", rr, f); } : opts.onFrame })), x = c.cloth.x, ys = [];
      for (let i = 0; i < c.mesh.n; i++) if (c.mesh.kind[i] === "hem") ys.push(x[i * 3 + 1]);
      ys.sort((a, b) => a - b); const at = ys[ys.length >> 1], off = Math.max(-0.15 * u, Math.min(0.15 * u, at - m.hemY));   // (never more than 15 cm a round)
      const wr = (opts.fitWidths ? opts.girths || [] : []).map(([y, gth]) => { const h = hungGirth(x, y, u); return h ? Math.max(0.85, Math.min(1.2, gth / h)) : 1; });
      fit.rounds.push({ hemAt: at, off, widths: wr }); if (typeof process !== "undefined" && process.env && process.env.FITLOG) console.error("fit", at, off, mm.hemY);
      // (a sleeve cut at the wrist: its cuffs are brought to it like the hem to its height, from where the trial's came to rest;
      // the length alone left them 2 to 6 cm out, as the open neck settles outward by its own amount; break cuffloop)
      const cutS = mm.sleeveAt && opts.arms && mm.sleeveAt.now >= mm.sleeveAt.wrist - 1e-9 && BRK !== "cuffloop" ? cuffAt(x, c.mesh, opts.arms) : null, cuffOff = cutS === null ? 0 : Math.max(-0.08 * u, Math.min(0.08 * u, cutS - mm.sleeveAt.wrist)); fit.rounds[fit.rounds.length - 1].cuff = cuffOff;
      if (Math.abs(cuffOff) < 0.005 * u && Math.abs(off) < 0.005 * u && wr.every(f => Math.abs(f - 1) < 0.02)) break;
      // (how far the hem goes for each centimetre the pattern's is moved, from the last two trials: on a heavy man nearly three, so
      // the whole miss taken off swung it from 1.7 cm long to 3.2 cm short; break hemgain)
      const moved = was ? mm.hemY - was.pat : 0, gain = Math.abs(moved) > 0.002 * u && BRK !== "hemgain" ? Math.max(1, Math.min(4, (at - was.at) / moved)) : 1; was = { pat: mm.hemY, at };
      const hemY = mm.hemY - off / gain; fit.rounds[fit.rounds.length - 1].gain = gain;
      // widths: each read height's width times its ratio (the sides' rows are the read heights, top to bottom)
      let sides = mm.sides.map((s2, k) => [s2[0], s2[1] * (wr[k] === undefined || BRK === "fitwidth" ? 1 : wr[k])]);
      const last = sides[sides.length - 1], prev = sides[sides.length - 2];
      sides = sides.slice(0, -1).concat([[hemY, last[1] + (last[0] - hemY) * (last[1] - prev[1]) / (prev[0] - last[0])]]);
      const nt = mm.top.length, hw = mm.sides[0][1], tipX = cuffOff ? Math.max(hw + 0.04 * u, mm.top[nt - 1][0] - cuffOff) : 0;
      mm = Object.assign({}, mm, { hemY, sides }, cuffOff ? { top: mm.top.slice(0, -2).concat([[(hw + tipX) / 2, mm.top[nt - 2][1]], [tipX, mm.top[nt - 1][1]]]) } : {});
    }
    const pr = opts.progress, res = dress(field, u, mm, pr ? Object.assign({}, opts, { onFrame: (f, cl) => { if (f % 3 === 0) pr("hang", 0, f); if (opts.onFrame) opts.onFrame(f, cl); } }) : opts); res.fit = fit; res.pattern = mm;
    if (BRK !== "crumple" && opts.crumple !== false) res.crumple = smoothCrumples(field, u, res.cloth.x, res.mesh.T);
    return res;
  }
  // finishing: a crease pinched so tight that the cloth folds through the triangle right beside it (one or two mesh steps away,
  // a few mm across) is smoothed out: only the points within three steps of it, a few rounds, then kept off the skin
  // (break crumple). Moves cloth at most about a centimetre; nothing else is touched.
  function smoothCrumples(field, u, x, T) {
    // (last of all, the few points left a millimetre or two under the skin, or under the clothes below, are lifted 1 mm out of it: two of a
    // child's toga and two at the crotch seam of a tall man's trousers, 22 Dec 2026; break lastpush)
    const lift = () => { if (BRK !== "lastpush") for (let k = 0; k < 2; k++) field.pushOut(x, 0.001 * u); };
    let L = []; selfCrossings(x, T, L); const out = { before: L.length, moved: 0 };
    if (!L.length) { lift(); out.after = 0; return out; }
    const n = x.length / 3, nb = Array.from({ length: n }, () => new Set());
    for (let q = 0; q < T.length; q += 3) for (let k = 0; k < 3; k++) { const a = T[q + k], c = T[q + (k + 1) % 3]; nb[a].add(c); nb[c].add(a); }
    for (let round = 0; round < (BRK === "fewrounds" ? 4 : 12) && L.length; round++) {   // (4 until 22 Dec 2026: a gathered shoulder's folds needed more)
      let S = new Set(); for (const c of L) for (const v of c.slice(3, 8)) S.add(v);
      for (let r = 0; r < Math.max(3, round); r++) { const S2 = new Set(S); for (const v of S) for (const w of nb[v]) S2.add(w); S = S2; }
      const vs = [...S]; out.moved = Math.max(out.moved, vs.length);
      for (let it = 0; it < 10; it++) { const y = new Float32Array(x);
        for (const v of vs) { let sx = 0, sy = 0, sz = 0, k = 0; for (const w of nb[v]) { sx += x[w * 3]; sy += x[w * 3 + 1]; sz += x[w * 3 + 2]; k++; }
          for (let d = 0; d < 3; d++) y[v * 3 + d] = 0.5 * x[v * 3 + d] + 0.5 * [sx, sy, sz][d] / k; }
        x.set(y); field.exactOut(x, 0.003 * u); }
      L = []; selfCrossings(x, T, L);
    }
    lift(); out.after = L.length; return out;
  }
  // the cloth under the arm is drawn in to the side of the trunk (17 Dec 2026, every garment walking; Joel's card "Fit tighter
  // under the arm"): in the walk the upper arm comes within 0.8 cm of the chest, but a two-panel tunic or dress stood 1 to 2.6 cm
  // off it there, so the arm went up to 1.5 cm into the armhole's edge; no weights fix that (moved fully with the arm, 20 of 24
  // points stayed in it). In a band from just under each armpit down o.depth, on the trunk's sides (past o.side of its half-width
  // from its middle), cloth further than o.gap off the skin is pulled toward it by o.rate of the excess each step, fading out
  // toward the band's foot. A sleeve's own cloth is left alone. Gentle on purpose: drawn harder (to 1 mm, all the excess each step) the
  // tunic cleared the arm (24 to 3 points) but the drawn cloth stretched 30-35% into the hollow under the arm; at 4 mm and 0.3 the
  // dress clears it (19 to 2), the tunic and toga only partly (24 to 17, 17 to 15), and nothing stretches more than before. Returns the cloth points it may pull (and how hard), or null
  function underArmBand(cl, msh, ua, u, sleeveHalf, o) {
    o = Object.assign({ depth: 0.09, top: 0.005, side: 0.5, gap: 0.004, rate: 0.3 }, o || {});
    const ids = [], wts = [], y1 = ua.armpit + o.top * u, y0 = ua.armpit - o.depth * u;
    for (let i = 0; i < cl.n; i++) { if (sleeveHalf !== null && Math.abs(msh.uv[i * 2]) > sleeveHalf + 1e-9) continue;
      const y = cl.x[i * 3 + 1]; if (y > y1 || y < y0) continue; const hw = ua.half(y), md = ua.mid(y); if (!(hw > 0)) continue;
      if (Math.abs(cl.x[i * 3] - md[0]) < o.side * hw) continue; ids.push(i); wts.push(Math.min(1, (y - y0) / (0.5 * (y1 - y0)))); }
    return ids.length ? { ids, wts, gap: o.gap * u, rate: o.rate } : null;
  }
  function drawUnderArm(cl, band, field) { const s = [0, 0, 0, 0];
    for (let k = 0; k < band.ids.length; k++) { const i = band.ids[k], j = i * 3; if (!field.sample(cl.x[j], cl.x[j + 1], cl.x[j + 2], s)) continue; const ex = s[0] - band.gap; if (!(ex > 0)) continue;
      const m = ex * band.rate * band.wts[k]; cl.x[j] -= s[1] * m; cl.x[j + 1] -= s[2] * m; cl.x[j + 2] -= s[3] * m; } }
  function dress(field, u, m, opts) {
    const D = opts.D, o = tunicOutline(m), mesh = tunicMesh(o, (opts.h || 0.015) * u);
    const tab = sectionTable(field, m.hemY - 0.05 * u, opts.yRef + 0.02 * u, 0.0075 * u, o.W, 0.02 * u, { grid: 0.0065 * u, near: 0.15 * u, crotch: opts.crotch });
    // (a sleeve: the arms' lines, read from the body, opts.arms)
    const waistAt = m.skirt && BRK !== "skirttie" ? m.waistY : null, waistPts = M => { const w = []; if (waistAt !== null) for (let i = 0; i < M.n; i++) if (Math.abs(M.uv[i * 2 + 1] - waistAt) < 1e-6 * u) w.push(i * 3 + 1); return w; };
    const sleeve = m.sleeve && opts.arms ? { half: m.sides[0][1], armholeY: m.armholeY, tip: m.top[m.top.length - 1][0], underY: m.top[m.top.length - 1][1] - m.sleeve.width, reach: m.sleeveAt ? m.sleeveAt.now : 0, arms: opts.arms } : null;
    const P0 = place(mesh, o, tab, { top: m.top, yRef: opts.yRef, lift: 0.03 * u, u, field, clear: 0.01 * u, ridgeZ: tab.rows[tab.rows.length - 1].cz, sleeve });
    // self-collision skips only the cloth one mesh step away (two steps let a tight crease, as under a belt, fold through the
    // cloth right beside it: every fold-through left was within two steps along the mesh; break ring2)
    const make = (P, msh) => { const c = new D.Cloth({ P, tris: msh.T }, { bend: opts.bend === undefined ? 0.55 : opts.bend, gap: 0.004 * u, friction: opts.friction !== undefined ? opts.friction : BRK === "grip" ? 0.6 : 0.4, damping: 0.02, iters: opts.iters || SOLVER.iters, selfRing: opts.selfRing !== undefined ? opts.selfRing : BRK === "ring2" ? 2 : 1, selfTri: opts.selfTri !== false, selfThick: opts.selfThick });
      if (BRK !== "flatrest") flatRest(c, msh);
      // bending by the angle across each edge, from the flat panels (opts.bendLen: the cloth's bending length, metres; 0 = the
      // old corner-to-corner bends)
      if (opts.bendLen !== 0) c.setIsoBend(msh.uv, (opts.bendLen || 0.012) * u, 9.8 * u);
      // hems and cuffs are turned over and sewn: two layers of cloth there, which bend eight times less. Single, an edge that folded up
      // against the leg or the elbow stayed hooked (a robe's hem at the ankle, a dress's cuff at the elbow; break softhem)
      if (opts.bendLen !== 0 && BRK !== "softhem" && msh.kind) { const E = new Map(), w = 0.025 * u, cell = (x, y) => Math.floor(x / w) * 65536 + Math.floor(y / w); for (let i = 0; i < msh.n; i++) if (msh.kind[i] === "hem" || msh.kind[i] === "cuff") { const k = cell(msh.uv[i * 2], msh.uv[i * 2 + 1]); if (!E.has(k)) E.set(k, []); E.get(k).push(i); }
        const by = i => { const x = msh.uv[i * 2], y = msh.uv[i * 2 + 1]; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const j of E.get(cell(x + a * w, y + b * w)) || []) if (Math.hypot(msh.uv[j * 2] - x, msh.uv[j * 2 + 1] - y) < w) return 1; return 0; }, near = Uint8Array.from({ length: msh.n }, (_, i) => by(i)); for (let b = 0; b < c.IW.length; b++) if (near[c.IB[b * 4]] && near[c.IB[b * 4 + 1]]) c.IW[b] /= 8; }
      if (sleeve && BRK !== "sleevebelt") { c.noBelt = new Uint8Array(msh.n); for (let i = 0; i < msh.n; i++) if (Math.abs(msh.uv[i * 2]) > sleeve.half + 1e-9 && msh.uv[i * 2 + 1] > m.armholeY - 1e-9) c.noBelt[i] = 1; }
      // a sleeve's cloth, and the cloth round its armhole, may fold up shorter by a fifth without pushing back (22 Dec 2026, Joel:
      // the sleeves "lkk like they are mre subject to gravit than they are now"): at 2 cm triangles cloth that resists being
      // squashed cannot buckle, so the slack above the arm stood like a shell, 5 to 7 cm over it on the robe, and nothing hung
      // under it. Free by a fifth it lies on the arm and the slack hangs below; free by half it shrivels. Break sleevestiff
      const bk = BRK === "sleevestiff" ? 0 : opts.buckle === undefined ? 0.8 : opts.buckle;
      // (a wide panel's cap past the shoulder is the same cloth with the same weight: a Roman tunic's stood out like wings)
      const from = sleeve ? 0.6 * sleeve.half : m.capFrom;
      if ((from !== undefined || m.fullBelow !== undefined) && bk) { c.buckle = new Uint8Array(c.L.length); const soft = i => Math.abs(msh.uv[i * 2]) > from && (m.full || msh.uv[i * 2 + 1] > m.armholeY - 0.04 * u) || msh.uv[i * 2 + 1] < m.fullBelow; for (let e = 0; e < c.L.length; e++) if (soft(c.E[e * 2]) || soft(c.E[e * 2 + 1])) c.buckle[e] = Math.round(256 * bk); c.slack = c.buckle.slice(); }
      return c; };
    // (a skirt's own tie is a cord at the skin, closer than a belt over a tunic: 0.5 cm out, folds 0.6 cm past it; at the belt's
    // 1.3 and 1.2 cm its waist stood 2 to 3 cm off the body all round, held by nothing; break tieloose)
    const snug = m.skirt && BRK !== "tieloose", tieBy = (snug ? 0.005 : 0.013) * u, beltFold = opts.beltFold !== undefined ? opts.beltFold : (snug ? 0.006 : 0.012) * u;
    let cl = make(P0, mesh), msh = mesh, held = waistPts(mesh);
    // snap-in: lengths start as placed and close to flat over half a second, with gravity coming in alongside
    const s0 = new Float32Array(cl.L.length); for (let e = 0; e < cl.L.length; e++) { const a = cl.E[e * 2], b = cl.E[e * 2 + 1]; s0[e] = Math.hypot(P0[a * 3] - P0[b * 3], P0[a * 3 + 1] - P0[b * 3 + 1], P0[a * 3 + 2] - P0[b * 3 + 2]) / cl.L[e]; }
    const belt = opts.belt ? beltRing(field, opts.belt[0], opts.belt[1], { grid: 0.0065 * u, near: 0.15 * u }) : null;
    let band = belt ? beltBand(cl, belt.band[0], belt.band[1]) : null;
    // (flag opts.noUnderArm, break underarm)
    const uaOn = opts.underArm && !opts.noUnderArm && BRK !== "underarm", uaHalf = m.sleeve ? m.sides[0][1] : null;
    let ua = uaOn ? underArmBand(cl, msh, opts.underArm, u, uaHalf) : null;
    const legs = opts.skirtColumn === false ? null : legHull(field, m.hemY - 0.15 * u, opts.belt ? opts.belt[0] : opts.yRef - 0.15 * u, 0.0075 * u, { grid: 0.0065 * u, near: 0.15 * u, crotch: opts.crotch });
    const g = BRK === "nogravity" ? 0 : -9.8 * u, sub = opts.substeps || SOLVER.substeps;
    // opts.fine: seconds more at the fine level (every triangle split in four) after opts.secs at the coarse one
    const frames = Math.round((opts.secs || 4) * 60), fineFrames = Math.round((opts.fine || 0) * 60);
    let coarse = null;
    for (let f = 0; f < frames + fineFrames; f++) {
      if (f === frames) { coarse = { mesh: msh, x: new Float32Array(cl.x), P0 }; const sd = subdivide(msh, cl.x); msh = sd.mesh; cl = make(sd.x, msh); held = waistPts(msh); if (belt) band = beltBand(cl, belt.band[0], belt.band[1]); }
      const t = f / 60, k = Math.min(1, t / 0.5);
      if (!coarse) for (let e = 0; e < cl.L.length; e++) cl.size[e] = s0[e] + (1 - s0[e]) * k;
      if (belt && f % 6 === 0) band = beltBand(cl, belt.band[0], belt.band[1]);
      if (uaOn && f % 6 === 0) ua = underArmBand(cl, msh, opts.underArm, u, uaHalf);
      const by = Math.max(tieBy, 0.06 * u * (1 - Math.max(0, t - 0.3) / (opts.cinchSecs || 1.0)));
      for (let s = 0; s < sub; s++) {
        // the belt draws the cloth in BEFORE the step, so the step's self-collision sees the gathered folds (drawn in after it,
        // folds were pushed through each other with nothing to stop them; break cinchlate)
        const late = BRK === "cinchlate" || opts.cinchFirst === false;
        if (!late && belt && t > 0.3) { cinchRing(cl, band, belt, by, beltFold); for (let i = 0; i < cl.n; i++) if (band.inBand[i]) { cl.v[i * 3] *= 0.7; cl.v[i * 3 + 1] *= 0.7; cl.v[i * 3 + 2] *= 0.7; } }
        if (ua && t > 0.3) drawUnderArm(cl, ua, field);
        cl.step(1 / (60 * sub), { gravity: [0, g * k, 0], sdf: BRK === "bodyhit" ? null : field, steps: 1, selfHit: !opts.noSelf && BRK !== "noself" && ((s === (sub >> 1) || s === sub - 1)) });
        keepOffLegs(cl, legs, 0.004 * u);
        // a skirt hangs from its tie: the waist edge keeps its height (it may gather and turn, not slide down; break skirttie)
        for (const j of held) { cl.x[j] = cl.prev[j] = waistAt; cl.v[j] = 0; }
        if (late && belt && t > 0.3) { cinchRing(cl, band, belt, by, beltFold); for (let i = 0; i < cl.n; i++) if (band.inBand[i]) { cl.v[i * 3] *= 0.7; cl.v[i * 3 + 1] *= 0.7; cl.v[i * 3 + 2] *= 0.7; } }
      }
      if (opts.onFrame) opts.onFrame(f, cl);
    }
    // the skin has the last word, exactly (finer than the distance grid), small sharp bits of skin included
    if (BRK !== "bodyhit") { field.exactOut(cl.x, 0.003 * u); if (field.tipsOut && BRK !== "skinexact") { for (let k = 0; k < 3 && field.tipsOut(cl.x, 0.003 * u, 0.012 * u); k++); field.exactOut(cl.x, 0.003 * u); } }
    // and the hands kept inside the sleeves: no face of the cloth through a thumb or a finger (opts.handEdges)
    if (opts.handEdges && field.edgesOut) field.edgesOut(cl.x, msh.T, opts.handEdges, 0.003 * u, 6);
    if (uaOn) ua = underArmBand(cl, msh, opts.underArm, u, uaHalf);
    return { cloth: cl, mesh: msh, outline: o, P0: coarse ? null : P0, coarse: coarse || { mesh, P0, x: null }, band, belt, tab, legs, underArm: ua };
  }


  // ---------- trousers: four panels, a front and a back for each leg (22 Dec 2026, Joel: "add patterns") ----------
  // The index's drawn outlines, sewn by their own seams: outseam and inseam join each leg's front to its back, the two fronts are
  // joined up the crotch curve and the two backs up the seat's. corners: the top at the side and at the middle, the fork, and the
  // leg's end outside and inside (a list: the first the drawing has); low: drawn from the hips down, not from the waist
  const LEGS = {
    trousers: { front: "titan.front", back: "titan.back", wo: "styleWaistOut", wi: "styleWaistIn", fork: "fork", lo: "floorOut", li: "floorIn" },
    leggings: { front: "lily.front", back: "lily.back", wo: ["styleWaistOutLily", "styleWaistOut"], wi: ["styleWaistInLily", "styleWaistIn"], fork: "fork", lo: "floorOut", li: "floorIn" },
    shorts: { front: "shin.front", back: "shin.back", wo: "hipSide", wi: "hipCb", fork: "reducedCrossSeam", lo: "legSide", li: "reducedLegInner", low: true },
  };
  // the drawn panels on this body: { top, forkY, hemY, F, B } with each panel's five edges as [d, y] points, d out from the middle
  // of the body (the fork reaches past it, below nought). Heights: the rise by the body's own, the leg by the body's leg; widths by
  // the seat's girth, and at the waist by the waist's. fit 0 to 1 brings the legs in toward the body's own legs + 8%
  function legPatternM(pf, L, field, u, fit) {
    const B = pf.body, pat = pf.pattern, sp = Object.assign({}, LEGS[pf.garment]); const mm = u / 1000, H = L.H, notes = [], waistY = waistAt(field, L, u), hipY = L.crotch + 0.05 * H;
    const seat = Math.max(...[0.02, 0.05, 0.08].map(k => trunkGirth(L, L.crotch + k * H) || 0)), wg = trunkGirth(L, waistY), sW = seat / (B.seat * mm), sA = Math.max(sW * 0.9, wg / (B.waist * mm)), rise = (waistY - L.crotch) / (B.waistToUpperLeg * mm);
    const part = nm => { const q = pat.parts.find(z => z.name === nm); if (!q) throw new Error("the pattern has no " + nm); return q; }, yf = q => q.outline[q.corners[sp.fork]][1], forkPy = (yf(part(sp.front)) + yf(part(sp.back))) / 2, hemPy = q => (q.outline[q.corners[sp.lo]][1] + q.outline[q.corners[sp.li]][1]) / 2;
    const legPy = (B.waistToFloor - B.waistToUpperLeg), hemMax = Math.max(hemPy(part(sp.front)), hemPy(part(sp.back))) - forkPy; let sL = (L.crotch - L.ly) / (legPy * mm);
    const forkY = L.crotch - Math.max(0.004 * u, (sp.low ? 6 : forkPy - B.waistToUpperLeg) * rise * mm), low = L.ly + 0.018 * H; if (forkY - hemMax * sL * mm < low) { sL = (forkY - low) / (hemMax * mm); notes.push("the legs end at the ankle bone (the pattern reaches past the floor)"); }
    const up = sp.low ? B.waistToUpperLeg - forkPy : 0;   // (how far under the waist the drawing starts)
    const Y = py => py <= forkPy ? waistY - (waistY - forkY) * (py + up) / (forkPy + up) : forkY - (py - forkPy) * sL * mm;
    const one = nm => { const q = part(nm), nameOf = k => (Array.isArray(sp[k]) ? sp[k].find(c => q.corners[c] !== undefined) || sp[k][0] : sp[k]), wo = nameOf("wo"), wi = nameOf("wi"), n = q.outline.length, x0 = q.outline[q.corners[wi]][0], sg = Math.sign(q.outline[q.corners[wo]][0] - x0), C = [wo, wi, sp.fork, sp.li, sp.lo].map(c => { if (q.corners[c] === undefined) throw new Error("the pattern's " + nm + " has no corner " + c); return q.corners[c]; });
      // (the outline from the side of the waist, over the top to the middle, down the crotch curve, the inseam, the hem, and up)
      const dir = ((C[1] - C[0] + n) % n) <= n / 2 && ((C[2] - C[0] + n) % n) > ((C[1] - C[0] + n) % n) ? 1 : -1, E = [];
      for (let e = 0; e < 5; e++) { const o = []; for (let i = C[e]; ; i = (i + dir + n) % n) { const z = q.outline[i], y = Y(z[1]), k = y >= waistY ? 1 : y <= hipY ? 0 : (y - hipY) / (waistY - hipY); o.push([(z[0] - x0) * sg * mm * (sW + (sA - sW) * k), y]); if (i === C[(e + 1) % 5]) break; } E.push(o); }
      return E; };
    const F = one(sp.front), K = one(sp.back);
    // How close: the two panels' width round a leg brought toward the leg's own girth + 8%, coming in over 12 cm under the fork
    if (fit > 0 && BRK !== "legfit") { const at = (l, y) => { let b = l[0], d = Infinity; for (let i = 1; i < l.length; i++) { const p = l[i - 1], q = l[i]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) { const t = (y - p[1]) / (q[1] - p[1]); return p[0] + t * (q[0] - p[0]); } for (const z of [p, q]) if (Math.abs(z[1] - y) < d) { d = Math.abs(z[1] - y); b = z; } } return b[0]; };
      const girth = new Map(), leg = y => { const k = Math.round(y / (0.01 * u)); if (!girth.has(k)) { const ps = sliceParts(field, k * 0.01 * u, 0.0065 * u).slice(0, 2); girth.set(k, ps.length ? Math.max(...ps.map(p => perim(hull2(p.pts)))) + 0.02 * u : 0); } return girth.get(k); };
      const W0 = [F, K].map(E => E.map(l => l.map(q => q.slice()))), wid = (E, y) => at(E[4], y) - at(E[2], y);
      [F, K].forEach((E, e) => { for (const j of [2, 3, 4]) for (const q of E[j]) { const y = Math.min(q[1], forkY); if (q[1] >= forkY) continue; const tot = wid(W0[0], y) + wid(W0[1], y), g = 1.08 * leg(Math.max(y, L.ly + 0.05 * H)), k = Math.min(1, (forkY - y) / (0.12 * u)), f = tot > 0 ? 1 - fit * k * Math.max(0, 1 - g / tot) : 1, c = (at(W0[e][4], y) + at(W0[e][2], y)) / 2; q[0] = c + (q[0] - c) * f; } }); }
    const tops = F[0].concat(K[0]).map(q => q[1]), tieY = tops.reduce((a, b) => a + b, 0) / tops.length;
    return { F, B: K, waistY, tieY, forkY, hemY: Math.min(...F[3].map(q => q[1])), notes, size: { widthRatio: sW, waistRatio: sA, riseRatio: rise, legRatio: sL } };
  }
  function legMesh(m, h) {
    const len = l => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };
    const cut = (l, k) => { const L = len(l), o = []; let i = 1, a = 0; for (let s = 0; s < k; s++) { const w = L * s / k; while (i < l.length - 1 && a + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]) < w) { a += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); i++; } const d = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]) || 1, t = (w - a) / d; o.push([l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]); } return o; };
    // (edges sewn together get the same number of points: 0 waist, 1 crotch, 2 inseam, 3 hem, 4 outseam)
    const num = [0, 1, 2, 3, 4].map(e => Math.max(2, Math.round((e === 2 || e === 4 ? (len(m.F[e]) + len(m.B[e])) / 2 : 0) / h))), kinds = ["waist", "crotch", "inseam", "hem", "outseam"];
    const off = 0.5 * h + Math.max(...[m.F, m.B].map(E => Math.max(...E.flat().map(q => -q[0])))), ids = new Map(), kind = [], T = [], FU = [], tp = []; const id = (key, kd) => { let v = ids.get(key); if (v === undefined) { v = kind.length; ids.set(key, v); kind.push(kd); } return v; }, P0 = [], pan = [];
    [[1, 1, m.F], [-1, 1, m.F], [1, -1, m.B], [-1, -1, m.B]].forEach(([sg, fb, E], p) => { const poly = [], vid = [];
      for (let e = 0; e < 5; e++) { const k = e === 2 || e === 4 ? num[e] : Math.max(2, Math.round(len(E[e]) / h)), pts = cut(E[e], k);
        pts.forEach((q, s) => { poly.push(q); let key;
          if (e === 0) key = s === 0 ? "S" + sg : "w" + p + ":" + s; else if (e === 1) key = s === 0 ? "M" + fb : "c" + fb + ":" + s; else if (e === 2) key = s === 0 ? "fork" : "i" + sg + ":" + s; else if (e === 3) key = s === 0 ? "hi" + sg : "h" + p + ":" + s; else key = s === 0 ? "ho" + sg : "o" + sg + ":" + s;
          vid.push(id(BRK === "crotchseam" && e === 1 ? key + "x" + p : key, s === 0 ? { 0: "waist", 1: "waist", 2: "crotch", 3: "hem", 4: "hem" }[e] : kinds[e])); }); }
      // the outline must run counter-clockwise for the mesher; turned over for the other side of the body and the back
      let A = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; A += a[0] * b[1] - b[0] * a[1]; } const pl = A < 0 ? poly.slice().reverse() : poly, vd = A < 0 ? vid.slice().reverse() : vid;
      const inn = lattice(pl, h, 7 + p * 6), tr = meshPanel(pl, inn, pl), all = pl.concat(inn), v0 = inn.map((_, i) => id("n" + p + ":" + i, ""));
      all.forEach((q, i) => { const v = i < pl.length ? vd[i] : v0[i - pl.length]; P0.push([v, p, q[0], q[1]]); });
      for (const t0 of tr) { const q = t0.map(i => all[i]), ar = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]), flip = (ar > 0 ? 1 : -1) * sg * fb < 0, t = flip ? [t0[0], t0[2], t0[1]] : t0; for (const i of t) { T.push(i < pl.length ? vd[i] : v0[i - pl.length]); FU.push(sg * (all[i][0] + off), all[i][1]); } tp.push(p); }
    });
    return { T: new Uint32Array(T), FU: new Float64Array(FU), tp: new Uint8Array(tp), kind, n: kind.length, at: P0, h, off };
  }
  function legSplit(M, x) {   // every triangle in four, as subdivide: a new point in the middle of each edge, flat and hung
    const X = Array.from(x), kind = M.kind.slice(), mid = new Map(), T = [], FU = [], tp = []; const cnt = new Map(); for (let t = 0; t < M.T.length; t += 3) for (let k = 0; k < 3; k++) { const a = M.T[t + k], b = M.T[t + (k + 1) % 3], key = Math.min(a, b) * M.n + Math.max(a, b); cnt.set(key, (cnt.get(key) || 0) + 1); }
    for (let t = 0; t < M.T.length; t += 3) { const v = [0, 1, 2].map(k => M.T[t + k]), f = [0, 1, 2].map(k => [M.FU[(t + k) * 2], M.FU[(t + k) * 2 + 1]]), m = [], fm = [];
      for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3], key = Math.min(a, b) * M.n + Math.max(a, b); let q = mid.get(key); if (q === undefined) { q = kind.length; mid.set(key, q); for (let c = 0; c < 3; c++) X.push((x[a * 3 + c] + x[b * 3 + c]) / 2); const e = cnt.get(key) === 1; kind.push(e ? (M.kind[a] === M.kind[b] && /waist|sewn|face/.test(M.kind[a]) ? M.kind[a] : "hem") : M.kind[a] && M.kind[a] === M.kind[b] ? M.kind[a] : ""); } m.push(q); fm.push([(f[k][0] + f[(k + 1) % 3][0]) / 2, (f[k][1] + f[(k + 1) % 3][1]) / 2]); }
      for (const [a, b, c] of [[[v[0], f[0]], [m[0], fm[0]], [m[2], fm[2]]], [[m[0], fm[0]], [v[1], f[1]], [m[1], fm[1]]], [[m[2], fm[2]], [m[1], fm[1]], [v[2], f[2]]], [[m[0], fm[0]], [m[1], fm[1]], [m[2], fm[2]]]]) { for (const q of [a, b, c]) { T.push(q[0]); FU.push(...q[1]); } tp.push(M.tp[t / 3]); } }
    return { mesh: { T: new Uint32Array(T), FU: new Float64Array(FU), tp: new Uint8Array(tp), kind, n: kind.length, h: M.h / 2 }, x: new Float32Array(X) };
  }
  // each edge's flat length (a seam's is the mean of its two panels')
  function legRest(M) { const L = new Map(); for (let t = 0; t < M.T.length; t += 3) for (let k = 0; k < 3; k++) { const i = t + k, j = t + (k + 1) % 3, a = M.T[i], b = M.T[j], key = Math.min(a, b) * M.n + Math.max(a, b), l = Math.hypot(M.FU[i * 2] - M.FU[j * 2], M.FU[i * 2 + 1] - M.FU[j * 2 + 1]), o = L.get(key); if (o) { o[0] += l; o[1]++; } else L.set(key, [l, 1]); } return (a, b) => { const o = L.get(Math.min(a, b) * M.n + Math.max(a, b)); return o ? o[0] / o[1] : 0; }; }
  // round the body: each leg's panels half round the leg, the seat's half round the trunk, the crotch curve through the middle
  function legPlace(M, m, field, L, u) {
    const g = 0.0065 * u, rows = new Map(), box = (y, sg) => { const k = Math.round(y / (0.01 * u)), key = k + ":" + sg; if (!rows.has(key)) { const ps = sliceParts(field, Math.max(L.ly + 0.01 * u, k * 0.01 * u), g), c = L.mid(L.crotch)[0]; let q = sg ? ps.filter(p => (p.cx - c) * sg > 0)[0] : ps[0]; if (!q && ps[0]) q = ps[0]; let lz = Infinity, hz = -Infinity; if (q) for (const p of q.pts) { lz = Math.min(lz, p[1]); hz = Math.max(hz, p[1]); } rows.set(key, q ? { cx: (q.lx + q.hx) / 2, cz: (lz + hz) / 2, rx: (q.hx - q.lx) / 2 + 0.02 * u, rz: (hz - lz) / 2 + 0.02 * u } : null); } return rows.get(key); };
    const xs = (l, y) => { for (let i = 1; i < l.length; i++) { const p = l[i - 1], q = l[i]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) return p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0]); } return Math.abs(l[0][1] - y) < Math.abs(l[l.length - 1][1] - y) ? l[0][0] : l[l.length - 1][0]; };
    const S = new Float64Array(M.n * 3), N = new Uint16Array(M.n), mid = L.mid(L.crotch);
    for (const [v, p, d, y] of M.at) { const sg = p % 2 ? -1 : 1, fb = p < 2 ? 1 : -1, E = p < 2 ? m.F : m.B, out = xs(E[4], y); let X, Z;
      if (y < m.forkY) { const b = box(y, sg), inn = xs(E[2], y), t = Math.max(0, Math.min(1, (d - inn) / ((out - inn) || 1))); X = b.cx - sg * Math.cos(Math.PI * t) * b.rx; if ((X - mid[0]) * sg < 0.003 * u) X = mid[0] + sg * 0.003 * u; Z = b.cz + fb * Math.sin(Math.PI * t) * b.rz; }
      else { const b = box(Math.max(y, L.crotch + 0.01 * u), 0), fk = -E[2][0][0]; if (d >= 0) { const t = Math.min(1, d / (out || 1)); X = b.cx + sg * Math.sin(Math.PI / 2 * t) * b.rx; Z = b.cz + fb * Math.cos(Math.PI / 2 * t) * b.rz; } else { X = b.cx; Z = b.cz + fb * b.rz * Math.max(0, 1 + d / (fk || 1)); } }
      S[v * 3] += X; S[v * 3 + 1] += y; S[v * 3 + 2] += Z; N[v]++; }
    const P = new Float32Array(M.n * 3); for (let v = 0; v < M.n; v++) for (let c = 0; c < 3; c++) P[v * 3 + c] = S[v * 3 + c] / N[v]; return P;
  }
  function dressLegs(field, u, m, L, opts) {
    const D = opts.D; let M = legMesh(m, (opts.h || 0.02) * u), P = legPlace(M, m, field, L, u);
    const make = (P, M) => { const c = new D.Cloth({ P, tris: M.T }, { bend: 0.55, gap: 0.004 * u, friction: 0.4, damping: 0.02, iters: SOLVER.iters, selfRing: 1, selfTri: true }), rest = legRest(M); for (let e = 0; e < c.L.length; e++) { const l = rest(c.E[e * 2], c.E[e * 2 + 1]); if (l) c.L[e] = l; }
      c.setIsoBendCorners(M.FU, 0.012 * u, 9.8 * u); const bk = opts.buckle === undefined ? 0.8 : opts.buckle; c.buckle = new Uint8Array(c.L.length).fill(Math.round(256 * bk)); c.slack = c.buckle.slice(); return c; };
    const hold = M => { const o = []; for (let i = 0; i < M.n; i++) if (M.kind[i] === "waist") o.push(i * 3 + 1); return o; };
    let cl = make(P, M), held = hold(M), ys = held.map(j => cl.x[j]); const s0 = new Float32Array(cl.L.length); for (let e = 0; e < s0.length; e++) { const a = cl.E[e * 2] * 3, b = cl.E[e * 2 + 1] * 3; s0[e] = Math.max(0.2, Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) / (cl.L[e] || 1e-9)); }
    const tie = BRK === "notie" ? null : [m.tieY - 0.03 * u, m.tieY + 0.02 * u], ring = tie ? beltRing(field, tie[0], tie[1], { grid: 0.0065 * u, near: 0.15 * u }) : null; let band = ring ? beltBand(cl, ...ring.band) : null;
    const g = -9.8 * u, sub = opts.substeps || SOLVER.substeps, frames = Math.round((opts.secs || 2.5) * 60), ff = Math.round((opts.fine || 0) * 60);
    for (let f = 0; f < frames + ff; f++) {
      if (f === frames) { const sd = legSplit(M, cl.x); M = sd.mesh; cl = make(sd.x, M); held = hold(M); ys = held.map(j => cl.x[j]); if (ring) band = beltBand(cl, ...ring.band); }
      const t = f / 60, k = Math.min(1, t / 0.5); if (f < frames) for (let e = 0; e < s0.length; e++) cl.size[e] = s0[e] + (1 - s0[e]) * k;
      if (ring && f % 6 === 0) band = beltBand(cl, ...ring.band); const by = Math.max(0.005 * u, 0.05 * u * (1 - Math.max(0, t - 0.3)));
      for (let s = 0; s < sub; s++) { if (ring && t > 0.3) { cinchRing(cl, band, ring, by, 0.006 * u); for (let i = 0; i < cl.n; i++) if (band.inBand[i]) for (let c = 0; c < 3; c++) cl.v[i * 3 + c] *= 0.7; }
        cl.step(1 / (60 * sub), { gravity: [0, g * k, 0], sdf: field, steps: 1, selfHit: s === (sub >> 1) || s === sub - 1 }); held.forEach((j, q) => { cl.x[j] = cl.prev[j] = ys[q]; cl.v[j] = 0; }); }
      if (opts.progress && f % 3 === 0) opts.progress("hang", 0, f); }
    field.exactOut(cl.x, 0.003 * u); if (field.tipsOut) { for (let k = 0; k < 3 && field.tipsOut(cl.x, 0.003 * u, 0.012 * u); k++); field.exactOut(cl.x, 0.003 * u); }
    return { cloth: cl, mesh: M, band };
  }
  // ---------- one-piece and hooded garments: wraps, capes and hoods (22 Dec 2026, the climate outfits) ----------
  // parts: [{ edges: [{ pts, kind, sew }] , side }] each part's edges in order round it, each edge's points from its start up to
  // (not with) the next edge's start; two edges with the same sew number are one seam, run in opposite directions (or the same
  // way: flip). Same mesh form as legMesh, so legSplit and legRest serve it
  // (points exactly on one circle, as round a cape's hem, break the triangulation into tens of thousands of slivers: it is worked out
  // on points nudged by a few thousandths of a millimetre; the cloth keeps the drawn ones)
  function sheetMesh(parts, h) {
    const len = l => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };
    const at = (l, w) => { let i = 1, a = 0; const d = j => Math.hypot(l[j][0] - l[j - 1][0], l[j][1] - l[j - 1][1]); while (i < l.length - 1 && a + d(i) < w) a += d(i++); const t = (w - a) / (d(i) || 1); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]; };
    const seamLen = new Map(); for (const p of parts) for (const e of p.edges) if (e.sew !== undefined) { const q = seamLen.get(e.sew) || []; q.push(len(e.pts)); seamLen.set(e.sew, q); }
    const up = []; const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, seams = new Map(), kind = [], at0 = [], PT = [], sew = BRK !== "sheetseam";
    parts.forEach((p, pi) => { const poly = [], kd = [], first = []; for (const e of p.edges) { const L = len(e.pts), q = e.sew === undefined ? L : seamLen.get(e.sew).reduce((a, b) => a + b, 0) / seamLen.get(e.sew).length, n = Math.max(1, Math.round(q / h)); first.push([poly.length, n]); for (let k = 0; k < n; k++) { poly.push(at(e.pts, L * k / n)); kd.push(k === 0 ? e.corner || e.kind : e.kind); } }
      const id0 = kind.length; poly.forEach((_, i) => { up.push(id0 + i); kind.push(kd[i]); });
      p.edges.forEach((e, k) => { if (e.sew === undefined) return; const [f, n] = first[k], ids = Array.from({ length: n + 1 }, (_, j) => id0 + (f + j) % poly.length), o = seams.get(e.sew); if (!o) seams.set(e.sew, ids); else if (sew) ids.forEach((v, j) => { up[root(v)] = root(o[e.flip ? j : n - j]); }); });
      let A = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; A += a[0] * b[1] - b[0] * a[1]; }
      const order = poly.map((_, i) => A < 0 ? poly.length - 1 - i : i), pl = order.map(i => poly[i]), inn = lattice(pl, h, 11 + pi * 6), nudge = pl.map((q, i) => [q[0] + h * 2e-4 * Math.sin(i * 12.9898), q[1] + h * 2e-4 * Math.sin(i * 78.233)]), tr = meshPanel(nudge, inn, nudge), i1 = kind.length; inn.forEach((_, i) => { up.push(i1 + i); kind.push(""); });
      const all = pl.concat(inn), id = i => i < pl.length ? id0 + order[i] : i1 + i - pl.length; PT.push({ all, id, tr, p }); });
    const num = new Map(), kinds = [], T = [], FU = [], tp = []; const nid = v => { const r = root(v); let q = num.get(r); if (q === undefined) { q = kinds.length; num.set(r, q); kinds.push(""); } if (kind[v] && !kinds[q]) kinds[q] = kind[v]; return q; };
    let shift = 0; PT.forEach(({ all, id, tr, p }, pi) => { const v = all.map((_, i) => nid(id(i))); all.forEach((q, i) => at0.push([v[i], pi, q[0], q[1]])); for (const t0 of tr) { const q = t0.map(i => all[i]), ar = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]), t = ar * (p.turn || 1) > 0 ? t0 : [t0[0], t0[2], t0[1]]; for (const i of t) { T.push(v[i]); FU.push(all[i][0], all[i][1]); } tp.push(pi); } });
    return { T: new Uint32Array(T), FU: new Float64Array(FU), tp: new Uint8Array(tp), kind: kinds, n: kinds.length, at: at0, h };
  }
  // a wrap: one drawn rectangle taken round the hips and tied at the waist, its outer end lying at the front of the left thigh.
  // hem: a share of the body's height; slant: how much lower the outer end's corner is cut than the inner end's (share of height)
  function wrapSheet(pf, L, field, u, t) {
    const B = pf.body, mm = u / 1000, H = L.H, o = pf.pattern.parts[0].outline, W0 = Math.max(...o.map(q => q[0])), H0 = Math.max(...o.map(q => q[1])), waistY = waistAt(field, L, u), seat = Math.max(...[0.02, 0.05, 0.08].map(k => trunkGirth(L, L.crotch + k * H) || 0)), W = W0 * mm * seat / (B.seat * mm);
    const hemY = t.hem > 0 ? L.ly + t.hem * H : waistY - H0 * mm * (waistY - L.ly) / (B.waistToFloor * mm), sl = (t.slant || 0) * H, top = waistY + 0.01 * u;
    const parts = [{ edges: [{ pts: [[0, top], [W, top]], kind: "waist" }, { pts: [[W, top], [W, hemY - sl / 2]], kind: "edge", corner: "waist" }, { pts: [[W, hemY - sl / 2], [0, hemY + sl / 2]], kind: "hem" }, { pts: [[0, hemY + sl / 2], [0, top]], kind: "edge", corner: "hem" }] }];
    const rows = new Map(), sec = y => { const k = Math.round(y / (0.01 * u)); if (!rows.has(k)) rows.set(k, sectionAt(field, k * 0.01 * u, { grid: 0.0065 * u, near: 0.15 * u })); return rows.get(k); }, NP = 180, ENDS = 1.0;
    // (each height's own outline of the body, never narrower than those over it, as 180 radii from the trunk's middle)
    const c = L.mid(L.crotch), R = new Map(); let prev = null; for (let k = Math.round(top / (0.01 * u)) + 1; k >= Math.floor((hemY - sl) / (0.01 * u)) - 1; k--) { const h = k * 0.01 * u >= L.crotch - 0.02 * H ? sec(k * 0.01 * u) : null, r = new Float64Array(NP); for (let a = 0; a < NP; a++) { const dx = Math.sin(2 * Math.PI * a / NP), dz = Math.cos(2 * Math.PI * a / NP); let b = 0; if (h) for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length], ex = q[0] - p[0], ez = q[1] - p[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const w = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den, v = ((p[0] - c[0]) * dz - (p[1] - c[1]) * dx) / den; if (w > 0 && v >= -1e-9 && v <= 1 + 1e-9) b = Math.max(b, w); } r[a] = prev ? Math.max(prev[a] * (k * 0.01 * u < L.crotch + 0.08 * H ? 1 : 0), b) : b; } R.set(k, r); prev = r; }
    const turns = W / (seat * 1.04), place = (p, x, y) => { const k = Math.round(y / (0.01 * u)), r = R.get(Math.max(Math.min(...R.keys()), Math.min(Math.max(...R.keys()), k))), end = ENDS, n = x / W * turns, per = 2 * Math.PI, ang = end - (turns - n) * per;   // (n: turns from the inner end; the outer end at ENDS radians to the body's left of the front)
      // (by the share of the outline's length, not the angle, so the cloth is even round a flat front and back)
      const cum = [0]; for (let a = 1; a <= NP; a++) { const p0 = 2 * Math.PI * (a - 1) / NP, p1 = 2 * Math.PI * a / NP, ra = r[a - 1], rb = r[a % NP]; cum.push(cum[a - 1] + Math.hypot(rb * Math.sin(p1) - ra * Math.sin(p0), rb * Math.cos(p1) - ra * Math.cos(p0))); }
      const f0 = cum[Math.round(end / per * NP)] / cum[NP]; let f = f0 - (turns - n); f = ((f % 1) + 1) % 1 * cum[NP]; let a = 1; while (a < NP && cum[a] < f) a++; const tt = (f - cum[a - 1]) / ((cum[a] - cum[a - 1]) || 1), an = (a - 1 + tt) / NP * per, rr = r[a - 1] + (r[a % NP] - r[a - 1]) * tt + (0.008 + 0.012 * n) * u;
      return [c[0] + rr * Math.sin(an), y, c[1] + rr * Math.cos(an)]; };
    return { parts, place, rings: [{ y: [waistY - 0.03 * u, waistY + 0.015 * u], by: 0.005, fold: 0.014 }], hold: "waist", hemY, waistY, notes: [] };
  }
  // A toga or himation from ONE piece of cloth (22 Dec 2026, Joel: "make the toga pattern out of one piece and not 2 seperate pieces"):
  // the index's wrap mantle, a plain rectangle with no seam at all. It goes under the right arm, both ends come up to the left
  // shoulder, where its top edge is gathered in folds and pinned, and they lap down the left side, the front end over the back one.
  // The mantle is long enough to be thrown round a second time; here it is cut to one turn, its folds and its lap.
  function togaSheet(pf, L, field, u, t, P, under) {
    const B = pf.body, mm = u / 1000, H = L.H, o = pf.pattern.parts[0].outline, W0 = Math.max(...o.map(q => q[0])) * mm, H0 = Math.max(...o.map(q => q[1])) * mm, yS = shoulderTop(L, P, u), yA = L.armpit - 0.025 * H, chest = trunkGirth(L, L.armpit - 0.03 * H), girth = Math.max(chest || 0, ...[0.02, 0.05, 0.08].map(k => trunkGirth(L, L.crotch + k * H) || 0));
    // (its height by the hem asked for, on the shoulder's side; under the right arm the same cloth hangs lower)
    const tall = t.hem > 0 ? yS - (L.ly + t.hem * H) : H0 * (yS - L.ly) / ((B.hpsToWaistBack + B.waistToFloor) * mm);
    // (its top edge from shoulder to shoulder under the right arm is just as long as that way round the chest, so it stays up there: left
    // longer, it hung to the ribs; break togaslip. The rest of it is gathered on the shoulder, and opens below the arm into the lap)
    const waistY = waistAt(field, L, u), loose = BRK === "togaslip" ? 0.4 : 1, g1 = 0.35 * girth * loose, g2 = 0.155 * girth * loose, W = Math.min(W0, 1.03 * (chest || girth) + 0.505 * girth), free = W - g1 - g2;
    const one = [{ edges: [{ pts: [[0, 0], [g1, 0]], kind: "pin", corner: "pin" }, { pts: [[g1, 0], [W - g2, 0]], kind: "neck", corner: "pin" }, { pts: [[W - g2, 0], [W, 0]], kind: "pin", corner: "pin" }, { pts: [[W, 0], [W, -tall]], kind: "edge", corner: "pin" }, { pts: [[W, -tall], [0, -tall]], kind: "hem", corner: "hem" }, { pts: [[0, -tall], [0, 0]], kind: "edge", corner: "hem" }] }];
    const c = L.mid(L.crotch), NP = 180, st = 0.01 * u, R = new Map(), kT = Math.round(yA / st); let prev = null;
    // (each height's own outline of the body, never narrower than those over it, as 180 radii from the trunk's middle, down to the hips)
    for (let k = kT; k >= Math.floor((yS - tall - 0.3 * H) / st) - 1; k--) { const h = k * st >= L.crotch - 0.02 * H ? sectionAt(field, k * st, { grid: 0.0065 * u, near: 0.15 * u }) : null, r = new Float64Array(NP); for (let a = 0; a < NP; a++) { const dx = Math.sin(2 * Math.PI * a / NP), dz = Math.cos(2 * Math.PI * a / NP); let b = 0; if (h) for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length], ex = q[0] - p[0], ez = q[1] - p[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const w = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den, v = ((p[0] - c[0]) * dz - (p[1] - c[1]) * dx) / den; if (w > 0 && v >= -1e-9 && v <= 1 + 1e-9) b = Math.max(b, w); } r[a] = prev ? Math.max(prev[a] * (k * st < L.crotch + 0.08 * H ? 1 : 0), b) : b; } R.set(k, r); prev = r; }
    const kLo = Math.min(...R.keys()), A0 = 0.8, B0 = 2.34 - 2 * Math.PI, lapF = Math.PI * 0.95, lapB = Math.PI * 0.45 - 2 * Math.PI,
      // (which way round the body each part of the cloth lies, from the front toward the body's left, 0 to 1 along it: the front's lap, round
      // the right side, the back's lap under it. At the armpit both laps are still folded before and behind the left arm; they open below it)
      angle = (f, y) => { const o = Math.max(0, Math.min(1, (yA - y) / (yA - waistY))), op = 0.12 + 0.88 * o * o * (3 - 2 * o), a = g1 / W, b = 1 - g2 / W; return f < a ? A0 + (lapF - A0) * op * (a - f) / a : f > b ? B0 + (lapB - B0) * op * (f - b) / (1 - b) : A0 + (B0 - A0) * (f - a) / (b - a); }, ring = (y, f) => { const r = R.get(Math.max(kLo, Math.min(kT, Math.round(y / st)))), an = angle(f, y), a = ((an / (2 * Math.PI)) % 1 + 1) % 1 * NP, i = Math.floor(a) % NP, rr = r[i] + (r[(i + 1) % NP] - r[i]) * (a - Math.floor(a)) + (0.012 + 0.035 * (1 - f)) * u; return [c[0] + rr * Math.sin(an), c[1] + rr * Math.cos(an)]; };
    // (the shoulder's line: from beside the neck out to its tip, the top of the body there)
    const nx = L.neckHalf + 0.022 * H, wx = 0.068 * H, cn = L.mid(L.neck), topAt = X => { let y = -Infinity, z = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - X) < 0.008 * H && P[i + 1] < L.neck + 0.03 * H && P[i + 1] > y) { y = P[i + 1]; z = P[i + 2]; } return [y, z]; }, line = [0, 1, 2, 3, 4].map(k => { const X = cn[0] + nx + wx * k / 4, q = topAt(X); return [X, q[0] + 0.010 * u, q[1]]; });
    const onLine = w => { const q = Math.max(0, Math.min(3.999, w * 4)), i = Math.floor(q), e = q - i; return [0, 1, 2].map(k => line[i][k] + (line[i + 1][k] - line[i][k]) * e); };
    const fM = (g1 + W - g2) / 2 / W, place = (p, x, y) => { const f = x / W, d = -y, front = f < fM ? 1 : -1, e = front > 0 ? x : W - x, G = front > 0 ? g1 : g2, up = e <= G ? 1 : Math.max(0, 1 - (e - G) / (0.46 * free)), s = up * up * (3 - 2 * up);
      // (the shoulder's point this part of the cloth hangs from: gathered in small folds from the shoulder's tip in toward the neck)
      const S = onLine(1 - Math.max(0, Math.min(1, e / G))), top = yA + (S[1] - yA) * s, Y = top - d; if (e <= G && d < 1e-9) return [S[0], S[1] + 0.001 * u * (front > 0 ? 11 : 3) + 0.003 * u * Math.sin(e / (0.012 * u)), S[2] + front * 0.006 * u];
      // (the gathered cloth is laid in pleats from the start, standing out from the body, shallow at the pin and gone at the waist; put on
      // flat it crumpled into itself, and folds passed through each other at the shoulder; break togapleat)
      const pl = e <= G && BRK !== "togapleat" ? Math.min(1, e / (0.04 * u), (G - e) / (0.04 * u)) * (front > 0 ? 0.018 : 0.006) * u * (1 - Math.cos(2 * Math.PI * e / (0.09 * u))) * Math.min(1, 0.25 + d / (0.10 * u)) * Math.max(0, Math.min(1, (Y - waistY) / (yS - waistY) * 2)) : 0;
      if (Y <= yA) { const q = ring(Y, f), an = angle(f, Y); return [q[0] + pl * Math.sin(an), Y, q[1] + pl * Math.cos(an)]; }
      const w = (Y - yA) / (S[1] - yA), q = ring(yA, f), out = 0.035 * u * Math.sin(Math.PI * Math.sqrt(w)); return [q[0] + (S[0] - q[0]) * w, Y, q[1] + (S[2] - q[1]) * w * w + front * (out + pl)]; };
    // (over a tunic its folds lie closer at the waist: two loose layers stood out past the belt at the side; break togasnug)
    return { parts: one, place, waistY, rings: BRK !== "togaopen" ? [{ y: [waistY - 0.03 * u, waistY + 0.015 * u], by: 0.005, fold: under && under.length && BRK !== "togasnug" ? 0.012 : 0.03 }] : [], still: (p, x, y) => BRK !== "togapin" && y > -1e-9 && (x <= g1 + 1e-9 || x >= W - g2 - 1e-9), hemY: yS - tall, notes: ["one piece of cloth, " + (W / u).toFixed(2) + " by " + (tall / u).toFixed(2) + " m, with no seam"] };
  }
  // where cloth falling from the neck comes to lie: from a ring round the neck, straight lines down and out that ride over whatever
  // of the body is in the way, 2 cm clear of it. Returns (angle from the front toward the body's right, cloth down from the ring)
  function fallOver(field, c, r0, y0, long, u) {
    const NA = 96, ds = 0.005 * u, nd = Math.ceil(long / ds) + 2, W = [], s = [0, 0, 0, 0];
    for (let a = 0; a < NA; a++) { const dx = -Math.sin(2 * Math.PI * a / NA), dz = Math.cos(2 * Math.PI * a / NA), l = []; let r = r0, y = y0; const clear = (R, Y) => !field.sample(c[0] + dx * R, Y, c[1] + dz * R, s) || s[0] > 0.02 * u; while (!clear(r, y) && r < r0 + 0.1 * u) r += 0.003 * u;
      for (let k = 0; k < nd; k++) { l.push([r, y]); let g = -1.05; while (g < 1.5 && !clear(r + ds * Math.cos(g), y + ds * Math.sin(g))) g += 0.1; r += ds * Math.cos(g); y += ds * Math.sin(g); } W.push(l); }
    return (ang, d) => { const fa = ((ang / (2 * Math.PI)) % 1 + 1) % 1 * NA, a0 = Math.floor(fa) % NA, fd = Math.max(0, Math.min(nd - 1.001, d / ds)), k = Math.floor(fd), at = a => { const p = W[a][k], q = W[a][k + 1], t = fd - k; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }, A = at(a0), B = at((a0 + 1) % NA), t = fa - Math.floor(fa), r = A[0] + (B[0] - A[0]) * t;
      return [c[0] - Math.sin(ang) * r, A[1] + (B[1] - A[1]) * t, c[1] + Math.cos(ang) * r]; };
  }
  // a sash: a strip of cloth wound round the waist over everything already on, its ends lapped at the front (t.wide: its width in
  // metres). Cut from the wrap skirt's own cloth: the same rectangle's waist edge, a strip of it
  // (the ring round the trunk alone, no further out than 5 cm from his own waist: wide sleeves hanging beside the hips are cloth too,
  // and were belted in with it; the solver tightens to the same ring, at the bare body's own waist height; break sashreach)
  // (the same reach further before and behind the trunk, where no sleeve hangs: see wornOver)
  function foreAndAft(ring, L) {
    if (BRK === "sashback") return ring; const c = [0, 1].map(k => ring.reduce((a, q) => a + q[k], 0) / ring.length), w = 0.07 * L.H, far = 0.06 * L.H;
    return ring.map(q => { const k = Math.max(0, Math.min(1, (1.35 * w - Math.abs(q[0] - c[0])) / (0.35 * w))); return [q[0], q[1] + Math.sign(q[1] - c[1]) * far * k]; });
  }
  function sashSheet(pf, L, field, u, t) {
    const w = (t.wide || 0.05) * u, bareF = field.bare && BRK !== "sashreach" ? Object.assign(Object.create(field), { D: field.bare }) : null, y0 = waistAt(bareF || field, L, u) - 0.5 * w, g = 0.0065 * u, bare = bareF ? sectionAt(bareF, y0 + 0.5 * w, { grid: g, near: -1 }) : null, section = { grid: g, near: BRK === "sashreach" ? 0.02 * u : -1, within: bare ? foreAndAft(inflate(bare, 0.05 * u).pts, L) : null }, ring = beltRing(field, y0, y0 + w, section), fineRing = R => R.flatMap((p, i) => { const q = R[(i + 1) % R.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (0.002 * u))); return Array.from({ length: n }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); }), rows = ring.rows.map(r => fineRing(inflate(r, 0.005 * u).pts)), girth = Math.max(...rows.map(perim)), W = girth * 1.2, c = L.mid(L.crotch);
    // the sash lies on the cloth all the way round and only where its ends lap does the outer one stand off the inner (break laproom:
    // room for the lap is left the whole way round, and the sash stands off like a hoop)
    const lap = x => (BRK === "laproom" ? 0.018 : 0.012 * Math.max(0, Math.min(1, (x - 0.75 * girth) / (0.25 * girth)))) * u;
    // (each height's own ring, from the front, slightly to the body's left, round by the back; by share of its length)
    const start = rows.map(R => { let i0 = 0, b = Infinity; R.forEach((q, i) => { const e = Math.abs(Math.atan2(q[0] - c[0], q[1] - c[1]) - 0.35); if (e < b) { b = e; i0 = i; } }); return i0; }), len = rows.map(perim);
    const at = (k, f) => { const R = rows[k]; let i = start[k], d = ((f % 1) + 1) % 1 * len[k]; for (;;) { const p = R[i], q = R[(i + 1) % R.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d <= l + 1e-9) return [p[0] + (q[0] - p[0]) * d / (l || 1), p[1] + (q[1] - p[1]) * d / (l || 1)]; d -= l; i = (i + 1) % R.length; } };
    const place = (p, x, y) => { const q = at(Math.max(0, Math.min(rows.length - 1, Math.round((y - ring.y0) / 0.005))), (x - W) / girth), o = 0.001 * u + lap(x), dx = q[0] - c[0], dz = q[1] - c[1], l = Math.hypot(dx, dz) || 1; return [q[0] + dx / l * o, y, q[1] + dz / l * o]; };
    // (turn: the cloth's outer side faces out; the sash and the cape were inside out until 22 Dec 2026, dark on the page and
    // not drawn at all by a game that shows one side; break insideout)
    return { parts: [{ turn: BRK === "insideout" ? 1 : -1, edges: [{ pts: [[0, y0 + w], [W, y0 + w]], kind: "waist" }, { pts: [[W, y0 + w], [W, y0]], kind: "edge", corner: "waist" }, { pts: [[W, y0], [0, y0]], kind: "hem" }, { pts: [[0, y0], [0, y0 + w]], kind: "edge", corner: "hem" }] }], place, rings: [{ y: [y0 - 0.01 * u, y0 + w + 0.01 * u], by: 0.005, fold: 0.006, lap, section }], hold: "waist", mesh: 0.012, tight: true, hemY: y0, notes: [] };
  }
  // a cape: the drawn half circle opened out flat round the neck and let fall on the shoulders, its two front corners pinned at the throat
  function capeSheet(pf, L, field, u, t, P) {
    const B = pf.body, mm = u / 1000, q = pf.pattern.parts[0], rn = Math.abs(q.outline[q.corners.neckR][0]), rh = Math.abs(q.outline[q.corners.hemR][0]), sH = (shoulderTop(L, P, u) - L.ly) / ((B.hpsToWaistBack + B.waistToFloor) * mm), notes = [];
    const r0 = Math.max(rn * sH * mm, 2 * L.neckHalf + 0.02 * u) * (t.neck || 1), r1 = r0 + (rh - rn) * sH * mm * (t.long || 1), arc = (r, a, b) => Array.from({ length: 41 }, (_, k) => { const g = a + (b - a) * k / 40; return [r * Math.cos(g), r * Math.sin(g)]; }), c = L.mid(L.neck), y0 = shoulderTop(L, P, u) + 0.05 * u;
    const parts = [{ turn: BRK === "insideout" ? 1 : -1, edges: [{ pts: arc(r1, 0, Math.PI), kind: "hem", corner: "hem" }, { pts: [[-r1, 0], [-r0, 0]], kind: "edge", corner: "hem" }, { pts: arc(r0, Math.PI, 0), kind: "neck", corner: "pinA" }, { pts: [[r0, 0], [r1, 0]], kind: "edge", corner: "pinB" }] }];
    const over = fallOver(field, c, L.neckHalf + 0.012 * u, y0, r1 - r0, u), place = (p, x, y) => { const g = Math.atan2(y, x), t = Math.max(0, Math.min(1, g / Math.PI)); return over(0.03 + t * (2 * Math.PI - 0.06), Math.hypot(x, y) - r0); };
    return { parts, place, rings: [], pin: ["pinA", "pinB"], hemY: y0 - (r1 - r0), notes };
  }
  // a hood with its short cape: two drawn halves sewn up the back and over the head, and below the chin in front; the hood is put
  // round the head as a dome, the cape falls from the neck as a cape's
  // the chin's height: down the middle of the face, where the front falls back to the neck fastest
  function chinOf(P, L) { const H = L.H, front = y => { let z = -Infinity; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.005 * H && Math.abs(P[i] - c[0]) < 0.008 * H) z = Math.max(z, P[i + 2]); return z; }, c = L.mid(L.neck); let b = 0, r = L.neck; for (let y = L.hy - 0.08 * H; y > L.neck - 0.02 * H; y -= 0.004 * H) { const d = front(y) - front(y - 0.008 * H); if (isFinite(d) && d > b) { b = d; r = y; } } return r; }
  function hoodSheet(pf, L, field, u, t, P) {
    const B = pf.body, mm = u / 1000, prt = nm => pf.pattern.parts.find(q => q.name === nm), y0 = shoulderTop(L, P, u) + 0.03 * u, sH = (y0 - L.ly) / ((B.hpsToWaistBack + B.waistToFloor) * mm), c = L.mid(L.neck), hd = Math.max(...prt("hood_right").outline.map(z => z[1]).filter((_, i) => i === prt("hood_right").corners.backNeck)) * mm;
    // (the hood's height by the head it goes over: drawn a third taller than the way from the neck to the crown asks, its spare cloth
    // stood up round the neck and pulled a child's cape up under the hood; half as much again as that way; break hoodhead)
    const sc = sH * mm, kh = BRK === "hoodhead" ? 1 : Math.min(1, 1.5 * (L.hy - y0) / (hd * sH)), yh = y => (y < hd / mm ? y * kh : hd / mm * kh + y - hd / mm) * sc;
    let zl = Infinity, zh = -Infinity, xh = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > L.neck + 0.04 * L.H) { zl = Math.min(zl, P[i + 2]); zh = Math.max(zh, P[i + 2]); xh = Math.max(xh, Math.abs(P[i] - c[0])); }
    const outl = [["hood_right", 1], ["hood_left", -1]].map(([nm, sg]) => { const q = prt(nm), n = q.outline.length, C = k => q.corners[k], x0 = q.outline[C("topF")][0], go = (a, b, dir) => { const o = []; for (let i = C(a); ; i = (i + dir + n) % n) { const z = q.outline[i]; o.push([(z[0] - x0) * sg * sc, yh(z[1])]); if (i === C(b)) break; } return o; }, dir = sg;
      const e = [{ pts: go("topF", "backNeck", dir), kind: "top", sew: "top", flip: true }, { pts: go("backNeck", "capeB", dir), kind: "", sew: "cb", flip: true }, { pts: go("capeB", "capeF", dir), kind: "hem", corner: "hem" }, { pts: go("capeF", "chinF", dir), kind: "", sew: "cf", corner: "hem", flip: true }, { pts: go("chinF", "topF", dir), kind: "face", corner: "face" }]; return { side: sg, turn: sg, edges: e.map(q2 => Object.assign(q2, { pts: q2.pts.map(z => [z[0], -z[1]]) })) }; });
    // the opening runs down to under this body's own chin: drawn, it ends at the neck seam, and that hangs at the mouth, so the chin
    // came through the cloth. The front seam is sewn only from there down (break hoodchin)
    const chinY = chinOf(P, L), dn = y0 - chinY + 0.012 * u; if (dn > 0 && BRK !== "hoodchin") for (const o of outl) { const s = o.edges[3], f = o.edges[4], a = s.pts[s.pts.length - 1], cut = a[1] - dn; let k = s.pts.length - 1; while (k > 0 && s.pts[k - 1][1] > cut) k--; if (!k) continue; const p = s.pts[k - 1], q = s.pts[k], w = (cut - p[1]) / (q[1] - p[1]), at = [p[0] + (q[0] - p[0]) * w, cut]; f.pts = [at, ...s.pts.slice(k), ...f.pts.slice(1)]; s.pts = [...s.pts.slice(0, k), at]; }
    const E = outl[0].edges, xAt = (l, y) => { for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]); } return Math.abs(l[0][1] - y) < Math.abs(l[l.length - 1][1] - y) ? l[0][0] : l[l.length - 1][0]; };
    const yn = E[1].pts[0][1], yt = L.hy + 0.008 * u, back = E[0].pts, topEnd = back.slice().reverse().find(q => q[1] > -1e-9), low = Math.max(...E[2].pts.map(q => yn - q[1])), r0 = Math.max(L.neckHalf + 0.01 * u, 2 * (E[1].pts[0][0] - E[4].pts[0][0]) / (2 * Math.PI)), over = fallOver(field, c, r0, y0, low, u), D = (zh - zl) / 2 + 0.03 * u, cz = (zh + zl) / 2, Wd = xh + 0.025 * u;
    // (the seam over the head is held a centimetre off the crown all the way to the forehead: held level, its front stood out over the brow as a spike; break hoodspike)
    const crown = z => { let b = -Infinity; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - c[0]) < 0.02 * u && Math.abs(P[i + 2] - z) < 0.008 * u) b = Math.max(b, P[i + 1]); return b; }, falls = new Map(), fall = z => { if (BRK === "hoodspike" || z < cz) return 0; const k = Math.round(z / (0.004 * u)); if (!falls.has(k)) falls.set(k, Math.max(0, Math.min(0.05 * u, yt + 0.002 * u - crown(k * 0.004 * u)))); return falls.get(k); };
    const place = (p, x, y) => { const sg = p ? 1 : -1; let f, X, Y, Z; if (y < yn) { const a = xAt(E[3].pts, y), b = xAt(E[1].pts, y); f = Math.max(0, Math.min(1, (x - a) / ((b - a) || 1))); const q = over(f * Math.PI, yn - y); X = Math.abs(q[0] - c[0]); return [c[0] + sg * X, q[1], q[2]]; }
      const v = Math.min(1, y / yn), b = y > -1e-9 ? topEnd[0] : Math.max(topEnd[0] * 0.3, xAt(back.slice(back.indexOf(topEnd)), y)); f = Math.max(0, Math.min(1, x / b)); const open = 1.0 * Math.min(1, (1 - v) / 0.3) + 0.09 * Math.max(0, 1 - v / 0.12), ph = open + (Math.PI - open) * f, m = Math.min(1, Math.max(0, v - 0.55) / 0.45), dome = Math.sqrt(1 - (1 - Math.min(1, v / 0.35)) ** 2), rx = (Wd + (r0 - Wd) * m) * dome, rz = D + (r0 - D) * m, zc = cz + (c[1] - cz) * m;
      const zz = zc + rz * Math.cos(ph); return [c[0] + sg * rx * Math.sin(ph), yt + (y0 - yt) * v - 0.05 * u * f * f * (1 - v) - fall(zz) * Math.max(0, 1 - v / 0.3), zz]; };
    return { parts: outl, place, rings: [], still: (p, x, y) => y > -0.002 * u && x < 0.75 * topEnd[0], hemY: y0 - low, notes: [] };
  }
  // the neckline of the clothes already on: the open edge of theirs round the neck, as a closed line of points; null when there is none
  function necklineOf(under, L, u) {
    const c = L.mid(L.neck); let best = null;
    for (const q of under || []) { const id = new Map(), W = [], X = [], n = q.x.length / 3; for (let i = 0; i < n; i++) { const p = [q.x[i * 3], q.x[i * 3 + 1], q.x[i * 3 + 2]], k = p.map(v => Math.round(v / (2e-4 * u))).join(); if (!id.has(k)) { id.set(k, X.length); X.push(p); } W.push(id.get(k)); }
      const e = new Map(), N = X.length, nx = new Map(), seen = new Set(), add = (a, b) => { if (!nx.has(a)) nx.set(a, []); nx.get(a).push(b); }; for (let t = 0; t < q.T.length; t += 3) for (let k = 0; k < 3; k++) { const a = W[q.T[t + k]], b = W[q.T[t + (k + 1) % 3]], key = Math.min(a, b) * N + Math.max(a, b); e.set(key, (e.get(key) || 0) + 1); }
      for (const [key, v] of e) if (v === 1) { const a = Math.floor(key / N), b = key % N; add(a, b); add(b, a); }
      for (const a of nx.keys()) { if (seen.has(a)) continue; const l = [a]; seen.add(a); for (let z = a; ;) { const w = nx.get(z).find(v => !seen.has(v)); if (w === undefined) break; seen.add(w); l.push(w); z = w; } const P = l.map(i => X[i]), y = P.reduce((s, p) => s + p[1], 0) / P.length, x0 = Math.min(...P.map(p => p[0])), x1 = Math.max(...P.map(p => p[0])); if (l.length > 8 && x0 < c[0] && x1 > c[0] && y > L.armpit && (!best || y > best.y)) best = { y, P }; } }
    return best && best.P;
  }
  // the fitted hood of a hoodie, sewn onto a coat: two drawn sides and the strip that runs between them from the forehead over the crown
  // to the nape. Its lower edge is held on the coat's own neckline (the sides cut wider toward it when the neckline is longer than
  // drawn; break neckfit); on bare skin, round the foot of the neck. The face edge is open down to the throat
  function fittedHoodSheet(pf, L, field, u, t, P, under) {
    const B = pf.body, mm = u / 1000, c = L.mid(L.neck), sd = pf.pattern.parts.find(q => /Side/.test(q.name)), st = pf.pattern.parts.find(q => /Center/.test(q.name)), O = sd.outline, C = sd.corners, hw = Math.max(...st.outline.map(q => q[1])) / 2, yt = L.hy + 0.012 * u, d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // the line the lower edge is held on, from the nape forward on each side, by the share of its length
    let ring = necklineOf(under, L, u); const own = !ring; if (own) { const y0 = shoulderTop(L, P, u) + 0.01 * u, r0 = L.neckHalf + 0.015 * u; ring = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * 2 * Math.PI; return [c[0] + r0 * Math.sin(a), y0 - 0.02 * u * Math.cos(a), c[1] + r0 * Math.cos(a)]; }); }
    { let A = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; A += (a[2] - c[1]) * (b[0] - c[0]) - (b[2] - c[1]) * (a[0] - c[0]); } if (A < 0) ring.reverse(); }   // (round from the front toward +x)
    const mid = f => { let b = 0; for (let i = 0; i < ring.length; i++) if (f * (ring[i][2] - c[1]) - 3 * Math.abs(ring[i][0] - c[0]) > f * (ring[b][2] - c[1]) - 3 * Math.abs(ring[b][0] - c[0])) b = i; return b; }, ib = mid(-1), iF = mid(1), walk = dir => { const o = [ring[ib]]; for (let i = ib; i !== iF; ) { i = (i + dir + ring.length) % ring.length; o.push(ring[i]); } const s = [0]; for (let i = 1; i < o.length; i++) s.push(s[i - 1] + d3(o[i], o[i - 1])); return { o, s, len: s[s.length - 1] }; }, side = { "1": walk(-1), "-1": walk(1) };
    const on = (sg, f) => { const w = side[sg], a = Math.max(0, Math.min(1, f)) * w.len; let i = 1; while (i < w.o.length - 1 && w.s[i] < a) i++; const k = (a - w.s[i - 1]) / ((w.s[i] - w.s[i - 1]) || 1), p = w.o[i - 1].map((v, q) => v + (w.o[i][q] - v) * k), g = Math.hypot(p[0] - c[0], p[2] - c[1]) || 1; return own ? p : [p[0], p[1] - 0.002 * u, p[2]]; };   // (the hood's edge on the coat's, as sewn)
    let zl = Infinity, zh = -Infinity, xh = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > L.neck + 0.04 * L.H) { zl = Math.min(zl, P[i + 2]); zh = Math.max(zh, P[i + 2]); xh = Math.max(xh, Math.abs(P[i] - c[0])); }
    // sized by the body it is graded from, and by the way from the nape to the crown where that asks more or less
    const nb = O[C.neckEdge], sH = (shoulderTop(L, P, u) - L.ly) / ((B.hpsToWaistBack + B.waistToFloor) * mm), s = mm * Math.max(0.9 * sH, Math.min(1.45 * sH, 1.09 * (yt + 0.01 * u - ring[ib][1]) / (nb[1] * mm))), cut = (a, b) => { const o = []; for (let i = a; ; i = (i + 1) % O.length) { o.push(O[i]); if (i === b) return o; } }, rim = cut(C.hoodRim, C.neckEdge), foot = cut(C.neckEdge, C.frontEdge), face = cut(C.frontEdge, C.hoodRim);
    const back = rim.slice(C.hoodTop - C.hoodRim), xb = y => { for (let i = 1; i < back.length; i++) if (y <= back[i][1]) return back[i - 1][0] + (back[i][0] - back[i - 1][0]) * (y - back[i - 1][1]) / ((back[i][1] - back[i - 1][1]) || 1); return nb[0]; }, ln = l => { let a = 0; for (let i = 1; i < l.length; i++) a += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return a; };
    const half = (side[1].len + side[-1].len) / 2 / s, kx = BRK === "neckfit" ? 1 : Math.max(0.85, Math.min(1.7, (half - hw) / ln(foot))), wide = ([x, y]) => { const w = Math.max(0, Math.min(1, (y - 0.35 * nb[1]) / (0.65 * nb[1]))), b = xb(y); return [b + (x - b) * (1 + (kx - 1) * w * w * (3 - 2 * w)), y]; }, foot2 = foot.map(wide), face2 = face.map(wide), low = Math.max(...foot2.map(q => q[1]));
    const xt = Math.max(...foot2.map(q => q[0])) + hw + 30, len = Math.max(...st.outline.map(q => q[0])), pt = (sg, l) => l.map(q => [sg * q[0] * s, -q[1] * s]);
    // the two front edges are joined from the throat up to under the chin, as its toggles would, and open round the face from there (break hoodopen)
    let up = BRK === "hoodopen" ? 0 : Math.max(0, chinOf(P, L) + 0.012 * u - ring[iF][1]) / s, ki = 1; while (ki < face2.length - 2 && up > Math.hypot(face2[ki][0] - face2[ki - 1][0], face2[ki][1] - face2[ki - 1][1])) { up -= Math.hypot(face2[ki][0] - face2[ki - 1][0], face2[ki][1] - face2[ki - 1][1]); ki++; }
    const closed = face2.slice(0, ki + 1), open = face2.slice(ki), joined = BRK !== "hoodopen" && closed.length > 1;
    const parts = [1, -1].map(sg => ({ side: sg, turn: -1, edges: [{ pts: pt(sg, rim), kind: "top", sew: "strip" + sg, corner: "face" }, { pts: pt(sg, foot2), kind: "sewn" }].concat(joined ? [{ pts: pt(sg, closed), kind: "", sew: "front", flip: true, corner: "sewn" }, { pts: pt(sg, open), kind: "face" }] : [{ pts: pt(sg, face2), kind: "face", corner: "sewn" }]) }));
    parts.push({ side: 1, turn: -1, edges: [{ pts: [[(xt - hw) * s, 0], [(xt - hw) * s, -len * s]], kind: "top", sew: "strip-1", flip: true, corner: "face" }, { pts: [[(xt - hw) * s, -len * s], [(xt + hw) * s, -len * s]], kind: "sewn" }, { pts: [[(xt + hw) * s, -len * s], [(xt + hw) * s, 0]], kind: "top", sew: "strip1", corner: "sewn" }, { pts: [[(xt + hw) * s, 0], [(xt - hw) * s, 0]], kind: "face" }] });
    const rl = ln(rim), alongRim = a => { a *= rl; for (let i = 1; i < rim.length; i++) { const d = Math.hypot(rim[i][0] - rim[i - 1][0], rim[i][1] - rim[i - 1][1]); if (a <= d || i === rim.length - 1) return [rim[i - 1][0] + (rim[i][0] - rim[i - 1][0]) * a / d, rim[i - 1][1] + (rim[i][1] - rim[i - 1][1]) * a / d]; a -= d; } }, near = (x, y) => { let b = Infinity; for (const q of rim) b = Math.min(b, Math.hypot(q[0] - x, q[1] - y)); return b; }, xl = Math.min(...rim.map(q => q[0])), Wd = xh + 0.025 * u, ss = v => (v = Math.max(0, Math.min(1, v)), v * v * (3 - 2 * v)), mix = (a, b, w) => a.map((v, i) => v + (b[i] - v) * w);
    const box = (sg, X, x, y) => [c[0] + sg * X, yt + 0.015 * u - y * s, zl - 0.02 * u + (x - xl) * s], fl = ln(foot2);
    // (the front of the strip is set on the brow, a centimetre and a half off the skin, as a hand would pull it to)
    const by = L.hy - 0.035 * L.H; let bz = -Infinity; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - by) < 0.006 * L.H && Math.abs(P[i] - c[0]) < 0.02 * u) bz = Math.max(bz, P[i + 2]);
    const place = (p, X, Y) => { const y = -Y / s; if (p === 2 && y < 1) return [c[0] + (X / s - xt) * s, by, bz + 0.015 * u]; if (p === 2) { const a = X / s - xt, f = y / len, q = alongRim(f), sg = a < 0 ? -1 : 1; return mix(box(sg, Math.abs(a) * s, q[0], q[1]), on(sg, Math.abs(a) / half), ss((f - 0.75) / 0.25)); }
      const sg = p ? -1 : 1, x = sg * X / s, b = xb(y), g = Math.max(0, (x - b)) / (fl * (0.6 + 0.4 * Math.min(1, y / low))), Xs = hw * s + (Wd - hw * s) * ss(near(x, y) / 60), yn = nb[1] + (low - nb[1]) * Math.min(1, g); return mix(box(sg, Xs, x, y), on(sg, (hw + Math.min(1, g) * fl) / half), y >= yn - 1 ? 1 : ss((y / yn - 0.55) / 0.45)); };
    return { parts, place, rings: [], hold: null, fix: "sewn", still: (p, X, Y) => p === 2 && -Y / s < 1, hemY: Math.min(...ring.map(q => q[1])), notes: [own ? "set round the foot of the neck" : "its lower edge on the neckline it is sewn to"] };
  }
  // a gored cap (the crown of FreeSewing's deerstalker, without its peaks and flaps): six drawn gores sewn side to side, taken in or let
  // out to the head at the brow (break capfit), its lower edge held there (break capbrow: down on the eyes). t.high: how much taller it stands than drawn
  function capSheet(pf, L, field, u, t, P) {
    const q = pf.pattern.parts.find(z => /crown/.test(z.name)), O = q.outline, C = q.corners, wd = Math.max(...O.map(z => z[1])) - Math.min(...O.map(z => z[1])), tall = Math.max(...O.map(z => z[0])), hi = Math.max(1, t.high || 1);
    // (its edge lies on the forehead, clear of the brows, by the head's own height, crown to chin, and runs a little lower behind; break capbrow)
    const head = L.hy - chinOf(P, L), low = BRK === "capbrow", y0 = low ? L.hy - 0.060 * L.H : L.hy - 0.385 * head, lean = low ? 0 : 0.06 * head;
    const sec = sectionAt(field, y0, { grid: 0.0065 * u, near: 0.15 * u }), c = [0, 1].map(k => sec.reduce((s, p) => s + p[k], 0) / sec.length), rad = a => { const dx = Math.sin(a), dz = Math.cos(a); let b = 0; for (let i = 0; i < sec.length; i++) { const p = sec[i], q2 = sec[(i + 1) % sec.length], ax = p[0] - c[0], az = p[1] - c[1], ex = q2[0] - p[0], ez = q2[1] - p[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const w = (ax * ez - az * ex) / den, v = (ax * dz - az * dx) / den; if (w > 0 && v > -1e-6 && v < 1 + 1e-6) b = Math.max(b, w); } return b + 0.009 * u; };
    let girth = 0; for (let k = 0; k < 72; k++) { const a = k * Math.PI / 36, b = a + Math.PI / 36; girth += Math.hypot(rad(b) * Math.sin(b) - rad(a) * Math.sin(a), rad(b) * Math.cos(b) - rad(a) * Math.cos(a)); }
    const sx = BRK === "capfit" ? u / 1000 : girth / (6 * wd), av = girth / (2 * Math.PI), up0 = L.hy + 0.006 * u - y0, sy = BRK === "capfit" ? sx * hi : hi * 1.03 * Math.PI / 2 * Math.sqrt((av * av + up0 * up0) / 2) / tall, n = O.length, cut = (a, b) => { const o = []; for (let i = C[a]; ; i = (i + 1) % n) { o.push(O[i]); if (i === C[b]) return o; } }, tip = O.reduce((b, z, i) => z[0] > O[b][0] ? i : b, 0), ed = (from, to) => { const o = []; for (let i = from; ; i = (i + 1) % n) { o.push(O[i]); if (i === to) return o; } }, base = [O.reduce((b, z, i) => z[0] < 1 && z[1] > O[b][1] ? i : b, 0), O.reduce((b, z, i) => z[0] < 1 && z[1] < O[b][1] ? i : b, 0)];
    const gap = wd * sx * 1.1, parts = Array.from({ length: 6 }, (_, k) => { const at = l => l.map(z => [k * gap + z[1] * sx, z[0] * sy]), up = ed(base[0], tip), down = ed(tip, base[1]); return { side: 1, turn: 1, edges: [{ pts: at(up), kind: "top", sew: "g" + k, corner: "sewn" }, { pts: at(down), kind: "top", sew: "g" + ((k + 5) % 6) }, { pts: at([O[base[1]], O[base[0]]]), kind: "sewn" }] }; });
    const half = y => { let b = 0; for (let i = 0; i < n; i++) { const a = O[i], z = O[(i + 1) % n]; if ((a[0] - y) * (z[0] - y) <= 0 && a[0] !== z[0]) b = Math.max(b, Math.abs(a[1] + (y - a[0]) / (z[0] - a[0]) * (z[1] - a[1]))); } return b; };
    // (how high each row of the gores stands: the way up a gore, less what of it goes inward as the gores narrow)
    const N = 60, high = [0]; for (let k = 1; k <= N; k++) { const h0 = half(Math.min(tall - 0.5, Math.max(0.01, (k - 1) / N * tall))), h1 = half(Math.min(tall - 0.5, k / N * tall)), ds = tall * sy / N, dr = (h0 - h1) / (wd / 2) * av; high.push(high[k - 1] + Math.sqrt(Math.max(0.02 * ds * ds, ds * ds - dr * dr))); }
    const place = (p, x, y) => { const v = Math.max(0, Math.min(1, y / (tall * sy))), h = half(Math.min(tall - 0.5, Math.max(0.01, y / sy))) || 1, f = Math.max(-1, Math.min(1, (x - p * gap) / sx / h)), a = (p + f / 2) * Math.PI / 3, r = rad(a) * (h / (wd / 2)); return [c[0] + r * Math.sin(a), y0 + lean * Math.cos(a) * (1 - v) + high[Math.min(N, Math.floor(v * N))] + (high[Math.min(N, Math.floor(v * N) + 1)] - high[Math.min(N, Math.floor(v * N))]) * (v * N - Math.floor(v * N)), c[1] + r * Math.cos(a)]; };
    return { parts, place, rings: [], fix: "sewn", bendLen: 0.03, still: hi > 1 ? () => true : null, stiff: hi > 1,   // (a tall one is stiff felt, shaped on a block: it keeps the shape it is put in)
      hemY: y0 - lean, notes: ["let to the head's own girth, " + (100 * girth / u).toFixed(0) + " cm"] };
  }
  // An apron with a bib (22 Dec 2026, the crafter's in the culture dress plan): FreeSewing's Albert, its half front opened out on the
  // fold. The bib lies on the chest, the skirt goes round the hips to where it is drawn to, tied at the waist; its two straps are laid
  // on afterwards (TrimCore.apronStraps), as drawn, over the shoulders and crossed behind. t.hem: where it ends (share of height).
  // Breaks: apronbib (nothing holds the bib up)   apronsleeve (a wide sleeve that hangs against the waist counts as the waist: the tie's corner was sewn to it)
  function apronSheet(pf, L, field, u, t, P) {
    const B = pf.body, mm = u / 1000, H = L.H, q = pf.pattern.parts.find(z => /front/.test(z.name)), O = q.outline, C = q.corners, waistY = waistAt(field, L, u), yS = shoulderTop(L, P, u), sH = (yS - waistY) / (B.hpsToWaistBack * mm), yw = O[C.topRightBack][1], yt = O[C.topRightHem][1];
    // (sideways by the chest; its top hem and the side's are turned in, as sewn; the skirt to the hem asked for)
    const sW = (trunkGirth(L, L.armpit - 0.03 * H) || B.chest * mm) / (B.chest * mm), hemY = t.hem > 0 ? L.ly + t.hem * H : waistY - (O[C.bottomRightHem][1] - yw) * mm * sH, top = waistY + (yw - yt) * mm * sH, Y = y => y <= yw ? top - (y - yt) * mm * sH : waistY, wide = O[C.topRightBack][0] * mm * sW, xT = O[C.topRightHem][0] * mm * sW;
    const arm = []; for (let i = C.topRightBack; i <= C.topRightHem; i++) arm.push([O[i][0] * mm * sW, Y(O[i][1])]); const flip = l => l.map(z => [-z[0], z[1]]).reverse();
    const parts = [{ edges: [{ pts: [[-xT, top], [xT, top]], kind: "neck", corner: "bib" }, { pts: arm.slice().reverse(), kind: "armhole", corner: "bib" }, { pts: [[wide, waistY], [wide, hemY]], kind: "edge", corner: "tie" }, { pts: [[wide, hemY], [-wide, hemY]], kind: "hem" }, { pts: [[-wide, hemY], [-wide, waistY]], kind: "edge" }, { pts: flip(arm).reverse(), kind: "armhole", corner: "tie" }] }];
    // (each height's own outline of what is worn, as 180 radii from the trunk's middle and the way round to each, never narrower than those over it below the hips)
    const c = L.mid(L.crotch), NP = 180, st = 0.01 * u, yA = L.armpit - 0.03 * H, kT = Math.round(yA / st), kB = Math.floor(hemY / st) - 1, R = new Map(); let prev = null;
    // (a wide sleeve hangs against the waist and joins its outline: what is worn on the trunk stands 6 cm off the skin at most down to the waist, and flares below it)
    const trunkReach = y => { const g = y >= L.crotch && L.at(y), pts = g && g.ps.length ? hull2(g.ps[0].pts) : null; if (!pts || pts.length < 3) return null; const o = new Float64Array(NP), off = 0.06 * u + 0.7 * Math.max(0, waistY - y); for (let a = 0; a < NP; a++) { const dx = Math.sin(2 * Math.PI * a / NP), dz = Math.cos(2 * Math.PI * a / NP); let b = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], z = pts[(i + 1) % pts.length], ex = z[0] - p[0], ez = z[1] - p[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const w = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den, v = ((p[0] - c[0]) * dz - (p[1] - c[1]) * dx) / den; if (w > 0 && v >= -1e-9 && v <= 1 + 1e-9) b = Math.max(b, w); } o[a] = b ? b + off : Infinity; } return o; };
    for (let k = kT; k >= kB; k--) { const h = k * st >= L.crotch - 0.02 * H ? sectionAt(field, k * st, { grid: 0.0065 * u, near: 0.15 * u }) : null, r = new Float64Array(NP), cap = BRK === "apronsleeve" ? null : trunkReach(k * st); for (let a = 0; a < NP; a++) { const dx = Math.sin(2 * Math.PI * a / NP), dz = Math.cos(2 * Math.PI * a / NP); let b = 0; if (h) for (let i = 0; i < h.length; i++) { const p = h[i], z = h[(i + 1) % h.length], ex = z[0] - p[0], ez = z[1] - p[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const w = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den, v = ((p[0] - c[0]) * dz - (p[1] - c[1]) * dx) / den; if (w > 0 && v >= -1e-9 && v <= 1 + 1e-9) b = Math.max(b, w); } if (cap) b = Math.min(b, cap[a]); r[a] = prev && k * st < L.crotch + 0.08 * H ? Math.max(prev[a], b) : b; } prev = r; R.set(k, r); }
    const s = [0, 0, 0, 0], front = (x, y) => { let z = c[1]; for (let d = 0; d < 0.4 * u; d += 0.003 * u) if (field.sample(c[0] + x, y, c[1] + d, s) && s[0] < 0) z = c[1] + d; return z + 0.01 * u; };
    const place = (p, x, y) => { const r = R.get(Math.max(kB, Math.min(kT, Math.round(y / st)))), sg = Math.sign(x) || 1; if (y > yA) return [c[0] + x, y, front(x, y)]; const at = a => { const i = ((sg * a) % NP + NP) % NP, q = r[i] + 0.012 * u; return [c[0] + q * Math.sin(2 * Math.PI * i / NP), c[1] + q * Math.cos(2 * Math.PI * i / NP)]; };
      let go = Math.abs(x), A = at(0); for (let a = 1; a <= NP / 2; a++) { const Z = at(a), l = Math.hypot(Z[0] - A[0], Z[1] - A[1]); if (go <= l) { const f = go / (l || 1); return [A[0] + (Z[0] - A[0]) * f, y, A[1] + (Z[1] - A[1]) * f]; } go -= l; A = Z; } return [A[0] + sg * go, y, A[1]]; };
    return { parts, place, waistY, rings: [{ y: [waistY - 0.03 * u, waistY + 0.015 * u], by: 0.005, fold: 0.012 }], still: (p, x, y) => BRK !== "apronbib" && (y > top - 1e-6 * u || Math.abs(x) > wide - 1e-6 * u && y > waistY - 1e-6 * u), hemY, notes: [] };
  }
  // A long cloak (22 Dec 2026, the elder's in the culture dress plan): FreeSewing's Lunetius, the Roman lacerna, one wide piece
  // with a straight top edge and a round hem. The middle of the top edge goes round the neck and is pinned at the throat, the rest of
  // it hangs down in front as the cloak's two edges, open. t.hem: where the back ends (share of height). Break capepin
  function cloakSheet(pf, L, field, u, t, P) {
    const B = pf.body, mm = u / 1000, O = pf.pattern.parts[0].outline, W0 = Math.max(...O.map(q => q[0])), H0 = Math.max(...O.map(q => q[1])), c = L.mid(L.neck), y0 = shoulderTop(L, P, u) + 0.05 * u, r0 = L.neckHalf + 0.012 * u, nk = Math.PI * r0 + 0.02 * u, k0 = (shoulderTop(L, P, u) - L.ly) / ((B.hpsToWaistBack + B.waistToFloor) * mm) * mm;
    // (as long as the straight drop from the neck to the hem asked for and a little for the shoulders' slope; as wide as drawn for that body)
    let k1 = k0; const over = fallOver(field, c, r0, y0, H0 * k0 * 1.4, u); if (t.hem > 0) k1 = BRK === "cloaklong" ? k1 * 1.3 : 1.03 * (y0 - L.ly - t.hem * L.H) / H0;
    const half = []; for (let i = 0; i < O.length; i++) half.push([O[i][0] * k0, O[i][1] * k1]); const at = n => pf.pattern.parts[0].corners[n], hem = []; for (let i = at("topLeft"); i <= at("topLeft_m"); i++) hem.push(half[i]); const w = W0 * k0;
    const parts = [{ turn: 1, edges: [{ pts: hem, kind: "hem", corner: "hem" }, { pts: [[w, 0], [nk, 0]], kind: "edge", corner: "hem" }, { pts: [[nk, 0], [-nk, 0]], kind: "neck", corner: "pinB" }, { pts: [[-nk, 0], [-w, 0]], kind: "edge", corner: "pinA" }] }];
    // (how far a point is from the neck's part of the edge, and how far along the line at that distance: straight behind, a quarter turn round each pin)
    const place = (p, x, y) => { const e = Math.abs(x) - nk, d = e > 0 ? Math.hypot(e, y) : y, all = 2 * nk + Math.PI * d, a = e > 0 ? nk + d * Math.atan2(e, y) : Math.abs(x), f = 0.5 - Math.sign(x) * -a / all; return over(0.03 + f * (2 * Math.PI - 0.06), d); };
    return { parts, place, rings: [], pin: ["pinA", "pinB"], hemY: over(Math.PI, H0 * k1)[1], notes: [] };
  }
  const SHEETS = { apron: apronSheet, roman_cloak: cloakSheet, gored_cap: capSheet, sash: sashSheet, fitted_hood: fittedHoodSheet, hood_with_cape: hoodSheet, wrap_skirt: wrapSheet, wrap_mantle: togaSheet, shoulder_cape: capeSheet };
  function dressSheet(field, u, S, opts) {
    const D = opts.D; let M = sheetMesh(S.parts, (S.mesh || opts.h || 0.02) * u); const P = new Float32Array(M.n * 3), N = new Uint16Array(M.n); for (const [v, p, x, y] of M.at) { S.place(p, x, y).forEach((q, c) => { P[v * 3 + c] += q; }); N[v]++; } for (let i = 0; i < P.length; i++) P[i] /= N[(i / 3) | 0] || 1;
    const make = (P, M) => { const c = new D.Cloth({ P, tris: M.T }, { bend: 0.55, gap: 0.004 * u, friction: 0.4, damping: 0.02, iters: SOLVER.iters, selfRing: 1, selfTri: true }), rest = legRest(M); for (let e = 0; e < c.L.length; e++) { const l = rest(c.E[e * 2], c.E[e * 2 + 1]); if (l) c.L[e] = l; }
      c.setIsoBendCorners(M.FU, (S.bendLen || opts.bendLen || 0.012) * u, 9.8 * u); c.buckle = new Uint8Array(c.L.length).fill(Math.round(256 * (S.tight ? 0 : opts.buckle === undefined ? 0.8 : opts.buckle))); c.slack = c.buckle.slice(); return c; };
    const ofKind = (M, k) => { const o = []; for (let i = 0; i < M.n; i++) if (M.kind[i] === k || S.tight && k === S.hold) o.push(i); return o; }, pins = (S.pin || []).map(k => ofKind(M, k)[0]);   // (the first points keep their numbers when the mesh is split)
    let cl = make(P, M), held = S.hold && BRK !== "wraptie" ? ofKind(M, S.hold) : [], ys = held.map(i => cl.x[i * 3 + 1]); const s0 = new Float32Array(cl.L.length); for (let e = 0; e < s0.length; e++) { const a = cl.E[e * 2] * 3, b = cl.E[e * 2 + 1] * 3; s0[e] = Math.max(0.2, Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) / (cl.L[e] || 1e-9)); }
    // (a hood is set on the crown: the front of its top seam stays where it was put, as a hand holds it; break hoodset)
    const still = S.fix ? [...new Set(ofKind(M, S.fix).concat(BRK === "hoodset" || !S.still ? [] : M.at.filter(q => S.still(q[1], q[2], q[3])).map(q => q[0])))] : S.still && BRK !== "hoodset" ? [...new Set(M.at.filter(q => S.still(q[1], q[2], q[3])).map(q => q[0]))] : [], put = still.map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    const rings = BRK === "wraptie" ? [] : S.rings.map(r => ({ r, ring: beltRing(field, r.y[0], r.y[1], r.section || { grid: 0.0065 * u, near: (S.tight ? 0.02 : 0.15) * u }) })), g = -9.8 * u, sub = opts.substeps || SOLVER.substeps, frames = Math.round((opts.secs || 2.5) * 60), ff = Math.round((opts.fine || 0) * 60); let band = null;
    const foldRoom = () => { for (const { r } of rings) if (r.lap) { r.folds = new Float32Array(M.n); for (let i = 0; i < M.T.length; i++) r.folds[M.T[i]] = r.fold * u + r.lap(M.FU[i * 2]); } }; foldRoom();
    // (the two corners are one place, before each step and after it: pulled together only before, a heavy cloak ended 3 cm open)
    const pinned = () => { if (pins.length !== 2 || BRK === "capepin") return; const [a, b] = pins; for (let c = 0; c < 3; c++) { const m = (cl.x[a * 3 + c] + cl.x[b * 3 + c]) / 2; cl.x[a * 3 + c] = cl.x[b * 3 + c] = m; } };
    for (let f = 0; f < frames + ff; f++) {
      if (f === frames) { const sd = legSplit(M, cl.x); M = sd.mesh; foldRoom(); cl = make(sd.x, M); held = S.hold && BRK !== "wraptie" ? ofKind(M, S.hold) : []; ys = held.map(i => cl.x[i * 3 + 1]);
        if (S.fix) for (const i of S.stiff ? M.kind.keys() : ofKind(M, S.fix)) if (!still.includes(i)) { still.push(i); put.push([cl.x[i * 3], cl.x[i * 3 + 1], cl.x[i * 3 + 2]]); } }   // (the finer cloth's own points on a sewn edge too)
      const t = f / 60, k = Math.min(1, t / 0.5); if (f < frames) for (let e = 0; e < s0.length; e++) cl.size[e] = s0[e] + (1 - s0[e]) * k;
      if (rings.length && !S.tight && (f % 6 === 0 || f === frames)) band = beltBand(cl, ...rings[0].ring.band);
      // (a ring is drawn in once the cloth has settled a little; a sash is held to its own from the start: left to itself it grew by a
      // tenth in that third of a second, and drawn back in, its spare length curled its outer end under the inner one; break sashlate)
      for (let s = 0; s < sub; s++) { for (const { r, ring } of rings) { if (t <= 0.3 && !(r.lap && BRK !== "sashlate")) continue; cinchRing(cl, band, ring, S.tight ? r.by * u : Math.max(r.by * u, 0.05 * u * (1 - Math.max(0, t - 0.3))), r.folds || r.fold * u); for (let i = 0; i < cl.n; i++) if (!band || band.inBand[i]) for (let c = 0; c < 3; c++) cl.v[i * 3 + c] *= 0.7; }
        pinned();
        cl.step(1 / (60 * sub), { gravity: [0, g * k, 0], sdf: field, steps: 1, selfHit: s === (sub >> 1) || s === sub - 1 }); pinned(); held.forEach((i, q) => { cl.x[i * 3 + 1] = cl.prev[i * 3 + 1] = ys[q]; cl.v[i * 3 + 1] = 0; }); still.forEach((i, q) => { for (let c = 0; c < 3; c++) { cl.x[i * 3 + c] = cl.prev[i * 3 + c] = put[q][c]; cl.v[i * 3 + c] = 0; } }); }
      if (opts.progress && f % 3 === 0) opts.progress("hang", 0, f); }
    const fixed = S.fix ? ofKind(M, S.fix) : [], kept = fixed.map(i => [cl.x[i * 3], cl.x[i * 3 + 1], cl.x[i * 3 + 2]]);
    field.exactOut(cl.x, 0.003 * u); if (field.tipsOut) { for (let k = 0; k < 3 && field.tipsOut(cl.x, 0.003 * u, 0.012 * u); k++); field.exactOut(cl.x, 0.003 * u); }
    const seat = X => fixed.forEach((i, q) => { for (let c = 0; c < 3; c++) X[i * 3 + c] = kept[q][c]; }); seat(cl.x);   // (an edge sewn inside the coat's stays there)
    return { cloth: cl, mesh: M, band, seat, fixed, pinned: held.concat(pins, still) };
  }
  // the whole step for a garment with legs; what it gives back is makeGarment's, each panel with its own points (a seam's points
  // are one place in space on both), laid out fronts and backs side by side as packPanels takes them
  function makeLegs(inp) {
    const u = inp.u, D = inp.D, P = inp.body.P, F = wornOver(D, u, inp.body, inp.under, inp.pattern.garment === "sash" ? 0.06 * u : 0), L0 = bodyLandmarks(F, u, P), L = /hood|cap$/.test(inp.pattern.garment) ? (thickenThin(F, P, L0.neck + 0.03 * L0.H, u), L0) : L0, sheet = SHEETS[inp.pattern.garment], z = inp.pattern.sizes.length ? nearestSize(inp.pattern, L, P, u) : { id: null, label: "this body" }, fine = inp.fine === undefined ? 1 : inp.fine, say = inp.onStep || null, top = inp.finish ? 0.88 : 0.98, W = 150 * 2.25 + fine * 60 * 9;
    const one = { garment: inp.pattern.garment, pattern: z.pattern, body: z.body }, m = sheet ? sheet(one, L, F, u, inp.tailor || {}, P, inp.under) : legPatternM(one, L, F, u, Math.max(0, +(inp.fit || 0)));
    const r = (sheet ? (F, u, m, L, o) => dressSheet(F, u, m, o) : dressLegs)(F, u, m, L, Object.assign({ D, h: 0.02, fine, progress: say ? (a, b, f) => say(f < 150 ? "Hanging the garment" : "Hanging the garment at full detail", 0.02 + (top - 0.02) * (Math.min(f, 150) * 2.25 + Math.max(0, f - 150) * 9) / W) : null }, inp.extra || {}));
    if (say) say("Smoothing and measuring the new garment", top); const M = r.mesh, X = r.cloth.x; const crumpled = BRK !== "crumple" && !m.tight ? smoothCrumples(F, u, X, M.T).before : 0; if (r.seat) r.seat(X);
    const ears = !/hood|cap$/.test(inp.pattern.garment) ? 0 : clearHead(X, M.T, P, L.mid(L.neck), L.neck + 0.03 * L.H, u);
    const rest = legRest(M), pull = [], seen = new Set(); for (let t = 0; t < M.T.length; t += 3) for (let k = 0; k < 3; k++) { const a = M.T[t + k], b = M.T[t + (k + 1) % 3], key = Math.min(a, b) * M.n + Math.max(a, b); if (seen.has(key)) continue; seen.add(key); if (r.band && (r.band.inBand[a] || r.band.inBand[b])) continue; pull.push(Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]) / rest(a, b) - 1); } pull.sort((a, b) => a - b);
    const abs = pull.map(Math.abs).sort((a, b) => a - b), q95 = l => l[Math.floor(0.95 * (l.length - 1))], ys = []; for (let i = 0; i < M.n; i++) if (M.kind[i] === "hem") ys.push(X[i * 3 + 1]); ys.sort((a, b) => a - b);
    const own = new Map(), x = [], uv = [], side = [], kind = [], inBand = [], T = new Uint32Array(M.T.length); for (let i = 0; i < M.T.length; i++) { const v = M.T[i], p = M.tp[(i / 3) | 0], key = v * 16 + p; let o = own.get(key); if (o === undefined) { o = side.length; own.set(key, o); x.push(X[v * 3], X[v * 3 + 1], X[v * 3 + 2]); uv.push(M.FU[i * 2], M.FU[i * 2 + 1]); side.push(sheet ? m.parts[p].side || 1 : p < 2 ? 1 : -1); kind.push(M.kind[v]); inBand.push(r.band ? r.band.inBand[v] : 0); } T[i] = o; }
    const type = { family: sheet ? "sheet" : "trousers", guessed: "two", sure: true, shoulders: "two", belt: false, pattern: inp.pattern.garment, sizeFrom: z.id }, notes = ["drafted for the index's " + z.label.toLowerCase() + ", sized to this body"].concat(m.notes);
    return { x: new Float32Array(x), T, uv: new Float32Array(uv), side: new Int8Array(side), kind, inBand: new Uint8Array(inBand), belt: null, type,
      // (pins: where a wrap's tie, a sash, a cape's pin or a hood's crown is held, for the live cloth to hold it there too; the drawing's own
      // placing rules stay here, as they cannot be passed between the page and its worker; break sheetsend)
      pattern: sheet && BRK !== "sheetsend" ? { hemY: m.hemY, notes: m.notes, pins: (r.pinned || []).map(i => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]]) } : m, sewn: { x: new Float32Array(X), T: M.T, kind: M.kind },
      report: { fit: +(inp.fit || 0), shoulders: null, ears, crumpled, n: M.n, hem: ys[ys.length >> 1], cross: selfCrossings(X, M.T), inside: (/hood|cap$/.test(inp.pattern.garment) ? wornOver(D, u, inp.body, inp.under) : F).insideCount(r.fixed && r.fixed.length ? X.filter((_, i) => !r.fixed.includes((i / 3) | 0)) : X, 0.001 * u), strain95: q95(abs), pull95: q95(pull), strain95Out: q95(abs), strainUA95: 0, type, readNotes: notes } };
  }

  // MeshTailor's "New garment" step, the whole route in one call (the page, its worker and the checks all use this):
  // the cut garment is measured on the body it was cut from and thrown away, a new garment is cut from flat panels to
  // those numbers and hung on the body with its belt drawn in. inp: { D, u, body: {P, T}, cut: P, extras: [P..] (belts),
  // shoulders: "two" | "one" | null (the type saved with the cut; null reads it), fit: 0..1 toward form-fitting (saved
  // with the cut), fine: 1 (1 cm cloth) or 0 (2 cm, quick), from: {P, T} the body the cut was made on when it is not
  // this one (the pattern is then graded to this body, the whole pattern: heights by the body's marks, widths by girth) }
  // clothes already on (inp.under: [{ x, T }], from the skin out) are part of what the new garment is measured and hung over: the
  // body's distance grid is grown to their outside, plus 3 mm of cloth and air, so sizes, seams and every push outward keep
  // clear of them. The body's own marks (armpit, crotch, waist) stay the bare body's. Break underlayer: hung as if on bare skin
  // a sash pulled tight presses the cloth under it: points of a garment (x) that stand out through it are laid 2 mm inside it, straight
  // toward the middle of the trunk, by 15 mm at most. Returns how many (break sashpress)
  function pressUnder(x, sash, u) {
    if (BRK === "sashpress") return 0; const S = sash.x, T = sash.T, n = S.length / 3, c = [0, 0]; let y0 = Infinity, y1 = -Infinity, k = 0; for (let i = 0; i < n; i++) { c[0] += S[i * 3] / n; c[1] += S[i * 3 + 2] / n; y0 = Math.min(y0, S[i * 3 + 1]); y1 = Math.max(y1, S[i * 3 + 1]); }
    for (let i = 0; i < x.length; i += 3) { const py = x[i + 1]; if (py < y0 || py > y1) continue; const px = x[i] - c[0], pz = x[i + 2] - c[1], r = Math.hypot(px, pz), dx = px / r, dz = pz / r; let hit = Infinity;
      for (let t = 0; t < T.length; t += 3) { const v = [0, 1, 2].map(q => { const j = T[t + q] * 3, a = S[j] - c[0], b = S[j + 2] - c[1]; return [a * dz - b * dx, S[j + 1] - py, a * dx + b * dz]; }); const A = v[0][0] * (v[1][1] - v[2][1]) + v[1][0] * (v[2][1] - v[0][1]) + v[2][0] * (v[0][1] - v[1][1]); if (Math.abs(A) < 1e-14) continue;   // (where the level line out from the middle through the point meets the sash)
        const w0 = (v[1][0] * v[2][1] - v[2][0] * v[1][1]) / A, w1 = (v[2][0] * v[0][1] - v[0][0] * v[2][1]) / A, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue; const h = w0 * v[0][2] + w1 * v[1][2] + w2 * v[2][2]; if (h > 0 && h < hit) hit = h; }
      const to = hit - 0.002 * u; if (r <= to || r > hit + 0.015 * u) continue; x[i] = c[0] + dx * to; x[i + 2] = c[1] + dz * to; k++; }
    return k;
  }
  // a field of a centimetre does not see thin skin (an ear): lay the skin above height y0 that stands out of it in as a layer, so a
  // hood goes over it (break earthin)
  function thickenThin(F, P, y0, u) {
    if (BRK === "earthin") return F; const s = [0, 0, 0, 0], pts = []; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > y0 && F.sample(P[i], P[i + 1], P[i + 2], s) && s[0] > -0.001 * u) pts.push(P[i], P[i + 1], P[i + 2]);
    F.addLayer(pts, 0.004 * u, 0.006 * u); F.smoothLayers(0.7); for (let k = 0; k < F.D.length; k++) F.D[k] -= F.F[k]; F.clearLayers(); return F;
  }
  // and after hanging: where a point of the head (above height y0) still reaches the cloth over it, between the cloth's own points, those
  // three points are moved out from the middle of the head until the cloth passes 1 mm over it. Only where the cloth is short by less than
  // 1 cm, so an open face stays open. Returns how many points of skin were covered so (break earpress)
  function clearHead(X, T, P, c, y0, u) {
    if (BRK === "earpress") return 0; let todo = [], done = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > y0) todo.push(i);
    for (let it = 0; it < 12 && todo.length; it++) { const mv = new Map(), next = [];
      for (const i of todo) { const dx = P[i] - c[0], dz = P[i + 2] - c[1], py = P[i + 1], r = Math.hypot(dx, dz); if (r < 0.02 * u) continue; const ex = dx / r, ez = dz / r; let best = -1, at = null;
        for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3, ya = X[a + 1] - py, yb = X[b + 1] - py, yd = X[d + 1] - py; if ((ya > 0 && yb > 0 && yd > 0) || (ya < 0 && yb < 0 && yd < 0)) continue;
          const ha = (X[a] - c[0]) * ez - (X[a + 2] - c[1]) * ex, hb = (X[b] - c[0]) * ez - (X[b + 2] - c[1]) * ex, hd = (X[d] - c[0]) * ez - (X[d + 2] - c[1]) * ex, A = ha * (yb - yd) + hb * (yd - ya) + hd * (ya - yb); if (Math.abs(A) < 1e-14) continue;
          const w0 = (hb * yd - hd * yb) / A, w1 = (hd * ya - ha * yd) / A, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue; const far = w0 * ((X[a] - c[0]) * ex + (X[a + 2] - c[1]) * ez) + w1 * ((X[b] - c[0]) * ex + (X[b + 2] - c[1]) * ez) + w2 * ((X[d] - c[0]) * ex + (X[d + 2] - c[1]) * ez); if (far > best) { best = far; at = [a, b, d]; } }
        const m = r + 0.001 * u - best; if (best < 0 || m <= 0 || m > 0.01 * u) continue; next.push(i); if (!it) done++; for (const v of at) { const o = mv.get(v); if (!o || o[0] < m) mv.set(v, [m, ex, ez]); } }
      for (const [v, [m, ex, ez]] of mv) { X[v] += ex * m; X[v + 2] += ez * m; } todo = next; }
    return done;
  }
  // the same on the trunk (chest, belly, seat), for the few small points of skin that stand a millimetre or more out of the field:
  // they came through every shirt on the generated women. Laid in wide and soft, so the cloth passes over them smoothly (break skintips)
  function softTips(F, P, u) {
    if (BRK === "skintips") return F; const L = bodyLandmarks(F, u, P), c = L.mid(L.armpit), s = [0, 0, 0, 0], pts = []; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > L.crotch && P[i + 1] < L.neck && Math.abs(P[i] - c[0]) < 0.13 * L.H && F.sample(P[i], P[i + 1], P[i + 2], s) && s[0] > 0.001 * u) pts.push(P[i], P[i + 1], P[i + 2]);
    if (!pts.length) return F; F.addLayer(pts, 0.003 * u, 0.018 * u); F.smoothLayers(0.7); for (let k = 0; k < F.D.length; k++) F.D[k] -= F.F[k]; F.clearLayers(); return F;
  }
  function wornOver(D, u, body, under, reach) {   // (reach: cloth hanging further off the body than this is not under the new piece; a sash passes a wide sleeve by; break sashreach. Before and behind the trunk there is no sleeve: what hangs there is under the sash however far off it is; a child's toga hung over the belt at the back; break sashback)
    const F = softTips(new D.BodyField(body.P, body.T, 0.01 * u, 0.15 * u), body.P, u); if (!(under || []).length || BRK === "underlayer") return F;
    F.marks = bodyLandmarks(F, u, body.P); F.bare = F.D.slice();
    for (const q of under) { const pts = Array.from(q.x); for (let t = 0; t < q.T.length; t += 3) for (let k = 0; k < 3; k++) pts.push((q.x[q.T[t] * 3 + k] + q.x[q.T[t + 1] * 3 + k] + q.x[q.T[t + 2] * 3 + k]) / 3); const near = [], d = [0, 0, 0, 0]; if (reach && BRK !== "sashreach") for (let i = 0; i < pts.length; i += 3) if (F.sample(pts[i], pts[i + 1], pts[i + 2], d) && (d[0] < reach || BRK !== "sashback" && Math.abs(pts[i] - F.marks.mid(F.marks.armpit)[0]) < 0.07 * F.marks.H)) near.push(pts[i], pts[i + 1], pts[i + 2]); F.addLayer(reach && BRK !== "sashreach" ? near : pts, (reach ? -0.003 : 0.003) * u, (reach ? 0.006 : 0.012) * u); }
    F.smoothLayers(0.7); for (let k = 0; k < F.D.length; k++) F.D[k] -= F.F[k]; F.clearLayers(); return F;
  }
  function makeGarment(inp) {
    if (inp.pattern && (LEGS[inp.pattern.garment] || SHEETS[inp.pattern.garment])) return makeLegs(inp);
    if (inp.onStep) inp.onStep("Measuring the cut on the body", 0);
    const D = inp.D, u = inp.u, B = { P: inp.body.P, T: inp.body.T }; B.F = wornOver(D, u, B, inp.under);
    const ex = inp.extras || [], ro = { shoulders: inp.shoulders || null, covers: inp.covers || [], coverNames: inp.coverNames || [] };
    let own = null, rdRef = null; if (inp.from && BRK !== "clothegrade") {   // (break clothegrade: a reference cut read on the new body as it lies on its own)
    own = { P: inp.from.P, T: inp.from.T }; own.F = new D.BodyField(own.P, own.T, 0.01 * u, 0.15 * u); }
    // the type is the cut's, read on the body it was cut on and kept for every other body (read again on a new body, a
    // stooped elder's second shoulder can pass for bare: the man's tunic came out one-shoulder on a generated elder; break typecarry)
    // the family: told (inp.shoulders "skirt") or, with no type told, read by the crotch rule on the body the cut was made on
    // (break skirtroute: every cut is read as a tunic, and a skirt throws "neither shoulder is covered")
    const fam = inp.cut && !inp.pattern && !ro.shoulders ? readFamily(own ? own.F : B.F, u, own ? own.P : B.P, inp.cut) : null;
    const isSkirt = !inp.pattern && BRK !== "skirtroute" && (ro.shoulders === "skirt" || !!fam && fam.family === "skirt"), read = isSkirt ? readSkirt : readTunic; if (isSkirt) ro.shoulders = "skirt";
    if (inp.readOnly && fam && (fam.family === "trousers" || fam.family === "open")) return { read: true, type: { family: fam.family, shoulders: null, sure: true }, notes: [], belt: null, covers: null, family: fam };
    if (own && !inp.pattern) { rdRef = read(own.F, u, own.P, inp.cut, ex, ro); if (!ro.shoulders && BRK !== "typecarry") ro.shoulders = rdRef.type.shoulders; }
    // a pattern from the index (inp.pattern): the garment is that pattern on this body, the cut only gives the paint and the belt
    let rd; if (inp.pattern && BRK !== "nopattern") { const L0 = bodyLandmarks(B.F, u, B.P), ip = indexPatternM(inp.pattern, L0, B.P, u);
      rd = { m: ip.m, yRef: L0.armpit - 0.08 * L0.H, belt: readBelt(L0, ex), type: { family: "tunic", guessed: "two", sure: true, shoulders: "two", belt: false, pattern: inp.pattern.garment || (inp.pattern.pattern || {}).garment || null, sizeFrom: ip.size.from || null }, L: L0, readings: { tapes: [], notes: ip.notes, size: ip.size } };
      // (a garment worn belted is drawn in at the waist, by a cord if no belt piece is on)
      if ((ip.belted || (inp.tailor || {}).belt) && !rd.belt && BRK !== "nocord") { const wy = waistAt(B.F, L0, u); rd.belt = [wy - 0.012 * u, wy + 0.012 * u]; }
      rd.type.belt = !!rd.belt; }
    else rd = read(B.F, u, B.P, inp.cut, ex, Object.assign({ source: own ? { P: own.P, field: own.F } : null }, ro));
    const L = rd.L;
    // read only (the type card asks before anything is hung): the type, how sure, why, and the belt band
    // (the family, by the crotch rule: a cut that reads as a skirt, trousers or an open front has no pattern here yet; cloth plan stage 5)
    if (inp.readOnly) return { read: true, type: rd.type, notes: rd.readings.notes, belt: rd.belt, covers: rd.readings.covers, family: fam || (inp.cut && !inp.pattern ? readFamily(B.F, u, B.P, inp.cut) : null) };
    const girths = rd.m.sides.map(q => [q[0], q[1] * 4]);
    let m = rd.m; if (own && rdRef) m = BRK === "gradeside" ? gradeSides(rdRef, rd) : gradePattern(rdRef, rd);
    // (a graded skirt's own waist height on this body: its tie, or the belt's top over it)
    if (m.skirt && own && rdRef) { if (rd.type.belt) m.waistY = m.armholeY = Math.max(m.waistY, rd.belt[1] + 0.005 * u); else rd.belt = skirtTie(m.waistY, u); rd.yRef = m.waistY + 0.03 * u; }
    // (a pattern from the index has no cut to take its tape from: its own widths are read at the body's chest, waist, hip and
    // hem, so How close works on it too; it threw before, 16 Dec, Joel: "how does it look if it's actually fitted"; break patfit)
    if (inp.fit && inp.pattern && !m.openSides && !(rd.readings && rd.readings.tapes && rd.readings.tapes.length) && BRK !== "patfit") { const pr = patternTapes(m, B.F, u, B.P); m = pr.m; rd.readings = Object.assign({}, rd.readings, { tapes: pr.tapes }); }
    // (a reference graded to this body has its rows at the reference's heights carried over, not at this body's tape heights, so
    // How close found no tape to fit to and moved only the hem: Clothe's tunic, dress and toga kept 14-20 cm of room at full fit,
    // 16 Dec, Joel: "fitting clothes tighter all around". Its widths are read again at this body's chest, waist, hip and hem; under
    // a belt the waist keeps no row (the belt draws it in); break gradefit)
    else if (inp.fit && own && rdRef && BRK !== "gradefit") { const pr = patternTapes(m, B.F, u, B.P), wt = pr.tapes.find(t => t[3] === "waist");
      m = rd.belt && wt && !m.skirt ? Object.assign({}, pr.m, { sides: pr.m.sides.filter(q => Math.abs(q[0] - wt[0]) > 1e-6) }) : pr.m; rd.readings = Object.assign({}, rd.readings, { tapes: pr.tapes }); }
    if (inp.fit && !m.openSides) m = fitPattern(m, rd.readings || {}, +inp.fit, { belted: !!rd.belt });
    m = tailorPattern(m, L, B.F, u, inp.tailor);
    if (m.sleeve) m = sleeveReach(m, L, B.P, armLines(L, B.P));
    if (inp.fit && m.sleeve) m = fitSleeve(m, L, B.P, +inp.fit, armLines(L, B.P));
    if (m.sleeve) m = wristCuff(m, L, B.P, armLines(L, B.P));
    const fine = inp.fine === undefined ? 1 : inp.fine;
    // progress for the page's bar (inp.onStep(text, share done)): each hanging frame weighed by its cost (a trial
    // round's 3 cm cloth 1, the garment's own cloth 2.25, the full-detail cloth after it 9); the finishing takes the last 12%
    const say = inp.onStep || null, fr = 150, fF = Math.round(fine * 60), Wt = 2 * fr + fr * 2.25 + fF * 9, top = inp.finish ? 0.88 : 0.98;
    const progress = say ? (ph, rnd, f) => { if (ph === "fit") say("Hanging a trial to set the length (round " + (rnd + 1) + " of 2)", 0.02 + (top - 0.02) * (rnd * fr + f) / Wt);
      else say(f < fr ? "Hanging the garment" : "Hanging the garment at full detail", 0.02 + (top - 0.02) * (2 * fr + Math.min(f, fr) * 2.25 + Math.max(0, f - fr) * 9) / Wt); } : null;
    const r = dressFitted(B.F, u, m, Object.assign({ D, h: 0.02, secs: 2.5, fine, yRef: rd.yRef, belt: rd.belt, girths, crotch: L.crotch, progress, arms: m.sleeve ? armLines(L, B.P) : null, handEdges: m.skirt ? null : handEdges(L, B.P, B.T), underArm: m.skirt ? null : L }, inp.extra || {}));
    if (say) say("Smoothing and measuring the new garment", top);
    const x = r.cloth.x, M = r.mesh, ys = []; for (let i = 0; i < M.n; i++) if (M.kind[i] === "hem") ys.push(x[i * 3 + 1]); ys.sort((a, b) => a - b);
    const st = flatStrain(x, M, r.band ? r.band.inBand : null).map(Math.abs).sort((a, b) => a - b), q = f2 => st[Math.floor(f2 * (st.length - 1))];
    // (the stretch outside the cloth drawn in under the arms, and inside it, for the walk check)
    let uaSkip = null; if (r.underArm) { uaSkip = new Uint8Array(M.n); if (r.band) for (let i = 0; i < M.n; i++) uaSkip[i] = r.band.inBand[i]; for (const i of r.underArm.ids) uaSkip[i] = 1; }
    const stOut = uaSkip ? flatStrain(x, M, uaSkip).map(Math.abs).sort((a, b) => a - b) : st, inUA = uaSkip ? (() => { const sk2 = new Uint8Array(M.n).fill(1); for (const i of r.underArm.ids) sk2[i] = 0; return flatStrain(x, M, sk2).map(Math.abs).sort((a, b) => a - b); })() : [0];

    return { x: new Float32Array(x), T: new Uint32Array(M.T), uv: new Float32Array(M.uv), side: new Int8Array(M.side), kind: M.kind, inBand: r.band ? new Uint8Array(r.band.inBand) : null,
      pattern: r.pattern, belt: rd.belt, type: rd.type,
      report: { sleeveFit: m.sleeveFit || null, sleeveEnd: m.sleeveEnd || null, sleeveAt: m.sleeveAt || null, fit: +(inp.fit || 0), shoulders: inp.shoulders || null, n: M.n, hem: ys[ys.length >> 1], cross: selfCrossings(x, M.T), inside: B.F.insideCount(x, 0.001 * u), strain95: q(0.95), pull95: (v => v[Math.floor(0.95 * (v.length - 1))])(flatStrain(x, M, r.band ? r.band.inBand : null).sort((a, b) => a - b)), strain95Out: stOut[Math.floor(0.95 * (stOut.length - 1))], strainUA95: inUA[Math.floor(0.95 * (inUA.length - 1))], type: rd.type, readNotes: rd.readings.notes, crumple: r.crumple } };
  }

  // ---------- Stage 6: picture, paint, belt, boots, gear ----------
  // the two panels laid out in one picture at one scale, front on the left half and back on the right; a seam point shared
  // by front and back is given a second copy for the back's faces (break packscale: the back drawn at its own scale)
  function packPanels(x, T, uv, side) {
    const n = x.length / 3, nT = T.length / 3, tside = new Int8Array(nT);
    for (let f = 0; f < nT; f++) { const a = side[T[f * 3]], b = side[T[f * 3 + 1]], c = side[T[f * 3 + 2]];
      if (a === 1 || b === 1 || c === 1) tside[f] = 1; else if (a === -1 || b === -1 || c === -1) tside[f] = -1;
      else { const i = T[f * 3] * 3, j = T[f * 3 + 1] * 3, k = T[f * 3 + 2] * 3, nz = (x[j] - x[i]) * (x[k + 1] - x[i + 1]) - (x[j + 1] - x[i + 1]) * (x[k] - x[i]); tside[f] = nz >= 0 ? 1 : -1; } }
    const dup = new Map(), T2 = new Uint32Array(T); let m = n;
    for (let f = 0; f < nT; f++) if (tside[f] === -1) for (let k = 0; k < 3; k++) { const v = T[f * 3 + k]; if (side[v] === 0) { let d = dup.get(v); if (d === undefined) dup.set(v, d = m++); T2[f * 3 + k] = d; } }
    const src = new Uint32Array(m), vs = new Int8Array(m); for (let i = 0; i < n; i++) { src[i] = i; vs[i] = side[i] === -1 ? -1 : 1; } for (const [v, d] of dup) { src[d] = v; vs[d] = -1; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < n; i++) { x0 = Math.min(x0, uv[i * 2]); x1 = Math.max(x1, uv[i * 2]); y0 = Math.min(y0, uv[i * 2 + 1]); y1 = Math.max(y1, uv[i * 2 + 1]); }
    const S = Math.max((x1 - x0) * 2.08, (y1 - y0) * 1.04), U = new Float32Array(m * 2), P = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) { const v = src[i]; const sc = BRK === "packscale" && vs[i] < 0 ? 1.15 : 1;
      U[i * 2] = ((uv[v * 2] - x0) / S) * sc + 0.01 + (vs[i] < 0 ? 0.5 : 0); U[i * 2 + 1] = 1 - (((uv[v * 2 + 1] - y0) / S) * sc + 0.01);
      P[i * 3] = x[v * 3]; P[i * 3 + 1] = x[v * 3 + 1]; P[i * 3 + 2] = x[v * 3 + 2]; }
    return { P, T: T2, U, src, scale: 1 / S };
  }
  // a small grid over a mesh's triangles, for the nearest point of a triangle to a point
  function triGrid(P, T, cs) {
    const g = new Map(), nT = T.length / 3, key = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
    for (let t = 0; t < nT; t++) { let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = P[T[t * 3 + k] * 3 + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
      for (let i = Math.floor(lo[0] / cs); i <= Math.floor(hi[0] / cs); i++) for (let j = Math.floor(lo[1] / cs); j <= Math.floor(hi[1] / cs); j++) for (let k = Math.floor(lo[2] / cs); k <= Math.floor(hi[2] / cs); k++) { const kk = key(i, j, k); let l = g.get(kk); if (!l) g.set(kk, l = []); l.push(t); } }
    const q = [0, 0, 0, 0, 0];
    // nearest point on a triangle within `reach` cells: [triangle, s, t, distance] (s, t: weights of corners 1 and 2). The rings
    // go on until nothing further out can be nearer (a far triangle sharing a cell's number used to end the search: some of the
    // new tunic's points took their paint from 40 cm away; break nearfar)
    function nearest(px, py, pz, reach) { let best = null, bd = Infinity; const ci = Math.floor(px / cs), cj = Math.floor(py / cs), ck = Math.floor(pz / cs);
      for (let r = 0; r <= reach && !(best && (BRK === "nearfar" || Math.sqrt(bd) <= r * cs)); r++) for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (let k = ck - r; k <= ck + r; k++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== r) continue; const l = g.get(key(i, j, k)); if (!l) continue;
        for (const t of l) { closestTri(px, py, pz, P, T[t * 3], T[t * 3 + 1], T[t * 3 + 2], q); if (q[3] < bd) { bd = q[3]; best = [t, q[0], q[1], Math.sqrt(q[3])]; } } }
      return best; }
    return { nearest };
  }
  function closestTri(px, py, pz, P, a, b, c, out) {
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az, e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
    const wx = px - ax, wy = py - ay, wz = pz - az, g00 = e1x * e1x + e1y * e1y + e1z * e1z, g01 = e1x * e2x + e1y * e2y + e1z * e2z, g11 = e2x * e2x + e2y * e2y + e2z * e2z, r0 = wx * e1x + wy * e1y + wz * e1z, r1 = wx * e2x + wy * e2y + wz * e2z, dn = g00 * g11 - g01 * g01 || 1e-18;
    let s = (g11 * r0 - g01 * r1) / dn, t = (g00 * r1 - g01 * r0) / dn;
    if (s < 0 || t < 0 || s + t > 1) { // on an edge: the best of the three edges
      let bs = 0, bt = 0, bd = Infinity; const tryE = (s0, t0, s1, t1) => { const dx = e1x * (s1 - s0) + e2x * (t1 - t0), dy = e1y * (s1 - s0) + e2y * (t1 - t0), dz = e1z * (s1 - s0) + e2z * (t1 - t0), ox = e1x * s0 + e2x * t0, oy = e1y * s0 + e2y * t0, oz = e1z * s0 + e2z * t0;
        const L = dx * dx + dy * dy + dz * dz || 1e-18; let h = ((wx - ox) * dx + (wy - oy) * dy + (wz - oz) * dz) / L; h = Math.max(0, Math.min(1, h)); const ss = s0 + (s1 - s0) * h, tt = t0 + (t1 - t0) * h;
        const qx = e1x * ss + e2x * tt - wx, qy = e1y * ss + e2y * tt - wy, qz = e1z * ss + e2z * tt - wz, d = qx * qx + qy * qy + qz * qz; if (d < bd) { bd = d; bs = ss; bt = tt; } };
      tryE(0, 0, 1, 0); tryE(0, 0, 0, 1); tryE(1, 0, 0, 1); s = bs; t = bt; }
    const qx = e1x * s + e2x * t - wx, qy = e1y * s + e2y * t - wy, qz = e1z * s + e2z * t - wz; out[0] = s; out[1] = t; out[3] = qx * qx + qy * qy + qz * qz;
  }
  // the paint carried from a painted garment hung on the same body (27 Nov: the new garment wears the owner's own textured
  // paint, hand print and bands, not one flat colour): each picture pixel's point on the new cloth takes the colour of the
  // nearest point of the painted garment. src: { P, T, UV, img: { w, h, ch, data } } (v = 0 at the top row); sz: picture size.
  // Returns { w, h, data (RGBA), d95 (how far the two garments are apart at the 95th percentile) } (break nopaint: one colour)
  // field (the body's, optional): with it, only the painted garment's OUTER layer gives paint. A cut Meshy garment carries
  // linings and inner faces painted pale (skin-like) and holes where a strap, belt or pelt lay; the nearest point of a new
  // garment sitting 2-4 cm off the old one often fell on a lining and wore a colour the outside never shows (Joel, 1 Dec: "the
  // garment that gets painted needs to not invent colors for spots that get added"). Each painted triangle is binned at the
  // body point under it; a triangle more than 4 mm under the outermost one there is a lining (break paintlining: all used).
  // The new garment's heights are read against the old one's from the hem up and the neck down, so a hem band keeps its
  // size and place on a longer or shorter garment (Joel: "if we are going to bake patterns the pattern needs to come across";
  // break painthem: the point's own height)
  // edgeDist: a mesh's open edges (points welded within 0.5 mm, so sewn seams and picture seams are not edges) and, for every
  // point, how far it is from the nearest edge along the mesh (Dijkstra over its edges) and which edge point that is
  function edgeDist(P, T, u, pick) {
    const n = P.length / 3, q = 0.0005 * (u || 1), id = new Int32Array(n), map = new Map(); let m = 0;
    for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] / q) + "," + Math.round(P[i * 3 + 1] / q) + "," + Math.round(P[i * 3 + 2] / q); let w = map.get(k); if (w === undefined) { w = m++; map.set(k, w); } id[i] = w; }
    const rep = new Int32Array(m).fill(-1); for (let i = 0; i < n; i++) if (rep[id[i]] < 0) rep[id[i]] = i;
    const ec = new Map(), adj = Array.from({ length: m }, () => []);
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { let a = id[T[t + k]], b = id[T[t + (k + 1) % 3]]; if (a === b) continue; if (a > b) { const x = a; a = b; b = x; }
      const key = a * m + b; const c = ec.get(key); if (c === undefined) { ec.set(key, 1); adj[a].push(b); adj[b].push(a); } else ec.set(key, c + 1); }
    const len = (a, b) => Math.hypot(P[rep[a] * 3] - P[rep[b] * 3], P[rep[a] * 3 + 1] - P[rep[b] * 3 + 1], P[rep[a] * 3 + 2] - P[rep[b] * 3 + 2]);
    // the edges' loops (a hem, a neck, an armhole, a hole): boundary points joined by boundary edges, each with its middle and length
    const lp = new Int32Array(m).fill(-1), loops = [], badj = new Map(); for (const [key, c] of ec) if (c === 1) { const a = Math.floor(key / m), b = key % m; (badj.get(a) || badj.set(a, []).get(a)).push(b); (badj.get(b) || badj.set(b, []).get(b)).push(a); }
    for (const [v0] of badj) { if (lp[v0] >= 0) continue; const L = { c: [0, 0, 0], n: 0, len: 0, id: loops.length }, st = [v0]; lp[v0] = L.id;
      while (st.length) { const v = st.pop(), pv = rep[v] * 3; L.c[0] += P[pv]; L.c[1] += P[pv + 1]; L.c[2] += P[pv + 2]; L.n++; for (const w of badj.get(v) || []) { if (v < w) L.len += len(v, w); if (lp[w] < 0) { lp[w] = L.id; st.push(w); } } }
      L.c = L.c.map(x => x / L.n); loops.push(L); }
    // distance along the mesh from the edge points picked (all of them unless pick says which), and which edge point it is;
    // pick is given the edge points ([point, x, y, z]) and returns a Map point -> label (else each point's label is its loop)
    const lab = pick ? pick([...badj.keys()].map(v => [v, P[rep[v] * 3], P[rep[v] * 3 + 1], P[rep[v] * 3 + 2]])) : null;
    const dw = new Float64Array(m).fill(Infinity), from = new Int32Array(m).fill(-1), heap = [];
    const push = (d, v) => { heap.push([d, v]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
    for (const [v] of badj) if (!lab || lab.has(v)) { dw[v] = 0; from[v] = v; push(0, v); }
    while (heap.length) { const [d, v] = pop(); if (d > dw[v]) continue;
      for (const w of adj[v]) { const nd = d + len(v, w); if (nd < dw[w]) { dw[w] = nd; from[w] = from[v]; push(nd, w); } } }
    const d = new Float32Array(n), fr = new Int32Array(n), loop = new Int32Array(n).fill(-1), onEdge = new Uint8Array(n);
    for (let i = 0; i < n; i++) { d[i] = dw[id[i]]; fr[i] = from[id[i]] >= 0 ? rep[from[id[i]]] : i; if (from[id[i]] >= 0) loop[i] = lab ? lab.get(from[id[i]]) : lp[from[id[i]]]; if (dw[id[i]] === 0) onEdge[i] = 1; }
    return { d, from: fr, loop, loops, onEdge };
  }
  function outerLayer(src, field, u) {
    const nT = src.T.length / 3, keep = new Uint8Array(nT).fill(1); if (!field || BRK === "paintlining") return keep;
    // a face with more cloth just outside it (along its normal turned away from the body, within 2 cm) is under another layer:
    // a lining, or the inner wall of a two-wall shell (before: the outermost face in each 1.2 cm patch of the body kept, which on
    // a skirt hanging 5-7 cm out, where far-apart cloth reads as over the same patch of body, dropped a third of the outer cloth
    // and shredded its edges)
    const s = [0, 0, 0, 0], cs = 0.01 * u, reach = 0.02 * u, g = new Map(), gk = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
    for (let t = 0; t < nT; t++) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = src.P[src.T[t * 3 + k] * 3 + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
      for (let i = Math.floor(lo[0] / cs); i <= Math.floor(hi[0] / cs); i++) for (let j = Math.floor(lo[1] / cs); j <= Math.floor(hi[1] / cs); j++) for (let k = Math.floor(lo[2] / cs); k <= Math.floor(hi[2] / cs); k++) { const kk = gk(i, j, k); let l = g.get(kk); if (!l) g.set(kk, l = []); l.push(t); } }
    const seen = new Int32Array(nT).fill(-1);
    for (let t = 0; t < nT; t++) { const a = src.T[t * 3] * 3, b = src.T[t * 3 + 1] * 3, c = src.T[t * 3 + 2] * 3, ox = (src.P[a] + src.P[b] + src.P[c]) / 3, oy = (src.P[a + 1] + src.P[b + 1] + src.P[c + 1]) / 3, oz = (src.P[a + 2] + src.P[b + 2] + src.P[c + 2]) / 3;
      if (!field.sample(ox, oy, oz, s) || !isFinite(s[0])) continue;
      const e1x = src.P[b] - src.P[a], e1y = src.P[b + 1] - src.P[a + 1], e1z = src.P[b + 2] - src.P[a + 2], e2x = src.P[c] - src.P[a], e2y = src.P[c + 1] - src.P[a + 1], e2z = src.P[c + 2] - src.P[a + 2];
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const l = Math.hypot(nx, ny, nz); if (!l) continue; nx /= l; ny /= l; nz /= l;
      if (nx * s[1] + ny * s[2] + nz * s[3] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      let hit = false; for (let st = 0; st <= reach + 1e-9 && !hit; st += cs * 0.5) { const l2 = g.get(gk(Math.floor((ox + nx * st) / cs), Math.floor((oy + ny * st) / cs), Math.floor((oz + nz * st) / cs))); if (!l2) continue;
        for (const q of l2) { if (q === t || seen[q] === t) continue; seen[q] = t; const A = src.T[q * 3] * 3, Bq = src.T[q * 3 + 1] * 3, C = src.T[q * 3 + 2] * 3;
          const f1x = src.P[Bq] - src.P[A], f1y = src.P[Bq + 1] - src.P[A + 1], f1z = src.P[Bq + 2] - src.P[A + 2], f2x = src.P[C] - src.P[A], f2y = src.P[C + 1] - src.P[A + 1], f2z = src.P[C + 2] - src.P[A + 2];
          const px = ny * f2z - nz * f2y, py = nz * f2x - nx * f2z, pz = nx * f2y - ny * f2x, det = f1x * px + f1y * py + f1z * pz; if (Math.abs(det) < 1e-14) continue;
          const tx = ox - src.P[A], ty = oy - src.P[A + 1], tz = oz - src.P[A + 2], uu = (tx * px + ty * py + tz * pz) / det; if (uu < 0 || uu > 1) continue;
          const qx = ty * f1z - tz * f1y, qy = tz * f1x - tx * f1z, qz = tx * f1y - ty * f1x, vv = (nx * qx + ny * qy + nz * qz) / det; if (vv < 0 || uu + vv > 1) continue;
          const d = (f2x * qx + f2y * qy + f2z * qz) / det; if (d > 0.0005 * u && d < reach) { hit = true; break; } } }
      if (hit) keep[t] = 0; }
    // and a face turned toward the body (a lining seen through a hole or an armhole is the outermost layer there): the faces'
    // way round is read from the majority of the outer layer's faces (a lining shows only where the outer cloth is missing), as a
    // cut piece's winding is its own
    if (BRK !== "paintfacing") { const f = new Int8Array(nT); let out = 0, inn = 0;
      for (let t = 0; t < nT; t++) { if (!keep[t]) continue; const a = src.T[t * 3] * 3, b = src.T[t * 3 + 1] * 3, c = src.T[t * 3 + 2] * 3, e1 = [src.P[b] - src.P[a], src.P[b + 1] - src.P[a + 1], src.P[b + 2] - src.P[a + 2]], e2 = [src.P[c] - src.P[a], src.P[c + 1] - src.P[a + 1], src.P[c + 2] - src.P[a + 2]];
        const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0], l = Math.hypot(nx, ny, nz) || 1;
        if (!field.sample((src.P[a] + src.P[b] + src.P[c]) / 3, (src.P[a + 1] + src.P[b + 1] + src.P[c + 1]) / 3, (src.P[a + 2] + src.P[b + 2] + src.P[c + 2]) / 3, s)) continue;
        const d = (nx * s[1] + ny * s[2] + nz * s[3]) / l; if (d > 0.1) { f[t] = 1; out++; } else if (d < -0.1) { f[t] = -1; inn++; } }
      // (only faces clearly turned out are kept: a rim joining two walls, side-on, is neither cloth nor lining)
      const good = out >= inn ? 1 : -1; for (let t = 0; t < nT; t++) if (keep[t] && f[t] !== good) keep[t] = 0; }
    // and what is left of a lining comes in scraps: kept faces joined into pieces (points welded within 0.5 mm), and a piece of
    // under 2% of the kept faces dropped (the outer cloth is one piece, or a few large ones)
    { const q = 0.0005 * u, idm = new Map(), par = []; const vid = v => { const k = Math.round(src.P[v * 3] / q) + "," + Math.round(src.P[v * 3 + 1] / q) + "," + Math.round(src.P[v * 3 + 2] / q); let w = idm.get(k); if (w === undefined) { w = par.length; par.push(w); idm.set(k, w); } return w; };
      const root = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; }, tv = new Int32Array(nT).fill(-1); let total = 0;
      for (let t = 0; t < nT; t++) if (keep[t]) { const a = vid(src.T[t * 3]), b = vid(src.T[t * 3 + 1]), c = vid(src.T[t * 3 + 2]); par[root(b)] = root(a); par[root(c)] = root(a); tv[t] = a; total++; }
      const cnt = new Map(); for (let t = 0; t < nT; t++) if (tv[t] >= 0) { const r = root(tv[t]); cnt.set(r, (cnt.get(r) || 0) + 1); }
      if (BRK !== "paintscraps") for (let t = 0; t < nT; t++) if (tv[t] >= 0 && cnt.get(root(tv[t])) < 0.02 * total) keep[t] = 0; }
    return keep;
  }
  // ---------- the same cloth refitted per body (home band, 20 Dec 2026): one garment made once on a base body, carried onto
  // every other body of the same make (the body generator's share one mesh), so the game holds one mesh per garment and a
  // morph target per villager's body (villager40c's format: base + gen_NN targets, mixed as the bodies mix) ----------
  // Each cloth point moves as the skin near it moves: the weighted mean of the skin's moves round it, over a reach that grows
  // with how far the point hangs off the skin (3 cm on the skin, up to 12 cm out on a skirt), so close cloth follows its own
  // patch and loose cloth moves as a whole instead of tearing between the legs. The moves are then smoothed over the cloth
  // (each point's move toward its neighbours', 4 rounds) and any point that came nearer the new skin than it lay on the old
  // (or than `gap`, whichever is less) is set back out to that distance. Points, triangles and picture places are kept, so
  // every body's fit is the same cloth: only the points move (breaks: refitpush (no setting back out: cloth left nearer a
  // fuller body than it lay), refitsmooth (no smoothing: the cloth stretches and bunches where the reach changes),
  // refituntangle (folds pressed through each other left so), refitnomove (the skin's moves not carried: only set out))
  function refitOnBody(inp) {
    const D = inp.D, u = inp.u || 1, x0 = inp.x, T = inp.T, A = inp.from, B = inp.to, n = x0.length / 3, nb = A.P.length / 3;
    if (B.P.length !== A.P.length) throw new Error("refit: the two bodies must share one mesh (" + nb + " and " + B.P.length / 3 + " points)");
    const FA = inp.fieldFrom || new D.BodyField(A.P, A.T, 0.01 * u, 0.15 * u), FB = inp.fieldTo || new D.BodyField(B.P, B.T, 0.01 * u, 0.15 * u);
    const gap = (inp.gap === undefined ? 0.004 : inp.gap) * u, r0 = 0.03 * u, rMax = 0.12 * u, cs = 0.03 * u;
    // the base body's points in a grid
    const key = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791), grid = new Map();
    for (let v = 0; v < nb; v++) { const k = key(Math.floor(A.P[v * 3] / cs), Math.floor(A.P[v * 3 + 1] / cs), Math.floor(A.P[v * 3 + 2] / cs)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(v); }
    const s = [0, 0, 0, 0], d0 = new Float64Array(n), mv = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { const px = x0[i * 3], py = x0[i * 3 + 1], pz = x0[i * 3 + 2];
      d0[i] = FA.sample(px, py, pz, s) ? s[0] : 0.15 * u;
      const sg = Math.min(rMax, Math.max(r0, 0.6 * Math.max(0, d0[i]))), reach = 2.5 * sg, R = Math.ceil(reach / cs), ci = Math.floor(px / cs), cj = Math.floor(py / cs), ck = Math.floor(pz / cs);
      let w = 0, mx = 0, my = 0, mz = 0;
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) { const l = grid.get(key(ci + a, cj + b, ck + c)); if (!l) continue;
        for (const v of l) { const d2 = (A.P[v * 3] - px) ** 2 + (A.P[v * 3 + 1] - py) ** 2 + (A.P[v * 3 + 2] - pz) ** 2; if (d2 > reach * reach) continue; const q = Math.exp(-d2 / (sg * sg));
          w += q; mx += q * (B.P[v * 3] - A.P[v * 3]); my += q * (B.P[v * 3 + 1] - A.P[v * 3 + 1]); mz += q * (B.P[v * 3 + 2] - A.P[v * 3 + 2]); } }
      if (w > 0 && BRK !== "refitnomove") { mv[i * 3] = mx / w; mv[i * 3 + 1] = my / w; mv[i * 3 + 2] = mz / w; } }
    // the moves smoothed over the cloth (neighbours by the triangles), then set back out: never nearer the new skin than the
    // cloth lay on the old (or gap, if less); three rounds of both, so a point set out drags its neighbours along instead of
    // folding over them
    const nbr = Array.from({ length: n }, () => new Set()); for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + (e + 1) % 3]; nbr[a].add(b); nbr[b].add(a); }
    const tmp = new Float64Array(n * 3), smooth = k => { if (BRK === "refitsmooth") return; for (let it = 0; it < k; it++) { for (let i = 0; i < n; i++) { let c0 = 0, sx = 0, sy = 0, sz = 0; for (const j of nbr[i]) { sx += mv[j * 3]; sy += mv[j * 3 + 1]; sz += mv[j * 3 + 2]; c0++; }
      if (!c0) { tmp[i * 3] = mv[i * 3]; tmp[i * 3 + 1] = mv[i * 3 + 1]; tmp[i * 3 + 2] = mv[i * 3 + 2]; continue; } tmp[i * 3] = 0.5 * mv[i * 3] + 0.5 * sx / c0; tmp[i * 3 + 1] = 0.5 * mv[i * 3 + 1] + 0.5 * sy / c0; tmp[i * 3 + 2] = 0.5 * mv[i * 3 + 2] + 0.5 * sz / c0; } mv.set(tmp); } };
    const x = new Float32Array(n * 3); let pushed = 0;
    for (let round = 0; round < 3; round++) { smooth(round ? 2 : 4); for (let i = 0; i < n * 3; i++) x[i] = x0[i] + mv[i];
      if (BRK === "refitpush") break;
      for (let i = 0; i < n; i++) { const j = i * 3, want = Math.min(gap, Math.max(0.0005 * u, d0[i]));
        if (!FB.sample(x[j], x[j + 1], x[j + 2], s) || s[0] >= want) continue; const p = want - s[0]; x[j] += s[1] * p; x[j + 1] += s[2] * p; x[j + 2] += s[3] * p; if (round === 0) pushed++; }
      for (let i = 0; i < n * 3; i++) mv[i] = x[i] - x0[i]; }
    // (the last round's set-out is final: points are left where it put them)
    // where the cloth still folds through itself (a fold pressed flat by a fuller body), the points round each crossing take
    // their neighbours' mean move, 2 rings out (one more every second try), and are set out again; up to 12 times (break refituntangle)
    // (every crossing more than 0.5 mm through is a fold to undo, wherever it is: layers made touching graze each other by
    // hundredths of a millimetre. Folds near one the garment was made with were once let pass as that one carried, which hid
    // folds up to 4 mm through; 21 Dec 2026)
    const L0 = []; selfCrossings(x0, T, L0);
    // (deep: how far the crossing edge's nearer end has gone through the other cloth; a graze of layers lying touching, under
    // 1 mm through, is not seen and is reported apart)
    const through = h => { const A = h[5] * 3, B = h[6] * 3, C = h[7] * 3, e1 = [x[B] - x[A], x[B + 1] - x[A + 1], x[B + 2] - x[A + 2]], e2 = [x[C] - x[A], x[C + 1] - x[A + 1], x[C + 2] - x[A + 2]];
      const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(nn[0], nn[1], nn[2]) || 1;
      const dd = v => Math.abs(((x[v * 3] - x[A]) * nn[0] + (x[v * 3 + 1] - x[A + 1]) * nn[1] + (x[v * 3 + 2] - x[A + 2]) * nn[2]) / l); return Math.min(dd(h[3]), dd(h[4])); };
    const folds = (L, deep) => { const all = []; selfCrossings(x, T, all); for (const h of all) if (!deep || through(h) > deep) L.push(h); return L.length; };
    let spG = null; const spR = 0.015 * u, spatial = () => { if (!spG) { spG = new Map(); for (let i = 0; i < n; i++) { const kk = key(Math.floor(x0[i * 3] / spR), Math.floor(x0[i * 3 + 1] / spR), Math.floor(x0[i * 3 + 2] / spR)); let l = spG.get(kk); if (!l) spG.set(kk, l = []); l.push(i); } }
      return i => { const out = [], ci = Math.floor(x0[i * 3] / spR), cj = Math.floor(x0[i * 3 + 1] / spR), ck = Math.floor(x0[i * 3 + 2] / spR);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of spG.get(key(ci + a, cj + b, ck + c)) || []) if ((x0[j * 3] - x0[i * 3]) ** 2 + (x0[j * 3 + 1] - x0[i * 3 + 1]) ** 2 + (x0[j * 3 + 2] - x0[i * 3 + 2]) ** 2 < spR * spR) out.push(j); return out; }; };
    for (let k = 0; k < 12 && BRK !== "refituntangle"; k++) { const L = []; if (!folds(L, 0.0005 * u)) break;
      let ring = new Set(); for (const h of L) for (const v of h.slice(3)) ring.add(v); for (let r = 0; r < 2 + (k >> 1); r++) { const nx = new Set(ring); for (const v of ring) for (const j of nbr[v]) nx.add(j); ring = nx; }
      // (by the cloth's neighbours, then, every second try, by every point of the cloth near it as made, so layers lying
      // close (a skirt's front and back between the legs) take one move and keep the order they were made in)
      if ((k & 1) || k >= 6) { const sp = spatial(); for (let it = 0; it < 4; it++) for (const i of ring) { const m = [0, 0, 0]; let c0 = 0; for (const j of sp(i)) { for (let c = 0; c < 3; c++) m[c] += mv[j * 3 + c]; c0++; } if (c0) for (let c = 0; c < 3; c++) mv[i * 3 + c] = m[c] / c0; } }
      else for (let it = 0; it < 6; it++) for (const i of ring) { let c0 = 0; const m = [0, 0, 0]; for (const j of nbr[i]) { for (let c = 0; c < 3; c++) m[c] += mv[j * 3 + c]; c0++; } if (c0) for (let c = 0; c < 3; c++) mv[i * 3 + c] = m[c] / c0; }
      for (const i of ring) { const j = i * 3; for (let c = 0; c < 3; c++) x[j + c] = x0[j + c] + mv[j + c]; const want = Math.min(gap, Math.max(0.0005 * u, d0[i]));
        if (FB.sample(x[j], x[j + 1], x[j + 2], s) && s[0] < want) { const p = want - s[0]; x[j] += s[1] * p; x[j + 1] += s[2] * p; x[j + 2] += s[3] * p; } for (let c = 0; c < 3; c++) mv[j + c] = x[j + c] - x0[j + c]; } }
    // how it came out: inside the new body, folded through itself, each edge's length against the base fit's
    const st = []; for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e] * 3, b = T[t + (e + 1) % 3] * 3;
      const l0 = Math.hypot(x0[a] - x0[b], x0[a + 1] - x0[b + 1], x0[a + 2] - x0[b + 2]), l1 = Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]); if (l0 > 1e-9) st.push(l1 / l0 - 1); }
    st.sort((a, b) => a - b); const q = f => st[Math.floor(f * (st.length - 1))];
    // (a last set-out over every point, two passes along the field: the untangling can bring a point back in)
    if (BRK !== "refitpush") for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { const j = i * 3, want = Math.min(gap, Math.max(0.0005 * u, d0[i]));
      if (FB.sample(x[j], x[j + 1], x[j + 2], s) && s[0] < want) { const p = want - s[0]; x[j] += s[1] * p; x[j + 1] += s[2] * p; x[j + 2] += s[3] * p; } }
    // (gap kept: points more than 1 mm nearer the new skin than they lay on the old, or than gap)
    let near = 0; for (let i = 0; i < n; i++) { const j = i * 3, want = Math.min(gap, Math.max(0.0005 * u, d0[i])); if (FB.sample(x[j], x[j + 1], x[j + 2], s) && s[0] < want - 0.001 * u) near++; }
    return { x, report: { inside: FB.insideCount(x, 0.001 * u), cross: folds([], 0.001 * u), graze: folds([]), crossMade: L0.length, near, pushed, stretch: { p01: q(0.01), p50: q(0.5), p99: q(0.99) } } };
  }

  // ---------- the band's paint (cloth plan stage 6, painting; Joel 19 Dec 2026: "the villagers all get clothed in matching
  // clothes too. Not 4 red with texture and the rest plain white") ----------
  // Every garment of the band painted from one swatch cut out of Tobb's approved tunic paint (tools/make_band_swatch.py): its
  // plain cloth, its hem band (two lines and the zigzag) and its handprint. The picture is laid out as packPanels lays the
  // panels (front on the left half, back on the right, one scale), so each pixel is a place on the flat pattern in metres;
  // the cloth is repeated across the pattern at its own size, the band runs along the hem at the hem's own height (and round
  // the neck and the cuffs, narrower), the handprint goes on the chest. Front and back share the pattern's x, so the band
  // runs on unbroken over the side seams. A dye moves the cloth (not the paint on it) to another colour of the palette and
  // keeps its grain. sw: { metresPerPixel, cloth, band, emblem: { w, h, data RGBA }, bandHemGap, clothMean [r,g,b] };
  // o: { dye: [r,g,b] or null (the cloth's own), emblem (the handprint; off unless asked: Joel 20 Dec 06:21 UTC "I don't think the
  // handprint should go on any. Its smudged and not good. I think we figure that out later"), neck, cuffs (default on), scale (the body's size
  // against Tobb's, for bands and print), sz } (breaks: bandscale: the band drawn at the picture's scale, not the cloth's
  // metres; bandseam: the back panel's band starts again at its own edge; dyepaint: the dye moves the paint too)
  const BAND_PALETTE = { red_ochre: null, umber: [86, 58, 40], natural: [150, 122, 88], charcoal: [62, 54, 48], yellow_ochre: [146, 108, 52] };
  function bandPaint(g, pack, sw, o) {
    o = o || {}; const W = o.sz || 2048, data = new Uint8ClampedArray(W * W * 4), uv = g.uv, n = uv.length / 2, sc = o.scale || 1, mpp = sw.metresPerPixel;
    // (a made cloth, ClothCore's: its alpha is its relief, given back as a picture of slopes; o.wear 0 to 1 wears its edges)
    const rel = o.relief ? new Float32Array(W * W) : null, wear = BRK === "nowear" ? 0 : o.wear || 0;
    // the pack's layout, as packPanels makes it (the same corner and scale)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < n; i++) { x0 = Math.min(x0, uv[i * 2]); x1 = Math.max(x1, uv[i * 2]); y0 = Math.min(y0, uv[i * 2 + 1]); y1 = Math.max(y1, uv[i * 2 + 1]); }
    const S = Math.max((x1 - x0) * 2.08, (y1 - y0) * 1.04), unit = o.u || 1, mu = mpp * sc * unit;   // (the swatch's metres in the model's units)
    // the edges in the flat pattern: the hem's height, the neck's curve, each cuff's line (with its side toward the sleeve)
    let hemY = Infinity; const neck = [], cuffs = [[], []];
    for (let i = 0; i < n; i++) { const k = g.kind[i], x = uv[i * 2], y = uv[i * 2 + 1]; if (g.side[i] === -1) continue;
      if (k === "hem") hemY = Math.min(hemY, y); else if (k === "neck") neck.push([x, y]); else if (k === "cuff") cuffs[x < 0 ? 0 : 1].push([x, y]); }
    neck.sort((a, b) => a[0] - b[0]);
    const cuffLines = cuffs.filter(c => c.length >= 2).map(c => { let a = c[0], b = c[0], best = -1; for (const p of c) for (const q of c) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > best) { best = d; a = p; b = q; } } return [a, b]; });
    const neckLow = neck.length ? Math.min(...neck.map(p => p[1])) : y1;
    // samplers: bilinear, the cloth and the band repeating, the emblem clamped
    const samp = (im, fx, fy, wrapX, wrapY, out) => { const w = im.w, h = im.h, d = im.data;
      if (wrapX) fx = ((fx % w) + w) % w; else fx = Math.max(0, Math.min(w - 1.001, fx)); if (wrapY) fy = ((fy % h) + h) % h; else fy = Math.max(0, Math.min(h - 1.001, fy));
      const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, jx = wrapX ? (ix + 1) % w : Math.min(w - 1, ix + 1), jy = wrapY ? (iy + 1) % h : Math.min(h - 1, iy + 1);
      for (let c = 0; c < 4; c++) out[c] = (d[(iy * w + ix) * 4 + c] * (1 - tx) + d[(iy * w + jx) * 4 + c] * tx) * (1 - ty) + (d[(jy * w + ix) * 4 + c] * (1 - tx) + d[(jy * w + jx) * 4 + c] * tx) * ty; };
    const cm = sw.clothMean, cL = 0.3 * cm[0] + 0.59 * cm[1] + 0.11 * cm[2], dye = o.dye || null;
    // the dye: the cloth's brightness kept (its grain), its colour the dye's; the light paint on it (the band's lines, the print)
    // keeps its own colour, by how much lighter than the cloth it is
    const dyed = (c, keepPaint) => { if (!dye) return; const L = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], r = L / cL, k = keepPaint && BRK !== "dyepaint" ? Math.max(0, Math.min(1, (L - cL - 10) / 40)) : 0;
      for (let q = 0; q < 3; q++) c[q] = (dye[q] * r) * (1 - k) + c[q] * k; };
    const bandM = sw.band.h * mu, gapM = (sw.bandHemGap || 0) * sc * unit, nkM = 0.6 * bandM, pxM = BRK === "bandscale" ? S / W : mu;
    const muE = sw.emblem.metresPerPixel ? sw.emblem.metresPerPixel * sc * unit : mu, emW = sw.emblem.w * muE, emH = sw.emblem.h * muE, emCy = neckLow - 0.05 * sc * unit - emH / 2;
    // (a picture coarser than the swatch takes the swatch shrunk to its scale first, box-averaged, so the band's lines do not
    // break up into dots; the cloth is read twice, the second time shifted, and the two mixed by a slow noise about 30 cm
    // across, so its repeat does not show as a grid on a big garment; break clothgrid)
    const step = (S / W) / pxM, f = step > 1.4 ? Math.round(step) : 1;
    const shrink = im => { if (f === 1) return im; const w = Math.floor(im.w / f), h = Math.floor(im.h / f), d = new Float32Array(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c2 = 0; c2 < 4; c2++) { let t = 0; for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) t += im.data[((y * f + b) * im.w + x * f + a) * 4 + c2]; d[(y * w + x) * 4 + c2] = t / (f * f); }
      return { w, h, data: d }; };
    const clothI = shrink(sw.cloth), bandI = shrink(sw.band), emI = shrink(sw.emblem), pxF = pxM * f, bandH = bandI.h;
    const hsh = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const vnoise = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      return (hsh(ix, iy) * (1 - sx) + hsh(ix + 1, iy) * sx) * (1 - sy) + (hsh(ix, iy + 1) * (1 - sx) + hsh(ix + 1, iy + 1) * sx) * sy; };
    const nM = 0.3 * unit, c2 = [0, 0, 0, 0], at = (o.emblemAt || [0, 0]).map(q => q * unit), ct = Math.cos(o.emblemTurn || 0), st = Math.sin(o.emblemTurn || 0), lie = r => Math.max(0.15, Math.min(1, 0.55 + r / 260));
    // (mud: o.mud 0 to 1; caked along the hem and thinning upward in uneven tongues, flung higher as drops, a few smears where hands
    // are wiped; break nomud)
    const mud = BRK === "nomud" ? 0 : o.mud || 0, MUD = o.mudColour || [74, 56, 40], fb = (x, y) => (vnoise(0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y) + 0.5 * vnoise(1.9 * (0.28 * x + 0.96 * y) + 3, 1.9 * (0.28 * y - 0.96 * x) + 5) + 0.3 * vnoise(3.7 * (0.55 * x - 0.835 * y) + 9, 3.7 * (0.835 * x + 0.55 * y) + 1) + 0.15 * vnoise(7.3 * (0.92 * x + 0.39 * y) + 2, 7.3 * (0.92 * y - 0.39 * x) + 6)) / 1.95, ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const mudAt = (x, h, back) => { const X = x / unit + (back ? 7.3 : 0), H = h / unit; if (H > 0.95) return 0;
      const n = fb(X / 0.09, H / 0.16 + 3), f = fb(X / 0.012 + 40, H / 0.012), reach = (0.012 + 0.34 * n * n * n) * (0.5 + mud); let m = 0.92 * (1 - ss(0.35 * reach, 1.25 * reach, H + 0.10 * (f - 0.5)));
      // (soaked in: a faint brown wash well above the crust)
      m = Math.max(m, 0.38 * (1 - ss(0.1, 0.55, H + 0.25 * (n - 0.5))) * ss(0.25, 0.7, fb(X / 0.05 + 11, H / 0.07)));
      for (const [cell, thr] of [[0.022, 0.50], [0.045, 0.66]]) { const cx = Math.floor(X / cell), cy = Math.floor(H / cell); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const r1 = hsh(cx + a + 501, cy + b + 77), up = Math.max(0, 1 - (cy + b) * cell / 0.75); if (r1 < 1 - (1 - thr) * mud * up * up) continue; const dx = X - (cx + a + 0.2 + 0.6 * hsh(cx + a, cy + b + 9)) * cell, dy = (H - (cy + b + 0.2 + 0.6 * hsh(cx + a + 5, cy + b)) * cell) * 0.75, rr = cell * (0.06 + 0.22 * hsh(cx + a + 3, cy + b + 31) ** 2); m = Math.max(m, 0.85 * ss(1.15 * rr, 0.75 * rr, Math.hypot(dx, dy) + 0.12 * cell * (f - 0.5))); } }
      return Math.min(0.94, m * (0.72 + 0.5 * f)) * Math.min(1, 1.4 * mud); };
    const c = [0, 0, 0, 0], e = [0, 0, 0, 0];
    for (let j = 0; j < W; j++) { const V = (j + 0.5) / W, py = (1 - V - 0.01) * S + y0;
      for (let i = 0; i < W; i++) { const Uu = (i + 0.5) / W, back = Uu >= 0.5, px = (Uu - 0.01 - (back ? 0.5 : 0)) * S + x0;
        // (the back panel's band and cloth start at its own left edge when broken: they no longer meet the front's at the seams)
        const sx = BRK === "bandseam" && back ? px - x0 : px;
        samp(clothI, sx / pxF + (back ? 37 : 0), -py / pxF, true, true, c);
        if (BRK !== "clothgrid") { const m = Math.max(0, Math.min(1, (vnoise(px / nM + (back ? 17 : 0), py / nM) - 0.35) / 0.3)); if (m > 0) { samp(clothI, sx / pxF + 0.37 * clothI.w + (back ? 37 : 0), -py / pxF + 0.61 * clothI.h, true, true, c2); for (let q = 0; q < 4; q++) c[q] = c[q] * (1 - m) + c2[q] * m; }
          // (and a third read, mirrored, by a second noise: three reads, one of them turned, leave no row of the same blotches)
          const m2 = Math.max(0, Math.min(1, (vnoise(px / (0.7 * nM) + 41, py / (0.7 * nM) + 9) - 0.4) / 0.25)); if (m2 > 0) { samp(clothI, -sx / pxF + 0.71 * clothI.w, -py / pxF + 0.23 * clothI.h, true, true, c2); for (let q = 0; q < 4; q++) c[q] = c[q] * (1 - m2) + c2[q] * m2; } }
        dyed(c, false);
        // the hem band, then the neck's and the cuffs' (narrower), each by its distance from that edge
        const dh = py - hemY - gapM; let bandAt = null;
        if (o.hem !== false && bandH > 1 && dh >= 0 && dh < bandM) bandAt = [sx / pxF, bandH - 1 - dh / pxF];
        if (!bandAt && o.neck !== false && bandH > 1 && neck.length > 1 && py > neckLow - nkM * 1.6) { let dn = Infinity; for (let k = 1; k < neck.length; k++) dn = Math.min(dn, segDist(px, py, neck[k - 1][0], neck[k - 1][1], neck[k][0], neck[k][1]));
          const dd = dn - 0.012 * sc * unit; if (dd >= 0 && dd < nkM) bandAt = [sx / (pxF * 0.6), bandH - 1 - dd / (pxF * 0.6)]; }
        if (!bandAt && o.cuffs !== false && bandH > 1) for (const [a, b] of cuffLines) { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), t = ((px - a[0]) * dx + (py - a[1]) * dy) / (l * l);
          if (t < -0.02 || t > 1.02) continue; const dc = Math.abs((px - a[0]) * dy - (py - a[1]) * dx) / l - 0.01 * sc * unit;
          if (dc >= 0 && dc < nkM) { bandAt = [t * l / (pxF * 0.6), bandH - 1 - dc / (pxF * 0.6)]; break; } }
        if (bandAt) { samp(bandI, bandAt[0], bandAt[1], true, false, e); dyed(e, true); if (!sw.painted) for (let q = 0; q < 3; q++) c[q] = e[q];
          // (a border of our own, ClothCore.border, is paint on the cloth: only where its paint lies, thinner in the weave's hollows)
          else { const a = e[3] / 255 * lie(c[3]); for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - a) + e[q] * a * (0.75 + 0.25 * c[3] / 170); } }
        // the handprint on the chest (front only)
        // (o.emblemAt: metres to the side and up from there; o.emblemTurn: radians)
        const ex = px - at[0], ey = py - emCy - at[1], ax = ex * ct + ey * st, ay = ey * ct - ex * st;
        if (!back && o.emblem === true && neck.length > 1 && Math.abs(ax) < emW / 2 && Math.abs(ay) < emH / 2) { samp(emI, (ax + emW / 2) / emW * emI.w, (emH / 2 - ay) / emH * emI.h, false, false, e); if (sw.painted) e[3] *= lie(c[3]);
          const a = e[3] / 255; for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - a) + e[q] * a; }
        // (wear: the edges faded and rubbed pale in the first centimetre, grubby above the hem to about a hand's height, both in
        // uneven patches, so a hem looks trodden and not outlined)
        if (wear) { let de = Math.max(0, py - hemY); const nz = vnoise(px / (0.05 * unit) + 7, py / (0.05 * unit) + (back ? 31 : 3)), nf = vnoise(px / (0.012 * unit), py / (0.012 * unit) + 5);
          const grub = Math.max(0, 1 - de / ((0.04 + 0.14 * nz) * unit)) * (0.5 + 0.5 * nf);
          if (neck.length > 1 && py > neckLow - 0.03 * unit) for (let k = 1; k < neck.length; k++) de = Math.min(de, segDist(px, py, neck[k - 1][0], neck[k - 1][1], neck[k][0], neck[k][1]));
          for (const [a, b] of cuffLines) de = Math.min(de, segDist(px, py, a[0], a[1], b[0], b[1]));
          const rub = Math.max(0, 1 - de / ((0.004 + 0.012 * nf) * unit));
          for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - 0.30 * wear * grub) + (cm[q] * 0.25 + 150 - c[q] * 0.25) * 0.35 * wear * rub; }
        if (mud) { const m = mudAt(px, py - hemY, back); if (m > 0) { const wet = 0.75 + 0.5 * vnoise(px / (0.006 * unit), py / (0.006 * unit) + 90); for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - m) + MUD[q] * wet * (0.8 + 0.2 * c[3] / 128) * m; c[3] = c[3] * (1 - 0.55 * m) + 0.55 * m * (110 + 60 * wet); } }
        if (rel) rel[j * W + i] = c[3];
        const o4 = (j * W + i) * 4; data[o4] = c[0]; data[o4 + 1] = c[1]; data[o4 + 2] = c[2]; data[o4 + 3] = 255; } }
    // the relief as a picture of slopes (a normal map, OpenGL's way up: green toward the top of the cloth), as strong as the
    // cloth's own depth (o.depth metres from the lowest to the highest) at this picture's scale
    let normal = null; if (rel) { normal = new Uint8ClampedArray(W * W * 4); const k = (o.depth || 0.0008) * unit / 255 / (2 * S / W);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const dx = (rel[j * W + Math.min(W - 1, i + 1)] - rel[j * W + Math.max(0, i - 1)]) * k, dy = (rel[Math.max(0, j - 1) * W + i] - rel[Math.min(W - 1, j + 1) * W + i]) * k, l = Math.hypot(dx, dy, 1), q = (j * W + i) * 4;
        normal[q] = 127.5 - 127.5 * dx / l; normal[q + 1] = 127.5 - 127.5 * dy / l; normal[q + 2] = 127.5 + 127.5 / l; normal[q + 3] = 255; } }
    return { w: W, h: W, data, normal, cloth: sw.kind || null, band: { hemY, neck: neck.length, cuffs: cuffLines.length, bandM, emblem: o.emblem === true, dye: o.dyeName || (dye ? "dye" : "cloth") } };
  }

  function carryPaint(pk, src, sz, u, field) {
    sz = sz || 2048; u = u || 1; const W = sz, data = new Uint8ClampedArray(W * W * 4), mask = new Uint8Array(W * W), P0 = pk.P, T = pk.T, U = pk.U, nT = T.length / 3;
    const keep = outerLayer(src, field, u), sT = [];
    for (let t = 0; t < keep.length; t++) if (keep[t]) sT.push(src.T[t * 3], src.T[t * 3 + 1], src.T[t * 3 + 2]);
    const tmap = []; for (let t = 0; t < keep.length; t++) if (keep[t]) tmap.push(t);
    // (carried by place: the old cloth that lay under the old garment's other pieces, within 1.5 cm of them, is left out and
    // filled from the clean cloth beside it: Tobb's belt and strap had left dark lines on his tunic's picture; break paintover)
    let nearV = null; const via = { under: 0, band: 0, n: 0 };
    if (pk.placed && src.ref && (src.ref.over || []).length) { const cs = 0.015 * u, G = new Set(), key = (i, j, k) => i + "," + j + "," + k;
      for (const O of src.ref.over) for (let i = 0; i < O.length; i += 3) G.add(key(Math.floor(O[i] / cs), Math.floor(O[i + 1] / cs), Math.floor(O[i + 2] / cs)));
      const near = v => { const x = src.P[v * 3], y = src.P[v * 3 + 1], z = src.P[v * 3 + 2], ci = Math.floor(x / cs), cj = Math.floor(y / cs), ck = Math.floor(z / cs);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (G.has(key(ci + a, cj + b, ck + c))) return true; return false; };
      nearV = new Uint8Array(src.P.length / 3); for (let v = 0; v < nearV.length; v++) nearV[v] = near(v) ? 1 : 0;
      if (BRK !== "paintover") { let w = 0; for (let k = 0; k < tmap.length; k++) { const t = tmap[k]; if (nearV[src.T[t * 3]] || nearV[src.T[t * 3 + 1]] || nearV[src.T[t * 3 + 2]]) continue; tmap[w] = t; sT[w * 3] = src.T[t * 3]; sT[w * 3 + 1] = src.T[t * 3 + 1]; sT[w * 3 + 2] = src.T[t * 3 + 2]; w++; }
      tmap.length = w; sT.length = w * 3; } }
    const grid0 = triGrid(src.P, new Uint32Array(sT), 0.03 * u), grid = { nearest: (x, y, z, r) => { const h = grid0.nearest(x, y, z, r); if (h) h[0] = tmap[h[0]]; return h; } }, im = src.img, dists = [];
    // (the old garment's edges are those of its outer layer: a cut Meshy shell is closed at its hem and armholes, two walls
    // joined round the rim, so its own open edges are only where it was cut; the outer layer stops at the rims)
    // each garment's edges (hem, neck, armholes) and how far every point is from the nearest one along the cloth: a point
    // within a band of an edge takes its paint from the old garment at the same distance from the matching old edge, so a hem
    // band, a neck band or an armhole trim keeps its width and its place on a garment longer, wider or cut differently (before:
    // the nearest point, which smeared an armhole trim over the new shoulders and broke the hem triangles; Joel 1 Dec "if we are
    // going to bake patterns the pattern needs to come across"). A point past the band takes paint only from the old garment's
    // own inner cloth, 6.5 cm or more from its edges (never a trim stretched inward), and a point with neither within reach is filled from its painted
    // neighbours (break paintedge: the nearest point everywhere)
    const P = P0, B = 0.05 * u, eN = edgeDist(P, T, u);
    // each edge point of the old outer layer is given to the new garment's edge it is nearest (its hem to the new hem however
    // much longer the new garment is), and only when it is about as far from that edge as the old edge as a whole is (the
    // outer layer's small holes, a strap's slot or a belt's gap, matched by no new edge, give no band); distances on the old
    // garment are measured from those points only. (Before: whole loops matched by their middles; the outer layer of a cut
    // Meshy shell has its neck, an armhole and the strap's slot joined at pinch points into one loop, whose middle matched
    // nothing, and the neck took the armhole's trim)
    const nE = []; for (let i = 0; i < P.length / 3; i++) if (eN.onEdge[i] && eN.loop[i] >= 0) nE.push(i);
    const off = eN.loops.map(() => [0, 0, 0]);
    const eS = BRK === "paintedge" ? null : edgeDist(src.P, new Uint32Array(sT), u, sv => {
      const near = sv.map(([, x, y, z]) => { let bi = -1, bd = Infinity; for (const i of nE) { const d = (P[i * 3] - x) ** 2 + (P[i * 3 + 1] - y) ** 2 + (P[i * 3 + 2] - z) ** 2; if (d < bd) { bd = d; bi = i; } } return [bi, Math.sqrt(bd)]; });
      // how far each new edge is from the old edges: the median of its points' distances to the nearest old edge point
      const gap = eN.loops.map(() => []);
      for (const i of nE) { let bd = Infinity; for (let j = 0; j < sv.length; j++) bd = Math.min(bd, (P[i * 3] - sv[j][1]) ** 2 + (P[i * 3 + 1] - sv[j][2]) ** 2 + (P[i * 3 + 2] - sv[j][3]) ** 2); gap[eN.loop[i]].push(Math.sqrt(bd)); }
      const med = gap.map(g => { if (!g.length) return Infinity; g.sort((a, b) => a - b); return g[g.length >> 1]; }), m = new Map();
      sv.forEach(([v], j) => { const [i, d] = near[j]; if (i < 0) return; const l = eN.loop[i]; if (d <= Math.min(0.35 * u, 1.5 * med[l] + 0.03 * u)) m.set(v, l); });
      // and each new edge's shift to its old points (middle to middle), so a band's point is looked for at the old edge point
      // opposite the new one
      const c = eN.loops.map(() => [0, 0, 0, 0]); sv.forEach(([v, x, y, z]) => { const l = m.get(v); if (l === undefined) return; c[l][0] += x; c[l][1] += y; c[l][2] += z; c[l][3]++; });
      c.forEach((q, l) => { if (q[3]) for (let k = 0; k < 3; k++) off[l][k] = q[k] / q[3] - eN.loops[l].c[k]; });
      return m; });
    // (and none from the rim of a hole in the old cloth, 2 cm round it: a strap's slot or a cut-away pelt leaves the strap's own
    // colour on the cloth round the cut, which spread over the new garment where the strap had been; break painthole)
    const eA = eS && BRK !== "painthole" ? edgeDist(src.P, new Uint32Array(sT), u) : null, rim = v => eA && eA.d[v] < 0.02 * u;
    const inT = [], inMap = []; for (let t = 0; t < keep.length; t++) if (keep[t] && (!eS || Math.min(eS.d[src.T[t * 3]], eS.d[src.T[t * 3 + 1]], eS.d[src.T[t * 3 + 2]]) >= 1.3 * B) && !(rim(src.T[t * 3]) || rim(src.T[t * 3 + 1]) || rim(src.T[t * 3 + 2]))) { inT.push(src.T[t * 3], src.T[t * 3 + 1], src.T[t * 3 + 2]); inMap.push(t); }
    const gridIn0 = eS ? triGrid(src.P, new Uint32Array(inT), 0.03 * u) : null;
    // (the rim's place in the old picture, so a triangle painted by sliding between its corners never slides across it: two
    // corners either side of a hole's corner would; such a pixel looks itself up)
    const rimPic = eA ? new Uint8Array(src.img.w * src.img.h) : null;
    if (rimPic) { const iw = src.img.w, ih = src.img.h; for (let t = 0; t < keep.length; t++) { if (!keep[t]) continue; const A = src.T[t * 3], Bv = src.T[t * 3 + 1], C = src.T[t * 3 + 2]; if (!(rim(A) || rim(Bv) || rim(C))) continue;
      const ax = src.UV[A * 2] * iw, ay = src.UV[A * 2 + 1] * ih, bx = src.UV[Bv * 2] * iw, by = src.UV[Bv * 2 + 1] * ih, cx = src.UV[C * 2] * iw, cy = src.UV[C * 2 + 1] * ih, den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1); y <= Math.min(ih - 1, Math.ceil(Math.max(ay, by, cy)) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1); x <= Math.min(iw - 1, Math.ceil(Math.max(ax, bx, cx)) + 1); x++) {
        if (Math.abs(den) > 1e-12) { const qx = x + 0.5, qy = y + 0.5, l0 = ((by - cy) * (qx - cx) + (cx - bx) * (qy - cy)) / den, l1 = ((cy - ay) * (qx - cx) + (ax - cx) * (qy - cy)) / den; if (l0 < -0.5 || l1 < -0.5 || l0 + l1 > 1.5) continue; }
        rimPic[y * iw + x] = 1; } } }
    const onRim = (uu, vv) => rimPic && rimPic[Math.max(0, Math.min(src.img.h - 1, Math.floor(vv * src.img.h))) * src.img.w + Math.max(0, Math.min(src.img.w - 1, Math.floor(uu * src.img.w)))];
    const uvOf = h => { const t = h[0], a = src.T[t * 3], b = src.T[t * 3 + 1], c = src.T[t * 3 + 2], w0 = 1 - h[1] - h[2]; return [w0 * src.UV[a * 2] + h[1] * src.UV[b * 2] + h[2] * src.UV[c * 2], w0 * src.UV[a * 2 + 1] + h[1] * src.UV[b * 2 + 1] + h[2] * src.UV[c * 2 + 1], h[3]]; };
    // the old garment's band points (outer layer, within the band + 1 cm of an edge) and its edge points, in cells
    const cell = 0.01 * u, ck = (x, y, z) => ((Math.floor(x / cell) * 73856093) ^ (Math.floor(y / cell) * 19349663) ^ (Math.floor(z / cell) * 83492791)) | 0;
    const bandG = new Map(), edgeG = new Map(); if (eS) { const ok = new Uint8Array(src.P.length / 3); for (let t = 0; t < keep.length; t++) if (keep[t]) for (let k = 0; k < 3; k++) ok[src.T[t * 3 + k]] = 1;
      for (let v = 0; v < ok.length; v++) { if (!ok[v]) continue; const x = src.P[v * 3], y = src.P[v * 3 + 1], z = src.P[v * 3 + 2], k = ck(x, y, z);
        if (eS.d[v] < B + 0.01 * u) (bandG.get(k) || bandG.set(k, []).get(k)).push(v); if (eS.onEdge[v]) (edgeG.get(k) || edgeG.set(k, []).get(k)).push(v); } }

    const nearIn = (G, x, y, z, r, test, extra) => { let best = -1, bd = Infinity; const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) { const l = G.get(((cx + i) * 73856093 ^ (cy + j) * 19349663 ^ (cz + k) * 83492791) | 0); if (!l) continue;
        for (const v of l) { if (test && !test(v)) continue; let d = Math.sqrt((src.P[v * 3] - x) ** 2 + (src.P[v * 3 + 1] - y) ** 2 + (src.P[v * 3 + 2] - z) ** 2); if (extra) d += extra(v); if (d < bd) { bd = d; best = v; } } } return best < 0 ? null : [best, bd]; };
    // lookup: a point of the new garment, its distance to its edge (dn) and the edge point it measured from (b) -> [u, v, gap]
    // (the old edge point opposite a new one is looked for once per 4 mm of the new edge)
    const eMemo = new Map(); let lastT = -1, lastBand = false;
    const lookup = (x, y, z, dn, bx, by, bz, lid) => {
      // a garment carried by place (Clothe) is already at its place on the old one: the paint there, a point in a hole of the
      // old cloth taking the cloth mirrored across the hole's edge. (Through the edge bands, the reference's neck, joined to
      // the holes its pelt left, read as one edge and smeared the handprint below it; break placeband)
      if (pk.placed && BRK !== "placeband") { let h = grid0.nearest(x, y, z, 4); if (!h) return null;
        if (h[3] > 0.003 * u && BRK !== "paintmirror") { const t = h[0], a = sT[t * 3] * 3, b = sT[t * 3 + 1] * 3, c = sT[t * 3 + 2] * 3, w0 = 1 - h[1] - h[2];
          const qx = w0 * src.P[a] + h[1] * src.P[b] + h[2] * src.P[c], qy = w0 * src.P[a + 1] + h[1] * src.P[b + 1] + h[2] * src.P[c + 1], qz = w0 * src.P[a + 2] + h[1] * src.P[b + 2] + h[2] * src.P[c + 2];
          const h2 = grid0.nearest(2 * qx - x, 2 * qy - y, 2 * qz - z, 4); if (h2 && h2[3] < 0.5 * h[3]) h = h2; }
        h[0] = tmap[h[0]]; lastT = h[0]; return uvOf(h); }
      if (!eS) { const h = grid.nearest(x, y, z, 4); return h ? uvOf(h) : null; }
      if (dn < B && lid >= 0) { const mx = bx + off[lid][0], my = by + off[lid][1], mz = bz + off[lid][2], ek = lid + "," + Math.round(mx / (0.004 * u)) + "," + Math.round(my / (0.004 * u)) + "," + Math.round(mz / (0.004 * u));
        let e = eMemo.get(ek); if (e === undefined) { e = nearIn(edgeG, mx, my, mz, 6, v => eS.loop[v] === lid); eMemo.set(ek, e); }
        if (e) { const v0 = e[0], qx = src.P[v0 * 3] + x - bx, qy = src.P[v0 * 3 + 1] + y - by, qz = src.P[v0 * 3 + 2] + z - bz;
          const m = nearIn(bandG, qx, qy, qz, 3, v => Math.abs(eS.d[v] - dn) < 0.006 * u, v => 4 * Math.abs(eS.d[v] - dn)); if (m) { lastBand = true; return [src.UV[m[0] * 2], src.UV[m[0] * 2 + 1], m[1]]; } } }
      let h = gridIn0.nearest(x, y, z, 4); if (!h) return null;
      // a point off the paintable cloth (in a hole's rim, a strap's slot) takes the cloth mirrored across where it leaves it, so
      // the fill carries the cloth's own grain and shading; the nearest paintable point alone gave every such point the same
      // spot and filled the hole in flat blocks (Joel 1 Dec: "a little less obvious than this"; break paintmirror)
      if (h[3] > 0.003 * u && BRK !== "paintmirror") { const t = h[0], a = inT[t * 3] * 3, b = inT[t * 3 + 1] * 3, c = inT[t * 3 + 2] * 3, w0 = 1 - h[1] - h[2];
        const qx = w0 * src.P[a] + h[1] * src.P[b] + h[2] * src.P[c], qy = w0 * src.P[a + 1] + h[1] * src.P[b + 1] + h[2] * src.P[c + 1], qz = w0 * src.P[a + 2] + h[1] * src.P[b + 2] + h[2] * src.P[c + 2];
        const h2 = gridIn0.nearest(2 * qx - x, 2 * qy - y, 2 * qz - z, 4); if (h2 && h2[3] < 0.5 * h[3]) h = h2; }
      h[0] = inMap[h[0]]; return uvOf(h); };
    const colourAt = (t, s1, t1) => { const a = src.T[t * 3], b = src.T[t * 3 + 1], c = src.T[t * 3 + 2], w0 = 1 - s1 - t1;
      const uu = w0 * src.UV[a * 2] + s1 * src.UV[b * 2] + t1 * src.UV[c * 2], vv = w0 * src.UV[a * 2 + 1] + s1 * src.UV[b * 2 + 1] + t1 * src.UV[c * 2 + 1];
      const px = Math.max(0, Math.min(im.w - 1, Math.floor(uu * im.w))), py = Math.max(0, Math.min(im.h - 1, Math.floor(vv * im.h))), o = (py * im.w + px) * im.ch; return [im.data[o], im.data[o + 1], im.data[o + 2]]; };
    // speed: each corner of the new garment looks up its nearest painted point once (its place in the painted picture); a
    // triangle whose three corners land close together in that picture is filled by sliding between them, and only a
    // triangle across a seam of the painted picture looks up every pixel (break paintslow: every pixel looks up; 30 s -> ~2 s)
    const nV = P.length / 3, sUV = new Float32Array(nV * 2), sD = new Float32Array(nV), sOK = new Uint8Array(nV);
    if (BRK !== "nopaint" && BRK !== "paintslow") { for (let i = 0; i < nV; i++) { const b = eN.from[i] * 3; lastT = -1; lastBand = false; const h = lookup(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], eN.d[i], P[b], P[b + 1], P[b + 2], eN.loop[i]); if (!h) continue;
      // (where each point's paint came from, for the report: cloth that lay under the old garment's other pieces, or an edge band)
      if (pk.placed) { via.n++; if (lastBand) via.band++; if (nearV && lastT >= 0 && (nearV[src.T[lastT * 3]] || nearV[src.T[lastT * 3 + 1]] || nearV[src.T[lastT * 3 + 2]])) via.under++; }
      sUV[i * 2] = h[0]; sUV[i * 2 + 1] = h[1]; sD[i] = h[2]; sOK[i] = 1; } }
    // how far apart two neighbours usually are in the painted picture, per metre of cloth (a triangle 3x past that is across a seam)
    const ratios = []; for (let f = 0; f < nT; f += 3) { const a = T[f * 3], b = T[f * 3 + 1]; if (!sOK[a] || !sOK[b]) continue; const d3 = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      if (d3 > 1e-6) ratios.push(Math.hypot(sUV[a * 2] - sUV[b * 2], sUV[a * 2 + 1] - sUV[b * 2 + 1]) / d3); }
    ratios.sort((x, y) => x - y); const rMax = ratios.length ? 3 * ratios[ratios.length >> 1] : 0;
    const coherent = (a, b, c) => { if (!rMax || !sOK[a] || !sOK[b] || !sOK[c]) return false;
      for (const [i, j] of [[a, b], [b, c], [c, a]]) { const d3 = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]), du = Math.hypot(sUV[i * 2] - sUV[j * 2], sUV[i * 2 + 1] - sUV[j * 2 + 1]);
        if (du > rMax * Math.max(d3, 1e-6) + 2 / im.w) return false; } return true; };
    const texel = (uu, vv) => { const px = Math.max(0, Math.min(im.w - 1, Math.floor(uu * im.w))), py = Math.max(0, Math.min(im.h - 1, Math.floor(vv * im.h))), o = (py * im.w + px) * im.ch; return [im.data[o], im.data[o + 1], im.data[o + 2]]; };
    for (let i = 0; i < nV; i += 4) if (sOK[i]) dists.push(sD[i]);
    const blk = BRK === "paintslow" ? 0 : Math.max(0, Math.round(Math.log2(W / 1024)));
    for (let f = 0; f < nT; f++) {
      const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2], ax = U[a * 2] * W, ay = U[a * 2 + 1] * W, bx = U[b * 2] * W, by = U[b * 2 + 1] * W, cx = U[c * 2] * W, cy = U[c * 2 + 1] * W;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(W - 1, Math.ceil(Math.max(ay, by, cy)));
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-12) continue;
      const slide = BRK !== "nopaint" && coherent(a, b, c), memo = new Map();
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const qx = x + 0.5, qy = y + 0.5;
        const l0 = ((by - cy) * (qx - cx) + (cx - bx) * (qy - cy)) / den, l1 = ((cy - ay) * (qx - cx) + (ax - cx) * (qy - cy)) / den, l2 = 1 - l0 - l1;
        if (l0 < -1e-4 || l1 < -1e-4 || l2 < -1e-4) continue; const o = y * W + x; if (mask[o]) continue;
        const px = l0 * P[a * 3] + l1 * P[b * 3] + l2 * P[c * 3], py = l0 * P[a * 3 + 1] + l1 * P[b * 3 + 1] + l2 * P[c * 3 + 1], pz = l0 * P[a * 3 + 2] + l1 * P[b * 3 + 2] + l2 * P[c * 3 + 2];
        // (a pixel with no paint within reach is left for the fill from its painted neighbours: never a made-up colour; break
        // paintinvent: the old fixed brown)
        let col = BRK === "nopaint" || BRK === "paintinvent" ? [150, 110, 70] : null;
        if (slide) { const su = l0 * sUV[a * 2] + l1 * sUV[b * 2] + l2 * sUV[c * 2], sv2 = l0 * sUV[a * 2 + 1] + l1 * sUV[b * 2 + 1] + l2 * sUV[c * 2 + 1]; if (!onRim(su, sv2)) col = texel(su, sv2); }
        // (a pixel that looks itself up shares the look-up of its block, 2 x 2 pixels on a 2048 picture: the old picture's
        // detail is no finer, and a full-size picture took a minute)
        const mk = (y >> blk) * 65536 + (x >> blk), mm = !col && blk ? memo.get(mk) : undefined; if (mm) col = mm;
        if (!col && BRK !== "nopaint") { const ba = eN.from[a] * 3, bb = eN.from[b] * 3, bc = eN.from[c] * 3, dn = l0 * eN.d[a] + l1 * eN.d[b] + l2 * eN.d[c];
          // (the edge point for a pixel: the pixel less its corners' blended offsets from their own edge points)
          const ox = l0 * (P[a * 3] - P[ba]) + l1 * (P[b * 3] - P[bb]) + l2 * (P[c * 3] - P[bc]), oy = l0 * (P[a * 3 + 1] - P[ba + 1]) + l1 * (P[b * 3 + 1] - P[bb + 1]) + l2 * (P[c * 3 + 1] - P[bc + 1]), oz = l0 * (P[a * 3 + 2] - P[ba + 2]) + l1 * (P[b * 3 + 2] - P[bb + 2]) + l2 * (P[c * 3 + 2] - P[bc + 2]);
          const lid = l0 >= l1 && l0 >= l2 ? eN.loop[a] : l1 >= l2 ? eN.loop[b] : eN.loop[c], h = lookup(px, py, pz, dn, px - ox, py - oy, pz - oz, lid); if (h) { col = texel(h[0], h[1]); if (blk) memo.set(mk, col); if ((o & 15) === 0) dists.push(h[2]); } }
        if (!col) continue;
        data[o * 4] = col[0]; data[o * 4 + 1] = col[1]; data[o * 4 + 2] = col[2]; data[o * 4 + 3] = 255; mask[o] = 1; } }
    // the islands' edges padded outward (no dark seams once the picture is made smaller), the rest one middle colour
    // (ring by ring from the painted edge: only the pixels next to it are looked at, not the whole picture each time)
    let ring = []; for (let o = 0; o < W * W; o++) if (mask[o]) { const x = o % W; if ((x > 0 && !mask[o - 1]) || (x < W - 1 && !mask[o + 1]) || (o >= W && !mask[o - W]) || (o < W * W - W && !mask[o + W])) ring.push(o); }
    // (inside an island every unpainted pixel is filled ring by ring from its painted neighbours, however far; outside the
    // islands 12 rings of padding)
    const inIsl = new Uint8Array(W * W); for (let f = 0; f < nT; f++) { const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2], ax = U[a * 2] * W, ay = U[a * 2 + 1] * W, bx = U[b * 2] * W, by = U[b * 2 + 1] * W, cx = U[c * 2] * W, cy = U[c * 2 + 1] * W;
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-12) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(W - 1, Math.ceil(Math.max(ay, by, cy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
        const l0 = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / den, l1 = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / den; if (l0 >= -1e-4 && l1 >= -1e-4 && 1 - l0 - l1 >= -1e-4) inIsl[y * W + x] = 1; } }
    for (let it = 0; ring.length && (it < 12 || ring.some(o => inIsl[o])); it++) { const add = [];
      for (const q of ring) { const x = q % W; for (const o of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) { if (o < 0 || o >= W * W || mask[o]) continue;
        mask[o] = 2; data[o * 4] = data[q * 4]; data[o * 4 + 1] = data[q * 4 + 1]; data[o * 4 + 2] = data[q * 4 + 2]; data[o * 4 + 3] = 255; add.push(o); } }
      ring = add; }
    { let r = 0, g2 = 0, b = 0, k = 0; for (let o = 0; o < W * W; o += 7) if (mask[o] === 1) { r += data[o * 4]; g2 += data[o * 4 + 1]; b += data[o * 4 + 2]; k++; } k = k || 1;
      for (let o = 0; o < W * W; o++) if (!mask[o]) { data[o * 4] = r / k; data[o * 4 + 1] = g2 / k; data[o * 4 + 2] = b / k; data[o * 4 + 3] = 255; } }
    dists.sort((a, b) => a - b); return { w: W, h: W, data, d95: dists.length ? dists[Math.floor(0.95 * (dists.length - 1))] : Infinity,
      placed: pk.placed ? { under: via.n ? via.under / via.n : 0, band: via.n ? via.band / via.n : 0 } : null };
  }
  // a ring drawn onto what is under it, slice by slice round a centre: each height's outline is moved to the under-surface's
  // outline plus `clear` (smoothed round the ring). A: points (moved), S: the surface under it; wy(y): 0..1 how much at each height
  function hugRing(A, S, opts) {
    const ybin = opts.ybin, nang = opts.nang, clear = opts.clear, med = !!opts.median, out = new Float32Array(A), byA = new Map(), byS = new Map();
    for (let i = 0; i < A.length / 3; i++) { const b = Math.floor(A[i * 3 + 1] / ybin); let l = byA.get(b); if (!l) byA.set(b, l = []); l.push(i); }
    for (let i = 0; i < S.length / 3; i++) { const b = Math.floor(S[i * 3 + 1] / ybin); let l = byS.get(b); if (!l) byS.set(b, l = []); l.push(i); }
    const pct = (arr, p) => { arr.sort((a, b) => a - b); return arr[Math.min(arr.length - 1, Math.floor(p * (arr.length - 1)))]; };
    for (const [b, ia] of byA) { const isS = [].concat(byS.get(b - 1) || [], byS.get(b) || [], byS.get(b + 1) || []); if (isS.length < 6) continue;
      let cx, cz; if (med) { cx = pct(isS.map(i => S[i * 3]), 0.5); cz = pct(isS.map(i => S[i * 3 + 2]), 0.5); } else { cx = 0; cz = 0; for (const i of isS) { cx += S[i * 3]; cz += S[i * 3 + 2]; } cx /= isS.length; cz /= isS.length; }
      const RA = Array.from({ length: nang }, () => []), RS = new Float64Array(nang).fill(NaN), bin = (x, z) => ((Math.floor((Math.atan2(z - cz, x - cx) + Math.PI) / (2 * Math.PI) * nang) % nang) + nang) % nang;
      for (const i of ia) RA[bin(A[i * 3], A[i * 3 + 2])].push(Math.hypot(A[i * 3] - cx, A[i * 3 + 2] - cz));
      for (const i of isS) { const k = bin(S[i * 3], S[i * 3 + 2]), r = Math.hypot(S[i * 3] - cx, S[i * 3 + 2] - cz); if (!(RS[k] >= r)) RS[k] = r; }
      const sh = new Float64Array(nang).fill(NaN); let nok = 0; for (let k = 0; k < nang; k++) if (RA[k].length && RS[k] === RS[k]) { sh[k] = RS[k] + clear - pct(RA[k], 0.05); nok++; }
      if (nok < Math.max(4, nang / 8)) continue;
      // missing angles filled round the ring, then smoothed over 7 bins (never in under a bump of what is under it: break ringsmooth)
      const fill = new Float64Array(nang); for (let k = 0; k < nang; k++) { if (sh[k] === sh[k]) { fill[k] = sh[k]; continue; } let l = 1; while (sh[(k - l + nang) % nang] !== sh[(k - l + nang) % nang]) l++; let r = 1; while (sh[(k + r) % nang] !== sh[(k + r) % nang]) r++; fill[k] = (sh[(k - l + nang) % nang] * r + sh[(k + r) % nang] * l) / (l + r); }
      const sm = new Float64Array(nang); for (let k = 0; k < nang; k++) { let v = 0; for (let d = -3; d <= 3; d++) v += fill[(k + d + nang) % nang]; sm[k] = v / 7; }
      for (const i of ia) { const ang = Math.atan2(A[i * 3 + 2] - cz, A[i * 3] - cx), k = bin(A[i * 3], A[i * 3 + 2]), s2 = (BRK === "ringsmooth" || opts.over === false ? sm[k] : Math.max(sm[k], fill[k])) * (opts.wy ? opts.wy(A[i * 3 + 1]) : 1); out[i * 3] += Math.cos(ang) * s2; out[i * 3 + 2] += Math.sin(ang) * s2; } }
    return out;
  }
  // the belt back on (22/27 Nov: belts pulled tight round the waist): moved to the new garment's belt band, then drawn onto
  // the cloth 1.5 mm off it all round (break belttight: left where it was cut)
  function fitBelt(A, clothX, band, u, clothT, field) {
    u = u || 1; let Q = new Float32Array(A); if (band) { let y = 0; for (let i = 1; i < Q.length; i += 3) y += Q[i]; const dy = (band[0] + band[1]) / 2 - y / (Q.length / 3); for (let i = 1; i < Q.length; i += 3) Q[i] += dy; }
    if (BRK === "belttight") return Q;
    let lo = Infinity, hi = -Infinity; for (let i = 1; i < Q.length; i += 3) { lo = Math.min(lo, Q[i]); hi = Math.max(hi, Q[i]); }
    const S = []; for (let i = 0; i < clothX.length; i += 3) if (clothX[i + 1] > lo - 0.01 * u && clothX[i + 1] < hi + 0.01 * u) S.push(clothX[i], clothX[i + 1], clothX[i + 2]);
    Q = hugRing(Q, new Float32Array(S), { ybin: 0.006 * u, nang: 64, clear: 0.0015 * u, median: true, over: !(clothT && field) });
    // and where a fold of the cloth still rises through it, that part of the belt is lifted onto the fold (break beltout)
    if (clothT && field && BRK !== "beltout") Q = gearOutside(Q, clothX, clothT, field, false, u, 0.0015);
    return Q;
  }
  // a boot drawn onto the leg from the ankle up (the sole and the foot keep their own shape), 2.5 mm off the skin; side: the
  // boot's leg (+1 / -1 in x); field: the body's field, to keep the boot out of the skin (break boottight)
  function fitBoot(A, bodyP, side, field, u) {
    u = u || 1; if (BRK === "boottight") return new Float32Array(A);
    let h = -Infinity, top = -Infinity; for (let i = 1; i < bodyP.length; i += 3) h = Math.max(h, bodyP[i]); for (let i = 1; i < A.length; i += 3) top = Math.max(top, A[i]);
    const S = []; for (let i = 0; i < bodyP.length; i += 3) if (Math.sign(bodyP[i]) === side && bodyP[i + 1] < top + 0.03 * u) S.push(bodyP[i], bodyP[i + 1], bodyP[i + 2]);
    const out = hugRing(A, new Float32Array(S), { ybin: 0.012 * u, nang: 32, clear: 0.0025 * u, wy: y => Math.max(0, Math.min(1, (y - 0.035 * h) / (0.03 * h))) });
    if (field) field.pushOut(out, 0.002 * u); return out;
  }
  // gear (strap, pelt, knife, bag) kept 4 mm outside the new cloth: bent pieces point by point, rigid ones moved whole (break gearout)
  function gearOutside(A, clothX, clothT, bodyF, rigid, u, clearAt) {
    u = u || 1; const out = new Float32Array(A); if (BRK === "gearout") return out;
    const grid = triGrid(clothX, clothT, 0.03 * u), clear = (clearAt || 0.004) * u, need = [], dirs = [], q = [0, 0, 0, 0];
    for (let i = 0; i < A.length / 3; i++) { const h = grid.nearest(A[i * 3], A[i * 3 + 1], A[i * 3 + 2], 2); if (!h) { need.push(0); dirs.push(0, 0, 0); continue; }
      const t = h[0], a = clothT[t * 3], b = clothT[t * 3 + 1], c = clothT[t * 3 + 2];
      let nx = (clothX[b * 3 + 1] - clothX[a * 3 + 1]) * (clothX[c * 3 + 2] - clothX[a * 3 + 2]) - (clothX[b * 3 + 2] - clothX[a * 3 + 2]) * (clothX[c * 3 + 1] - clothX[a * 3 + 1]);
      let ny = (clothX[b * 3 + 2] - clothX[a * 3 + 2]) * (clothX[c * 3] - clothX[a * 3]) - (clothX[b * 3] - clothX[a * 3]) * (clothX[c * 3 + 2] - clothX[a * 3 + 2]);
      let nz = (clothX[b * 3] - clothX[a * 3]) * (clothX[c * 3 + 1] - clothX[a * 3 + 1]) - (clothX[b * 3 + 1] - clothX[a * 3 + 1]) * (clothX[c * 3] - clothX[a * 3]); const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const w0 = 1 - h[1] - h[2], qx = w0 * clothX[a * 3] + h[1] * clothX[b * 3] + h[2] * clothX[c * 3], qy = w0 * clothX[a * 3 + 1] + h[1] * clothX[b * 3 + 1] + h[2] * clothX[c * 3 + 1], qz = w0 * clothX[a * 3 + 2] + h[1] * clothX[b * 3 + 2] + h[2] * clothX[c * 3 + 2];
      // outward: away from the body (the field's gradient at the cloth point)
      const sm = [0, 0, 0, 0]; bodyF.sample(qx, qy, qz, sm); if (nx * sm[1] + ny * sm[2] + nz * sm[3] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      // a point more than 4 cm behind the cloth is beside it, not sunk into it (a bag hanging past the skirt's side; counted, one
      // pushed the woman's bag 37 cm off a generated body; break gearfar), and a rigid piece moves at most 2.5 cm
      const hgt = (A[i * 3] - qx) * nx + (A[i * 3 + 1] - qy) * ny + (A[i * 3 + 2] - qz) * nz; need.push(hgt < -0.04 * u && BRK !== "gearfar" ? 0 : Math.max(0, clear - hgt)); dirs.push(nx, ny, nz); }
    if (rigid) { const s = need.filter(v => v > 0).sort((a, b) => a - b); if (!s.length) return out; const mv = Math.min(BRK === "gearfar" ? Infinity : 0.025 * u, s[Math.floor(0.98 * (s.length - 1))]); let mx = 0, my = 0, mz = 0; for (let i = 0; i < need.length; i++) if (need[i] > 0) { mx += dirs[i * 3]; my += dirs[i * 3 + 1]; mz += dirs[i * 3 + 2]; } const l = Math.hypot(mx, my, mz) || 1;
      for (let i = 0; i < out.length; i += 3) { out[i] += mx / l * mv; out[i + 1] += my / l * mv; out[i + 2] += mz / l * mv; } return out; }
    for (let i = 0; i < need.length; i++) { out[i * 3] += dirs[i * 3] * need[i]; out[i * 3 + 1] += dirs[i * 3 + 1] * need[i]; out[i * 3 + 2] += dirs[i * 3 + 2] * need[i]; }
    return out;
  }
  // measures for the checks: per slice round the centre, the gap between a ring and the surface under it (p50, p90, inside share)
  function ringGap(A, S, ybin, nang) {
    const gaps = []; let inside = 0, tot = 0, byS = new Map(); for (let i = 0; i < S.length / 3; i++) { const b = Math.floor(S[i * 3 + 1] / ybin); let l = byS.get(b); if (!l) byS.set(b, l = []); l.push(i); }
    const byA = new Map(); for (let i = 0; i < A.length / 3; i++) { const b = Math.floor(A[i * 3 + 1] / ybin); let l = byA.get(b); if (!l) byA.set(b, l = []); l.push(i); }
    for (const [b, ia] of byA) { const is = byS.get(b) || []; if (is.length < 6) continue; let cx = 0, cz = 0; for (const i of is) { cx += S[i * 3]; cz += S[i * 3 + 2]; } cx /= is.length; cz /= is.length;
      const bin = (x, z) => ((Math.floor((Math.atan2(z - cz, x - cx) + Math.PI) / (2 * Math.PI) * nang) % nang) + nang) % nang, RA = new Float64Array(nang).fill(Infinity), RS = new Float64Array(nang).fill(-Infinity);
      for (const i of ia) { const k = bin(A[i * 3], A[i * 3 + 2]); RA[k] = Math.min(RA[k], Math.hypot(A[i * 3] - cx, A[i * 3 + 2] - cz)); }
      for (const i of is) { const k = bin(S[i * 3], S[i * 3 + 2]); RS[k] = Math.max(RS[k], Math.hypot(S[i * 3] - cx, S[i * 3 + 2] - cz)); }
      for (let k = 0; k < nang; k++) if (RA[k] < Infinity && RS[k] > -Infinity) { const g = RA[k] - RS[k]; gaps.push(g); tot++; if (g < -0.0005) inside++; } }
    gaps.sort((a, b) => a - b); const q = p => gaps.length ? gaps[Math.floor(p * (gaps.length - 1))] : NaN;
    return { p50: q(0.5), p90: q(0.9), insideShare: tot ? inside / tot : 1, n: tot };
  }

  // Stage 6 in one call (the page, the cast run and the checks all use this): the new garment's picture laid out and its paint
  // carried from the painted garment, the belts drawn onto its belt band, the boots onto the legs and the gear kept outside it.
  // inp: { D, u, g (makeGarment's result), body: {P, T}, paint: {P, T, UV, img} or null, belts: [P], boots: [P], gear: [{P, T, rigid}], sz }
  // who wears the gear (strap, pelt, knife, bag, herbs): 27 Nov "the child gets no gear", "the elder gets only a belt", "everyone
  // all get boots": men and women wear all of it, elders and children none; belts and boots everyone (break gearall)
  const GEAR_BY_WEARER = { man: true, woman: true, elder: false, child: false };
  function wearsGear(wearer) { return BRK === "gearall" || !wearer || GEAR_BY_WEARER[wearer] !== false; }
  // a body under 1.45 m (in the model's metres) is taken for a child until told otherwise
  function guessWearer(P, u) { let lo = Infinity, hi = -Infinity; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return (hi - lo) / (u || 1) < 1.45 ? "child" : "man"; }
  // the same for a grown figure's build: a woman's trunk is widest at the hips, a man's is as wide under the arms (the width under the
  // arms over the widest below the waist: women 0.75 to 0.82, men 0.93 to 1.00 on the test models and the game's generated bodies, 22 Dec
  // 2026: every grown body was taken for a man, so a woman was handed the man's outfit; break womanread)
  function readWearer(D, P, T, u) {
    const w = guessWearer(P, u); if (w === "child" || BRK === "womanread") return w;
    // (a body with no legs or arms to be found, a test block or half a figure, is read by its height alone; test/pin_checks.js)
    let L; try { L = bodyLandmarks(new D.BodyField(P, T, 0.01 * u, 0.15 * u), u, P); } catch (e) { return w; } let hip = 0; for (let y = L.crotch + 0.02 * L.H; y < L.crotch + 0.09 * L.H; y += 0.01 * L.H) hip = Math.max(hip, L.half(y));
    return L.half(L.armpit - 0.02 * L.H) < 0.875 * hip ? "woman" : w;
  }
  // paint by place on the garment (Clothe: the paint is a reference's, on another body). Each point of the new garment is taken
  // to the place on the reference garment at the same height between the bodies' marks (floor, armpit, neck) and the same
  // direction round the body; the paint is then carried there, on the reference's own body. (Before: carried by the nearest
  // point to the reference warped onto this body, which the graded garment does not follow: it flares and hangs elsewhere, so
  // the paint came out in facets and the hem's border in blobs; Joel 1 Dec "why does the paint come out so bad"; break paintplace)
  // Cloth facing up or down (a shoulder's top) has no one place round the body: it keeps the warped nearest point.
  function placeOnRef(Pn, Tn, Ln, ref, Lr) {
    const n = Pn.length / 3, out = new Float32Array(Pn.length), kr = [[Ln.ly, Lr.ly], [Ln.armpit, Lr.armpit], [Ln.neck, Lr.neck]];
    const mapY = y => { if (y <= kr[0][0]) return kr[0][1] + (y - kr[0][0]) * Lr.H / Ln.H; for (let k = 1; k < 3; k++) if (y <= kr[k][0]) { const t = (y - kr[k - 1][0]) / (kr[k][0] - kr[k - 1][0]); return kr[k - 1][1] + t * (kr[k][1] - kr[k - 1][1]); } return kr[2][1] + (y - kr[2][0]) * Lr.H / Ln.H; };
    const cN = Ln.mid(Ln.armpit - 0.12 * Ln.H), cR = Lr.mid(Lr.armpit - 0.12 * Lr.H), rr = (Lr.half(Lr.armpit + 0.01 * Lr.H) || 1) / (Ln.half(Ln.armpit + 0.01 * Ln.H) || 1);
    // the reference's outer surface as a table of height and direction round its body: each cell the outermost point there
    const RP = ref.P, RT = ref.T, dy = 0.003 * Lr.H, NA = 720; let y0 = Infinity, y1 = -Infinity; for (let i = 1; i < RP.length; i += 3) { y0 = Math.min(y0, RP[i]); y1 = Math.max(y1, RP[i]); }
    const NY = Math.max(1, Math.ceil((y1 - y0) / dy) + 1), best = new Float32Array(NY * NA).fill(-1), pt = new Float32Array(NY * NA * 3), TW = Math.PI * 2;
    const ang = (x, z, c) => Math.atan2(z - c[1], x - c[0]);
    for (let t = 0; t < RT.length; t += 3) { const a = RT[t] * 3, b = RT[t + 1] * 3, c = RT[t + 2] * 3;
      const e1 = [RP[b] - RP[a], RP[b + 1] - RP[a + 1], RP[b + 2] - RP[a + 2]], e2 = [RP[c] - RP[a], RP[c + 1] - RP[a + 1], RP[c + 2] - RP[a + 2]], nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0], nl = Math.hypot(nx, ny, nz);
      if (!nl || Math.abs(ny / nl) > 0.7) continue;
      const V = [a, b, c].map(i => [RP[i + 1], ang(RP[i], RP[i + 2], cR), RP[i], RP[i + 2]]); for (let k = 1; k < 3; k++) { while (V[k][1] - V[0][1] > Math.PI) V[k][1] -= TW; while (V[k][1] - V[0][1] < -Math.PI) V[k][1] += TW; }
      const ylo = Math.min(V[0][0], V[1][0], V[2][0]), yhi = Math.max(V[0][0], V[1][0], V[2][0]), alo = Math.min(V[0][1], V[1][1], V[2][1]), ahi = Math.max(V[0][1], V[1][1], V[2][1]);
      const den = (V[1][0] - V[2][0]) * (V[0][1] - V[2][1]) + (V[2][1] - V[1][1]) * (V[0][0] - V[2][0]); if (Math.abs(den) < 1e-14) continue;
      for (let iy = Math.floor((ylo - y0) / dy); iy <= Math.ceil((yhi - y0) / dy); iy++) { if (iy < 0 || iy >= NY) continue; const yy = y0 + iy * dy;
        for (let ia = Math.floor(alo / TW * NA); ia <= Math.ceil(ahi / TW * NA); ia++) { const aa = ia / NA * TW;
          const w0 = ((V[1][0] - V[2][0]) * (aa - V[2][1]) + (V[2][1] - V[1][1]) * (yy - V[2][0])) / den, w1 = ((V[2][0] - V[0][0]) * (aa - V[2][1]) + (V[0][1] - V[2][1]) * (yy - V[2][0])) / den, w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
          const x = w0 * V[0][2] + w1 * V[1][2] + w2 * V[2][2], z = w0 * V[0][3] + w1 * V[1][3] + w2 * V[2][3], r = Math.hypot(x - cR[0], z - cR[1]), cell = iy * NA + (((ia % NA) + NA) % NA);
          if (r > best[cell]) { best[cell] = r; pt[cell * 3] = x; pt[cell * 3 + 1] = yy; pt[cell * 3 + 2] = z; } } } }
    // each new point's facing (from its triangles), then its place
    const N = new Float32Array(n * 3); for (let t = 0; t < Tn.length; t += 3) { const a = Tn[t] * 3, b = Tn[t + 1] * 3, c = Tn[t + 2] * 3, e1 = [Pn[b] - Pn[a], Pn[b + 1] - Pn[a + 1], Pn[b + 2] - Pn[a + 2]], e2 = [Pn[c] - Pn[a], Pn[c + 1] - Pn[a + 1], Pn[c + 2] - Pn[a + 2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; for (const v of [a, b, c]) { N[v] += nx; N[v + 1] += ny; N[v + 2] += nz; } }
    let placed = 0;
    for (let i = 0; i < n; i++) { const x = Pn[i * 3], y = Pn[i * 3 + 1], z = Pn[i * 3 + 2], y2 = mapY(y), nl = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
      // (the warped place: the fallback, and where the cloth faces up or down)
      out[i * 3] = cR[0] + (x - cN[0]) * rr; out[i * 3 + 1] = y2; out[i * 3 + 2] = cR[1] + (z - cN[1]) * rr;
      if (Math.abs(N[i * 3 + 1] / nl) > 0.7) continue;
      const iy = Math.round((y2 - y0) / dy), ia = Math.round(ang(x, z, cN) / TW * NA); let hit = -1;
      for (let r = 0; r <= 3 && hit < 0; r++) for (let dyi = -r; dyi <= r && hit < 0; dyi++) for (let dai = -r; dai <= r; dai++) { if (Math.max(Math.abs(dyi), Math.abs(dai)) !== r) continue; const yy = iy + dyi; if (yy < 0 || yy >= NY) continue;
        const cell = yy * NA + ((((ia + dai) % NA) + NA) % NA); if (best[cell] >= 0) { hit = cell; break; } }
      if (hit < 0) continue; out[i * 3] = pt[hit * 3]; out[i * 3 + 1] = pt[hit * 3 + 1]; out[i * 3 + 2] = pt[hit * 3 + 2]; placed++; }
    return { P: out, placed };
  }
  function finishGarment(inp) {
    const u = inp.u || 1, g = inp.g, F = new inp.D.BodyField(inp.body.P, inp.body.T, 0.01 * u, 0.15 * u), say = inp.onStep || (() => {});
    say(inp.band ? "Painting the band's cloth onto the new garment" : inp.paint ? "Carrying your paint onto the new garment" : "Laying out the garment's picture", 0.9);
    const pack = packPanels(g.x, g.T, g.uv, g.side); let pk = pack, pF = F;
    // a reference's paint (Clothe): carried by place, on the reference's own body
    if (inp.paint && inp.paint.ref && BRK !== "paintplace") { const R = inp.paint.ref, RF = new inp.D.BodyField(R.body.P, R.body.T, 0.01 * u, 0.15 * u);
      const pl = placeOnRef(pack.P, pack.T, bodyLandmarks(F, u, inp.body.P), { P: inp.paint.P, T: inp.paint.T }, bodyLandmarks(RF, u, R.body.P));
      pk = Object.assign({}, pack, { P: pl.P, placed: true }); pF = RF; }   // (the garment itself stays where it hangs)
    // (the band's paint, when asked for, in place of the cut's or the reference's: every garment of the band from one swatch)
    const pic = inp.band && inp.band.swatch ? bandPaint(g, pack, inp.band.swatch, Object.assign({ sz: inp.sz || 2048, u }, inp.band)) : inp.paint ? carryPaint(pk, inp.paint, inp.sz || 2048, u, pF) : null;
    if ((inp.belts || []).length) say("Drawing the belt tight", 0.95);
    // every accessory goes through the fit core's one entry when it is loaded (it measures each fit: inside the body, showing
    // through, gap, stretch, wall thickness, rigid error; fitting plan step 4), else the fits below directly
    const FC = typeof module !== "undefined" && module.exports ? (() => { try { return require("./fit_core.js"); } catch (e) { return null; } })() : root.FitCore;
    let Hb = 0; if (FC) { let lo = Infinity, hi = -Infinity; for (let i = 1; i < inp.body.P.length; i += 3) { lo = Math.min(lo, inp.body.P[i]); hi = Math.max(hi, inp.body.P[i]); } Hb = hi - lo; }
    const reports = [];
    // every accessory through the fit core's batch when it is loaded (boots, belts, soft pieces, then the gear riding what it
    // touched as drawn; fitting plan step 7), else the old fits directly (break nofitcore)
    const wears = wearsGear(inp.wearer); let belts, boots, gear;
    if (FC && BRK !== "nofitcore") {
      const items = [].concat((inp.belts || []).map((A, k) => ({ kind: "belt", P: A, T: (inp.beltsT || [])[k], name: "belt " + (k + 1) })), (inp.boots || []).map((A, k) => ({ kind: "footwear", P: A, T: (inp.bootsT || [])[k], name: "boot " + (k + 1) })),
        wears ? (inp.gear || []).map((q, k) => ({ kind: q.kind || "gear", P: q.P, T: q.T, rigid: !!q.rigid, name: q.name || "gear " + (k + 1) })) : []);
      if ((inp.boots || []).length) say("Fitting the boots, the belt and the gear", 0.97);
      const r = FC.fitBatch(items, { u, cloth: { x: g.x, T: g.T, belt: g.belt }, body: { P: inp.body.P, T: inp.body.T, field: F, H: Hb } });
      const nb = (inp.belts || []).length, nt = (inp.boots || []).length; r.reports.forEach(m => { if (m) reports.push(m); });
      belts = r.P.slice(0, nb); boots = r.P.slice(nb, nb + nt); gear = wears ? r.P.slice(nb + nt) : (inp.gear || []).map(() => null);
    } else {
      belts = (inp.belts || []).map(A => fitBelt(A, g.x, g.belt, u, g.T, F));
      if ((inp.boots || []).length) say("Fitting the boots to the legs", 0.97);
      boots = (inp.boots || []).map(A => { let mx = 0; for (let i = 0; i < A.length; i += 3) mx += A[i]; return fitBoot(A, inp.body.P, Math.sign(mx) || 1, F, u); });
      if ((inp.gear || []).length && wears) say("Putting the gear on over it", 0.99);
      gear = (inp.gear || []).map(q => !wears ? null : gearOutside(q.P, g.x, g.T, F, !!q.rigid, u));   // (null: left off)
    }
    return { pack, picture: pic, belts, boots, gear, reports };
  }

  // the page's step: the new garment made, then finished (Stage 6) when inp.finish is given: { paint, belts, boots, gear, sz }
  function makeAndFinish(inp) {
    const g = makeGarment(inp); if (inp.readOnly) return { read: g }; if (!inp.finish) return { g };
    const fin = finishGarment(Object.assign({ D: inp.D, u: inp.u, g, body: inp.body, onStep: inp.onStep }, inp.finish));
    return { g, fin };
  }

  // Stage 7: a piece worn on one body carried onto another of the same make (the body generator's bodies share one mesh):
  // each point rides the nearest triangle of the first body (its place on it and its height off it) to the same triangle of
  // the second, the height scaled with that triangle's size; a rigid piece (knife, bag) is moved whole, as its middle rides
  // (break accbind: the piece left where it was on the first body)
  function carryOnBody(A, P0, P1, T, rigid, u) {
    u = u || 1; const out = new Float32Array(A); if (BRK === "accbind") return out;
    const grid = triGrid(P0, T, 0.03 * u), ride = (x, y, z, o) => { const h = grid.nearest(x, y, z, 6); if (!h) { o[0] = x; o[1] = y; o[2] = z; return; }
      const t = h[0], a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], w0 = 1 - h[1] - h[2];
      const fr = (P, k) => [0, 1, 2].map(i => w0 * P[a * 3 + i] + h[1] * P[b * 3 + i] + h[2] * P[c * 3 + i]);
      const nrm = P => { const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(n[0], n[1], n[2]) || 1e-12; return [n[0] / l, n[1] / l, n[2] / l, l]; };
      const q0 = fr(P0), q1 = fr(P1), n0 = nrm(P0), n1 = nrm(P1), d = [x - q0[0], y - q0[1], z - q0[2]], hgt = d[0] * n0[0] + d[1] * n0[1] + d[2] * n0[2];
      const k = Math.sqrt(n1[3] / n0[3]), tan = [d[0] - hgt * n0[0], d[1] - hgt * n0[1], d[2] - hgt * n0[2]];
      for (let i = 0; i < 3; i++) o[i] = q1[i] + tan[i] * k + n1[i] * hgt * k; };
    const o = [0, 0, 0];
    if (rigid) { let cx = 0, cy = 0, cz = 0; const n = A.length / 3; for (let i = 0; i < n; i++) { cx += A[i * 3]; cy += A[i * 3 + 1]; cz += A[i * 3 + 2]; } cx /= n; cy /= n; cz /= n;
      // a rigid piece (bag, knife, herbs) keeps its shape but is sized with the body: height ratio of the two bodies (break carryscale)
      const hy = P => { let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { if (P[i] < lo) lo = P[i]; if (P[i] > hi) hi = P[i]; } return hi - lo; };
      const sc = BRK === "carryscale" ? 1 : hy(P1) / hy(P0);
      ride(cx, cy, cz, o); for (let i = 0; i < n; i++) { out[i * 3] = o[0] + (A[i * 3] - cx) * sc; out[i * 3 + 1] = o[1] + (A[i * 3 + 1] - cy) * sc; out[i * 3 + 2] = o[2] + (A[i * 3 + 2] - cz) * sc; } return out; }
    for (let i = 0; i < A.length / 3; i++) { ride(A[i * 3], A[i * 3 + 1], A[i * 3 + 2], o); out[i * 3] = o[0]; out[i * 3 + 1] = o[1]; out[i * 3 + 2] = o[2]; }
    return out;
  }
  // ---------- whole outfits: the six climate bases (Joel, 11 and 22 Nov 2026, option C: a base for each climate, man, woman, child) ----------
  // from the skin out; each layer: pattern, fit (How close), tailor (length as a share of height, flare, belt), cloth and dye. The
  // outlines (hem height, flare, sleeves, cape, hood) are the approved culture dress design's, the dyes its Stone Age sheet's
  const OUTFITS = (() => {
    const L = (pattern, fit, cloth, dye, tailor) => ({ pattern, fit, cloth, dye, tailor: tailor || null }), red = [140, 60, 38], fur = (l, ...edges) => Object.assign(l, { fur: edges }), wraps = (l, dye, wide) => Object.assign(l, { wraps: { dye, wide } }), end = (l, wide) => Object.assign(l, { end: { wide } }), cap = (cloth, dye, high, band) => Object.assign(L("gored_cap", 0, cloth, dye, high ? { high } : null), band ? { band } : {}), tie = (cloth, dye, wide) => L("sash", 0, cloth, dye, { wide });
    return {
      temperate: { name: "Temperate", man: [L("trousers", 0.5, "hide", [138, 118, 84]), L("t_tunic", 0.5, "linen", red, { hem: 0.38, flare: 1.12, belt: true }), tie("hide", [92, 68, 44], 0.045)], woman: [L("shift", 0.75, "linen", red, { hem: 0.17, flare: 1.12, belt: true }), tie("hide", [92, 68, 44], 0.045)], child: [L("t_tunic", 0.5, "linen", red, { hem: 0.36, flare: 1.12, belt: true }), tie("hide", [92, 68, 44], 0.032)] },
      grassland: { name: "Grassland", man: [L("trousers", 0, "hide", [104, 84, 60]), L("t_tunic", 0.5, "wool", [196, 176, 140], { hem: 0.18, flare: 2, belt: true }), end(tie("wool", [70, 118, 148], 0.07), 0.07), cap("wool", [196, 176, 140], 1.45, [70, 118, 148])], woman: [L("trousers", 0, "hide", [104, 84, 60]), L("t_tunic", 0.75, "wool", [196, 176, 140], { hem: 0.18, flare: 2, belt: true }), end(tie("wool", [70, 118, 148], 0.07), 0.07), cap("wool", [196, 176, 140], 1.45, [70, 118, 148])], child: [L("trousers", 0, "hide", [104, 84, 60]), L("t_tunic", 0.5, "wool", [196, 176, 140], { hem: 0.3, flare: 1.8, belt: true }), end(tie("wool", [70, 118, 148], 0.05), 0.05), cap("wool", [196, 176, 140], 1.45, [70, 118, 148])] },
      hot_dry: { name: "Hot and dry", man: [L("long_robe", 0.75, "linen", [200, 176, 124], { hem: 0.05, flare: 2.3, belt: true }), tie("hide", [92, 68, 44], 0.045), L("hood_with_cape", 0, "linen", [150, 142, 130])], woman: [L("long_robe", 0.75, "linen", [200, 176, 124], { hem: 0.05, flare: 2.3, belt: true }), tie("hide", [92, 68, 44], 0.045), L("hood_with_cape", 0, "linen", [150, 142, 130])], child: [L("long_robe", 0.75, "linen", [200, 176, 124], { hem: 0.36, flare: 1.8, belt: true }), tie("hide", [92, 68, 44], 0.032), L("hood_with_cape", 0, "linen", [150, 142, 130])] },
// (one piece of cloth: until 22 Dec 2026 a wrap skirt with a one-strap top of its own over it, which read as a toga cut in two)
      hot_wet: { name: "Hot and wet", man: [L("wrap_mantle", 0, "linen", [226, 220, 198], { hem: 0.3 }), tie("linen", [62, 104, 140], 0.05), cap("linen", [62, 104, 140])], woman: [L("wrap_mantle", 0, "linen", [226, 220, 198], { hem: 0.25 }), tie("linen", [62, 104, 140], 0.05), cap("linen", [62, 104, 140])], child: [Object.assign(L("t_tunic", 0.3, "linen", [206, 192, 160], { hem: 0.35, flare: 1.05, sleeve: 0.3, belt: BRK !== "underbelt" }), { below: true }), L("wrap_mantle", 0, "linen", [226, 220, 198], { hem: 0.32 }), tie("linen", [62, 104, 140], 0.05), cap("linen", [62, 104, 140])] },
      mountain: { name: "Mountain", man: [wraps(L("leggings", 0.5, "wool", [92, 82, 70]), [120, 116, 110], 0.062), L("t_tunic", 0.5, "wool", [96, 84, 70], { hem: 0.31, flare: 1.15, belt: true }), tie("hide", [92, 68, 44], 0.045), L("shoulder_cape", 0, "hide", [124, 112, 96]), cap("wool", [104, 106, 108])], woman: [wraps(L("leggings", 0.5, "wool", [92, 82, 70]), [120, 116, 110], 0.062), L("t_tunic", 0.75, "wool", [96, 84, 70], { hem: 0.31, flare: 1.15, belt: true }), tie("hide", [92, 68, 44], 0.045), L("shoulder_cape", 0, "hide", [124, 112, 96]), cap("wool", [104, 106, 108])], child: [wraps(L("leggings", 0.5, "wool", [92, 82, 70]), [120, 116, 110], 0.045), L("t_tunic", 0.5, "wool", [96, 84, 70], { hem: 0.36, flare: 1.15, belt: true }), tie("hide", [92, 68, 44], 0.032), L("shoulder_cape", 0, "hide", [124, 112, 96]), cap("wool", [104, 106, 108])] },
      cold_forest: { name: "Cold forest", man: [L("trousers", 0, "hide", [100, 82, 66]), fur(L("t_tunic", 0.25, "hide", [104, 92, 62], { hem: 0.25, flare: 1.25, belt: true }), "hem", "cuffs"), tie("hide", [92, 68, 44], 0.045), fur(L("fitted_hood", 0, "hide", [104, 92, 62]), "face")], woman: [L("trousers", 0, "hide", [100, 82, 66]), fur(L("t_tunic", 0.5, "hide", [104, 92, 62], { hem: 0.25, flare: 1.25, belt: true }), "hem", "cuffs"), tie("hide", [92, 68, 44], 0.045), fur(L("fitted_hood", 0, "hide", [104, 92, 62]), "face")], child: [L("trousers", 0, "hide", [100, 82, 66]), fur(L("t_tunic", 0.25, "hide", [104, 92, 62], { hem: 0.33, flare: 1.25, belt: true }), "hem", "cuffs"), tie("hide", [92, 68, 44], 0.032), fur(L("fitted_hood", 0, "hide", [104, 92, 62]), "face")] },
    };
  })();
  // what is on the feet (ShoeCore; 22 Dec 2026, Joel: "stone age so all would be fairly simple hide boots or sandals"): sandals where it
  // is hot, the one-piece laced shoe on open ground, boots in the mountains, tall ones edged with fur in the cold; it is sewn on with
  // the other trims (TrimCore.forOutfit), and trousers go into a boot
  const SHOES = { temperate: { kind: "hide_shoe" }, grassland: { kind: "hide_shoe" }, hot_dry: { kind: "hide_sandal" }, hot_wet: { kind: "hide_sandal" }, mountain: { kind: "hide_boot", to: 0.115 }, cold_forest: { kind: "hide_boot", to: 0.2, fur: true } };
  const shod = (climate, list) => { list.forEach(l => { delete l.shoes; }); if (list.length && BRK !== "barefoot") list[0].shoes = Object.assign({ dye: [112, 84, 56] }, SHOES[climate]); return list; };
  for (const c in OUTFITS) for (const w of ["man", "woman", "child"]) if (OUTFITS[c][w]) shod(c, OUTFITS[c][w]);
  // ---------- professions (22 Dec 2026, Joel: "start building the different professions outfits ... For every profession, there is a
  // different variation of the garb based on their climate", Stone Age and Villager Age only) ----------
  // The culture dress plan's three layers (Joel, 11 Nov 2026: "the professions dictate the overall type of attire. this is then
  // modified by where the culture lives for the 'fit' and then we need a distinct color scheme for each culture"): the climate's base
  // garb is the fit, the profession changes its length and sleeves and puts its own garment on, the people's three colours dye it.
  // The Stone Age is hide, and bark cloth where it is hot, stained toward the colour with the colour painted on the edges; the Villager
  // Age is woven and dyed through. What is carried (spear, hoe, basket, net, staff, beads) is made elsewhere. Break jobsame (no change)
  const JOBS = { hunter: "Hunter", farmer: "Farmer", crafter: "Crafter", fisher: "Fisher", healer: "Healer", keeper: "Keeper", elder: "Elder" }, AGES = { stone: "Stone Age", villager: "Villager Age" };
  // each climate's people in the plan's own sheet: main, second, accent (Data/Dress/culture_dress.json), and undyed hide there
  const PEOPLES = { temperate: { name: "Your people", main: [156, 74, 46], second: [217, 185, 138], accent: [242, 227, 192], bare: [176, 142, 98] }, grassland: { name: "Ombek", main: [216, 205, 180], second: [123, 90, 60], accent: [92, 155, 196], bare: [189, 162, 122] }, hot_dry: { name: "Ashe", main: [205, 176, 122], second: [168, 159, 142], accent: [30, 27, 26], bare: [201, 180, 140] },
    hot_wet: { name: "Ilvane", main: [237, 230, 211], second: [62, 108, 143], accent: [217, 138, 106], bare: [205, 191, 148] }, mountain: { name: "Corvath", main: [61, 63, 69], second: [122, 125, 130], accent: [163, 38, 42], bare: [154, 123, 86] }, cold_forest: { name: "Velka", main: [91, 90, 60], second: [122, 99, 72], accent: [217, 214, 204], bare: [122, 99, 72] } };
  function jobOutfit(climate, job, age, who) {
    const set = OUTFITS[climate], base = set && (set[who] || set[/woman/.test(who || "") ? "woman" : "man"]), child = !!set && base === set.child; if (!base) throw new Error("no climate called " + climate); if (!JOBS[job]) throw new Error("no profession called " + job); if (!AGES[age]) throw new Error("no age called " + age);
    const C = PEOPLES[climate], stone = age === "stone", hot = /^hot/.test(climate), mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k)), sh = (a, k) => a.map(v => Math.round(v * k)), strong = c => stone ? mix(C.bare, c, 0.75) : c;
    const cloth = stone ? (hot ? "felt" : "hide") : /hot|temperate/.test(climate) ? "linen" : "wool", main = stone ? mix(C.bare, C.main, 0.38) : C.main, second = stone ? mix(sh(C.bare, 0.75), C.second, 0.25) : C.second, accent = strong(C.accent), HIDE = [169, 133, 92], belt = sh(HIDE, 0.6);
    const J = BRK === "jobsame" ? "" : child ? "child" : job, long = J === "keeper" || J === "elder", woman = base === set.woman, robe = /keeper|elder/.test(J) && climate !== "hot_wet", out = [];
    // (how high each hem ends, a share of the body's height: the hunter's and the fisher's up out of the way, the healer's low, the keeper's and the elder's near the ground)
    const H0 = { temperate: 0.38, grassland: 0.18, hot_dry: 0.05, hot_wet: woman ? 0.25 : 0.3, mountain: 0.31, cold_forest: 0.25 }[climate], hem = J === "hunter" ? { grassland: 0.26, hot_dry: 0.3, hot_wet: 0.36, temperate: 0.41 }[climate] || H0 + 0.07 : J === "fisher" ? 0.38 : J === "healer" ? Math.min(H0, 0.17) : long ? 0.05 : J === "crafter" && climate === "temperate" ? 0.36 : H0;
    const paint = (l, ink) => Object.assign(l, stone || ink ? { paint: { kind: "strokes", ink: ink || strong(C.main) } } : {}), L = (pattern, fit, cl, dye, tailor) => ({ pattern, fit, cloth: cl, dye, tailor: tailor || null });
    const bareLegs = J === "fisher" && !/mountain|cold/.test(climate), rolled = /farmer|crafter/.test(J) && climate !== "cold_forest" || J === "hunter" && climate !== "cold_forest";
    for (const b of base) {
      const l = Object.assign({}, b, { tailor: b.tailor && Object.assign({}, b.tailor) }), k = b.pattern;
      if (/trousers|leggings/.test(k)) { if (bareLegs) continue; l.cloth = stone || climate === "cold_forest" ? "hide" : cloth; l.dye = climate === "cold_forest" ? [100, 82, 66] : stone ? sh(second, 0.9) : sh(second, climate === "grassland" ? 1 : 0.85); if (l.wraps) l.wraps = Object.assign({}, l.wraps, { dye: sh(second, 1.12) }, stone ? { cloth: "hide" } : {}); }
      // (the one-piece wrap is open down one side: a child has a plain, undyed tunic of its own under it, so is covered all round; break wrapbare)
      else if (l.below) { if (BRK === "wrapbare") continue; l.cloth = cloth; l.dye = stone ? C.bare : mix(C.bare, C.main, 0.5); }
      else if (/tunic|shift|long_robe|wrap_mantle/.test(k)) {
        if (woman && k === "shift" && /hunter|fisher/.test(J)) { l.pattern = "t_tunic"; if (!bareLegs) out.push(L("trousers", 0, stone ? "hide" : cloth, sh(second, 0.85))); }
        if (robe && k !== "long_robe") { l.pattern = "long_robe"; l.fit = 0.75; l.tailor.flare = climate === "grassland" ? 1.8 : 1.35; }
        l.cloth = cloth; l.dye = main; if (!child) l.tailor.hem = l.pattern === "shift" && !/healer/.test(J) ? Math.min(hem, 0.2) : hem; if (rolled && l.pattern !== "wrap_mantle") l.tailor.sleeve = J === "hunter" ? 0.45 : 0.52; if (!l.fur) paint(l);
        // (no wraps are wound under a robe that hides the shins: they only showed as lumps through it)
        if (l.tailor.hem < 0.2) for (const z of out) delete z.wraps;
        if (J === "hunter") l.guards = { dye: sh(HIDE, 0.7) }; if (J === "keeper") l.stole = { cloth: stone ? "felt" : "linen", dye: accent, to: 0.09, wide: 0.085 }; }
      else if (k === "sash") { if (J === "keeper" && BRK !== "stoleend") delete l.end;   // (its hanging end lay under the stole and cut through it; break stoleend)
        if (climate === "grassland") l.dye = accent; else if (climate === "hot_wet") l.dye = second; else l.dye = belt; if (l.cloth !== "hide") l.cloth = stone ? "felt" : l.cloth;
        // (an apron ends above a fur hem: the fur came through it; break apronfur)
        // (the apron goes on before the belt; the yoke, the cloak and its mantle after it)
        if (J === "crafter") out.push(Object.assign(L("apron", 0, stone ? "hide" : "leather", sh(HIDE, 0.82), { hem: climate === "cold_forest" && BRK !== "apronfur" ? hem + 0.06 : Math.min(0.27, hem + (hem < 0.2 ? 0.1 : 0)) }), { straps: { wide: 0.045 } })); }
      else if (k === "shoulder_cape") { if (/crafter|healer|keeper|elder/.test(J)) continue; l.cloth = stone ? "hide" : "wool"; l.dye = second; }
      else if (k === "gored_cap") { l.cloth = stone ? "hide" : cloth === "linen" ? "linen" : "wool"; l.dye = climate === "grassland" ? main : sh(second, 0.95); if (l.band) l.band = accent; }
      else if (k === "hood_with_cape") { l.cloth = cloth; l.dye = second; }
      else if (k === "fitted_hood") { l.cloth = cloth; l.dye = main; }
      out.push(l);
      if (k === "sash" && J === "healer") out.push(L("shoulder_cape", 0, stone ? (hot ? "felt" : "hide") : cloth, accent, climate === "cold_forest" ? { long: 0.62, neck: 1.3 } : { long: 0.62 }));
      if (k === "sash" && J === "elder") out.push(paint(L("roman_cloak", 0, stone ? (hot ? "felt" : "hide") : cloth, second, { hem: 0.07 }), accent), L("shoulder_cape", 0, "fur", [110, 88, 70], { long: 0.55, neck: 1.3 }));
    }
    // (from the skin out: a coat's own hood goes on before the yoke or the cloak that lies over its foot; break hoodlast)
    return shod(climate, BRK === "hoodlast" ? out : out.map((l, i) => [layerOf(l.pattern), i, l]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(q => q[2]));
  }
  // how far out each pattern is worn: a new garment goes over everything on the body with a lower number, and under the rest
  const LAYER = { trousers: 0, leggings: 0, shorts: 0, wrap_skirt: 1, wrap_mantle: 2.5, tabard: 3, apron: 3.5, sash: 4, fitted_hood: 4.4, roman_cloak: 4.5, shoulder_cape: 5, hood_with_cape: 5.5, gored_cap: 5 }, layerOf = key => (LAYER[key] === undefined ? 2 : LAYER[key]);
  const api = { pressUnder, thickenThin, necklineOf, chinOf, layerOf, OUTFITS, SHOES, JOBS, AGES, PEOPLES, jobOutfit, wornOver, refitOnBody, bandPaint, BAND_PALETTE, indexPatternM, readWearer, armLines, armWrist, wristCuff, handEdges, GEAR_BY_WEARER, wearsGear, guessWearer, carryOnBody, makeAndFinish, finishGarment, packPanels, carryPaint, outerLayer, edgeDist, hugRing, fitBelt, fitBoot, gearOutside, ringGap, triGrid, makeGarment, smoothCrumples, gradePattern, gradeSides, trunkGirth, warpToBody, fitPattern, hungGirth, readTunic, readSkirt, waistAt, bodyLandmarks, sliceParts, readBelt, selfCrossings, SOLVER, subdivide, legHull, keepOffLegs, dress, dressFitted, flatStrain, beltRing, cinchRing, inflate, tunicOutline, tunicMesh, delaunay, sectionAt, sectionTable, place, flatRest, beltBand, cinch, strain, openLoops, inPoly, hull2, readFamily };
  api.source = "(" + garmentCoreSource.toString() + ")(self);";   // (see drape_core: the page runs it on its own core from this)
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.GarmentCore = api;
})(typeof self !== "undefined" ? self : this);
