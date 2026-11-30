// Generated bodies (cloth plan Stage 4, full tier, a few minutes): each cut made anew on bodies from the character
// generator, coarse. The man's tunic on the men's and the elder's bodies, the woman's two-strap dress on the women's and the children's.
// None may fail: nothing through itself, nothing inside the body, the hem at the cut's body-relative height (within 2 cm),
// stretch (95th percentile) under 5%.   node test/garment_bodies_checks.js     BREAK=<name> as in garment_core
//   typecarry: the type is read again on each body (the man's tunic comes out one-shoulder on a generated elder);
//   toga: the woman's dress comes out one-shoulder;  fitloop: the hem is not walked to the cut's
"use strict";
const path = require("path"), fs = require("fs"), { execFileSync } = require("child_process"), os = require("os");
const BREAK = process.env.BREAK || "";
const JOBS = [["man", "adult_gen_01"], ["man", "adult_gen_05"], ["man", "adult_gen_09"], ["man", "elder_base"], ["man", "elder_gen_03"],
  ["woman", "adult_woman_gen_11"], ["woman", "adult_woman_gen_14"], ["woman", "adult_woman_gen_19"], ["woman", "child_11_base"], ["woman", "child_11_gen_21_child"], ["woman", "child_06_base"], ["woman", "child_06_gen_13_soft"]];
function job(fig, bodyName) {
  process.env.DRAPE_BREAK = BREAK;
  const A = path.join(__dirname, ".."), D = require(A + "/drape_core.js"), G = require(A + "/garment_core.js");
  const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", fig + "_cut.json"))), pc = n => j.pieces.find(p => p.name === n), b = j.pieces.find(p => p.role === "body");
  const own = { P: dec(b.P, Float32Array), T: dec(b.T, Uint32Array) }, tgt = { P: new Float32Array(fs.readFileSync(path.join(__dirname, "fixtures", "bodies", bodyName + ".f32")).buffer.slice(0)), T: own.T };
  const ex = j.pieces.filter(p => /Belt|Pelt|Strap/.test(p.name)).map(p => dec(p.P, Float32Array));
  const r = G.makeGarment({ D, u: j.unit, body: tgt, from: own, cut: dec(pc("Tunic").P, Float32Array), extras: ex, shoulders: fig === "woman" ? "two" : null, fine: 0 });
  const L = G.bodyLandmarks(new D.BodyField(tgt.P, tgt.T, 0.01, 0.15), 1, tgt.P), F0 = new D.BodyField(own.P, own.T, 0.01, 0.15), L0 = G.bodyLandmarks(F0, 1, own.P);
  const hem0 = G.readTunic(F0, 1, own.P, dec(pc("Tunic").P, Float32Array), ex, {}).m.hemY;
  const want = L.ly + (hem0 - L0.ly) * (L.crotch - L.ly) / (L0.crotch - L0.ly);
  return Object.assign({ fig, body: bodyName, want }, r.report);
}
if (process.argv[2] === "--job") { process.stdout.write(JSON.stringify(job(process.argv[3], process.argv[4]))); process.exit(0); }
(async () => {
  const t0 = Date.now(), out = [], par = Math.max(1, Math.min(4, os.cpus().length));
  const { spawn } = require("child_process");
  let next = 0; await new Promise(res => { let live = 0; const go = () => { while (live < par && next < JOBS.length) { const [f, b] = JOBS[next++]; live++;
    const c = spawn(process.execPath, [__filename, "--job", f, b], { env: process.env }); let s = ""; c.stdout.on("data", d => s += d); c.stderr.on("data", () => {});
    c.on("close", () => { try { out.push(JSON.parse(s)); } catch (e) { out.push({ fig: f, body: b, error: s.slice(0, 200) || "crashed" }); } live--; if (next >= JOBS.length && live === 0) res(); else go(); }); } }; go(); });
  let fails = 0;
  for (const r of out.sort((a, b) => (a.fig + a.body).localeCompare(b.fig + b.body))) {
    const ok = !r.error && r.cross === 0 && r.inside === 0 && Math.abs(r.hem - r.want) < 0.02 && r.strain95 < 0.05 && r.type.shoulders === "two";
    if (!ok) fails++;
    console.log((ok ? "PASS " : "FAIL ") + r.fig + " on " + r.body + "  " + (r.error ? r.error : r.type.shoulders + " shoulders, " + r.cross + " through itself, " + r.inside + " inside, hem " + r.hem.toFixed(3) + " (want " + r.want.toFixed(3) + "), stretch " + (100 * r.strain95).toFixed(1) + "%"));
  }
  console.log("time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
  console.log(fails ? fails + " of " + out.length + " bodies FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + out.length + " generated bodies pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
  process.exit(fails ? 1 : 0);
})();
