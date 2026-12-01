// Boots (fitting plan step 8): node test/fit_boot_checks.js   (BREAK=<name>: oldboot bootpair noshear noease nofootmove skinsign must each fail)
// Synthetic only (test/fit_fixtures.js): two-wall boots 6 mm off the leg (128 x 64, about 33,000 faces each) built round the test body's legs.
// drawn: a boot that already fits is left as it is (only stood 3 mm into the ground). pair: both boots cut as one piece,
// drawn 2 cm off the ground with each shaft 1.5 cm out to its side: each goes to its own leg. lean: a boot drawn for a leg leaning 2.5 cm out (as when carried from
// another body): the shin came out of its shaft; the shear brings the shaft over the shin. tight: a boot 7 mm too narrow over
// a band of the calf: eased out there, both walls alike. off: the whole boot drawn 3 cm in towards
// the other leg: moved level over its foot. Each on the man and on a child.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const X = require("./fit_fixtures.js"), K = require("../fit_core.js");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const f = (v, d) => (+v).toFixed(d === undefined ? 1 : d);
const join = (a, b) => { const P = new Float32Array(a.P.length + b.P.length); P.set(a.P); P.set(b.P, a.P.length); const T = new Uint32Array(a.T.length + b.T.length); T.set(a.T); for (let i = 0; i < b.T.length; i++) T[a.T.length + i] = b.T[i] + a.P.length / 3; return { P, T }; };
const res = { drawn: [], pair: [], lean: [], tight: [], off: [], sign: [], secs: [] }, base = {}, baseIn = {};
for (const kind of ["man", "child"]) {
  const B = X.body(kind), u = B.u, H = B.H, ly = B.L.ly, legs = K.legMarks(B.F, u, B.BP);
  // (judged on a 4 mm field: the 1 cm one the page builds is off by millimetres on the child's thin shins, a fifth of its cell)
  const D = require("../drape_core.js"), F4 = new D.BodyField(B.BP, B.BT, 0.004 * u, 0.15 * u);
  const bootL = X.boot(B, 1, 128, 64, -0.003, 0.006, true), bootR = X.boot(B, -1, 128, 64, -0.003, 0.006, true), n = bootL.P.length / 3, nR = bootR.P.length / 3;
  // the skin a boot is judged against: its own leg above the sole (the fixture boots have no sole: the foot's underside is
  // open to the ground; the other leg is not under it)
  const legOf = (x, y, z) => { let best = -1, bd = Infinity; legs.legs.forEach((L, k) => { let r = null, d0 = Infinity; for (const q of L.rows) { const d = Math.abs(q.y - y); if (d < d0) { d0 = d; r = q; } } if (!r || d0 > legs.step) return; const d = Math.hypot(r.c[0] - x, r.c[1] - z); if (d < bd) { bd = d; best = k; } }); return best; };
  const legPts = [0, 1].map(k => { const o = []; for (let i = 0; i < B.BP.length; i += 3) if (B.BP[i + 1] > ly + 0.02 * H && B.BP[i + 1] < ly + 0.3 * H && legOf(B.BP[i], B.BP[i + 1], B.BP[i + 2]) === k) o.push(B.BP[i], B.BP[i + 1], B.BP[i + 2]); return new Float32Array(o); });
  const legOfBoot = P => { let x = 0, y = 0, z = 0, c = 0; for (let i = 0; i < P.length; i += 3) { x += P[i]; y += P[i + 1]; z += P[i + 2]; c++; } return legOf(x / c, Math.min(y / c, ly + 0.15 * H), z / c); };
  // the rim's gap: the inner wall's distance from the skin in the boot's top 1.5 cm (per 64 angles round its middle, the nearest), its median
  const rimGap = P => { let top = -Infinity, cx = 0, cz = 0, c = 0; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]); for (let i = 0; i < P.length; i += 3) if (P[i + 1] > top - 0.015 * u) { cx += P[i]; cz += P[i + 2]; c++; }
    cx /= c; cz /= c; const best = new Float64Array(64).fill(Infinity), s = [0, 0, 0, 0];
    for (let i = 0; i < P.length; i += 3) { if (P[i + 1] <= top - 0.015 * u) continue; B.F.sample(P[i], P[i + 1], P[i + 2], s); const a = Math.min(63, Math.floor((Math.atan2(P[i + 2] - cz, P[i] - cx) + Math.PI) / (2 * Math.PI) * 64)); best[a] = Math.min(best[a], s[0]); }
    const v = Array.from(best).filter(isFinite).sort((a, b) => a - b); return 1000 * v[v.length >> 1] / u; };
  const fit = q => { const t0 = Date.now(); const r = K.fitWorn({ kind: "footwear", P: q.P, T: q.T, u, body: { P: B.BP, T: B.BT, field: F4, H } }); r.secs = (Date.now() - t0) / 1000; return r; };
  const M = (P, src, T) => Object.assign(K.measureWorn({ P, src, T, u, field: F4, under: [legPts[legOfBoot(P)]] }), { rim: rimGap(P) });
  // (the sole's height over its own foot's lowest point: the test body's right foot stands about 1 cm off the floor)
  const low = (P, a, b) => { let m = Infinity, x = 0, z = 0; for (let i = a; i < b; i++) { m = Math.min(m, P[i * 3 + 1]); x += P[i * 3]; z += P[i * 3 + 2]; } x /= b - a; z /= b - a;
    let best = null, bd = Infinity; for (const L of legs.legs) { const r = L.rows[L.rows.length - 1], d = Math.hypot(r.c[0] - x, r.c[1] - z); if (d < bd) { bd = d; best = L; } } return 1000 * (m - best.sole) / u; };
  // (what the fixture itself leaves showing or inside as built: a cell or two, and a few points at the instep between its
  // rings, where the body field reads the top of the foot; no fit may sink more, or show more than one cell more: a boot moved
  // 3 cm and back over its foot lands 0.4 mm off where it was built, and one cell shows)
  { const m = M(bootL.P, bootL.P, bootL.T), mr = M(bootR.P, bootR.P, bootR.T); base[kind] = m.show; baseIn[kind] = m.inside; base[kind + "R"] = mr.show; baseIn[kind + "R"] = mr.inside; }
  // sign: the exact skin reading's side, at each boot point and 0.5 mm from it four ways, against the 4 mm field's, where the
  // field reads more than 3 mm either side (the off boot, landed 0.45 mm from where it was built, read 6 mm inside at a corner of the shin)
  { const sk = K.skinNear(B.BP, B.BT, ly + 0.4 * H, u), a = [0, 0, 0, 0], b = [0, 0, 0, 0], J = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]; let n0 = 0, bad = 0;
    for (const Q of [bootL.P, bootR.P]) for (let i = 0; i < Q.length; i += 3) for (const j of J) { const x = Q[i] + j[0] * 0.0005 * u, y = Q[i + 1], z = Q[i + 2] + j[1] * 0.0005 * u;
      F4.sample(x, y, z, a); if (Math.abs(a[0]) < 0.003 * u || !sk(x, y, z, b)) continue; n0++; if (Math.sign(a[0]) !== Math.sign(b[0])) bad++; }
    res.sign.push({ kind, n: n0, bad }); }
  // drawn
  { const r = fit(bootL), m = M(r.P, bootL.P, bootL.T); let mv = 0; const dy = (low(r.P, 0, n) - low(bootL.P, 0, n)) / 1000 * u;
    for (let i = 0; i < n; i++) mv = Math.max(mv, Math.hypot(r.P[i * 3] - bootL.P[i * 3], r.P[i * 3 + 1] - dy - bootL.P[i * 3 + 1], r.P[i * 3 + 2] - bootL.P[i * 3 + 2]));
    res.drawn.push({ kind, m, mv: 1000 * mv / u, sole: low(r.P, 0, n), method: r.method, fb: r.fellBack }); res.secs.push(r.secs); }
  // pair: one piece, 2 cm up
  { const pr = join(bootL, bootR); let top = -Infinity; for (let i = 1; i < pr.P.length; i += 3) top = Math.max(top, pr.P[i]);
    // (each shaft also drawn 1.5 cm out to its own side, so the two need opposite shears: one boot made of both cannot take both)
    for (let i = 0; i < pr.P.length; i += 3) { const t = Math.max(0, Math.min(1, (pr.P[i + 1] - (ly + 0.08 * H)) / (top - ly - 0.08 * H))); pr.P[i] += (i < n * 3 ? 1 : -1) * 0.015 * u * t * (H / 1.33); pr.P[i + 1] += 0.02 * u; }
    const r = fit(pr);
    const half = (Q, s) => s ? Q.slice(0, n * 3) : Q.slice(n * 3);
    const ms = [true, false].map(s => M(half(r.P, s), half(pr.P, s), s ? bootL.T : bootR.T));
    res.pair.push({ kind, ms, soles: [low(r.P, 0, n), low(r.P, n, n + nR)], method: r.method + (r.fellBack ? ': ' + r.fellBack : '') }); }
  // lean: the shaft drawn 2.5 cm out (to the figure's side), from nothing at 8% of the height to all of it at the top
  { const q = { P: new Float32Array(bootL.P), T: bootL.T }; let top = -Infinity; for (let i = 1; i < q.P.length; i += 3) top = Math.max(top, q.P[i]);
    for (let i = 0; i < q.P.length; i += 3) { const t = Math.max(0, Math.min(1, (q.P[i + 1] - (ly + 0.08 * H)) / (top - ly - 0.08 * H))); q.P[i] += 0.025 * u * t * (H / 1.33); }
    const m0 = M(q.P, q.P, q.T), r = fit(q), m = M(r.P, q.P, q.T); res.lean.push({ kind, m0, m, method: r.method + (r.fellBack ? ': ' + r.fellBack : '') }); }
  // off: the whole boot drawn 3 cm in towards the other leg (Tobb's boots were drawn on legs nearer each other than his body's)
  { const q = { P: new Float32Array(bootL.P), T: bootL.T }; for (let i = 0; i < q.P.length; i += 3) q.P[i] -= 0.03 * u * (H / 1.33);
    const m0 = M(q.P, q.P, q.T), r = fit(q), m = M(r.P, q.P, q.T); res.off.push({ kind, m0, m, method: r.method + (r.fellBack ? ': ' + r.fellBack : '') }); }
  // tight: 7 mm narrower over 10-18% of the height (both walls), blended over 1.5 cm
  { const q = { P: new Float32Array(bootL.P), T: bootL.T }; const y0 = ly + 0.10 * H, y1 = ly + 0.18 * H, bl = 0.015 * u;
    bootL.rings.forEach((g, k) => { const w = Math.max(0, Math.min(1, (g.y - y0 + bl) / bl, (y1 + bl - g.y) / bl)); if (!w) return;
      for (let a = 0; a < bootL.NA; a++) for (let wl = 0; wl < 2; wl++) { const i = ((k * bootL.NA + a) * 2 + wl) * 3, dx = q.P[i] - g.c[0], dz = q.P[i + 2] - g.c[1], r = Math.hypot(dx, dz), s = (r - 0.007 * u * w) / r; q.P[i] = g.c[0] + dx * s; q.P[i + 2] = g.c[1] + dz * s; } });
    const m0 = M(q.P, q.P, q.T), r = fit(q), m = M(r.P, q.P, q.T); res.tight.push({ kind, m0, m, method: r.method + (r.fellBack ? ': ' + r.fellBack : '') }); }
}
const line = m => "inside " + m.inside + ", showing " + m.show + " of " + m.cells + ", rim gap " + f(m.rim) + " mm, stretch p95/max " + f(100 * m.stretchP95) + "/" + f(100 * m.stretchMax) + "%, wall p95 " + f(100 * m.thickP95) + "%, flipped " + m.flipped + ", parts " + m.parts + "/" + m.partsSrc;
const good = (m, kind, cap) => m.inside <= baseIn[kind] && m.show <= base[kind] + 1 && m.stretchP95 <= (cap || 0.08) && m.stretchMax <= 0.25 && m.thickP95 <= 0.10 && m.flipped === 0 && m.parts === m.partsSrc && m.rim <= 15;
ok("drawn: a boot that already fits is left as drawn (moved 1 mm or less besides standing it in the ground), nothing showing",
  res.drawn.every(d => d.mv <= 1 && good(d.m, d.kind)), res.drawn.map(d => d.kind + ": moved " + f(d.mv) + " mm, " + line(d.m) + " [" + d.method + (d.fb ? ": " + d.fb : "") + "]").join(" | "));
ok("sole: every sole stands 3 mm under its own foot, into the ground (within 1 mm), the pair's too, drawn 2 cm up",
  res.drawn.every(d => Math.abs(d.sole + 3) <= 1) && res.pair.every(p => p.soles.every(s => Math.abs(s + 3) <= 1)), res.drawn.map(d => d.kind + " " + f(d.sole)).concat(res.pair.map(p => p.kind + " pair " + p.soles.map(s => f(s)).join("/"))).join(", ") + " mm");
ok("pair: two boots cut as one piece, both shafts drawn out to their sides, each go on their own leg: nothing showing, nothing inside, whole (breaks bootpair, oldboot)",
  res.pair.every(p => good(p.ms[0], p.kind) && good(p.ms[1], p.kind + "R")), res.pair.map(p => p.kind + ": " + p.ms.map(line).join(" / ") + " [" + p.method + "]").join(" | "));
ok("lean: a shaft drawn 2.5 cm off the shin is brought over it: the leg showed, now none, stretch p95 8% or less, walls kept (breaks noshear, oldboot)",
  res.lean.every(l => l.m0.show > base[l.kind] && good(l.m, l.kind)), res.lean.map(l => l.kind + ": before " + line(l.m0) + " -> " + line(l.m) + " [" + l.method + "]").join(" | "));
ok("tight: a boot 7 mm narrower at the calf (1 mm into the leg) is eased out there: it went into the leg, now nothing inside or showing, walls kept, stretch p95 12% or less (it must grow about 3 mm round a 3 cm child's calf: 10%; the plan's 8% held for the man) (breaks noease, oldboot)",
  res.tight.every(l => l.m0.inside > baseIn[l.kind] && good(l.m, l.kind, 0.12)), res.tight.map(l => l.kind + ": before " + line(l.m0) + " -> " + line(l.m) + " [" + l.method + "]").join(" | "));
console.log("(the fixture boots as built show " + JSON.stringify(base) + " cells, " + JSON.stringify(baseIn) + " points inside)");
ok("off: a boot drawn 3 cm off its leg, foot and all, is moved over its foot: the leg showed, now none, nothing inside, whole (breaks nofootmove, oldboot)",
  res.off.every(l => l.m0.show > base[l.kind] && good(l.m, l.kind)), res.off.map(l => l.kind + ": before " + line(l.m0) + " -> " + line(l.m) + " [" + l.method + "]").join(" | "));
ok("sign: the exact skin reading puts every boot point on the same side of the skin as the body's field does, and 0.5 mm from each (break skinsign)",
  res.sign.every(r => r.bad === 0 && r.n > 10000), res.sign.map(r => r.kind + ": " + r.bad + " of " + r.n + " read on the wrong side").join(", "));
const mx = Math.max(...res.secs);
ok("time: a 33,000-face boot fits in 10 s or less", mx <= 10, "slowest " + f(mx, 2) + " s");
console.log(fail ? fail + " boot check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " boot checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
