// The shoe buttons in Clothe (23 Dec 2026), on a new man: each puts one pair on his feet, takes off the pair before it, tucks the
// trousers that are on into a boot, and Ctrl+Z takes it back.
//   node test/shoe_page_checks.js   (about a minute)   BREAK=notuck (flag noShoeTuck: the trousers stay outside the boot), must fail a check
"use strict";
const path = require("path"), { chromium } = require("playwright"), DIR = path.join(__dirname, ".."), B = process.env.BREAK || "", FLAG = { notuck: "noShoeTuck" }[B]; if (B && !FLAG) throw new Error("no such break " + B);
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const errs = [], browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), pg = await (await browser.newContext({ viewport: { width: 1100, height: 800 } })).newPage(); pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(DIR, "index.html")); await pg.evaluate(f => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} const S = window.__clothpin; S.outfitQuick = S.quickAll = true; if (f) S[f] = true; }, FLAG); await pg.waitForTimeout(1000);
  await pg.evaluate(() => window.__clothpinApi.newBody({ gender: 1, age: 0.55, muscle: 0.5, weight: 0.5, height: 0.45 }, "figure")); await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 180000 });
  const press = async (id, done) => { await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#" + id); await pg.waitForFunction(done, null, { timeout: 600000, polling: 500 }); }, on = () => pg.evaluate(() => window.__clothpin.pieces.filter(q => q.shoes && q.role !== "hidden").map(q => q.name).join()), has = n => `window.__clothpin.pieces.some(q => q.shoes && q.role !== "hidden" && q.name === "${n}")`;
  await press("clotheTrousers", () => window.__clothpin.pieces.some(q => q.garment) && !window.__clothpin.garmentBusy);
  for (const [id, n] of [["clotheSandal", "Sandals"], ["clotheShoe", "Hide_shoes"], ["clotheBoot", "Hide_boots"]]) { await press(id, has(n)); const w = await on(); check(n.replace("_", " ") + ": one press puts them on, and only them", w === n, w); }
  const t = await pg.evaluate(() => { const S = window.__clothpin, b = S.pieces.find(q => q.shoes && q.role !== "hidden"), g = S.pieces.find(q => q.garment), at = q => { const v = new THREE.Vector3(), A = Array.from(q.mesh.geometry.attributes.position.array); q.mesh.updateMatrixWorld(); for (let i = 0; i < A.length; i += 3) { v.fromArray(A, i).applyMatrix4(q.mesh.matrixWorld); v.toArray(A, i); } return A; };
    // (in each 1 cm of height between ankle and boot top, on the right leg: how far out the trousers reach against the boot)
    const X = at(b), Y = at(g), u = S.unit; let lo = Infinity, hi = -Infinity; for (let i = 1; i < X.length; i += 3) { lo = Math.min(lo, X[i]); hi = Math.max(hi, X[i]); } let out = 0, n = 0; for (let y = lo + 0.13 * u; y < hi - 0.02 * u; y += 0.01 * u) { const w = A => { let a = Infinity, c = -Infinity; for (let i = 0; i < A.length; i += 3) if (A[i] < 0 && Math.abs(A[i + 1] - y) < 0.01 * u) { a = Math.min(a, A[i]); c = Math.max(c, A[i]); } return [a, c]; }, p = w(X), q = w(Y); if (!isFinite(q[0])) continue; n++; if (q[0] < p[0] || q[1] > p[1]) out++; } return [out, n]; });
  check("Hide boots: the trousers are inside them (break notuck)", t[1] > 5 && t[0] === 0, t[0] + " of " + t[1] + " heights stand out");
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT });
  await pg.keyboard.press("Control+z"); await pg.waitForTimeout(1500); const back = await on(); check("Ctrl+Z puts the shoes before them back", back === "Hide_shoes", back || "none");
  check("no page errors", !errs.length, errs.slice(0, 2).join(" | ")); console.log(fails ? fails + " shoe page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all shoe page checks pass"); await browser.close(); process.exit(fails ? 1 : 0);
})();
