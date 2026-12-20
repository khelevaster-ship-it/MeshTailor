"""The band's cloth (cloth plan stage 6, painting; Joel 19 Dec: "the villagers all get clothed in matching clothes"):
cuts the swatch every band garment is painted from out of the picture Clothe carried onto Tobb's tunic made on his own body
(Tobb's tunic is the approved reference; its cloth, its hem band and its handprint are his paint, nothing made up).

  NODE_PATH=<playwright> node tools/dump_garment.js <Tobb test body .glb> tunic /tmp/tobb_tunic        (the picture and the mesh of Clothe's tunic on Tobb's test body)
  python3 -I tools/make_band_swatch.py /tmp/tobb_tunic patterns/band_swatch.js

Three pieces, each at the picture's own scale (metres a pixel measured from the mesh: the cloth is unstretched within 2%):
  cloth  : a stretch of plain cloth from the back panel, made to repeat both ways (its edges cross-faded into each other);
  band   : the hem band (two lines with the zigzag between, 7 cm), from the back panel, made to repeat along the hem (cut and
           cross-faded where the zigzag leaves a gap, so no triangle is cut in half);
  emblem : the handprint on the chest, with how much paint each pixel holds (alpha) from how much lighter it is than the cloth.
The cloth's own colour (its mean, in Lab) is written beside them, so a dye can move the cloth to another colour and keep its grain.
"""
import base64
import io
import json
import sys

import numpy as np
from PIL import Image


def lum(a):
    return a[..., :3].mean(-1)


def cross_tile(a, ov, axis):
    """a made to repeat along axis: its last ov pixels faded into its first ov, then cut to length - ov."""
    a = np.moveaxis(a, axis, 0).astype(float)
    n = a.shape[0]
    w = np.linspace(0, 1, ov).reshape((-1,) + (1,) * (a.ndim - 1))
    out = a[:n - ov].copy()
    out[:ov] = a[n - ov:] * (1 - w) + a[:ov] * w
    return np.moveaxis(out, 0, axis)


def gap_near(c, x, span):
    """the column nearest x (within span) where the zigzag rows are darkest: a gap between triangles."""
    lo, hi = max(0, x - span), min(len(c), x + span)
    return lo + int(np.argmin(c[lo:hi]))


def png64(a):
    b = io.BytesIO()
    Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8)).save(b, "PNG")
    return base64.b64encode(b.getvalue()).decode()


def main():
    src, out = sys.argv[1], sys.argv[2]
    d = json.load(open(src + ".json"))
    pic = np.asarray(Image.open(src + ".png").convert("RGB")).astype(float)
    W = pic.shape[0]
    P = np.array(d["P"]).reshape(-1, 3)
    U = np.array(d["U"]).reshape(-1, 2)
    T = np.array(d["T"]).reshape(-1, 3)
    e = np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    lu = np.linalg.norm(U[e[:, 0]] - U[e[:, 1]], axis=1) * W
    l3 = np.linalg.norm(P[e[:, 0]] - P[e[:, 1]], axis=1)
    ok = lu > 2
    mpp = float(np.median(l3[ok] / lu[ok]))   # metres a pixel
    back = U[:, 0] > 0.5
    hem_row = int(round(U[back, 1].max() * W))   # the back panel's hem (its lowest point is the picture's lowest row)
    x0, x1 = int(U[back, 0].min() * W) + 40, int(U[back, 0].max() * W) - 40
    # the band: the rows from the hem up whose brightness rises over the cloth's (the two lines and the zigzag)
    L = lum(pic)
    prof = L[hem_row - int(0.2 / mpp):hem_row, x0:x1].mean(1)
    base = np.median(prof[: len(prof) // 3])
    rows = np.where(prof > base + 15)[0] + hem_row - int(0.2 / mpp)
    b0, b1 = int(rows.min()) - 6, int(rows.max()) + 6
    zz = L[b0 + (b1 - b0) // 3:b1 - (b1 - b0) // 3, :]
    c = zz[:, x0:x1].mean(0)
    span = int(0.03 / mpp)
    ca, cb = gap_near(c, span, span) + x0, gap_near(c, len(c) - span, span) + x0
    ov = int(0.025 / mpp)
    band = cross_tile(pic[b0:b1, ca:cb + ov], ov, 1)
    # the cloth: plain back panel above the band, below the belt's line (the middle of the skirt), repeated both ways
    cy1 = b0 - int(0.03 / mpp)
    cy0 = cy1 - int(0.28 / mpp)
    cloth = pic[cy0:cy1, x0 + 30:x1 - 30]
    ovc = int(0.04 / mpp)
    cloth = cross_tile(cross_tile(cloth, ovc, 1), ovc, 0)
    # the emblem: the front panel's handprint (lighter than the cloth round it, above the waist, near the middle)
    front = ~back
    fx0, fx1 = U[front, 0].min() * W, U[front, 0].max() * W
    top = int(U[front, 1].min() * W)
    reg = (slice(top, top + int(0.45 / mpp)), slice(int(fx0 + 0.25 * (fx1 - fx0)), int(fx0 + 0.75 * (fx1 - fx0))))
    R = pic[reg]
    Lr = lum(R)
    clothL = np.median(lum(cloth))
    # (the paint is patchy where the hand pressed lightly: the share is taken from a lower step over the cloth, its specks
    # closed by a 2-pixel grow and softened by a 1-pixel blur, so the print reads whole as on the tunic)
    a0 = np.clip((Lr - (clothL + 25)) / 45.0, 0, 1)   # (strict: finds the print)
    a = np.clip((Lr - (clothL + 12)) / 30.0, 0, 1)
    a = np.maximum.reduce([np.roll(np.roll(a, dy, 0), dx, 1) for dy in (-2, -1, 0, 1, 2) for dx in (-2, -1, 0, 1, 2)]) * 0.5 + a * 0.5
    a = sum(np.roll(np.roll(a, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9.0
    # the biggest lit blob below the neck band: rows and columns where enough paint lies (the neck band is cut off above it)
    rowsum = (a0 > 0.5).sum(1)
    rr = np.where(rowsum > 6)[0]
    runs = np.split(rr, np.where(np.diff(rr) > 8)[0] + 1)
    hand = max(runs, key=len)
    ry0, ry1 = hand.min() - 10, hand.max() + 10
    colsum = (a0[ry0:ry1] > 0.5).sum(0)
    cc = np.where(colsum > 3)[0]
    rx0, rx1 = cc.min() - 10, cc.max() + 10
    a = a[ry0:ry1, rx0:rx1]
    # (loose specks of the cloth's own grain round the print are left out: only paint within 6 pixels of the print's body)
    core = a0[ry0:ry1, rx0:rx1] > 0.5
    for _ in range(6):
        core = core | np.roll(core, 1, 0) | np.roll(core, -1, 0) | np.roll(core, 1, 1) | np.roll(core, -1, 1)
    em = np.concatenate([R[ry0:ry1, rx0:rx1], 255 * (a * core)[..., None]], -1)
    # the cloth's own colour (Lab mean of the plain cloth), for dyes
    meta = {"made_by": "tools/make_band_swatch.py", "from": "Clothe's tunic on Tobb's own body (Tobb's tunic, the approved reference)",
            "metresPerPixel": mpp, "band": {"w": band.shape[1], "h": band.shape[0], "metres": band.shape[0] * mpp,
                                            "hemGap": (hem_row - b1) * mpp},
            "cloth": {"w": cloth.shape[1], "h": cloth.shape[0], "meanRGB": cloth.reshape(-1, 3).mean(0).round(1).tolist()},
            "emblem": {"w": em.shape[1], "h": em.shape[0], "metres": [em.shape[1] * mpp, em.shape[0] * mpp]}}
    js = ("// The band's cloth, made by tools/make_band_swatch.py from Clothe's tunic on Tobb (his approved paint): see that file.\n"
          "(window.MeshTailorPatterns = window.MeshTailorPatterns || {}).band_swatch = " + json.dumps(
              dict(meta, png={"cloth": png64(cloth), "band": png64(band), "emblem": png64(em)})) + ";\n")
    open(out, "w").write(js)
    print(json.dumps(meta))
    Image.fromarray(np.clip(band, 0, 255).astype(np.uint8)).save("/tmp/band/sw_band.png")
    Image.fromarray(np.clip(cloth, 0, 255).astype(np.uint8)).save("/tmp/band/sw_cloth.png")
    Image.fromarray(np.clip(em, 0, 255).astype(np.uint8)).save("/tmp/band/sw_em.png")


if __name__ == "__main__":
    main()
