// Makes test/data/spring_cases.json: the shared spring test cases (villager swing plan, T3, 18 Dec 2026). Each case is a chain,
// its root's motion (the parent bone carrying it, one turn and place a step), "down", the capsules a step, and where every joint
// is after each step, worked out by spring_core.js (the approved hair spring, Reel F, plus cone, wind and ground). The game's
// C++ core (plan piece C1) must give the same joints within 0.1 mm; MeshBarber adds its hair cases in the same format.
// Run: node tools/make_spring_cases.js (only after a change to the cases, never to make a failing check pass).
"use strict";
const fs = require("fs"), path = require("path"), SC = require("../spring_core.js"), RIG = require("../rig_core.js");
const { DT, Chain, qmul, qnorm, rot, add, mul, norm } = SC;
const axisAngle = (ax, rad) => { const a = norm(ax), s = Math.sin(rad / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(rad / 2)]; };
const fromTo = SC.fromTo;
// frame: front +x, left +y, up +z, metres (the hand-off's). A bone points along its own +y.
const DOWN = [0, 0, -1];
// a chain of n bones hanging from `start` (in the root frame) toward `dir`, each `len` long
function hanging(n, start, dir, len) {
  const q0 = fromTo([0, 1, 0], norm(dir)), restRot = [], restPos = [];
  for (let i = 0; i < n; i++) { restRot.push(i === 0 ? q0 : [0, 0, 0, 1]); restPos.push(i === 0 ? start : [0, len, 0]); }
  return { restRot, restPos, lens: new Array(n).fill(len) };
}
const SK = RIG.SWINGSPRING.skirt;   // the skirt's spring, as the hand-off writes it
const skirtP = [SK[0], SK[2], SK[1], 0.015];   // the core's order: stiffness, gravity share, drag (= damping), radius
const hairP = [1.0, 0.9, 0.20, 0.012];          // Reel F's back fall
const CASES = [];
function run(name, what, ch, p, ext, motion, steps) {
  const c = new Chain(ch.restRot, ch.restPos, ch.lens, p, null, null); if (ext) c.ext = ext;
  const m0 = motion(0); c.init(m0.R, m0.t, DOWN);
  const frames = [];
  for (let s = 1; s <= steps; s++) { const m = motion(s * DT); c.step(DT, m.R, m.t, m.down || DOWN, m.caps || []); frames.push({ R: m.R, t: m.t, down: m.down || DOWN, caps: m.caps || [], joints: c.tail.map(v => v.slice()) }); }
  CASES.push({ name, what, chain: { restRot: ch.restRot, restPos: ch.restPos, lens: ch.lens }, params: p, ext: ext || null, init: { R: m0.R, t: m0.t, gRest: DOWN }, frames });
}
// the hips walking: forward at 1.3 m/s, swaying and bobbing, turning a little about up
const hips = (t, extra) => { const R = qnorm(qmul(axisAngle([0, 0, 1], 0.12 * Math.sin(2 * Math.PI * t)), axisAngle([1, 0, 0], 0.06 * Math.sin(4 * Math.PI * t)))); return Object.assign({ R, t: [1.3 * t, 0.03 * Math.sin(2 * Math.PI * t), 0.95 + 0.02 * Math.cos(4 * Math.PI * t)] }, extra || {}); };
// a thigh capsule swinging forward and back under the hips (hip joint 9 cm to the side, knee 45 cm below)
const thigh = (t, side) => { const hp = [1.3 * t, side * 0.09, 0.95], sw = 0.5 * Math.sin(2 * Math.PI * t) * side; return { a: hp, b: [hp[0] + 0.45 * Math.sin(sw), hp[1], hp[2] - 0.45 * Math.cos(sw)], r: 0.07 }; };
const skirt = hanging(3, [0.12, 0.0, -0.05], [0.25, 0, -1], 0.17);
run("reel_f_turn", "Reel F alone (no cone, wind or ground): a back-fall chain of 4 under a head that turns left 60 degrees and back over one second",
  hanging(4, [-0.09, 0, 0.02], [-0.3, 0, -1], 0.1), hairP, null, t => ({ R: axisAngle([0, 0, 1], (Math.PI / 3) * Math.sin(Math.PI * t)), t: [0, 0, 1.6] }), 120);
run("skirt_walk", "The skirt's front chain on the hand-off's skirt spring with its cone, under walking hips, the right thigh's capsule swinging into it",
  skirt, skirtP, { cone: SK[4] * Math.PI / 180 }, t => hips(t, { caps: [thigh(t, -1), thigh(t, 1)] }), 120);
run("skirt_wind", "The same chain standing still in a steady wind from the front, 3 m/s^2 on each joint",
  skirt, skirtP, { cone: SK[4] * Math.PI / 180, wind: [-3, 0, 0] }, t => ({ R: [0, 0, 0, 1], t: [0, 0, 0.95] }), 120);
run("skirt_ground", "Crouching to the ground: the hips drop 0.8 m in half a second; the ground plane at 0.1 m keeps the hem above it",
  skirt, skirtP, { cone: SK[4] * Math.PI / 180, ground: { at: [0, 0, 0.1], up: [0, 0, 1] } }, t => ({ R: [0, 0, 0, 1], t: [0, 0, 0.95 - 0.8 * Math.min(1, t / 0.5)] }), 120);
run("skirt_cone", "A sudden half turn: the hips spin 150 degrees in a tenth of a second; the cone keeps each bone within 35 degrees of where its parent carries it",
  skirt, skirtP, { cone: SK[4] * Math.PI / 180 }, t => ({ R: axisAngle([0, 0, 1], 2.618 * Math.min(1, t / 0.1)), t: [0, 0, 0.95] }), 120);
run("lying_down", "Lying down: the figure tips onto its back over a second (down turns to the figure's -x); gravity pulls the skirt by its share",
  skirt, skirtP, { cone: SK[4] * Math.PI / 180 }, t => ({ R: axisAngle([0, 1, 0], -(Math.PI / 2) * Math.min(1, t)), t: [0, 0, 0.95 - 0.75 * Math.min(1, t)] }), 120);
const out = { format: 1, rule: "spring_core.js: the approved hair spring (Reel F) plus cone, wind and ground", step: DT, tolerance_m: 0.0001,
  frame: { front: "+x", left: "+y", up: "+z" }, units: "metres",
  how: "Chain(restRot, restPos, lens, params [stiffness, gravity share, drag, radius], capsule limits null, bone radii null), ext as given; init(init.R, init.t, init.gRest); then for each frame step(step, R, t, down, caps); joints = each bone's tip after that step",
  cases: CASES };
const file = path.join(__dirname, "..", "test", "data", "spring_cases.json");
if (process.argv[2] === "--print") process.stdout.write(JSON.stringify(out)); else { fs.writeFileSync(file, JSON.stringify(out)); console.log("wrote " + file + ": " + CASES.length + " cases, " + CASES.reduce((a, c) => a + c.frames.length, 0) + " steps"); }
