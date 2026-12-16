#!/usr/bin/env python3
"""The game skeleton's twist and helper bones, worked out from its main bones (reference code, numpy only).

An animation (or a pose) sets the main bones. The shoulder girdle rule turns the collarbones from the arms, then the 16 twist bones and the 51 helper bones are not keyed: they follow
from the main bones by the rules in skeleton_rules.json, as written out in SKELETON.md. This file is that rule as
code, so a person or an AI helper can port it to any engine.

  import numpy as np, skeleton_rules as sr
  rules = sr.load("skeleton_rules.json")
  G = ...                      # (frames, bones, 4, 4) world matrices; only the main bones need to be right
  G = sr.fill_girdle(G, rules) # turns the collarbones so the shoulders follow the arms (first)
  G = sr.fill_twist(G, rules)  # writes the twist bones
  G = sr.fill_helpers(G, rules, tscale=sr.tscale_for(rules, body_height_m))

Every matrix here is in the rules' frame: metres, front +x, left +y, up +z, and each bone's 3x3 carries a 0.01 scale
(as the rest matrices in skeleton_rules.json do). A glTF file is Y up (x left, y up, z front): turn a glTF world
matrix Mg into this frame with C4.T @ Mg, where C4 is the 4x4 of C = [[0,1,0],[0,0,1],[1,0,0]] (see SKELETON.md, "Frames").
"""
import json
import numpy as np


def load(path):
    r = json.load(open(path))
    r["names"] = [b["name"] for b in r["bones"]]
    r["ix"] = {n: i for i, n in enumerate(r["names"])}
    r["rest"] = np.array([b["rest"] for b in r["bones"]], float)
    return r


def tscale_for(rules, height_m):
    """the helper shift scale for a body of this height (the helpers' shifts were measured on the reference body)"""
    return rules["tscale"] * height_m / rules["reference_height_m"]


def rotx(a):
    a = np.asarray(a, float); o = np.zeros(a.shape + (3, 3)); c, s = np.cos(a), np.sin(a)
    o[..., 0, 0] = 1; o[..., 1, 1] = c; o[..., 2, 2] = c; o[..., 1, 2] = -s; o[..., 2, 1] = s
    return o


def wrap(a):
    return (a + np.pi) % (2 * np.pi) - np.pi


def turns(G, rules):
    """D: each bone's turn from its rest pose, in the world (frames, bones, 3, 3); M: the full matrix G @ rest^-1"""
    M = np.asarray(G, float) @ np.linalg.inv(rules["rest"])[None]
    return M[:, :, :3, :3], M


def roll(kind, r, Dseg, Doth):
    """a limb's roll angle per frame, and how well it is defined (0 = not at all, 1 = fully)"""
    A, B = np.asarray(r["A"], float), np.asarray(r["B"], float)
    if kind == "root":   # upper arm, thigh: the segment against its parent
        M = A.T @ np.einsum("nji,njk->nik", Doth, Dseg) @ B
        return np.arctan2(M[:, 2, 1], M[:, 2, 2]), np.hypot(M[:, 2, 1], M[:, 2, 2])
    M = A.T @ np.einsum("nji,njk->nik", Dseg, Doth) @ B
    if kind == "wrist":  # forearm: the hand against the forearm
        return np.arctan2(M[:, 2, 1], M[:, 1, 1]), np.hypot(M[:, 2, 1], M[:, 1, 1])
    # "ankle" (calf): the foot against the calf, the roll taken about the heel axis
    p = np.asarray(r["p"], float); q = np.einsum("nij,j->ni", M, np.array([1.0, 0, 0]))
    Rr = np.hypot(p[0], p[1]); dl = np.arctan2(p[1], p[0]); b = np.arccos(np.clip(q[:, 0] / Rr, -1, 1)) - dl
    vy = p[0] * np.sin(b) + p[1] * np.cos(b); vz = p[2]
    return wrap(np.arctan2(q[:, 2], q[:, 1]) - np.arctan2(vz, vy)), np.hypot(q[:, 2], q[:, 1])


def steady(da, q, qmin=0.1):
    """where a roll is poorly defined (the wrist or hip turned a right angle off its frame) it is taken from the
    nearest well defined frames in time instead"""
    ok = q >= qmin
    if ok.all() or not ok.any():
        return da if ok.all() else np.zeros_like(da)
    i = np.arange(len(da)); u = np.unwrap(da[ok])
    return wrap(np.interp(i, i[ok], u)) * ~ok + da * ok


def fill_twist(G, rules):
    """G (frames, bones, 4, 4) with the main bones set -> a copy with the sixteen twist bones written"""
    G = np.array(G, float); ix, rest = rules["ix"], rules["rest"]; D, Mall = turns(G, rules)
    for b, r in rules["twist_rule"].items():
        seg, s = b.rsplit("_", 1)
        a, q = roll(r["kind"], r, D[:, ix[b]], D[:, ix[r["other"]]])
        da = steady(wrap(a - r["a0"]), q)
        M = Mall[:, ix[b]]; Bl = np.asarray(r["B"] if r["kind"] == "root" else r["Bl"], float)
        for k in (1, 2):
            t = ix["%s_twist_0%d_%s" % (seg, k, s)]; f = r["shares"][k - 1]
            Rt = D[:, ix[b]] @ (Bl @ rotx((-f if r["kind"] == "root" else f) * da) @ Bl.T)
            Mt = np.tile(np.eye(4), (len(G), 1, 1)); Mt[:, :3, :3] = Rt; c = rest[t][:3, 3]
            Mt[:, :3, 3] = np.einsum("nij,j->ni", M[:, :3, :3], c) + M[:, :3, 3] - np.einsum("nij,j->ni", Rt, c)
            G[:, t] = Mt @ rest[t]
    return G


def rodrigues(r):
    th = np.linalg.norm(r, axis=-1, keepdims=True).clip(1e-12); k = r / th; K = np.zeros(r.shape[:-1] + (3, 3))
    K[..., 0, 1] = -k[..., 2]; K[..., 0, 2] = k[..., 1]; K[..., 1, 0] = k[..., 2]; K[..., 1, 2] = -k[..., 0]; K[..., 2, 0] = -k[..., 1]; K[..., 2, 1] = k[..., 0]
    return np.eye(3) + np.sin(th)[..., None] * K + (1 - np.cos(th))[..., None] * (K @ K)


def fill_helpers(G, rules, tscale=None):
    """G (frames, bones, 4, 4) with the main bones set -> a copy with every helper bone written. Each helper turns and
    shifts by a small learned table (A, 6 x 24) of how its driver bones are turned against their reference bones."""
    if tscale is None:
        tscale = rules["tscale"]
    G = np.array(G, float); ix, rest = rules["ix"], rules["rest"]; D, Mall = turns(G, rules)
    for h in rules["helpers"]:
        fs = []
        for a, r in h["drivers"]:
            Rr = np.einsum("nji,njk->nik", D[:, ix[r]], D[:, ix[a]])
            x = np.concatenate([Rr[:, :, 0], Rr[:, :, 1]], 1) - np.array([1, 0, 0, 0, 1, 0.0])
            fs += [x, x * x]
        F = np.concatenate(fs, 1); A = np.asarray(h["A"], float)
        o = F @ A[:, :F.shape[1]].T; R = rodrigues(o[:, :3] + 1e-12); t = o[:, 3:] * tscale
        i = ix[h["name"]]; c = rest[i][:3, 3]; p = ix[h["parent"]]; Mh = np.tile(np.eye(4), (len(G), 1, 1))
        Mh[:, :3, :3] = D[:, p] @ R
        Mh[:, :3, 3] = np.einsum("nij,nj->ni", D[:, p], c + t - np.einsum("nij,j->ni", R, c)) + Mall[:, p, :3, 3]
        G[:, i] = Mh @ rest[i]
    return G


def girdle_path(rules, th):
    """the shoulder joint's shift from rest (lateral, anterior, superior) for an arm th degrees up from hanging, as
    shares of the rest notch-to-joint length (Sensors 2020, Eq. 12; straight on past 150 deg)"""
    f = rules["girdle_rule"]["path_fit"]
    fit = lambda t: np.stack([np.polyval(f[k], t) for k in ("lateral", "anterior", "superior")], -1)
    th = np.clip(np.asarray(th, float), 0, 180)
    return fit(np.minimum(th, 150.0)) - fit(0.0) + np.maximum(th - 150.0, 0)[..., None] * (fit(150.0) - fit(149.0))


def girdle_shift(rules, el, pl):
    """[forward, outward, up] shift of the shoulder joint, shares of the notch-to-joint length, for an arm el degrees
    up from hanging in plane pl (0 out to the side, 90 forward, over 90 across the chest, under 0 behind)"""
    g = rules["girdle_rule"]; p = girdle_path(rules, el); cl = np.clip
    w = cl(1 - cl(pl, 0, 90) / 180.0, 0.5, 1.0); w = np.where(pl > 90, 0.5 * cl(1 - (pl - 90) / 45.0, 0, 1), w)
    h = cl(np.sin(np.radians(cl(el, 0, 180))), 0, 1)
    fwd = p[..., 1] * g["plane_back"] * w + g["across_fwd"] * cl((pl - 90) / 45.0, 0, 1.3) * h - g["behind_back"] * cl(-pl / 45.0, 0, 1.3) * h
    return np.stack([fwd, p[..., 0], p[..., 2]], -1)


def _angles(v, sy):
    """a collar vector -> (up, forward) degrees, in the rules' frame"""
    return np.degrees(np.arctan2(v[..., 2], np.hypot(v[..., 0], v[..., 1]))), np.degrees(np.arctan2(v[..., 0], sy * v[..., 1]))


def fill_girdle(G, rules, chest="spine_04"):
    """G (frames, bones, 4, 4) with the main bones set -> a copy with each clavicle turned so the shoulder joint follows
    the upper arm, measured from the body's own rest arm (so the rest pose does not move), within the rule's limits. A
    clip's own clavicle turn past the rule's, the same way, is kept as a small voluntary shrug. The upper arm and every
    bone below it keep their world turn and move with the joint, so the arm still points where the clip says.
    Run it before fill_twist and fill_helpers."""
    g = rules["girdle_rule"]; G = np.array(G, float); ix, rest = rules["ix"], rules["rest"]; N = len(G)
    kids = {}
    for b in rules["bones"]:
        kids.setdefault(b["parent"], []).append(b["name"])
    def below(n):
        out, st = [], [n]
        while st:
            k = st.pop(); out.append(ix[k]); st += kids.get(k, [])
        return out
    unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
    Rc = G[:, ix[chest], :3, :3] @ np.linalg.inv(rest[ix[chest]][:3, :3])                  # the chest's turn from rest
    for s, sy in (("l", 1.0), ("r", -1.0)):
        c, u, e = ix["clavicle_" + s], ix["upperarm_" + s], ix["lowerarm_" + s]
        C0, S0 = rest[c][:3, 3], rest[u][:3, 3]; Lv = S0 - C0; L = np.linalg.norm(Lv)
        arm = lambda d: (np.degrees(np.arccos(np.clip(-d[..., 2], -1, 1))), np.degrees(np.arctan2(d[..., 0], sy * d[..., 1])))
        d = np.einsum("nji,nj->ni", Rc, unit(G[:, e, :3, 3] - G[:, u, :3, 3]))                # arm in the chest's rest frame
        sh = girdle_shift(rules, *arm(d)) - girdle_shift(rules, *arm(unit(rest[e][:3, 3] - S0)))
        want = unit(Lv + L * sh * np.array([1, sy, 1])) * L
        e0, a0 = _angles(Lv, sy); wu, wf = _angles(want, sy); up_r, fw_r = wu - e0, wf - a0
        Rcl = np.einsum("nji,njk->nik", Rc, G[:, c, :3, :3] @ np.linalg.inv(rest[c][:3, :3]))  # the clip's own collar turn
        cu, cf = _angles(np.einsum("nij,j->ni", Rcl, Lv), sy); up_c, fw_c = cu - e0, cf - a0
        def extra(c_, r_, lim, tol=0.5):
            hi = c_ - np.maximum(r_, 0); lo = c_ - np.minimum(r_, 0)
            return np.where(hi > tol, np.minimum(hi, lim[1]), np.where(lo < -tol, np.maximum(lo, lim[0]), 0.0))
        V, Lm = g["voluntary_deg"], g["limits_deg"]
        up = np.clip(up_r + extra(up_c, up_r, V["up"]), *Lm["up"]); fw = np.clip(fw_r + extra(fw_c, fw_r, V["fwd"]), *Lm["fwd"])
        el_, az = np.radians(e0 + up), np.radians(a0 + fw)
        v = L * np.stack([np.cos(el_) * np.sin(az), sy * np.cos(el_) * np.cos(az), np.sin(el_)], -1)
        ax = np.cross(np.broadcast_to(Lv, v.shape), v); n = np.linalg.norm(ax, axis=-1, keepdims=True)
        ang = np.arccos(np.clip((v @ Lv) / (L * L), -1, 1))[..., None]
        Rn = Rc @ rodrigues(np.where(n > 1e-12, ax / np.maximum(n, 1e-12), 0) * ang)          # the collar's new world turn
        Cw = G[:, c, :3, 3]; Mc = np.tile(np.eye(4), (N, 1, 1)); Mc[:, :3, :3] = Rn; Mc[:, :3, 3] = Cw - np.einsum("nij,j->ni", Rn, C0)
        move = np.einsum("nij,j->ni", Rn, S0) + Mc[:, :3, 3] - G[:, u, :3, 3]
        G[:, c] = Mc @ rest[c]
        for k in below(rules["names"][u]):
            G[:, k, :3, 3] += move
    return G
