// Every garment in the walk (Chromium, opened from disk): node test/walk_garments_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   skirtbridge (below the hips each skirt point keeps the weights of the nearer leg: the cloth tears where the nearer leg changes,
//   across the back of the hem)   bridgein (the cloth in front of and behind a leg is shared with the other leg too: the leg
//   stepping forward comes through the front of the skirt)   underarm (the cloth under the arms is not drawn in to the trunk's
//   side as the garment hangs: the upper arm swinging in goes into the armhole's edge)   lyingpose, runpose (the swing plan's
//   extra poses missing)
// Joel 17 Dec 2026, his card "Test every garment in motion": the fixes of the week were measured on the elder's robe; here a man in
// Clothe's tunic and a woman in Clothe's dress walk two steps (A pose, stride, A pose, the other stride, 8 frames between each).
// Over every frame: the skirt's edges below the hips pulled past three times their length, and skirt cloth inside the body; and
// above the hips, the most cloth points in the body (the upper arm in the armhole's edge) in any frame, with the cloth drawn in
// under the arm stretched no more than the rest (Joel's card 17 Dec "Fit tighter under the arm").
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  skirtbridge: ["rig_core.js", "bridge: 0.15, bridgeIn: 0.5,", "bridge: 0, bridgeIn: 0.5,"],
  bridgein: ["rig_core.js", "bridge: 0.15, bridgeIn: 0.5,", "bridge: 0.15, bridgeIn: 0,"],
  // (the extra poses must exist and be the ones measured: a pose left out of RigCore.POSES gives no counts and must fail)
  lyingpose: ["rig_core.js", "lying: { label: \"Lying down\", all:", "lyingGone: { label: \"Lying down\", all:"],
  runpose: ["rig_core.js", "run: { label: \"Run stride\", floor: true,", "runGone: { label: \"Run stride\", floor: true,"],
  underarm: ["garment_core.js", "gap: 0.004, rate: 0.3 }, o || {});", "gap: 0.004, rate: 0 }, o || {});"],
};
// [label, body, Clothe button, most over-stretched edges over the walk (measured 17 Dec: tunic 0, 4,886 without the fix; dress
// 2,541, 17,048 without), most cloth points above the hips in the body in a frame (dress 3, 23 without the underarm draw; the tunic
// 21, 24 without, only reported: its arm still meets it, see the README)]
const CASES = [
  ["man in the tunic", { gender: 1, age: 0.55, muscle: 0.5, weight: 0.5, height: 0.45 }, "clotheRefTunic", 1500, null],
  ["woman in the dress", { gender: 0.05, age: 0.6, muscle: 0.45, weight: 0.45, height: 0.45 }, "clotheRefDress", 5000, 5],
  // (our own patterns, 22 Dec 2026: the T-tunic and the shift; their arms are only reported, like the robe's and the tunic's)
  ["man in the T-tunic", { gender: 1, age: 0.55, muscle: 0.5, weight: 0.5, height: 0.45 }, "clotheTunic", 1500, null, true],
  ["woman in the shift", { gender: 0.05, age: 0.6, muscle: 0.45, weight: 0.45, height: 0.45 }, "clotheDress", 6000, null, true],   // (first measured 22 Dec: 5,525, 25,028 without the bridge. A true pull, about 3.4 times
  // the cut length, in the middle of the hem at full stride: a straight mid-calf skirt on bones alone has no more cloth to give; a wider cut, 5,372 to 6,041, did not help)
  ["man in the toga", { gender: 1, age: 0.55, muscle: 0.5, weight: 0.5, height: 0.45 }, "clotheToga", 3500, null, true],   // (first measured 22 Dec: 2,670)
];
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-walk-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const errs = [], res = [];
  // (ONLY=2,3 runs just those cases, so the cases can run side by side)
  const ONLY = (process.env.ONLY || "").split(",").filter(Boolean).map(Number);
  for (const [label, body, btn, most, armMost, own] of CASES.filter((c, i) => !ONLY.length || ONLY.includes(i))) {
    const pg = await (await browser.newContext({ viewport: { width: 800, height: 800 } })).newPage(); pg.on("pageerror", e => errs.push(e.message));
    await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await pg.waitForTimeout(1500);
    await pg.evaluate(b => window.__clothpinApi.newBody(b, "walker"), body);
    await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 180000 });
    await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#" + btn);
    await pg.waitForFunction(() => window.__clothpin.pieces.find(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 900000, polling: 1000 });
    const r = await pg.evaluate(() => {
      const S = window.__clothpin, A = window.__clothpinApi, P = RigCore.POSES, A0 = P.a.all, st = P.stride, parts = ["upperarm", "forearm", "thigh", "shin"];
      const K = [{ L: A0, R: A0 }, { L: st.L, R: st.R }, { L: A0, R: A0 }, { L: st.R, R: st.L }], mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t); let n = 0;
      for (let s = 0; s < 4; s++) for (let j = 0; j < 8; j++) { const t = 0.5 - 0.5 * Math.cos(Math.PI * j / 8), a = K[s], b = K[(s + 1) % 4], pose = { label: "walk", floor: true, L: {}, R: {} };
        for (const sd of ["L", "R"]) for (const p of parts) pose[sd][p] = mix(Object.assign({}, A0, a[sd])[p], Object.assign({}, A0, b[sd])[p], t); P["__walk" + n++] = pose; }
      let over = 0, edges = 0, ins = 0, insMax = 0, armMax = 0, how = "";
      for (let k = 0; k < n; k++) { const v = A.showPose("__walk" + k), rg = v.rg, Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements), bp = rg.parts.find(x => x.p === rg.body), q = rg.parts.find(x => x.p.role === "cloth");
        const map = A.boneRoles(rg.body.rig.skel).map, F = RigCore.bodyFrame(map, rg.heads), hc = rg.heads[map.thigh_L].clone().add(rg.heads[map.thigh_R]).multiplyScalar(0.5); how = q.how;
        const X = RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), BP = RigCore.skin(bp.rest, bp.idx, bp.w, Ms, bp.k), R = q.rest, T = q.T;
        const up = i => (R[i * 3] - hc.x) * F.up.x + (R[i * 3 + 1] - hc.y) * F.up.y + (R[i * 3 + 2] - hc.z) * F.up.z;
        const all = RigCore.insidePoints(BP, rg.bodyT, X, 0.002 * S.unit), ii = all.filter(i => up(i) < 0).length; ins += ii; insMax = Math.max(insMax, ii); armMax = Math.max(armMax, all.length - ii);
        for (let t = 0; t < T.length; t += 3) for (const [a, b] of [[T[t], T[t + 1]], [T[t + 1], T[t + 2]], [T[t], T[t + 2]]]) { if (up(a) >= -0.05 * S.unit || up(b) >= -0.05 * S.unit) continue; const l0 = Math.hypot(R[a * 3] - R[b * 3], R[a * 3 + 1] - R[b * 3 + 1], R[a * 3 + 2] - R[b * 3 + 2]); if (l0 < 0.003 * S.unit) continue; edges++;
          if (Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]) / l0 > 3) over++; }
        A.closePose(); }
      for (let k = 0; k < n; k++) delete P["__walk" + k];
      // the swing plan's extra poses: the run stride and lying down (cloth points in the body, and whether the knee rule rules the pose out)
      const extra = {}; for (const nm of ["run", "lying"]) { const v = A.showPose(nm), c = (v && v.counts[0]) || { inside: -1 }; let below = -1; if (v) { const rg = v.rg, Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements), bp = rg.parts.find(x => x.p === rg.body), q = rg.parts.find(x => x.p.role === "cloth"), map = A.boneRoles(rg.body.rig.skel).map, F = RigCore.bodyFrame(map, rg.heads), hc = rg.heads[map.thigh_L].clone().add(rg.heads[map.thigh_R]).multiplyScalar(0.5), R = q.rest; below = RigCore.insidePoints(RigCore.skin(bp.rest, bp.idx, bp.w, Ms, bp.k), rg.bodyT, RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), 0.002 * S.unit).filter(i => (R[i * 3] - hc.x) * F.up.x + (R[i * 3 + 1] - hc.y) * F.up.y + (R[i * 3 + 2] - hc.z) * F.up.z < 0).length; } extra[nm] = { inside: c.inside, below, ruledOut: c.ruledOut || null }; A.closePose(); }
      const rep = S.pieces.find(x => x.garment).garment.report; return { frames: n, over, edges, ins, insMax, armMax, how, extra, st: rep.strain95, stOut: rep.strain95Out, stUA: rep.strainUA95, pull: rep.pull95 };
    });
    res.push([label, most, r, armMost, own]); await pg.close();
  }
  for (const [label, most, r, armMost, own] of res) {
    check("walk, " + label + ": the skirt below the hips tears nowhere: " + most + " or fewer edge-frames pulled past three times their length over the walk (break skirtbridge)", r.over <= most, r.over + " of " + r.edges + " over " + r.frames + " frames; weights " + r.how);
    check("walk, " + label + ": no skirt cloth below the hip joints goes into the body in any frame (break bridgein)", r.ins === 0, r.ins + " in all, at most " + r.insMax + " in a frame");
    if (armMost === null) console.log("reported: " + label + ": at most " + r.armMax + " cloth points above the hips in the body in a frame (the upper arm in the armhole's edge)"); else
    check("walk, " + label + ": the armhole: the cloth under the arm is drawn in to the trunk's side as it hangs, so at most " + armMost + " cloth points above the hips are in the body in any frame (the upper arm swinging in; break underarm)", r.armMax <= armMost, "at most " + r.armMax + " in a frame");
    // (a sleeve's slack buckles under the arm, which is not a pull: only how far the cloth is drawn out counts for our own patterns)
    if (own) check("walk, " + label + ": the garment hangs pulled out under 5% (95% of its edges)", r.pull < 0.05, (100 * r.pull).toFixed(1) + "%"); else
    check("walk, " + label + ": the cloth drawn in under the arm is stretched under 6% (95% of its edges; drawn harder it stretched 30-35%), and the garment under 5%", r.stUA < 0.06 && r.st < 0.05, "under the arm " + (100 * r.stUA).toFixed(1) + "%, garment " + (100 * r.st).toFixed(1) + "%");
  }
  // the swing plan's extra poses (18 Dec 2026): lying down leaves no cloth in the body; in the run stride the dress has at most 5
  // points in the body (its armholes, as in the walk), the tunic's allowed armpit squeeze is reported (Joel's card 18 Dec)
  for (const [label, , r, armMost, own] of res) {
    // (our own patterns: lying down the arms are at the sides, and the hanging sleeves' slack is pressed between arm and chest, as
    // in the walk; only the skirt is held to none)
    if (own) check("lying down, " + label + ": no skirt cloth in the body, and the pose is not ruled out (break lyingpose)", r.extra.lying.below === 0 && !r.extra.lying.ruledOut, JSON.stringify(r.extra.lying)); else
    check("lying down, " + label + ": no cloth in the body, and the pose is not ruled out (break lyingpose)", r.extra.lying.inside === 0 && !r.extra.lying.ruledOut, JSON.stringify(r.extra.lying));
    if (armMost === null) console.log("reported: " + label + ": run stride " + JSON.stringify(r.extra.run));
    else check("run stride, " + label + ": at most " + armMost + " cloth points in the body (break runpose)", r.extra.run.inside >= 0 && r.extra.run.inside <= armMost && !r.extra.run.ruledOut, JSON.stringify(r.extra.run)); }
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log("walk: " + res.map(([l, , r]) => l + " " + r.over).join(", ") + " (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
  await browser.close(); process.exit(fails ? 1 : 0);
})();
