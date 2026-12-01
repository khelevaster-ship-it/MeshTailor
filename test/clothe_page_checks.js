// The Clothe button on the page (Chromium, opened from disk): on the test model's body, with his own pieces still laid out
// beside him (nothing has to be on him), Clothe asks "a tunic or a toga" and makes that garment on the body.
//   node test/clothe_page_checks.js   BREAK=<name>: each must fail.
//   clothebutton: the button does nothing   clothecard: the card's choice is ignored (no garment is made)
//   clothecap: the tunic's shoulder seam stops short of the shoulder (a vest, no sleeves; Joel 1 Dec: "more a dress")
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  clothebutton: ["app.js", '$("clothe").addEventListener("click", () => clothe());', ""],
  clothecap: ["garment_core.js", 'cap = !toga && BRK !== "clothecap"', "cap = false"],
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
  // 3. a tunic on him has short sleeves: cloth on the top of each arm past the shoulder's edge (the body's top line followed
  // out from the trunk's half-width at the armpit; how far along it, as a share of his height, cloth still lies on it; the
  // same measure as test/clothe_checks.js)
  let tun = null;
  // (the toga fitted his own laid-out pieces onto it, which asked what one of them is; that card is answered as guessed)
  if (card) { await pg.evaluate(() => { window.__clothpin.noKindCard = true; }); await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#clotheTunic");
    const ok = await pg.waitForFunction(() => window.__clothpin.pieces.find(q => q.garment && /^Tunic/.test(q.name) && q.builtinPattern), null, { timeout: 500000 }).then(() => true, () => false);
    if (ok) tun = await pg.evaluate(() => { const S = window.__clothpin, body = S.pieces.find(p => p.role === "body"), g = S.pieces.find(q => q.garment && /^Tunic/.test(q.name) && q.builtinPattern);
      const pts = m => { m.updateMatrixWorld(); const a = m.geometry.attributes.position.array, v = new THREE.Vector3(), o = []; for (let i = 0; i < a.length; i += 3) { v.fromArray(a, i).applyMatrix4(m.matrixWorld); o.push([v.x, v.y, v.z]); } return o; };
      const F = window.__clothpinApi.bodyField(), u = S.unit, BPf = body.surf.P, L = GarmentCore.bodyLandmarks(F, u, BPf), H = L.H, mA = L.mid(L.armpit), hw = L.half(L.armpit + 0.01 * H), X = pts(g.mesh);
      return [1, -1].map(sd => { const col = new Map(); for (let i = 0; i < BPf.length; i += 3) { const d = sd * (BPf[i] - mA[0]); if (d > 0 && BPf[i + 1] < L.neck && BPf[i + 1] > L.armpit - 0.3 * H) { const k = Math.round(d / (0.005 * u)); if (!col.has(k) || col.get(k)[0] < BPf[i + 1]) col.set(k, [BPf[i + 1], BPf[i + 2]]); } }
        let run = 0, prev = null, reach = 0; for (let k = Math.round(hw / (0.005 * u)); k < 400; k++) { if (!col.has(k)) continue; const q = [k * 0.005 * u, col.get(k)[0], col.get(k)[1]]; if (prev) run += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; if (run > 0.1 * H) break;
          if (X.some(x => Math.hypot(sd * (x[0] - mA[0]) - q[0], x[1] - q[1], x[2] - q[2]) < 0.025 * u && x[1] > q[1] - 0.005 * u)) reach = run; }
        return +(reach / H).toFixed(3); }); }); }
  check("tunic: picking a tunic gives him short sleeves over both shoulders (break clothecap)", !!tun && tun[0] >= 0.04 && tun[1] >= 0.04, "sleeve reach past the shoulder " + JSON.stringify(tun) + " of his height");
  await pg.screenshot({ path: path.join(tmp, "tunic.png") }); if (process.env.SHOT) fs.copyFileSync(path.join(tmp, "tunic.png"), process.env.SHOT);
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); console.log(fails ? fails + " clothe page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all clothe page checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
