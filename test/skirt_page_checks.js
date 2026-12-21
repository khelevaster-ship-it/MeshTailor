// A skirt in the page (Chromium, opened from disk; cloth plan stage 5): node test/skirt_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   skirtcard (a skirt is said to have no pattern, as before)   skirtbridge, bridgein (rig_core: the skirt's weights in the walk)
//   hemtouch (rig_core: cloth lying on the leg may swing free of it: the calf comes through the hem)
//   waistpins (nothing holds the waist of the live cloth: touched, it slides down)
// A man and a woman from the body maker, each with an unlabelled wrap from the waist to the knee laid round them (made here from
// the body's own outline, so nothing in it is anyone's design): New garment reads it as a skirt and asks once, "A skirt" is made and kept
// with the cut, and in the walk (as in walk_garments_page_checks.js: two steps, 32 frames) no cloth goes into the body and it tears nowhere.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  skirtcard: ["app.js", "fam.family !== \"tunic\" && fam.family !== \"skirt\" && !S.noFamilyRead", "fam.family !== \"tunic\" && !S.noFamilyRead"],
  skirtbridge: ["rig_core.js", "bridge: 0.15, bridgeIn: 0.5,", "bridge: 0, bridgeIn: 0.5,"],
  hemtouch: ["rig_core.js", "touch: [0.005, 0.03],", "touch: null,"],
  waistpins: ["app.js", "p.cloth && !S.noWaistPins", "false"],
  bridgein: ["rig_core.js", "bridge: 0.15, bridgeIn: 0.5,", "bridge: 0.15, bridgeIn: 0,"],
};
// [label, body, most over-stretched edge-frames of about 1.1 million over the walk (measured 21 Dec: about 800 to 2,300; without the
// bridge 11,208 and 16,180), the wrap: its top over and its hem under the crotch, as shares of the height, and how far it stands
// off the body at each, metres (null: the man's wrap graded to this body, as Clothe grades a reference: its hem then lies on the
// outside of her calves, where the calf came through the Keeper's skirt graded to a woman)]
const CASES = [
  ["man", { gender: 1, age: 0.55, muscle: 0.5, weight: 0.5, height: 0.45 }, 3000, [0.1, 0.24, 0.02, 0.045]],
  ["woman", { gender: 0.05, age: 0.6, muscle: 0.45, weight: 0.45, height: 0.45 }, 3000, null],
];
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }

(async () => {
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-skirt-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/](\.git)([\\/]|$)/.test(f) && !/[\\/]test[\\/].*\.(glb|f32)$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), errs = [];
  let ref = null;
  for (const [label, body, most, wrap] of CASES) {
    const pg = await (await browser.newContext({ viewport: { width: 1000, height: 800 } })).newPage(); pg.on("pageerror", e => errs.push(e.message));
    await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await pg.waitForTimeout(1500);
    await pg.evaluate(b => window.__clothpinApi.newBody(b, "walker"), body);
    await pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 180000 });
    // the wrap: the body's outline 3 cm out at the waist to 6 at the knee, both legs as one, joined into a sheet
    const mine = await pg.evaluate(async ([wrap, ref]) => { const [up, down, o0, o1] = wrap || ref.wrap; const S = window.__clothpin, A = window.__clothpinApi, G = GarmentCore, b = S.pieces.find(p => p.role === "body"), u = S.unit, g = b.mesh.geometry; b.mesh.updateMatrixWorld();
      const P = new Float32Array(g.attributes.position.array.length), v = new THREE.Vector3(); for (let i = 0; i < P.length; i += 3) { v.fromArray(g.attributes.position.array, i).applyMatrix4(b.mesh.matrixWorld); v.toArray(P, i); }
      const T = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: P.length / 3 }, (_, i) => i), F = new DrapeCore.BodyField(P, T, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, P), H = L.H, top = L.crotch + up * H, bot = L.crotch - down * H, N = 72, X = [], I = []; let rows = 0;
      for (let y = top; y >= bot; y -= 0.01 * u, rows++) { const ps = G.sliceParts(F, y, 0.0065 * u).slice(0, y > L.crotch ? 1 : 2), f = G.inflate(G.hull2([].concat(...ps.map(p => p.pts))), (o0 + (o1 - o0) * (top - y) / (top - bot)) * u), h = f.pts;
        for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, dx = Math.cos(a), dz = Math.sin(a); let r = 0; for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length], ex = q[0] - p[0], ez = q[1] - p[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const t = ((p[0] - f.cx) * ez - (p[1] - f.cz) * ex) / den, s = ((p[0] - f.cx) * dz - (p[1] - f.cz) * dx) / den; if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9) r = Math.max(r, t); }
          X.push(f.cx + r * dx, y, f.cz + r * dz); if (rows) { const c = rows * N + k, d = rows * N + (k + 1) % N; I.push(c - N, c, d, c - N, d, d - N); } } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(X), 3)); geo.setIndex(I); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x8a5a3a, side: THREE.DoubleSide })); m.name = "Cut";
      const n0 = S.pieces.length; await A.openFiles([new File([await A.glbOf(m)], "Cut.glb")], { inPlace: true, quiet: true }); const p = S.pieces.slice(n0)[0]; p.name = "Cut"; p.role = "solid"; p.aside = false; A.select(p);
      if (!wrap) { const k = H / ref.H, sc = a => Float32Array.from(a, x => x * k); p.refCut = { cut: sc(ref.X), from: { P: sc(ref.P), T: Uint32Array.from(ref.T) }, extras: [], over: [] }; } window.__cut = p; window.__waist = top; window.__made = A.newGarment(p).then(r => !!r); return wrap ? { wrap, H, X: Array.from(X), P: Array.from(P), T: Array.from(T) } : null; }, [wrap, ref]); if (mine) ref = mine;
    let card = null; try { await pg.waitForFunction(() => window.__clothpin.typeCardOpen, null, { timeout: 90000 }); card = await pg.evaluate(() => ({ title: document.getElementById("typeCardTitle").textContent, why: document.getElementById("typeCardWhy").textContent, buttons: ["typeTwo", "typeOne", "typeSkirt"].filter(k => !document.getElementById(k).hidden) })); } catch (e) {}
    check("card, " + label + ": an unlabelled wrap is read as a skirt, and only \"A skirt\" is offered (break skirtcard)", !!card && /a skirt/.test(card.title) && /reads as a skirt/.test(card.why) && card.buttons.join() === "typeSkirt", JSON.stringify(card));
    if (!card) { await pg.close(); break; }
    if (process.env.STILL) await pg.screenshot({ path: process.env.STILL.replace(".", "_" + label + "_card.") });
    await pg.click("#typeSkirt"); const made = await pg.evaluate(() => window.__made);
    const g = await pg.evaluate(() => { const p = window.__cut, r = p.garment && p.garment.report; return p.garment && { type: p.garment.type, kept: p.opts.gType, inside: r.inside, cross: r.cross, st: r.strain95, sel: document.getElementById("gType").value }; });
    check("made, " + label + ": the skirt is made and its type kept with the cut; nothing in the body or folded through, stretched under 5%", made && !!g && g.type === "skirt" && g.kept === "skirt" && g.sel === "skirt" && g.inside === 0 && g.cross === 0 && g.st < 0.05, JSON.stringify(g));
    if (process.env.STILL) await pg.screenshot({ path: process.env.STILL.replace(".", "_" + label + ".") });
    // picked up by the live cloth (a touch wakes it): it stays tied at the waist
    const live = await pg.evaluate(async () => { const S = window.__clothpin, A = window.__clothpinApi, p = window.__cut, kind = p.garment.pattern.waistY, W = () => { const X = p.mesh.geometry.attributes.position.array, v = new THREE.Vector3(); let hi = -Infinity; p.mesh.updateMatrixWorld(); for (let i = 0; i < X.length; i += 3) hi = Math.max(hi, v.fromArray(X, i).applyMatrix4(p.mesh.matrixWorld).y); return hi; };
      const a = W(); A.setLive(p); A.setPaused(false); A.wake(); const t = S.simTime; await new Promise(r => setTimeout(r, 12000)); const b = W(); A.setPaused(true); return { before: a, after: b, drop: (a - b) / S.unit, asleep: S.asleep }; });
    check("live, " + label + ": woken in the page it stays up at the waist (within 1.5 cm; break waistpins)", Math.abs(live.drop) < 0.015, JSON.stringify(live));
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
      // the cloth lying on the legs (within 7 mm of the skin, 10 cm or more below the hip joints): the most any of it is moved by the swing bones
      let lie = 0, lieMost = 0; { const v = A.showPose("a"), rg = v.rg, bp = rg.parts.find(x => x.p === rg.body), q = rg.parts.find(x => x.p.role === "cloth"), map = A.boneRoles(rg.body.rig.skel).map, F = RigCore.bodyFrame(map, rg.heads), hc = rg.heads[map.thigh_L].clone().add(rg.heads[map.thigh_R]).multiplyScalar(0.5), f = new DrapeCore.BodyField(new Float32Array(bp.rest), new Uint32Array(rg.bodyT), 0.01 * S.unit, 0.1 * S.unit), s = [0, 0, 0, 0], R = q.rest;
        for (let i = 0; i < R.length / 3; i++) { if ((R[i * 3] - hc.x) * F.up.x + (R[i * 3 + 1] - hc.y) * F.up.y + (R[i * 3 + 2] - hc.z) * F.up.z > -0.1 * S.unit || !f.sample(R[i * 3], R[i * 3 + 1], R[i * 3 + 2], s) || s[0] > 0.007 * S.unit) continue; lie++;
          let sw = 0; for (let j = 0; j < q.k; j++) if (/^sw_/.test(rg.bones[q.idx[i * q.k + j]].name)) sw += q.w[i * q.k + j]; lieMost = Math.max(lieMost, sw); } A.closePose(); }
      // the swing plan's extra poses: the run stride and lying down (cloth points in the body, and whether the knee rule rules the pose out)
      const extra = {}; for (const nm of ["run", "lying"]) { const v = A.showPose(nm), c = (v && v.counts[0]) || { inside: -1 }; extra[nm] = { inside: c.inside, ruledOut: c.ruledOut || null }; A.closePose(); }
      const rep = S.pieces.find(x => x.garment).garment.report; return { lie, lieMost, frames: n, over, edges, ins, insMax, armMax, how, extra, st: rep.strain95, stOut: rep.strain95Out, stUA: rep.strainUA95 };
    });
    check("walk, " + label + ": the skirt tears nowhere: " + most + " or fewer edge-frames pulled past three times their length (break skirtbridge)", r.over <= most, r.over + " of " + r.edges + " over " + r.frames + " frames; weights " + r.how);
    check("walk, " + label + ": no skirt cloth goes into the body in any frame (break hemtouch)", r.ins === 0 && r.armMax === 0, r.ins + " below the hips in all, at most " + r.armMax + " above them in a frame");
    if (label === "woman") check("on the leg, " + label + ": the cloth that lies on the legs goes with them, none of it more than 5% on the swing bones (break hemtouch: the calf came up to 9 mm through the hem of the Keeper's skirt graded to a woman)", r.lie >= 20 && r.lieMost <= 0.05, r.lie + " points on the legs, the most swing " + (100 * r.lieMost).toFixed(0) + "%");
    check("run and lying down, " + label + ": lying down no cloth in the body, in the run stride 5 points or fewer, as for the dress (measured 2, at the hem), neither pose ruled out (break bridgein)", r.extra.lying.inside === 0 && r.extra.run.inside >= 0 && r.extra.run.inside <= 5 && !r.extra.run.ruledOut && !r.extra.lying.ruledOut, JSON.stringify(r.extra));
    await pg.close();
  }
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log((fails ? fails + " FAILED" : "all pass") + " (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
  await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
