// The garment type card (page, Chromium, opened from disk): node test/type_card_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   typecard (the card is skipped, the same as the flag S.noTypeCard)   typekeep (the answer is not kept with the cut)
// Synthetic only: the test body (garment_body.json) wearing a known two-shoulder tunic whose left shoulder was cut off and
// laid there as a Pelt. Read alone that cut is "two shoulders, not sure": the card must ask before anything is hung, the
// answer must be kept with the cut through a save and load, and it must not be asked again.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const D = require("../drape_core.js"), G = require("../garment_core.js");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  typecard: ["app.js", "if (!p.opts.gTypeConfirmed && !S.noTypeCard) {", "if (false) {"],
  typekeep: ["app.js", "p.opts.gType = pick; p.opts.gTypeConfirmed = true;", "p.opts.gType = pick;"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

// the figure, written as an OBJ in metres
function figureObj() {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
  const BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array), F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u);
  const L = G.bodyLandmarks(F, u, BP), H = L.H, mA = L.mid(L.armpit);
  const m2 = { top: [[0.068, 1.091], [0.1, 1.09], [0.13, 1.075], [0.16, 1.055], [0.2, 1.009], [0.24, 0.963]], sides: [[0.85, 0.19], [0.62, 0.21], [0.39, 0.24]],
    hemY: 0.39, armholeY: L.armpit - 0.08 * H, neckDepth: 0.01 };
  const c = G.dress(F, u, m2, { D, h: 0.012, secs: 1 / 60, yRef: 0.88 }).coarse, P = c.P0, T = c.mesh.T, n = P.length / 3;
  const inPelt = i => P[i * 3] - mA[0] < -0.04 * u && P[i * 3 + 1] > L.armpit - 0.02 * H;
  const out = [], vbase = { v: 0 };
  const obj = (name, Pv, Tv, keep, lift) => { const map = new Int32Array(Pv.length / 3).fill(-1); let k = 0; out.push("o " + name);
    for (let i = 0; i < Pv.length / 3; i++) if (keep(i)) { map[i] = vbase.v + (++k); const l = lift ? lift(i) : [0, 0, 0]; out.push("v " + [0, 1, 2].map(a => ((Pv[i * 3 + a] + l[a]) / u).toFixed(5)).join(" ")); }
    for (let f = 0; f < Tv.length; f += 3) { const a = map[Tv[f]], b = map[Tv[f + 1]], cc = map[Tv[f + 2]]; if (a > 0 && b > 0 && cc > 0) out.push("f " + a + " " + b + " " + cc); }
    vbase.v += k; };
  obj("body", BP, BT, () => true);
  obj("Tunic", P, T, i => !inPelt(i));
  obj("Pelt", P, T, inPelt, i => [0.01 * u * Math.sign(P[i * 3] - mA[0]), 0.01 * u, 0.005 * u * Math.sign(P[i * 3 + 2] - mA[1])]);
  return out.join("\n") + "\n";
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-typecard-"));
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
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 3, null, { timeout: 60000 }); await pg.waitForTimeout(400);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setPaused(true); const g = document.querySelector("#guide"); if (g) g.hidden = true;
    for (const p of S.pieces) if (p.aside) A.putOn(p);   // worn, as after Get dressed
    for (const p of S.pieces) { if (p.name === "body") A.setRole(p, "body"); else if (p.name === "Pelt") A.setRole(p, "solid"); }
    const t = S.pieces.find(p => p.name === "Tunic"); t.opts.gQuick = true; S.noGarmentFit = true; A.select && A.select(t); });

  // 1. an unsure read never reaches hanging unconfirmed: the card is up, nothing is hung, the read was "two, not sure"
  const tStart = Date.now();
  await pg.evaluate(() => { const S = window.__clothpin; window.__made = window.__clothpinApi.newGarment(S.pieces.find(p => p.name === "Tunic")).then(r => !!r); });
  let card = false; try { await pg.waitForFunction(() => !!window.__clothpin.typeCardOpen, null, { timeout: 90000 }); card = true; } catch (e) {}
  const st = await pg.evaluate(() => { const S = window.__clothpin, t = S.pieces.find(p => p.name === "Tunic");
    return { open: S.typeCardOpen, shown: !document.getElementById("typeCard").hidden, garment: !!t.garment, read: S.lastTypeRead, title: document.getElementById("typeCardTitle").textContent, why: document.getElementById("typeCardWhy").textContent }; });
  check("card: an unsure read stops at the card before anything is hung (it read two shoulders, not sure, and names the Pelt)",
    card && st.shown && !st.garment && st.open.read === "two" && st.open.sure === false && /Pelt/.test(st.why),
    card ? "\"" + st.title + "\" " + st.why + " (read in " + st.read.secs + " s)" : "no card; garment made: " + st.garment);
  if (process.env.STILL) await pg.screenshot({ path: process.env.STILL });

  // 2. the answer is taken: Two shoulders, and the garment is made with it
  if (card) await pg.click("#typeTwo");
  const made = await pg.evaluate(() => window.__made);
  const g1 = await pg.evaluate(() => { const t = window.__clothpin.pieces.find(p => p.name === "Tunic"); return { made: !!t.garment, type: t.garment && t.garment.type, opts: { gType: t.opts.gType, c: !!t.opts.gTypeConfirmed } }; });
  check("card: the picked type is the one made, and kept with the cut", made && g1.type === "two" && g1.opts.gType === "two" && g1.opts.c, JSON.stringify(g1) + ", " + ((Date.now() - tStart) / 1000).toFixed(0) + " s");

  // 3. kept through a save and load, and not asked again: back to the cut, the work saved, the type wiped, the work loaded,
  //    New garment again with no card
  const again = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi; A.undo(); await new Promise(r => setTimeout(r, 300));
    const t = S.pieces.find(p => p.name === "Tunic"); if (t.garment) return { err: "undo did not go back to the cut" };
    const saved = JSON.parse(JSON.stringify(A.stateJson())); delete t.opts.gType; delete t.opts.gTypeConfirmed; A.applyState(saved);
    const kept = { gType: t.opts.gType, c: !!t.opts.gTypeConfirmed }; let asked = false;
    const iv = setInterval(() => { if (S.typeCardOpen) { asked = true; document.getElementById("typeCancel").click(); } }, 50);
    const r = await A.newGarment(t); clearInterval(iv); return { kept, asked, made: !!r, type: t.garment && t.garment.type }; });
  check("keep: the confirmed type survives a save and load and is not asked again", !again.err && again.kept.gType === "two" && again.kept.c && !again.asked && again.made && again.type === "two", JSON.stringify(again));

  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close();
  console.log(fails ? fails + " type card check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all type card checks pass" + (B ? " (BREAK=" + B + ")" : ""));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
