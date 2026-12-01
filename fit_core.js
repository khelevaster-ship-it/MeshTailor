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
    return { id, parts, welded };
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

  const api = { KINDS, KIND_TEXT, kindByName, garmentByName, pieceParts, guessKind };
  api.source = "(" + fitCoreSource.toString() + ")(self);";
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.FitCore = api;
})(typeof self !== "undefined" ? self : this);
