// Fitted pieces follow a made garment (Chromium, opened from disk): node test/follow_fit_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   nofollow (the fitted pieces stay where they were when the garment changes)
//   keepfit (a piece that cannot fit the new shape jumps back to where it was drawn)
//   beltbumps (a braided belt's bumpy inside read as it is: Tobb's belt stretched 32% and stayed as drawn)
//   fitunder (the fitted belt stays under the made tunic in the layer order: the cloth is pushed out over it and hides it)
//   nowiden (Tobb's front strap is fitted as thin as Meshy drew it under the pelt: 22 mm, the rest 35 to 40)
//   wholecross (Tobb's pelt, its smooth seat folded over, is judged moved whole by crossing counts the move cannot change, and
//   falls back to the rigid seat 34 mm off the made tunic)
//   fitfold (the fitted belt keeps the weights it read off the thighs: it stretched and its walls parted 71% in a crouch)
//   onebone (every fitted piece on one bone: the pelt goes into the shoulder as the arm lifts, 854 points in T against 324 at rest)
//   rideone (the knife riding the belt takes the body's weights like cloth and bends)
//   nojoin (Tobb's two strap halves are fitted each on its own and stop 4 cm apart behind his shoulder)
// Joel 1 Dec: "The fittings should be planned around fitting the made clothes not the cut clothes" and "What happens when i
// make a made garment tighter? Di i then have to manually adjust edgy accessory?". The test model (Tobb) with his cut tunic and
// underwear hidden, a tunic made by Clothe on him, Fit all accessories (the belt shows over the tunic); then the tunic tightened at the belt for 0.6 s: once it
// rests, the fitted pieces are fitted again onto its new shape, and one Ctrl+Z takes back the tightening and the refit.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  nofollow: ["app.js", "if (S.noFollowFit || S.garmentBusy", "if (true || S.garmentBusy"],
  keepfit: ["app.js", "&& q.fit.method !== \"as drawn\" && !S.noKeepFit)", "&& false)"],
  beltbumps: ["fit_core.js", "if (BRK !== \"beltbumps\") { let rm0", "if (false) { let rm0"],
  fitunder: ["app.js", "if (S.noFitOver || !gp) return;", "return;"],
  wholecross: ["fit_core.js", "BRK === \"wholecross\" ? false : \"whole\"", "false"],
  fitfold: ["app.js", "if (fold && !S.noFitFold)", "if (false)"],
  onebone: ["app.js", "p.fit ? !!p.fit.rigid || !!S.noFitBend", "p.fit ? true"],
  rideone: ["app.js", "p.fit ? !!p.fit.rigid || !!S.noFitBend", "p.fit ? false"],
  nojoin: ["fit_core.js", "if (BRK === \"nojoin\") return [];", "return [];"],
  nowiden: ["fit_core.js", "if (BRK !== \"nowiden\" && !o.noWiden && nS >= 10) {", "if (false) {"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-follow-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " not found"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await browser.newContext({ viewport: { width: 900, height: 900 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html"));
  await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} }); await pg.waitForTimeout(1000);
  await pg.evaluate(() => window.__clothpinApi.loadTestModel());
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 9 && document.getElementById("loading").hidden, null, { timeout: 180000 });
  await pg.evaluate(() => { window.__clothpinApi.getDressed(); }); await pg.waitForTimeout(1000);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; for (const q of S.pieces) if (q.name === "Tunic" || q.name === "underwear") A.setRole(q, "hidden"); });
  await pg.evaluate(() => window.__clothpinApi.clothe("tunic"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 500000 });

  // (the new tunic let hang until it rests, as it would be before anyone fits to it)
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setLive(S.pieces.find(q => q.garment)); A.wake(); });
  await pg.waitForFunction(() => !window.__clothpin.asleep, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForFunction(() => window.__clothpin.asleep, null, { timeout: 180000 }); await pg.waitForTimeout(300);
  // 1. Fit all accessories onto the made tunic
  await pg.evaluate(async () => { await window.__clothpinApi.fitAccessories(null); });
  const f1 = await pg.evaluate(() => { const S = window.__clothpin, o = {}; for (const q of S.pieces) if (q.fit) o[q.name] = { m: q.fit.method, inside: q.fit.report && q.fit.report.inside, st: q.fit.report && q.fit.report.stretchP95 }; return o; });
  check("made tunic: Tobb's braided belt goes round it as a ring and his straps lie on it (break beltbumps: the belt stays as drawn)",
    f1.Belt && f1.Belt.m === "ring fit" && f1.Belt.inside === 0 && ["Strap_1", "Strap_2"].every(n => f1[n] && f1[n].m === "strap: taut over the crests"),
    Object.entries(f1).map(([n, r]) => n + ": " + r.m + (r.st !== undefined ? " " + (100 * r.st).toFixed(0) + "%" : "")).join(", "));

  // 1p. Tobb's pelt on the made tunic: sized onto his shoulder and lying on the tunic (Joel 1 Dec: the pelt floated about 3 cm)
  const pl = await pg.evaluate(() => { const S = window.__clothpin, W = q => { q.mesh.updateMatrixWorld(); const P = q.mesh.geometry.attributes.position.array, o = new Float32Array(P.length), v = new THREE.Vector3(); for (let i = 0; i < P.length; i += 3) { v.fromArray(P, i).applyMatrix4(q.mesh.matrixWorld); o[i] = v.x; o[i + 1] = v.y; o[i + 2] = v.z; } return o; };
    const gar = S.pieces.find(q => q.garment), pe = S.pieces.find(q => q.name === "Shoulder_pelt"), G = W(gar), P = W(pe), cs = 0.02 * S.unit, g = new Map();
    for (let i = 0; i < G.length; i += 3) { const k = Math.floor(G[i] / cs) + "," + Math.floor(G[i + 1] / cs) + "," + Math.floor(G[i + 2] / cs); (g.get(k) || g.set(k, []).get(k)).push(i); }
    const near = (x, y, z) => { let m = Infinity; const gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs); for (let r = 1; r <= 4 && m === Infinity; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (const i of g.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) { const d = (G[i] - x) ** 2 + (G[i + 1] - y) ** 2 + (G[i + 2] - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
    const d = []; for (let i = 0; i < P.length; i += 21) d.push(near(P[i], P[i + 1], P[i + 2])); d.sort((a, b) => a - b);
    return { med: 1000 * d[Math.floor(d.length / 2)] / S.unit, m: pe.fit && pe.fit.method, inside: pe.fit && pe.fit.report && pe.fit.report.inside }; });
  check("pelt: Tobb's pelt is sized onto his shoulder and lies on the made tunic, its middle 27 mm or nearer (25 until 22 Dec 2026, when the tunic under it was made to hang closer and it read 25.4), not left on the rigid seat or as drawn (break wholecross: the rigid seat, 34 mm)",
    pl.med <= 27 && !/rigid seat|as drawn/.test(pl.m || ""), "middle " + pl.med.toFixed(1) + " mm off the tunic; " + pl.m);

  // 1q. The pose table (fitting plan step 10): every fitted piece in A, T, arms up, crouch and stride against itself at rest
  const tab = await pg.evaluate(() => window.__clothpinApi.poseTable());
  if (process.env.POSE_TABLE) fs.writeFileSync(process.env.POSE_TABLE, JSON.stringify(tab, null, 1));
  const PO = ["a", "t", "armsup", "crouch", "stride"], pct = v => (100 * v).toFixed(1) + "%";
  { const r = tab && tab.Belt, worst = r ? Math.max(...PO.map(p => Math.max(r[p].stretch, r[p].walls))) : 1, ins = r ? Math.max(...PO.map(p => r[p].inside)) : 1;
    check("pose table: Tobb's fitted belt bends with his waist, not his thighs: in every pose it stretches and its walls part 2% or less and nothing of it goes into the body (break fitfold: 71% in a crouch)",
      worst <= 0.02 && ins === 0, r ? PO.map(p => p + " " + pct(Math.max(r[p].stretch, r[p].walls)) + (r[p].inside ? " in " + r[p].inside : "")).join(", ") + "; " + r.bones : "no table"); }
  { const r = tab && tab.Shoulder_pelt, add = r ? Math.max(r.a.inside, r.t.inside) - r.rest.inside : 999;
    check("pose table: Tobb's pelt follows his shoulder as the arms go out: in A and T no more than 50 more of its points are in the body than at rest (break onebone: 530 more in T)",
      add <= 50, r ? "rest " + r.rest.inside + ", A " + r.a.inside + ", T " + r.t.inside + " (crouch " + r.crouch.inside + ", arms up stretch " + pct(r.armsup.stretch) + ", reported)" : "no table"); }
  { const r = tab && tab.Knife, worst = r ? Math.max(...PO.map(p => r[p].rigidErr)) : 1;
    check("pose table: Tobb's knife stays rigid on one bone in every pose, its error under 0.1% of its size (break rideone: it bends)",
      worst < 0.001 && r.bones === "one bone", r ? "worst " + (100 * worst).toFixed(3) + "%; " + r.bones + "; in the body: " + PO.map(p => p + " " + r[p].inside).join(", ") + " (reported)" : "no table"); }

  // 1a. Tobb's strap comes in two pieces (front over the shoulder, back): their ends meet behind the shoulder (Joel 1 Dec, his
  // pins: "strap dooesnt connect"; drawn 4 cm apart under the pelt)
  const sj = await pg.evaluate(() => { const S = window.__clothpin, w = n => { const q = S.pieces.find(p => p.name === n); q.mesh.updateMatrixWorld(); const P = q.mesh.geometry.attributes.position.array, v = new THREE.Vector3(), W = new Float32Array(P.length);
      for (let i = 0; i < P.length; i += 3) { v.fromArray(P, i).applyMatrix4(q.mesh.matrixWorld); W[i] = v.x; W[i + 1] = v.y; W[i + 2] = v.z; } return { W, T: q.mesh.geometry.index.array, rep: q.fit && q.fit.report }; };
    const a = w("Strap_1"), b = w("Strap_2"), ea = FitCore.strapEnds(a.W, a.T, S.unit), eb = FitCore.strapEnds(b.W, b.T, S.unit); let m = Infinity, g = 0; for (const x of ea) for (const y of eb) { const d = Math.hypot(x.tip[0] - y.tip[0], x.tip[1] - y.tip[1], x.tip[2] - y.tip[2]); if (d < m) { m = d; g = (y.tip[0] - x.tip[0]) * x.t[0] + (y.tip[1] - x.tip[1]) * x.t[1] + (y.tip[2] - x.tip[2]) * x.t[2]; } }
    // (gap: how far the back piece's end is out beyond the front piece's end along the strap; below 0 they lie over each other)
    return { tips: 1000 * m / S.unit, gap: 1000 * g / S.unit, joined: a.rep && a.rep.joined }; });
  check("strap halves: Tobb's front and back strap pieces meet behind his shoulder (no gap along the strap, ends within 12 mm; break nojoin: a 40 mm gap)", sj.gap <= 1 && sj.tips <= 12 && !!sj.joined,
    "gap along the strap " + sj.gap.toFixed(1) + " mm (below 0: lying over each other), ends " + sj.tips.toFixed(1) + " mm apart; joined to " + (sj.joined || "nothing"));

  // 1c. Tobb's front strap is drawn narrower over the shoulder where the pelt covers it (29 mm across elsewhere, as the fit measures
  // it square to the strap): it is fitted at
  // its full width all along (Joel 2 Dec, his pins: "does not join")
  const fw = await pg.evaluate(() => { const q = window.__clothpin.pieces.find(p => p.name === "Strap_1"), r = q.fit && q.fit.report; return { w: r && r.widened, st: r && r.stretchP95, m: q.fit && q.fit.method }; });
  check("full width: Tobb's front strap, drawn thin under the pelt, is fitted as wide there as elsewhere (its narrow stretch spread to its full 27 mm or more, 10 stations or more; break nowiden: left as drawn)",
    !!fw.w && fw.w.to >= 27 && fw.w.stations >= 10 && fw.st <= 0.3, fw.w ? fw.w.stations + " stations widened from " + fw.w.from.toFixed(0) + " mm to " + fw.w.to.toFixed(0) + " mm; stretch " + (100 * fw.st).toFixed(0) + "% from the widened strap; " + fw.m : "not widened; " + fw.m);

  // 1b. the belt is worn over the made tunic and shows (it sat under it in the layer order and the cloth hid it), after the
  // tunic has been let move again
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setLive(S.pieces.find(q => q.garment)); A.wake(); });
  await pg.waitForFunction(() => !window.__clothpin.asleep, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForFunction(() => window.__clothpin.asleep, null, { timeout: 180000 }); await pg.waitForTimeout(800);
  await pg.waitForFunction(() => !window.__clothpin.garmentBusy, null, { timeout: 120000 });
  const bs = await pg.evaluate(() => { const S = window.__clothpin, gp = S.pieces.find(q => q.garment), F = window.__clothpinApi.bodyField(), g = gp.mesh.geometry;
    const RH = FitCore.rayHeights([{ X: new Float32Array(g.attributes.position.array), T: g.index.array }], S.unit), s = [0, 0, 0, 0], b = S.pieces.find(q => q.name === "Belt"), v = new THREE.Vector3();
    b.mesh.updateMatrixWorld(); const P = b.mesh.geometry.attributes.position.array; let under = 0, tot = 0;
    for (let i = 0; i < P.length; i += 9) { v.fromArray(P, i).applyMatrix4(b.mesh.matrixWorld); F.sample(v.x, v.y, v.z, s); const h = RH(v.x, v.y, v.z, [s[1], s[2], s[3]]); tot++; if (h !== null && h < -0.0005) under++; }
    return { under, tot, method: b.fit && b.fit.method }; });
  check("belt over the tunic: the belt shows on the made tunic once it has moved again (at most 5% of the belt under the cloth; break fitunder: 1,741 of 1,743 hidden)",
    bs.method === "ring fit" && bs.under <= 0.05 * bs.tot, bs.under + " of " + bs.tot + " belt points under the cloth; belt " + bs.method);

  // 2. tighten the tunic at the belt for 2 s, let it rest: the fitted pieces follow
  const pos = () => pg.evaluate(() => { const S = window.__clothpin, o = {}; for (const q of S.pieces) if (q.fit || q.garment) o[q.garment ? "garment" : q.name] = Array.from(q.mesh.geometry.attributes.position.array); return o; });
  const p0 = await pos(), undo0 = await pg.evaluate(() => window.__clothpin.undo.length);
  const tighten = async ms => { await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, gp = S.pieces.find(q => q.garment); A.pushUndo("Tighten " + gp.name); A.setLive(gp);
      const X = gp.mesh.geometry.attributes.position.array, belt = S.pieces.find(q => q.name === "Belt"), bb = new THREE.Box3().setFromObject(belt.mesh), yc = (bb.min.y + bb.max.y) / 2; let best = 0, by = Infinity;
      for (let i = 0; i < X.length; i += 3) { const d = Math.abs(X[i + 1] - yc) - X[i + 2] * 0.5; if (d < by) { by = d; best = i; } }
      A.wake(); S.hold = { kind: "tighten", piece: gp, point: new THREE.Vector3(X[best], X[best + 1], X[best + 2]), shift: false }; });
    await pg.waitForTimeout(ms); await pg.evaluate(() => { window.__clothpin.hold = null; window.__clothpinApi.wake(); });
    await pg.waitForFunction(() => window.__clothpin.asleep, null, { timeout: 180000 });
    await pg.waitForTimeout(800); await pg.waitForFunction(() => !window.__clothpin.garmentBusy, null, { timeout: 120000 }); };
  await tighten(600);
  const p1 = await pos(), mv = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return 1000 * m; };
  const r1 = await pg.evaluate(() => { const S = window.__clothpin; return { reps: S.lastFit.reports.map(r => r && (r.piece + ": " + r.method + (r.fellBack ? " (" + r.fellBack + ")" : ""))), toast: document.getElementById("toast").textContent, belt: S.pieces.find(q => q.name === "Belt").fit.report, undo: S.undo.length }; });
  if (process.env.DUMPT) fs.writeFileSync(process.env.DUMPT, JSON.stringify(await pg.evaluate(() => { const S = window.__clothpin, gp = S.pieces.find(q => q.garment), b = S.pieces.find(q => q.name === "Belt"); return { gx: Array.from(gp.mesh.geometry.attributes.position.array), gT: Array.from(gp.mesh.geometry.index.array), belt: gp.garment.belt, bP: Array.from(b.fit.src), bT: Array.from(b.mesh.geometry.index.array) }; })));
  if (process.env.VERBOSE) console.log("refit:", JSON.stringify(r1.reps), r1.toast);
  const moved = Object.fromEntries(Object.keys(p0).map(k => [k, mv(p0[k], p1[k])]));
  const asDrawn = (r1.reps || []).filter(x => / as drawn/.test(x || "")).map(x => x.split(":")[0]);
  check("follow: after the tunic is tightened and rests, the fitted pieces are fitted again onto it (they move with it); one that cannot fit the new shape stays where it was (break nofollow: none refit)",
    moved.garment > 5 && Math.max(...Object.keys(moved).filter(k => k !== "garment").map(k => moved[k])) > 1 && /followed/.test(r1.toast) && asDrawn.every(n => moved[n] < 0.5),
    Object.entries(moved).map(([k, v]) => k + " " + v.toFixed(1) + " mm").join(", ") + "; belt " + (r1.belt && r1.belt.method) + (r1.belt && r1.belt.fellBack ? " (" + r1.belt.fellBack + ")" : "") + ", inside " + (r1.belt && r1.belt.inside));
  // 3. one Ctrl+Z takes back the tightening and the refit together
  await pg.evaluate(() => window.__clothpinApi.undo()); await pg.waitForTimeout(300);
  const p2 = await pos();
  check("undo: one Ctrl+Z puts the tunic and every fitted piece back as they were before the tightening (no undo step of the refit's own)",
    r1.undo === undo0 + 1 && Object.keys(p0).filter(k => k !== "garment").every(k => mv(p0[k], p2[k]) < 0.5),
    "undo steps " + undo0 + " -> " + r1.undo + "; after Ctrl+Z belt " + mv(p0.Belt, p2.Belt).toFixed(2) + " mm, strap " + mv(p0.Strap_1, p2.Strap_1).toFixed(2) + " mm from before");
  // 4. after the undo nothing refits on its own (the restored shape is taken as it is)
  await pg.evaluate(() => window.__clothpinApi.wake()); await pg.waitForFunction(() => window.__clothpin.asleep, null, { timeout: 60000 }).catch(() => {}); await pg.waitForTimeout(800);
  const p3 = await pos();
  check("after the undo: the pieces stay where the undo put them", Object.keys(p0).filter(k => k !== "garment").every(k => mv(p2[k], p3[k]) < 0.5), "belt " + mv(p2.Belt, p3.Belt).toFixed(2) + " mm");
  // 5. taken in hard (the waist squeezed to 60% round the belt, more than a belt can close up): whatever cannot fit the new
  // shape keeps the fit it had, it does not jump back to where it was drawn
  const p4 = await pos();
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, gp = S.pieces.find(q => q.garment), belt = S.pieces.find(q => q.name === "Belt");
    A.pushUndo("Take in " + gp.name); const bb = new THREE.Box3().setFromObject(belt.mesh), c = bb.getCenter(new THREE.Vector3()), yc = c.y, band = 0.12 * S.unit;
    const sq = X => { for (let i = 0; i < X.length; i += 3) { const d = Math.abs(X[i + 1] - yc); if (d > band) continue; const f = 1 - 0.4 * (1 - d / band); X[i] = c.x + (X[i] - c.x) * f; X[i + 2] = c.z + (X[i + 2] - c.z) * f; } };
    sq(gp.mesh.geometry.attributes.position.array); gp.mesh.geometry.attributes.position.needsUpdate = true; if (gp.cloth) { sq(gp.cloth.x); gp.cloth.prev.set(gp.cloth.x); gp.cloth.v.fill(0); }
    A.followFit(); });
  await pg.waitForTimeout(800); await pg.waitForFunction(() => !window.__clothpin.garmentBusy, null, { timeout: 120000 });
  const p5 = await pos(), lf = await pg.evaluate(() => ({ f: window.__clothpin.lastFollow || null, reps: window.__clothpin.lastFit.reports.map(r => r && (r.piece + ": " + r.method)) }));
  const kept = (lf.f && lf.f.kept) || [];
  check("taken in hard: whatever cannot fit the new shape stays where it was fitted, nothing jumps back to where it was drawn (break keepfit: the belt jumps back)",
    kept.includes("Belt") && kept.every(n => mv(p4[n], p5[n]) < 0.5),
    "kept " + (kept.join(", ") || "none") + "; moved " + Object.keys(p4).filter(k => k !== "garment").map(k => k + " " + mv(p4[k], p5[k]).toFixed(1)).join(", ") + " mm; garment " + mv(p4.garment, p5.garment).toFixed(0) + " mm; " + lf.reps.join(", "));
  check("no errors on the page", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? fails + " follow checks FAIL" : "all follow checks pass");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
