// Tobb's straps fitted in the page (Chromium, opened from disk): node test/fit_fill_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   nofill (the opening under the strap is left open)   fillown (the tunic's own openings are closed too)
//   kindgarment (the tunic is guessed a strap, so the strap does not lie on it)
// The test model (Tobb, opened with Load the test model). The cut gave the cloth under his straps and pelt to them, so his tunic
// has a strap-shaped opening there: once a strap is fitted off its drawn place (fitting plan step 9) the skin showed along its
// edges (1 Dec). Fitting closes each opening that only the straps and pelt covered, tucked under the edge and textured from the
// cloth beside it, in the same Ctrl+Z as the fit; the tunic's own openings (its neckline, the holes the cut made elsewhere) and
// the boots' ankle opening (part of their design, Joel 1 Dec) are left as they are.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  nofill: ["app.js", "if (S.noFillUnder || !body) return [];", "return [];"],
  fillown: ["app.js", "let ids = pl.ids.filter(i => !own.has(i) && near(r.S, i * 3));", "let ids = pl.ids.slice();"],
  kindgarment: ["fit_core.js", "if (BRK !== \"kindgarment\" && (garmentByName(name)", "if (false && (garmentByName(name)"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-fill-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " not found"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html"));
  await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1000);
  await pg.evaluate(() => window.__clothpinApi.loadTestModel());
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 9 && document.getElementById("loading").hidden, null, { timeout: 180000 });
  await pg.evaluate(() => { window.__clothpinApi.getDressed(); }); await pg.waitForTimeout(1500);

  // the skin seen through the tunic with every strap and pelt taken off, near the straps (the opening under them), and through
  // the tunic as worn (its own openings), in body samples
  const look = () => pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, t = S.pieces.find(p => p.name === "Tunic");
    const soft = S.pieces.filter(q => ["strap", "pelt"].includes(A.pieceKind(q))), straps = soft.filter(q => /^Strap/.test(q.name));
    const r = A.coverMapOf(t, false, soft), r0 = A.coverMapOf(t, false), own = new Set(); for (const pl of r0.places) for (const i of pl.ids) own.add(i);
    const cs = 0.02 * S.unit, g = new Set(); for (const q of straps) { const W = q.fit ? q.fit.src : null; const X = W || (() => { q.mesh.updateMatrixWorld(); const v = new THREE.Vector3(), a = q.mesh.geometry.attributes.position.array, o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) { v.fromArray(a, i).applyMatrix4(q.mesh.matrixWorld); v.toArray(o, i); } return o; })();
      for (let i = 0; i < X.length; i += 3) g.add(Math.floor(X[i] / cs) + "," + Math.floor(X[i + 1] / cs) + "," + Math.floor(X[i + 2] / cs)); }
    const near = i => { const a = Math.floor(r.S[i * 3] / cs), b = Math.floor(r.S[i * 3 + 1] / cs), c = Math.floor(r.S[i * 3 + 2] / cs); for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (g.has((a + x) + "," + (b + y) + "," + (c + z))) return true; return false; };
    let under = 0; for (const pl of r.places) for (const i of pl.ids) if (!own.has(i) && near(i)) under++;
    const boots = S.pieces.filter(q => /^Boot/.test(q.name)).map(q => q.mesh.geometry.index.count).join(",");
    return { under, own: own.size, tris: t.mesh.geometry.index.count / 3, boots }; });
  const b0 = await look();

  // 1. fit both straps (Fit accessories on each, as a user would)
  const fit = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi, out = [];
    for (const n of ["Strap_1", "Strap_2"]) { const q = S.pieces.find(p => p.name === n); const r = await A.fitAccessories(q); out.push({ n, m: r && r[0] && r[0].method, st: r && r[0] && r[0].stretchP95, filled: S.lastFit && S.lastFit.filled }); }
    return out; });
  const b1 = await look();
  const tunicFilled = fit.some(f => (f.filled || []).some(x => /^Tunic/.test(x)));
  check("fill: fitting the straps closes the opening the cut left under them in the tunic (new cloth added; break nofill leaves it open)",
    tunicFilled && b1.tris > b0.tris, "tunic faces " + b0.tris + " -> " + b1.tris + "; " + fit.map(f => f.n + ": " + JSON.stringify(f.filled)).join(", "));
  check("closed: of the skin seen under the straps with them off, 10% or less is still seen (break nofill: all of it)",
    b0.under > 50 && b1.under <= 0.1 * b0.under, b0.under + " -> " + b1.under + " samples");
  check("left alone: the tunic's own openings (neckline, the cut's other holes) stay open, 95% or more of that skin still seen; the boots untouched (break fillown closes them)",
    b1.own >= 0.95 * b0.own && b1.boots === b0.boots, b0.own + " -> " + b1.own + " samples; boot faces " + b0.boots + " -> " + b1.boots);
  // 2. the straps lie on the tunic (it is read as a garment by its name, not guessed a strap)
  check("on the tunic: both straps fitted taut over the crests of the tunic as drawn, stretch 5% or less (break kindgarment: on the body, 12%)",
    fit.every(f => f.m === "strap: taut over the crests" && f.st <= 0.05), fit.map(f => f.n + " " + f.m + ", " + (100 * f.st).toFixed(1) + "%").join("; "));
  // 3. one Ctrl+Z puts the tunic back as it was with the strap
  const u1 = await pg.evaluate(() => { const S = window.__clothpin; window.__clothpinApi.undo(); return S.pieces.find(p => p.name === "Tunic").mesh.geometry.index.count / 3; });
  const b2 = await look();
  check("undo: one Ctrl+Z takes back the last strap's fit and the cloth it closed", fit[1].filled && fit[1].filled.length ? u1 < b1.tris : true, "tunic faces " + b1.tris + " -> " + u1 + " (" + b2.tris + ")");
  check("no errors on the page", errs.length === 0, errs.slice(0, 3).join(" | "));
  const secs = (Date.now() - t0) / 1000;
  console.log("time " + secs.toFixed(1) + " s");
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? fails + " fill checks FAIL" : "all fill checks pass");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
