// The climate outfit buttons in the page (Chromium, opened from disk), each on another figure: node test/outfit_page_checks.js
//   (ONLY=0,2 runs only those outfits; 6 to 8 are a profession's)   BREAK=<name> sets one of the page's flags, each must fail a check:
//   notrims (no fur, wraps, bands or sash ends are made)   trimbend (a trim takes the skin's weights, all on one bone, not its garment's)
//   endbend (a sash's end moves with the sash, not with the skirt it lies on)   trimwith (a trim stays when the garment it is sewn on is put away)
// 22 Dec 2026: one press puts the whole outfit on; what is sewn on a garment bends with it in every pose, and goes with it.
//   nojob (the profession picked is not worn)   nopaint (its painted hem is left off)
"use strict";
const path = require("path"), { chromium } = require("playwright"), DIR = path.join(__dirname, ".."), B = process.env.BREAK || "", FLAG = { notrims: "noTrims", trimbend: "noTrimBend", trimwith: "noTrimWith", endbend: "noEndBend", nojob: "noOutfitJob", nopaint: "noOutfitPaint" }[B]; if (B && !FLAG) throw new Error("no such break " + B);
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const MAN = { gender: 1, age: 0.55, muscle: 0.5, weight: 0.5, height: 0.45 }, HEAVY = { gender: 1, age: 0.6, muscle: 0.6, weight: 0.8, height: 0.6 }, WOMAN = { gender: 0.05, age: 0.6, muscle: 0.45, weight: 0.45, height: 0.45 };
// [outfit, figure, its pieces, what is sewn or wound on them]
const CASES = [["cold_forest", MAN, 4, ["Fur_hem", "Fur_cuffs", "Fur_hood_edge"]], ["mountain", WOMAN, 5, ["Leg_wraps"]], ["grassland", HEAVY, 4, ["Sash_end", "Cap_band"]], ["hot_dry", MAN, 3, []], ["hot_wet", MAN, 3, []], ["temperate", WOMAN, 2, []],
  ["temperate", MAN, 4, ["Apron_straps"], "crafter", "stone"], ["temperate", HEAVY, 3, ["Stole"], "keeper", "villager"], ["temperate", MAN, 3, ["Arm_guards"], "hunter", "stone"]], ONLY = (process.env.ONLY || "").split(",").filter(Boolean).map(Number);
(async () => {
  const t0 = Date.now(), errs = [], res = [], browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), todo = CASES.filter((c, i) => !ONLY.length || ONLY.includes(i));
  await Promise.all([0, 1].map(async () => { for (let c; (c = todo.shift());) { const [key, body, , , job, age] = c, pg = await (await browser.newContext({ viewport: { width: 700, height: 700 } })).newPage(); pg.on("pageerror", e => errs.push(key + ": " + e.message));
    await pg.goto("file://" + path.join(DIR, "index.html")); await pg.evaluate(f => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} const S = window.__clothpin; S.outfitQuick = S.quickAll = true; if (f) S[f] = true; }, FLAG); await pg.waitForTimeout(1200);
    await pg.evaluate(b => window.__clothpinApi.newBody(b, "figure"), body); await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 180000 });
    await pg.click("#clothe"); await pg.waitForTimeout(300); if (job) { await pg.selectOption("#outfitJob", job); await pg.selectOption("#outfitAge", age); } await pg.click("#outfit_" + key); await pg.waitForFunction(() => window.__clothpin.lastOutfit && !window.__clothpin.garmentBusy, null, { timeout: 900000, polling: 1000 });
    const r = await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, on = () => S.pieces.filter(q => q.trimOf && q.role !== "hidden").map(q => q.name), o = { made: S.lastOutfit.made, of: S.lastOutfit.of, trims: on(), pose: {}, shoes: S.pieces.filter(q => q.shoes && q.role !== "hidden").map(q => q.name).join() };
      if (S.outfitJob) { const w = GarmentCore.jobOutfit(S.lastOutfit.key, S.outfitJob, S.outfitAge, "man"), g = S.pieces.filter(q => q.garment && q.role !== "hidden"); o.worn = g.map(q => q.opts.pattern).join(); o.plan = w.map(l => l.pattern).join(); o.painted = g.filter(q => q.opts.border && /^#/.test(q.opts.ink)).length; o.paint = w.filter(l => l.paint).length; }
      // every point of a trim: the garment's point nearest it at rest, and how much further from it the pose takes it
      const near = new Map(); for (const nm of ["stride", "armsup", "elbow90", "crouch"]) { const v = A.showPose(nm); if (!v) { o.pose[nm] = null; continue; } const rg = v.rg, Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements); let worst = 0, name = "";
        for (const q of rg.parts) { if (!q.p.trimOf) continue; const g = rg.parts.find(x => x.p.name === (q.p.bendOn || q.p.trimOf)), X = RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), Y = RigCore.skin(g.rest, g.idx, g.w, Ms, g.k); let nn = near.get(q.p.name); if (!nn) { nn = []; for (let i = 0; i < q.rest.length; i += 9) { let b = 0, m = 1e9; for (let j = 0; j < g.rest.length; j += 3) { const d = (g.rest[j] - q.rest[i]) ** 2 + (g.rest[j + 1] - q.rest[i + 1]) ** 2 + (g.rest[j + 2] - q.rest[i + 2]) ** 2; if (d < m) { m = d; b = j; } } nn.push([i, b, Math.sqrt(m)]); } near.set(q.p.name, nn); }
          const ds = nn.map(([i, j, d]) => Math.hypot(X[i] - Y[j], X[i + 1] - Y[j + 1], X[i + 2] - Y[j + 2]) - d).sort((a, z) => a - z), d = 100 * ds[Math.floor(0.98 * (ds.length - 1))] / S.unit; if (d > worst) { worst = d; name = q.p.name; } }
        o.pose[nm] = [worst, name]; A.closePose(); }
      const t = S.pieces.find(q => q.trimOf); if (t) { const g = S.pieces.find(q => q.name === t.trimOf), mine = () => S.pieces.filter(q => q.trimOf === g.name && q.role !== "hidden").length; const n = mine(); A.setRole(g, "hidden"); const gone = mine(); A.setRole(g, "cloth"); o.with = [n, gone, mine()]; }
      return o; });
    res.push([c, r]); await pg.close(); } }));
  for (const [[climate, , n, trims, job, age], r] of res.sort((a, z) => CASES.indexOf(a[0]) - CASES.indexOf(z[0]))) { const key = climate + (job ? " " + job + ", " + age : "");
    if (job) { check(key + ": the profession picked is what is put on (break nojob)", r.worn === r.plan, r.worn); if (r.paint) check(key + ": and its people's colour is painted on it (break nopaint)", r.painted === r.paint, r.painted + " of " + r.paint); }
    check(key + ": one press puts on every garment of the outfit", r.made === r.of && r.of === n, r.made + " of " + r.of);
    check(key + ": and all that is sewn or wound on them (break notrims)", trims.slice().sort().join() === r.trims.slice().sort().join(), r.trims.join(", ") || "none");
    { const want = { cold_forest: "Hide_boots,Fur_boot_tops", mountain: "Hide_boots", hot_dry: "Sandals", hot_wet: "Sandals" }[climate] || "Hide_shoes"; check(key + ": and the shoes for the climate (break notrims)", r.shoes === want, r.shoes || "none"); }
    if (!trims.length) continue;
    for (const nm in r.pose) check(key + ", " + nm + ": what is sewn on stays on its garment, within 1.5 cm of where it lay (98% of its points; break trimbend)", !!r.pose[nm] && r.pose[nm][0] < 1.5 && r.trims.length > 0, r.pose[nm] ? r.pose[nm][0].toFixed(1) + " cm " + r.pose[nm][1] : "no pose");
    check(key + ": a garment put away takes them with it, and brings them back (break trimwith)", !!r.with && r.with[0] > 0 && r.with[1] === 0 && r.with[2] === r.with[0], JSON.stringify(r.with)); }
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | ")); console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s"); console.log(fails ? fails + " outfit page check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all outfit page checks pass"); await browser.close(); process.exit(fails ? 1 : 0);
})();
