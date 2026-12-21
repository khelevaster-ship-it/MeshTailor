// The band's cloth on the page (Joel 19 Dec 2026: every villager in matching, finished clothes, none in plain cloth): Clothe's
// Cloth choice paints the made garment from the band's swatch in the chosen dye, and the long robe, which has no paint of its
// own to carry, takes the band's cloth (red ochre) instead of a plain colour.   node test/band_paint_page_checks.js
//   BREAK=<name>: robeplain (the robe is left a plain colour)   clothechoice (the Cloth choice is ignored: the reference's paint)
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = { robeplain: ["app.js", 'return p.opts.pattern && !garmentPaintName(p) ? "red_ochre" : null;', "return null;"],
  clothechoice: ["app.js", "if (S.clothePaint) p.opts.band = S.clothePaint;\n    p.opts.pattern = key;", "p.opts.pattern = key;"] };
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-band-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500); await pg.evaluate(() => window.__clothpinApi.newBody(BodyCore.randomValues("man", 3), "man"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 });
  // the cloth's mean colour and spread over the garment's own picture, read where its triangles' middles fall
  const look = name => pg.evaluate(n => { const S = window.__clothpin, g = S.pieces.find(q => q.garment && q.name.startsWith(n)); if (!g) return null; const cv = g.mesh.material.userData.paintCanvas;
    if (!cv) return { painted: false, band: g.mesh.material.userData.band || null }; const W = cv.width, d = cv.getContext("2d").getImageData(0, 0, W, W).data, UV = g.mesh.geometry.attributes.uv.array, I = g.mesh.geometry.index.array; const m = [0, 0, 0]; let k = 0, s1 = 0, s2 = 0;
    for (let t = 0; t < I.length; t += 9) { const x = Math.min(W - 1, (UV[I[t] * 2] + UV[I[t + 1] * 2] + UV[I[t + 2] * 2]) / 3 * W | 0), y = Math.min(W - 1, (UV[I[t] * 2 + 1] + UV[I[t + 1] * 2 + 1] + UV[I[t + 2] * 2 + 1]) / 3 * W | 0), o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) m[c] += d[o + c]; const l = 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; s1 += l; s2 += l * l; k++; }
    return { painted: !!g.garment.painted, mean: m.map(v => Math.round(v / k)), spread: +Math.sqrt(s2 / k - (s1 / k) ** 2).toFixed(1) }; }, name);
  const made = n => pg.waitForFunction(x => window.__clothpin.pieces.some(q => q.garment && q.name.startsWith(x)) && !window.__clothpin.garmentBusy, n, { timeout: 600000, polling: 1000 });
  // 1. the robe with the Cloth choice left at the pattern's own paint: the band's cloth in red ochre, not a plain colour
  await pg.evaluate(() => { window.__clothpin.noKindCard = true; window.__clothpin.clothePaint = null; window.__clothpinApi.clothe("robe"); }); await made("Robe");
  const robe = await look("Robe"), sw = await pg.evaluate(() => window.MeshTailorPatterns && window.MeshTailorPatterns.band_swatch ? window.MeshTailorPatterns.band_swatch.cloth.meanRGB : null);
  check("robe: the long robe (no paint of its own) wears the band's cloth in red ochre, with its grain, not a plain colour (break robeplain)",
    !!robe && robe.painted && !!sw && robe.spread > 5 && Math.max(...robe.mean.map((v, c) => Math.abs(v - sw[c]))) < 30, JSON.stringify(robe) + " swatch " + JSON.stringify(sw));
  // 2. the Cloth choice: a second robe made with the choice set to umber comes out umber
  await pg.evaluate(() => { const S = window.__clothpin; for (const q of S.pieces) if (q.garment) window.__clothpinApi.setRole(q, "hidden"); S.pieces.filter(q => q.garment).forEach(q => { q.name = "Old" + q.name; q.garment = null; }); S.clothePaint = "umber"; window.__clothpinApi.clothe("robe"); });
  await made("Robe"); const um = await look("Robe"), U = await pg.evaluate(() => GarmentCore.BAND_PALETTE.umber);
  check("choice: with Cloth set to umber, Clothe's robe comes out in the band's cloth dyed umber (within 10 of it in each channel, red ochre is 16 off; break clothechoice)",
    !!um && um.painted && Math.max(...um.mean.map((v, c) => Math.abs(v - U[c]))) < 10, JSON.stringify(um) + " umber " + JSON.stringify(U));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); console.log(fails ? fails + " band paint page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all band paint page checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
