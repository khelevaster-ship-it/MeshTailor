// The Fit accessories buttons on the page (Chromium, opened from disk): node test/fit_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   fitsrc (a refit starts from where the last fit left it)   fitundo (the run is not one Ctrl+Z)
//   fitsave (the fit is not kept through a save and load)     fitguard (Out of the body runs on a pelt set to Cloth)
//   seatout (the smooth seat leaves an edge point inside)    seamopen (copies of a point split in the file move apart)
//   noderead (the ring fit reads node's process, which the page's worker does not have)
//   easeretry (a ring fit whose eased inner face is not kept is not tried again as read: the belt stays rigid)
// Synthetic only: the test body (garment_body.json) with a Pelt (a tunic's left shoulder, lifted 10 mm off) and a small
// unlabelled box at the hip (Thing, rigid gear). Fitting plan step 5: the button, refit from as drawn, one undo, kept in saves.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const D = require("../drape_core.js"), G = require("../garment_core.js");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  fitsrc: ["app.js", "P: q.fit && !S.noFitSrc ? new Float32Array(q.fit.src) : ptsOf(q), T:", "P: ptsOf(q), T:"],
  fitundo: ["app.js", "if (!S.noFitUndo) pushUndo(", "if (false) pushUndo("],
  fitsave: ["app.js", "fit: p.fit && !S.noFitSave ? once(", "fit: false ? once("],
  fitguard: ["app.js", "if (!S.noFitGuard && p.role === \"cloth\"", "if (false && p.role === \"cloth\""],
  // the smooth seat leaves the last few points inside the body; copies of a point split in the file move apart (both: falls back)
  seatout: ["fit_core.js", "if (BRK !== \"seatout\") {", "if (false) {"],
  // a core reading node's process in the page's own worker (1 Dec: the ring fit's tuning knob stopped New garment on Tobb)
  noderead: ["fit_core.js", "Math.round(hw * hw)", "(process.env.RINGEASE ? 1 : Math.round(hw * hw))"],
  seamopen: ["fit_core.js", "opts.T && BRK !== \"seamopen\" ?", "false ?"],
  // the eased ring fit not kept and not tried again as read: the fixture's smooth two-wall belt over the pelt stays rigid (1 Dec)
  easeretry: ["fit_core.js", "BRK !== \"noeaseretry\") {", "false) {"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

function figureObj() {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
  const BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array), F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u);
  const L = G.bodyLandmarks(F, u, BP), H = L.H, mA = L.mid(L.armpit);
  const m2 = { top: [[0.068, 1.091], [0.1, 1.09], [0.13, 1.075], [0.16, 1.055], [0.2, 1.009], [0.24, 0.963]], sides: [[0.85, 0.19], [0.62, 0.21], [0.39, 0.24]],
    hemY: 0.39, armholeY: L.armpit - 0.08 * H, neckDepth: 0.01 };
  const c = G.dress(F, u, m2, { D, h: 0.012, secs: 1 / 60, yRef: 0.88 }).coarse, P = c.P0, T = c.mesh.T;
  const inPelt = i => P[i * 3] - mA[0] < -0.04 * u && P[i * 3 + 1] > L.armpit - 0.02 * H;
  const out = [], vbase = { v: 0 };
  const obj = (name, Pv, Tv, keep, lift) => { const map = new Int32Array(Pv.length / 3).fill(-1); let k = 0; out.push("o " + name);
    for (let i = 0; i < Pv.length / 3; i++) if (keep(i)) { map[i] = vbase.v + (++k); const l = lift ? lift(i) : [0, 0, 0]; out.push("v " + [0, 1, 2].map(a => ((Pv[i * 3 + a] + l[a]) / u).toFixed(5)).join(" ")); }
    for (let f = 0; f < Tv.length; f += 3) { const a = map[Tv[f]], b = map[Tv[f + 1]], cc = map[Tv[f + 2]]; if (a > 0 && b > 0 && cc > 0) out.push("f " + a + " " + b + " " + cc); }
    vbase.v += k; };
  obj("body", BP, BT, () => true);
  obj("Tunic", P, T, i => !inPelt(i));
  obj("Pelt", P, T, inPelt, i => [0.01 * u * Math.sign(P[i * 3] - mA[0]), 0.01 * u, 0.005 * u * Math.sign(P[i * 3 + 2] - mA[1])]);
  { const y = L.crotch + 0.02 * H, x = mA[0] - L.half(y) - 0.03 * u, z = mA[1], c = 0.01 * u, V = [];
    for (const a of [0, 3]) for (const b of [0, 12]) for (const d of [0, 3]) V.push(x - a * c, y + b * c, z + d * c);
    obj("Thing", new Float32Array(V), new Uint32Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]), () => true); }
  // a two-wall belt round the waist (the fit fixtures' belt on the fixture tunic): it must go through the ring fit in the page's own core
  { const X = require("./fit_fixtures.js"), Bx = X.body("man"), bl = X.belt(Bx, X.tunic(Bx)); obj("Belt", bl.P, bl.T, () => true); }
  return out.join("\n") + "\n";
}

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-fitpage-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " not found"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const model = path.join(tmp, "figure.obj"); fs.writeFileSync(model, figureObj());
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html"));
  await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.setInputFiles("#modelInput", model);
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 5, null, { timeout: 60000 }); await pg.waitForTimeout(400);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setPaused(true); const g = document.querySelector("#guide"); if (g) g.hidden = true;
    for (const p of S.pieces) if (p.aside) A.putOn(p);
    for (const p of S.pieces) A.setRole(p, p.name === "body" ? "body" : p.name === "Tunic" ? "hidden" : "solid");
    // helpers: a piece's world points, the largest gap between two point sets (mm), the pelt's height off the body (mm)
    window.__w = n => { const q = S.pieces.find(p => p.name === n); q.mesh.updateMatrixWorld(); const X = q.mesh.geometry.attributes.position.array, v = new THREE.Vector3(), W = new Float32Array(X.length);
      for (let i = 0; i < X.length; i += 3) { v.fromArray(X, i).applyMatrix4(q.mesh.matrixWorld); v.toArray(W, i); } return W; };
    window.__d = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return 1000 * d / S.unit; };
    window.__h = n => { const F = A.bodyField(), W = window.__w(n), h = [], o = [0, 0, 0, 0]; for (let i = 0; i < W.length; i += 3) { F.sample(W[i], W[i + 1], W[i + 2], o); h.push(o[0]); } h.sort((x, y) => x - y); return 1000 * h[h.length >> 1] / S.unit; };
    A.select(S.pieces.find(p => p.name === "Pelt")); });

  // 1. Fit onto the body, on the picked Pelt: the smooth seat, it comes down onto the body, the list and card say Fitted
  const h0 = await pg.evaluate(() => window.__h("Pelt"));
  await pg.click("#fitWorn"); await pg.waitForFunction(() => !!window.__clothpin.lastFit, null, { timeout: 60000 });
  const f1 = await pg.evaluate(() => { const S = window.__clothpin, q = S.pieces.find(p => p.name === "Pelt"); window.__f1 = window.__w("Pelt");
    return { method: q.fit && q.fit.method, h: window.__h("Pelt"), list: document.getElementById("pieces").textContent, note: document.getElementById("fitNote").textContent, btn: document.getElementById("fitWorn").textContent, secs: S.lastFit.secs, inside: q.fit && q.fit.report.inside }; });
  check("fit: Fit onto the body seats the Pelt smoothly and brings it down (its middle at most half as high), the list and card say Fitted",
    f1.method === "smooth seat" && f1.h <= 0.5 * h0 && f1.inside === 0 && /Fitted \(pelt, cape\)/.test(f1.list) && /^Fitted: smooth seat/.test(f1.note) && /Fit again/.test(f1.btn),
    "height off the body p50 " + h0.toFixed(1) + " -> " + f1.h.toFixed(1) + " mm in " + f1.secs + " s; card: " + f1.note);

  // 2. fitting again starts from as drawn, so it agrees with the first fit (break fitsrc)
  await pg.evaluate(() => { const S = window.__clothpin; S.lastFit = null; window.__src0 = S.pieces.find(p => p.name === "Pelt").fit.src; }); await pg.click("#fitWorn"); await pg.waitForFunction(() => !!window.__clothpin.lastFit, null, { timeout: 60000 });
  const re = await pg.evaluate(() => ({ d: window.__d(window.__w("Pelt"), window.__f1), src: window.__d(window.__clothpin.pieces.find(p => p.name === "Pelt").fit.src, window.__src0) }));
  check("refit: Fit again starts from as drawn (the kept as-drawn place unchanged) and agrees with the first fit within 0.2 mm (break fitsrc)", re.d <= 0.2 && re.src < 0.01, "largest difference " + re.d.toFixed(3) + " mm, as-drawn place moved " + re.src.toFixed(3) + " mm");

  // 3. kept through a save and load: the fitted place and the as-drawn place (break fitsave)
  const sv = await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, q = S.pieces.find(p => p.name === "Pelt"), saved = JSON.parse(JSON.stringify(A.stateJson())), src = q.fit.src;
    A.undo(); A.undo(); const back = window.__w("Pelt"), wasFit = !!q.fit;   // (two fits undone: as drawn again)
    A.applyState(saved); return { wasFit, back: window.__d(back, src), kept: !!q.fit, srcKept: q.fit ? window.__d(q.fit.src, src) : -1, place: window.__d(window.__w("Pelt"), window.__f1) }; });
  check("undo: two Ctrl+Z put the Pelt back as drawn, unfitted", !sv.wasFit && sv.back < 0.01, "back within " + sv.back.toFixed(3) + " mm");
  check("save: a fit survives a save and load, with its fitted place and the place it was drawn in (break fitsave)", sv.kept && sv.srcKept < 0.01 && sv.place < 0.2, JSON.stringify(sv));

  // 4. Fit all accessories: the Pelt and the Thing in one run, one Ctrl+Z undoes both (break fitundo)
  const all = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi; const pel = S.pieces.find(p => p.name === "Pelt"), th = S.pieces.find(p => p.name === "Thing");
    const n0 = S.undo.length, rs = await A.fitAccessories(null), names = (rs || []).map(r => r.piece + ":" + r.method), both = !!pel.fit && !!th.fit, srcP = pel.fit.src;
    A.undo(); return { names, both, steps: S.undo.length - n0, after: { pelt: !!pel.fit && window.__d(pel.fit.src, srcP) > 0 ? "changed" : !!pel.fit, thing: !!th.fit } }; });
  check("all: Fit all accessories fits the Pelt, the Thing and the Belt (ring fit) in one run, and one Ctrl+Z takes the run back (break fitundo; easeretry: the belt stays rigid)",
    all.both && all.names.length === 3 && all.names.includes("Belt:ring fit") && all.steps === 0 && all.after.pelt === true && all.after.thing === false, JSON.stringify(all));

  // 5. Out of the body on a pelt set to Cloth does not run: it offers Fit instead (break fitguard)
  const gd = await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, q = S.pieces.find(p => p.name === "Pelt"); A.setRole(q, "cloth"); A.select(q); const n0 = S.undo.length;
    document.getElementById("popOut").click(); return { guard: S.lastGuard, pushed: S.undo.length - n0, toast: document.getElementById("toast").textContent }; });
  check("guard: Out of the body on a pelt set to Cloth moves nothing and points to Fit onto the body (break fitguard)", gd.guard === "Pelt" && gd.pushed === 0 && /Fit onto the body/.test(gd.toast), gd.toast);
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close();
  console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
  console.log(fails ? fails + " fit page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all fit page checks pass" + (B ? " (BREAK=" + B + ")" : ""));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
