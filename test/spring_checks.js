// The shared spring (villager swing plan, 18 Dec 2026): node test/spring_checks.js
//   BREAK=<name> breaks one part on purpose; each must fail its check: nocone, nowind, noground (spring_core.js's own breaks),
//   nodrag (MeshBarber's).
// spring_core.js is the approved hair spring (Reel F, 27 Nov 2026) copied unchanged from MeshBarber (whose swing_checks hold it to
// the C++ core's numbers), plus the plan's cone, wind and ground, each off unless a chain sets it. test/data/spring_cases.json
// (tools/make_spring_cases.js) holds the shared cases the game's C++ core must match within 0.1 mm.
"use strict";
const fs = require("fs"), path = require("path"), SC = require("../spring_core.js");
const B = process.env.BREAK || ""; SC.setBreak(B);
let fails = 0; const check = (n, ok, info) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + n + (info ? "  " + info : "")); };
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "spring_cases.json"), "utf8"));
const hairData = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "hair_spring_cases.json"), "utf8"));
// (a case's chain may carry its capsule limits and bone radii, as MeshBarber's hair cases do; format 1 has none)
const runCase = (c, ext, D) => { const ch = new SC.Chain(c.chain.restRot, c.chain.restPos, c.chain.lens, c.params, c.chain.capLimit || null, c.chain.boneRadius || null); if (ext !== undefined ? ext : c.ext) ch.ext = ext !== undefined ? ext : c.ext;
  ch.init(c.init.R, c.init.t, c.init.gRest); const out = []; for (const f of c.frames) { ch.step((D || data).step, f.R, f.t, f.down, f.caps); out.push(ch.tail.map(v => v.slice())); } return out; };
const diff = (a, b) => { let m = 0; a.forEach((fr, k) => fr.forEach((v, i) => { for (let d = 0; d < 3; d++) m = Math.max(m, Math.abs(v[d] - b[k][i][d])); })); return m; };
const byName = n => data.cases.find(c => c.name === n), stored = c => c.frames.map(f => f.joints);
// 1. the cases are this rule's answer (a change to the rule must be a change to the cases, made on purpose)
{ let worst = 0, bad = []; for (const c of data.cases) { const d = diff(runCase(c), stored(c)); worst = Math.max(worst, d); if (!(d < 1e-9)) bad.push(c.name + " " + d.toExponential(1)); }
  check("the shared cases are spring_core.js's own answer: " + data.cases.length + " cases, " + data.cases.reduce((a, c) => a + c.frames.length, 0) + " steps, every joint within a millionth of a millimetre (breaks nocone, nowind, noground, nodrag)", bad.length === 0, bad.length ? bad.join(", ") : "largest difference " + worst.toExponential(1) + " m"); }
// 1b. MeshBarber's 6 hair cases (test/data/hair_spring_cases.json, copied from MeshBarber cf310d3, tools/make_spring_cases.js
// there): the same rule gives the same answer here, so the game's C++ check runs both files against one rule
{ let worst = 0, bad = []; for (const c of hairData.cases) { const d = diff(runCase(c, undefined, hairData), stored(c)); worst = Math.max(worst, d); if (!(d < 1e-9)) bad.push(c.name + " " + d.toExponential(1)); }
  check("MeshBarber's hair cases are this spring_core.js's answer too: " + hairData.cases.length + " cases (" + hairData.cases.map(c => c.name).join(", ") + "), " + hairData.cases.reduce((a, c) => a + c.frames.length, 0) + " steps, with their capsule limits and bone radii (break nodrag)", hairData.cases.length === 6 && hairData.step === data.step && bad.length === 0, bad.length ? bad.join(", ") : "largest difference " + worst.toExponential(1) + " m"); }
// 2. every case keeps each bone's length (within 0.1%) and every number finite
{ let worst = 0, nan = 0; for (const c of data.cases) for (const f of c.frames) { const h0 = SC.add(f.t, SC.rot(f.R, c.chain.restPos[0]));
    f.joints.forEach((j, i) => { if (j.some(v => !isFinite(v))) nan++; const h = i ? f.joints[i - 1] : h0; worst = Math.max(worst, Math.abs(SC.len(SC.sub(j, h)) / c.chain.lens[i] - 1)); }); }
  check("every case keeps each bone's length within 0.1% and has no bad number", worst < 0.001 && nan === 0, "worst " + (100 * worst).toFixed(4) + "%, bad numbers " + nan); }
// 3. the cone, wind and ground each act in their own case, and Reel F alone is untouched by them
{ const c = byName("skirt_cone"), d = diff(runCase(c, null), stored(c)); check("the cone acts: the sudden half turn moves the hem at least 1 cm differently without it", d > 0.01, (100 * d).toFixed(1) + " cm"); }
{ const c = byName("skirt_wind"), d = diff(runCase(c, Object.assign({}, c.ext, { wind: null })), stored(c)); check("the wind acts: a steady wind moves the standing skirt at least 1 mm", d > 0.001, (1000 * d).toFixed(1) + " mm"); }
{ const c = byName("skirt_ground"), G = c.ext.ground; let low = Infinity; for (const fr of runCase(c)) for (const j of fr) low = Math.min(low, SC.dot(SC.sub(j, G.at), G.up));
  check("the ground acts: crouching, no joint goes below the ground plane plus its radius (break noground)", low >= c.params[3] - 1e-9, "lowest " + (1000 * low).toFixed(1) + " mm above the plane"); }
{ const c = byName("reel_f_turn"), d = diff(runCase(c, { cone: 0, wind: null, ground: null }), stored(c)); check("Reel F alone: with cone, wind and ground set off, the approved spring's numbers are unchanged", d === 0, "difference " + d); }
// 4. the cone holds: in the half turn, each bone stays within its cone of the direction its parent carries it (as the core works it out)
{ const c = byName("skirt_cone"), ch = new SC.Chain(c.chain.restRot, c.chain.restPos, c.chain.lens, c.params, null, null); ch.ext = c.ext; ch.init(c.init.R, c.init.t, c.init.gRest); let worst = 0;
  for (const f of c.frames) { ch.step(data.step, f.R, f.t, f.down, f.caps); let pr = f.R, pp = f.t;
    for (let i = 0; i < ch.n(); i++) { const h = SC.add(pp, SC.rot(pr, ch.restPos[i])), dRig = SC.rot(SC.qmul(pr, ch.restRot[i]), [0, 1, 0]), dn = SC.norm(SC.sub(ch.tail[i], h));
      worst = Math.max(worst, Math.acos(Math.max(-1, Math.min(1, SC.dot(dn, dRig))))); pr = ch.outRot[i]; pp = ch.outPos[i]; } }
  check("the cone holds: in the sudden half turn no bone leaves its " + (c.ext.cone * 180 / Math.PI).toFixed(0) + " degree cone (break nocone)", worst <= c.ext.cone + 1e-6, "widest " + (worst * 180 / Math.PI).toFixed(1) + " degrees"); }
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
