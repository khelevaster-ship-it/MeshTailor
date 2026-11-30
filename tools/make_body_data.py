#!/usr/bin/env python3
"""Builds MeshTailor's body data (run once; the outputs are kept in the repository).

  python3 -I tools/make_body_data.py --mpfb <mpfb2>/src/mpfb/data --skeleton <body>.npz --out .

Inputs:
  --mpfb       MakeHuman's data folder from MPFB2 (CC0): 3dobjs/base.obj and targets/macrodetails/
  --skeleton   a rigged body on MakeHuman's 13,380 skin points (npz: v, tri, W, bones, parent, rest, helper_A,
               helper_spec, twist_rule, tscale), in metres, front +x, left +y, up +z
Outputs:
  body_shapes.js     MakeHuman's base body and its macro shapes (sex, age, muscle, weight, height), packed
  game_skeleton.js   the skeleton, its weights on the 13,380 points, and the body it was made on, packed
  skeleton_rules.json   the twist and helper bone rules (see SKELETON.md)
"""
import argparse, base64, glob, gzip, json, os, zlib
import numpy as np

N_SKIN = 13380
C = np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0]], float)   # front/left/up (x,y,z) -> glTF (x left, y up, z front)


def pack(arr):
    return base64.b64encode(zlib.compress(np.ascontiguousarray(arr).tobytes(), 9)).decode()


def load_target(path):
    idx, off = [], []
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            p = line.split()
            if not p or p[0].startswith("#"):
                continue
            i = int(p[0])
            if i < N_SKIN:
                idx.append(i); off.append([float(p[1]), float(p[2]), float(p[3])])
    return np.array(idx, np.int64), np.array(off, float).reshape(-1, 3) * 0.1   # decimetres -> metres


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mpfb", required=True); ap.add_argument("--skeleton", required=True); ap.add_argument("--out", default=".")
    a = ap.parse_args()
    # ---- MakeHuman shapes ----
    V = [l.split()[1:4] for l in open(os.path.join(a.mpfb, "3dobjs/base.obj")) if l.startswith("v ")]
    base = np.array(V, float)[:N_SKIN] * 0.1
    md = os.path.join(a.mpfb, "targets/macrodetails")
    names, IDX, D = [], [], []
    def add(name, idx, off):
        q = np.round(off / 5e-5)
        assert not len(q) or np.abs(q).max() < 32767, name
        names.append([name, len(idx)]); IDX.append(idx.astype(np.uint16)); D.append(q.astype(np.int16))
    ages = ["child", "young", "old"]   # babies are left out
    for g in ("female", "male"):
        for ag in ages:
            # the three race shapes, averaged (an even mix)
            acc = {}
            for r in ("african", "asian", "caucasian"):
                i, o = load_target(os.path.join(md, "%s-%s-%s.target.gz" % (r, g, ag)))
                for k, v in zip(i, o): acc[k] = acc.get(k, 0) + v / 3
            k = np.array(sorted(acc)); add("race-%s-%s" % (g, ag), k, np.array([acc[x] for x in k]))
            for m in ("minmuscle", "averagemuscle", "maxmuscle"):
                for w in ("minweight", "averageweight", "maxweight"):
                    add("universal-%s-%s-%s-%s" % (g, ag, m, w), *load_target(os.path.join(md, "universal-%s-%s-%s-%s.target.gz" % (g, ag, m, w))))
                    for h in ("minheight", "maxheight"):
                        add("height-%s-%s-%s-%s-%s" % (g, ag, m, w, h), *load_target(os.path.join(md, "height/%s-%s-%s-%s-%s.target.gz" % (g, ag, m, w, h))))
    z = np.load(a.skeleton, allow_pickle=True)
    tri = np.asarray(z["tri"], np.int64)
    # the skeleton body's triangles must be MakeHuman's (the same points in the same order)
    faces = set()
    for l in open(os.path.join(a.mpfb, "3dobjs/base.obj")):
        if l.startswith("f "):
            f = [int(x.split("/")[0]) - 1 for x in l.split()[1:]]
            if max(f) < N_SKIN:
                for j in range(len(f)): faces.add(frozenset((f[j], f[(j + 1) % len(f)])))
    edges = [frozenset((t[j], t[(j + 1) % 3])) for t in tri for j in range(3)]
    share = sum(e in faces for e in edges) / len(edges)
    print("skeleton body edges that are MakeHuman's own: %.4f" % share)
    assert share > 0.6, "the skeleton body is not on MakeHuman's points"
    shapes = {"format": "meshtailor-body-shapes", "source": "MakeHuman (MPFB2 data, CC0)", "points": N_SKIN,
              "base": pack(base.astype(np.float32)), "tri": pack(tri.astype(np.uint16)), "unit": 5e-5,
              "targets": names, "idx": pack(np.concatenate(IDX)), "d": pack(np.concatenate(D))}
    open(os.path.join(a.out, "body_shapes.js"), "w").write("// MakeHuman's base body and macro shapes (CC0), packed by tools/make_body_data.py\nwindow.MeshTailorBodyShapes = " + json.dumps(shapes) + ";\n")
    # ---- the skeleton ----
    bones = [str(b) for b in z["bones"]]; parent = [int(p) for p in z["parent"]]; rest = np.asarray(z["rest"], float)
    spec = json.loads(str(z["helper_spec"])); nm = len(bones) - len(spec)
    kinds = ["main"] * nm + ["helper"] * len(spec)
    for i, b in enumerate(bones):
        if "_twist_" in b: kinds[i] = "twist"
    C4 = np.eye(4); C4[:3, :3] = C
    world = np.einsum("ij,bjk->bik", C4, rest)                    # glTF frame, the 0.01 scale kept
    W = np.asarray(z["W"], float); top = np.argsort(-W, axis=1)[:, :8]; tw = np.take_along_axis(W, top, 1); tw /= tw.sum(1, keepdims=True)
    q = np.round(tw * 65535).astype(np.uint16)
    v = np.asarray(z["v"], float) @ C.T
    skel = {"format": "meshtailor-skeleton", "bones": [{"name": b, "parent": parent[i], "kind": kinds[i], "world": world[i].T.reshape(-1).round(7).tolist()} for i, b in enumerate(bones)],
            "k": 8, "idx": pack(top.astype(np.uint8)), "w": pack(q), "points": pack(v.astype(np.float32)), "tri": pack(tri.astype(np.uint16)),
            "rules": "skeleton_rules.json"}
    open(os.path.join(a.out, "game_skeleton.js"), "w").write("// A game skeleton on MakeHuman's points: 121 bones, weights for all 13,380 points; see SKELETON.md\nwindow.MeshTailorSkeleton = " + json.dumps(skel) + ";\n")
    rules = {"frame": "metres; front +x, left +y, up +z (Z-up). A glTF file is Y-up: x left, y up, z front.",
             "bones": [{"name": b, "parent": bones[parent[i]] if parent[i] >= 0 else None, "kind": kinds[i], "rest": rest[i].round(7).tolist()} for i, b in enumerate(bones)],
             "twist_rule": json.loads(str(z["twist_rule"])), "helpers": [dict(s, A=np.asarray(z["helper_A"])[h].round(7).tolist()) for h, s in enumerate(spec)],
             "tscale": float(z["tscale"]), "reference_height_m": float(np.ptp(np.asarray(z["v"])[:, 2]))}
    json.dump(rules, open(os.path.join(a.out, "skeleton_rules.json"), "w"), indent=1)
    for f in ("body_shapes.js", "game_skeleton.js", "skeleton_rules.json"): print(f, os.path.getsize(os.path.join(a.out, f)) // 1024, "KB")


if __name__ == "__main__":
    main()
