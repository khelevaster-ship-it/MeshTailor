// "How it works" on a phone (page, Chromium, a phone-sized touch screen, opened from disk): the box fits the view, scrolls
// inside itself to its last line, and its close button is in reach and closes it (Joel 1 Dec on his phone: "Get locked in
// this screen on phone. Can't scroll or close the box").   node test/phone_guide_checks.js   BREAK=<name>: each must fail.
//   guidescroll: the box neither fits nor scrolls (as it was)   guideclose: the close button does nothing
// The same file is in MeshShears (test/phone_guide_checks.js): it finds the page beside it.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const page = fs.existsSync(path.join(DIR, "style.css")) ? "style.css" : "index.html", script = fs.existsSync(path.join(DIR, "app.js")) ? "app.js" : "index.html";
const BREAKS = {
  guidescroll: [page, " max-height: calc(100% - 32px); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y;", ""],
  guideclose: [script, '$("guideX").addEventListener("click", () => $("guideOk").click());', ""],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "phone-guide-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git|finder[\\/]model|test_model|data)([\\/]|$)/.test(f) && !/\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await browser.newContext({ viewport: { width: 360, height: 600 }, isMobile: true, hasTouch: true })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { document.getElementById("guide").hidden = false; }); await pg.waitForTimeout(300);
  // 1. the box ends inside the view round it, and scrolls inside itself down to its "Got it"
  const r = await pg.evaluate(() => { const g = document.getElementById("guide"), host = g.offsetParent || document.body, gb = g.getBoundingClientRect(), hb = host.getBoundingClientRect();
    g.scrollTop = g.scrollHeight; const ok = document.getElementById("guideOk").getBoundingClientRect();
    return { bottom: gb.bottom, hostBottom: Math.min(hb.bottom, innerHeight), scrolled: g.scrollTop, okBottom: ok.bottom, okTop: ok.top }; });
  check("scroll: on a phone the box fits the view and scrolls to its last line (break guidescroll)", r.bottom <= r.hostBottom + 1 && r.okBottom <= r.hostBottom + 1 && r.okTop >= 0, JSON.stringify(r));
  // 2. the close button stays in reach once scrolled, and a tap on it closes the box
  const x = await pg.evaluate(() => { const b = document.getElementById("guideX").getBoundingClientRect(); return { top: b.top, bottom: b.bottom, w: b.width }; });
  const reach = x.w > 0 && x.top >= 0 && x.bottom <= innerHeightOf(r);
  function innerHeightOf(q) { return q.hostBottom + 1; }
  if (x.w > 0) await pg.tap("#guideX"); await pg.waitForTimeout(200);
  const closed = await pg.evaluate(() => document.getElementById("guide").hidden);
  check("close: the close button is in reach after scrolling and a tap closes the box (break guideclose)", reach && closed, JSON.stringify(Object.assign(x, { closed })));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); console.log(fails ? fails + " phone check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all phone checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
