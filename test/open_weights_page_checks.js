// All eight weights of an opened body (Chromium, opened from disk): node test/open_weights_page_checks.js   (about 1 minute)
//   BREAK=<name>: open8 (an opened file read as four weights a point)   loader4 (the loader's own scaling of the first four left in)
// A body with eight weights a point (made here, saved, opened again) keeps them, and the cloth made on it gets eight. Found
// 21 Dec 2026 on the band's outfits: the saved bodies' weights added to up to 1.3 and their cloth had four a point.
//   BODY=<file.glb> also opens that body and compares it with its own file
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { chromium } = require("playwright"), IO = require("../tools/glb_io.js");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = { open8: ["!S.noOpen8", "false"], loader4: ["if (s2 > 0 && s2 < 1 && Math.abs(s1 - 1) < 1e-3)", "if (false)"] };
let fails = 0; const ok = (n, c, i) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + n + (i ? "  " + i : "")); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-open8-")); fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]\.git([\\/]|$)/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B); const f = path.join(tmp, "app.js"), s = fs.readFileSync(f, "utf8"); if (!s.includes(br[0])) throw new Error("BREAK " + B + " no longer matches"); fs.writeFileSync(f, s.split(br[0]).join(br[1])); }
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] }), errs = [];
  const page = async () => { const pg = await (await b.newContext({ viewport: { width: 700, height: 700 } })).newPage(); pg.on("pageerror", e => errs.push(e.message)); await pg.goto("file://" + path.join(tmp, "index.html"));
    await pg.evaluate(() => { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); }); await pg.waitForTimeout(1500); return pg; };
  const ready = pg => pg.waitForFunction(() => window.__clothpin.pieces.some(p => p.role === "body") && document.getElementById("loading").hidden, null, { timeout: 180000 });
  const save = async pg => Buffer.from(await pg.evaluate(async () => { const S = window.__clothpin; S.exportRig = S.exportBody = true; S.lastExport = null; document.getElementById("export").click(); for (let k = 0; k < 900 && !S.lastExport; k++) await new Promise(r => setTimeout(r, 200));
    const g = new Uint8Array(S.lastExport), o = []; for (let i = 0; i < g.length; i += 32768) o.push(String.fromCharCode.apply(null, g.subarray(i, i + 32768))); return btoa(o.join("")); }), "base64");
  const open = async (pg, buf) => { await pg.evaluate(async s => { const u = Uint8Array.from(atob(s), c => c.charCodeAt(0)); await window.__clothpinApi.openFiles([new File([u], "body.glb")], { quiet: true }); }, buf.toString("base64")); await ready(pg); };
  let src; if (process.env.BODY) src = fs.readFileSync(process.env.BODY); else { const pg = await page(); await pg.evaluate(() => window.__clothpinApi.newBody({ gender: 1, age: 0.5, muscle: 0.5, weight: 0.5, height: 0.5 }, "man")); await ready(pg); src = await save(pg); await pg.close(); }
  const pg = await page(); await open(pg, src);
  await pg.evaluate(() => { window.__clothpin.noKindCard = true; window.__clothpinApi.clothe("tunic"); });
  await pg.waitForFunction(() => window.__clothpin.pieces.some(q => q.garment) && !window.__clothpin.garmentBusy, null, { timeout: 900000, polling: 500 });
  const A = IO.read(src), Z = IO.read(await save(pg)), a = IO.meshes(A)[0], z = IO.meshes(Z), an = IO.skinOf(A).bones.map(q => q.name), zn = IO.skinOf(Z).bones.map(q => q.name), body = z.find(m => /body/i.test(m.name) && !/under/.test(m.name)) || z[0], cloth = z.find(m => /tunic/i.test(m.name));
  let d = 0; const n = Math.min(a.P.length, body.P.length) / 3; for (let i = 0; i < n; i++) { const t = {}; for (let k = 0; k < a.k; k++) t[an[a.idx[i * a.k + k]]] = (t[an[a.idx[i * a.k + k]]] || 0) + a.w[i * a.k + k]; for (let k = 0; k < body.k; k++) { const q = zn[body.idx[i * body.k + k]]; t[q] = (t[q] || 0) - body.w[i * body.k + k]; } for (const q in t) d = Math.max(d, Math.abs(t[q])); }
  const off = m => { let q = 0; for (let i = 0; i < m.P.length / 3; i++) { let s = 0; for (let k = 0; k < m.k; k++) s += m.w[i * m.k + k]; q = Math.max(q, Math.abs(s - 1)); } return q; };
  ok("kept: an opened body is saved with the weights it came with (within 0.001) (breaks open8, loader4)", a.k === 8 && body.k === 8 && d < 0.001, a.k + " in, " + body.k + " out, largest change " + d.toFixed(5));
  ok("cloth: the garment made on it has eight weights a point (break open8)", cloth.k === 8, cloth.k + " a point");
  ok("whole: every saved point's weights add to 1 (break open8)", z.every(m => off(m) < 0.001), z.map(m => m.name + " off " + off(m).toFixed(4)).join(", "));
  if (errs.filter(e => !/ServiceWorker/.test(e)).length) { fails++; console.log("FAIL page errors " + errs[0]); }
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log(fails ? fails + " open-weights check(s) FAILED" : "all open-weights checks pass"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
