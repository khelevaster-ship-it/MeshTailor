// A long robe in poses (Chromium, opened from disk): node test/robe_pose_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   noinpaint (the robe's weights copied from the nearest skin everywhere: a bell sleeve's underside takes the trunk's weights and
//   tears into wings as the arms rise)   fillskirt (the fill reaches below the hips too: the skirt is changed)
//   nocache (the filled weights are worked out again at every pose)   ruleout (the knee-fold rule does nothing)
// Joel 16 Dec 2026: "lets just focus on getting clothes great". A generated elder in Clothe's long robe (the pattern index), nothing
// else worn. The robe is made at rest and never moved: only its weights (which bones each point follows) are set.
// - Sleeves: copied only where the cloth lies on the skin (within 3% of the body's size, facing the same way), the rest filled
//   smoothly over the cloth (weight inpainting), so the sleeve follows its own arm in T and arms up.
// - Below the hip joints the copied-and-filled weights stay copied from the skin; then the swing bones take the skirt's free cloth
//   (cloth plan stage 6, 16-17 Dec 2026): cloth off the legs and not in front of or behind one hangs on the skirt's chains (the
//   game springs them from the file's extras; their settle in a pose is off by default, it measured no gain). The fitted, wrist-
//   length sleeves stay on the arm. Breaks swingweights, legfollow, minshare, swingexport, handoffv1 (a chain's joints left out),
//   sidecar (no dressed.swing.json).
// - The knee-fold rule (Joel 5 Dec, every garment): the robe hangs free behind the knee, so the crouch is ruled out and says why.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  noinpaint: ["app.js", "!S.noInpaint ? { keep: belowHips } : null", "false ? { keep: belowHips } : null"],
  fillskirt: ["app.js", "!S.noInpaint ? { keep: belowHips } : null", "!S.noInpaint ? { keep: null } : null"],
  nocache: ["app.js", "if (ck && p.wtCache && p.wtCache.key === ck)", "if (false)"],
  ruleout: ["app.js", "const ro = S.noRuleOut ? null : RigCore.ruledOut(name, kr.standoff(q), S.unit);", "const ro = null;"],
  swingweights: ["app.js", "if (swRig && inpaint && !S.noSwingWeights) {", "if (false) {"],
  legfollow: ["rig_core.js", "lg = Math.min(lg, sm((lat - c.r) / (o.legSide * u)));", "lg = lg;"],
  minshare: ["rig_core.js", "share[i] = sm((share[i] - o.minShare) / o.minShare) * share[i];", "share[i] = share[i];"],
  swingexport: ["app.js", "if (exact && swRig && !S.noSwingExport)", "if (false)"],
  handoffv1: ["rig_core.js", "joints: c.ids.map((_, k) => ({ radius: both(rad),", "noJoints: c.ids.map((_, k) => ({ radius: both(rad),"],
  sidecar: ["app.js", "if (sw && !S.noSwingSidecar)", "if (false)"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-robe-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), pg = await (await browser.newContext({ viewport: { width: 900, height: 900 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.waitForTimeout(1500);
  await pg.evaluate(() => window.__clothpinApi.newBody({ gender: 1, age: 0.85, muscle: 0.35, weight: 0.5, height: 0.5 }, "elder"));
  await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 120000 });
  await pg.click("#clothe"); await pg.waitForTimeout(300); await pg.click("#clotheRobe");
  await pg.waitForFunction(() => window.__clothpin.pieces.find(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 600000, polling: 1000 });
  const r = await pg.evaluate(() => {
    const S = window.__clothpin, A = window.__clothpinApi, out = {}, g = S.pieces.find(q => q.garment);
    // the sleeves: edges of the robe out past the shoulders (beyond the upper arms' heads, sideways), stretched against rest
    const sleeve = (name) => { const t1 = performance.now(), v = A.showPose(name), secs = (performance.now() - t1) / 1000, rg = v.rg, map = A.boneRoles(rg.body.rig.skel).map;
      const F = RigCore.bodyFrame(map, rg.heads), hL = rg.heads[map.upperarm_L], hR = rg.heads[map.upperarm_R], mid = hL.clone().add(hR).multiplyScalar(0.5), half = hL.distanceTo(hR) / 2;
      const Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements), q = rg.parts.find(x => x.p === g), X = RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), P = q.rest, T = q.T;
      const out = (i) => Math.abs((P[i * 3] - mid.x) * F.side.x + (P[i * 3 + 1] - mid.y) * F.side.y + (P[i * 3 + 2] - mid.z) * F.side.z) > half;
      let n = 0, over = 0; for (let t = 0; t < T.length; t += 3) for (const [a, b] of [[T[t], T[t + 1]], [T[t + 1], T[t + 2]], [T[t], T[t + 2]]]) { if (!out(a) || !out(b)) continue;
        const l0 = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (l0 < 0.003 * S.unit) continue; n++;
        if (Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]) / l0 > 3) over++; }
      return { share: over / n, over, n, secs, how: q.how, counts: v.counts }; };
    out.t = sleeve("t"); out.armsup = sleeve("armsup"); out.crouch = sleeve("crouch"); out.stride = sleeve("stride"); A.closePose();
    // below the hip joints: the weights as the plain copy would give them
    S.noSwingWeights = true; const rg = A.riggedGroup(true), q = rg.parts.find(x => x.p === g), map = A.boneRoles(rg.body.rig.skel).map, F = RigCore.bodyFrame(map, rg.heads), hj = rg.heads[map.thigh_L].clone().add(rg.heads[map.thigh_R]).multiplyScalar(0.5);
    const bp = rg.parts.find(x => x.p === rg.body), plain = RigCore.transferWeights({ P: rg.bodyRest, T: rg.bodyT, idx: bp.idx, w: bp.w, k: bp.k }, q.rest, q.T, { smooth: 6, k: q.k || 4 });
    let below = 0, diff = 0; for (let i = 0; i < q.rest.length / 3; i++) { if ((q.rest[i * 3] - hj.x) * F.up.x + (q.rest[i * 3 + 1] - hj.y) * F.up.y + (q.rest[i * 3 + 2] - hj.z) * F.up.z >= -0.05 * S.unit) continue; below++;
      const K = q.k || 4, PK = plain.k || 4; let d = 0; for (let k = 0; k < PK; k++) { const b = plain.idx[i * PK + k]; let w2 = 0; for (let k2 = 0; k2 < K; k2++) if (q.idx[i * K + k2] === b) w2 = q.w[i * K + k2]; d += Math.abs(plain.w[i * PK + k] - w2); } if (d > 0.05) diff++; }
    out.skirt = { below, diff }; S.noSwingWeights = false;
    // swing bones (cloth plan stage 6): the skirt's free cloth on the chains; in the stride, the skirt below the hips with and without them
    { const rs = A.riggedGroup(true), qs = rs.parts.find(x => x.p === g); let onSw = 0, low = 0; for (let i = 0; i < qs.rest.length / 3; i++) { if ((qs.rest[i * 3] - hj.x) * F.up.x + (qs.rest[i * 3 + 1] - hj.y) * F.up.y + (qs.rest[i * 3 + 2] - hj.z) * F.up.z >= -0.05 * S.unit) continue; low++;
        const KS = qs.k || 4; let sw = 0; for (let k = 0; k < KS; k++) if (/^sw_skirt_/.test(rs.body.rig.skel.bones[qs.idx[i * KS + k]].name)) sw += qs.w[i * KS + k]; if (sw >= 0.5) onSw++; } out.swingShare = onSw / low; out.swingHow = qs.how; }
    const lowStride = () => { const v = A.showPose("stride"), r2 = v.rg, m2 = A.boneRoles(r2.body.rig.skel).map, F2 = RigCore.bodyFrame(m2, r2.heads), h2 = r2.heads[m2.thigh_L].clone().add(r2.heads[m2.thigh_R]).multiplyScalar(0.5);
      const Ms = r2.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, r2.skeleton.boneInverses[i]).elements), q2 = r2.parts.find(x => x.p === g), X = RigCore.skin(q2.rest, q2.idx, q2.w, Ms, q2.k), P = q2.rest, T = q2.T;
      const lowP = i => (P[i * 3] - h2.x) * F2.up.x + (P[i * 3 + 1] - h2.y) * F2.up.y + (P[i * 3 + 2] - h2.z) * F2.up.z < 0; let over = 0, n = 0;
      for (let t = 0; t < T.length; t += 3) for (const [a, b] of [[T[t], T[t + 1]], [T[t + 1], T[t + 2]], [T[t], T[t + 2]]]) { if (!lowP(a) || !lowP(b)) continue; const l0 = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (l0 < 0.003 * S.unit) continue; n++;
        if (Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]) / l0 > 3) over++; }
      const bp = r2.parts.find(x => x.p === r2.body), BPp = RigCore.skin(bp.rest, bp.idx, bp.w, Ms, bp.k), ins = RigCore.insidePoints(BPp, r2.bodyT, X, 0.002 * S.unit).filter(lowP); A.closePose(); return { over, n, inside: ins.length }; };
    out.swingStride = lowStride(); S.noSwing = true; out.plainStride = lowStride(); S.noSwing = false;
    for (const nm of ["t", "armsup"]) { const v = A.showPose(nm); out["in_" + nm] = (v.counts.find(c => c.name === g.name) || {}).inside; A.closePose(); }
    // the export names the ruled-out pose
    const ex = A.riggedGroup(true, null, true), em = ex.parts.find(x => x.p === g); out.exportRuled = em && em.mesh.userData.ruledOutPoses || null;
    out.exportSwing = ex.group.userData.swing ? { chains: ex.group.userData.swing.chains.length, caps: ex.group.userData.swing.capsules.length, named: ex.group.userData.swing.chains.every(c => c.bones.every(b => /^sw_/.test(b))) } : null;
    out.handoff = ex.group.userData.swing ? RigCore.checkHandoff(ex.group.userData.swing) : ["none"];
    out.handoffGroups = ex.group.userData.swing && ex.group.userData.swing.chains ? [...new Set(ex.group.userData.swing.chains.map(c => c.group))].join(",") : "";
    return out; });
  // the sidecar: Save dressed (rigged, with the body) writes dressed.swing.json beside dressed.glb, the same content as its extras
  const side = await pg.evaluate(async () => { const S = window.__clothpin; S.exportRig = true; S.exportBody = true; S.lastSidecar = null;
    document.getElementById("export").click(); for (let k = 0; k < 600 && !S.lastSidecar; k++) await new Promise(r => setTimeout(r, 200));
    if (!S.lastSidecar) return { ok: false }; const a = JSON.parse(S.lastSidecar), gl = S.lastExport instanceof ArrayBuffer ? new Uint8Array(S.lastExport) : S.lastExport, dv = new DataView(gl.buffer, gl.byteOffset), jl = dv.getUint32(12, true),
      js = JSON.parse(new TextDecoder().decode(new Uint8Array(gl.buffer, gl.byteOffset + 20, jl))), ex = JSON.stringify((js.scenes && js.scenes[0] && js.scenes[0].extras || {}).swing || (js.nodes || []).map(n => n.extras && n.extras.swing).find(Boolean) || null);
    return { ok: true, same: ex === JSON.stringify(a), version: a.version }; });
  const pc = v => (100 * v).toFixed(1) + "%";
  check("sleeves: the robe's sleeves follow their own arms: sleeve edges pulled past three times their length, 1.2% or fewer in T, 2.2% with the arms up, 0.5% in the stride (break noinpaint: 2.2%, 3.1%, 1.3%, the underside left on the trunk)",
    r.t.share <= 0.012 && r.armsup.share <= 0.022 && r.stride.share <= 0.005, "T " + pc(r.t.share) + ", arms up " + pc(r.armsup.share) + ", stride " + pc(r.stride.share) + "; weights " + r.t.how);
  check("skirt: below the hip joints the robe keeps the weights copied from the skin under it (fewer than 1% of its points changed; break fillskirt)",
    r.skirt.below > 1000 && r.skirt.diff <= 0.01 * r.skirt.below, r.skirt.diff + " of " + r.skirt.below + " points changed");
  check("kept: the filled weights are worked out once and kept with the robe: the next pose takes under 2.5 s (break nocache)", r.armsup.secs < 2.5 && r.stride.secs < 2.5,
    "T " + r.t.secs.toFixed(1) + " s, arms up " + r.armsup.secs.toFixed(1) + " s, stride " + r.stride.secs.toFixed(1) + " s");
  const cr = r.crouch.counts.find(c => c.ruledOut), st = r.stride.counts.find(c => c.ruledOut);
  check("knee-fold rule: the long robe hangs free behind the knee, so the crouch (97 degrees) is ruled out and says why; the stride (22) is not; the export names it (break ruleout)",
    !!cr && /knee/.test(cr.ruledOut) && !st && !!r.exportRuled && !!r.exportRuled.crouch && !r.exportRuled.stride, cr ? cr.ruledOut + "; export " + JSON.stringify(r.exportRuled) : "crouch not ruled out");
  check("swing weights: the robe's skirt hangs on the swing bones: at least 5% of its cloth below the hips mostly on the skirt chains (the cloth beside and between the legs; cloth in front of or behind a leg follows the leg, and the fitted robe lies close: 8% on 17 Dec), and its weights say so (break swingweights)",
    r.swingShare >= 0.05 && /swing/.test(r.swingHow), (100 * r.swingShare).toFixed(0) + "% of the skirt below the hips on the chains; weights " + r.swingHow);
  check("swing in the stride: the skirt below the hips has no point in the body (at most 5), and fewer edges pulled past three times their length than without swing bones (at most 85%); arms out and up: 3 or fewer of its 11,000 points in the body (none until 22 Dec 2026, when the sleeves were let hang; breaks swingweights, legfollow, minshare)",
    r.swingStride.inside <= 5 && r.swingStride.over <= 0.85 * r.plainStride.over && r.in_t <= 3 && r.in_armsup <= 3,
    "in the body " + r.swingStride.inside + " (without swing " + r.plainStride.inside + "), over-stretched " + r.swingStride.over + " of " + r.swingStride.n + " (without " + r.plainStride.over + "); T " + r.in_t + ", arms up " + r.in_armsup);
  check("swing export: the file's extras carry the 12 chains (8 round the skirt, 2 a sleeve) by bone name and the capsules round the body (break swingexport)",
    !!r.exportSwing && r.exportSwing.chains === 12 && r.exportSwing.caps >= 8 && r.exportSwing.named, JSON.stringify(r.exportSwing));
  check("swing hand-off version 2 (villager swing plan, 18 Dec 2026): every chain has its group, its own stiffness, damping, gravity share, wind share and cone, and each joint its radius (metres and body units) and clearances; the capsules by bone name; the importer's own data check finds nothing (break handoffv1)",
    r.handoff.length === 0 && /skirt/.test(r.handoffGroups), r.handoff.length ? r.handoff.slice(0, 4).join("; ") : "groups " + r.handoffGroups);
  check("swing sidecar: Save dressed writes dressed.swing.json beside the file, the same as the file's own extras (break sidecar)", side.ok && side.same, JSON.stringify(side));
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log("reported: in the body in the stride: " + r.stride.counts.map(c => c.name + " " + c.inside).join(", ") + " (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
  await browser.close(); process.exit(fails ? 1 : 0);
})();
