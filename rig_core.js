// MeshTailor rig core: the body's bones carried through to the export, and a pose check.
//  - which bone is which (bone roles), read from the names of the usual skeletons (MakeHuman, Mixamo, Meshy, the
//    Unreal mannequin, Blender's Rigify, VRM, Character Creator, 3ds Max biped) or from joints the user clicks;
//  - bone weights copied from the body onto each garment (nearest spot on the body, then smoothed so the cloth does
//    not tear where two bones meet) and onto each solid piece (all of it on the one bone it sits on);
//  - poses written as body parts and directions ("upper arms point out to the side"), not as bone turns, so the same
//    pose works on any skeleton and from any rest pose (T, A or anything else): each bone is turned from where it
//    points now to where the pose wants it.
// Plain arrays in and out; the pose part uses THREE (vendor/three.min.js) for the bones.
"use strict";
(function (root) {
  const SIDES = ["L", "R"], S_noFacing = () => !!(root.__clothpin && root.__clothpin.noFacing);
  const LIMB = ["upperarm", "forearm", "hand", "thigh", "shin", "foot"];
  const ROLES = ["hips", "chest", "head"].concat(...SIDES.map(s => LIMB.map(r => r + "_" + s)));
  // the roles a pose needs (the others are found from these when their names say nothing)
  const NEEDED = [].concat(...SIDES.map(s => LIMB.map(r => r + "_" + s)));
  const PART = [
    ["upperarm", /^(upperarm|uparm|arm|humerus)$/],
    ["forearm", /^(forearm|lowerarm|loarm|elbow|radius|ulna)$/],
    ["hand", /^(hand|wrist|palm)$/],
    ["thigh", /^(thigh|upleg|upperleg|femur|hip)$/],
    ["shin", /^(shin|calf|leg|lowerleg|loleg|knee|tibia)$/],
    ["foot", /^(foot|ankle)$/],
  ];
  const CENTRE = [["hips", /^(hips|hip|pelvis)$/], ["head", /^head$/]];

  // a bone name taken apart: its side ("L", "R" or ""), its part and its place in a chain of the same part
  function parseName(name) {
    let s = String(name || "").trim();
    s = s.replace(/^.*[:|]/, "")                                     // mixamorig:LeftArm, Armature|Hips
      .replace(/^(DEF|ORG|MCH)[-_.]/i, "").replace(/^J_(Bip|Adj|Sec)_/i, "").replace(/^CC_Base_/i, "")
      .replace(/^Bip0?\d[ _]/i, "").replace(/^mixamorig\d*_?/i, "").replace(/^C[._ ]/, "");
    let seg = 0, m = s.match(/[._](\d{3})$/); if (m) { seg = +m[1]; s = s.slice(0, -4); }
    let side = "";
    if ((m = s.match(/^(left|right)(?=[A-Z_. \-]|$)/)) || (m = s.match(/^(Left|Right|LEFT|RIGHT)/))) { side = m[1][0].toUpperCase(); s = s.slice(m[1].length); }
    else if ((m = s.match(/^([LRlr])[._ \-]/))) { side = m[1].toUpperCase(); s = s.slice(2); }
    else if ((m = s.match(/[._ \-]([LRlr])$/))) { side = m[1].toUpperCase(); s = s.slice(0, -2); }
    else if ((m = s.match(/[._ \-]?(left|right)$/i))) { side = m[1][0].toUpperCase(); s = s.slice(0, -m[0].length); }
    // three.js takes the dots and colons out of node names when it loads a glTF: upperarm01.L comes in as upperarm01L
    else if ((m = s.match(/^(.*[a-z0-9])([LR])(\d{3})?$/))) { side = m[2]; s = m[1]; if (m[3]) seg = +m[3]; }
    if (!seg && (m = s.match(/[._](\d{3})$/))) { seg = +m[1]; s = s.slice(0, -4); }
    let core = s.toLowerCase().replace(/[^a-z0-9]/g, ""), num = 0;
    if ((m = core.match(/^(.*?)(\d+)$/)) && m[1]) { core = m[1]; num = +m[2]; }
    let part = "";
    if (side) { for (const [p, re] of PART) if (re.test(core)) { part = p; break; } }
    else for (const [p, re] of CENTRE) if (re.test(core)) { part = p; break; }
    return { side, part, num, seg, core };
  }

  // bones: [{ name, parent (index or -1) }], used: which bones move any skin (optional). Returns role -> bone index.
  function mapBones(bones, used) {
    const depth = bones.map((b, i) => { let d = 0, k = b.parent; while (k >= 0 && d < 999) { d++; k = bones[k].parent; } return d; });
    const best = {};
    bones.forEach((b, i) => {
      const q = parseName(b.name); if (!q.part) return;
      const role = q.side ? q.part + "_" + q.side : q.part;
      const score = (used && !used[i] ? 1e6 : 0) + depth[i] * 1000 + q.seg * 10 + q.num;
      if (!(role in best) || score < best[role].score) best[role] = { i, score };
    });
    const map = {}; for (const r in best) map[r] = best[r].i;
    const anc = i => { const a = []; while (i >= 0) { a.push(i); i = bones[i].parent; } return a; };
    const lca = (a, b) => { if (a === undefined || b === undefined) return undefined; const A = new Set(anc(a)); for (const k of anc(b)) if (A.has(k)) return k; return undefined; };
    if (map.hips === undefined) map.hips = lca(map.thigh_L, map.thigh_R);
    map.chest = lca(map.upperarm_L, map.upperarm_R);
    if (map.chest === undefined) delete map.chest; if (map.hips === undefined) delete map.hips;
    // a chain must run the right way: forearm under its upper arm, shin under its thigh, and so on
    const under = (c, p) => c !== undefined && p !== undefined && anc(c).includes(p);
    for (const s of SIDES) for (const [c, p] of [["forearm", "upperarm"], ["hand", "forearm"], ["shin", "thigh"], ["foot", "shin"]])
      if (map[c + "_" + s] !== undefined && map[p + "_" + s] !== undefined && !under(map[c + "_" + s], map[p + "_" + s])) delete map[c + "_" + s];
    const missing = NEEDED.filter(r => map[r] === undefined);
    return { map, missing, ok: !missing.length };
  }
  // the joints the user clicks when the names say nothing, in order; each click takes the bone that starts nearest
  const CLICKS = [
    ["upperarm_L", "the shoulder on the figure's left"], ["forearm_L", "the elbow on the figure's left"], ["hand_L", "the wrist on the figure's left"],
    ["upperarm_R", "the shoulder on the figure's right"], ["forearm_R", "the elbow on the figure's right"], ["hand_R", "the wrist on the figure's right"],
    ["thigh_L", "the hip joint on the figure's left"], ["shin_L", "the knee on the figure's left"], ["foot_L", "the ankle on the figure's left"],
    ["thigh_R", "the hip joint on the figure's right"], ["shin_R", "the knee on the figure's right"], ["foot_R", "the ankle on the figure's right"],
  ];
  // heads: bone start points (flat xyz). Returns the bone whose start is nearest the clicked spot.
  function nearestBone(heads, x, y, z, skip) {
    let k = -1, d = Infinity;
    for (let i = 0; i < heads.length / 3; i++) { if (skip && skip.has(i)) continue; const e = (heads[i * 3] - x) ** 2 + (heads[i * 3 + 1] - y) ** 2 + (heads[i * 3 + 2] - z) ** 2; if (e < d) { d = e; k = i; } }
    return k;
  }

  /* ---------- bone weights onto the garments ---------- */
  // the body's surface as a grid of its triangles, to find the nearest spot on it
  function surface(P, T) {
    const nt = T.length / 3; let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < lo[a]) lo[a] = P[i]; if (P[i] > hi[a]) hi[a] = P[i]; }
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, cell = size / 48, cells = new Map();
    const key = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
    for (let t = 0; t < nt; t++) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3; if (a === b || b === c || a === c) continue;
      const i0 = Math.floor((Math.min(P[a], P[b], P[c]) - lo[0]) / cell), i1 = Math.floor((Math.max(P[a], P[b], P[c]) - lo[0]) / cell);
      const j0 = Math.floor((Math.min(P[a + 1], P[b + 1], P[c + 1]) - lo[1]) / cell), j1 = Math.floor((Math.max(P[a + 1], P[b + 1], P[c + 1]) - lo[1]) / cell);
      const k0 = Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - lo[2]) / cell), k1 = Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) - lo[2]) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) { const h = key(i, j, k); let L = cells.get(h); if (!L) cells.set(h, L = []); L.push(t); }
    }
    // which way the triangles face: most models wind them to face out, some the other way round. Summed over the
    // surface, the facing points away from the middle when it faces out
    let cx = 0, cy = 0, cz = 0; for (let i = 0; i < P.length; i += 3) { cx += P[i]; cy += P[i + 1]; cz += P[i + 2]; } const nv = P.length / 3 || 1; cx /= nv; cy /= nv; cz /= nv;
    let out = 0; for (let t = 0; t < nt; t++) { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      out += (uy * vz - uz * vy) * ((P[a] + P[b] + P[c]) / 3 - cx) + (uz * vx - ux * vz) * ((P[a + 1] + P[b + 1] + P[c + 1]) / 3 - cy) + (ux * vy - uy * vx) * ((P[a + 2] + P[b + 2] + P[c + 2]) / 3 - cz); }
    return { P, T, lo, cell, cells, key, size, facing: out < 0 && !S_noFacing() ? -1 : 1 };
  }
  // closest point on triangle (Ericson), returns barycentric weights in out[0..2] and the squared distance
  function closestTri(P, a, b, c, px, py, pz, out) {
    const abx = P[b] - P[a], aby = P[b + 1] - P[a + 1], abz = P[b + 2] - P[a + 2], acx = P[c] - P[a], acy = P[c + 1] - P[a + 1], acz = P[c + 2] - P[a + 2];
    const apx = px - P[a], apy = py - P[a + 1], apz = pz - P[a + 2];
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; let u, v, w;
    if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; }
    else {
      const bpx = px - P[b], bpy = py - P[b + 1], bpz = pz - P[b + 2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; }
      else {
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); u = 1 - t; v = t; w = 0; }
        else {
          const cpx = px - P[c], cpy = py - P[c + 1], cpz = pz - P[c + 2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
          if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; }
          else {
            const vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); u = 1 - t; v = 0; w = t; }
            else {
              const va = d3 * d6 - d5 * d4;
              if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - t; w = t; }
              else { const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; u = 1 - v - w; }
            }
          }
        }
      }
    }
    const qx = u * P[a] + v * P[b] + w * P[c], qy = u * P[a + 1] + v * P[b + 1] + w * P[c + 1], qz = u * P[a + 2] + v * P[b + 2] + w * P[c + 2];
    out[0] = u; out[1] = v; out[2] = w; out[3] = qx; out[4] = qy; out[5] = qz;
    return (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
  }
  // the nearest spot on the surface: { t (triangle), b: [u, v, w], q: [x, y, z], d2 }, or null
  function nearest(S, x, y, z) {
    const { P, T, lo, cell, cells, key } = S, ci = Math.floor((x - lo[0]) / cell), cj = Math.floor((y - lo[1]) / cell), ck = Math.floor((z - lo[2]) / cell);
    const out = [0, 0, 0, 0, 0, 0]; let best = null, bd = Infinity; const seen = new Set();
    for (let r = 0; r < 64; r++) {
      if (best && (r - 1) * cell > Math.sqrt(bd)) break;
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (let k = ck - r; k <= ck + r; k++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== r) continue;
        const L = cells.get(key(i, j, k)); if (!L) continue;
        for (const t of L) { if (seen.has(t)) continue; seen.add(t);
          const d = closestTri(P, T[t * 3] * 3, T[t * 3 + 1] * 3, T[t * 3 + 2] * 3, x, y, z, out);
          if (d < bd) { bd = d; best = { t, b: [out[0], out[1], out[2]], q: [out[3], out[4], out[5]], d2: d }; } }
      }
    }
    return best;
  }
  function triNormal(P, T, t) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }
  // four (bone, weight) pairs a point, kept as the four biggest and summing to 1
  function top4(m, idx, w, o, K) {
    K = K || 4; const e = [...m.entries()].filter(a => a[1] > 1e-6).sort((a, b) => b[1] - a[1]).slice(0, K); let s = 0; for (const a of e) s += a[1];
    for (let k = 0; k < K; k++) { idx[o + k] = k < e.length ? e[k][0] : 0; w[o + k] = k < e.length && s > 0 ? e[k][1] / s : 0; }
    if (!e.length) w[o] = 1;
  }
  // body: { P, T, idx (4 a point), w (4 a point) } in the same space as the garment's points G (flat xyz), whose
  // triangles are GT. opts: { rigid (one bone for the whole piece), smooth (rounds of smoothing), surf (a surface()
  // made earlier, to reuse) }. Returns { idx: Uint16Array, w: Float32Array, bone (the one bone, when rigid) }
  function transferWeights(body, G, GT, opts) {
    opts = opts || {};
    const S = opts.surf || surface(body.P, body.T), n = G.length / 3, maps = new Array(n), BK = body.k || 4;   // the body's weights a point (4 or 8)
    for (let i = 0; i < n; i++) {
      const h = nearest(S, G[i * 3], G[i * 3 + 1], G[i * 3 + 2]), m = new Map();
      if (h) for (let c = 0; c < 3; c++) { const v = body.T[h.t * 3 + c]; for (let k = 0; k < BK; k++) { const wt = body.w[v * BK + k] * h.b[c]; if (wt > 0) m.set(body.idx[v * BK + k], (m.get(body.idx[v * BK + k]) || 0) + wt); } }
      maps[i] = m;
    }
    const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    if (opts.rigid) {
      const sum = new Map(); for (const m of maps) for (const [b, x] of m) sum.set(b, (sum.get(b) || 0) + x);
      let bone = 0, bw = -1; for (const [b, x] of sum) if (x > bw) { bw = x; bone = b; }
      for (let i = 0; i < n; i++) { idx[i * 4] = bone; w[i * 4] = 1; }
      return { idx, w, bone };
    }
    // (loose cloth, opts.inpaint: the weights are copied only where the cloth lies on the skin, facing the same way and within reach;
    // the rest is filled smoothly from them over the cloth (Abdrashitov et al. 2023, "Robust skin weights transfer via weight
    // inpainting"): a bell sleeve's underside, nearest the trunk, takes the arm's weights from the sleeve round it, and a skirt between
    // the legs a smooth blend of both, so neither tears in a pose)
    if (opts.inpaint && GT && GT.length) inpaintWeights(S, body, G, GT, maps, opts.inpaint === true ? {} : opts.inpaint);
    // points at the same spot (seams in the picture) are smoothed as one, so a seam can never open
    const rounds = opts.smooth === undefined ? 6 : opts.smooth;
    if (rounds > 0 && GT && GT.length) {
      const tol = S.size * 1e-6 + 1e-9, weld = new Int32Array(n), first = new Map();
      for (let i = 0; i < n; i++) { const k = Math.round(G[i * 3] / tol) + "," + Math.round(G[i * 3 + 1] / tol) + "," + Math.round(G[i * 3 + 2] / tol); if (!first.has(k)) first.set(k, i); weld[i] = first.get(k); }
      const nb = new Map(); const link = (a, b) => { if (a === b) return; let s = nb.get(a); if (!s) nb.set(a, s = new Set()); s.add(b); };
      for (let t = 0; t < GT.length; t += 3) { const a = weld[GT[t]], b = weld[GT[t + 1]], c = weld[GT[t + 2]]; link(a, b); link(b, a); link(b, c); link(c, b); link(a, c); link(c, a); }
      let cur = new Map(); for (let i = 0; i < n; i++) if (weld[i] === i) cur.set(i, maps[i]);
      for (let r = 0; r < rounds; r++) {
        const next = new Map();
        for (const [i, m] of cur) {
          const s = nb.get(i); if (!s || !s.size) { next.set(i, m); continue; }
          const o = new Map(); for (const [b, x] of m) o.set(b, 0.5 * x);
          const f = 0.5 / s.size; for (const j of s) for (const [b, x] of cur.get(j)) o.set(b, (o.get(b) || 0) + f * x);
          next.set(i, o);
        }
        cur = next;
      }
      for (let i = 0; i < n; i++) maps[i] = cur.get(weld[i]);
    }
    // (opts.k 8: eight weights a point, as the body has, so cloth on the skin bends with every bone the skin does)
    if (opts.k === 8) { const i8 = new Uint16Array(n * 8), w8 = new Float32Array(n * 8); for (let i = 0; i < n; i++) top4(maps[i], i8, w8, i * 8, 8); return { idx: i8, w: w8, k: 8 }; }
    for (let i = 0; i < n; i++) top4(maps[i], idx, w, i * 4);
    return { idx, w };
  }

  /* ---------- arms and sleeves (sleeve plan, 16 Dec 2026) ---------- */
  // For the sleeve checks: which cloth is a sleeve and how far along its arm. (Stage 2 of the plan, a sleeve weighted as a tube
  // round its arm, was built and measured: no better than the copy and fill once the cloth keeps eight weights as the skin does,
  // so it was left out; see the checks' notes.)
  // limbChains: each arm as a line (shoulder joint, elbow, wrist, an estimated hand end) and the trunk and legs as segments,
  // from the bone heads (THREE vectors or [x,y,z]) and the role map
  function limbChains(heads, map) {
    const h = i => { const v = heads[i]; return v === undefined ? null : Array.isArray(v) ? v : [v.x, v.y, v.z]; };
    const arms = {}, core = [], seg = (a, b) => { if (a && b) core.push([a, b]); };
    for (const s of SIDES) { const u = h(map["upperarm_" + s]), f = h(map["forearm_" + s]), w = h(map["hand_" + s]); if (!u || !f || !w) return null;
      const lf = Math.hypot(w[0] - f[0], w[1] - f[1], w[2] - f[2]), d = [w[0] - f[0], w[1] - f[1], w[2] - f[2]].map(q => q / (lf || 1));
      const e = w.map((q, k) => q + d[k] * 0.75 * lf), pts = [u, f, w, e], cum = [0]; for (let k = 1; k < 4; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));
      arms[s] = { pts, cum, len: cum[3] }; }
    const mid = (a, b) => a && b ? a.map((q, k) => (q + b[k]) / 2) : null, hips = h(map.hips) || mid(h(map.thigh_L), h(map.thigh_R)), chest = h(map.chest) || mid(h(map.upperarm_L), h(map.upperarm_R));
    seg(hips, chest); seg(chest, h(map.head)); for (const s of SIDES) { seg(hips, h(map["thigh_" + s])); seg(h(map["thigh_" + s]), h(map["shin_" + s])); seg(h(map["shin_" + s]), h(map["foot_" + s])); }
    return { arms, core };
  }
  // nearest point on a polyline: [distance, distance along it (s), segment]
  function onLine(pts, cum, x, y, z) { let best = [Infinity, 0, 0];
    for (let k = 0; k + 1 < pts.length; k++) { const a = pts[k], b = pts[k + 1], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-12;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / l2)), d = Math.hypot(a[0] + ab[0] * t - x, a[1] + ab[1] * t - y, a[2] + ab[2] * t - z);
      if (d < best[0]) best = [d, cum[k] + t * (cum[k + 1] - cum[k]), k]; }
    return best; }
  // which points belong to an arm (or its sleeve): nearer that arm's line than the trunk's and the legs' and out past the shoulder
  // joint; for cloth (T given) only what joins up over the cloth with the sleeve's middle (so a skirt beside a hanging hand is
  // not taken for a sleeve). Returns { side: Int8Array (0 none, 1 L, 2 R), s: Float32Array (distance along the arm) }
  function armParts(P, T, ch) {
    const n = P.length / 3, side = new Int8Array(n), sv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let dc = Infinity; for (const [a, b] of ch.core) dc = Math.min(dc, onLine([a, b], [0, 1], x, y, z)[0]);
      let bs = 0, bd = Infinity, bsv = 0; SIDES.forEach((s, k) => { const A = ch.arms[s], r = onLine(A.pts, A.cum, x, y, z); if (r[0] < bd) { bd = r[0]; bs = k + 1; bsv = r[1]; } });
      if (bd < dc && bsv > 0.02 * ch.arms[SIDES[bs - 1]].len) { side[i] = bs; sv[i] = bsv; } }
    if (T && T.length) { const tol = 1e-7, weld = new Int32Array(n), first = new Map();
      for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] / tol * 1e-3) + "," + Math.round(P[i * 3 + 1] / tol * 1e-3) + "," + Math.round(P[i * 3 + 2] / tol * 1e-3); if (!first.has(k)) first.set(k, i); weld[i] = first.get(k); }
      const nb = new Map(), link = (a, b) => { if (a === b) return; let q = nb.get(a); if (!q) nb.set(a, q = []); q.push(b); };
      for (let t = 0; t < T.length; t += 3) { const a = weld[T[t]], b = weld[T[t + 1]], c = weld[T[t + 2]]; link(a, b); link(b, a); link(b, c); link(c, b); link(a, c); link(c, a); }
      const keep = new Uint8Array(n), st = []; for (let i = 0; i < n; i++) { const w = weld[i]; if (side[w] && !keep[w]) { const L = ch.arms[SIDES[side[w] - 1]], f = sv[w] / L.len; if (f > 0.35 && f < 0.6) { keep[w] = 1; st.push(w); } } }
      while (st.length) { const i = st.pop(); for (const j of nb.get(i) || []) if (!keep[j] && side[j] === side[i]) { keep[j] = 1; st.push(j); } }
      for (let i = 0; i < n; i++) if (!keep[weld[i]]) side[i] = 0; }
    return { side, s: sv };
  }

  /* ---------- the body under the clothes (sleeve plan stage 3, 16 Dec 2026) ---------- */
  // Studios hide the skin a garment covers, so it can never poke through at an elbow or an armpit. covered(BP, BT, cloths, u):
  // a skin point is covered when a ray out along its normal meets the cloth within o.reach (20 cm: a long skirt stands off the legs),
  // or (o.through, for a pose) when the skin has come out through the cloth: a ray in along it meets the cloth within 3 cm (Joel 17 Dec:
  // "when the arms go overhead ... the shoulder pokes through"; hidden, the cloth under it shows whole); a triangle is covered when its
  // three points are, and o.erode rings in from any uncovered skin (so nothing near a cuff, neck or hem is hidden).
  // cloths: [{ X (points), T }]. Returns Uint8Array, 1 a covered triangle
  function covered(BP, BT, cloths, u, o) {
    o = o || {}; const reach = (o.reach || 0.2) * u, back = (o.back || 0.03) * u, cs = 0.03 * u, grid = new Map(), nv = BP.length / 3, nt = BT.length / 3;
    const tris = []; for (const c of cloths) for (let t = 0; t < c.T.length; t += 3) tris.push([c.X, c.T[t], c.T[t + 1], c.T[t + 2]]);
    const key = (i, j, k) => i + "," + j + "," + k;
    tris.forEach((q, ti) => { const X = q[0], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let a = 1; a < 4; a++) for (let d = 0; d < 3; d++) { lo[d] = Math.min(lo[d], X[q[a] * 3 + d]); hi[d] = Math.max(hi[d], X[q[a] * 3 + d]); }
      for (let i = Math.floor(lo[0] / cs); i <= Math.floor(hi[0] / cs); i++) for (let j = Math.floor(lo[1] / cs); j <= Math.floor(hi[1] / cs); j++) for (let k = Math.floor(lo[2] / cs); k <= Math.floor(hi[2] / cs); k++) { const kk = key(i, j, k); let L = grid.get(kk); if (!L) grid.set(kk, L = []); L.push(ti); } });
    const N = new Float64Array(nv * 3); for (let t = 0; t < BT.length; t += 3) { const a = BT[t], b = BT[t + 1], c = BT[t + 2], ux = BP[b * 3] - BP[a * 3], uy = BP[b * 3 + 1] - BP[a * 3 + 1], uz = BP[b * 3 + 2] - BP[a * 3 + 2], vx = BP[c * 3] - BP[a * 3], vy = BP[c * 3 + 1] - BP[a * 3 + 1], vz = BP[c * 3 + 2] - BP[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const w of [a, b, c]) { N[w * 3] += nx; N[w * 3 + 1] += ny; N[w * 3 + 2] += nz; } }
    // the skin's outside: the normals point away from the body's middle on most points (either winding)
    let cx = 0, cy = 0, cz = 0; for (let v = 0; v < nv; v++) { cx += BP[v * 3] / nv; cy += BP[v * 3 + 1] / nv; cz += BP[v * 3 + 2] / nv; }
    let sg = 0; for (let v = 0; v < nv; v++) sg += Math.sign(N[v * 3] * (BP[v * 3] - cx) + N[v * 3 + 2] * (BP[v * 3 + 2] - cz)); const fl = sg >= 0 ? 1 : -1;
    const hit = (p, d, q) => { const X = q[0], a = q[1] * 3, b = q[2] * 3, c = q[3] * 3, e1 = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], e2 = [X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]];
      const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], A = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(A) < 1e-14) return false;
      const f = 1 / A, sv = [p[0] - X[a], p[1] - X[a + 1], p[2] - X[a + 2]], uu = f * (sv[0] * h[0] + sv[1] * h[1] + sv[2] * h[2]); if (uu < 0 || uu > 1) return false;
      const qq = [sv[1] * e1[2] - sv[2] * e1[1], sv[2] * e1[0] - sv[0] * e1[2], sv[0] * e1[1] - sv[1] * e1[0]], vv = f * (d[0] * qq[0] + d[1] * qq[1] + d[2] * qq[2]); if (vv < 0 || uu + vv > 1) return false;
      const t = f * (e2[0] * qq[0] + e2[1] * qq[1] + e2[2] * qq[2]); const ok = t > -0.002 * u && t <= reach || o.through && t < 0 && t >= -back; if (ok) lastT = Math.max(0, t); return ok; };
    let lastT = 0; const gapAt = new Float32Array(nv).fill(1e9);
    const cov = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1, d = [fl * N[v * 3] / l, fl * N[v * 3 + 1] / l, fl * N[v * 3 + 2] / l], p = [BP[v * 3], BP[v * 3 + 1], BP[v * 3 + 2]], seen = new Set();
      outer: for (let s2 = o.through ? -back - cs : 0; s2 <= reach + cs; s2 += cs * 0.5) { const kk = key(Math.floor((p[0] + d[0] * s2) / cs), Math.floor((p[1] + d[1] * s2) / cs), Math.floor((p[2] + d[2] * s2) / cs)), L = grid.get(kk); if (!L) continue;
        for (const ti of L) { if (seen.has(ti)) continue; seen.add(ti); if (hit(p, d, tris[ti])) { cov[v] = 1; gapAt[v] = lastT; break outer; } } } }
    // eroded: a covered point next to an uncovered one is taken off, o.erode times (welded by place, so seams count as one)
    const tol = 1e-4 * u, wk = new Map(), weld = new Int32Array(nv); for (let v = 0; v < nv; v++) { const k2 = Math.round(BP[v * 3] / tol) + "," + Math.round(BP[v * 3 + 1] / tol) + "," + Math.round(BP[v * 3 + 2] / tol); if (!wk.has(k2)) wk.set(k2, v); weld[v] = wk.get(k2); }
    for (let v = 0; v < nv; v++) if (!cov[v]) cov[weld[v]] = 0; for (let v = 0; v < nv; v++) cov[v] = cov[weld[v]];
    // (specks: a ray can slip through the cloth between its triangles' edges, leaving a few skin points "bare" deep under the
    // cloth; each speck was then eroded two rings in every pose, so holes of skin stayed drawn under the cloth and showed through
    // it, the arms-up shoulder most. The cloth has no holes but its openings, so a small bare patch walled in by covered skin is
    // covered; o.speck: the most points a speck can have, 0 = off)
    const speck = o.speck === undefined ? 40 : o.speck;
    if (speck > 0) { const nbr = new Map(), add = (a, b) => { let L = nbr.get(a); if (!L) nbr.set(a, L = []); L.push(b); };
      for (let t = 0; t < BT.length; t += 3) { const a = weld[BT[t]], b = weld[BT[t + 1]], c = weld[BT[t + 2]]; add(a, b); add(b, a); add(b, c); add(c, b); add(c, a); add(a, c); }
      const seen = new Uint8Array(nv); for (let v = 0; v < nv; v++) { if (weld[v] !== v || cov[v] || seen[v] || (o.never && o.never[v])) continue; const comp = [v], st = [v]; seen[v] = 1; let big = false;
        while (st.length) { const a = st.pop(); for (const b of nbr.get(a) || []) if (!cov[b] && !seen[b]) { seen[b] = 1; if (o.never && o.never[b]) big = true; comp.push(b); st.push(b); } if (comp.length > speck) big = true; }
        if (!big) for (const a of comp) cov[a] = 1; }
      for (let v = 0; v < nv; v++) cov[v] = cov[weld[v]]; }
    if (o.never) for (let v = 0; v < nv; v++) if (o.never[v]) cov[weld[v]] = 0;
    // (the band left drawn round an opening, so the cut edge of the hidden skin can't be seen into: the first ring always, then
    // further rings only within o.erodeDist of the bare skin (1.2 cm). Two whole rings reached 5-8 cm out along the shoulders,
    // where the body's triangles are big, and that skin came through the cloth with the arms up; o.erodeDist 0 = whole rings)
    const bare = []; if (o.erodeDist !== 0) for (let v = 0; v < nv; v++) if (weld[v] === v && !cov[v]) bare.push(v);
    const eg = new Map(), ec = 0.02 * u, ek = (x, y, z) => Math.floor(x / ec) + "," + Math.floor(y / ec) + "," + Math.floor(z / ec); for (const v of bare) { const k = ek(BP[v * 3], BP[v * 3 + 1], BP[v * 3 + 2]); let L = eg.get(k); if (!L) eg.set(k, L = []); L.push(v); }
    const ed = (o.erodeDist === undefined ? 0.012 : o.erodeDist) * u, nearBare = v => { const x = BP[v * 3], y = BP[v * 3 + 1], z = BP[v * 3 + 2], i = Math.floor(x / ec), j = Math.floor(y / ec), k = Math.floor(z / ec);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const q of eg.get((i + a) + "," + (j + b) + "," + (k + c)) || []) if (Math.hypot(BP[q * 3] - x, BP[q * 3 + 1] - y, BP[q * 3 + 2] - z) <= ed) return true; return false; };
    // (and none where the cloth lies within o.tight of the skin (1 cm): with no gap under the cloth's edge the cut can't be seen,
    // and that tight skin is what came through the cloth at the shoulder with the arms up)
    const tight = (o.tight === undefined ? 0.01 : o.tight) * u;
    for (let r = 0; r < (o.erode === undefined ? 2 : o.erode); r++) { const off = new Uint8Array(nv); for (let t = 0; t < BT.length; t += 3) { const a = weld[BT[t]], b = weld[BT[t + 1]], c = weld[BT[t + 2]]; if (!cov[a] || !cov[b] || !cov[c]) { off[a] = off[b] = off[c] = 1; } }
      for (let v = 0; v < nv; v++) if (off[weld[v]] && (o.erodeDist === 0 || gapAt[weld[v]] > tight && (r === 0 || nearBare(weld[v])))) cov[v] = 0; }
    // (o.never: skin that is never hidden, the hands, feet and head, whatever covers it: a hem or cuff swings off them in a game's own moves)
    if (o.never) for (let v = 0; v < nv; v++) if (o.never[v]) cov[v] = 0;
    if (o.gapOut) for (let v = 0; v < nv; v++) o.gapOut[v] = gapAt[weld[v]];
    const out = new Uint8Array(nt); for (let t = 0; t < nt; t++) out[t] = cov[BT[t * 3]] && cov[BT[t * 3 + 1]] && cov[BT[t * 3 + 2]] ? 1 : 0;
    return out;
  }

  /* ---------- skinning on the processor (for the pose check's count) ---------- */
  // P: rest points, idx/w: K a point (4 unless given), M: one 4x4 (column major) a bone, already bone-world * inverse-bind
  function skin(P, idx, w, M, K) {
    K = K || 4; const n = P.length / 3, out = new Float32Array(P.length);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let ox = 0, oy = 0, oz = 0;
      for (let k = 0; k < K; k++) { const wt = w[i * K + k]; if (!wt) continue; const e = M[idx[i * K + k]];
        ox += wt * (e[0] * x + e[4] * y + e[8] * z + e[12]); oy += wt * (e[1] * x + e[5] * y + e[9] * z + e[13]); oz += wt * (e[2] * x + e[6] * y + e[10] * z + e[14]); }
      out[i * 3] = ox; out[i * 3 + 1] = oy; out[i * 3 + 2] = oz;
    }
    return out;
  }
  // garment points that sit more than tol inside the body (nearest spot on the body, and that spot's facing).
  // Only points within reach (a tenth of the body's size) are asked; returns the list of point numbers
  function insidePoints(BP, BT, G, tol, surf) {
    const S = surf || surface(BP, BT), out = [], reach2 = (S.size * 0.1) ** 2;
    for (let i = 0; i < G.length / 3; i++) {
      const x = G[i * 3], y = G[i * 3 + 1], z = G[i * 3 + 2], h = nearest(S, x, y, z); if (!h || h.d2 > reach2) continue;
      const nrm = triNormal(BP, BT, h.t), d = S.facing * ((x - h.q[0]) * nrm[0] + (y - h.q[1]) * nrm[1] + (z - h.q[2]) * nrm[2]);
      if (d < -tol) out.push(i);
    }
    return out;
  }

  // foldWeights: the weight a point has on a folded bone (or anything below it) goes to the nearest bone above that is not
  // folded: a belt's weights on the thighs go to the hips, so a crouch does not drag its lower edge down the legs.
  // wt: { idx, w, k }, bones: [{ parent }], roots: bone indices to fold. Returns a new { idx, w, k: 4 }
  function foldWeights(wt, bones, roots) {
    const K = wt.k || 4, n = wt.idx.length / K, R = new Set(roots.filter(r => r !== undefined && r >= 0));
    const folded = b => { for (let i = b; i >= 0; i = bones[i].parent) if (R.has(i)) return true; return false; };
    const to = bones.map((_, b) => { let i = b; while (i >= 0 && folded(i)) i = bones[i].parent; return i < 0 ? b : i; });
    return topFour(n, i => { const m = new Map(); for (let k = 0; k < K; k++) { const x = wt.w[i * K + k]; if (x > 0) { const b = to[wt.idx[i * K + k]]; m.set(b, (m.get(b) || 0) + x); } } return m; });
  }
  function topFour(n, mapOf) {
    const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const top = [...mapOf(i)].sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, t) => a + t[1], 0) || 1;
      top.forEach(([b, x], k) => { idx[i * 4 + k] = b; w[i * 4 + k] = x / s; }); }
    return { idx, w, k: 4 };
  }

  // inpaintWeights: maps (a Map bone -> weight a point, copied from the nearest skin) kept only where the point is within reach of the
  // skin (o.reach, 0.03 of the body's size) and faces the way the skin does (o.angle, 35 degrees); every other point solved for, all
  // bones at once, so that each is the mean of its neighbours over the cloth (seams welded; conjugate gradients). In place
  function inpaintWeights(S, body, G, GT, maps, o) {
    const n = G.length / 3, reach = (o.reach || 0.03) * S.size, cosA = Math.cos((o.angle || 35) * Math.PI / 180), P = body.P, BT = body.T;
    const tol = S.size * 1e-6 + 1e-9, weld = new Int32Array(n), first = new Map();
    for (let i = 0; i < n; i++) { const k = Math.round(G[i * 3] / tol) + "," + Math.round(G[i * 3 + 1] / tol) + "," + Math.round(G[i * 3 + 2] / tol); if (!first.has(k)) first.set(k, i); weld[i] = first.get(k); }
    const nb = new Map(), link = (a, b) => { if (a === b) return; let s = nb.get(a); if (!s) nb.set(a, s = new Set()); s.add(b); }, N = new Float64Array(n * 3);
    for (let t = 0; t < GT.length; t += 3) { const a = GT[t], b = GT[t + 1], c = GT[t + 2], wa = weld[a], wb = weld[b], wc = weld[c]; link(wa, wb); link(wb, wa); link(wb, wc); link(wc, wb); link(wa, wc); link(wc, wa);
      const ux = G[b * 3] - G[a * 3], uy = G[b * 3 + 1] - G[a * 3 + 1], uz = G[b * 3 + 2] - G[a * 3 + 2], vx = G[c * 3] - G[a * 3], vy = G[c * 3 + 1] - G[a * 3 + 1], vz = G[c * 3 + 2] - G[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const w of [wa, wb, wc]) { N[w * 3] += nx; N[w * 3 + 1] += ny; N[w * 3 + 2] += nz; } }
    // the cloth's outside: the side most of its points stand off the skin to (its triangles may be wound either way)
    const reps = []; for (let i = 0; i < n; i++) if (weld[i] === i) reps.push(i);
    const hs = new Map(); let side = 0; for (const i of reps) { const h = nearest(S, G[i * 3], G[i * 3 + 1], G[i * 3 + 2]); hs.set(i, h); if (h) side += Math.sign(N[i * 3] * (G[i * 3] - h.q[0]) + N[i * 3 + 1] * (G[i * 3 + 1] - h.q[1]) + N[i * 3 + 2] * (G[i * 3 + 2] - h.q[2])); }
    const flip = side >= 0 ? 1 : -1, known = new Uint8Array(n); let nk = 0;
    for (const i of reps) { const h = hs.get(i); if (!h) continue; if (Math.sqrt(h.d2) > reach && !(o.keep && o.keep(i, G))) continue; const sn = triNormal(P, BT, h.t), l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
      if (flip * S.facing * (N[i * 3] * sn[0] + N[i * 3 + 1] * sn[1] + N[i * 3 + 2] * sn[2]) / l > cosA || (o.keep && o.keep(i, G))) { known[i] = 1; nk++; } }
    if (!nk || nk === reps.length) return { known: nk, free: reps.length - nk };
    // the bones that matter (over 1% somewhere on the known points)
    const top = new Map(); for (const i of reps) if (known[i]) for (const [b, x] of maps[i]) top.set(b, Math.max(top.get(b) || 0, x));
    const B = [...top].filter(e => e[1] > 0.01).map(e => e[0]), nbB = B.length, col = new Map(B.map((b, k) => [b, k]));
    const free = reps.filter(i => !known[i]), m = free.length, ui = new Int32Array(n).fill(-1); free.forEach((i, r) => { ui[i] = r; });
    const Wk = new Map(); for (const i of reps) if (known[i]) { const a = new Float64Array(nbB); let s = 0; for (const [b, x] of maps[i]) { const k = col.get(b); if (k !== undefined) { a[k] = x; s += x; } } if (s > 0) for (let k = 0; k < nbB; k++) a[k] /= s; Wk.set(i, a); }
    const nbl = free.map(i => [...(nb.get(i) || [])]), X = new Float64Array(m * nbB), Bv = new Float64Array(m * nbB);
    free.forEach((i, r) => { for (const [b, x] of maps[i]) { const k = col.get(b); if (k !== undefined) X[r * nbB + k] = x; } for (const j of nbl[r]) { const a = Wk.get(j); if (a) for (let k = 0; k < nbB; k++) Bv[r * nbB + k] += a[k]; } });
    const Ax = (x, out) => { for (let r = 0; r < m; r++) { const L = nbl[r], o2 = r * nbB, dg = L.length || 1; for (let k = 0; k < nbB; k++) out[o2 + k] = dg * x[o2 + k]; for (const j of L) { const q = ui[j]; if (q < 0) continue; const p = q * nbB; for (let k = 0; k < nbB; k++) out[o2 + k] -= x[p + k]; } } };
    const R = new Float64Array(m * nbB), Pd = new Float64Array(m * nbB), AP = new Float64Array(m * nbB), rr = new Float64Array(nbB), pap = new Float64Array(nbB), rn = new Float64Array(nbB);
    Ax(X, AP); for (let t = 0; t < R.length; t++) { R[t] = Bv[t] - AP[t]; Pd[t] = R[t]; rr[t % nbB] += R[t] * R[t]; }
    for (let it = 0; it < (o.iters || 2000); it++) {
      Ax(Pd, AP); pap.fill(0); for (let t = 0; t < Pd.length; t++) pap[t % nbB] += Pd[t] * AP[t];
      for (let t = 0; t < X.length; t++) { const k = t % nbB, al = pap[k] > 0 ? rr[k] / pap[k] : 0; X[t] += al * Pd[t]; R[t] -= al * AP[t]; }
      rn.fill(0); for (let t = 0; t < R.length; t++) rn[t % nbB] += R[t] * R[t]; let mx = 0; for (let k = 0; k < nbB; k++) mx = Math.max(mx, rn[k]);
      for (let t = 0; t < Pd.length; t++) { const k = t % nbB; Pd[t] = R[t] + (rr[k] > 0 ? rn[k] / rr[k] : 0) * Pd[t]; } rr.set(rn); if (mx < 1e-12) break; }
    free.forEach((i, r) => { const mp = new Map(); for (let k = 0; k < nbB; k++) { const v = X[r * nbB + k]; if (v > 1e-4) mp.set(B[k], v); } maps[i] = mp; });
    for (let i = 0; i < n; i++) if (weld[i] !== i) maps[i] = maps[weld[i]];
    for (const [i, a] of Wk) { const mp = new Map(); for (let k = 0; k < nbB; k++) if (a[k] > 0) mp.set(B[k], a[k]); maps[i] = mp; }
    return { known: nk, free: m };
  }
  /* ---------- swing bones: which cloth swings, and how it settles in a pose ---------- */
  // (Cloth plan stage 6, 16 Dec 2026; the slots: BodyCore.addSwingBones and SKELETON.md "Swing bones".) A garment's cloth that
  // hangs free (SWINGSET.free: from 1 to 3 cm off the skin at rest, the same measure as the knee rule's) goes onto the swing
  // bones: below the hip joints onto the skirt's chains, by its angle round the body (between the two nearest chains) and
  // its height (between the bones' starts), fading in over SWINGSET.hipFade below the hip joints; on an arm (its weights
  // mostly on that arm) onto that side's sleeve bones, by where it lies along the arm, fading in from SWINGSET.sleeveFrom of
  // the upper arm. Cloth on the skin keeps the body's weights, so a trouser leg or a fitted bodice never swings.
  // In a pose (swingSettle) each chain starts where its parent bone carries it, is pulled down a little (SWINGSET.grav,
  // the share of a bone's length a step), sprung back toward where it was carried (SWINGSET.stiff a step), kept its length
  // and pushed out of capsules round the thighs, shins, hips and trunk (each the body's skin round that bone, its
  // SWINGSET.capPct percentile distance, plus SWINGSET.margin), SWINGSET.iters steps. The game does the same with a spring
  // (the export carries these settings and capsules: swingExport).
  const SWINGSET = { noSleeves: true, minShare: 0.05, bridge: 0.15, bridgeIn: 0.5, free: [0.01, 0.03], hipFade: 0.08, sleeveFrom: [0.3, 0.5], sleeveAt: [0.5, 1.25, 1.65], stiff: 0.15, grav: 0, iters: 60, capPct: 0.95, margin: 0.012, damping: 0.1, acrossBand: 0.03, keepGap: 0.08, skirtFree: [0.02, 0.06], shareSmooth: 100, extra: 0.015, legSide: 0.04, sleeveExtra: 0.08 };
  const SWING_DIRS = ["f", "fl", "l", "bl", "b", "br", "r", "fr"];
  // the swing chains of a skeleton (bones: [{ name, parent, kind, swing? }], heads: Vector3 a bone at rest), the capsules
  // round the body (body: { P, idx, w, k }, map: bone roles), and the frame. Returns null when there are none.
  function swingRig(bones, heads, map, body, u) {
    const T = root.THREE, sw = bones.map((b, i) => [b, i]).filter(([b]) => b.kind === "swing" || /^sw_(skirt|sleeve)_/.test(b.name)); if (!sw.length || !map) return null;
    if (["thigh_L", "thigh_R", "shin_L", "shin_R", "foot_L", "foot_R", "upperarm_L", "upperarm_R", "forearm_L", "forearm_R", "hand_L", "hand_R"].some(r => map[r] === undefined)) return null;
    const F = bodyFrame(map, heads), hc = heads[map.thigh_L].clone().add(heads[map.thigh_R]).multiplyScalar(0.5);
    const neck = bones.findIndex(b => b.name === "neck_01"), z = neck >= 0 && map.hips !== undefined ? heads[neck].distanceTo(heads[map.hips]) : 0.3 * u;
    const byChain = new Map();
    for (const [b, i] of sw) { const m = b.name.match(/^sw_(skirt_([a-z]+)|sleeve_(up|lo)_?)_?0?(\d)_?([lr])?$/), chain = b.swing ? b.swing.chain : m ? (m[2] ? "skirt_" + m[2] : "sleeve_" + m[3] + "_" + m[5]) : b.name, seg = b.swing ? b.swing.seg : m ? +m[4] : 1;
      if (!byChain.has(chain)) byChain.set(chain, []); byChain.get(chain).push({ i, seg, lenZ: b.swing ? b.swing.len : null }); }
    const chains = [];
    for (const [name, L] of byChain) { L.sort((a, b) => a.seg - b.seg); const ids = L.map(e => e.i);
      const lens = ids.map((i, k) => k + 1 < ids.length ? heads[ids[k + 1]].distanceTo(heads[i]) : (L[k].lenZ ? L[k].lenZ * z : (k ? heads[i].distanceTo(heads[ids[k - 1]]) : 0.25 * z)));
      const skirt = /^skirt_/.test(name), side = skirt ? null : /_l$/.test(name) ? "L" : "R";
      const q = heads[ids[0]].clone().sub(hc), ang = Math.atan2(q.dot(F.side), q.dot(F.fwd)), h = ids.map(i => heads[i].clone().sub(hc).dot(F.up));
      chains.push({ name, skirt, side, ids, lens, ang, h }); }
    // capsules: [a bone, b bone (or the end of a's line), radius]; the skin round each from the points led by bones under it
    const role = new Map(); for (const r of ["hips", "chest", "thigh_L", "thigh_R", "shin_L", "shin_R", "foot_L", "foot_R", "upperarm_L", "upperarm_R", "forearm_L", "forearm_R", "hand_L", "hand_R"]) if (map[r] !== undefined) role.set(map[r], r);
    const grp = bones.map((b, i) => { let k = i; while (k >= 0) { if (role.has(k)) return role.get(k); k = bones[k].parent; } return null; });
    const K = body.k || 4, P = body.P, n = P.length / 3, lead = new Array(n);
    for (let i = 0; i < n; i++) { let bw = -1, lb = 0; for (let j = 0; j < K; j++) if (body.w[i * K + j] > bw) { bw = body.w[i * K + j]; lb = body.idx[i * K + j]; } lead[i] = grp[lb]; }
    const segDist = (p, a, b) => { const ab = b.clone().sub(a), t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1))); return [p.distanceTo(a.clone().addScaledVector(ab, t)), t]; };
    const caps = [], v = new T.Vector3();
    const cap = (name, a, b, who, keep) => { const A = heads[a], B = heads[b], ds = [];
      for (let i = 0; i < n; i++) { if (!who.includes(lead[i])) continue; v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); const [d, t] = segDist(v, A, B); if ((!/^foot/.test(name) && (t <= 0.05 || t >= 0.95)) || (keep && !keep(v))) continue; ds.push(d); }
      if (ds.length < 10) return; ds.sort((x, y) => x - y); caps.push({ name, a, b, r: ds[Math.floor(SWINGSET.capPct * (ds.length - 1))] }); };
    // (the feet too: a hem at the ankles meets the foot as the leg swings out; the foot's capsule runs from the ankle to its
    // first child, the ball of the foot)
    for (const s of ["L", "R"]) { cap("thigh_" + s, map["thigh_" + s], map["shin_" + s], ["thigh_" + s]); cap("shin_" + s, map["shin_" + s], map["foot_" + s], ["shin_" + s]);
      const toe = bones.findIndex(b => b.parent === map["foot_" + s]); if (toe >= 0) cap("foot_" + s, map["foot_" + s], toe, ["foot_" + s]); }
    const hy = p => p.clone().sub(hc).dot(F.up);
    cap("hips", map.thigh_L, map.thigh_R, ["hips"], p => Math.abs(hy(p)) < 0.1 * z);
    if (map.chest !== undefined && map.hips !== undefined) cap("trunk", map.hips, map.chest, ["hips", "chest"], p => hy(p) > 0.05 * z && Math.abs(p.clone().sub(hc).dot(F.side)) < 0.35 * z);
    // each chain joint's own size (the gap it has at rest to the nearest capsule it collides with, at most SWINGSET.keepGap): a
    // swing bone keeps the room it had from the legs and hips, so cloth fitted close to a leg is carried out as the leg moves
    const capFor = (ch, c) => ch.skirt ? !/^trunk$/.test(c.name) : !/^(shin|foot)/.test(c.name);
    for (const ch of chains) {
      const lastDir = ch.ids.length > 1 ? heads[ch.ids[ch.ids.length - 1]].clone().sub(heads[ch.ids[ch.ids.length - 2]]).normalize() : (ch.skirt ? F.up.clone().negate() : null);
      const js = ch.ids.map((i, k) => k + 1 < ch.ids.length ? heads[ch.ids[k + 1]] : (lastDir ? heads[i].clone().addScaledVector(lastDir, ch.lens[k]) : heads[i]));
      // (for each capsule near it, the distance it keeps from the capsule's line: its own at rest, at most the capsule's
      // radius + SWINGSET.keepGap; a capsule further off keeps it at its radius + SWINGSET.margin)
      ch.keep = js.map(x => caps.map(c => { if (!capFor(ch, c)) return null; const A = heads[c.a], B = heads[c.b], ab = B.clone().sub(A), t = Math.min(1, Math.max(0, x.clone().sub(A).dot(ab) / (ab.lengthSq() || 1)));
        return Math.min(x.distanceTo(A.clone().addScaledVector(ab, t)), c.r + SWINGSET.keepGap * u); })); }
    // which arm a point of the skin is on: bones under each upper arm
    const armOf = bones.map((b, i) => { let k = i; while (k >= 0) { if (k === map.upperarm_L) return "L"; if (k === map.upperarm_R) return "R"; k = bones[k].parent; } return null; });
    const legOf = bones.map((b, i) => { let k = i; while (k >= 0) { if (k === map.thigh_L) return "L"; if (k === map.thigh_R) return "R"; k = bones[k].parent; } return null; });
    const twin = bones.map(b => { const nm = b.name, o = /_l$/.test(nm) ? nm.replace(/_l$/, "_r") : /_r$/.test(nm) ? nm.replace(/_r$/, "_l") : /_L$/.test(nm) ? nm.replace(/_L$/, "_R") : /_R$/.test(nm) ? nm.replace(/_R$/, "_L") : null; return o ? bones.findIndex(x => x.name === o) : -1; });
    // (each leg's middle across the body and its thickness, at the hip joint and at the knee, for the skirt between the legs)
    const capR = nm => (caps.find(c => c.name === nm) || { r: 0.06 * u }).r, at = (k) => ({ s: heads[k].clone().sub(hc).dot(F.side), h: heads[k].clone().sub(hc).dot(F.up) });
    const legSide = { L: { top: at(map.thigh_L), knee: at(map.shin_L), rTop: capR("thigh_L"), rKnee: capR("shin_L") }, R: { top: at(map.thigh_R), knee: at(map.shin_R), rTop: capR("thigh_R"), rKnee: capR("shin_R") } };
    return { chains, caps, F, hc, z, armOf, legOf, twin, legSide, arms: { L: [map.upperarm_L, map.forearm_L, map.hand_L], R: [map.upperarm_R, map.forearm_R, map.hand_R] }, heads };
  }
  // a garment's weights with its free cloth on the swing bones. G: its points at rest (flat xyz, same frame as the heads),
  // wt: { idx, w, k }, rig: swingRig's, surf: the body's surface (surface()). Returns { idx, w, k: 4, swung: points moved }
  function swingWeights(G, wt, rig, surf, u, o, GT) {
    o = Object.assign({}, SWINGSET, o || {});
    const T = root.THREE, K = wt.k || 4, n = G.length / 3, idx = new Uint16Array(n * K), w = new Float32Array(n * K), sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const sk = rig.chains.filter(c => c.skirt).sort((a, b) => a.ang - b.ang), H = rig.heads, F = rig.F, p = new T.Vector3(); let swung = 0;
    const along = (pts, at) => { // piecewise-linear shares over bones at params pts (sorted), for param at
      if (at <= pts[0]) return [[0, 1]]; for (let k = 0; k + 1 < pts.length; k++) if (at <= pts[k + 1]) { const f = (at - pts[k]) / (pts[k + 1] - pts[k]); return [[k, 1 - f], [k + 1, f]]; } return [[pts.length - 1, 1]]; };
    // a skirt: cloth that joins across between the legs halfway down the thighs (a robe, a dress, a long tunic); a trouser
    // leg or a short hem does not, and stays on the legs' bones
    let across = 0; if (sk.length >= 2) { const hm = 0.5 * sk[0].h[1]; for (let i = 0; i < n; i++) { p.set(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]).sub(rig.hc); if (Math.abs(p.dot(F.up) - hm) < o.acrossBand * u && Math.abs(p.dot(F.side)) < o.acrossBand * u) across++; } }
    const skirt = across >= 3;
    // the skirt's swing share a point (cloth off the legs, below the hips), evened out over the cloth (SWINGSET.shareSmooth
    // rounds; points at one spot welded) so the cloth passes gently from following the legs to swinging and never tears there
    const share = new Float64Array(n);
    if (skirt) { for (let i = 0; i < n; i++) { p.set(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]); const hgt = p.clone().sub(rig.hc).dot(F.up), h2 = nearest(surf, p.x, p.y, p.z), fr = h2 ? sm((Math.sqrt(h2.d2) / u - o.skirtFree[0]) / (o.skirtFree[1] - o.skirtFree[0])) : 1; // (cloth in front of or behind a leg follows that leg: in a stride the leg carries it forward and back, which the swing
        // bones, hanging round the hips, cannot; only the cloth beside and between the legs swings; SWINGSET.legSide)
        let lg = 1; for (const c of rig.caps) { if (!/^(thigh|shin)_/.test(c.name)) continue; const A = H[c.a], B = H[c.b], ab = B.clone().sub(A), t = p.clone().sub(A).dot(ab) / ab.lengthSq(); if (t < -0.1 || t > 1.1) continue;
          const lat = Math.abs(p.clone().sub(A.clone().addScaledVector(ab, Math.min(1, Math.max(0, t)))).dot(F.side)); lg = Math.min(lg, sm((lat - c.r) / (o.legSide * u))); }
        share[i] = fr * lg * sm(-hgt / (o.hipFade * u)); }
      if (GT && GT.length && o.shareSmooth > 0) { const tol = 1e-6 * u + 1e-9, weld = new Int32Array(n), first = new Map(); for (let i = 0; i < n; i++) { const key = Math.round(G[i * 3] / tol) + "," + Math.round(G[i * 3 + 1] / tol) + "," + Math.round(G[i * 3 + 2] / tol); if (!first.has(key)) first.set(key, i); weld[i] = first.get(key); }
        const sum = new Float64Array(n), cnt = new Float64Array(n), E = []; for (let t = 0; t + 2 < GT.length; t += 3) for (const [a, b] of [[GT[t], GT[t + 1]], [GT[t + 1], GT[t + 2]], [GT[t + 2], GT[t]]]) { const A = weld[a], B = weld[b]; if (A !== B) { E.push(A, B); cnt[A]++; cnt[B]++; } }
        for (let i = 0; i < n; i++) if (weld[i] !== i) share[i] = share[weld[i]];
        for (let r = 0; r < o.shareSmooth; r++) { sum.fill(0); for (let e = 0; e < E.length; e += 2) { sum[E[e]] += share[E[e + 1]]; sum[E[e + 1]] += share[E[e]]; } for (let i = 0; i < n; i++) if (cnt[i] > 0) share[i] = 0.5 * share[i] + 0.5 * sum[i] / cnt[i]; }
        for (let i = 0; i < n; i++) if (weld[i] !== i) share[i] = share[weld[i]]; }
      // (the evening-out leaves a faint share far down the legs: a hem point by the foot then moved a few mm with the chains and
      // went into the foot in T; under SWINGSET.minShare it eases to none)
      for (let i = 0; i < n; i++) share[i] = sm((share[i] - o.minShare) / o.minShare) * share[i]; }
    for (let i = 0; i < n; i++) {
      // the point's weights, split into what is on each arm and the rest
      const arm = { L: new Map(), R: new Map() }, rest = new Map(); let aL = 0, aR = 0;
      for (let j = 0; j < K; j++) { const x = wt.w[i * K + j]; if (!(x > 0)) continue; const b = wt.idx[i * K + j], a = rig.armOf[b], m = a ? arm[a] : rest; m.set(b, (m.get(b) || 0) + x); if (a === "L") aL += x; else if (a === "R") aR += x; }
      p.set(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]); const out = new Map(); let did = false;
      const put = (m, f) => { for (const [b, x] of m) out.set(b, (out.get(b) || 0) + x * f); }, give = (list, total) => { for (const [b, x] of list) out.set(b, (out.get(b) || 0) + total * x); };
      // the sleeves: the arm's share of a free point moves onto that arm's sleeve bones
      for (const s of ["L", "R"]) { const share = s === "L" ? aL : aR; if (!(share > 0)) continue; let al = 0, list = null;
        const ch = rig.chains.filter(c => !c.skirt && c.side === s), up = ch.find(c => /_up_/.test(c.name)), lo = ch.find(c => /_lo_/.test(c.name));
        if (up && lo && !o.noSleeves) { const h = nearest(surf, p.x, p.y, p.z), free = h ? sm((Math.sqrt(h.d2) / u - o.free[0]) / (o.free[1] - o.free[0])) : 0;
          if (free > 0) { const [a0, a1, a2] = rig.arms[s].map(k => H[k]), seg = (A, B) => { const ab = B.clone().sub(A); return Math.min(1, Math.max(0, p.clone().sub(A).dot(ab) / ab.lengthSq())); };
            const t0 = seg(a0, a1), t1 = seg(a1, a2), d0 = p.distanceTo(a0.clone().lerp(a1, t0)), d1 = p.distanceTo(a1.clone().lerp(a2, t1)), at = d0 <= d1 ? t0 : 1 + t1;
            al = free * sm((at - o.sleeveFrom[0]) / (o.sleeveFrom[1] - o.sleeveFrom[0])); const ids = [up.ids[0], lo.ids[0], lo.ids[1]]; list = along(o.sleeveAt, at).map(([k, f]) => [ids[k], f]); } }
        put(arm[s], 1 - al); if (list && al > 0) { give(list, share * al); did = true; } }
      // the skirt between the legs (17 Dec 2026, every garment in motion: a fitted dress lies in front of and behind the legs, so
      // little of it can swing, and its cloth copied from the nearer leg tore where the nearer leg changes, across the back of the
      // hem in the stride): below the hips the legs' share is split between the two legs by where the point lies between them, in
      // the same proportions down each leg, so the cloth passes smoothly from one leg to the other; SWINGSET.bridge, 0 = off)
      if (skirt && o.bridge > 0 && rig.legOf) { p.set(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]); const q0 = p.clone().sub(rig.hc), hgt = q0.dot(F.up), sd = q0.dot(F.side), f = sm(-hgt / (o.bridge * u));
        // (only the cloth between the legs' inner sides is shared: cloth in front of or behind a leg stays with that leg, or the leg
        // stepping forward comes through it; o.bridgeIn: how far into each leg's thickness the sharing reaches, as a share of it)
        const lerp = (L, h) => { const t = Math.min(1, Math.max(0, (h - L.top.h) / (L.knee.h - L.top.h || -1e-9))); return { s: L.top.s + (L.knee.s - L.top.s) * t, r: L.rTop + (L.rKnee - L.rTop) * t }; };
        const gl = lerp(rig.legSide.L, hgt), gr = lerp(rig.legSide.R, hgt), dir = Math.sign(gl.s - gr.s) || 1, mid = (gl.s + gr.s) / 2;
        let sL = gl.s - dir * o.bridgeIn * gl.r, sR = gr.s + dir * o.bridgeIn * gr.r; if ((sL - sR) * dir < 0.02 * u) { sL = mid + dir * 0.01 * u; sR = mid - dir * 0.01 * u; }
        if (f > 0) { const pro = new Map(); let mL = 0, mR = 0; for (const [b, x] of rest) { const lg = rig.legOf[b]; if (!lg) continue; const key = lg === "L" ? b : rig.twin[b]; if (key < 0) continue; pro.set(key, (pro.get(key) || 0) + x); if (lg === "L") mL += x; else mR += x; }
          const tot = mL + mR; if (tot > 0 && pro.size) { const tL = Math.min(1, Math.max(0, (sd - sR) / (sL - sR || 1e-9))), nL = (1 - f) * mL + f * tot * tL, nR = (1 - f) * mR + f * tot * (1 - tL);
            for (const b of [...rest.keys()]) if (rig.legOf[b]) rest.delete(b); for (const [b, x] of pro) { const sh = x / tot; if (nL * sh > 0) rest.set(b, (rest.get(b) || 0) + nL * sh); const r2 = rig.twin[b]; if (r2 >= 0 && nR * sh > 0) rest.set(r2, (rest.get(r2) || 0) + nR * sh); } } } }
      // the skirt: below the hip joints the rest moves onto the two nearest chains, by height
      const restSum = [...rest.values()].reduce((a, x) => a + x, 0); let al = 0, list = null;
      if (skirt && restSum > 0) { const q = p.clone().sub(rig.hc), hgt = q.dot(F.up); al = share[i];
        if (al > 0) { const ang = Math.atan2(q.dot(F.side), q.dot(F.fwd)); let k1 = sk.findIndex(c => c.ang >= ang); if (k1 < 0) k1 = 0; const k0 = (k1 + sk.length - 1) % sk.length;
          let span = sk[k1].ang - sk[k0].ang; if (span <= 0) span += 2 * Math.PI; let off = ang - sk[k0].ang; if (off < 0) off += 2 * Math.PI; const f = Math.min(1, off / span);
          list = []; for (const [c, cf] of [[sk[k0], 1 - f], [sk[k1], f]]) for (const [k, g] of along(c.h.map(x => -x), -hgt)) list.push([c.ids[k], cf * g]); } }
      put(rest, 1 - al); if (list && al > 0) { give(list, restSum * al); did = true; }
      if (did) swung++;
      // (as many weights a point as came in: the cloth keeps the skin's eight, or the arm breaks; sleeve plan, 17 Dec)
      const top = [...out].sort((a, b) => b[1] - a[1]).slice(0, K), tot = top.reduce((a, e) => a + e[1], 0) || 1; top.forEach(([b, x], k) => { idx[i * K + k] = b; w[i * K + k] = x / tot; });
    }
    return { idx, w, k: K, swung, skirt };
  }
  // the chains settled in the pose the bones are in now (bones: THREE.Bone a skeleton bone, world matrices up to date).
  // Returns { moved: the largest move of a chain's end, in u }
  function swingSettle(bones, rig, u, opts) {
    const T = root.THREE, o = Object.assign({}, SWINGSET, opts || {}), wp = i => bones[i].getWorldPosition(new T.Vector3()), down = rig.F.up.clone().negate();
    // the capsules where the body is now; the body's up is taken from the rest frame turned with the hips (a crouch or stride keeps the hips upright)
    const caps = rig.caps.map(c => ({ A: wp(c.a), B: wp(c.b), r: c.r, name: c.name }));
    const push = (x, ch, k) => { caps.forEach((c, ci) => { const keep = ch.keep ? ch.keep[k][ci] : (ch.skirt ? c.name === "trunk" : /^(shin|foot)/.test(c.name)) ? null : c.r + o.margin * u; if (keep === null) return; const R = keep + (ch.keep ? (ch.skirt ? o.extra : o.sleeveExtra) * u : 0), ab = c.B.clone().sub(c.A), t = Math.min(1, Math.max(0, x.clone().sub(c.A).dot(ab) / (ab.lengthSq() || 1))), q = c.A.clone().addScaledVector(ab, t), d = x.clone().sub(q), l = d.length();
      if (l < R) { if (l < 1e-9) d.copy(rig.F.fwd); x.copy(q).addScaledVector(d.normalize(), R); } }); };
    let moved = 0; const wq = new T.Quaternion(), pq = new T.Quaternion(), qd = new T.Quaternion();
    for (const ch of rig.chains) {
      const m = ch.ids.length, root0 = wp(ch.ids[0]), tgt = [];
      for (let k = 0; k < m; k++) tgt.push(k + 1 < m ? wp(ch.ids[k + 1]) : (() => { const e = bones[ch.ids[k]].matrixWorld.elements, X = new T.Vector3(e[0], e[1], e[2]).normalize(); return wp(ch.ids[k]).addScaledVector(X, ch.lens[k]); })());
      const x = tgt.map(t => t.clone());
      for (let it = 0; it < o.iters; it++) {
        for (let k = 0; k < m; k++) x[k].lerp(tgt[k], o.stiff).addScaledVector(down, o.grav * ch.lens[k]);
        let prev = root0; for (let k = 0; k < m; k++) { const d = x[k].clone().sub(prev); if (d.lengthSq() < 1e-14) d.copy(down); x[k].copy(prev).addScaledVector(d.normalize(), ch.lens[k]); push(x[k], ch, k); prev = x[k]; }
      }
      moved = Math.max(moved, x[m - 1].distanceTo(tgt[m - 1]) / u);
      // the bones turned to point at their settled joints, from the root out
      let prev = root0;
      for (let k = 0; k < m; k++) { const b = bones[ch.ids[k]], e = b.matrixWorld.elements, cur = new T.Vector3(e[0], e[1], e[2]).normalize(), want = x[k].clone().sub(prev).normalize();
        qd.setFromUnitVectors(cur, want); b.getWorldQuaternion(wq); if (b.parent) b.parent.getWorldQuaternion(pq); else pq.identity();
        b.quaternion.copy(pq.invert().multiply(qd).multiply(wq)); b.updateMatrixWorld(true); prev = wp(ch.ids[k]).addScaledVector(want, ch.lens[k]); }
    }
    return { moved };
  }
  // each group's spring on the shared rule (spring_core.js: the approved Reel F core plus cone, wind and ground); [stiffness,
  // damping (the core's drag), gravity share, wind share, cone in degrees]. PLACEHOLDERS for the skirt and sleeves until Joel's
  // look at the game's spring (swing plan G2): a skirt stiffer than hair and held near its fitted shape (gravity 0.3), so at rest
  // it is the shape MeshTailor measured in the walk
  const SWINGSPRING = { skirt: [2.0, 0.3, 0.3, 0.5, 35], sleeve: [1.5, 0.3, 0.5, 0.5, 45] };
  // the swing hand-off (villager swing plan, "The hand-off"), version 2, the same in MeshTailor and MeshBarber: each chain's name,
  // group (skirt, sleeve, hair, beard), bones by name (never by number), its own spring (stiffness, damping, gravity share,
  // wind share, cone in degrees), each joint's radius and its clearance from each capsule (null: that capsule is not kept
  // off); the capsules by bone name. Lengths in metres and again in body units (hips to neck, bodyUnit), so a scaled child
  // needs no special case. Frame: front +x, left +y, up +z (only directions need it; a skirt's export has none). The version 1
  // block (spring) stays for a reader made for it. Carried in the GLB's extras and as a sidecar JSON with the same content.
  // (u: the unit, a metre on a body of the usual size)
  function swingExport(rig, names, u, o) {
    const r4 = v => +v.toFixed(4), z = rig.z || 0.3 * u, both = v => ({ m: r4(v / u), body: r4(v / z) });
    const out = { version: 2, rule: "spring_core.js: the approved hair spring (Reel F) plus cone, wind and ground", step: +(1 / 120).toFixed(9),
      units: "metres", frame: { front: "+x", left: "+y", up: "+z" }, bodyUnit: r4(z / u), collar: (o && o.collar) || null,
      chains: rig.chains.map(c => { const g = c.skirt ? "skirt" : "sleeve", sp = SWINGSPRING[g], rad = (c.skirt ? SWINGSET.extra : SWINGSET.sleeveExtra) * u;
        return { name: c.name, group: g, bones: c.ids.map(i => names[i]), stiffness: sp[0], damping: sp[1], gravity: sp[2], wind: sp[3], cone: sp[4],
          joints: c.ids.map((_, k) => ({ radius: both(rad), clearance: c.keep ? c.keep[k].map(v => v === null ? null : r4(v / u)) : null })) }; }),
      capsules: rig.caps.map(c => ({ name: c.name, from: names[c.a], to: names[c.b], radius: both(c.r) })),
      spring: { stiffness: SWINGSET.stiff, damping: SWINGSET.damping, gravity: SWINGSET.grav } };
    return out;
  }
  // a hand-off's own check (the importer's data check, written once here so both tools and the game's importer agree): returns the
  // problems found, none for a good version 2 file
  function checkHandoff(h) {
    const bad = [], num = v => typeof v === "number" && isFinite(v), len2 = v => v && num(v.m) && num(v.body) && v.m > 0 && v.body > 0;
    if (!h || h.version !== 2) return ["not version 2"];
    if (!num(h.bodyUnit) || h.bodyUnit <= 0) bad.push("bodyUnit");
    if (!h.frame || h.frame.front !== "+x" || h.frame.left !== "+y" || h.frame.up !== "+z") bad.push("frame");
    const caps = h.capsules || []; if (!caps.length) bad.push("no capsules");
    caps.forEach(c => { if (!c.name || !c.from || !c.to || !len2(c.radius)) bad.push("capsule " + c.name); });
    const groups = new Set(["skirt", "sleeve", "hair", "beard"]), seen = new Set();
    (h.chains || []).forEach(c => { const w = "chain " + c.name;
      if (!c.name || seen.has(c.name)) bad.push(w + ": name"); seen.add(c.name);
      if (!groups.has(c.group)) bad.push(w + ": group");
      if (!Array.isArray(c.bones) || !c.bones.length || c.bones.some(b => typeof b !== "string")) bad.push(w + ": bones");
      for (const k of ["stiffness", "damping", "gravity", "wind", "cone"]) if (!num(c[k]) || c[k] < 0) bad.push(w + ": " + k);
      if (num(c.cone) && (c.cone <= 0 || c.cone > 180)) bad.push(w + ": cone range");
      if (!Array.isArray(c.joints) || c.joints.length !== (c.bones || []).length) bad.push(w + ": joints");
      else c.joints.forEach((j, k) => { if (!len2(j.radius)) bad.push(w + ": joint " + k + " radius"); if (j.clearance !== null && (!Array.isArray(j.clearance) || j.clearance.length !== caps.length)) bad.push(w + ": joint " + k + " clearance"); }); });
    if (!(h.chains || []).length) bad.push("no chains");
    return bad;
  }
  /* ---------- poses ---------- */
  // each limb part's direction as [out to its own side, up the body, forward]; L and R may differ (a stride)
  const POSES = {
    rest: { label: "Rest (as loaded)" },
    t: { label: "T pose", all: { upperarm: [1, 0, 0], forearm: [1, 0, 0], thigh: [0.1, -1, 0], shin: [0.1, -1, 0] } },
    a: { label: "A pose", all: { upperarm: [1, -1, 0], forearm: [1, -1.15, 0.08], thigh: [0.1, -1, 0], shin: [0.1, -1, 0] } },
    armsup: { label: "Arms up", all: { upperarm: [0.32, 1, 0.05], forearm: [0.12, 1, 0.22], thigh: [0.08, -1, 0], shin: [0.08, -1, 0] } },
    crouch: { label: "Crouch", floor: true, all: { upperarm: [0.3, -0.55, 0.8], forearm: [0.12, -0.05, 1], thigh: [0.35, -0.3, 1], shin: [0.12, -1, -0.5] } },
    stride: { label: "Stride", floor: true,
      L: { upperarm: [0.18, -1, -0.38], forearm: [0.14, -1, -0.1], thigh: [0.04, -1, 0.5], shin: [0.04, -1, 0.08] },
      R: { upperarm: [0.18, -1, 0.42], forearm: [0.12, -0.75, 0.75], thigh: [0.04, -1, -0.32], shin: [0.04, -1, -0.62] } },
    // the sleeve range (16 Dec 2026, Joel: "thumb is through cloth, arm looks broken at some angles"): the arm poses a sleeve
    // must survive, as studios test them: the elbow bent square and bent far, reaching forward, across the chest, and the
    // arms hanging straight down at the sides (the legs stand)
    elbow90: { label: "Elbow bent", range: "sleeve", all: { upperarm: [0.15, -1, 0], forearm: [0.1, 0, 1], thigh: [0.08, -1, 0], shin: [0.08, -1, 0] } },
    elbow130: { label: "Elbow bent far", range: "sleeve", all: { upperarm: [0.15, -1, 0.1], forearm: [0.05, 0.6, 0.8], thigh: [0.08, -1, 0], shin: [0.08, -1, 0] } },
    reach: { label: "Reach forward", range: "sleeve", all: { upperarm: [0.2, -0.1, 1], forearm: [0.15, 0, 1], thigh: [0.08, -1, 0], shin: [0.08, -1, 0] } },
    across: { label: "Arms across", range: "sleeve", all: { upperarm: [-0.5, -0.4, 0.8], forearm: [-0.9, 0, 0.4], thigh: [0.08, -1, 0], shin: [0.08, -1, 0] } },
    armsdown: { label: "Arms down", range: "sleeve", all: { upperarm: [0.05, -1, 0], forearm: [0.05, -1, 0], thigh: [0.08, -1, 0], shin: [0.08, -1, 0] } },
    // the villager swing plan's extra poses (18 Dec 2026, piece T3): a run's stride (the front thigh high, the back heel kicked up,
    // the elbows bent and swinging) and lying down (on the back, arms and legs a little apart: the body as the game lays it, the
    // tool's checks seeing its cloth and weights; which way "down" is matters only to the spring, test/data/spring_cases.json)
    run: { label: "Run stride", floor: true,
      L: { upperarm: [0.15, -1, -0.55], forearm: [0.1, -0.7, 0.7], thigh: [0.04, -0.55, 0.85], shin: [0.04, -1, 0.1] },
      R: { upperarm: [0.15, -1, 0.6], forearm: [0.1, 0.25, 1], thigh: [0.04, -1, -0.45], shin: [0.04, -0.35, -1] } },
    lying: { label: "Lying down", all: { upperarm: [0.35, -1, 0], forearm: [0.35, -1, 0], thigh: [0.12, -1, 0], shin: [0.12, -1, 0] } },
  };
  // how far a pose folds each knee (degrees between the thigh's and the shin's directions in the pose; a part the pose leaves
  // alone counts as straight): { L, R }
  function kneeFold(name) { const p = POSES[name] || {}, out = {};
    for (const s of SIDES) { const sp = Object.assign({}, p.all || {}, p[s] || {}), a = sp.thigh || [0, -1, 0], b = sp.shin || a, la = Math.hypot(...a), lb = Math.hypot(...b);
      out[s] = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)))) * 180 / Math.PI; }
    return out; }
  // the knee-fold rule (Joel 5 Dec, for every garment): cloth hanging free behind a knee (standing off the skin there by more
  // than 2 cm) rules out a pose that folds that knee past 60 degrees; skinning carries that cloth into the thigh or the calf and
  // no weights avoid it. standoff: { L, R } in metres (null: no cloth there). Returns null or { why, knee, fold }
  const KNEE_FOLD_MAX = 60, KNEE_STANDOFF = 0.02;
  function ruledOut(name, standoff, unit) { const f = kneeFold(name);
    for (const s of SIDES) if (f[s] > KNEE_FOLD_MAX && standoff && standoff[s] !== null && standoff[s] > KNEE_STANDOFF * (unit || 1))
      return { why: "cloth hangs free behind the " + (s === "L" ? "left" : "right") + " knee and this pose folds it " + Math.round(f[s]) + " degrees (over " + KNEE_FOLD_MAX + ")", knee: s, fold: f[s] };
    return null; }
  const AIM = [["upperarm", "forearm"], ["forearm", "hand"], ["thigh", "shin"], ["shin", "foot"]];

  // the body's own frame from its bones: up (hips to chest), side (right shoulder to left shoulder, across the body),
  // forward (the way the toes point). heads: bone start points (world, THREE.Vector3 each)
  function bodyFrame(map, heads, toes) {
    const T = root.THREE, h = i => heads[i];
    const mid = (a, b) => h(a).clone().add(h(b)).multiplyScalar(0.5);
    const hips = map.hips !== undefined ? h(map.hips) : mid(map.thigh_L, map.thigh_R);
    const top = map.chest !== undefined ? h(map.chest) : mid(map.upperarm_L, map.upperarm_R);
    const up = top.clone().sub(hips).normalize();
    const side = h(map.upperarm_L).clone().sub(h(map.upperarm_R)).add(h(map.thigh_L).clone().sub(h(map.thigh_R)));
    side.addScaledVector(up, -side.dot(up)).normalize();
    const fwd = new T.Vector3().crossVectors(side, up).normalize();
    // the toes say which way is forward when the names have left and right the other way round
    if (toes) { let s = 0; for (const s0 of SIDES) { const f = map["foot_" + s0]; if (f !== undefined && toes[s0]) s += toes[s0].clone().sub(h(f)).dot(fwd); } if (s < 0) fwd.negate(); }
    return { up, side, fwd, hips };
  }
  // the shoulder girdle follows the arm (villager shoulders, stage 2, 16 Dec 2026; see SKELETON.md, "Shoulders"): a real arm
  // gets about a third of its lift from the shoulder blade and collarbone, so the shoulder joint rides up, back and in as the
  // arm rises and slides forward round the ribs reaching across. Measured path of the joint: Sensors 2020 20(13):3713, Eq. 12
  // (12 people, raising, 0-150 deg; carried on straight past 150), as shares of the rest collar length; plane shares from
  // Ludewig et al. 2009. The same rule, as data, is skeleton_rules.json "girdle_rule" and tools/skeleton_rules.py fill_girdle.
  const GIRDLE = { on: true, planeBack: 1.0, acrossFwd: 0.25, behindBack: 0.10, up: [-10, 35], fwd: [-25, 30] };
  function girdleFit(th) { const t = Math.min(Math.max(th, 0), 150);
    return [-1.279e-8 * t ** 3 - 1.404e-7 * t ** 2 - 1.416e-3 * t - 0.001883,
      -1.095e-9 * t ** 4 + 4.275e-7 * t ** 3 - 5.57e-5 * t ** 2 + 1.352e-3 * t - 0.009944,
      -7.088e-8 * t ** 3 + 1.623e-5 * t ** 2 + 1.819e-3 * t + 0.007573]; }
  // the joint's shift from hanging (lateral, anterior, superior), shares of the collar length
  function girdlePath(th) { const f0 = girdleFit(0), a = girdleFit(th), s = girdleFit(150).map((v, i) => v - girdleFit(149)[i]), x = Math.max(Math.min(th, 180) - 150, 0);
    return a.map((v, i) => v - f0[i] + x * s[i]); }
  // shift in the chest's frame [forward, outward, up] (shares of the collar length) for an arm at elevation el (deg from
  // hanging) in plane pl (0 out to the side, 90 forward, over 90 across, under 0 behind)
  function girdleShift(el, pl) { const p = girdlePath(el), cl = (v, a, b) => Math.min(Math.max(v, a), b);
    let w = cl(1 - cl(pl, 0, 90) / 180, 0.5, 1); if (pl > 90) w = 0.5 * cl(1 - (pl - 90) / 45, 0, 1);
    const h = cl(Math.sin(cl(el, 0, 180) * Math.PI / 180), 0, 1);
    const fwd = p[1] * GIRDLE.planeBack * w + GIRDLE.acrossFwd * cl((pl - 90) / 45, 0, 1.3) * h - GIRDLE.behindBack * cl(-pl / 45, 0, 1.3) * h;
    return [fwd, p[0], p[2]]; }
  // arm direction (world) -> [elevation, plane] in the body frame F; out: +1 toward this side
  function armAngles(d, F, out) { const up = d.dot(F.up), fw = d.dot(F.fwd), sd = d.dot(F.side) * out;
    return [Math.acos(Math.max(-1, Math.min(1, -up))) * 180 / Math.PI, Math.atan2(fw, sd) * 180 / Math.PI]; }
  // turns the collar (the upper arm's parent) so the shoulder joint goes where the rule puts it for an arm pointing along
  // want, measured from the arm's loaded rest direction rest0 (so the body as loaded does not move). Returns the turn made.
  function girdleTurn(bones, map, s, F, out, want, rest0) {
    const T = root.THREE, ua = bones[map["upperarm_" + s]], col = ua && ua.parent; if (!GIRDLE.on || !col || !col.isBone || map.chest !== undefined && col === bones[map.chest]) return null;
    const C = col.getWorldPosition(new T.Vector3()), S = ua.getWorldPosition(new T.Vector3()), Lv = S.clone().sub(C), L = Lv.length(); if (L < 1e-9) return null;
    const [el, pl] = armAngles(want, F, out), [e0, p0] = armAngles(rest0, F, out), a = girdleShift(el, pl), b = girdleShift(e0, p0);
    const sh = F.fwd.clone().multiplyScalar((a[0] - b[0]) * L).addScaledVector(F.side, out * (a[1] - b[1]) * L).addScaledVector(F.up, (a[2] - b[2]) * L);
    const v = Lv.clone().add(sh).normalize().multiplyScalar(L);
    // limits: up and forward angles of the collar against its loaded rest, in the body frame
    const ang = u => [Math.atan2(u.dot(F.up), Math.hypot(u.dot(F.fwd), u.dot(F.side))) * 180 / Math.PI, Math.atan2(u.dot(F.fwd), u.dot(F.side) * out) * 180 / Math.PI];
    const r0 = ang(Lv), r1 = ang(v), du = Math.min(Math.max(r1[0] - r0[0], GIRDLE.up[0]), GIRDLE.up[1]), df = Math.min(Math.max(r1[1] - r0[1], GIRDLE.fwd[0]), GIRDLE.fwd[1]);
    const e = (r0[0] + du) * Math.PI / 180, az = (r0[1] + df) * Math.PI / 180, hz = Math.cos(e);
    const vv = F.fwd.clone().multiplyScalar(hz * Math.sin(az)).addScaledVector(F.side, out * hz * Math.cos(az)).addScaledVector(F.up, Math.sin(e)).normalize();
    const q = new T.Quaternion().setFromUnitVectors(Lv.clone().normalize(), vv), wq = new T.Quaternion(), pq = new T.Quaternion();
    col.getWorldQuaternion(wq); if (col.parent) col.parent.getWorldQuaternion(pq); else pq.identity();
    col.quaternion.copy(pq.invert().multiply(q).multiply(wq)); col.updateMatrixWorld(true);
    return { up: du, fwd: df, shift: sh };
  }
  // turns the bones (THREE.Bone, already in the scene) into the pose. bones: array, map: role -> index,
  // toes: { L, R } world points ahead of each ankle (optional). Returns lift: how far to move the whole figure along up so its
  // lowest foot stays on the floor (for poses that bend the legs), and up
  function applyPose(name, bones, map, toes) {
    const T = root.THREE, pose = POSES[name]; if (!pose || !pose.all && !pose.L) return { lift: 0 };
    const heads = () => bones.map(b => b.getWorldPosition(new T.Vector3()));
    let H = heads(); const F = bodyFrame(map, H, toes);
    const lowFoot = HH => Math.min(...SIDES.map(s => HH[map["foot_" + s]].clone().sub(F.hips).dot(F.up)));
    const floor0 = lowFoot(H), q = new T.Quaternion(), wq = new T.Quaternion(), pq = new T.Quaternion();
    for (const s of SIDES) {
      const spec = Object.assign({}, pose.all || {}, pose[s] || {});
      // out: across the body toward this limb's own side
      const outSign = Math.sign(H[map["upperarm_" + s]].clone().sub(F.hips).dot(F.side) || (s === "L" ? 1 : -1));
      // the girdle first (it moves the whole arm), then the arm is aimed from where it now is
      if (spec.upperarm && map["forearm_" + s] !== undefined) { const d = spec.upperarm, rest0 = H[map["forearm_" + s]].clone().sub(H[map["upperarm_" + s]]).normalize();
        const want = F.side.clone().multiplyScalar(d[0] * outSign).addScaledVector(F.up, d[1]).addScaledVector(F.fwd, d[2]).normalize();
        girdleTurn(bones, map, s, F, outSign, want, rest0); }
      for (const [part, next] of AIM) {
        const d = spec[part]; if (!d) continue;
        const b = bones[map[part + "_" + s]], c = map[next + "_" + s]; if (!b || c === undefined) continue;
        H = heads();
        const from = H[map[part + "_" + s]], to = H[c], cur = to.clone().sub(from); if (cur.lengthSq() < 1e-12) continue; cur.normalize();
        const want = F.side.clone().multiplyScalar(d[0] * outSign).addScaledVector(F.up, d[1]).addScaledVector(F.fwd, d[2]).normalize();
        q.setFromUnitVectors(cur, want); b.getWorldQuaternion(wq);
        if (b.parent) b.parent.getWorldQuaternion(pq); else pq.identity();
        b.quaternion.copy(pq.invert().multiply(q).multiply(wq)); b.updateMatrixWorld(true);
      }
    }
    H = heads();
    return { lift: pose.floor ? floor0 - lowFoot(H) : 0, up: F.up };
  }

  const api = { ROLES, NEEDED, CLICKS, POSES, parseName, mapBones, nearestBone, surface, nearest, transferWeights, foldWeights, skin, insidePoints, bodyFrame, applyPose, kneeFold, ruledOut, limbChains, armParts, covered, KNEE_FOLD_MAX, KNEE_STANDOFF, GIRDLE, girdlePath, girdleShift, SWINGSET, swingRig, swingWeights, swingSettle, swingExport, SWINGSPRING, checkHandoff };
  if (typeof module === "object" && module.exports) module.exports = api; else root.RigCore = api;
})(typeof window !== "undefined" ? window : globalThis);
