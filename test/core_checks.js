// Core checks: node test/core_checks.js   (BREAK=<name> makes one feature wrong on purpose)
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }

function sphere(r, cx, cy, cz, seg) {
  const P = [], T = [];
  for (let i = 0; i <= seg; i++) { const th = Math.PI * i / seg; for (let j = 0; j < seg * 2; j++) { const ph = Math.PI * j / seg; P.push(cx + r * Math.sin(th) * Math.cos(ph), cy + r * Math.cos(th), cz + r * Math.sin(th) * Math.sin(ph)); } }
  const W = seg * 2;
  for (let i = 0; i < seg; i++) for (let j = 0; j < W; j++) {
    const a = i * W + j, b = i * W + (j + 1) % W, c = (i + 1) * W + j, d = (i + 1) * W + (j + 1) % W;
    T.push(a, b, c, b, d, c); // made inward on purpose; the collider turns closed shapes outward
  }
  return { P: new Float32Array(P), T: new Uint32Array(T), closed: true };
}
function sheet(w, res, y, cx, cz) {
  const P = [], T = [];
  for (let i = 0; i <= res; i++) for (let j = 0; j <= res; j++) P.push(cx - w / 2 + w * j / res, y, cz - w / 2 + w * i / res);
  for (let i = 0; i < res; i++) for (let j = 0; j < res; j++) { const a = i * (res + 1) + j, b = a + 1, c = a + res + 1, d = c + 1; T.push(a, c, b, b, c, d); }
  return { P: new Float32Array(P), T: new Uint32Array(T) };
}
function run(cloth, world, frames) { for (let f = 0; f < frames; f++) cloth.step(1 / 60, world); }
function bbox(x) { return D.bounds(x); }

// 1. drape: a square cloth falls onto a ball and rests on it, hanging down around it
{
  const ball = sphere(0.3, 0, 1, 0, 24);
  const col = new D.Collider(0.04).build([ball]);
  const sh = sheet(1.0, 30, 1.45, 0, 0);
  const proxy = D.buildProxy(sh.P, sh.T, 5000);
  const c = new D.Cloth(proxy, { gap: 0.005, bend: 0.8, friction: 0.5 });
  if (BREAK === "collide") col.map = new Map();
  run(c, { gravity: [0, -9.8, 0], collider: col, steps: 10 }, 180);
  const b = bbox(c.x);
  const inside = D.insideCount(col, c.x, 0.002);
  ok("drape: cloth rests on the ball (top near 1.3)", Math.abs(b.hi[1] - 1.305) < 0.03, "top " + b.hi[1].toFixed(3));
  ok("drape: no point inside the ball", inside === 0, inside + " inside");
  ok("drape: the edges hang down below the ball's middle", b.lo[1] < 1.0, "lowest " + b.lo[1].toFixed(3));
  // nothing stretched much (cloth, not rubber)
  let worst = 0; for (let e = 0; e < c.L.length; e++) { const a = c.E[e * 2], bb = c.E[e * 2 + 1]; const d = Math.hypot(c.x[a * 3] - c.x[bb * 3], c.x[a * 3 + 1] - c.x[bb * 3 + 1], c.x[a * 3 + 2] - c.x[bb * 3 + 2]); worst = Math.max(worst, d / c.L[e]); }
  ok("drape: no edge stretched more than 10%", worst < 1.10, "worst " + ((worst - 1) * 100).toFixed(1) + "%");
}

// 1b. a closed shape whose triangles face inward is turned outward
{
  const col = new D.Collider(0.04).build([sphere(0.3, 0, 1, 0, 24)]);
  if (BREAK === "orient") for (let i = 0; i < col.N.length; i++) col.N[i] = -col.N[i];
  const o = [0, 0, 0, 0, 0, 0, 0], t = col.nearest(0.31, 1, 0, o);
  ok("orient: an inside-out body still pushes cloth outward", col.N[t * 3] > 0.9);
}

// 2. gravity direction: turning gravity sideways moves the cloth that way
{
  const sh = sheet(0.4, 12, 1, 0, 0);
  const c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { gap: 0.005 });
  const x0 = bbox(c.x);
  const g = BREAK === "gravity" ? [0, -9.8, 0] : [9.8, 0, 0];
  run(c, { gravity: g, steps: 8 }, 30);
  const x1 = bbox(c.x);
  ok("gravity: sideways gravity moves the cloth sideways", x1.lo[0] - x0.lo[0] > 0.1, "moved " + (x1.lo[0] - x0.lo[0]).toFixed(3));
}

// 3. grab: the held spot follows the cursor, the rest hangs from it
{
  const sh = sheet(0.4, 12, 1, 0, 0);
  const c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { gap: 0.005, bend: 0.7 });
  const k = c.grab(0.2, 1, 0.2, 0.03);
  for (let f = 0; f < 60; f++) { const t = f / 59; if (BREAK !== "grab") c.moveGrab(0.2 + t * 0.3, 1 + t * 0.2, 0.2); c.step(1 / 60, { gravity: [0, -9.8, 0], steps: 8 }); }
  const i = c._grab.ids[0];
  const d = Math.hypot(c.x[i * 3] - 0.5, c.x[i * 3 + 1] - 1.2, c.x[i * 3 + 2] - 0.2);
  ok("grab: the held point is at the cursor", k > 0 && d < 0.01, "off by " + d.toFixed(4));
  const b = bbox(c.x);
  ok("grab: the rest hangs below it", b.lo[1] < 1.0, "lowest " + b.lo[1].toFixed(3));
  c.release();
  ok("grab: let go frees every point", c.hold.every(v => v === 0));
}

// 4. pins: a pinned point stays where it was pinned
{
  const sh = sheet(0.4, 12, 1, 0, 0);
  const c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), {});
  const i = c.nearestPoint(-0.2, 1, -0.2);
  if (BREAK !== "pin") c.pin[i] = 1;
  const p0 = [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]];
  run(c, { gravity: [0, -9.8, 0], steps: 8 }, 60);
  const d = Math.hypot(c.x[i * 3] - p0[0], c.x[i * 3 + 1] - p0[1], c.x[i * 3 + 2] - p0[2]);
  ok("pin: a pinned point does not move", d < 1e-6, "moved " + d.toFixed(5));
}

// 5. tighten: a loop around a ball, tightened, sits closer to it (the belt rule)
{
  const R = 0.2, ring = [], T = [], seg = 48, hgt = 0.06;
  for (let j = 0; j < seg; j++) { const a = 2 * Math.PI * j / seg; ring.push(R * 1.3 * Math.cos(a), 1 - hgt / 2, R * 1.3 * Math.sin(a), R * 1.3 * Math.cos(a), 1 + hgt / 2, R * 1.3 * Math.sin(a)); }
  for (let j = 0; j < seg; j++) { const a = j * 2, b = a + 1, c = ((j + 1) % seg) * 2, d = c + 1; T.push(a, c, b, b, c, d); }
  const P = new Float32Array(ring), Tri = new Uint32Array(T);
  // a tall cylinder-ish body: ball
  const col = new D.Collider(0.04).build([sphere(R, 0, 1, 0, 24)]);
  const c = new D.Cloth(D.buildProxy(P, Tri, 5000), { gap: 0.004 });
  const radius = () => { let s = 0; for (let i = 0; i < c.n; i++) s += Math.hypot(c.x[i * 3], c.x[i * 3 + 2]); return s / c.n; };
  const r0 = radius();
  for (let f = 0; f < 40; f++) { if (BREAK !== "tighten") c.resize(0, 1, 0, 1, -0.01); c.step(1 / 60, { gravity: [0, 0, 0], collider: col, steps: 8 }); }
  run(c, { gravity: [0, 0, 0], collider: col, steps: 8 }, 30);
  const r1 = radius();
  ok("tighten: the loop pulls in onto the ball", r1 < r0 * 0.85 && r1 > R, "radius " + r0.toFixed(3) + " -> " + r1.toFixed(3));
  ok("tighten: it stops at the ball, nothing inside", D.insideCount(col, c.x, 0.002) === 0);
}

// 6. full mesh rides on the net: texture places kept, shape follows
{
  const sh = sheet(0.4, 60, 1, 0, 0);    // 3721 points
  const proxy = D.buildProxy(sh.P, sh.T, 400);
  ok("net: a heavy mesh is thinned to about the wanted size", proxy.P.length / 3 <= 420 && proxy.P.length / 3 > 200, (proxy.P.length / 3) + " net points");
  const bind = D.bindMesh(sh.P, proxy);
  const out = new Float32Array(sh.P.length);
  D.applyBind(out, bind, proxy.P, proxy.tris);
  let err = 0; for (let i = 0; i < out.length; i++) err = Math.max(err, Math.abs(out[i] - sh.P[i]));
  ok("net: the full mesh comes back exactly before any move", err < 1e-5, "max error " + err.toExponential(2));
  // move the net up 0.1: the mesh follows
  const P2 = new Float32Array(proxy.P); for (let i = 1; i < P2.length; i += 3) P2[i] += 0.1;
  if (BREAK === "ride") D.applyBind(out, bind, proxy.P, proxy.tris); else D.applyBind(out, bind, P2, proxy.tris);
  let e2 = 0; for (let i = 0; i < out.length; i += 3) e2 = Math.max(e2, Math.abs(out[i + 1] - (sh.P[i + 1] + 0.1)));
  ok("net: the full mesh follows the net", e2 < 1e-5, "max error " + e2.toExponential(2));
}

// 7. welding: points split along a picture seam move as one
{
  const P = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]); // two triangles, seam doubled
  const proxy = D.buildProxy(P, null, 5000);
  ok("weld: seam copies become one net point", proxy.P.length / 3 === 4, (proxy.P.length / 3) + " points");
}

// 8. solids: seating moves a knife out of the body in one straight move, never bending it
{
  const col = new D.Collider(0.04).build([sphere(0.3, 0, 1, 0, 24)]);
  const knife = new Float32Array([0.25, 1.0, 0, 0.25, 1.2, 0, 0.27, 1.0, 0.01]);
  const before = knife.slice();
  const m = D.seatSolid(col, knife, 0.003);
  if (BREAK === "seat") m[0] = m[1] = m[2] = 0;
  let worst = 0;
  for (let i = 0; i < knife.length; i += 3) {
    const c = [0, 0, 0, 0, 0, 0, 0], px = knife[i] + m[0], py = knife[i + 1] + m[1], pz = knife[i + 2] + m[2];
    const t = col.nearest(px, py, pz, c); if (t < 0) continue;
    const sd = (px - c[0]) * col.N[t * 3] + (py - c[1]) * col.N[t * 3 + 1] + (pz - c[2]) * col.N[t * 3 + 2];
    worst = Math.min(worst, sd);
  }
  ok("solid: seated knife is outside the ball", worst > -0.001, "deepest " + worst.toFixed(4));
  ok("solid: the knife's own shape is unchanged", knife.every((v, i) => v === before[i]));
}

// 8b. a garment that starts partly inside the body is pushed out to its surface
{
  const col = new D.Collider(0.04).build([sphere(0.3, 0, 1, 0, 24)]);
  const sh = sheet(0.5, 20, 1.25, 0, 0);   // a flat sheet cutting through the top of the ball
  const x = new Float32Array(sh.P);
  const before = D.insideCount(col, x, 0.001, 0.12);
  if (BREAK !== "popout") D.popOut(col, x, 0.004, 0.12);
  const after = D.insideCount(col, x, 0.001, 0.12);
  ok("pop out: points inside the body come out", before > 20 && after === 0, before + " -> " + after);
}

// 9. undo: a snapshot brings back shape, pins and tightening
{
  const sh = sheet(0.4, 12, 1, 0, 0);
  const c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), {});
  const s = c.snapshot();
  c.pin[3] = 1; c.resizeAll(0.8); run(c, { gravity: [0, -9.8, 0], steps: 4 }, 20);
  if (BREAK !== "undo") c.restore(s);
  let e = 0; for (let i = 0; i < c.x.length; i++) e = Math.max(e, Math.abs(c.x[i] - s.x[i]));
  ok("undo: shape, pins and size come back", e < 1e-7 && c.pin[3] === 0 && c.size[0] === 1, "max error " + e);
}

// 10. self: a long strip folded onto itself does not pass through itself
{
  const sh = sheet(0.6, 24, 1, 0, 0);
  const c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { bend: 0.9 });
  const floor = { P: new Float32Array([-2, 0.9, -2, 2, 0.9, -2, -2, 0.9, 2, 2, 0.9, 2]), T: new Uint32Array([0, 2, 1, 1, 2, 3]) };
  const col = new D.Collider(0.04).build([floor]);
  // throw one half over the other by pulling an edge across
  c.grab(-0.3, 1, 0, 0.32);
  for (let f = 0; f < 120; f++) { const t = Math.min(1, f / 80); c.moveGrab(-0.3 + 0.55 * t, 1 + 0.15 * Math.sin(Math.PI * t), 0); c.step(1 / 60, { gravity: [0, -9.8, 0], collider: col, steps: 10, selfHit: BREAK !== "self" }); }
  c.release(); run(c, { gravity: [0, -9.8, 0], collider: col, steps: 10, selfHit: BREAK !== "self" }, 60);
  // count crossings: points of the moved half that ended below the still half where they overlap
  let close = 0; const r = c.meanEdge * 0.3;
  for (let i = 0; i < c.n; i++) for (let j = i + 1; j < c.n; j++) {
    const rx = c.rest[i * 3] - c.rest[j * 3], rz = c.rest[i * 3 + 2] - c.rest[j * 3 + 2]; if (rx * rx + rz * rz < (c.meanEdge * 3) ** 2) continue;
    const d = Math.hypot(c.x[i * 3] - c.x[j * 3], c.x[i * 3 + 1] - c.x[j * 3 + 1], c.x[i * 3 + 2] - c.x[j * 3 + 2]); if (d < r) close++;
  }
  ok("self: folded cloth keeps its layers apart", close === 0, close + " pairs too close");
}

// ===== the body distance grid and what it carries =====
function stretchOf(c) { let worst = 0; for (let e = 0; e < c.L.length; e++) { const a = c.E[e * 2], b = c.E[e * 2 + 1]; worst = Math.max(worst, Math.hypot(c.x[a * 3] - c.x[b * 3], c.x[a * 3 + 1] - c.x[b * 3 + 1], c.x[a * 3 + 2] - c.x[b * 3 + 2]) / (c.L[e] * c.size[e])); } return worst; }
function box(w, h, d, ang) { // a closed box turned about z by ang
  const P = [], s = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  for (const v of s) { const x = v[0] * w / 2, y = v[1] * h / 2, z = v[2] * d / 2; P.push(x * Math.cos(ang) - y * Math.sin(ang), x * Math.sin(ang) + y * Math.cos(ang), z); }
  const T = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3];
  return { P: new Float32Array(P), T: new Uint32Array(T) };
}
// 11. the grid knows the distance to the skin and which side a point is on
{
  const ball = sphere(0.3, 0, 1, 0, 32), F = new D.BodyField(ball.P, ball.T, 0.02, 0.12);
  if (BREAK === "sdf") for (let i = 0; i < F.D.length; i++) F.D[i] = Math.abs(F.D[i]);
  let worst = 0, wrong = 0; const s = [0, 0, 0, 0];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 4000; k++) {
    const th = Math.acos(2 * rnd() - 1), ph = 2 * Math.PI * rnd(), r = 0.3 + (rnd() * 2 - 1) * 0.1;
    const x = r * Math.sin(th) * Math.cos(ph), y = 1 + r * Math.cos(th), z = r * Math.sin(th) * Math.sin(ph);
    F.sample(x, y, z, s); const truth = r - 0.3;
    worst = Math.max(worst, Math.abs(s[0] - truth)); if (Math.abs(truth) > 0.02 && Math.sign(truth) !== Math.sign(s[0])) wrong++;
  }
  ok("grid: distance to the skin within one cell", worst < 0.02, "worst " + worst.toFixed(4));
  ok("grid: never on the wrong side beyond one cell", wrong === 0, wrong + " wrong");
  // a body with a small hole (as AI figures often have) still knows its middle is inside
  const T2 = Array.from(ball.T); T2.splice(0, 12);
  const F2 = new D.BodyField(ball.P, new Uint32Array(T2), 0.02, 0.12); F2.sample(0, 1, 0, s);
  ok("grid: a leaky body's middle is still inside", s[0] < -0.2, "middle " + s[0].toFixed(3));
}
// 12. layers: a strap laid across a settled cap, starting partly under its edge, ends on top of it and does not tear
{
  const ball = sphere(0.3, 0, 1, 0, 32), F = new D.BodyField(ball.P, ball.T, 0.015, 0.15);
  const cap = sheet(0.5, 25, 1.4, 0, 0), cc = new D.Cloth(D.buildProxy(cap.P, cap.T, 5000), { gap: 0.004, bend: 0.8, friction: 0.5 });
  run(cc, { gravity: [0, -9.8, 0], sdf: F, steps: 10 }, 150);
  if (BREAK !== "layers") F.addLayer(cc.x, 0.004, 0.02);
  const st = sheet(1, 1, 0, 0, 0); // build a strip 0.9 x 0.06 just at the cap's height, crossing it
  const SP = [], ST = [], nx = 45;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= 3; j++) { const x = -0.45 + 0.9 * i / nx, z = -0.03 + 0.06 * j / 3; const yy = 1 + Math.sqrt(Math.max(0, 0.3 * 0.3 - x * x - z * z)) + 0.002; SP.push(x, Math.max(yy, 0.9), z); }
  for (let i = 0; i < nx; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 1, c2 = a + 4, d = c2 + 1; ST.push(a, c2, b, b, c2, d); }
  const strap = new D.Cloth(D.buildProxy(new Float32Array(SP), new Uint32Array(ST), 5000), { gap: 0.004, bend: 0.6, friction: 0.5 });
  run(strap, { gravity: [0, -9.8, 0], sdf: F, steps: 10, selfHit: true }, 150);
  const s = [0, 0, 0, 0]; let under = 0, near = 0;
  // where the strap is over the cap, it must be farther from the skin than the cap is
  for (let i = 0; i < strap.n; i++) {
    const px = strap.x[i * 3], py = strap.x[i * 3 + 1], pz = strap.x[i * 3 + 2];
    const k = cc.nearestPoint(px, py, pz), dk = Math.hypot(cc.x[k * 3] - px, cc.x[k * 3 + 1] - py, cc.x[k * 3 + 2] - pz);
    if (dk > 0.03) continue; near++;
    F.sample(px, py, pz, s); const sp = s[0]; F.sample(cc.x[k * 3], cc.x[k * 3 + 1], cc.x[k * 3 + 2], s);
    if (sp < s[0] + 0.002) under++;
  }
  const w = stretchOf(strap);
  if (process.env.DBG) console.log(JSON.stringify(D.bounds(strap.x)), JSON.stringify(D.bounds(cc.x)), strap.n);
  ok("layers: the strap rests on top of the settled cap", near > 20 && under === 0, under + " of " + near + " under");
  ok("layers: the strap does not tear over the cap's edge", w < 1.15, "worst " + ((w - 1) * 100).toFixed(1) + "%");
}
// 13. grip: cloth on a 30-degree slope stays put when grippy, slides when slippery
{
  const ramp = box(2, 0.4, 2, Math.PI / 6), F = new D.BodyField(ramp.P, ramp.T, 0.02, 0.15);
  function slide(grip) {
    const P = [], T = [], res = 10, wdt = 0.3, ca = Math.cos(Math.PI / 6), sa = Math.sin(Math.PI / 6);
    for (let i = 0; i <= res; i++) for (let j = 0; j <= res; j++) { const u = -wdt / 2 + wdt * j / res, z = -wdt / 2 + wdt * i / res, yl = 0.2 + 0.004; P.push(u * ca - yl * sa, u * sa + yl * ca, z); }
    for (let i = 0; i < res; i++) for (let j = 0; j < res; j++) { const a = i * (res + 1) + j, b = a + 1, c = a + res + 1, d = c + 1; T.push(a, c, b, b, c, d); }
    const c = new D.Cloth(D.buildProxy(new Float32Array(P), new Uint32Array(T), 5000), { gap: 0.004, friction: grip, bend: 0.5 });
    const world = { gravity: [0, -9.8, 0], sdf: F, steps: 10 };
    run(c, world, 30); const a0 = D.bounds(c.x).lo[0]; run(c, world, 600);
    return Math.abs(D.bounds(c.x).lo[0] - a0);
  }
  const held = slide(0.7), slid = slide(0.2);
  ok("grip: a grippy cloth stays on a 30-degree slope", held < 0.001, "moved " + (held * 1000).toFixed(2) + " mm in 10 s");
  ok("grip: a slippery cloth slides off it", slid > 0.05, "moved " + (slid * 1000).toFixed(0) + " mm");
}
// 14. tethers: a 1.5 m strip lifted fast by one end stays its own length, not stretched like gum
{
  const P = [], T = [], nx = 150;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= 2; j++) P.push(1.5 * i / nx, 2, j * 0.02);
  for (let i = 0; i < nx; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 1, c = a + 3, d = c + 1; T.push(a, c, b, b, c, d); }
  const c = new D.Cloth(D.buildProxy(new Float32Array(P), new Uint32Array(T), 5000), { bend: 0.9 });
  c.grab(0, 2, 0.02, 0.025); let far = 0;
  for (let f = 0; f < 120; f++) {
    c.moveGrab(0, 2 + Math.min(1, f / 60) * 1.5, 0.02); c.step(1 / 60, { gravity: [0, -9.8, 0], steps: 10 });
    const h = c._grab.ids[0]; for (let i = 0; i < c.n; i++) far = Math.max(far, Math.hypot(c.x[i * 3] - c.x[h * 3], c.x[i * 3 + 1] - c.x[h * 3 + 1], c.x[i * 3 + 2] - c.x[h * 3 + 2]));
  }
  ok("tether: a 1.5 m strip lifted fast never stretches past 1.55 m", far < 1.55, "longest " + far.toFixed(3) + " m");
}
// 15. a held spot cannot be dragged into the body
{
  const ball = sphere(0.3, 0, 1, 0, 32), F = new D.BodyField(ball.P, ball.T, 0.015, 0.15);
  const sh = sheet(0.3, 10, 1.4, 0, 0), c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { gap: 0.004 });
  c.grab(0, 1.4, 0, 0.02);
  for (let f = 0; f < 60; f++) { c.moveGrab(0, 1.4 - 0.3 * Math.min(1, f / 40), 0); c.step(1 / 60, { gravity: [0, -9.8, 0], sdf: F, steps: 10 }); }
  const i = c._grab.ids[0], s = [0, 0, 0, 0]; F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s);
  ok("held: a held spot pushed into the body stays on its skin", s[0] > 0.002, "distance " + s[0].toFixed(4));
}
// 15b. pull-through (the page's default): the cloth in your hand goes through the body while you carry it, and once you
// let go the body pushes it back out
{
  const ball = sphere(0.3, 0, 1, 0, 32), F = new D.BodyField(ball.P, ball.T, 0.015, 0.15);
  const sh = sheet(0.3, 10, 1.4, 0, 0), c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { gap: 0.004 }); c.opts.pullThrough = true;
  c.grab(0, 1.4, 0, 0.02);
  for (let f = 0; f < 60; f++) { c.moveGrab(0, 1.4 - 0.2 * Math.min(1, f / 40), 0); c.step(1 / 60, { gravity: [0, -9.8, 0], sdf: F, steps: 10 }); }
  const i = c._grab.ids[0], s = [0, 0, 0, 0]; F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s); const inside = s[0];
  c.release(); for (let f = 0; f < 120; f++) c.step(1 / 60, { gravity: [0, 0, 0], sdf: F, steps: 10 });
  F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s);
  ok("pullthrough: a carried spot goes into the body as far as the hand takes it, and comes out once let go", inside < -0.05 && s[0] > 0.001, "carried " + (inside * 100).toFixed(1) + " cm from the skin, after letting go " + (s[0] * 100).toFixed(1) + " cm");
}
// 16. thinning never welds two separate sheets that lie close (a sleeve against the side)
{
  const a = sheet(0.4, 20, 1, 0, 0), b = sheet(0.4, 20, 1.008, 0, 0);
  const P = new Float32Array(a.P.length * 2); P.set(a.P); P.set(b.P, a.P.length);
  const T = new Uint32Array(a.T.length * 2); T.set(a.T); for (let i = 0; i < b.T.length; i++) T[a.T.length + i] = b.T[i] + a.P.length / 3;
  const pr = D.buildProxy(P, T, 300, 0.02);
  // count joined groups in the net
  const n = pr.P.length / 3, par = new Int32Array(n).map((_, i) => i), r = k => { while (par[k] !== k) k = par[k] = par[par[k]]; return k; };
  for (let t = 0; t < pr.tris.length; t += 3) { par[r(pr.tris[t])] = r(pr.tris[t + 1]); par[r(pr.tris[t + 1])] = r(pr.tris[t + 2]); }
  const groups = new Set(); for (let k = 0; k < n; k++) groups.add(r(k));
  ok("weld: two sheets 8 mm apart stay two pieces", groups.size === 2, groups.size + " groups, " + n + " points");
}
// 17. damping is per second: the same fall at 5 and at 20 substeps
{
  function fall(steps) { const sh = sheet(0.3, 6, 1, 0, 0), c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { damping: 0.02 }); run(c, { gravity: [0, -9.8, 0], steps }, 30); let v = 0; for (let i = 0; i < c.n; i++) v += c.v[i * 3 + 1]; return v / c.n; }
  const a = fall(5), b = fall(20);
  ok("damping: the feel does not change with substeps", Math.abs(a / b - 1) < 0.1, "speed " + a.toFixed(3) + " vs " + b.toFixed(3));
}
// 18. a garment that starts 5 cm inside the body comes out whole
{
  const ball = sphere(0.3, 0, 1, 0, 32), F = new D.BodyField(ball.P, ball.T, 0.015, 0.15);
  const sh = sheet(0.5, 25, 1.25, 0, 0), c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { gap: 0.004, bend: 0.7 });
  const before = F.insideCount(c.x, 0.001);
  run(c, { gravity: [0, 0, 0], sdf: BREAK === "deep" ? null : F, steps: 10, selfHit: true }, 120);
  const after = F.insideCount(c.x, 0.001), w = stretchOf(c);
  ok("put on: a garment 5 cm inside comes out", before > 50 && after === 0, before + " -> " + after);
  ok("put on: it comes out without tearing", w < 1.15, "worst " + ((w - 1) * 100).toFixed(1) + "%");
}
// 19. a small loose part of a garment (a buckle shell) rides along instead of falling off
{
  const a = sheet(0.4, 16, 1, 0, 0), b = sheet(0.05, 2, 1.01, 0.1, 0.1);
  const P = new Float32Array(a.P.length + b.P.length); P.set(a.P); P.set(b.P, a.P.length);
  const T = new Uint32Array(a.T.length + b.T.length); T.set(a.T); for (let i = 0; i < b.T.length; i++) T[a.T.length + i] = b.T[i] + a.P.length / 3;
  const c = new D.Cloth(D.buildProxy(P, T, 5000), { bend: 0.5 });
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) c.pin[c.nearestPoint(x, 1, z)] = 1;
  run(c, { gravity: [0, -9.8, 0], steps: 10 }, 120);
  let lo = Infinity; for (let i = c.n - 9; i < c.n; i++) lo = Math.min(lo, c.x[i * 3 + 1]);
  ok("parts: a small loose part stays with its garment", lo > 0.5, "lowest point of the part " + lo.toFixed(2));
}
// 20. cloth resting on a crumpled layer settles quietly instead of buzzing at the layer's ridges
{
  const ball = sphere(0.3, 0, 1, 0, 32), F = new D.BodyField(ball.P, ball.T, 0.01, 0.12);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const L = [];
  for (let k = 0; k < 3000; k++) { const th = Math.acos(1 - rnd() * 0.6), ph = 2 * Math.PI * rnd(), r = 0.3 + 0.005 + rnd() * 0.025; L.push(r * Math.sin(th) * Math.cos(ph), 1 + r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)); }
  F.addLayer(new Float32Array(L), 0.002, 0.012); F.smoothLayers(0.6);
  const sh = sheet(0.6, 30, 1.45, 0, 0), c = new D.Cloth(D.buildProxy(sh.P, sh.T, 5000), { gap: 0.003, bend: 0.5, friction: 0.5, iters: 2 });
  run(c, { gravity: [0, -9.8, 0], sdf: F, steps: 16, selfHit: true }, 240);
  let fast = 0; for (let i = 0; i < c.n; i++) fast = Math.max(fast, Math.hypot(c.v[i * 3], c.v[i * 3 + 1], c.v[i * 3 + 2]));
  ok("settle: cloth on a crumpled layer settles, no point buzzing faster than 5 cm/s (layer slopes, no bounce)", fast < 0.05, "fastest " + (fast * 1000).toFixed(0) + " mm/s");
}

// 21. a dress narrower than wide hips: it comes straight out through its own surface, each spot on its own side, and
// stays out instead of pulling itself back in and folding into a ball
{
  const ell = (ax, az, y0, y1, seg, rows) => { const P = [], T = []; for (let i = 0; i <= rows; i++) for (let j = 0; j < seg; j++) { const a = 2 * Math.PI * j / seg; P.push(ax * Math.cos(a), y0 + (y1 - y0) * i / rows, az * Math.sin(a)); } return { P, T, seg, rows }; };
  const B = ell(0.2, 0.1, 0.6, 1.6, 48, 20), seg = B.seg, rows = B.rows, BP = B.P, BT = B.T;
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; BT.push(a, c, b, b, c, d); }
  const cb = BP.length / 3; BP.push(0, 0.6, 0); const ct = BP.length / 3; BP.push(0, 1.6, 0);
  for (let j = 0; j < seg; j++) { BT.push(cb, j, (j + 1) % seg); BT.push(ct, rows * seg + (j + 1) % seg, rows * seg + j); }
  const F = new D.BodyField(new Float32Array(BP), new Uint32Array(BT), 0.012, 0.15);
  const tube = ell(0.08, 0.08, 0.9, 1.3, 32, 10), TT = [];
  for (let i = 0; i < tube.rows; i++) for (let j = 0; j < tube.seg; j++) { const a = i * tube.seg + j, b = i * tube.seg + (j + 1) % tube.seg, c = a + tube.seg, d = b + tube.seg; TT.push(a, c, b, b, c, d); }
  const c = new D.Cloth(D.buildProxy(new Float32Array(tube.P), new Uint32Array(TT), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
  const ang0 = []; for (let i = 0; i < c.n; i++) ang0.push(Math.atan2(c.x[i * 3 + 2], c.x[i * 3]));
  const before = F.insideCount(c.x, 0.001);
  c.fitOut(F, { maxDist: 0.3 });
  let worst = 0; for (let i = 0; i < c.n; i++) { let d = Math.abs(Math.atan2(c.x[i * 3 + 2], c.x[i * 3]) - ang0[i]); if (d > Math.PI) d = 2 * Math.PI - d; worst = Math.max(worst, d); }
  ok("fit out: every spot of a dress inside wide hips leaves on its own side (straight out, not to the nearest skin)", before > 100 && worst < 0.2, before + " inside, worst turn " + (worst * 180 / Math.PI).toFixed(0) + " deg");
  run(c, { gravity: [0, 0, 0], sdf: F, steps: 10, selfHit: true }, 60);
  const after = F.insideCount(c.x, 0.001), bx = bbox(c.x);
  ok("fit out: it then holds its new size, all of it out of the body and as wide as the hips", after === 0 && bx.hi[0] - bx.lo[0] > 0.39, after + " inside, width " + (bx.hi[0] - bx.lo[0]).toFixed(3));
  // skin tight: the same dress far too wide (loose all round) comes in to the hips and stays there
  {
    const wide = ell(0.27, 0.17, 0.9, 1.3, 40, 10), WT = [];
    for (let i = 0; i < wide.rows; i++) for (let j = 0; j < wide.seg; j++) { const a = i * wide.seg + j, b = i * wide.seg + (j + 1) % wide.seg, c2 = a + wide.seg, d = b + wide.seg; WT.push(a, c2, b, b, c2, d); }
    const w = new D.Cloth(D.buildProxy(new Float32Array(wide.P), new Uint32Array(WT), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
    w.fitOut(F, { maxDist: 0.3, tight: true, reach: 0.15 });
    run(w, { gravity: [0, 0, 0], sdf: F, steps: 10, selfHit: true }, 60); // (a straight body has no shoulders to hold it up)
    const s4 = [0, 0, 0, 0]; let far = 0; for (let i = 0; i < w.n; i++) { F.sample(w.x[i * 3], w.x[i * 3 + 1], w.x[i * 3 + 2], s4); far = Math.max(far, s4[0]); }
    ok("skin tight: a dress 7 cm too wide hugs the hips (no spot over 1.5 cm off the skin) and stays there", far < 0.015 && F.insideCount(w.x, 0.001) === 0, "farthest " + (far * 100).toFixed(1) + " cm");
  }
  // skin tight on a big skirt set off-centre (as one is placed by hand): it comes round both legs evenly, close all the way
  {
    const legs = [], LT = [];
    for (const lx of [-0.1, 0.1]) { const L = ell(0.07, 0.07, 0.6, 1.6, 32, 20), o = legs.length / 3; for (let i = 0; i < L.P.length; i += 3) legs.push(L.P[i] + lx, L.P[i + 1], L.P[i + 2]);
      for (let i = 0; i < L.rows; i++) for (let j = 0; j < L.seg; j++) { const a = o + i * L.seg + j, b = o + i * L.seg + (j + 1) % L.seg, c2 = a + L.seg, d = b + L.seg; LT.push(a, c2, b, b, c2, d); }
      const cb = legs.length / 3; legs.push(lx, 0.6, 0); const ct = legs.length / 3; legs.push(lx, 1.6, 0);
      for (let j = 0; j < L.seg; j++) { LT.push(cb, o + j, o + (j + 1) % L.seg); LT.push(ct, o + L.rows * L.seg + (j + 1) % L.seg, o + L.rows * L.seg + j); } }
    const FL = new D.BodyField(new Float32Array(legs), new Uint32Array(LT), 0.01, 0.15);
    const sk = ell(0.4, 0.3, 0.9, 1.3, 48, 10), ST = [];
    for (let i = 0; i < sk.P.length; i += 3) sk.P[i + 2] -= 0.06;   // set 6 cm too far back
    for (let i = 0; i < sk.rows; i++) for (let j = 0; j < sk.seg; j++) { const a = i * sk.seg + j, b = i * sk.seg + (j + 1) % sk.seg, c2 = a + sk.seg, d = b + sk.seg; ST.push(a, c2, b, b, c2, d); }
    const k = new D.Cloth(D.buildProxy(new Float32Array(sk.P), new Uint32Array(ST), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
    k.fitOut(FL, { maxDist: 0.3, tight: true, reach: 0.15, smooth: 6 });
    // the hull round the two legs: |x| out to 0.17 at the sides, |z| 0.07 at front and back
    let worst = 0; for (let i = 0; i < k.n; i++) { const px = k.x[i * 3], pz = k.x[i * 3 + 2], ax = Math.abs(px);
      const want = ax > 0.1 ? Math.hypot(ax - 0.1, pz) - 0.074 : Math.abs(pz) - 0.074; worst = Math.max(worst, Math.abs(want)); }
    ok("tube: skin tight brings a big off-centre skirt round both legs evenly, close everywhere (no loose bunch)", worst < 0.02, "worst " + (worst * 100).toFixed(1) + " cm off the skin");
  }
  // the same with a hand hanging beside the hip (a hand has many more points than a leg): the wrap stays centred
  {
    const legs = [], LT = [];
    for (const lx of [-0.1, 0.1]) { const L = ell(0.07, 0.07, 0.6, 1.6, 32, 20), o = legs.length / 3; for (let i = 0; i < L.P.length; i += 3) legs.push(L.P[i] + lx, L.P[i + 1], L.P[i + 2]);
      for (let i = 0; i < L.rows; i++) for (let j = 0; j < L.seg; j++) { const a = o + i * L.seg + j, b = o + i * L.seg + (j + 1) % L.seg, c2 = a + L.seg, d = b + L.seg; LT.push(a, c2, b, b, c2, d); }
      const cb = legs.length / 3; legs.push(lx, 0.6, 0); const ct = legs.length / 3; legs.push(lx, 1.6, 0);
      for (let j = 0; j < L.seg; j++) { LT.push(cb, o + j, o + (j + 1) % L.seg); LT.push(ct, o + L.rows * L.seg + (j + 1) % L.seg, o + L.rows * L.seg + j); } }
    { const L = ell(0.04, 0.04, 0.95, 1.2, 96, 80), o = legs.length / 3; for (let i = 0; i < L.P.length; i += 3) legs.push(L.P[i] + 0.3, L.P[i + 1], L.P[i + 2] + 0.12);
      for (let i = 0; i < L.rows; i++) for (let j = 0; j < L.seg; j++) { const a = o + i * L.seg + j, b = o + i * L.seg + (j + 1) % L.seg, c2 = a + L.seg, d = b + L.seg; LT.push(a, c2, b, b, c2, d); }
      const cb = legs.length / 3; legs.push(0.3, 0.95, 0.12); const ct = legs.length / 3; legs.push(0.3, 1.2, 0.12);
      for (let j = 0; j < L.seg; j++) { LT.push(cb, o + j, o + (j + 1) % L.seg); LT.push(ct, o + L.rows * L.seg + (j + 1) % L.seg, o + L.rows * L.seg + j); } }
    const FL = new D.BodyField(new Float32Array(legs), new Uint32Array(LT), 0.01, 0.15);
    const sk = ell(0.4, 0.3, 0.9, 1.3, 48, 10), ST = [];
    for (let i = 0; i < sk.P.length; i += 3) sk.P[i + 2] -= 0.06;   // set 6 cm too far back
    for (let i = 0; i < sk.rows; i++) for (let j = 0; j < sk.seg; j++) { const a = i * sk.seg + j, b = i * sk.seg + (j + 1) % sk.seg, c2 = a + sk.seg, d = b + sk.seg; ST.push(a, c2, b, b, c2, d); }
    const k = new D.Cloth(D.buildProxy(new Float32Array(sk.P), new Uint32Array(ST), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
    k.fitOut(FL, { maxDist: 0.3, tight: true, reach: 0.15, smooth: 6 });
    // the hull round the two legs: |x| out to 0.17 at the sides, |z| 0.07 at front and back
    let worst = 0; for (let i = 0; i < k.n; i++) { const px = k.x[i * 3], pz = k.x[i * 3 + 2], ax = Math.abs(px);
      const want = ax > 0.1 ? Math.hypot(ax - 0.1, pz) - 0.074 : Math.abs(pz) - 0.074; worst = Math.max(worst, Math.abs(want)); }
    ok("tubeaxis: with a hand hanging beside the hip, the skirt still wraps the legs evenly (the hand does not pull it off-centre)", worst < 0.02, "worst " + (worst * 100).toFixed(1) + " cm off the skin");
  }
  // a small sharp shape (a nipple) finer than the grid: cloth the grid calls outside still shows the skin through it,
  // so the drawn cloth is checked against the skin's own triangles
  {
    const Rr = 0.15, NU = 160, NV = 80, P = [], T = [], bump = (th) => 0.008 * Math.max(0, 1 - th * Rr / 0.006);
    for (let i = 0; i <= NV; i++) for (let j = 0; j < NU; j++) { const th = Math.PI * i / NV, ph = 2 * Math.PI * j / NU, r = Rr + bump(th); P.push(r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th)); }
    for (let i = 0; i < NV; i++) for (let j = 0; j < NU; j++) { const a2 = i * NU + j, b = i * NU + (j + 1) % NU, c2 = a2 + NU, d = b + NU; T.push(a2, c2, b, b, c2, d); }
    const FB = new D.BodyField(new Float32Array(P), new Uint32Array(T), 0.012, 0.1);
    // cloth points over the bump, set where the grid says 1.5 mm out
    const X = [], s = [0, 0, 0, 0];
    for (let u = -0.012; u <= 0.012; u += 0.001) for (let v = -0.012; v <= 0.012; v += 0.001) { const dx = u, dy = v, dz = Math.sqrt(Math.max(0, 1 - u * u - v * v)) ; let lo = 0.1, hi = 0.2; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; FB.sample(dx * m, dy * m, dz * m, s); if (s[0] < 0.0015) lo = m; else hi = m; } X.push(dx * hi, dy * hi, dz * hi); }
    const x = new Float32Array(X), inside = () => { let k = 0; for (let i = 0; i < x.length; i += 3) { const r = Math.hypot(x[i], x[i + 1], x[i + 2]), th = Math.acos(x[i + 2] / r); if (r < Rr + bump(th)) k++; } return k; };
    const k0 = inside(); FB.exactOut(x, 0.0015); const k1 = inside();
    ok("exactskin: cloth over a nipple finer than the grid does not let the skin show through", k0 > 5 && k1 === 0, k0 + " cloth spots inside the skin by the grid alone, " + k1 + " after");
  }
  // the other way round: a nipple standing up between the cloth's points shows through the middle of a face though
  // every cloth point is outside; the cloth round it is lifted over it
  {
    // the nipple stands on the side of a round body (along x), 6 mm high and 6 mm round, finer than the cloth's points
    const Rr = 0.15, NU = 400, NV = 200, P = [], T = [], bump = g => 0.006 * Math.max(0, 1 - g * Rr / 0.006);
    for (let i = 0; i <= NV; i++) for (let j = 0; j < NU; j++) { const th = Math.PI * i / NV, ph = 2 * Math.PI * j / NU, ux = Math.sin(th) * Math.cos(ph), uy = Math.sin(th) * Math.sin(ph), uz = Math.cos(th), r = Rr + bump(Math.acos(Math.max(-1, Math.min(1, ux)))); P.push(r * ux, r * uy, r * uz); }
    for (let i = 0; i < NV; i++) for (let j = 0; j < NU; j++) { const a2 = i * NU + j, b = i * NU + (j + 1) % NU, c2 = a2 + NU, d = b + NU; T.push(a2, c2, b, b, c2, d); }
    const FB = new D.BodyField(new Float32Array(P), new Uint32Array(T), 0.012, 0.1);
    // cloth points 1 cm apart, 2 mm over the round skin, the nipple standing up in the middle of one square
    const X = [], off = [-0.025, -0.015, -0.005, 0.005, 0.015, 0.025];
    for (const u of off) for (const v of off) { const l = Math.hypot(u, v, Rr); X.push(Rr / l * (Rr + 0.002), u / l * (Rr + 0.002), v / l * (Rr + 0.002)); }
    const x = new Float32Array(X), over = () => { // the cloth's height over the tip: the middle of the square round it
      let z = 0; for (const [u, v] of [[2, 2], [2, 3], [3, 2], [3, 3]]) { const i = (u * 6 + v) * 3; z += Math.hypot(x[i], x[i + 1], x[i + 2]) / 4; } return z - (Rr + 0.006); };
    FB.exactOut(x, 0.0015); const o0 = over(); for (let k = 0; k < 3 && FB.tipsOut(x, 0.0015, 0.012); k++); const o1 = over();
    ok("tipsout: a nipple standing up between the cloth's points is covered (the cloth round it is lifted)", o0 < 0 && o1 > 0.001, "cloth over the tip " + (o0 * 1000).toFixed(1) + " mm -> " + (o1 * 1000).toFixed(1) + " mm");
  }
  // where the skin lies nearly flat (a shoulder top, under the bust) the sideways wrap can leave spots in the body:
  // they come out by the nearest skin
  {
    const prof = y => y < 1.0 ? 0.1 : y < 1.05 ? 0.1 + 3 * (y - 1.0) : 0.25, NS = 48, NR = 120, BPp = [], BTp = [];
    for (let i = 0; i <= NR; i++) { const y = 0.7 + 0.7 * i / NR; for (let j = 0; j < NS; j++) { const a = 2 * Math.PI * j / NS; BPp.push(prof(y) * Math.cos(a), y, prof(y) * Math.sin(a)); } }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) { const a = i * NS + j, b = i * NS + (j + 1) % NS, c2 = a + NS, d = b + NS; BTp.push(a, c2, b, b, c2, d); }
    const cb = BPp.length / 3; BPp.push(0, 0.7, 0); const ct = BPp.length / 3; BPp.push(0, 1.4, 0);
    for (let j = 0; j < NS; j++) { BTp.push(cb, j, (j + 1) % NS); BTp.push(ct, NR * NS + (j + 1) % NS, NR * NS + j); }
    const FS = new D.BodyField(new Float32Array(BPp), new Uint32Array(BTp), 0.01, 0.15);
    const sk = ell(0.32, 0.32, 0.85, 1.2, 48, 30), ST = [];
    for (let i = 0; i < sk.rows; i++) for (let j = 0; j < sk.seg; j++) { const a = i * sk.seg + j, b = i * sk.seg + (j + 1) % sk.seg, c2 = a + sk.seg, d = b + sk.seg; ST.push(a, c2, b, b, c2, d); }
    const k = new D.Cloth(D.buildProxy(new Float32Array(sk.P), new Uint32Array(ST), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
    k.fitOut(FS, { maxDist: 0.3, tight: true, reach: 0.15, smooth: 6 });
    let inside = 0; const sm = [0, 0, 0, 0]; for (let i = 0; i < k.n; i++) if (FS.sample(k.x[i * 3], k.x[i * 3 + 1], k.x[i * 3 + 2], sm) && sm[0] < -0.001) inside++;
    ok("tubeout: skin tight over a nearly flat ledge of skin leaves nothing in the body", inside === 0, inside + " spots in the body");
  }
  // skin tight irons out folds: a skirt whose rows fold over each other (a crumple from carrying) comes out even
  {
    const legs = [], LT = [];
    for (const lx of [-0.1, 0.1]) { const L = ell(0.07, 0.07, 0.6, 1.6, 32, 20), o = legs.length / 3; for (let i = 0; i < L.P.length; i += 3) legs.push(L.P[i] + lx, L.P[i + 1], L.P[i + 2]);
      for (let i = 0; i < L.rows; i++) for (let j = 0; j < L.seg; j++) { const a = o + i * L.seg + j, b = o + i * L.seg + (j + 1) % L.seg, c2 = a + L.seg, d = b + L.seg; LT.push(a, c2, b, b, c2, d); }
      const cb = legs.length / 3; legs.push(lx, 0.6, 0); const ct = legs.length / 3; legs.push(lx, 1.6, 0);
      for (let j = 0; j < L.seg; j++) { LT.push(cb, o + j, o + (j + 1) % L.seg); LT.push(ct, o + L.rows * L.seg + (j + 1) % L.seg, o + L.rows * L.seg + j); } }
    const FL = new D.BodyField(new Float32Array(legs), new Uint32Array(LT), 0.01, 0.15);
    const sk = ell(0.3, 0.2, 0.9, 1.3, 48, 10), ST = [];
    for (let i = 0; i < sk.rows; i++) for (let j = 0; j < sk.seg; j++) { const a = i * sk.seg + j, b = i * sk.seg + (j + 1) % sk.seg, c2 = a + sk.seg, d = b + sk.seg; ST.push(a, c2, b, b, c2, d); }
    const k = new D.Cloth(D.buildProxy(new Float32Array(sk.P), new Uint32Array(ST), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
    const rowH = 0.4 / sk.rows; for (let i = 0; i < k.n; i++) if (Math.round((k.x[i * 3 + 1] - 0.9) / rowH) % 2) k.x[i * 3 + 1] += 0.06; // odd rows pushed up past the next row
    // folded = a cloth edge running steeply downhill against the skirt's own up (any edge whose top end sits lower)
    const folds = () => { let f = 0; for (let e = 0; e < k.L.length - (k.nTies || 0); e++) { const a = k.E[e * 2], b = k.E[e * 2 + 1], dy = k.x[b * 3 + 1] - k.x[a * 3 + 1], d0 = k.rest[b * 3 + 1] - k.rest[a * 3 + 1]; if (Math.abs(d0) > 0.02 && dy * d0 < 0) f++; } return f; };
    const f0 = folds(); k.fitOut(FL, { maxDist: 0.3, tight: true, reach: 0.15, smooth: 6 }); const f1 = folds();
    ok("smooth: skin tight irons out a skirt whose rows fold over each other", f0 > 50 && f1 === 0, f0 + " folded edges before, " + f1 + " after");
  }
  // skin tight on a skirt round two legs: the front between the legs stays put instead of being split to either leg
  {
    const legs = [], LT = [];
    for (const lx of [-0.1, 0.1]) { const L = ell(0.07, 0.07, 0.6, 1.6, 32, 20), o = legs.length / 3; for (let i = 0; i < L.P.length; i += 3) legs.push(L.P[i] + lx, L.P[i + 1], L.P[i + 2]);
      for (let i = 0; i < L.rows; i++) for (let j = 0; j < L.seg; j++) { const a = o + i * L.seg + j, b = o + i * L.seg + (j + 1) % L.seg, c2 = a + L.seg, d = b + L.seg; LT.push(a, c2, b, b, c2, d); }
      const cb = legs.length / 3; legs.push(lx, 0.6, 0); const ct = legs.length / 3; legs.push(lx, 1.6, 0);
      for (let j = 0; j < L.seg; j++) { LT.push(cb, o + j, o + (j + 1) % L.seg); LT.push(ct, o + L.rows * L.seg + (j + 1) % L.seg, o + L.rows * L.seg + j); } }
    const FL = new D.BodyField(new Float32Array(legs), new Uint32Array(LT), 0.01, 0.15);
    const sk = ell(0.22, 0.12, 0.9, 1.3, 48, 10), ST = [];
    for (let i = 0; i < sk.rows; i++) for (let j = 0; j < sk.seg; j++) { const a = i * sk.seg + j, b = i * sk.seg + (j + 1) % sk.seg, c2 = a + sk.seg, d = b + sk.seg; ST.push(a, c2, b, b, c2, d); }
    const k = new D.Cloth(D.buildProxy(new Float32Array(sk.P), new Uint32Array(ST), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
    const x0 = k.x.slice(); k.fitOut(FL, { maxDist: 0.3, tight: true, reach: 0.15 });
    // split = a front or back spot pulled in between the legs (the legs' fronts are 7 cm out)
    let split = 0, front = 0, sideIn = 0; for (let i = 0; i < k.n; i++) { if (Math.abs(x0[i * 3]) < 0.03) { front++; if (Math.abs(k.x[i * 3 + 2]) < 0.05) split++; } if (Math.abs(x0[i * 3]) > 0.2 && Math.abs(k.x[i * 3]) < 0.18) sideIn++; }
    if (process.env.DBG) for (let i = 0, c = 0; i < k.n && c < 6; i++) if (Math.abs(x0[i * 3]) < 0.03) { c++; console.log("  dbg", [0,1,2].map(q => x0[i*3+q].toFixed(3)).join(","), "->", [0,1,2].map(q => k.x[i*3+q].toFixed(3)).join(","), FL.axisAt(x0[i*3+1]).map(v=>v.toFixed(3))); }
    ok("skin tight: a skirt round two legs is not split between them (its sides still come in)", front > 4 && split === 0 && sideIn > 4, split + " of " + front + " front spots split, " + sideIn + " side spots in");
  }
  // skin tight irons out a crumpled garment: a dress with 2 cm creases ends up smooth on the hips
  {
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cr = ell(0.19, 0.11, 0.9, 1.3, 40, 12), CT = [];
    for (let i = 0; i < cr.P.length; i += 3) { const r = 1 + (rnd() - 0.5) * 0.25; cr.P[i] *= r; cr.P[i + 2] *= r; cr.P[i + 1] += (rnd() - 0.5) * 0.03; }
    for (let i = 0; i < cr.rows; i++) for (let j = 0; j < cr.seg; j++) { const a = i * cr.seg + j, b = i * cr.seg + (j + 1) % cr.seg, c2 = a + cr.seg, d = b + cr.seg; CT.push(a, c2, b, b, c2, d); }
    const g = new D.Cloth(D.buildProxy(new Float32Array(cr.P), new Uint32Array(CT), 5000), { gap: 0.004, bend: 0.5, iters: 2 });
    g.fitOut(F, { maxDist: 0.3, tight: true, reach: 0.15, smooth: 6 });
    // folds: neighbouring triangles of the net turned more than 45 degrees to each other
    const TN = g.T, nt = TN.length / 3, fnrm = new Float32Array(nt * 3), byE = new Map();
    for (let q = 0; q < nt; q++) { const A = TN[q * 3] * 3, B2 = TN[q * 3 + 1] * 3, C = TN[q * 3 + 2] * 3, X = g.x;
      const ux = X[B2] - X[A], uy = X[B2 + 1] - X[A + 1], uz = X[B2 + 2] - X[A + 2], vx = X[C] - X[A], vy = X[C + 1] - X[A + 1], vz = X[C + 2] - X[A + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; fnrm[q * 3] = nx / l; fnrm[q * 3 + 1] = ny / l; fnrm[q * 3 + 2] = nz / l;
      for (let k2 = 0; k2 < 3; k2++) { const u = TN[q * 3 + k2], v = TN[q * 3 + (k2 + 1) % 3], key = u < v ? u * g.n + v : v * g.n + u; const L2 = byE.get(key); if (L2) L2.push(q); else byE.set(key, [q]); } }
    let folds = 0; for (const L2 of byE.values()) if (L2.length === 2) { const p2 = L2[0] * 3, q2 = L2[1] * 3; if (Math.abs(fnrm[p2] * fnrm[q2] + fnrm[p2 + 1] * fnrm[q2 + 1] + fnrm[p2 + 2] * fnrm[q2 + 2]) < 0.707) folds++; }
    ok("skin tight: a crumpled dress comes out smooth (no folds over 45 degrees)", folds === 0, folds + " folds");
  }
}

// 22. a garment made with thickness (outside and lining 6 mm apart, joined at the hem) acts as one sheet: the net is
// one layer and, draped over a ball, the lining stays under the outside everywhere instead of tangling with it
{
  const R = 24, w = 0.6, gap = 0.006, P = [], T = [];
  for (const [y, flip] of [[1.45, false], [1.45 - gap, true]]) { const o = P.length / 3; for (let i = 0; i <= R; i++) for (let j = 0; j <= R; j++) P.push(-w / 2 + w * j / R, y, -w / 2 + w * i / R);
    for (let i = 0; i < R; i++) for (let j = 0; j < R; j++) { const a = o + i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1; if (flip) T.push(a, b, c, b, d, c); else T.push(a, c, b, b, c, d); } }
  const nIn = (R + 1) * (R + 1);
  for (let i = 0; i < R; i++) { const a = i * (R + 1) + R, c = (i + 1) * (R + 1) + R; T.push(a, c, nIn + a, c, nIn + c, nIn + a); } // the rolled hem along one side
  const pr = D.buildProxy(new Float32Array(P), new Uint32Array(T), 5000, 0, BREAK === "wall" ? 0 : 0.012);
  const single = D.buildProxy(new Float32Array(P.slice(0, nIn * 3)), new Uint32Array(T.slice(0, R * R * 6)), 5000, 0, 0.012).P.length / 3;
  const ball = sphere(0.3, 0, 1, 0, 24), F = new D.BodyField(ball.P, ball.T, 0.012, 0.15);
  const c = new D.Cloth(pr, { gap: 0.004, bend: 0.6, iters: 2 });
  run(c, { gravity: [0, -9.8, 0], sdf: F, steps: 12, selfHit: true }, 150);
  const X = new Float32Array(P); D.applyBind(X, D.bindMesh(new Float32Array(P), pr), c.x, pr.tris);
  let wrong = 0, near = 0; for (let i = 0; i < nIn; i++) { const o = Math.hypot(X[i * 3], X[i * 3 + 1] - 1, X[i * 3 + 2]), n2 = Math.hypot(X[(nIn + i) * 3], X[(nIn + i) * 3 + 1] - 1, X[(nIn + i) * 3 + 2]); if (o < 0.45) { near++; if (n2 > o + 0.001) wrong++; } }
  ok("thick cloth: the outside and lining become one sheet in the net", pr.P.length / 3 <= single * 1.1, (pr.P.length / 3) + " net points (one wall alone: " + single + ")");
  ok("thick cloth: draped over a ball, the lining stays under the outside everywhere", near > 50 && wrong === 0, wrong + " of " + near + " spots with the lining outside");
}

// Smooth riding: the fine cloth 3 mm off a coarse net folded 90 degrees along one net edge stays one piece over the fold
// (pulled by the hand, a net bent sharply showed the fine cloth as shards: each point turned with its own net triangle)
{
  const NP = [], NT = [], nx = 5, ny = 3, s = 0.02; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) NP.push(i * s, 0, j * s);
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; NT.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
  const FP = [], m = 81; for (let j = 0; j < 41; j++) for (let i = 0; i < m; i++) FP.push(i * 0.001, 0.003, j * 0.001);
  const P = new Float32Array(NP), of = new Int32Array(FP.length / 3); for (let k = 0; k < of.length; k++) { let bd = 1e9; for (let v = 0; v < P.length / 3; v++) { const d = (P[v * 3] - FP[k * 3]) ** 2 + (P[v * 3 + 2] - FP[k * 3 + 2]) ** 2; if (d < bd) { bd = d; of[k] = v; } } }
  const proxy = { P, tris: new Uint32Array(NT), of }, bind = D.bindMesh(new Float32Array(FP), proxy, true);
  // fold: points past x = 4 cm turn 90 degrees down about the line x = 4 cm
  const X = new Float32Array(P); for (let v = 0; v < X.length / 3; v++) if (X[v * 3] > 0.04 + 1e-9) { const d = X[v * 3] - 0.04; X[v * 3] = 0.04; X[v * 3 + 1] = -d; }
  const out = new Float32Array(FP.length); D.applyBind(out, bind, X, proxy.tris);
  let gap = 0; for (let j = 0; j < 41; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i, b = a + 1; gap = Math.max(gap, Math.hypot(out[a * 3] - out[b * 3], out[a * 3 + 1] - out[b * 3 + 1], out[a * 3 + 2] - out[b * 3 + 2])); }
  ok("smoothbind: fine cloth 3 mm off a net folded 90 degrees stays joined over the fold (neighbours 1 mm apart stay under 2 mm apart)", gap < 0.002, (gap * 1000).toFixed(2) + " mm widest step");
}
// Hem memory: a hem folded right back under (160 degrees, its last three rows) springs back out flat when let go
{
  const P = [], T = [], N = 21, s = 0.01; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) P.push(i * s, 0, j * s);
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; T.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
  const c = new D.Cloth({ P: new Float32Array(P), tris: new Uint32Array(T) }, { bend: 0.6 }), x = c.x, A = 160 * Math.PI / 180; c.hemFromCurrent();   // fitted as it is
  for (let i = 0; i < c.n; i++) { const z = x[i * 3 + 2] - 0.17; if (z > 1e-9) { x[i * 3 + 2] = 0.17 + z * Math.cos(A); x[i * 3 + 1] = -z * Math.sin(A); } } c.prev.set(x);
  run(c, { gravity: [0, 0, 0], steps: 10 }, 240);
  let hy = 0, hz = 0; for (let i = 0; i < N; i++) { const k = (N - 1) * N + i; hy = Math.max(hy, Math.abs(x[k * 3 + 1])); hz += x[k * 3 + 2] / N; }
  ok("hem: a hem folded back under springs out again (its edge back past 19 cm of 20, under 2.5 cm off flat)", hz > 0.19 && hy < 0.025, "edge at " + (hz * 100).toFixed(2) + " cm, " + (hy * 100).toFixed(2) + " cm off flat");
  // and the cloth left alone stays as it was
  const c2 = new D.Cloth({ P: new Float32Array(P), tris: new Uint32Array(T) }, { bend: 0.6 }); c2.hemFromCurrent(); run(c2, { gravity: [0, 0, 0], steps: 10 }, 120); let d = 0; for (let i = 0; i < c2.x.length; i++) d = Math.max(d, Math.abs(c2.x[i] - P[i]));
  ok("hemstill: cloth left alone does not creep (under 0.5 mm in two seconds)", d < 0.0005, (d * 1000).toFixed(3) + " mm");
}
console.log("\n" + pass + " passed, " + fail + " failed" + (BREAK ? "  (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
