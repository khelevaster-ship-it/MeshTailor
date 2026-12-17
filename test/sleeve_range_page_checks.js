// Sleeves through the arm's range (Chromium, opened from disk): node test/sleeve_range_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   wristcuff (the sleeve keeps the pattern's length: the cuff past the wrist, the hand inside the sleeve)
//   noinpaint (the sleeve's weights copied from the nearest skin everywhere: its underside on the trunk)
//   cloth4 (the cloth keeps four weights a point, the skin under it eight: the sleeve loses the twist and shoulder helper bones)
// Joel 16 Dec 2026: "those sleeves are so far off ... thumb is through cloth, arm looks broken at some angles". The sleeve plan
// (doc "Sleeves: how studios do it, and our fix plan", Joel: "the plan reads as sound to me"): sleeves end at the wrist (his card)
// and keep the skin's eight weights a point, checked through the arm poses studios check: elbow bent square and far,
// reaching forward, across the chest, arms down, T and arms up. A generated elder in Clothe's long robe, nothing else worn.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "", SHOTS = process.env.SHOTS || "";
const BREAKS = {
  wristcuff: ["garment_core.js", 'if (!m.sleeve || BRK === "wristcuff") return m;', "return m;"],
  noinpaint: ["app.js", "!S.noInpaint ? { keep: belowHips } : null", "false ? { keep: belowHips } : null"],
  cloth4: ["app.js", "!S.noCloth8 && (body.rig.k || 4) === 8 ? 8 : 4", "false ? 8 : 4"],
};
const POSES = ["elbow90", "elbow130", "reach", "across", "armsdown", "t", "armsup"];
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-sleeve-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 800, height: 800 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500);
  if (process.env.FLAGS) await pg.evaluate(f => Object.assign(window.__clothpin, f), JSON.parse(process.env.FLAGS));
  await pg.evaluate(() => window.__clothpinApi.newBody({ gender: 1, age: 0.85, muscle: 0.35, weight: 0.5, height: 0.5 }, "elder"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 180000 });
  await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#clotheRobe");
  await pg.waitForFunction(() => window.__clothpin.pieces.find(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 900000, polling: 1000 });
  const r = await pg.evaluate((POSES) => {
    const S = window.__clothpin, A = window.__clothpinApi, g = S.pieces.find(q => q.garment), out = { poses: {} };
    out.sleeveEnd = g.garment.report && g.garment.report.sleeveEnd;
    const rg0 = A.riggedGroup(true), map0 = A.boneRoles(rg0.body.rig.skel).map, ch = RigCore.limbChains(rg0.heads, map0), q0 = rg0.parts.find(x => x.p === g), bp0 = rg0.parts.find(x => x.p === rg0.body);
    const sl = RigCore.armParts(q0.rest, q0.T, ch).side, skSide = RigCore.armParts(bp0.rest, null, ch).side, nSl = sl.reduce((a, v) => a + (v ? 1 : 0), 0);
    // the hands' skin edges (the last 30% of each arm's reach) at rest: how many of them sit inside the sleeve's tube
    const E = GarmentCore.handEdges(GarmentCore.bodyLandmarks(S.field, S.unit, S.field.P), bp0.rest, rg0.bodyT);
    out.how = q0.how; out.sleevePts = nSl;
    const P3 = (X, i) => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]];
    const st = (p, qq, a, b, c) => { const e1 = [0,1,2].map(k => b[k]-a[k]), e2 = [0,1,2].map(k => c[k]-a[k]), d = [0,1,2].map(k => qq[k]-p[k]), h = [d[1]*e2[2]-d[2]*e2[1], d[2]*e2[0]-d[0]*e2[2], d[0]*e2[1]-d[1]*e2[0]], AA = e1[0]*h[0]+e1[1]*h[1]+e1[2]*h[2]; if (Math.abs(AA) < 1e-14) return false; const f = 1/AA, s = [0,1,2].map(k => p[k]-a[k]), uu = f*(s[0]*h[0]+s[1]*h[1]+s[2]*h[2]); if (uu < 0 || uu > 1) return false; const q2 = [s[1]*e1[2]-s[2]*e1[1], s[2]*e1[0]-s[0]*e1[2], s[0]*e1[1]-s[1]*e1[0]], vv = f*(d[0]*q2[0]+d[1]*q2[1]+d[2]*q2[2]); if (vv < 0 || uu+vv > 1) return false; const t = f*(e2[0]*q2[0]+e2[1]*q2[1]+e2[2]*q2[2]); return t > 0 && t < 1; };
    for (const nm of POSES) { const v = A.showPose(nm), rg = v.rg, Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements);
      const q = rg.parts.find(x => x.p === g), X = RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), bp = rg.parts.find(x => x.p === rg.body), BP = RigCore.skin(bp.rest, bp.idx, bp.w, Ms, bp.k), T = q.T;
      // hand edges through a face of the cloth
      const lo = [1e9,1e9,1e9], hi = [-1e9,-1e9,-1e9]; for (const e of E) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], BP[e*3+c]); hi[c] = Math.max(hi[c], BP[e*3+c]); }
      const near = []; for (let t = 0; t < T.length; t += 3) { if (!sl[T[t]] || !sl[T[t + 1]] || !sl[T[t + 2]]) continue; let o = true; for (let c = 0; c < 3 && o; c++) { const a = X[T[t]*3+c], b = X[T[t+1]*3+c], d = X[T[t+2]*3+c]; if (Math.max(a,b,d) < lo[c] - 0.01 || Math.min(a,b,d) > hi[c] + 0.01) o = false; } if (o) near.push(t); }
      let thr = 0; for (let e = 0; e < E.length; e += 2) { const p = P3(BP, E[e]), qq = P3(BP, E[e+1]); for (const t of near) if (st(p, qq, P3(X, T[t]), P3(X, T[t+1]), P3(X, T[t+2]))) { thr++; break; } }
      // the sleeve's points inside the body (the arm through the sleeve), its edges pulled past 2x and squashed under 0.4x
      const surfP = RigCore.surface(BP, rg.bodyT), ins = RigCore.insidePoints(BP, rg.bodyT, X, 0.002 * S.unit, surfP); let inSl = 0, inArm = 0; for (const i of ins) if (sl[i]) { inSl++; const h = RigCore.nearest(surfP, X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); if (h && skSide[rg.bodyT[h.t * 3]]) inArm++; }
      let over = 0, under = 0, n = 0; const R = q.rest; for (let t = 0; t < T.length; t += 3) for (const [a, b] of [[T[t], T[t+1]], [T[t+1], T[t+2]], [T[t], T[t+2]]]) { if (!sl[a] || !sl[b]) continue; const l0 = Math.hypot(R[a*3]-R[b*3], R[a*3+1]-R[b*3+1], R[a*3+2]-R[b*3+2]); if (l0 < 0.003 * S.unit) continue; n++; const rr = Math.hypot(X[a*3]-X[b*3], X[a*3+1]-X[b*3+1], X[a*3+2]-X[b*3+2]) / l0; if (rr > 2) over++; if (rr < 0.4) under++; }
      out.poses[nm] = { hand: thr, inSleeve: inSl, inArm, inAll: ins.length, over: over / n, under: under / n, edges: n }; A.closePose(); }
    out.handEdges = E.length / 2; return out; }, POSES);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.evaluate(() => { const h = document.getElementById("helpHead"); if (h && h.getAttribute("aria-expanded") === "true") h.click(); });
    for (const nm of POSES) for (const az of [0.6, 2.4]) { await pg.evaluate(([nm, az]) => { const S = window.__clothpin, A = window.__clothpinApi; A.showPose(nm); S.orbit.az = az; S.orbit.el = 0.1; A.zoomAt(400, 300, 2.2); }, [nm, az]); await pg.mouse.move(1, 1); await pg.waitForTimeout(150); await pg.locator("#stage").screenshot({ path: `${SHOTS}/${nm}_${az}.jpg`, type: "jpeg", quality: 85 }); } }
  console.log(JSON.stringify(r));
  const P = r.poses, pc = v => (100 * v).toFixed(1) + "%", list = f => POSES.map(n => n + " " + f(P[n])).join(", ");
  check("wrist: the sleeve ends at the wrist (Joel's card, 16 Dec): its cuff at the arm's narrowest round, not past it (break wristcuff)", !!r.sleeveEnd && r.sleeveEnd.now <= r.sleeveEnd.wrist + 0.005, JSON.stringify(r.sleeveEnd));
  check("hands: no hand or thumb edge goes through a sleeve in any arm pose (break wristcuff)", POSES.every(n => P[n].hand === 0), list(p => p.hand));
  // (with the upper arm hanging at the side there is no room between arm and trunk: the sleeve's inner wall is pressed between
  // them, as on a real robe where it bunches; reported, and hidden once the body under the clothes is hidden (plan stage 3))
  const AWAY = ["reach", "t", "armsup"];
  check("arm: with the arm away from the trunk (reach, T, arms up) no sleeve point is inside the body (break noinpaint)", AWAY.every(n => P[n].inSleeve === 0), list(p => p.inSleeve + " (on the arm " + p.inArm + ")"));
  check("shape: the sleeve keeps its shape at the elbow and shoulder: sleeve edges past 2x or under 0.4x their length, 3% or fewer in each pose (break cloth4)", POSES.every(n => P[n].over <= 0.03 && P[n].under <= 0.03), list(p => pc(p.over) + "/" + pc(p.under)));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log("weights: " + r.how + "; sleeve points " + r.sleevePts + " (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
  await browser.close(); process.exit(fails ? 1 : 0);
})();
