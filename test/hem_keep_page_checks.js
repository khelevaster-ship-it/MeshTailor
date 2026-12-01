// An adjustment stays: on the page (Chromium, opened from disk), a Clothe tunic on a generated man is set to Cloth and its
// left shoulder is taken with the hand and slid 2.5 cm toward the neck, held, and let go; 5 s later most of the move is
// still there. Before, the hems remembered the shape the garment had at pick-up and a new garment's shoulder (all between
// the neck and the arm opening, so all hem) crept back each time (Joel 1 Dec: "it will settle back to position 0 each time").
//   node test/hem_keep_page_checks.js   BREAK=hemkeep: the hem memory is not updated at let-go (the check must fail)
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = { hemkeep: ["drape_core.js", 'if (BRK !== "hemkeep") this.hemKeep();', ""] };
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-hemkeep-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500); await pg.evaluate(() => window.__clothpinApi.newBody(BodyCore.randomValues("man", 7), "man"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 });
  await pg.evaluate(() => { const A = window.__clothpinApi; A.clothe("tunic"); });
  const made = await pg.waitForFunction(() => window.__clothpin.pieces.some(q => q.garment), null, { timeout: 600000, polling: 1000 }).then(() => true, () => false);
  let r = null;
  if (made) r = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi, g = S.pieces.find(q => q.garment), u = S.unit, wait = ms => new Promise(res => setTimeout(res, ms));
    if (g.role !== "cloth") A.setRole(g, "cloth"); A.select(g); A.setLive(g); const c = g.cloth || S.live.cloth; A.wake(); await wait(1500);
    // the left shoulder's top: the highest net point between 8 and 16 cm out from the middle on that side
    let mid = 0; for (let i = 0; i < c.n; i++) mid += c.x[i * 3]; mid /= c.n;
    let best = -1, by = -1e9; for (let i = 0; i < c.n; i++) { const d = c.x[i * 3] - mid; if (d > 0.08 * u && d < 0.16 * u && c.x[i * 3 + 1] > by) { by = c.x[i * 3 + 1]; best = i; } }
    const g0 = [c.x[best * 3], c.x[best * 3 + 1], c.x[best * 3 + 2]], R = 0.04 * u;
    // the app's own grab: the hems remember the shape at pick-up, the hand holds the points near it and moves
    // first, untouched for 5 s: how far it moves on its own (the check is about the hand's move, not a garment still settling)
    const pick = () => { const ids0 = c.near(g0[0], g0[1], g0[2], R); return ids0; }, ids1 = pick(), X1 = ids1.map(i => c.x[i * 3]); for (let s = 0; s < 10; s++) { await wait(500); A.wake(); }
    const own = ids1.reduce((a, i, k) => a + (c.x[i * 3] - X1[k]), 0) / Math.max(1, ids1.length);
    A.pushUndo("hem keep check"); c.hemFromCurrent(); const n = c.grab(g0[0], g0[1], g0[2], R), ids = c._grab.ids.slice(), P0 = ids.map(i => [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]]);
    const shift = -0.025 * u; for (let s = 1; s <= 20; s++) { c.moveGrab(g0[0] + shift * s / 20, g0[1], g0[2]); A.wake(); await wait(50); }
    await wait(1000); const held = ids.reduce((a, i, k) => a + (c.x[i * 3] - P0[k][0]), 0) / ids.length;
    c.release(); A.wake(); const at = []; for (let s = 0; s < 10; s++) { await wait(500); A.wake(); at.push(+(ids.reduce((a, i, k) => a + (c.x[i * 3] - P0[k][0]), 0) / ids.length / u * 100).toFixed(2)); }
    const kept = ids.reduce((a, i, k) => a + (c.x[i * 3] - P0[k][0]), 0) / ids.length;
    return { held: n, heldCm: +(held / u * 100).toFixed(2), keptCm: +(kept / u * 100).toFixed(2), share: +(kept / held).toFixed(2), hemOn: !!c.hemOn, ownCm: +(own / u * 100).toFixed(2), at }; });
  check("keep: a new garment's shoulder slid 2.5 cm by hand keeps most of the move 5 s after it is let go (over 60%; break hemkeep)", !!r && r.share > 0.6, JSON.stringify(r));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); console.log(fails ? fails + " hem keep check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all hem keep checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
