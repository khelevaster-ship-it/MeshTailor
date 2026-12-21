// The bar with the five tools at the top (page, Chromium, opened from disk): the steps in order, the right links, this
// tool's step filled, nothing ticked before a file is open, nothing running off the page, one pill on a phone, and no key
// taken from the page.   node test/bar_page_checks.js   BREAK=<name>: each must fail.
// The same file, byte for byte, in the sister tools; its home is MeshTailor.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const BREAKS = { barorder: "Hair comes after Grip", barphone: "the bar does not fold on a phone", barsoon: "a tool that is not public yet is linked", barhere: "this tool's own step is not marked", barkeys: "the bar keeps the keyboard for itself", barclash: "a step takes on a style of the page (a class name both use)", barcover: "the bar's layer lies over the view and takes the mouse" };
module.exports = { BREAKS };
if (require.main !== module) return;
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || process.env.MESHGRIP_BREAK || "";
const EDITS = {
  barorder: ["suite.js", "    TOOLS.forEach((t, i) => {\n      const li", "    [0, 1, 3, 2, 4].map(k => TOOLS[k]).forEach((t, i) => {\n      const li"],
  barphone: ["suite.css", "@media (max-width: 760px)", "@media (max-width: 10px)"],
  barsoon: ["suite.js", "link = t !== here && t.live", "link = t !== here"],
  barhere: ["suite.js", "if (t === here) a.setAttribute(\"aria-current\", \"step\"); else if", "if"],
  barkeys: ["suite.js", "    if (brand) brand.after(nav);", "    root.addEventListener(\"keydown\", e => e.stopImmediatePropagation(), true); if (brand) brand.after(nav);"],
  barclash: ["suite.css", ".suite { position: relative; min-width: 0; }", ".suite { position: relative; min-width: 0; } .suite-later { margin-top: 6px; }"],
  barcover: ["suite.css", ".suite { position: relative; min-width: 0; }", ".suite { position: relative; min-width: 0; } @media (min-width: 761px) { .suite::after { content: \"\"; position: fixed; inset: 0; z-index: 50; } }"],
};
let pass = 0, fails = 0; function check(name, ok, info) { if (ok) pass++; else fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const { chromium } = require("playwright"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bar-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/^(\.git|test|test_model|docs|tools)([\\/]|$)/.test(path.relative(DIR, f)) });
  if (B) { const [file, from, to] = EDITS[B], f = path.join(tmp, file), s = fs.readFileSync(f, "utf8"); if (!s.includes(from)) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(from, () => to)); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1360, height: 820 } })).newPage(), errs = []; page.on("pageerror", e => errs.push(e.message));
    await page.goto("file://" + path.join(tmp, "index.html")); await page.waitForSelector("#suite", { state: "attached", timeout: 15000 }); await page.waitForTimeout(500);
    const S = require("../suite.js"), me = S.TOOLS.find(t => t.name === (fs.readFileSync(path.join(DIR, "index.html"), "utf8").match(/<div class="brand">.*?<span>(\w+)<\/span>/) || [])[1]);
    const b = await page.$$eval("#suite .suite-step", els => els.map(e => ({ step: e.dataset.step, n: e.querySelector(".suite-n").textContent, verb: e.querySelector(".suite-verb").textContent, href: e.getAttribute("href"), here: e.getAttribute("aria-current") === "step", done: e.classList.contains("done"), soon: !!e.querySelector(".suite-soon") })));
    check("five steps in order: Cut, Dress, Hair, Grip, Pose, numbered 1 to 5", b.map(x => x.n + " " + x.verb).join(", ") === "1 Cut, 2 Dress, 3 Hair, 4 Grip, 5 Pose", b.map(x => x.n + " " + x.verb).join(", "));
    check("this tool's step, and only it, is marked as where you are", b.filter(x => x.here).map(x => x.step).join() === me.step, me.name);
    check("the public tools are linked, the others say soon and are not", S.TOOLS.every(t => { const x = b.find(y => y.step === t.step); return t === me ? !x.href : t.live ? x.href === t.url && !x.soon : !x.href && x.soon; }), b.filter(x => x.href).map(x => x.href).join(" "));
    const tops = await page.$$eval("#suite .suite-step", e => e.map(x => { const r = x.getBoundingClientRect(); return Math.round(r.top + r.height / 2); })); check("the steps stand on one line", new Set(tops).size === 1, tops.join(" "));
    check("nothing is ticked before a file is open", !b.some(x => x.done));
    const free = await page.evaluate(() => { const r = document.getElementById("view").getBoundingClientRect(); let ok = true; for (const x of [0.1, 0.5, 0.9]) for (const y of [0.02, 0.5, 0.97]) { const e = document.elementFromPoint(r.left + x * r.width, r.top + y * r.height); if (!e || e.closest("#bar")) ok = false; } return ok; }); check("nothing of the bar lies over the view", free);
    await page.evaluate(() => { window.__keys = 0; document.addEventListener("keydown", () => window.__keys++); }); await page.focus('#suite a').catch(() => {}); await page.keyboard.press("r"); check("the bar takes no key from the page, even when it was used last", await page.evaluate(() => window.__keys) === 1);
    for (const w of [1360, 1100, 900, 780]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(80); const o = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("#bar button, #bar a, #bar .suite-step")].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().right - innerWidth))); check("at " + w + " px wide nothing in the top bar runs off the page", o <= 0, o.toFixed(0) + " px"); }
    check("no page errors", !errs.length, errs.join(" | "));
    const ph = await (await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true })).newPage(); await ph.goto("file://" + path.join(tmp, "index.html")); await ph.waitForTimeout(800);
    const vis = s => ph.$eval(s, e => { const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== "none" && r.width > 0; }), fold = await vis(".suite-fold");
    check("on a phone the bar is one pill with the step and its number, and the page fits", fold && !(await vis(".suite-steps")) && (await ph.textContent(".suite-fold")) === "Step " + (S.TOOLS.indexOf(me) + 1) + " of 5: " + me.verb && await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (fold) { await ph.evaluate(() => { const g = document.getElementById("guide"); if (g) g.hidden = true; }); await ph.tap(".suite-fold"); check("a tap opens the five steps, on the screen and big enough to tap", await vis(".suite-steps") && await ph.$$eval("#suite .suite-step", els => els.every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 36; })));
      await ph.touchscreen.tap(195, 740); check("a tap elsewhere folds them away", !(await vis(".suite-steps"))); }
  } finally { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(pass + " pass, " + fails + " fail"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
