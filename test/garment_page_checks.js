// Page checks for "New garment from this cut" (cloth plan Stages 1-4 inside MeshTailor).
//   node test/garment_page_checks.js            BREAK=<name> serves the page with one part broken on purpose (each check must fail)
// Opens a Meshy two-strap dress cut (the woman: body, tunic, belt), keeps its type as two shoulders, makes the new garment in
// the page's worker, checks it, saves, reopens.
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), MODEL = process.env.MODEL || path.join(__dirname, "test_woman_cut.glb"), B = process.env.BREAK || "";
const BREAKS = {
  // the button makes nothing: the cut stays as it was
  newgarment: ['const color = cutColour(p), t0 = performance.now(), rr = await runGarment(inp), r = rr.g, fin = rr.fin || null;', 'return null;'],
  // the type kept with the cut is not passed on: the cut is read alone (the woman's comes out one-shoulder, a toga)
  typekeep: ['shoulders: o.gType || null,', 'shoulders: null,'],
  // the new garment is not kept in the save: reopened, it is the old cut again
  garmentsave: ['garment: p.garment && !S.noGarmentSave ? p.garment : null,', 'garment: null,'],
  // made on the page itself, not in the worker: the page stalls for the whole minute
  garmentworker: ['const viaWorker = !S.noGarmentWorker &&', 'const viaWorker = false &&'],
  // Stage 6 on the page: nothing is finished (no paint, belt and boots left as cut)
  pagefinish: ['if (S.noGarmentFinish || p.opts.gFinish === false) return null;', 'return null;'],
  // the painted garment chosen in "Paint from" is not used
  pagepaint: ['const fp = finishParts(p), src = p.opts.gPaint ? S.pieces.find(q => q.name === p.opts.gPaint) : null;', 'const fp = finishParts(p), src = null;'],
  // the boots refitted with the garment again (they came out torn till the boot fit, fitting step 8)
  bootsasdrawn: ['boots: S.fitBoots ? others.filter(q => k(q) === "footwear") : [],', 'boots: others.filter(q => k(q) === "footwear"),'],
  // "Fitted" is not passed on
  garmentfit: ['fit: S.noGarmentFit ? 0 : (o.gFit || 0) / 100,', 'fit: 0,'],
};
function serve(f) { let s = fs.readFileSync(f, "utf8"); if (B && BREAKS[B] && path.basename(f) === "app.js") { if (!s.includes(BREAKS[B][0])) throw new Error("BREAK " + B + " no longer matches"); s = s.replace(BREAKS[B][0], BREAKS[B][1]); } return s; }
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".glb": "model/gltf-binary" };
const srv = http.createServer((q, r) => { const f = path.join(DIR, decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/, "/index.html"));
  if (!f.startsWith(DIR) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } const ext = path.extname(f); r.writeHead(200, { "content-type": types[ext] || "application/octet-stream" });
  if (ext === ".js") r.end(serve(f)); else fs.createReadStream(f).pipe(r); }).listen(0);
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }), pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  const url = "http://localhost:" + srv.address().port + "/index.html";
  await pg.goto(url); await pg.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
  await pg.setInputFiles("#modelInput", MODEL);
  await pg.waitForFunction(() => window.__clothpin.pieces.length > 2, null, { timeout: 90000 }); await pg.waitForTimeout(500);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.useGuessedRoles(); A.setPaused(true); const t = S.pieces.find(p => /tunic/.test(p.name)); A.select(t); });
  // the card's settings, as a person sets them: two shoulders, fitted 60%, quick cloth
  await pg.selectOption("#gType", "two"); await pg.evaluate(() => { const el = document.getElementById("gFit"); el.value = 60; el.dispatchEvent(new Event("input")); });
  await pg.check("#gQuick");
  const before = await pg.evaluate(() => { const t = window.__clothpin.pieces.find(p => /tunic/.test(p.name)); return { faces: t.mesh.geometry.index.count / 3, opts: t.opts }; });
  // press the button and watch the page keep drawing while the garment is made (the worker)
  const t0 = Date.now(); await pg.evaluate(() => document.getElementById("newGarment").click());
  let longest = 0, last = Date.now(), done = null;
  while (Date.now() - t0 < 240000) { const t1 = Date.now(); done = await pg.evaluate(() => new Promise(r => requestAnimationFrame(() => { const t = window.__clothpin.pieces.find(p => /tunic/.test(p.name)); r(t && t.garment ? true : window.__clothpin.garmentBusy ? null : false); })));
    const now = Date.now(); longest = Math.max(longest, now - last); last = now; if (done !== null) break; await new Promise(r => setTimeout(r, 200)); }
  const g = await pg.evaluate(() => { const S = window.__clothpin, t = S.pieces.find(p => /tunic/.test(p.name)); if (!t.garment) return null;
    return { faces: t.mesh.geometry.index.count / 3, role: t.role, type: t.garment.type, guessed: t.garment.guessed, kept: t.opts.gType, fit: t.garment.fit, report: t.garment.report, pattern: !!t.garment.pattern, hasCloth: !!t.cloth }; });
  console.log("  made in " + ((Date.now() - t0) / 1000).toFixed(0) + " s; " + JSON.stringify(g));
  check("newgarment: the button makes a brand-new garment in the cut's place (cloth, no point inside the body, nothing folded through itself, stretch under 5%)",
    g && g.role === "cloth" && g.hasCloth && g.faces !== before.faces && g.report.inside === 0 && g.report.cross === 0 && g.report.strain95 < 0.05, g ? JSON.stringify(g.report) : "nothing made");
  check("typekeep: the type kept with the cut is used (two shoulders, though the cut alone reads as one)", g && g.type === "two" && g.kept === "two", g ? "made " + g.type + ", read alone " + g.guessed : "");
  check("garmentfit: Fitted is passed on to the cutting and kept with the cut (60%)", g && g.fit === 60 && g.report.fit === 0.6 && g.pattern, g ? "kept " + g.fit + ", cut with " + g.report.fit : "");
  check("garmentworker: the page keeps drawing while the garment is made (longest pause under 10 s; on the page itself it stalls the whole minute)", g && longest < 10000, "longest pause " + longest + " ms");
  // saved and reopened: the new garment comes back, not the cut
  await pg.evaluate(() => window.__clothpinApi.saveLocal()); await pg.waitForTimeout(400); await pg.reload();
  let g2 = null; try { await pg.waitForSelector("#resume:not([hidden])", { timeout: 20000 }); await pg.click("#resume"); await pg.waitForFunction(() => window.__clothpin.pieces.length > 2, null, { timeout: 90000 }); await pg.waitForTimeout(800);
    g2 = await pg.evaluate(() => { const t = window.__clothpin.pieces.find(p => /tunic/.test(p.name)); return { faces: t.mesh.geometry.index.count / 3, garment: !!t.garment, type: t.opts.gType, fit: t.opts.gFit }; }); } catch (e) { g2 = { err: e.message.slice(0, 100) }; }
  check("garmentsave: reopened, the new garment and its type are back", g && g2 && g2.garment && g2.faces === g.faces && g2.type === "two", JSON.stringify(g2));
  // Stage 6 on the page: the woman's cut with her painted dress, belt, boots, strap and bag open beside it
  const p2 = await ctx.newPage(); p2.on("pageerror", e => errs.push(e.message));
  await p2.goto(url); await p2.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
  await p2.setInputFiles("#modelInput", path.join(__dirname, "test_woman_finish.glb"));
  await p2.waitForFunction(() => window.__clothpin.pieces.length > 6, null, { timeout: 120000 }); await p2.waitForTimeout(500);
  await p2.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.useGuessedRoles(); A.setPaused(true); A.select(S.pieces.find(p => p.name === "tunic")); });
  await p2.selectOption("#gType", "two"); await p2.check("#gQuick"); await p2.selectOption("#gPaint", "painted_dress");
  const before2 = await p2.evaluate(() => Object.fromEntries(window.__clothpin.pieces.map(q => [q.name, Array.from(window.__clothpinApi.garmentInput ? q.mesh.geometry.attributes.position.array.slice(0, 3) : [])])));
  await p2.evaluate(() => document.getElementById("newGarment").click());
  await p2.waitForFunction(() => { const t = window.__clothpin.pieces.find(p => p.name === "tunic"); return (t && t.garment) || !window.__clothpin.garmentBusy; }, null, { timeout: 300000, polling: 1000 });
  const f2 = await p2.evaluate(() => { const S = window.__clothpin, t = S.pieces.find(p => p.name === "tunic"); if (!t.garment) return null;
    const m = t.mesh.material, cv = m.userData.paintCanvas, cx = cv && cv.getContext("2d"), d = cx ? cx.getImageData(0, 0, cv.width, cv.height).data : null; let n = 0, s1 = 0, s2 = 0;
    if (d) for (let o = 0; o < d.length; o += 4 * 97) { const l = 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; n++; s1 += l; s2 += l * l; }
    const src = S.pieces.find(q => q.name === "painted_dress");
    return { painted: t.garment.painted, from: t.garment.paintFrom, apart: t.garment.paintApart, spread: n ? Math.sqrt(s2 / n - (s1 / n) * (s1 / n)) : 0, finished: t.garment.finished, srcRole: src.role, hasMap: !!m.map, report: t.garment.report }; });
  const after2 = await p2.evaluate(() => Object.fromEntries(window.__clothpin.pieces.map(q => [q.name, Array.from(q.mesh.geometry.attributes.position.array.slice(0, 3))])));
  const moved = n => before2[n] && after2[n] && Math.hypot(...before2[n].map((v, i) => v - after2[n][i])) > 1e-6;
  console.log("  finished: " + JSON.stringify(f2));
  check("pagepaint: the new garment wears the paint of the garment chosen in Paint from (textured, the painted garment then put away)", f2 && f2.painted && f2.from === "painted_dress" && f2.hasMap && f2.spread > 8 && f2.srcRole === "hidden",
    f2 ? "painted " + f2.painted + ", spread " + (f2.spread || 0).toFixed(1) + ", source " + f2.srcRole : "nothing made");
  check("pagefinish: the belt and the gear are fitted onto the new garment with it, the boots left as drawn till the boot fit (flag fitBoots)", f2 && ["belt", "strap", "bag"].every(n => f2.finished.includes(n)) && ["belt", "strap"].every(moved) && !["boot_a", "boot_b"].some(n => f2.finished.includes(n) || moved(n)),
    f2 ? "fitted " + f2.finished.join(", ") + "; moved: " + ["belt", "boot_a", "boot_b", "strap", "bag"].filter(moved).join(", ") : "");
  await p2.evaluate(() => window.__clothpinApi.saveLocal()); await p2.waitForTimeout(600); await p2.reload();
  let g3 = null; try { await p2.waitForSelector("#resume:not([hidden])", { timeout: 20000 }); await p2.click("#resume"); await p2.waitForFunction(() => window.__clothpin.pieces.length > 6, null, { timeout: 120000 }); await p2.waitForTimeout(2500);
    g3 = await p2.evaluate(() => { const t = window.__clothpin.pieces.find(p => p.name === "tunic"), m = t.mesh.material, cv = m.userData.paintCanvas; let s1 = 0, s2 = 0, n = 0;
      if (cv) { const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; for (let o = 0; o < d.length; o += 4 * 97) { const l = 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; n++; s1 += l; s2 += l * l; } }
      const b = window.__clothpin.pieces.find(q => q.name === "belt"); return { painted: !!(t.garment && t.garment.painted), spread: n ? Math.sqrt(s2 / n - (s1 / n) * (s1 / n)) : 0, belt0: Array.from(b.mesh.geometry.attributes.position.array.slice(0, 3)) }; }); } catch (e) { g3 = { err: e.message.slice(0, 100) }; }
  check("paintsave: reopened, the new garment still wears its paint and the belt stays where it was fitted", g3 && g3.painted && g3.spread > 8 && g3.belt0 && Math.hypot(...g3.belt0.map((v, i) => v - after2.belt[i])) < 1e-5, JSON.stringify(g3 && { painted: g3.painted, spread: g3.spread, err: g3.err }));
  check("noerrors: no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); srv.close();
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
