// The cloth maker (cloth plan stage 6; Joel 21 Dec 2026: "id rather pivot frm meshy stuff altgether", "id like t add texture
// capabilities"): linen, wool and hide made by the tool itself, thread by thread, from a seed. No picture is read, so
// nothing here comes from a model or a photograph. A cloth is a square that repeats without a seam, at its real size.
// ClothCore.makeCloth(kind, o): o { seed, px (the square's side in pixels), mpp (metres a pixel), dye [r,g,b] or null (the cloth's
// own colour), uneven (0 to 1: how unevenly the dye took) }. Returns the swatch GarmentCore.bandPaint reads, its alpha the
// cloth's relief (128 the middle): { metresPerPixel, cloth: { w, h, data }, clothMean, band, emblem, kind, threads }.
// Breaks (DRAPE_BREAK): clothseam (the noise does not wrap: a line at every repeat), clothweave (no threads),
// clothseed (the seed is not read), clotheven (the dye takes evenly whatever is asked)
(function (root) {
  "use strict";
  const BRK = (typeof process !== "undefined" && process.env && process.env.DRAPE_BREAK) || "";
  // thread: metres across one thread; over: how many threads it passes over and under (1 plain, 2 twill); slub: how far a
  // hand-spun thread swells and thins; colour: undyed. (Placeholder sizes: coarse hand-spun cloth, to be judged on a sheet)
  const CLOTHS = {
    linen: { name: "Linen", thread: 0.0016, over: 1, slub: 0.5, shade: 0.10, blotch: 0.07, fuzz: 0.04, colour: [176, 158, 126] },
    wool: { name: "Wool", thread: 0.0025, over: 2, slub: 0.35, shade: 0.09, blotch: 0.10, fuzz: 0.09, colour: [148, 128, 100] },
    fur: { name: "Fur", thread: 0, over: 0, slub: 0, shade: 0, blotch: 0.10, fuzz: 0.03, colour: [118, 92, 70] },
    hide: { name: "Hide", thread: 0, over: 0, slub: 0, shade: 0, blotch: 0.20, fuzz: 0.08, colour: [134, 98, 66] },
  };
  const hash = (a, b, s) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const mod = (a, n) => ((a % n) + n) % n;
  // smooth noise, 0 to 1, that repeats after nx by ny cells
  function noise(x, y, nx, ny, s) { const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const h = BRK === "clothseam" ? (a, b) => hash(a + (a >= nx ? 977 : 0), b + (b >= ny ? 977 : 0), s) : (a, b) => hash(mod(a, nx), mod(b, ny), s);
    return (h(ix, iy) * (1 - sx) + h(ix + 1, iy) * sx) * (1 - sy) + (h(ix, iy + 1) * (1 - sx) + h(ix + 1, iy + 1) * sx) * sy; }
  // several sizes of it, largest `size` metres; W the square's side in metres
  function cloud(x, y, size, W, s, oct) { let v = 0, a = 0.5, t = 0, n = Math.max(1, Math.round(W / size)); for (let k = 0; k < oct; k++) { v += a * noise(x / W * n, y / W * n, n, n, s + k * 31); t += a; a *= 0.5; n *= 2; } return v / t - 0.5; }
  function makeCloth(kind, o) {
    const K = CLOTHS[kind]; if (!K) throw new Error("no cloth called " + kind); o = o || {};
    const px = o.px || 1024, mpp = o.mpp || 0.0005, W = px * mpp, seed = BRK === "clothseed" ? 1 : (o.seed === undefined ? 1 : o.seed) | 0, base = o.dye || K.colour, uneven = BRK === "clotheven" ? 0.25 : o.uneven === undefined ? 0.25 : o.uneven;
    // (a whole number of threads, and of the weave's own repeat, so the square meets itself)
    const rep = K.over * 2, n = K.thread && BRK !== "clothweave" ? Math.max(rep, Math.round(W / K.thread / rep) * rep) : 0, data = new Uint8ClampedArray(px * px * 4), sum = [0, 0, 0];
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) { const x = (i + 0.5) * mpp, y = (j + 0.5) * mpp; let L = 1, h = 0;
      if (n) { const fx = x / W * n, fy = y / W * n, a = Math.floor(fx), b = Math.floor(fy), u = 2 * (fx - a) - 1, v = 2 * (fy - b) - 1;
        // (which thread lies on top here: the upright one or the crossing one; its round top, its own shade, its swellings)
        const up = mod(a + b, rep) < K.over, id = up ? a : b, along = up ? y : x, across = up ? u : v, side = up ? 0 : 5000;
        const m = Math.max(1, Math.round(W / 0.045)), sl = noise(along / W * m, id + 0.5, m, n, seed + 71 + side) - 0.5, wide = 1 + K.slub * sl;
        const round = Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(across) / wide) ** 2)), over = up ? v : u, dive = 1 - 0.35 * over * over;
        h = round * dive; L *= 0.80 + 0.26 * h; L *= 1 + 2 * K.shade * (hash(id, side, seed + 7) - 0.5) + 2.2 * K.shade * sl; }
      else if (kind === "hide") { // (suede's nap in two directions, the veins and creases where two noises cross their middles)
        const g = cloud(x, y, 0.006, W, seed + 11, 3), c = Math.abs(cloud(x, y, 0.09, W, seed + 23, 3)), c2 = Math.max(0, 1 - c / 0.012);
        h = 0.5 + g - 0.5 * c2; L *= 1 + 0.35 * g - 0.10 * c2; }
      else if (kind === "fur") { // (hair lying down the square, in locks: fine noise drawn out along it, bent a little; the ends of the locks lighter, dark between them)
        const bx = x + 0.004 * cloud(x, y, 0.03, W, seed + 5, 2), nx = Math.round(W / 0.0008), ny = Math.round(W / 0.022), lx = Math.round(W / 0.006), ly = Math.round(W / 0.03), hair = noise(bx / W * nx, y / W * ny, nx, ny, seed + 61), lock = noise(bx / W * lx, y / W * ly, lx, ly, seed + 67);
        h = 0.55 * hair + 0.45 * lock; L *= 0.62 + 0.42 * hair + 0.34 * lock; }
      const f = cloud(x, y, 0.0025, W, seed + 41, 2), b1 = cloud(x, y, 0.13, W, seed + 53, 3); L *= 1 + 2 * K.fuzz * f + 2 * K.blotch * b1;
      // (the dye: where it took less the cloth's own colour shows through, in soft patches)
      const take = o.dye ? Math.max(0, Math.min(1, 1 - uneven * (0.30 + 1.6 * cloud(x, y, 0.17, W, seed + 97, 3)))) : 1, q = (j * px + i) * 4;
      for (let k = 0; k < 3; k++) { data[q + k] = (base[k] * take + K.colour[k] * (1 - take)) * L; sum[k] += data[q + k]; }
      data[q + 3] = 40 + 175 * Math.max(0, Math.min(1, h)); }
    const none = { w: 1, h: 1, data: new Uint8ClampedArray(4) };
    return { metresPerPixel: mpp, cloth: { w: px, h: px, data }, clothMean: sum.map(v => v / (px * px)), band: none, emblem: none, bandHemGap: 0, kind, threads: n };
  }
  // Your own cloth picture as a swatch: pic { w, h, data RGBA } showing `wide` metres of cloth across. Its last tenth across and
  // down is faded into its first, so it repeats without a line; its fine light and dark (against a soft copy of itself) is its
  // relief. Break ownseam (not faded: a line at every repeat)
  function fromPicture(pic, wide) {
    const f = BRK === "ownseam" ? 0 : 0.1, w = Math.max(2, Math.round(pic.w * (1 - f))), h = Math.max(2, Math.round(pic.h * (1 - f))), mx = pic.w - w, my = pic.h - h, d = pic.data, out = new Uint8ClampedArray(w * h * 4), sum = [0, 0, 0], lum = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (y * w + x) * 4, a = x < mx ? 1 - (x + 0.5) / mx : 0, b = y < my ? 1 - (y + 0.5) / my : 0;
      for (let k = 0; k < 3; k++) { const at = (i, j) => d[(j * pic.w + i) * 4 + k], top = at(x, y) * (1 - a) + (a ? at(x + w, y) * a : 0), low = b ? at(x, y + h) * (1 - a) + (a ? at(x + w, y + h) * a : 0) : 0, v = top * (1 - b) + low * b; out[q + k] = v; sum[k] += v; }
      lum[y * w + x] = 0.3 * out[q] + 0.59 * out[q + 1] + 0.11 * out[q + 2]; }
    // (the soft copy: means over a square about 1 cm across, wrapping, by running sums along each row and then each column)
    const r = Math.max(1, Math.min(Math.floor(Math.min(w, h) / 4), Math.round(0.005 / (wide / pic.w)))), n = 2 * r + 1, t = new Float32Array(w * h), s = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let v = 0; for (let k = -r; k <= r; k++) v += lum[y * w + mod(k, w)]; for (let x = 0; x < w; x++) { t[y * w + x] = v / n; v += lum[y * w + mod(x + r + 1, w)] - lum[y * w + mod(x - r, w)]; } }
    for (let x = 0; x < w; x++) { let v = 0; for (let k = -r; k <= r; k++) v += t[mod(k, h) * w + x]; for (let y = 0; y < h; y++) { s[y * w + x] = v / n; v += t[mod(y + r + 1, h) * w + x] - t[mod(y - r, h) * w + x]; } }
    for (let i = 0; i < w * h; i++) out[i * 4 + 3] = 128 + 2 * (lum[i] - s[i]);
    const none = { w: 1, h: 1, data: new Uint8ClampedArray(4) };
    return { metresPerPixel: wide / pic.w, cloth: { w, h, data: out }, clothMean: sum.map(v => v / (w * h)), band: none, emblem: none, bandHemGap: 0, kind: "own", threads: 0 };
  }
  // ---- paint on cloth: a border along the edges, a handprint, mud (Joel 21 Dec 2026: "a hem pattern and a handprint on a muddy
  // red tunic") ----
  // A painted border: rows of marks drawn from Stone Age ones (zigzags, rows of dots, short strokes between two lines), as wide as `high`
  // metres, repeating without a seam; each stroke by hand: its edge wavers, its paint thins where the cloth's threads stand
  // low. o { kind, seed, mpp, ink, ink2 }. Returns { w, h, data }, the alpha how much paint lies there. Break borderseam
  const BORDERS = { zigzag: { name: "Zigzag", high: 0.075, step: 0.052 }, dots: { name: "Dots", high: 0.05, step: 0.026 }, strokes: { name: "Strokes", high: 0.045, step: 0.017 } };
  const INKS = { chalk: [222, 208, 180], soot: [44, 34, 28], ochre: [150, 62, 36], sun: [196, 146, 70] };
  function border(kind, o) {
    const K = BORDERS[kind]; if (!K) throw new Error("no border called " + kind); o = o || {};
    const mpp = o.mpp || 0.0005, reps = Math.max(4, Math.round(0.42 / K.step)), W = reps * K.step, w = Math.round(W / mpp), px = W / w, h = Math.round(K.high / px), seed = (o.seed || 3) | 0, A = o.ink || INKS.chalk, B = o.ink2 || INKS.soot, data = new Uint8ClampedArray(w * h * 4), hi = K.high;
    const wob = (x, y, s) => 2 * cloud(x, y, 0.03, W, seed + s, 3), sm = (d, half) => Math.max(0, Math.min(1, (half - d) / 0.0009 + 0.5)), jit = (k, s) => hash(mod(k, reps), s, seed) - 0.5;
    const tri = (x, off) => { const f = mod(x / K.step + off, 1); return Math.abs(2 * f - 1); };   // (0 to 1 to 0 over a step)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x0 = (i + 0.5) * px, y = (j + 0.5) * px, x = x0 + 0.0018 * wob(x0, y, 1), v = y + 0.0016 * wob(x0, y, 2); let a = 0, b = 0;
      const k = Math.floor(x / K.step), f = x / K.step - k, line = (at, half) => sm(Math.abs(v - at - 0.0012 * wob(x0, at, 9)), half * (1 + 0.5 * wob(x0, y, 5)));
      a = Math.max(line(0.004, 0.0022), line(hi - 0.004, 0.0022));
      const dot = (cx, cy, r, n) => sm(Math.hypot((f - cx) * K.step - 0.0016 * jit(k, n), v - cy - 0.0016 * jit(k, n + 1)), r * (1 + 0.35 * jit(k, n + 2)));
      if (kind === "zigzag") { const lo = 0.016, top = hi - 0.016, z = lo + (top - lo) * tri(x, 0), slope = 2 * (top - lo) / K.step, d = Math.abs(v - z) / Math.hypot(1, slope);
        a = Math.max(a, sm(d, 0.0034 * (1 + 0.4 * wob(x0, y, 7)))); b = Math.max(sm(Math.abs(v - z - 0.0125) / Math.hypot(1, slope), 0.0017), sm(Math.abs(v - z + 0.0125) / Math.hypot(1, slope), 0.0017)) * (v > lo - 0.004 && v < top + 0.004 ? 1 : 0);
        a = Math.max(a, dot(0.5, hi - 0.0175, 0.0036, 20)); const g = mod(x / K.step + 0.5, 1), k2 = Math.floor(x / K.step + 0.5); a = Math.max(a, sm(Math.hypot((g - 0.5) * K.step - 0.0016 * jit(k2, 30), v - 0.0175 - 0.0016 * jit(k2, 31)), 0.0036 * (1 + 0.35 * jit(k2, 32)))); }
      else if (kind === "dots") { a = Math.max(a, dot(0.25, hi * 0.36, 0.0036, 20), dot(0.75, hi * 0.64, 0.0036, 24)); b = Math.max(dot(0.75, hi * 0.36, 0.0022, 28), dot(0.25, hi * 0.64, 0.0022, 32)); }
      else { const at = (f - 0.5) * K.step - 0.0014 * jit(k, 20) - (v - hi / 2) * 0.35; a = Math.max(a, sm(Math.abs(at), 0.0024 * (1 + 0.4 * jit(k, 21))) * sm(Math.abs(v - hi / 2), hi / 2 - 0.0105 - 0.002 * jit(k, 22))); }
      b *= 1 - a; const thin = Math.max(0, Math.min(1, 0.93 + 0.9 * cloud(x0, y, 0.012, W, seed + 61, 3) + 0.5 * cloud(x0, y, 0.05, W, seed + 67, 2))), t = a + b, q = (j * w + i) * 4;
      for (let c = 0; c < 3; c++) data[q + c] = t ? (A[c] * a + B[c] * b) / t : A[c]; data[q + 3] = 255 * Math.min(1, t) * thin; }
    if (BRK === "borderseam") for (let j = 0; j < h; j++) for (let i = 0; i < Math.round(w / 20); i++) data[(j * w + i) * 4 + 3] = 0;
    return { w, h, data, metresPerPixel: px, kind };
  }
  // A handprint in paint, from the print's own touch (patterns/handprint.js): thick where the hand pressed, thin and broken
  // where it hardly touched, a few drops round it. o { seed, mpp, ink }. Break handseed (every print the same)
  function handprint(print, o) {
    o = o || {}; const mpp = o.mpp || 0.0005, pad = 0.02, w = Math.round((print.w * print.metresPerPixel + 2 * pad) / mpp), h = Math.round((print.h * print.metresPerPixel + 2 * pad) / mpp), seed = BRK === "handseed" ? 1 : (o.seed || 1) | 0, ink = o.ink || INKS.chalk, data = new Uint8ClampedArray(w * h * 4);
    const bin = typeof atob === "function" ? atob(print.touch) : Buffer.from(print.touch, "base64").toString("binary"), at = (x, y) => { if (x < 0 || y < 0 || x >= print.w || y >= print.h) return 0; const k = y * print.w + x, b = bin.charCodeAt(k >> 1); return (k & 1 ? b & 15 : b >> 4) / 15; }, L = 4;
    const drops = Array.from({ length: 9 }, (_, k) => [pad + hash(k, 1, seed) * print.w * print.metresPerPixel, pad + hash(k, 2, seed) * print.h * print.metresPerPixel, 0.0007 + 0.0016 * hash(k, 3, seed) ** 2]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const X = (i + 0.5) * mpp, Y = (j + 0.5) * mpp, n1 = cloud(X, Y, 0.02, L, seed + 5, 3), n2 = cloud(X, Y, 0.0035, L, seed + 6, 2), fx = (X - pad + 0.0025 * n1) / print.metresPerPixel - 0.5, fy = (Y - pad + 0.0025 * n2) / print.metresPerPixel - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const t = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty; let a = Math.max(0, Math.min(1, (t * 1.5 - 0.42 + 0.55 * n1 + 0.75 * n2) / 0.35)) * Math.min(1, 0.80 + 0.35 * t + 0.6 * n2);
      for (const d of drops) a = Math.max(a, Math.max(0, Math.min(1, (d[2] - Math.hypot(X - d[0], Y - d[1])) / 0.0008 + 0.5)) * 0.8);
      const q = (j * w + i) * 4; for (let c = 0; c < 3; c++) data[q + c] = ink[c] * (0.94 + 0.2 * n2 + 0.12 * n1); data[q + 3] = 255 * a; }
    return { w, h, data, metresPerPixel: mpp };
  }
  // the dyes offered for a made cloth (null: undyed); any other as "#rrggbb"
  const DYES = { undyed: null, red_ochre: [140, 60, 38], umber: [86, 58, 40], charcoal: [62, 54, 48], yellow_ochre: [170, 124, 56] };
  const dyeOf = d => { if (/^#[0-9a-f]{6}$/i.test(d || "")) return [1, 3, 5].map(i => parseInt(d.slice(i, i + 2), 16)); return DYES[d] || null; };
  // "linen:red_ochre", "wool:#554433", "own:undyed": a made cloth and its dye as the page keeps it; null for anything else
  const pick = v => { const m = /^(linen|wool|hide|own):(.*)$/.exec(v || ""); return m ? { kind: m[1], dye: m[2] || "undyed" } : null; };
  const api = { CLOTHS, DYES, BORDERS, INKS, border, handprint, dyeOf, pick, makeCloth, fromPicture };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ClothCore = api;
})(typeof self !== "undefined" ? self : this);
