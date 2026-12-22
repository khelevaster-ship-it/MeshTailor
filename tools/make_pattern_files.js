// Writes patterns/<garment>.js from the MeshDrape pattern index (patterns/<garment>/<body>.json and bodies.json), so a built-in
// pattern is always the index's own drawing and never retyped. long_robe.js came out of the same steps.
//   node tools/make_pattern_files.js <index folder> t_tunic shift          writes patterns/t_tunic.js, patterns/shift.js
//   node tools/make_pattern_files.js <index folder> --check long_robe ...  says whether the files here still match the index
const fs = require("fs"), path = require("path"), [dir, ...rest] = process.argv.slice(2), check = rest[0] === "--check", names = check ? rest.slice(1) : rest;
const NOTE = { long_robe: "The long robe with bell sleeves", t_tunic: "The T-tunic (knee length, sleeves to the wrist)", shift: "The shift or chemise (mid-calf, elbow sleeves)" };
const bodies = JSON.parse(fs.readFileSync(path.join(dir, "bodies.json"), "utf8"));
const LEGS = ["trousers", "leggings", "shorts", "wrap_skirt"];   // (these need the seat, the waist and the rise as well)
// a garment that is a part of an index pattern: the pattern it is in and which of its parts it is (the hood of the hoodie, sewn onto a coat)
const PART = { fitted_hood: { from: "hoodie", name: "Fitted hood", parts: /hood/ }, gored_cap: { from: "deerstalker", name: "Gored cap", parts: /crown/ } };
let bad = 0;
function part(g, q) { const p = PART[g]; if (!p) return q; const parts = q.parts.filter(z => p.parts.test(z.name)); return Object.assign({}, q, { garment: g, name: p.name, parts, seams: q.seams.filter(z => parts.some(k => k.name === z.a.part) && parts.some(k => k.name === z.b.part)) }); }
for (const g of names) {
  const sizes = [], legs = LEGS.includes(g);
  for (const b of bodies) {
    const f = path.join(dir, "patterns", PART[g] ? PART[g].from : g, b.id + ".json"); if (!fs.existsSync(f)) continue;
    const m = b.measurements_mm, body = { stature: b.stature_mm, chest: m.chest, hpsToWaistBack: m.hpsToWaistBack, waistToFloor: m.waistToFloor }; if (legs) for (const k of ["waist", "seat", "waistToUpperLeg"]) body[k] = m[k];
    sizes.push({ id: b.id, label: b.label, body, pattern: part(g, JSON.parse(fs.readFileSync(f, "utf8"))) });
  }
  if (!sizes.length) throw new Error("the index has no " + g);
  const data = JSON.stringify({ name: sizes[0].pattern.name, garment: g, sizes }), out = path.join(__dirname, "..", "patterns", g + ".js");
  if (check) { const have = fs.readFileSync(out, "utf8"), ok = have.slice(have.indexOf("." + g + " = ") + g.length + 4).trim().replace(/;$/, "") === data; console.log((ok ? "same      " : "DIFFERENT ") + g); if (!ok) bad++; continue; }
  fs.writeFileSync(out, "// " + (NOTE[g] || sizes[0].pattern.name) + " from the MeshDrape pattern index (licence on each size), at the index's body sizes, with the\n// measurements of each size's body (see THIRD_PARTY.md). Written by tools/make_pattern_files.js. A script, so it loads opened from disk too.\n(window.MeshTailorPatterns = window.MeshTailorPatterns || {})." + g + " = " + data + ";\n");
  console.log("wrote", g, sizes.length, "sizes");
}
process.exit(bad ? 1 : 0);
