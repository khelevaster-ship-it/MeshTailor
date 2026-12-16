#!/usr/bin/env python3
"""Checks for tools/skeleton_rules.py (the twist and helper bone rules):  python3 -I test/skeleton_rules_check.py
BREAK=<name> (env) breaks one part on purpose; its check must fail:
  restmove   the rest pose moves the twist bones (the rest roll a0 not taken off)
  shares     each twist bone takes the whole roll (shares ignored)
  helperoff  the helpers never move (their table A not used)
  girdleoff  the collarbones never follow the arms (the shoulder girdle rule not run)
  girdlerest the girdle rule is not measured from the body's own rest arm (an A-pose body's shoulders move at rest)
  girdlelimit the collarbone turn is not held within the rule's limits
The rules were first checked against the code they were written in (twist bones within 2e-6, helpers within 5e-6
over 20 random poses); the pinned sums in skeleton_rules_pins.txt were taken from this file right after."""
import os, sys, importlib.util
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); B = os.environ.get("BREAK", "")
src = open(os.path.join(ROOT, "tools", "skeleton_rules.py")).read()
BREAKS = {"restmove": ("da = steady(wrap(a - r[\"a0\"]), q)", "da = steady(wrap(a), q)"),
          "shares": ("f = r[\"shares\"][k - 1]", "f = 1.0"),
          "helperoff": ("o = F @ A[:, :F.shape[1]].T", "o = F @ (0 * A[:, :F.shape[1]]).T"),
          "girdleoff": ("    Rc = G[:, ix[chest], :3, :3] @ np.linalg.inv(rest[ix[chest]][:3, :3])", "    return G"),
          "girdlerest": (" - girdle_shift(rules, *arm(unit(rest[e][:3, 3] - S0)))", ""),
          "girdlelimit": ("up = np.clip(up_r + extra(up_c, up_r, V[\"up\"]), *Lm[\"up\"]); fw = np.clip(fw_r + extra(fw_c, fw_r, V[\"fwd\"]), *Lm[\"fwd\"])",
                          "up = up_r + extra(up_c, up_r, V[\"up\"]); fw = fw_r + extra(fw_c, fw_r, V[\"fwd\"])")}
if B:
    a, b = BREAKS[B]; assert a in src, B; src = src.replace(a, b)
spec = importlib.util.spec_from_loader("sr", loader=None); sr = importlib.util.module_from_spec(spec); exec(src, sr.__dict__)
rules = sr.load(os.path.join(ROOT, "skeleton_rules.json")); rest = rules["rest"]; names = rules["names"]
par = [rules["ix"][b["parent"]] if b["parent"] else -1 for b in rules["bones"]]; nm = sum(b["kind"] == "main" for b in rules["bones"])
fails = 0
def check(name, ok, info=""):
    global fails; fails += 0 if ok else 1; print(("PASS " if ok else "FAIL ") + name + ("  " + info if info else ""))
G0 = rest[None].copy(); T0 = sr.fill_helpers(sr.fill_twist(sr.fill_girdle(G0, rules), rules), rules)
check("restmove/helperoff/girdlerest: in the rest pose every bone stays at rest (collarbones, twist and helper bones)", np.abs(T0 - G0).max() < 1e-6, "%.2e" % np.abs(T0 - G0).max())
# twenty seeded random poses of the main bones (forward through the chain), pinned
rng = np.random.default_rng(3); N = 20; G = np.zeros((N, len(names), 4, 4))
order = []; seen = set()
while len(order) < len(names):   # parents before children (spine_04 comes last in the file)
    for i in range(len(names)):
        if i not in seen and (par[i] < 0 or par[i] in seen): order.append(i); seen.add(i)
for n in range(N):
    for i in order:
        L = np.linalg.inv(rest[par[i]]) @ rest[i] if par[i] >= 0 else rest[i].copy(); R = np.eye(4)
        if rules["bones"][i]["kind"] == "main": R[:3, :3] = sr.rodrigues(rng.normal(size=3)[None] * 0.35)[0]
        G[n, i] = (G[n, par[i]] if par[i] >= 0 else np.eye(4)) @ L @ R
check("every bone of the twenty random poses is placed (none left empty)", bool(np.all(np.abs(np.linalg.det(G[:, :, :3, :3])) > 1e-9)))
T = sr.fill_twist(G, rules); H = sr.fill_helpers(T, rules)
tw = [i for i, b in enumerate(rules["bones"]) if b["kind"] == "twist"]; he = [i for i, b in enumerate(rules["bones"]) if b["kind"] == "helper"]
ft = float(np.abs(T[:, tw, :3, :] - G[:, tw, :3, :]).sum()); fh = float(np.abs(H[:, he, :3, :] - T[:, he, :3, :]).sum())
Gg = sr.fill_girdle(G, rules); fg = float(np.abs(Gg[:, :, :3, :] - G[:, :, :3, :]).sum())
PIN = {"twist": 0.0, "helper": 0.0, "girdle": 0.0}
try:
    PIN = dict(l.split("=") for l in open(os.path.join(HERE, "skeleton_rules_pins.txt")).read().split())
except FileNotFoundError:
    pass
pt, ph, pg = float(PIN.get("twist", 0)), float(PIN.get("helper", 0)), float(PIN.get("girdle", 0))
check("restmove/shares: the twist bones on twenty random poses match the pinned values", abs(ft - pt) < 1e-6 * max(1, pt), "%.9f (pinned %.9f)" % (ft, pt))
check("helperoff: the helper bones on twenty random poses match the pinned values", abs(fh - ph) < 1e-6 * max(1, ph), "%.9f (pinned %.9f)" % (fh, ph))
check("girdleoff/girdlerest/girdlelimit: the collarbones and arms on twenty random poses match the pinned values", abs(fg - pg) < 1e-6 * max(1, pg), "%.9f (pinned %.9f)" % (fg, pg))

# the shoulder girdle (SKELETON.md, Shoulders): one pose at a time, from the rest pose, only the left upper arm turned
cl, ul, el = rules["ix"]["clavicle_l"], rules["ix"]["upperarm_l"], rules["ix"]["lowerarm_l"]
def fwd_chain(Rs):
    """world matrices from local turns Rs {bone index: 3x3} applied at the rest joints, parents first"""
    W = np.zeros((len(names), 4, 4))
    for i in order:
        Lm = np.linalg.inv(rest[par[i]]) @ rest[i] if par[i] >= 0 else rest[i].copy(); R = np.eye(4)
        if i in Rs: R[:3, :3] = Rs[i]
        W[i] = (W[par[i]] if par[i] >= 0 else np.eye(4)) @ Lm @ R
    return W
def aim_arm(d):
    """a world pose with the left upper arm pointing along d (rules' frame), everything else at rest"""
    S, E = rest[ul][:3, 3], rest[el][:3, 3]; a = (E - S) / np.linalg.norm(E - S); d = np.asarray(d, float) / np.linalg.norm(d)
    ax = np.cross(a, d); s_, c_ = np.linalg.norm(ax), a @ d; Rw = sr.rodrigues((ax / max(s_, 1e-12) * np.arctan2(s_, c_))[None])[0]
    R3 = rest[ul][:3, :3] / np.linalg.norm(rest[ul][:3, 0]); return fwd_chain({ul: R3.T @ Rw @ R3})
Lcol = np.linalg.norm(rest[ul][:3, 3] - rest[cl][:3, 3]); S0 = rest[ul][:3, 3]
def gh(d):
    W = aim_arm(d); P = sr.fill_girdle(W[None], rules)[0]; return W, P, (P[ul, :3, 3] - S0) / Lcol
d_rest = rest[el][:3, 3] - S0; d_rest /= np.linalg.norm(d_rest)
el0 = np.degrees(np.arccos(np.clip(-d_rest[2], -1, 1))); pl0 = np.degrees(np.arctan2(d_rest[0], d_rest[1]))
W, P, s150 = gh([0.0, 0.5, np.tan(np.radians(60))])                     # 150 deg up, out to the side
want = sr.girdle_shift(rules, 150.0, 0.0) - sr.girdle_shift(rules, el0, pl0)
check("girdleoff: an arm raised 150 degrees out to the side lifts the shoulder joint as the measured path says (within a fifth)",
      abs(s150[2] - want[2]) <= 0.2 * abs(want[2]) and s150[2] > 0.1, "up %.3f of the collar length (path %.3f), back %.3f (%.3f)" % (s150[2], want[2], s150[0], want[0]))
check("girdleoff: the arm keeps its world turn (it still points where the pose says)", np.abs(P[ul, :3, :3] - W[ul, :3, :3]).max() < 1e-12)
_, _, sx = gh([0.7, -0.7, 0.0])                                          # reaching across the chest
check("girdleoff: reaching across the chest slides the shoulder joint forward", sx[0] > 0.15, "forward %.3f of the collar length" % sx[0])
# limits: every collarbone stays within the rule's limits on 2000 random arms with random collarbone turns (wild clips)
rng2 = np.random.default_rng(11); over = 0; Lm_ = rules["girdle_rule"]["limits_deg"]
v0 = rest[ul][:3, 3] - rest[cl][:3, 3]; e0 = np.degrees(np.arctan2(v0[2], np.hypot(v0[0], v0[1]))); a0 = np.degrees(np.arctan2(v0[0], v0[1]))
Gr = np.stack([fwd_chain({ul: sr.rodrigues(rng2.normal(size=3)[None] * 1.5)[0], cl: sr.rodrigues(rng2.normal(size=3)[None] * 0.8)[0]}) for _ in range(2000)])
Pr = sr.fill_girdle(Gr, rules); v = Pr[:, ul, :3, 3] - Pr[:, cl, :3, 3]
up = np.degrees(np.arctan2(v[:, 2], np.hypot(v[:, 0], v[:, 1]))) - e0; fw = np.degrees(np.arctan2(v[:, 0], v[:, 1])) - a0
over = int(np.sum((up > Lm_["up"][1] + 0.01) | (up < Lm_["up"][0] - 0.01) | (fw > Lm_["fwd"][1] + 0.01) | (fw < Lm_["fwd"][0] - 0.01)))
check("girdlelimit: 2000 wild clips never turn a collarbone past the rule's limits (35 up, 10 down, 30 forward, 25 back)", over == 0, "%d over" % over)
if os.environ.get("PRINT_PINS"): print("twist=%.9f helper=%.9f girdle=%.9f" % (ft, fh, fg))
print("all skeleton rule checks pass" if not fails else "%d FAILED" % fails); sys.exit(1 if fails else 0)
