// Disk checks for "New garment from this cut": the tool opened from disk (file://), the way most people open it.
//   node test/garment_disk_checks.js            BREAK=<name> copies the tool with one part broken on purpose (each check must fail)
// Opens the woman's painted dress as the cut (as a painted tunic), leaves Paint from as it comes (the cut's own paint), starts a new garment,
// watches the page stay live with the bar showing the step and the time left, presses Stop, then makes it to the end.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), MODEL = path.join(__dirname, "test_woman_ownpaint.glb"), B = process.env.BREAK || "";
const BREAKS = {
  // made on the page itself, not on its own core: opened from disk the page stalls for minutes (27 Nov)
  garmentworker: ["app.js", "const viaWorker = !S.noGarmentWorker &&", "const viaWorker = false &&"],
  // the bar never shows the step or the time left
  garmentbar: ["app.js", "if (onStep) onStep(d.step, d.frac); return;", "return;"],
  // Stop does nothing: the garment is made anyway
  garmentstop: ["app.js", '$("makingStop").addEventListener("click", () => { if (S.garmentStop) {', '$("makingStop").addEventListener("click", () => { if (false) {'],
  // the cut's own paint is never offered or used (27 Nov: "why can't I paint from the tunic?")
  // Worn by is not passed on: a child gets all the gear
  wearer: ["app.js", "return { paint, wearer: garmentWearer(),", "return { paint, wearer: null,"],
  ownpaint: ["app.js", "const v = p.opts.gPaint, own = !S.noOwnPaint;", "const v = p.opts.gPaint, own = false;"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  // a copy of the tool on disk (with the break, when asked)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-disk-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) || f.endsWith("test_woman_ownpaint.glb") });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }), pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} window.__clothpin.noAside = true; });
  await pg.setInputFiles("#modelInput", MODEL);
  await pg.waitForFunction(() => window.__clothpin.pieces.length > 5, null, { timeout: 120000 }); await pg.waitForTimeout(500);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.useGuessedRoles(); A.setPaused(true); A.select(S.pieces.find(p => p.name === "tunic")); });
  await pg.selectOption("#gType", "two"); await pg.check("#gQuick");
  const opt = await pg.evaluate(() => { const s = document.getElementById("gPaint"); return { value: s.value, first: s.options[1] ? s.options[1].value : null }; });
  check("ownpaint: Paint from offers the cut's own paint first and picks it when nothing was chosen", opt.value === "tunic" && opt.first === "tunic", JSON.stringify(opt));

  // run 1: watch the page and the bar, then Stop
  const watch = async (until, maxMs) => { let longest = 0, last = Date.now(), seen = []; const t0 = Date.now();
    while (Date.now() - t0 < maxMs) { const st = await pg.evaluate(() => new Promise(r => requestAnimationFrame(() => r({ busy: !!window.__clothpin.garmentBusy, shown: !document.getElementById("making").hidden, text: document.getElementById("makingText").textContent, bar: parseFloat(document.getElementById("makingBar").style.width) || 0 }))));
      const now = Date.now(); longest = Math.max(longest, now - last); last = now; seen.push(st); if (until(st, seen)) break; await new Promise(r => setTimeout(r, 200)); }
    return { longest, seen }; };
  await pg.evaluate(() => document.getElementById("newGarment").click());
  const w1 = await watch((st, seen) => st.bar >= 8 && /left/.test(st.text) || !st.busy && seen.length > 3, 240000);
  const lastSt = w1.seen[w1.seen.length - 1];
  check("garmentworker: opened from disk, the page keeps drawing while the garment is made (longest pause under 10 s)", w1.longest < 10000, "longest pause " + w1.longest + " ms");
  check("garmentbar: the bar shows the step it is on and the time left, and moves", lastSt.shown && /Hanging|Measuring/.test(lastSt.text) && /left/.test(lastSt.text) && lastSt.bar >= 8, JSON.stringify(lastSt));
  const before = await pg.evaluate(() => window.__clothpin.pieces.find(p => p.name === "tunic").mesh.geometry.index.count);
  await pg.click("#makingStop");
  await pg.waitForFunction(() => !window.__clothpin.garmentBusy, null, { timeout: 300000, polling: 500 }); await pg.waitForTimeout(300);
  const stopped = await pg.evaluate(() => { const t = window.__clothpin.pieces.find(p => p.name === "tunic"); return { garment: !!t.garment, faces: t.mesh.geometry.index.count, hidden: document.getElementById("making").hidden }; });
  check("garmentstop: Stop ends it at once and leaves the cut as it was", !stopped.garment && stopped.faces === before && stopped.hidden, JSON.stringify(stopped));

  // run 2: to the end, painted from the cut's own paint
  if (!(await pg.evaluate(() => !!window.__clothpin.pieces.find(p => p.name === "tunic").garment))) {
    await pg.selectOption("#gWearer", "child");
    await pg.evaluate(() => document.getElementById("newGarment").click());
    await pg.waitForFunction(() => { const t = window.__clothpin.pieces.find(p => p.name === "tunic"); return (t && t.garment) || !window.__clothpin.garmentBusy; }, null, { timeout: 400000, polling: 1000 }); }
  const g = await pg.evaluate(() => { const S = window.__clothpin, t = S.pieces.find(p => p.name === "tunic"); if (!t.garment) return null;
    const cv = t.mesh.material.userData.paintCanvas, d = cv ? cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data : null; let n = 0, s1 = 0, s2 = 0;
    if (d) for (let o = 0; o < d.length; o += 4 * 97) { const l = 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; n++; s1 += l; s2 += l * l; }
    const role = n => (S.pieces.find(q => q.name === n) || {}).role;
    return { finished: t.garment.finished, leftOff: t.garment.leftOff || [], strap: role("strap"), bag: role("bag"), kept: S.pieces.find(q => q.role === "body").opts.wearer, painted: t.garment.painted, from: t.garment.paintFrom, spread: n ? Math.sqrt(s2 / n - (s1 / n) * (s1 / n)) : 0, role: t.role }; });
  check("ownpaint: the new garment wears the cut's own paint (textured), and the cut is not put away", g && g.painted && g.from === "tunic" && g.spread > 8 && g.role === "cloth", JSON.stringify(g));
  check("wearer: Worn by Child (kept with the body): the belt and both boots go on, the strap and bag are left off and put away", g && ["belt", "boot_a", "boot_b"].every(n => g.finished.includes(n)) && g.leftOff.includes("strap") && g.leftOff.includes("bag") && g.strap === "hidden" && g.bag === "hidden" && g.kept === "child",
    g ? "fitted " + g.finished.join(", ") + "; left off " + g.leftOff.join(", ") : "nothing made");
  check("noerrors: no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? fails + " failed" + (B ? " (BREAK=" + B + ")" : "") : "all passed" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
