// a PNG read in Node with no package (8-bit grey, RGB or RGBA, not interlaced): { w, h, data: RGBA }, for the checks that
// need the band's swatch (patterns/band_swatch.js holds its pictures as PNG)
"use strict";
const zlib = require("zlib");
module.exports = function (buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString("ascii", p + 4, p + 8), d = buf.slice(p + 8, p + 8 + len);
    if (type === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[12] !== 0) throw new Error("png: 8-bit, not interlaced only"); ct = d[9]; }
    else if (type === "IDAT") idat.push(d); else if (type === "IEND") break; p += 12 + len; }
  const ch = { 0: 1, 2: 3, 6: 4 }[ct]; if (!ch) throw new Error("png: colour type " + ct);
  const raw = zlib.inflateSync(Buffer.concat(idat)), st = w * ch, out = new Uint8ClampedArray(w * h * 4), cur = new Uint8Array(st), prev = new Uint8Array(st);
  for (let y = 0; y < h; y++) { const f = raw[y * (st + 1)], row = raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1));
    for (let x = 0; x < st; x++) { const a = x >= ch ? cur[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0; let v = row[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255; }
    for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (ch === 1) { out[o] = out[o + 1] = out[o + 2] = cur[x]; out[o + 3] = 255; } else { out[o] = cur[x * ch]; out[o + 1] = cur[x * ch + 1]; out[o + 2] = cur[x * ch + 2]; out[o + 3] = ch === 4 ? cur[x * ch + 3] : 255; } }
    prev.set(cur); }
  return { w, h, data: out };
};
// the band's swatch from patterns/band_swatch.js, read as bandPaint takes it
module.exports.bandSwatch = function (file) {
  const fs = require("fs"), s = fs.readFileSync(file, "utf8"), j = JSON.parse(s.slice(s.indexOf("= {") + 2, s.lastIndexOf(";"))), rd = module.exports, im = k => rd(Buffer.from(j.png[k], "base64"));
  return { metresPerPixel: j.metresPerPixel, cloth: im("cloth"), band: im("band"), emblem: im("emblem"), bandHemGap: j.band.hemGap, clothMean: j.cloth.meanRGB };
};
