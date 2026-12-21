// A zip that has been through the tools (page, Chromium, opened from disk): its pipeline.json says which file is the
// figure, so the prop on its own and the figure's other copy stay out; its steps are ticked in the bar and kept; a zip from
// a newer tool is refused; a zip without pipeline.json opens as before. And glb_core.js and pipeline_core.js are the ones
// their homes (MeshGrip, MeshPoses) have.   node test/pipeline_page_checks.js   BREAK=<name>: each must fail.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto"), { chromium } = require("playwright");
const G = require("../glb_core.js"), P = require("../pipeline_core.js"), { zipSync } = require("../vendor/fflate.min.js"), DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const PINS = { "glb_core.js": "dca2414eb9a273fafc786c8225dd5e6d3bee79822507f3c5ec3c7667f502a043", "pipeline_core.js": "6b6d94fdf18c4543c208ce2d6f528deeb13866e152d32fe292840736dbde9e9c" };
const BREAKS = {
  allfiles: ["app.js", "if (p.figure) {", "if (false) {"],                                // every file in the zip opens
  newerok: ["app.js", "if (!p.ok) { toast(p.say, 7000); return; }", "if (!p.ok) p.manifest = {};"],   // a newer tool's zip opens anyway
  steptick: ["app.js", "Suite.setDone(S.doneSteps); }", "}"],                                  // the bar does not follow the file
  stepkeep: ["app.js", "addSteps(st.steps || []);", ""],                                   // the ticks are forgotten with the work
  stepstay: ["app.js", "S.doneSteps = []; Suite.setDone([]);", ""],                             // Clear leaves the last file's ticks
};
let pass = 0, fails = 0; function check(name, ok, info) { if (ok) pass++; else fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
// a small figure: a tall box and a wider one round its middle, on one bone; prop: a plain box with no bones
function boxes(list, rigged) {
  const bytes = [], json = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] }; let at = 0;
  const put = (arr, type, ct, extra) => { const b = Buffer.from(arr.buffer); json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); json.accessors.push(Object.assign({ bufferView: json.bufferViews.length - 1, componentType: ct, count: arr.length / { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type], type }, extra)); bytes.push(b, Buffer.alloc((4 - b.length % 4) % 4)); at += b.length + (4 - b.length % 4) % 4; return json.accessors.length - 1; };
  if (rigged) { json.nodes.push({ name: "pelvis", translation: [0, 1, 0] }); json.scenes[0].nodes.push(0); json.skins = [{ joints: [0], inverseBindMatrices: put(Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1]), "MAT4", 5126) }]; }
  for (const [name, w, y0, y1] of list) { const V = []; for (const x of [-w, w]) for (const y of [y0, y1]) for (const z of [-w * 0.6, w * 0.6]) V.push(x, y, z);
    const F = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3], attributes = { POSITION: put(Float32Array.from(V), "VEC3", 5126, { min: [-w, y0, -w * 0.6], max: [w, y1, w * 0.6] }) };
    if (rigged) { attributes.JOINTS_0 = put(new Uint8Array(32), "VEC4", 5121); attributes.WEIGHTS_0 = put(Float32Array.from({ length: 32 }, (_, i) => (i % 4 ? 0 : 1)), "VEC4", 5126); }
    json.meshes.push({ name, primitives: [{ attributes, indices: put(Uint16Array.from(F), "SCALAR", 5123) }] }); json.nodes.push(Object.assign({ name, mesh: json.meshes.length - 1 }, rigged ? { skin: 0 } : {})); json.scenes[0].nodes.push(json.nodes.length - 1); }
  const bin = new Uint8Array(Buffer.concat(bytes)); json.buffers[0].byteLength = bin.length; return G.build(json, bin);
}
(async () => {
  for (const f in PINS) check(f + " is its home's, byte for byte", crypto.createHash("sha256").update(fs.readFileSync(path.join(DIR, f))).digest("hex") === PINS[f]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pipe-")); fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/^(\.git|test|test_model|docs|tools)([\\/]|$)/.test(path.relative(DIR, f)) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, br[0]), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[1])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.replace(br[1], () => br[2])); }
  const fig = boxes([["body", 0.2, 0, 1.75], ["Tunic", 0.25, 0.8, 1.4]], true), files = { "a_sword_seated.glb": boxes([["Sword", 0.03, 0, 0.9]]), "tobb_with_prop.glb": fig, "tobb_gripped.glb": fig, "grip.json": Buffer.from("{}") };
  const zip = (name, more) => { const p = path.join(tmp, name); fs.writeFileSync(p, zipSync(Object.assign({}, files, more))); return p; }, made = P.write(files, null, { step: { id: "grip", tool: "MeshGrip", version: "1" }, steps: ["cut", "dress"], figure: { path: "tobb_gripped.glb", info: {} }, part: "grips", value: { path: "grip.json" } });
  const good = zip("good.zip", made.files), newer = zip("newer.zip", { "pipeline.json": P.text(Object.assign({}, made.manifest, { version: 99 })) }), old = zip("old.zip", {});
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  try {
    const pg = await (await browser.newContext({ viewport: { width: 1360, height: 820 } })).newPage(), errs = []; pg.on("pageerror", e => errs.push(e.message)); pg.on("dialog", d => d.accept()); await pg.goto("file://" + path.join(tmp, "index.html")); await pg.evaluate(() => localStorage.setItem("clothpin:guide", "1"));
    const names = () => pg.evaluate(() => window.__clothpin.pieces.map(p => p.name).sort().join()), ticks = () => pg.$$eval("#suite .done", e => e.map(x => x.dataset.step).join()), wait = async n => { await pg.waitForFunction(n => window.__clothpin.pieces.length >= n, n, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(500); };
    await pg.setInputFiles("#modelInput", newer); await pg.waitForTimeout(1200); check("a zip from a newer version of the tools is refused, and says so", await names() === "" && /newer version of the tools/.test(await pg.textContent("#toast")), await pg.textContent("#toast"));
    await pg.evaluate(() => document.getElementById("forget").click()); await pg.waitForTimeout(300);
    await pg.setInputFiles("#modelInput", good); await wait(2); check("a zip with pipeline.json opens the figure it names, once, and leaves the prop out", await names() === "Tunic,body", await names());
    check("... and ticks the steps it has been through", await ticks() === "cut,grip", await ticks());
    await pg.waitForFunction(() => window.__clothpin.savedAt > 0 && !window.__clothpin.dirty, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(600); await pg.reload(); await pg.waitForTimeout(800); await pg.evaluate(() => document.getElementById("resume").click()); await wait(2); check("Continue brings the ticks back with the work", await names() === "Tunic,body" && await ticks() === "cut,grip", await ticks());
    await pg.evaluate(() => document.getElementById("forget").click()); await pg.waitForTimeout(500); check("Clear takes the ticks away", await ticks() === "", await ticks());
    await pg.setInputFiles("#modelInput", old); await wait(5); check("a zip without pipeline.json opens as before: every model in it", await names() === "Sword,Tunic,Tunic,body,body", await names());
    check("no page errors", !errs.length, errs.join(" | "));
  } finally { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(pass + " pass, " + fails + " fail"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
