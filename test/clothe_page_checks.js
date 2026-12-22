// The Clothe button on the page (Chromium, opened from disk): on a generated child's body (not the body either reference was
// made on, so the grading is tested), Clothe asks "a tunic or a toga" and makes it from our reference: the toga from the
// boy's Marvelous Designer toga, the tunic from Tobb's, each graded to the body and wearing the reference's paint.
//   node test/clothe_page_checks.js   BREAK=<name>: each must fail.
//   clothebutton: the button does nothing   fitdefault: Clothe makes everything as loose as its reference   clothecard: the card's choice is ignored (no garment is made)
//   clotheref: the reference cut is read as it lies on this body (not read on its own body and graded)
//   clothepaint: the reference's paint is dropped
//   paintover: paint taken from under Tobb's other pieces   placeband: paint through the edge bands
//   clothedress: picking a dress makes nothing   patternlabel: a figure whose garment is labelled Dress is offered the tunic first
//   clotherobe: picking a long robe makes nothing   robelabel: a figure whose garment is labelled Robe is offered the tunic first
//   robelabelmake: a cut labelled Robe is made as a plain tunic, not from the robe pattern
//   wristcuff: the robe's sleeves keep the pattern's length past the wrist
//   handsout: the drawn robe's faces not kept off the hands (thumbs through the sleeves, Joel 4 Dec)
//   paintplace: the paint carried by nearest point, not by place   paintmirror: holes filled with the nearest spot's colour (flat)
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const glb = require("./glb_read.js");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  clothebutton: ["app.js", '$("clothe").addEventListener("click", () => clothe());', ""],
  fitdefault: ["app.js", "const CLOTHE_FIT = { tunic: 50, toga: 25, dress: 25, long_robe: 75, t_tunic: 50, shift: 50 };", "const CLOTHE_FIT = {};"],
  clothecard: ["app.js", '$("clotheRefToga").onclick = () => done("toga");', '$("clotheRefToga").onclick = () => done(null);'],
  clotheref: ["app.js", "if (!S.noClotheRef) p.refCut =", "if (false) p.refCut ="],
  clothepaint: ["app.js", "const m = ref.cutMesh;", "const m = ref.cutMesh; m.material = new THREE.MeshStandardMaterial();"],
  clothedress: ["app.js", '$("clotheRefDress").onclick = () => done("dress");', '$("clotheRefDress").onclick = () => done(null);'],
  patternlabel: ["app.js", 'S.noPatternByLabel ? "tunic" : clothePatternOf()', '"tunic"'],
  paintplace: ["garment_core.js", 'inp.paint.ref && BRK !== "paintplace"', "inp.paint.ref && false"],
  paintover: ["garment_core.js", 'if (BRK !== "paintover") { let w = 0;', "if (false) { let w = 0;"],
  placeband: ["garment_core.js", 'if (pk.placed && BRK !== "placeband")', "if (false)"],
  wristcuff: ["garment_core.js", 'if (!m.sleeve || BRK === "wristcuff") return m;', "return m;"],
  clotherobe: ["app.js", '$("clotheRobe").onclick = () => done("robe");', '$("clotheRobe").onclick = () => done(null);'],
  robelabel: ["app.js", "/robe/.test(g.label) && !S.noRobeLabel", "false"],
  handsout: ["drape_core.js", 'if (BRK.includes("edgesout") || !edges', "if (true || !edges"],
  robelabelmake: ["app.js", "!p.opts.pattern && !S.noRobeLabel)", "!p.opts.pattern && false)"],
  paintmirror: ["garment_core.js", 'h[3] > 0.003 * u && BRK !== "paintmirror"', "false"],
};
// each reference's hem: its lowest point over its body's floor, as a share of the body's height
const hOf = P => { let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return [lo, hi - lo]; };
const refHem = (b, c) => { const [lo, H] = hOf(b.P); return (hOf(c.P)[0] - lo) / H; }, tm = f => path.join(DIR, "test_model", f);
const boy = glb(tm("boy_toga.js")).meshes, mara = glb(tm("mara_dress.js")).meshes, HEM = { Dress: refHem(mara.find(m => m.name === "Mara_body"), mara.find(m => m.name === "Dress")), Toga: refHem(boy[0], boy[1]), Tunic: refHem(glb(tm("tobb_body.js")).meshes[0], glb(tm("tobb_pieces.js")).meshes.find(m => m.name === "Tunic")) };
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-clothe-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500); await pg.evaluate(() => window.__clothpinApi.newBody(BodyCore.randomValues("child", 7), "child"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 });
  // 1. Clothe asks tunic or toga
  await pg.click("#clothe"); await pg.waitForTimeout(300); const card = await pg.isVisible("#clotheCard");
  const asks = card && await pg.isVisible("#clotheTunic") && await pg.isVisible("#clotheRefToga");
  check("asks: Clothe asks for a tunic, a dress, a long robe or a toga (break clothebutton)", asks && await pg.isVisible("#clotheDress") && await pg.isVisible("#clotheRobe"), "card " + card);
  const made = async name => { const ok = await pg.waitForFunction(n => window.__clothpin.pieces.find(q => q.garment && q.name.startsWith(n)), name, { timeout: 500000, polling: 1000 }).then(() => true, () => false); if (!ok) return null;
    return pg.evaluate(n => { const S = window.__clothpin, box = m => { m.updateMatrixWorld(); return new THREE.Box3().setFromObject(m); }, b = box(S.pieces.find(p => p.role === "body").mesh), H = b.max.y - b.min.y;
      const g = S.pieces.find(q => q.garment && q.name.startsWith(n)), q = box(g.mesh), mt = g.mesh.material, cv = mt.userData.paintCanvas; let k = 0, s1 = 0, s2 = 0;
      if (cv) { const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; for (let o = 0; o < d.length; o += 4 * 97) { const l = 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; k++; s1 += l; s2 += l * l; } }
      // flat blocks: the share of the garment's triangles whose paint is one flat colour (5 x 5 pixels round its middle all alike)
      let flat = 0, nf = 0; if (cv) { const W = cv.width, d = cv.getContext("2d").getImageData(0, 0, W, cv.height).data, UV = g.mesh.geometry.attributes.uv.array, I = g.mesh.geometry.index.array;
        const lum = (x, y) => { x = Math.max(0, Math.min(W - 1, x | 0)); y = Math.max(0, Math.min(W - 1, y | 0)); const o = (y * W + x) * 4; return 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; };
        for (let t = 0; t < I.length; t += 21) { const uu = (UV[I[t] * 2] + UV[I[t + 1] * 2] + UV[I[t + 2] * 2]) / 3 * W, vv = (UV[I[t] * 2 + 1] + UV[I[t + 1] * 2 + 1] + UV[I[t + 2] * 2 + 1]) / 3 * W; let a1 = 0, a2 = 0;
          for (let a = -2; a <= 2; a++) for (let b2 = -2; b2 <= 2; b2++) { const l = lum(uu + a, vv + b2); a1 += l; a2 += l * l; } nf++; if (Math.sqrt(Math.max(0, a2 / 25 - (a1 / 25) ** 2)) < 1) flat++; } }
      return { flat: nf ? +(flat / nf).toFixed(3) : 1, placed: g.garment.paintPlaced, shoulders: g.garment.type, hem: +((g.garment.report.hem - b.min.y) / H).toFixed(3), w: +((q.max.x - q.min.x) / (b.max.x - b.min.x)).toFixed(2), sleeveEnd: g.garment.report.sleeveAt || g.garment.report.sleeveEnd || null, pattern: (g.garment.report.type || {}).pattern || null, size: (g.garment.report.type || {}).sizeFrom || null, y1: +((q.max.y - b.min.y) / H).toFixed(2), cx: +(((q.min.x + q.max.x) - (b.min.x + b.max.x)) / 2 / H).toFixed(2),
        hands: (() => { // counted here on its own (segment against triangle), not with the tool's edgesOut
          const F = S.field, gi = g.mesh.geometry; if (!F || !gi.index) return null; const X = gi.attributes.position.array, T = gi.index.array, BP = F.P, E = GarmentCore.handEdges(GarmentCore.bodyLandmarks(F, S.unit, F.P), F.P, F.T), P = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
          const st = (p, q, a, b, c) => { const e1 = [0, 1, 2].map(k => b[k] - a[k]), e2 = [0, 1, 2].map(k => c[k] - a[k]), d = [0, 1, 2].map(k => q[k] - p[k]), h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], A = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(A) < 1e-14) return false;
            const f = 1 / A, s = [0, 1, 2].map(k => p[k] - a[k]), uu = f * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]); if (uu < 0 || uu > 1) return false; const qq = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = f * (d[0] * qq[0] + d[1] * qq[1] + d[2] * qq[2]); if (v < 0 || uu + v > 1) return false; const t = f * (e2[0] * qq[0] + e2[1] * qq[1] + e2[2] * qq[2]); return t > 0 && t < 1; };
          const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < E.length; k++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], BP[E[k] * 3 + c]); hi[c] = Math.max(hi[c], BP[E[k] * 3 + c]); }
          const near = []; for (let t = 0; t < T.length; t += 3) { let o = true; for (let c = 0; c < 3 && o; c++) { const a = X[T[t] * 3 + c], b = X[T[t + 1] * 3 + c], d = X[T[t + 2] * 3 + c]; if (Math.max(a, b, d) < lo[c] || Math.min(a, b, d) > hi[c]) o = false; } if (o) near.push(t); }
          let thr = 0; for (let e = 0; e < E.length; e += 2) { const p = P(BP, E[e]), q = P(BP, E[e + 1]); for (const t of near) if (st(p, q, P(X, T[t]), P(X, T[t + 1]), P(X, T[t + 2]))) { thr++; break; } } return thr; })(),
        painted: !!g.garment.painted, fit: g.garment.report.fit, spread: +(k ? Math.sqrt(s2 / k - (s1 / k) * (s1 / k)) : 0).toFixed(1), inside: g.garment.report.inside, cross: g.garment.report.cross, strain95: +(100 * g.garment.report.strain95).toFixed(1) }; }, name); };
  const good = (r, name, sh) => !!r && r.shoulders === sh && Math.abs(r.hem - HEM[name]) < 0.05 && r.y1 > 0.75 && Math.abs(r.cx) < 0.1 && r.inside === 0 && r.cross === 0 && r.strain95 < (name === "Tunic" ? 3 : 5);
  // 2. a toga: one shoulder, its hem where the boy's toga hangs, on the body, the reference's paint
  let toga = null; if (card) { await pg.click("#clotheRefToga"); toga = await made("Toga"); }
  check("toga: picking a toga makes the boy's one-shoulder toga graded to this body: hem as on the reference (within 0.05 H), nothing inside or folded through (break clothecard)",
    good(toga, "Toga", "one"), JSON.stringify(toga) + " reference hem " + HEM.Toga.toFixed(3));
  // 3. a tunic: two shoulders, its hem where Tobb's tunic hangs
  let tun = null; if (card) { await pg.evaluate(() => { window.__clothpin.noKindCard = true; }); await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#clotheRefTunic"); tun = await made("Tunic"); }
  check("tunic: picking a tunic makes Tobb's tunic graded to this body: two shoulders, hem as on the reference, stretch under 3% (read as it lies on this body, not graded, it stretched 4.7%; break clotheref)", good(tun, "Tunic", "two"), JSON.stringify(tun) + " reference hem " + HEM.Tunic.toFixed(3));
  check("paint: each wears its reference's paint, not one flat colour (the toga's cloth is plain, a spread of about 7; break clothepaint)", [toga, tun].every(r => r && r.painted && r.spread > 3), [toga, tun].map(r => r && r.painted + "/" + r.spread).join(", "));
  // the tunic's paint carried by its place on Tobb's tunic, holes filled with the cloth's own grain: no flat blocks (measured 1 Dec:
  // 2.6% with both, 16% without the mirrored fill, 58% carried by nearest point; Joel: "a little less obvious than this")
  check("paintblocks: the tunic's paint has no flat blocks (under 8% of its triangles one flat colour; breaks paintplace, paintmirror)", !!tun && tun.flat < 0.08, tun ? "flat " + (100 * tun.flat).toFixed(1) + "%" : "");
  // where the tunic's paint came from: none from Tobb's tunic where his belt, strap or pelt lay over it (they left dark belt and
  // strap lines on its picture), none through the edge bands (his neck opening, joined to the pelt's gaps, read as one edge and
  // smeared the handprint; Joel 1 Dec "the hand is not whole", "a bunch of black or brown belt and strap lines")
  check("paintsource: the tunic's paint comes from its own place on Tobb's tunic, none from under his belt, strap or pelt or through an edge band (under 0.5% each; breaks paintover, placeband)",
    !!tun && !!tun.placed && tun.placed.under < 0.005 && tun.placed.band < 0.005, tun && tun.placed ? "under " + (100 * tun.placed.under).toFixed(1) + "%, band " + (100 * tun.placed.band).toFixed(1) + "%" : "no report");
  // 4. a dress (Joel 4 Dec: "add maras dress to the pattern library"): Mara's dress, two shoulders, its hem where hers hangs
  let dress = null; if (card) { await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#clotheRefDress"); dress = await made("Dress"); }
  check("dress: picking a dress makes Mara's dress graded to this body: two shoulders, hem as on the reference, nothing inside or folded through, with her paint (break clothedress)",
    good(dress, "Dress", "two") && dress.painted && dress.spread > 3, JSON.stringify(dress) + " reference hem " + HEM.Dress.toFixed(3));
  // How close by default (16 Dec, Joel: "fitting clothes tighter all around"): each comes out fitted, not as loose as its reference
  check("fitdefault: Clothe makes the tunic at How close 50, the toga and the dress at 25 (the tightest that keeps the cloth unstretched; break fitdefault)",
    !!tun && !!toga && !!dress && tun.fit === 0.5 && toga.fit === 0.25 && dress.fit === 0.25, [tun, toga, dress].map(r => r && r.fit).join(", "));
  // 5. the pattern by the figure's own label: a piece cut as Dress in MeshShears, and Clothe offers the dress first
  const offer = await pg.evaluate(async () => { const A = window.__clothpinApi, m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshStandardMaterial()); m.name = "Dress";
    await A.openFiles([new File([await A.glbOf(m)], "Dress.glb")], { quiet: true }); document.getElementById("clothe").click(); await new Promise(r => setTimeout(r, 300));
    const out = { dress: document.getElementById("clotheDress").classList.contains("primary"), tunic: document.getElementById("clotheTunic").classList.contains("primary"), focus: document.activeElement && document.activeElement.id };
    document.getElementById("clotheCancel").click(); return out; });
  check("patternlabel: on a figure with a piece labelled Dress, Clothe offers the dress first (break patternlabel: the tunic)", offer.dress && !offer.tunic && offer.focus === "clotheDress", JSON.stringify(offer));
  // 6. the long robe from the pattern index (Joel 4 Dec): offered first for a piece labelled Robe; a cut labelled Robe is made from
  // the robe pattern on its own; Clothe's "A long robe" makes it to the floor with sleeves to the wrists, from a child's size here
  const offerR = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi; for (const q of S.pieces) if (q.name === "Dress" && !q.garment) A.setRole(q, "hidden");
    for (const nm of ["Robe", "Robe2"]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshStandardMaterial()); m.name = nm; await A.openFiles([new File([await A.glbOf(m)], nm + ".glb")], { quiet: true }); }
    document.getElementById("clothe").click(); await new Promise(r => setTimeout(r, 300));
    const out = { robe: document.getElementById("clotheRobe").classList.contains("primary"), tunic: document.getElementById("clotheTunic").classList.contains("primary") }; document.getElementById("clotheCancel").click();
    // (the label alone: New garment on the piece labelled Robe2 takes the robe pattern; stopped once it has)
    const p = S.pieces.find(q => q.name === "Robe2"); A.select(p); const run = A.newGarment(p); await new Promise(r => setTimeout(r, 2500)); out.labelPattern = p.opts.pattern || null; if (S.garmentStop) S.garmentStop(); await run; A.setRole(p, "hidden"); return out; });
  check("robelabel: on a figure with a piece labelled Robe, Clothe offers the long robe first, and New garment on a cut labelled Robe takes the robe pattern (breaks robelabel, robelabelmake)", offerR.robe && !offerR.tunic && offerR.labelPattern === "long_robe", JSON.stringify(offerR));
  // (the body is set as a child's in its Who-is-this list, as a user would: by height alone this generated child passes for a man)
  await pg.evaluate(() => { window.__clothpin.pieces.find(q => q.role === "body").opts.wearer = "child"; });
  let robe = null; if (card) { await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#clotheRobe"); robe = await made("Robe"); }
  check("robe: picking a long robe makes the index's long robe from a child's size: to the floor (hem under 6% of the height over it), sleeves ending at the wrists (Joel's card 16 Dec: the cuff at the wrist, the robe 80% or more as wide as the body with its arms), nothing inside or folded through, no thumb or finger through the sleeves (breaks clotherobe, handsout, wristcuff)",
    !!robe && robe.pattern === "long_robe" && /^(child|teen|toddler|infant)/.test(robe.size || "") && robe.hem < 0.06 && robe.w > 0.8 && !!robe.sleeveEnd && robe.sleeveEnd.now <= robe.sleeveEnd.wrist + 0.005 && robe.inside === 0 && robe.cross <= 5 && robe.hands === 0, JSON.stringify(robe));
  await pg.screenshot({ path: path.join(tmp, "clothe.png") }); if (process.env.SHOT) fs.copyFileSync(path.join(tmp, "clothe.png"), process.env.SHOT);
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close(); console.log(fails ? fails + " clothe page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all clothe page checks pass" + (B ? " (BREAK=" + B + ")" : "")); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
