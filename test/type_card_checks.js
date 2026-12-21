// The garment type card (page, Chromium, opened from disk): node test/type_card_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   typecard (the card is skipped, the same as the flag S.noTypeCard)   typekeep (the answer is not kept with the cut)
//   labelindex (a labelled cut is asked about)   kindcard (unlabelled accessories are not asked about)
//   familyread (the cut's family, tunic / skirt / trousers / open front, is not read; cloth plan stage 5)
// Joel, 1 Dec 2026: "its automatic. the cut ... is labled while cutting in meshshears which will index the patterns held in
// meshtailor. anything unlabeled will ask": the cut "Cut" and the piece "Thing" have no label and are asked about; "Tunic" is not.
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
  // the label is not read: a cut labelled Tunic is asked about
  labelindex: ["fit_core.js", "if (BRK === \"labelindex\") return null;", "return null;"],
  // unlabelled accessories are not asked about
  kindcard: ["app.js", "if (unl.length && !S.noKindCard) {", "if (false) {"],
  // the garment's family is not read (cloth plan stage 5): the card cannot say it reads as a tunic or dress
  familyread: ["garment_core.js", "family: fam || (inp.cut && !inp.pattern ? readFamily(B.F, u, B.P, inp.cut) : null)", "family: null"],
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
  obj("Cut", P, T, i => !inPelt(i));
  obj("Tunic", P, T, i => !inPelt(i));
  obj("Pelt", P, T, inPelt, i => [0.01 * u * Math.sign(P[i * 3] - mA[0]), 0.01 * u, 0.005 * u * Math.sign(P[i * 3 + 2] - mA[1])]);
  // an unlabelled small piece at the right hip (a box 3 x 12 x 3 cm, two triangles a face)
  { const y = L.crotch + 0.02 * H, x = mA[0] - L.half(y) - 0.03 * u, z = mA[1], c = 0.01 * u, V = [];
    for (const a of [0, 3]) for (const b of [0, 12]) for (const d of [0, 3]) V.push(x - a * c, y + b * c, z + d * c);
    obj("Thing", new Float32Array(V), new Uint32Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]), () => true); }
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
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 5, null, { timeout: 60000 }); await pg.waitForTimeout(400);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setPaused(true); const g = document.querySelector("#guide"); if (g) g.hidden = true;
    for (const p of S.pieces) if (p.aside) A.putOn(p);   // worn, as after Get dressed
    for (const p of S.pieces) { if (p.name === "body") A.setRole(p, "body"); else if (p.name === "Pelt") A.setRole(p, "solid"); }
    const t = S.pieces.find(p => p.name === "Cut"); t.opts.gQuick = true; S.pieces.find(p => p.name === "Tunic").opts.gQuick = true; A.setRole(S.pieces.find(p => p.name === "Tunic"), "hidden"); S.noGarmentFit = true; A.select && A.select(t); });

  // 1. an unsure read never reaches hanging unconfirmed: the card is up, nothing is hung, the read was "two, not sure"
  const tStart = Date.now();
  await pg.evaluate(() => { const S = window.__clothpin; window.__made = window.__clothpinApi.newGarment(S.pieces.find(p => p.name === "Cut")).then(r => !!r); });
  let card = false; try { await pg.waitForFunction(() => !!window.__clothpin.typeCardOpen, null, { timeout: 90000 }); card = true; } catch (e) {}
  const st = await pg.evaluate(() => { const S = window.__clothpin, t = S.pieces.find(p => p.name === "Cut");
    return { fam: S.lastFamily, open: S.typeCardOpen, shown: !document.getElementById("typeCard").hidden, garment: !!t.garment, read: S.lastTypeRead, title: document.getElementById("typeCardTitle").textContent, why: document.getElementById("typeCardWhy").textContent, kinds: document.getElementById("typeCardKinds").textContent }; });
  check("card: an unsure read stops at the card before anything is hung (it read two shoulders, not sure, and names the Pelt)",
    card && st.shown && !st.garment && st.open.read === "two" && st.open.sure === false && /Pelt/.test(st.why),
    card ? "\"" + st.title + "\" " + st.why + " (read in " + st.read.secs + " s)" : "no card; garment made: " + st.garment);
  check("family: the cut is read as the tunic family by itself, and the card says so (break familyread)",
    card && st.fam && st.fam.family === "tunic" && /reads as a tunic or dress/.test(st.why), JSON.stringify(st.fam));
  if (process.env.STILL) await pg.screenshot({ path: process.env.STILL });

  // 2. the answer is taken: Two shoulders; then the unlabelled Thing is asked about, its guess (rigid gear) picked; then made
  if (card) await pg.click("#typeTwo");
  else await pg.evaluate(() => { setInterval(() => { if (window.__clothpin.kindCardOpen) document.getElementById("kindOk").click(); }, 100); });   // (broken: let it finish)
  let kc = null; try { await pg.waitForFunction(() => !!window.__clothpin.kindCardOpen, null, { timeout: card ? 60000 : 1 }); kc = await pg.evaluate(() => window.__clothpin.kindCardOpen); } catch (e) {}
  check("kinds: only the unlabelled piece is asked about, its guess picked (the labelled Pelt is not)", !!kc && kc.length === 1 && kc[0].piece === "Thing" && kc[0].guess === "gear", JSON.stringify(kc));
  if (kc) await pg.click("#kindOk");
  const made = await pg.evaluate(() => window.__made);
  const g1 = await pg.evaluate(() => { const t = window.__clothpin.pieces.find(p => p.name === "Cut"); return { made: !!t.garment, type: t.garment && t.garment.type, opts: { gType: t.opts.gType, c: !!t.opts.gTypeConfirmed } }; });
  check("card: the picked type is the one made, and kept with the cut", made && g1.type === "two" && g1.opts.gType === "two" && g1.opts.c, JSON.stringify(g1) + ", " + ((Date.now() - tStart) / 1000).toFixed(0) + " s");

  // 3. kept through a save and load, and not asked again: back to the cut, the work saved, the type wiped, the work loaded,
  //    New garment again with no card
  const again = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi; A.undo(); await new Promise(r => setTimeout(r, 300));
    const t = S.pieces.find(p => p.name === "Cut"); if (t.garment) return { err: "undo did not go back to the cut" };
    const saved = JSON.parse(JSON.stringify(A.stateJson())); delete t.opts.gType; delete t.opts.gTypeConfirmed; A.applyState(saved);
    const kept = { gType: t.opts.gType, c: !!t.opts.gTypeConfirmed }; let asked = false;
    const iv = setInterval(() => { if (S.typeCardOpen) { asked = true; document.getElementById("typeCancel").click(); } }, 50);
    const r = await A.newGarment(t); clearInterval(iv); return { kept, asked, made: !!r, type: t.garment && t.garment.type }; });
  check("keep: the confirmed type survives a save and load and is not asked again", !again.err && again.kept.gType === "two" && again.kept.c && !again.asked && again.made && again.type === "two", JSON.stringify(again));

  // 3b. a cut labelled Tunic is made with no card, two shoulders, though a pelt covers a shoulder (the label picks the pattern)
  const lab = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi, c = S.pieces.find(p => p.name === "Cut"), t = S.pieces.find(p => p.name === "Tunic");
    A.setRole(c, "hidden"); A.setRole(t, "solid"); let asked = false;
    const iv = setInterval(() => { if (S.typeCardOpen) { asked = true; document.getElementById("typeCancel").click(); } if (S.kindCardOpen) { document.getElementById("kindOk").click(); } }, 50);
    const r = await A.newGarment(t); clearInterval(iv); return { asked, made: !!r, type: t.garment && t.garment.type, from: t.opts.gTypeFrom }; });
  check("label: a cut labelled Tunic is made with no card, two shoulders (break labelindex asks)", !lab.asked && lab.made && lab.type === "two" && lab.from === "label", JSON.stringify(lab));
  // 4. a kind set in the piece card is kept through a save and load (step 3): the Pelt set to Other soft piece
  await pg.evaluate(() => { const S = window.__clothpin; window.__clothpinApi.select(S.pieces.find(p => p.name === "Pelt")); });
  await pg.selectOption("#fitKind", "soft");
  const kk = await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, q = S.pieces.find(p => p.name === "Pelt"), set = q.opts.kind;
    const saved = JSON.parse(JSON.stringify(A.stateJson())); delete q.opts.kind; A.applyState(saved); return { set, after: q.opts.kind, how: document.getElementById("kindHow").textContent }; });
  check("kind: a kind set in the piece card survives a save and load", kk.set === "soft" && kk.after === "soft", JSON.stringify(kk));
  check("kind: the card listed the other pieces' kinds", /Pelt: pelt, cape/.test(st.kinds || "") && /Thing: rigid gear/.test(st.kinds || ""), st.kinds);
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close();
  console.log(fails ? fails + " type card check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all type card checks pass" + (B ? " (BREAK=" + B + ")" : ""));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
