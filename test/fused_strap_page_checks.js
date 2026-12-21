// Tobb's strap and shoulder pad fused into one piece (Chromium, opened from disk): node test/fused_strap_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   nograde (the pad is moved whole at the size drawn on the wider Meshy shoulder: 65 mm off the tunic, 2 Dec)
//   gradetrim (the grading sets aside points inside the body as well as those hanging off: the back band 71 mm off)
//   bandput (the pad is put back into the piece, the bands left where they were drawn)
//   bandsoft (a band that cannot be fitted as a strap, graded or not, rides the belt whole, standing off his back)
//   strapgrade (a band is not turned and sized before it is laid: the back one hangs from the pad, under the tunic)
//   meetpad (the bands are not brought back to the pad: the back one stops 48 mm short of it)
// Joel 2 Dec 05:26-05:27 UTC: "you need to either take the sshoulderguard out or find a fix thats really bad", "not only is the
// back borken thhe shoulder guard is floating 8 inches aboe his shoulder". The test model (Tobb) with his cut tunic and
// underwear hidden, a tunic made by Clothe on him; the Strap MeshShears' Fuse exported from its own Tobb (his pad fused
// into his strap, drawn on that taller, wider figure) in place of his three strap pieces; Fit all; then measured: the pad on the shoulder, each band on the tunic.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  nograde: [["fit_core.js", "const gr = BRK === \"nograde\" ? null : gradedSeat(from, so);", "const gr = null;"]],
  gradetrim: [["fit_core.js", "const lim = quant(BRK === \"gradetrim\" ? res.map(Math.abs) : res, 0.6)", "const lim = quant(res.map(Math.abs), 0.6)"], ["fit_core.js", "(BRK === \"gradetrim\" ? Math.abs(res[k]) : res[k]) <= lim", "Math.abs(res[k]) <= lim"]],
  bandput: [["fit_core.js", "of [[e.pd, e.pad]].concat(e.bs.map((b, j) => [b, e.bands[j]]))", "of [[e.pd, e.pad]]"]],
  bandsoft: [["fit_core.js", "if (BRK !== \"strapgrade\" && !o.noGrade) {", "if (false) {"], ["fit_core.js", "if (failed.length && BRK !== \"padride\" && BRK !== \"bandsoft\")", "if (false)"]],
  strapgrade: [["fit_core.js", "if (BRK !== \"strapgrade\" && !o.noGrade) {", "if (false) {"]],
  meetpad: [["fit_core.js", "if (BRK === \"meetpad\") return;", "return;"]],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-fused-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    for (const [file, a, b] of br) { const f = path.join(tmp, file), s = fs.readFileSync(f, "utf8"); if (!s.includes(a)) throw new Error("BREAK " + B + " not found: " + a.slice(0, 60)); fs.writeFileSync(f, s.replace(a, b)); } }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await browser.newContext({ viewport: { width: 900, height: 900 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html"));
  await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} }); await pg.waitForTimeout(1000);
  await pg.evaluate(() => window.__clothpinApi.loadTestModel());
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 9 && document.getElementById("loading").hidden, null, { timeout: 180000 });
  // the Strap MeshShears' Fuse exported from its Tobb test model (Shoulder pelt fused into Strap, one piece of 21,216 faces;
  // test/tobb_fused_strap.glb, the texture left out), drawn on that figure, which stands 5 cm taller and wider than his game
  // body here, as a Meshy figure does; it takes the place of the test model's Strap_1, Strap_2 and Shoulder_pelt
  const glb = { b64: fs.readFileSync(path.join(__dirname, "tobb_fused_strap.glb")).toString("base64"), faces: 21216 };
  const fused = await pg.evaluate(async g => { const S = window.__clothpin, A = window.__clothpinApi;
    for (const q of S.pieces) if (/^(Strap_1|Strap_2|Shoulder_pelt)$/.test(q.name)) A.setRole(q, "hidden");
    const u8 = Uint8Array.from(atob(g.b64), c => c.charCodeAt(0)); await A.openFiles([new File([u8], "Tobb_fused_strap.glb")]); return { faces: g.faces }; }, glb);
  await pg.waitForFunction(() => document.getElementById("loading").hidden, null, { timeout: 120000 }); await pg.waitForTimeout(800);
  await pg.evaluate(() => { window.__clothpinApi.getDressed(); }); await pg.waitForTimeout(1000);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; for (const q of S.pieces) if (q.name === "Tunic" || q.name === "underwear") A.setRole(q, "hidden"); });
  await pg.evaluate(() => window.__clothpinApi.clothe("tunic"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 900000 });
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setLive(S.pieces.find(q => q.garment)); A.wake(); });
  await pg.waitForFunction(() => !window.__clothpin.asleep, null, { timeout: 10000 }).catch(() => {}); await pg.waitForFunction(() => window.__clothpin.asleep, null, { timeout: 300000 });
  await pg.waitForFunction(() => !window.__clothpin.garmentBusy, null, { timeout: 300000 });
  const reps = await pg.evaluate(async () => (await window.__clothpinApi.fitAccessories(null) || []).map(r => r.piece + ": " + r.method));
  await pg.waitForFunction(() => !window.__clothpin.garmentBusy, null, { timeout: 300000 });
  const m = await pg.evaluate(() => {
    const S = window.__clothpin, W = q => { q.mesh.updateMatrixWorld(); const P = q.mesh.geometry.attributes.position.array, o = new Float32Array(P.length), v = new THREE.Vector3(); for (let i = 0; i < P.length; i += 3) { v.fromArray(P, i).applyMatrix4(q.mesh.matrixWorld); o[i] = v.x; o[i + 1] = v.y; o[i + 2] = v.z; } return o; };
    const gar = S.pieces.find(q => q.garment), st = S.pieces.find(q => q.name === "Strap" && q.role !== "hidden"); if (!gar || !st || !st.fit) return { error: "no garment or no fitted Strap" };
    const G = W(gar), P = W(st), T = st.mesh.geometry.index.array, sp = window.FitCore.strapPad(st.fit.src, T, S.unit || 1); if (!sp) return { error: "no pad found" };
    const grid = (X, cs) => { const g = new Map(); for (let i = 0; i < X.length; i += 3) { const k = Math.floor(X[i] / cs) + "," + Math.floor(X[i + 1] / cs) + "," + Math.floor(X[i + 2] / cs); (g.get(k) || g.set(k, []).get(k)).push(i); } return g; };
    const near = (g, cs, X, x, y, z) => { let m = Infinity; const gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs); for (let r = 1; r <= 4 && m === Infinity; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (const i of g.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) { const d = (X[i] - x) ** 2 + (X[i + 1] - y) ** 2 + (X[i + 2] - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
    const verts = F => { const s = new Set(); for (const f of F) for (let c = 0; c < 3; c++) s.add(T[f * 3 + c]); return [...s]; };
    const gG = grid(G, 0.02), med = (vs, X, g, cs) => { const d = vs.filter((_, k) => k % 5 === 0).map(i => near(g, cs, X, P[i * 3], P[i * 3 + 1], P[i * 3 + 2])).sort((a, b) => a - b); return 1000 * d[Math.floor(d.length / 2)]; };
    const pv = verts(sp.pad), padMed = med(pv, G, gG, 0.02);
    const Pp = new Float32Array(pv.length * 3); pv.forEach((v, k) => { for (let c = 0; c < 3; c++) Pp[k * 3 + c] = P[v * 3 + c]; }); const gP = grid(Pp, 0.02);
    // (the edge a band was cut from the pad along, as drawn: how far apart the two sides of it are now; and how much of the band is
    // under the tunic: points with the nearest tunic point further from the middle of his trunk than they are)
    const R = st.fit.src, key = i => Math.round(R[i * 3] * 1e4) + "," + Math.round(R[i * 3 + 1] * 1e4) + "," + Math.round(R[i * 3 + 2] * 1e4), padAt = new Map(); for (const i of pv) padAt.set(key(i), i);
    const apart = v => { const d = []; for (const i of v) { const w = padAt.get(key(i)); if (w !== undefined) d.push(1000 * Math.hypot(P[i * 3] - P[w * 3], P[i * 3 + 1] - P[w * 3 + 1], P[i * 3 + 2] - P[w * 3 + 2])); } d.sort((a, b) => a - b); return d.length ? d[d.length >> 1] : -1; };
    const buried = v => { let b = 0, n = 0; for (const i of v) { if (i % 3) continue; let m = Infinity, g = -1; for (let k = 0; k < G.length; k += 3) { const d = (G[k] - P[i * 3]) ** 2 + (G[k + 1] - P[i * 3 + 1]) ** 2 + (G[k + 2] - P[i * 3 + 2]) ** 2; if (d < m) { m = d; g = k; } } n++; if (Math.hypot(G[g], G[g + 2]) > Math.hypot(P[i * 3], P[i * 3 + 2]) + 0.002) b++; } return 100 * b / n; };
    const bands = sp.bands.map(F => { const v = verts(F); let zs = 0; for (const i of v) zs += P[i * 3 + 2]; return { faces: F.length, side: zs / v.length > 0 ? "front" : "back", onTunic: med(v, G, gG, 0.02), apart: apart(v), buried: buried(v) }; });
    return { padMed, bands, method: st.fit.method, padRep: st.fit.report && st.fit.report.pad };
  });
  if (process.env.VERBOSE) console.log(JSON.stringify({ fused, reps, m }, null, 1));
  if (m.error) { check("measured", false, m.error); }
  else {
    check("pad on the shoulder: the pad of the fused strap lies on the made tunic, its middle 25 mm or nearer (break nograde: moved whole at the size drawn, 34 mm here, 65 mm as the live site fitted it on 2 Dec)",
      m.padMed <= 25, "middle of the pad " + m.padMed.toFixed(0) + " mm off the tunic; " + m.method);
    check("bands on the tunic: each band either side of the pad is fitted (as a strap or seated, never riding the belt whole or as drawn) and lies 20 mm or nearer at its middle (break nograde: 61 mm; gradetrim: 71 mm; bandsoft: the back band rides the belt whole, 24 mm; bandput: the bands left as drawn, 38 mm)",
      !/rides|as drawn/.test(m.method.split(";")[0]) && m.bands.every(b => b.onTunic <= 20), m.bands.map(b => b.side + " " + b.onTunic.toFixed(0) + " mm").join(", ") + "; " + m.method.split(";")[0]);
    check("bands over the tunic: at most 10% of each band under it (break strapgrade: nearly all the back band, which he then seems not to wear)",
      m.bands.every(b => b.buried <= 10), m.bands.map(b => b.side + " " + b.buried.toFixed(0) + "%").join(", "));
    check("the back band meets the pad: the two sides of the edge it was cut along 10 mm apart or less at their middle (break meetpad: 48 mm)",
      m.bands.some(b => b.side === "back") && m.bands.every(b => b.side !== "back" || (b.apart >= 0 && b.apart <= 10)), m.bands.map(b => b.side + " " + b.apart.toFixed(0) + " mm").join(", ") + " (the front pad lies over its band)");
  }
  check("no page errors", !errs.length, errs.slice(0, 3).join(" | "));
  const secs = (Date.now() - t0) / 1000; console.log("time " + secs.toFixed(0) + " s");
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? fails + " fused strap check(s) FAIL" : "all fused strap checks pass"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
