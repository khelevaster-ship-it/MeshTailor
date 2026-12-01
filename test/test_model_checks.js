// The test model, the tool opened from disk (file://): "Load the test model" opens Tobb, a Meshy model from our game, cut in
// MeshShears into his pieces, on his body; Get dressed puts every piece on him where it was drawn.
//   node test/test_model_checks.js     BREAK=<name> copies the tool with one part broken on purpose (each check must fail)
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  // the button does nothing
  testbutton: ["app.js", '$("emptyTest").addEventListener("click", () => loadTestModel().then(firstGuide));', ""],
  // the body is left out: the pieces come with nothing to wear them
  testbody: ["app.js", 'const TEST_FILES = [["test_model/tobb_body.js", "Tobb_body.glb"], ', "const TEST_FILES = ["],
  // a cut tapped where it waits beside the body (no longer laid aside) is read there, not where it was drawn (Joel 1 Dec:
  // "the garment does not go round the trunk" ... "nothing needs to be on the body to work")
  asdrawn: ["app.js", "if (q.cloth && q.role === \"cloth\") {", "if (!q.aside && q.mesh.position.x !== 0) return toWorld(q.mesh.geometry.attributes.position.array, q.mesh.matrixWorld); if (q.cloth && q.role === \"cloth\") {"],
};
// the pieces painted on the Paint to Cut page, as MeshShears names them (Boots and Strap come in two parts each)
const PIECES = ["Tunic", "Shoulder pelt", "Strap", "Belt", "Knife", "Boots", "underwear"];
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-testmodel-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500);
  // 1. the empty page and the File menu offer the test model; the button opens Tobb's body and his pieces
  const offered = await pg.isVisible("#emptyTest"), inMenu = await pg.evaluate(() => !!document.getElementById("loadTestModel"));
  if (offered) await pg.click("#emptyTest");
  const t0 = Date.now(), opened = await pg.waitForFunction(() => window.__clothpin.pieces.length >= 9 && document.getElementById("loading").hidden, null, { timeout: 120000 }).then(() => true, () => false);
  const secs = (Date.now() - t0) / 1000, st = await pg.evaluate(() => window.__clothpin.pieces.map(p => ({ name: p.name, role: p.role })));
  const body = st.filter(p => p.role === "body"), missing = PIECES.filter(n => !st.some(p => p.role !== "body" && p.name.replace(/_/g, " ").startsWith(n)));
  check("open: the empty page and the File menu offer \"Load the test model\", and it opens Tobb's body and all his pieces, opened from disk (breaks testbutton, testbody)",
    offered && inMenu && opened && body.length === 1 && missing.length === 0, (opened ? secs.toFixed(1) + " s, " : "not opened, ") + st.map(p => p.name + ":" + p.role).join(" ") + (missing.length ? "; missing " + missing.join(", ") : ""));
  // 2. Get dressed: each piece goes on him where it was drawn (inside his body's outline, the tunic round his middle, boots at his feet)
  let fit = null;
  if (opened && body.length) { await pg.click("#getDressed"); await pg.waitForTimeout(1500);
    fit = await pg.evaluate(() => { const S = window.__clothpin, box = m => { m.updateMatrixWorld(); return new THREE.Box3().setFromObject(m); }, b = box(S.pieces.find(p => p.role === "body").mesh), H = b.max.y - b.min.y;
      const out = {}; for (const p of S.pieces) { if (p.role === "body") continue; const q = box(p.mesh); out[p.name] = { y0: (q.min.y - b.min.y) / H, y1: (q.max.y - b.min.y) / H, cx: ((q.min.x + q.max.x) / 2 - (b.min.x + b.max.x) / 2) / H, cz: ((q.min.z + q.max.z) / 2 - (b.min.z + b.max.z) / 2) / H, aside: !!p.aside }; } return out; }); }
  const tun = fit && Object.entries(fit).find(([n]) => n.startsWith("Tunic")), boots = fit ? Object.entries(fit).filter(([n]) => n.startsWith("Boots")) : [];
  const near = fit ? Object.entries(fit).filter(([, f]) => f.aside || Math.abs(f.cx) > 0.2 || Math.abs(f.cz) > 0.15) : [1];
  check("dressed: Get dressed puts every piece on him where it was drawn (the tunic from his knees to his shoulders, the boots at his feet, nothing off to one side)",
    !!tun && tun[1].y0 > 0.25 && tun[1].y0 < 0.42 && tun[1].y1 > 0.78 && tun[1].y1 < 0.92 && boots.length >= 1 && boots.every(([, f]) => f.y0 < 0.03 && f.y1 < 0.3) && near.length === 0,
    fit ? Object.entries(fit).map(([n, f]) => n + " " + f.y0.toFixed(2) + "-" + f.y1.toFixed(2) + " x" + f.cx.toFixed(2) + " z" + f.cz.toFixed(2)).join(", ") : "not dressed");
  // 3. straight after loading (nothing put on), the tunic tapped where it waits beside the body (as on a phone, which picks it
  // up and puts it down there): a new garment is still read from where it was drawn, and comes out on him
  let auto = null;
  if (opened && body.length) {
    await pg.evaluate(() => window.__clothpinApi.loadTestModel()); await pg.waitForFunction(() => window.__clothpin.pieces.length >= 9 && document.getElementById("loading").hidden, null, { timeout: 120000 });
    auto = await pg.evaluate(async () => { const S = window.__clothpin, t = S.pieces.find(q => /^Tunic/.test(q.name)); t.aside = false; window.__clothpinApi.select(t);
      S.noKindCard = true; let read = null; const real = window.__clothpinApi.runGarment;
      // only the reading (the type card's step) is run: it is what said "does not go round the trunk"
      const inp = window.__clothpinApi.garmentInput(t); try { read = (await window.__clothpinApi.runGarment(Object.assign({}, inp, { readOnly: true, finish: null }))).read; } catch (e) { return { error: e.message }; }
      return { type: read.type.shoulders, sure: read.type.sure !== false }; });
  }
  check("asdrawn: the tunic tapped where it waits beside the body is still read where it was drawn (nothing has to be on him) (break asdrawn)", !!auto && !auto.error && auto.type === "two", JSON.stringify(auto));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); console.log(fails ? fails + " test model check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all test model checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
