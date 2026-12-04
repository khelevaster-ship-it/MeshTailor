// Held items (the shared labels.js) in the page (Chromium, opened from disk): node test/held_page_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check:
//   dressheld (Get dressed puts a held item on)   heldcard (its card does not say it is for MeshGrip)
//   kindmigrate (a project kept before the labels opens with a Dagger changed to held)   heldfit (a held item is fitted)
// A Dagger, Sword or Cup is held in a hand (MeshGrip), not worn: it stays laid aside on Get dressed, is never fitted onto
// the body, and its card says so. A project kept before the labels came in (save version 1) opens with every piece the
// kind it had then: its Dagger was rigid gear, so it stays rigid gear, written in as set by you.
// Synthetic only: the test body (garment_body.json) with two boxes, "Dagger" and "Knife", at the right hip.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const D = require("../drape_core.js"), G = require("../garment_core.js");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  dressheld: ["app.js", ' && pieceKind(p) !== "held"); if (!list.length || S.noDress)', "); if (!list.length || S.noDress)"],
  heldcard: ["app.js", '$("fitNote").textContent = pieceKind(p) === "held" ? "Held item. Put it in a hand in MeshGrip." :', '$("fitNote").textContent = false ? "" :'],
  kindmigrate: ["app.js", "if (!(st.version >= 2) && !p.opts.kind && !S.noKindMigrate) {", "if (false) {"],
  heldfit: ["app.js", 'const FIT_KINDS = ["belt", "footwear", "strap", "pelt", "gear", "soft"];', 'const FIT_KINDS = ["belt", "footwear", "strap", "pelt", "gear", "soft", "held"];'],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

// the figure, written as an OBJ in metres: the body and two boxes 3 x 12 x 3 cm at the right hip, a hand apart
function figureObj() {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
  const BP = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array), F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u);
  const L = G.bodyLandmarks(F, u, BP), H = L.H, mA = L.mid(L.armpit);
  const out = [], vb = { v: 0 };
  const obj = (name, Pv, Tv) => { out.push("o " + name); for (let i = 0; i < Pv.length; i += 3) out.push("v " + [0, 1, 2].map(a => (Pv[i + a] / u).toFixed(5)).join(" "));
    for (let f = 0; f < Tv.length; f += 3) out.push("f " + (vb.v + Tv[f] + 1) + " " + (vb.v + Tv[f + 1] + 1) + " " + (vb.v + Tv[f + 2] + 1)); vb.v += Pv.length / 3; };
  obj("body", BP, BT);
  const box = (name, dz) => { const y = L.crotch + 0.02 * H, x = mA[0] - L.half(y) - 0.03 * u, z = mA[1] + dz * u, c = 0.01 * u, V = [];
    for (const a of [0, 3]) for (const b of [0, 12]) for (const d of [0, 3]) V.push(x - a * c, y + b * c, z + d * c);
    obj(name, new Float32Array(V), new Uint32Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3])); };
  box("Dagger", -0.06); box("Knife", 0.04);
  return out.join("\n") + "\n";
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-held-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " not found"); fs.writeFileSync(f, s.replace(br[1], br[2])); }
  const model = path.join(tmp, "figure.obj"); fs.writeFileSync(model, figureObj());
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const pg = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html"));
  await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.setInputFiles("#modelInput", model);
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 3, null, { timeout: 60000 }); await pg.waitForTimeout(400);
  const r = await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setPaused(true); const g = document.querySelector("#guide"); if (g) g.hidden = true;
    const byName = n => S.pieces.find(p => p.name === n), dg = byName("Dagger"), kn = byName("Knife"), out = {};
    A.setRole(byName("body"), "body"); A.setRole(dg, "solid"); A.setRole(kn, "solid");
    for (const p of [dg, kn]) if (!p.aside) A.layAside([p]);
    out.kinds = { dagger: A.pieceKind(dg), knife: A.pieceKind(kn) };
    out.asideBefore = [dg.aside, kn.aside]; A.getDressed(); out.asideAfter = [dg.aside, kn.aside];
    A.select(dg); out.note = document.getElementById("fitNote").textContent; out.fitOff = document.getElementById("fitWorn").disabled;
    out.targets = A.fitTargets(null).map(p => p.name); out.targetDagger = A.fitTargets(dg).length;
    // a project kept before the labels (version 1, the Dagger with no kind of its own) and one kept after (version 2)
    const st = JSON.parse(JSON.stringify(A.stateJson())); out.version = st.version;
    const v1 = JSON.parse(JSON.stringify(st)); v1.version = 1; v1.pieces.forEach(q => { q.opts.kind = ""; });
    A.applyState(v1); out.old = { dagger: dg.opts.kind || "", knife: kn.opts.kind || "" }; A.select(dg); out.oldHow = document.getElementById("kindHow").textContent;
    const v2 = JSON.parse(JSON.stringify(st)); v2.pieces.forEach(q => { q.opts.kind = ""; }); dg.opts.kind = ""; kn.opts.kind = "";
    A.applyState(v2); out.now = { dagger: dg.opts.kind || "", knife: kn.opts.kind || "" }; A.select(dg); out.nowHow = document.getElementById("kindHow").textContent;
    return out; });
  check("kinds: the Dagger is a held item by its name, the Knife rigid gear", r.kinds.dagger === "held" && r.kinds.knife === "gear", JSON.stringify(r.kinds));
  check("dressheld: Get dressed leaves the held Dagger aside for MeshGrip and puts the Knife on", r.asideBefore[0] && r.asideBefore[1] && r.asideAfter[0] === true && r.asideAfter[1] === false,
    "aside before " + r.asideBefore + ", after " + r.asideAfter);
  check("heldcard: the Dagger's card says to put it in a hand in MeshGrip, and Fit onto the body is off", /Held item\. Put it in a hand in MeshGrip/.test(r.note) && r.fitOff, JSON.stringify(r.note) + ", fit button off " + r.fitOff);
  check("heldfit: a held item is never fitted onto the body (fit all takes the Knife only; the Dagger alone gives nothing)", r.targets.includes("Knife") && !r.targets.includes("Dagger") && r.targetDagger === 0,
    "fit all: " + r.targets.join(", ") + "; Dagger alone: " + r.targetDagger);
  check("kindmigrate: a project kept before the labels opens with its Dagger as rigid gear, set by you; the Knife is untouched", r.version === 2 && r.old.dagger === "gear" && r.old.knife === "" && /set by you/.test(r.oldHow),
    "saved as version " + r.version + "; old project: " + JSON.stringify(r.old) + " (" + r.oldHow + ")");
  check("kindmigrate: a project kept after the labels keeps the Dagger held by its name", r.now.dagger === "" && /by its name/.test(r.nowHow), JSON.stringify(r.now) + " (" + r.nowHow + ")");
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close();
  console.log(fails ? fails + " held item check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all held item checks pass" + (B ? " (BREAK=" + B + ")" : ""));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
