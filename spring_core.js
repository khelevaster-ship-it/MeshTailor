// spring_core.js: the one spring rule for swinging hair and cloth, shared by MeshTailor, MeshBarber and (as C++) the game
// (villager swing plan, 18 Dec 2026, claude.ai/artifact/H9NdP1msCYwC15Svdi2aRi; this file's home is MeshTailor, the suite's
// shared files, and MeshBarber syncs and pins it).
//   - The rule is the approved hair movement (hair plan stage 3, Reel F, approved 27 Nov 2026), its C++ core hair_spring.h
//     line for line, copied unchanged out of MeshBarber's hair/spring.js: each bone's tip keeps its own velocity (damped
//     against the root's own move by the share `drag`), is pulled toward its rest direction turned toward "down" by the share
//     `gravity` (so at rest it keeps exactly its made shape) with `stiffness`, keeps its length, and its tip and middle are
//     pushed out of capsules (bone radius `radius`, or per bone; never closer than a per bone and capsule limit). Fixed step
//     1/120 s whatever the frame rate (a 60 Hz game frame runs two).
//   - Added for the swing plan, each OFF unless chain.ext sets it, so the approved numbers are unchanged with it unset:
//     ext.wind (an acceleration, metres/s^2, added to the tip before its length is restored), ext.cone (radians: the bone kept
//     within that angle of its rest direction as its parent now carries it, so nothing flips through the body), ext.ground
//     ({ at, up }: the tip kept its radius above the ground plane under the figure).
//   - Params p = [stiffness, gravity, drag, radius]. Vectors are [x, y, z] in any one right-handed frame, metres.
// setBreak(name) breaks one part on purpose for a check: nodrag, nocaps (MeshBarber's), nowind, nocone, noground.
(function springCoreSource(root) {
  "use strict";
  let brk = "";
  const DT = 1 / 120, KAIR = 0.002;   // KAIR: the air's small drag on the root's own move, as the C++ core
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.sqrt(dot(a, a)), norm = a => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0]; };
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const conj = q => [-q[0], -q[1], -q[2], q[3]];
  const rot = (q, v) => { const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2.0); return add(add(v, mul(t, q[3])), cross(u, t)); };
  const qnorm = q => { const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]); return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
  function fromTo(a, b) {
    const d = dot(a, b), c = cross(a, b);
    if (d < -0.999999) { const ax = norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])); return [ax[0], ax[1], ax[2], 0]; }
    return qnorm([c[0], c[1], c[2], 1.0 + d]);
  }
  function qpow(q, w) {
    if (q[3] < 0) q = [-q[0], -q[1], -q[2], -q[3]];
    const s = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]); if (s < 1e-12) return [0, 0, 0, 1];
    const a = Math.atan2(s, q[3]) * w, k = Math.sin(a) / s; return [q[0] * k, q[1] * k, q[2] * k, Math.cos(a)];
  }
  class Chain {
    // rest data in the root frame (carried rigidly by the head): restRot[i], restPos[i] (bone i > 0: [0, len[i-1], 0]), len[i];
    // p = [stiffness, gravity, drag, radius]; capLimit: per bone and capsule (bone-major), or null; boneRadius per bone, or null
    constructor(restRot, restPos, lens, p, capLimit, boneRadius) { Object.assign(this, { restRot, restPos, len: lens, p, capLimit, boneRadius }); }
    n() { return this.len.length; }
    init(R0, t0, gRestWorld) {
      const N = this.n(); this.gRest = []; this.tail = []; this.prev = []; this.outRot = []; this.outPos = [];
      let pr = R0, pp = t0; this.lastRoot = t0;
      for (let i = 0; i < N; ++i) {
        this.gRest[i] = rot(conj(pr), gRestWorld);
        const h = add(pp, rot(pr, this.restPos[i])), r = qmul(pr, this.restRot[i]);
        this.tail[i] = add(h, rot(r, [0, this.len[i], 0])); this.prev[i] = this.tail[i]; this.outRot[i] = r; this.outPos[i] = h; pr = r; pp = h;
      }
    }
    step(dt, R0, t0, g, caps) {
      const p = this.p, nK = caps.length; let pr = R0, pp = t0;
      for (let i = 0; i < this.n(); ++i) {
        const h = add(pp, rot(pr, this.restPos[i])), rig = qmul(pr, this.restRot[i]), dRig = rot(rig, [0, 1, 0]);
        const cur = this.tail[i], vRoot = sub(t0, this.lastRoot);
        const vel = brk === "nodrag" ? sub(cur, this.prev[i]) : add(mul(vRoot, 1.0 - KAIR), mul(sub(sub(cur, this.prev[i]), vRoot), 1.0 - p[2]));
        const qd = qpow(fromTo(rot(pr, this.gRest[i]), g), p[1]), dT = rot(qd, dRig);
        let nx = add(add(cur, vel), mul(dT, p[0] * dt));
        const X = this.ext; if (X && X.wind && brk !== "nowind") nx = add(nx, mul(X.wind, dt * dt));
        nx = add(h, mul(norm(sub(nx, h)), this.len[i]));
        if (X && X.cone > 0 && brk !== "nocone") { const dn = norm(sub(nx, h)), c = dot(dn, dRig), cmax = Math.cos(X.cone);
          if (c < cmax) { const qa = qpow(fromTo(dRig, dn), X.cone / Math.acos(Math.max(-1, Math.min(1, c)))); nx = add(h, mul(rot(qa, dRig), this.len[i])); } }
        if (brk !== "nocaps") for (let c = 0; c < nK; ++c) {
          const K = caps[c], ab = sub(K.b, K.a); let t = dot(sub(nx, K.a), ab) / Math.max(dot(ab, ab), 1e-12);
          t = t < 0 ? 0 : (t > 1 ? 1 : t); const q = add(K.a, mul(ab, t)), d = sub(nx, q), dl = len(d);
          let rr = K.r + (this.boneRadius ? this.boneRadius[i] : p[3]);
          if (this.capLimit && this.capLimit[i * nK + c] < rr) rr = this.capLimit[i * nK + c];
          if (dl < rr) { nx = add(q, mul(norm(d), rr)); nx = add(h, mul(norm(sub(nx, h)), this.len[i])); }
          const m = mul(add(h, nx), 0.5); let tm = dot(sub(m, K.a), ab) / Math.max(dot(ab, ab), 1e-12);
          tm = tm < 0 ? 0 : (tm > 1 ? 1 : tm); const qm = add(K.a, mul(ab, tm)), dm = sub(m, qm), dml = len(dm);
          if (dml < rr) { nx = add(nx, mul(norm(dm), 2.0 * (rr - dml))); nx = add(h, mul(norm(sub(nx, h)), this.len[i])); }
        }
        if (X && X.ground && brk !== "noground") { const G = X.ground, r0 = this.boneRadius ? this.boneRadius[i] : p[3], ht = dot(sub(nx, G.at), G.up) - r0;
          // (lifted, then turned about the joint so its length is kept and its tip still clears: the part along "up" raised to
          // the least that clears, the rest of the direction keeps its heading; restoring the length straight after the lift put the
          // tip back under the plane, 14 mm in the crouch case)
          if (ht < 0) { const d0 = norm(sub(nx, h)), L = this.len[i], need = (r0 - dot(sub(h, G.at), G.up)) / L, up0 = dot(d0, G.up);
            if (up0 < need) { const upw = Math.min(1, need), side = sub(d0, mul(G.up, up0)), sl = len(side), sideN = sl > 1e-12 ? mul(side, 1 / sl) : norm(cross(G.up, [1, 0, 0]));
              nx = add(h, mul(add(mul(G.up, upw), mul(sideN, Math.sqrt(Math.max(0, 1 - upw * upw)))), L)); } } }
        this.prev[i] = cur; this.tail[i] = nx;
        const r = qnorm(qmul(fromTo(dRig, norm(sub(nx, h))), rig)); this.outRot[i] = r; this.outPos[i] = h; pr = r; pp = h;
      }
      this.lastRoot = t0;
    }
  }
  // FNV-1a over the doubles' bytes (little-endian), as the core's Fingerprint
  function fingerprint(arr) {
    const b = new Uint8Array(Float64Array.from(arr).buffer); let h = 0xcbf29ce484222325n; const P = 0x100000001b3n, M = (1n << 64n) - 1n;
    for (let i = 0; i < b.length; i++) { h ^= BigInt(b[i]); h = (h * P) & M; }
    return h.toString(16).padStart(16, "0");
  }

  const api = { DT, KAIR, Chain, fingerprint, add, sub, mul, dot, cross, len, norm, qmul, conj, rot, qnorm, fromTo, qpow, setBreak: b => { brk = b || ""; } };
  if (typeof module === "object" && module.exports) module.exports = api; else root.SpringCore = api;
})(typeof window !== "undefined" ? window : globalThis);
