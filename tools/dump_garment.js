// Make one of Clothe's garments on a body in the page (headless) and write out its picture and its mesh, as
// tools/make_band_swatch.py reads them.
//   node tools/dump_garment.js <body.glb> <tunic|dress|toga|robe> <out>    ->  <out>.png and <out>.json ({P, U, T, mw})
// Needs Playwright (NODE_PATH pointing at it) and the page's swiftshader flags, as the page checks.
"use strict";
const fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const [bodyFile, kind, out] = process.argv.slice(2);
if (!out) { console.error("usage: node tools/dump_garment.js <body.glb> <tunic|dress|toga|robe> <out>"); process.exit(2); }
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await b.newContext({ viewport: { width: 1100, height: 900 } })).newPage();
  await pg.goto("file://" + path.resolve(__dirname, "..", "index.html"));
  await pg.evaluate(() => { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); }); await pg.waitForTimeout(1500);
  const b64 = fs.readFileSync(bodyFile).toString("base64");
  await pg.evaluate(async ([s, n]) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    await window.__clothpinApi.openFiles([new File([u], n)], { quiet: true }); }, [b64, path.basename(bodyFile)]);
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 });
  await pg.evaluate(k => { window.__clothpin.noKindCard = true; window.__clothpinApi.clothe(k); }, kind);
  await pg.waitForFunction(() => window.__clothpin.pieces.some(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 900000, polling: 1000 });
  const d = await pg.evaluate(() => { const g = window.__clothpin.pieces.find(q => q.garment), G = g.mesh.geometry; g.mesh.updateMatrixWorld();
    const cv = g.mesh.material.userData.paintCanvas;
    return { P: Array.from(G.attributes.position.array), U: Array.from(G.attributes.uv.array), T: Array.from(G.index.array), mw: g.mesh.matrixWorld.elements, png: cv ? cv.toDataURL("image/png") : null }; });
  if (d.png) fs.writeFileSync(out + ".png", Buffer.from(d.png.split(",")[1], "base64")); delete d.png;
  fs.writeFileSync(out + ".json", JSON.stringify(d)); await b.close();
})().catch(e => { console.error(e); process.exit(2); });
