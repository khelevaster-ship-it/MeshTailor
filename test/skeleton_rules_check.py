#!/usr/bin/env python3
"""Checks for tools/skeleton_rules.py (the twist and helper bone rules):  python3 -I test/skeleton_rules_check.py
BREAK=<name> (env) breaks one part on purpose; its check must fail:
  restmove   the rest pose moves the twist bones (the rest roll a0 not taken off)
  shares     each twist bone takes the whole roll (shares ignored)
  helperoff  the helpers never move (their table A not used)
The rules were first checked against the code they were written in (twist bones within 2e-6, helpers within 5e-6
over 20 random poses); the pinned sums in skeleton_rules_pins.txt were taken from this file right after."""
import os, sys, importlib.util
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); B = os.environ.get("BREAK", "")
src = open(os.path.join(ROOT, "tools", "skeleton_rules.py")).read()
BREAKS = {"restmove": ("da = steady(wrap(a - r[\"a0\"]), q)", "da = steady(wrap(a), q)"),
          "shares": ("f = r[\"shares\"][k - 1]", "f = 1.0"),
          "helperoff": ("o = F @ A[:, :F.shape[1]].T", "o = F @ (0 * A[:, :F.shape[1]]).T")}
if B:
    a, b = BREAKS[B]; assert a in src, B; src = src.replace(a, b)
spec = importlib.util.spec_from_loader("sr", loader=None); sr = importlib.util.module_from_spec(spec); exec(src, sr.__dict__)
rules = sr.load(os.path.join(ROOT, "skeleton_rules.json")); rest = rules["rest"]; names = rules["names"]
par = [rules["ix"][b["parent"]] if b["parent"] else -1 for b in rules["bones"]]; nm = sum(b["kind"] == "main" for b in rules["bones"])
fails = 0
def check(name, ok, info=""):
    global fails; fails += 0 if ok else 1; print(("PASS " if ok else "FAIL ") + name + ("  " + info if info else ""))
G0 = rest[None].copy(); T0 = sr.fill_helpers(sr.fill_twist(G0, rules), rules)
check("restmove/helperoff: in the rest pose every twist and helper bone stays at rest", np.abs(T0 - G0).max() < 1e-6, "%.2e" % np.abs(T0 - G0).max())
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
PIN = {"twist": 0.0, "helper": 0.0}
try:
    PIN = dict(l.split("=") for l in open(os.path.join(HERE, "skeleton_rules_pins.txt")).read().split())
except FileNotFoundError:
    pass
pt, ph = float(PIN.get("twist", 0)), float(PIN.get("helper", 0))
check("restmove/shares: the twist bones on twenty random poses match the pinned values", abs(ft - pt) < 1e-6 * max(1, pt), "%.9f (pinned %.9f)" % (ft, pt))
check("helperoff: the helper bones on twenty random poses match the pinned values", abs(fh - ph) < 1e-6 * max(1, ph), "%.9f (pinned %.9f)" % (fh, ph))
if os.environ.get("PRINT_PINS"): print("twist=%.9f helper=%.9f" % (ft, fh))
print("all skeleton rule checks pass" if not fails else "%d FAILED" % fails); sys.exit(1 if fails else 0)
