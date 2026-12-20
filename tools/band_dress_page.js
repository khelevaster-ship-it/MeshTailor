// Dress one body in the page (headless) in the band's cloth and save it as the page saves it (rigged on the body's bones,
// with the swing hand-off beside it): the first step of tools/band_outfits.js.
//   NODE_PATH=<playwright> node tools/band_dress_page.js <body.glb> <tunic|dress|toga|robe> <out stem> [dye]
//   -> <out stem>.glb, <out stem>.swing.json      (dye: a BAND_PALETTE name, red_ochre by default; Joel 20 Dec "All red ochre")
"use strict";
const fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const [bodyFile, kind, out, dye] = process.argv.slice(2);
if (!out) { console.error("usage: node tools/band_dress_page.js <body.glb> <tunic|dress|toga|robe> <out stem> [dye]"); process.exit(2); }
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await b.newContext({ viewport: { width: 1100, height: 900 } })).newPage(), errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto("file://" + path.resolve(__dirname, "..", "index.html"));
  await pg.evaluate(() => { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); }); await pg.waitForTimeout(1500);
  const b64 = fs.readFileSync(bodyFile).toString("base64");
  await pg.evaluate(async ([s, n]) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    await window.__clothpinApi.openFiles([new File([u], n)], { quiet: true }); }, [b64, path.basename(bodyFile)]);
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 });
  await pg.evaluate(([k, d]) => { const S = window.__clothpin; S.noKindCard = true; S.clothePaint = d; window.__clothpinApi.clothe(k); }, [kind, dye || "red_ochre"]);
  await pg.waitForFunction(() => window.__clothpin.pieces.some(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 1800000, polling: 1000 });
  const r = await pg.evaluate(async () => { const S = window.__clothpin; S.exportRig = true; S.exportBody = true; S.lastSidecar = null; S.lastExport = null;
    const say = (S.pieces.find(q => q.garment).garmentReport || null);
    document.getElementById("export").click(); for (let k = 0; k < 900 && !S.lastExport; k++) await new Promise(r => setTimeout(r, 200)); await new Promise(r => setTimeout(r, 1000));
    const gl = S.lastExport instanceof ArrayBuffer ? new Uint8Array(S.lastExport) : S.lastExport; let s = ""; for (let i = 0; i < gl.length; i += 32768) s += String.fromCharCode.apply(null, gl.subarray(i, i + 32768));
    return { glb: btoa(s), side: S.lastSidecar, say }; });
  fs.writeFileSync(out + ".glb", Buffer.from(r.glb, "base64")); if (r.side) fs.writeFileSync(out + ".swing.json", r.side);
  await b.close(); if (errs.length) { console.error("page errors: " + errs.slice(0, 3).join(" | ")); process.exit(1); }
  console.log("wrote " + out + ".glb" + (r.side ? " (+ swing hand-off)" : ""));
})().catch(e => { console.error(e); process.exit(2); });
