// Cloth made in the tool, on the page (cloth plan stage 6, 22 Dec 2026; Joel: "id like t add texture capabilities"): the Clothe
// card's Cloth, Dye, Worn hems and your own cloth picture, worked by hand the way a person does, on the tunic and the dress from
// our own patterns.   node test/cloth_page_checks.js   (about 3 minutes; ONLY=0 the wool tunic, ONLY=1 the own picture, alone)
//   BREAK=<name>: dyechoice (the dye is not read)   relieflost (the relief is not put on the garment)   reliefsave (a saved
//   fitting opens without it)   reliefjpeg (it is saved as a JPEG, which flattens it)   ownpicture (your picture is ignored)
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "", ONLY = process.env.ONLY;
const BREAKS = { dyechoice: ["app.js", "dye: ClothCore.dyeOf(ck.dye), seed: 5", "dye: null, seed: 5"], relieflost: ["app.js", "if (pic && pic.normal && !S.noClothRelief)", "if (false)"],
  reliefsave: ["app.js", "reliefImg: S.noReliefSave ? null : reliefOf(p)", "reliefImg: null"], reliefjpeg: ["app.js", 'reliefCanvas.toDataURL("image/png")', 'reliefCanvas.toDataURL("image/jpeg", 0.92)'],
  ownpicture: ["app.js", "if (!p.opts.clothPic) throw", 'return ClothCore.makeCloth("linen", {}); if (!p.opts.clothPic) throw'] };
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-cloth-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], () => br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), errs = [];
  const open = async who => { const pg = await (await browser.newContext({ viewport: { width: 1300, height: 850 } })).newPage(); pg.on("pageerror", e => errs.push(e.message));
    await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} }); await pg.waitForTimeout(1500);
    await pg.evaluate(w => { window.__clothpin.noKindCard = true; window.__clothpinApi.newBody(BodyCore.randomValues(w, 3), w); }, who); await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 }); return pg; };
  const made = pg => pg.waitForFunction(() => window.__clothpin.pieces.some(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 600000, polling: 1000 });
  // the garment's mean colour where its triangles fall, its pattern, and its relief's mean slope
  const look = pg => pg.evaluate(() => { const g = window.__clothpin.pieces.find(q => q.garment), M = g.mesh.material, cv = M.userData.paintCanvas, W = cv.width, d = cv.getContext("2d").getImageData(0, 0, W, W).data, UV = g.mesh.geometry.attributes.uv.array, I = g.mesh.geometry.index.array, m = [0, 0, 0]; let k = 0;
    const nc = M.normalMap && M.normalMap.image, nd = nc ? nc.getContext("2d").getImageData(0, 0, nc.width, nc.height).data : null; let tilt = 0;
    for (let t = 0; t < I.length; t += 9) { const x = Math.min(W - 1, (UV[I[t] * 2] + UV[I[t + 1] * 2] + UV[I[t + 2] * 2]) / 3 * W | 0), y = Math.min(W - 1, (UV[I[t] * 2 + 1] + UV[I[t + 1] * 2 + 1] + UV[I[t + 2] * 2 + 1]) / 3 * W | 0), o = (y * W + x) * 4; for (let c = 0; c < 3; c++) m[c] += d[o + c]; if (nd) tilt += Math.hypot(nd[o] - 127.5, nd[o + 1] - 127.5); k++; }
    return { name: g.name, pattern: g.opts.pattern, band: g.opts.band, mean: m.map(v => Math.round(v / k)), tilt: +(tilt / k).toFixed(1) }; });
  if (ONLY === undefined || ONLY === "0") { const pg = await open("man");
    await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.selectOption("#clothePaint", "wool"); const shown = await pg.isVisible("#clotheDye") && !(await pg.isVisible("#clotheOwnPick")); await pg.selectOption("#clotheDye", "custom");
    await pg.fill("#clotheDyeColour", "#284678"); await pg.click("#clotheTunic"); await made(pg); const r = await look(pg);
    check("wool: Clothe's tunic is our own T-tunic, in the wool and the blue dye picked on the card (break dyechoice)", shown && r.pattern === "t_tunic" && r.band === "wool:#284678" && r.mean[2] > r.mean[0] + 25, JSON.stringify(r));
    check("relief: the wool's threads are on it as a relief (break relieflost)", r.tilt > 1.5, "mean slope " + r.tilt + " of 127");
    const ex = await pg.evaluate(async () => { const S = window.__clothpin; S.lastExport = null; document.getElementById("export").click(); for (let k = 0; k < 600 && !S.lastExport; k++) await new Promise(r => setTimeout(r, 200)); const u = new Uint8Array(S.lastExport), n = new DataView(u.buffer, u.byteOffset).getUint32(12, true), J = JSON.parse(new TextDecoder().decode(u.subarray(20, 20 + n))); return (J.materials || []).filter(m => m.normalTexture && m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture).length; });
    check("export: the exported file carries the cloth's picture and its relief (break relieflost)", ex >= 1, ex + " material(s) with both");
    const back = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi; await A.saveProject(); const u = S.lastProject; await A.openProject(u); for (let k = 0; k < 100 && !S.pieces.some(q => q.garment && q.mesh.material.normalMap && q.mesh.material.normalMap.image); k++) await new Promise(r => setTimeout(r, 100)); return S.pieces.some(q => q.garment); });
    const r2 = back ? await look(pg) : null; check("saved: a saved fitting opens with the same cloth, colour and relief (breaks reliefsave, reliefjpeg)", !!r2 && r2.mean.every((v, c) => Math.abs(v - r.mean[c]) < 4) && Math.abs(r2.tilt - r.tilt) < 0.3, JSON.stringify(r2)); await pg.close(); }
  if (ONLY === undefined || ONLY === "1") { const pg = await open("woman"), png = path.join(tmp, "own_cloth.png"), b64 = await pg.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 200; const x = c.getContext("2d"); x.fillStyle = "#2f7a4a"; x.fillRect(0, 0, 200, 200); x.fillStyle = "#26643c"; for (let i = 0; i < 200; i += 8) x.fillRect(i, 0, 4, 200); return c.toDataURL("image/png").split(",")[1]; }); fs.writeFileSync(png, Buffer.from(b64, "base64"));
    await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.selectOption("#clothePaint", "own"); await pg.setInputFiles("#clotheOwnFile", png); await pg.waitForFunction(() => /own_cloth/.test(document.getElementById("clotheOwnName").textContent), null, { timeout: 10000 }); await pg.fill("#clotheOwnWide", "10"); await pg.uncheck("#clotheWorn");
    await pg.click("#clotheDress"); await made(pg); const r = await look(pg);
    check("own: Clothe's dress is our own shift, in your cloth picture's green, undyed (break ownpicture)", r.pattern === "shift" && r.band === "own:undyed" && r.mean[1] > r.mean[0] + 30 && r.mean[1] > r.mean[2] + 20, JSON.stringify(r)); await pg.close(); }
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log(fails ? fails + " cloth page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all cloth page checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
