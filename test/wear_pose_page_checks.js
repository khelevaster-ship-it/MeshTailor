// The wear pose (Fable's plan for poses, 4 Dec; Hesk's robe failed the stride with 348 points in his body): a sleeved garment
// from a pattern is hung on the body with its arms down, carried back to rest through its own bone weights, its last points in
// the body pushed out pose by pose; the knee-fold rule (Joel 5 Dec, every garment) rules out poses that fold a knee past 60
// degrees where cloth hangs free behind it. On a generated elder, in Chromium from disk, Clothe makes the long robe.
//   node test/wear_pose_page_checks.js   BREAK=<name>: each must fail.
//   wearpose: hung with the arms out, as before     carryback: the points left where they were hung, not carried back
//   regionweights: weights by plain nearest skin    capweights: the body panel over the shoulder cap held on the chest
//   carrycrumple: creases under the arm left        poseclear: nothing pushed out after the wear pose
//   wearrig: the rig takes fresh weights, not the ones it was carried back with
//   ruleout: the knee-fold rule off                 ruleextras: the export does not name the poses ruled out
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  wearpose: ["garment_core.js", 'const W = inp.wear && m.sleeve && BRK !== "wearpose" ? inp.wear : null;', "const W = null;"],
  carryback: ["garment_core.js", 'if (BRK === "carryback") { out.set(x); return out; }', "if (true) { out.set(x); return out; }"],
  regionweights: ["garment_core.js", 'BRK === "regionweights"', "true", true],
  capweights: ["garment_core.js", 'if (W.capY !== undefined && BRK !== "capweights")', "if (false)"],
  carrycrumple: ["garment_core.js", 'if (BRK !== "carrycrumple") wear.crumple', "if (false) wear.crumple"],
  poseclear: ["app.js", "if (p.wearRig && !S.noPoseClear) p.garment.poseClear", "if (false) p.garment.poseClear"],
  wearrig: ["app.js", "&& !S.noWearRig) { wt = { idx: p.wearRig.idx", "&& false) { wt = { idx: p.wearRig.idx"],
  ruleout: ["app.js", "const ro = S.noRuleOut ? null : RigCore.ruledOut(name, kr.standoff(q), S.unit);", "const ro = null;"],
  ruleextras: ["app.js", "if (exact && !S.noRuleOut) {", "if (false) {"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-wear-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches");
    fs.writeFileSync(f, br[3] ? s.split(br[1]).join(br[2]) : s.replace(br[1], br[2])); }
  // (a plain check of the rule itself: stride's knees (22 and 14 degrees) are never ruled out, a crouch is only with free cloth)
  const R = require(path.join(tmp, "rig_core.js"));
  check("the knee rule: crouch folds the knee past 60 degrees and stride does not; tight cloth (1 cm off) never rules a pose out",
    R.kneeFold("crouch").L > 60 && R.kneeFold("stride").L < 30 && !R.ruledOut("stride", { L: 0.1, R: 0.1 }, 1) && !R.ruledOut("crouch", { L: 0.01, R: 0.01 }, 1) && !!R.ruledOut("crouch", { L: 0.05, R: 0.05 }, 1),
    "crouch " + R.kneeFold("crouch").L.toFixed(0) + ", stride " + R.kneeFold("stride").L.toFixed(0));
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500); await pg.evaluate(() => window.__clothpinApi.newBody(BodyCore.randomValues("elder", 5), "elder"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 });
  const start = pg.evaluate(() => window.__clothpinApi.clothe("robe").then(r => !!r, e => "ERR " + e.message)); let fin = null; start.then(v => { fin = v; });
  for (let k = 0; k < 1800 && fin === null; k++) { await pg.waitForTimeout(1000); await pg.evaluate(() => { for (const id of ["kindOk", "gTypeOk", "typeOk"]) { const b = document.getElementById(id); if (b && b.offsetParent) b.click(); } }); }
  const r = await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, g = S.pieces.find(q => q.garment); if (!g) return null; const u = S.unit;
    const out = { wearRig: !!g.wearRig, wear: g.garment.wear || null, clear: g.garment.poseClear || null, cross: g.garment.report.cross, inside: g.garment.report.inside, u, poses: {}, ruled: {} };
    for (const nm of ["a", "t", "armsup", "crouch", "stride"]) { const v = A.showPose(nm); const c = v && v.counts.find(z => z.name === g.name); out.poses[nm] = c ? c.inside : null; out.ruled[nm] = c ? c.ruledOut : null; }
    A.closePose(); const rg = A.riggedGroup(true, null, true), part = rg && rg.parts.find(q => q.p === g); out.extras = part ? part.mesh.userData.ruledOutPoses || null : null;
    return out; });
  if (!r) check("a long robe was made", false, String(fin));
  else {
    const w = r.wear || {};
    check("made in the wear pose and carried back: skinned to the wear pose again it lands where it was hung (within 0.1 mm; breaks wearpose, carryback)", r.wearRig && w.carryErr !== undefined && w.carryErr < 0.0001 * r.u, "carried back " + r.wearRig + ", off by " + (w.carryErr * 1000).toFixed(3) + " mm");
    check("each sleeve hangs on its own arm (under 1% of its points 8 cm past the armhole mostly on another bone; break regionweights)", r.wearRig && w.sleevePts > 100 && w.sleeveOff <= 0.01 * w.sleevePts, w.sleeveOff + " of " + w.sleevePts);
    check("the body panel over the shoulder takes the arm's cap with it (before any pushing out: T pose 10 or fewer, arms up 30 or fewer; break capweights)", r.clear && r.clear.before.t <= 10 && r.clear.before.armsup <= 30, JSON.stringify(r.clear && r.clear.before));
    check("no creases folded through after carrying back (5 or fewer; break carrycrumple), nothing in the body at rest", r.cross <= 5 && r.inside === 0, "folded through " + r.cross + ", inside " + r.inside);
    check("the poses: nothing of the robe in the body in the A pose, T pose and stride, arms up 4 or fewer (breaks wearpose, poseclear, wearrig)", r.poses.a === 0 && r.poses.t === 0 && r.poses.stride === 0 && r.poses.armsup <= 4, JSON.stringify(r.poses));
    check("crouch is ruled out for the robe by the knee rule, with its reason, and nothing above the hips goes in; the other poses are not ruled out (break ruleout)", !!r.ruled.crouch && /knee/.test(r.ruled.crouch) && r.poses.crouch === 0 && !r.ruled.stride && !r.ruled.a && !r.ruled.t && !r.ruled.armsup, (r.ruled.crouch || "not ruled out") + "; above the hips " + r.poses.crouch);
    check("the rigged export names the poses it rules out (ruledOutPoses: crouch; break ruleextras)", !!(r.extras && r.extras.crouch) && !r.extras.stride, JSON.stringify(r.extras));
  }
  check("no page errors", !errs.length, errs.slice(0, 2).join(" | "));
  await browser.close(); console.log((fails ? fails + " wear pose check(s) FAILED" : "all wear pose checks pass") + (B ? " (BREAK=" + B + ")" : "") + ", " + Math.round((Date.now() - t0) / 1000) + " s");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
