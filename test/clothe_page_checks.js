// The Clothe button on the page (Chromium, opened from disk): on the test model's body, with his own pieces still laid out
// beside him (nothing has to be on him), Clothe asks "a tunic or a toga" and makes that garment on the body.
//   node test/clothe_page_checks.js   BREAK=<name>: each must fail.
//   clothebutton: the button does nothing   clothecard: the card's choice is ignored (no garment is made)
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  clothebutton: ["app.js", '$("clothe").addEventListener("click", () => clothe());', ""],
  clothecard: ["app.js", '$("clotheToga").onclick = () => done("toga");', '$("clotheToga").onclick = () => done(null);'],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-clothe-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500); await pg.click("#emptyTest");
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 9 && document.getElementById("loading").hidden, null, { timeout: 120000 });
  // 1. Clothe asks tunic or toga
  await pg.click("#clothe"); await pg.waitForTimeout(300); const card = await pg.isVisible("#clotheCard");
  const asks = card && await pg.isVisible("#clotheTunic") && await pg.isVisible("#clotheToga");
  check("asks: Clothe asks for a tunic or a toga (break clothebutton)", asks, "card " + card);
  // 2. a toga is made on the body, one-shouldered, round his middle
  let made = null;
  if (card) { await pg.click("#clotheToga");
    made = await pg.waitForFunction(() => window.__clothpin.pieces.find(q => q.garment && /^Toga/.test(q.name)), null, { timeout: 500000 }).then(() => true, () => false);
    if (made) made = await pg.evaluate(() => { const S = window.__clothpin, box = m => { m.updateMatrixWorld(); return new THREE.Box3().setFromObject(m); }, b = box(S.pieces.find(p => p.role === "body").mesh), H = b.max.y - b.min.y;
      const g = S.pieces.find(q => q.garment && /^Toga/.test(q.name)), q = box(g.mesh);
      return { shoulders: g.garment.type, y0: +((q.min.y - b.min.y) / H).toFixed(2), y1: +((q.max.y - b.min.y) / H).toFixed(2), cx: +(((q.min.x + q.max.x) - (b.min.x + b.max.x)) / 2 / H).toFixed(2)}; }); }
  check("toga: picking a toga makes a one-shoulder toga on the body, round his middle (break clothecard)",
    !!made && made.shoulders === "one" && made.y0 > 0.1 && made.y0 < 0.45 && made.y1 > 0.75 && Math.abs(made.cx) < 0.1, JSON.stringify(made));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); console.log(fails ? fails + " clothe page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all clothe page checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
