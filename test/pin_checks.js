// Pin notes checks (page, Chromium, opened from disk): numbered pins with a note each, handed to an AI helper,
// without changing any control the tool already has.   node test/pin_checks.js
//   BREAK=<name> copies the tool with one part broken on purpose; each must fail its check.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  // the click never reaches the pins
  pindrop: ["app.js", "if (pinNotes && !S.noPinNotes && pinNotes.active())", "if (false)"],
  // the pins take every button, so right drag no longer turns the view while the button is on
  pinsteal: ["app.js", "    if (e.pointerType === \"touch\" && pointers.size === 2) { drag = { kind: \"two\" }; return; }\n", "    if (pinNotes && pinNotes.tryDrop(e.clientX, e.clientY)) { drag = { kind: \"none\" }; return; }\n    if (e.pointerType === \"touch\" && pointers.size === 2) { drag = { kind: \"two\" }; return; }\n"],
  // the pins are not kept with the work
  pinsave: ["app.js", "pins: pinNotes ? pinNotes.get() : null,", "pins: null,"],
  // typing a note reaches the tool keys (G picks Grab, M picks Move...): two guards, the note's own and the page's
  // text-field rule, so the break takes both away
  pinkeys: [["pin_notes.js", "ta.addEventListener(\"keydown\", e => e.stopPropagation());", ""], ["app.js", "|| t.tagName === \"TEXTAREA\" ||", "||"]],
  // a finger drops its pin as it touches, so a two-finger pinch drops a stray pin
  pintouch: ["app.js", '{ drag = e.pointerType === "touch" ? { kind: "pintap", x: e.clientX, y: e.clientY } : pinNotes.tryDrop', '{ drag = e.pointerType === "touch" ? pinNotes.tryDrop(e.clientX, e.clientY) && { kind: "none" } : pinNotes.tryDrop'],
  // the hand-off has no picture
  pinpicture: ["pin_notes.js", "if (!o.snapshot) return null;", "return null;"],
  // a pin drawn on the view catches the mouse, so a drag that starts on a pin no longer turns the view
  pinblock: ["pin_notes.js", "pointer-events: none; user-select: none; }", "pointer-events: auto; user-select: none; }"],
};
let fails = 0; function check(name, ok, info) { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
// a plain test model: a tall box (body) and a wider short box round its middle (tunic), in metres
function boxObj() {
  const L = [], box = (nm, x0, x1, y0, y1, z0, z1, base) => {
    L.push("o " + nm); for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) L.push("v " + x + " " + y + " " + z);
    const f = [[1, 2, 4, 3], [5, 7, 8, 6], [1, 5, 6, 2], [3, 4, 8, 7], [1, 3, 7, 5], [2, 6, 8, 4]];
    for (const q of f) L.push("f " + q.map(i => i + base).join(" "));
  };
  box("body", -0.15, 0.15, 0, 1.75, -0.1, 0.1, 0); box("tunic", -0.2, 0.2, 0.8, 1.45, -0.14, 0.14, 8);
  return L.join("\n") + "\n";
}
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "meshtailor-pins-"));
  fs.cpSync(DIR, tmp, { recursive: true, filter: f => !/[\\/]test[\\/]/.test(f) || /[\\/]test$/.test(f) });
  if (B) { const br = BREAKS[B]; if (!br) throw new Error("unknown BREAK " + B);
    for (const [file, from, to] of Array.isArray(br[0]) ? br : [br]) { const f = path.join(tmp, file), s = fs.readFileSync(f, "utf8"); if (!s.includes(from)) throw new Error("BREAK " + B + " not found in " + file); fs.writeFileSync(f, s.replace(from, to)); } }
  const model = path.join(tmp, "boxes.obj"); fs.writeFileSync(model, boxObj());
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, hasTouch: true }), pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto("file://" + path.join(tmp, "index.html"));
  await pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  await pg.setInputFiles("#modelInput", model);
  await pg.waitForFunction(() => window.__clothpin.pieces.length >= 2, null, { timeout: 60000 }); await pg.waitForTimeout(400);
  await pg.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setPaused(true); for (const p of S.pieces) { if (p.aside) A.putOn ? A.putOn(p) : 0; } A.setTool("grab"); });
  await pg.evaluate(() => document.querySelector("#guide") && (document.querySelector("#guide").hidden = true));
  await pg.waitForTimeout(300);
  const box = await pg.locator("#view").boundingBox();
  // a spot on the model: the screen point of the tunic's middle
  const spot = async () => pg.evaluate(() => { const S = window.__clothpin, c = document.getElementById("view"), p = S.pieces.find(q => q.name === "tunic") || S.pieces[0];
    const b = new THREE.Box3().setFromObject(p.mesh), m = b.getCenter(new THREE.Vector3()); m.z = b.max.z; const v = m.project(window.__clothpinCam || S.camera || null); return v; });
  // the camera is not on S; find the tunic's centre on screen by scanning for a hit instead
  const hitPoint = await pg.evaluate(([w, h]) => { const A = window.__clothpinApi;
    for (let y = 0.3; y < 0.8; y += 0.02) for (let x = 0.35; x < 0.65; x += 0.02) { const pn = A.pinNotes(); const r = document.getElementById("view").getBoundingClientRect();
      const hit = A.hitAt ? A.hitAt({ x: x * r.width, y: y * r.height, w: r.width, h: r.height }) : null; if (hit) return { x: r.left + x * r.width, y: r.top + y * r.height, name: hit.piece.name }; }
    return null; }, [box.width, box.height]);
  check("setup: a spot on the model was found", !!hitPoint, JSON.stringify(hitPoint));
  if (!hitPoint) { await browser.close(); process.exit(1); }
  const S = () => pg.evaluate(() => { const S = window.__clothpin; return { tool: S.tool, hold: !!S.hold, az: S.orbit.az, dist: S.orbit.dist, pins: window.__clothpinApi.pinNotes().get().pins.length }; });

  // 1. with the button off, a click does what it always did (Grab picks up), and no pin
  await pg.mouse.click(hitPoint.x, hitPoint.y); await pg.waitForTimeout(200);
  let s = await S();
  check("off: a click with Grab picks the piece up as before, and drops no pin", s.hold && s.pins === 0, JSON.stringify(s));
  await pg.mouse.click(hitPoint.x, hitPoint.y); await pg.waitForTimeout(200); // put it down
  await pg.evaluate(() => { const S = window.__clothpin; if (S.hold) window.__clothpinApi.putDown(); });

  // 2. button on: a click drops pin 1 and does not pick anything up
  await pg.click("#pinNoteToggle");
  await pg.mouse.click(hitPoint.x, hitPoint.y); await pg.waitForTimeout(200);
  s = await S();
  check("pindrop: with Pin a note on, a click drops numbered pin 1 (and picks nothing up)", s.pins === 1 && !s.hold, JSON.stringify(s));
  const dot = await pg.locator(".pn-pin").count();
  check("pindrop: pin 1 is drawn on the view", dot === 1, dot + " shown");
  // 3. a note typed into it is kept, and the letters never reach the tool keys
  const t0 = (await S()).tool;
  if (s.pins) { await pg.locator(".pn-row textarea").first().click(); await pg.keyboard.type("Gap at the left armhole, close it"); }
  s = await S();
  const note = await pg.evaluate(() => { const d = window.__clothpinApi.pinNotes().get().pins[0]; return d ? d.text : null; });
  check("pinkeys: typing a note keeps it and changes no tool (letters G, M, T... stay in the note)", note === "Gap at the left armhole, close it" && s.tool === t0, JSON.stringify({ note, tool: s.tool, was: t0 }));
  // 4. controls stay as they are while the button is on: right drag turns, the wheel zooms, keys pick tools
  const a0 = await S();
  await pg.mouse.move(hitPoint.x, hitPoint.y); await pg.mouse.down({ button: "right" }); await pg.mouse.move(hitPoint.x + 120, hitPoint.y + 10, { steps: 6 }); await pg.mouse.up({ button: "right" });
  await pg.waitForTimeout(150); const a1 = await S();
  check("pinsteal/pinblock: with Pin a note on, right drag (started on pin 1 itself) still turns the view and drops no pin", Math.abs(a1.az - a0.az) > 0.05 && a1.pins === a0.pins, "az " + a0.az.toFixed(3) + " -> " + a1.az.toFixed(3) + ", pins " + a1.pins);
  await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pg.mouse.wheel(0, 300); await pg.waitForTimeout(150); const a2 = await S();
  check("controls: the wheel still zooms with Pin a note on", Math.abs(a2.dist - a1.dist) > 1e-3, a1.dist.toFixed(3) + " -> " + a2.dist.toFixed(3));
  await pg.locator("#view").focus(); await pg.keyboard.press("m"); await pg.waitForTimeout(100); const a3 = await S();
  check("controls: tool keys still work with Pin a note on (M picks Move)", a3.tool === "move", a3.tool);
  await pg.keyboard.press("g"); await pg.waitForTimeout(100);
  // 5. a second pin is number 2; turned off, a click is the tool's again
  await pg.evaluate(() => window.__clothpinApi.setTool("grab"));
  const hp2 = await pg.evaluate(() => { const A = window.__clothpinApi, r = document.getElementById("view").getBoundingClientRect();
    for (let y = 0.2; y < 0.9; y += 0.02) for (let x = 0.3; x < 0.7; x += 0.02) { const hit = A.hitAt({ x: x * r.width, y: y * r.height, w: r.width, h: r.height }); if (hit) return { x: r.left + x * r.width, y: r.top + y * r.height }; } return null; });
  if (hp2) { await pg.mouse.click(hp2.x, hp2.y); await pg.waitForTimeout(150); }
  const nums = await pg.evaluate(() => window.__clothpinApi.pinNotes().get().pins.map(p => p.n));
  check("pindrop: the next pin is number 2", JSON.stringify(nums) === "[1,2]", JSON.stringify(nums));
  // 5b. touch: one finger drops a pin when it lifts; two fingers still pinch-zoom and drop nothing
  if (hp2) { await pg.touchscreen.tap(hp2.x, hp2.y); await pg.waitForTimeout(200); }
  const nt = await pg.evaluate(() => window.__clothpinApi.pinNotes().get().pins.map(p => p.n));
  check("pintouch: a one-finger tap drops pin 3", JSON.stringify(nt) === "[1,2,3]", JSON.stringify(nt));
  const cdp = await ctx.newCDPSession(pg), cx = box.x + box.width / 2, cy = box.y + box.height / 2, d0 = (await S()).dist;
  const tp = (k, a) => [{ x: cx - a, y: cy, id: 1 }, { x: cx + a, y: cy, id: 2 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp(0, 40) });
  for (let a = 50; a <= 160; a += 10) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp(0, a) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await pg.waitForTimeout(200);
  const pz = await S();
  check("pintouch: with Pin a note on, a two-finger pinch still zooms and drops no pin", Math.abs(pz.dist - d0) > 1e-3 && pz.pins === 3, "dist " + d0.toFixed(3) + " -> " + pz.dist.toFixed(3) + ", pins " + pz.pins);
  await pg.evaluate(() => { const P = window.__clothpinApi.pinNotes(), g = P.get(); g.pins = g.pins.filter(p => p.n < 3); g.next = 3; P.set(g); });
  await pg.click("#pinNoteToggle");
  // 6. kept with the work and brought back
  const back = await pg.evaluate(() => { const A = window.__clothpinApi, st = A.stateJson(); const kept = JSON.parse(JSON.stringify(st)); A.pinNotes().set(null); A.applyState(kept); return A.pinNotes().get().pins.map(p => [p.n, p.text]); });
  check("pinsave: pins and their notes are kept with the work and come back", back.length === 2 && back[0][1] === "Gap at the left armhole, close it", JSON.stringify(back));
  // 7. the hand-off: a zip with the notes, the points and a picture with the pins
  const [dl] = await Promise.all([pg.waitForEvent("download", { timeout: 20000 }).catch(() => null), pg.click("#pinNoteHand")]);
  let names = [], md = "", png = 0;
  if (dl) { const f = await dl.path(), u8 = fs.readFileSync(f); let o = 0;
    while (o + 30 < u8.length && u8.readUInt32LE(o) === 0x04034b50) { const n = u8.readUInt16LE(o + 26), sz = u8.readUInt32LE(o + 18), nm = u8.slice(o + 30, o + 30 + n).toString(); const data = u8.slice(o + 30 + n, o + 30 + n + sz);
      names.push(nm); if (nm === "notes_for_agent.md") md = data.toString(); if (nm === "view.png") png = data.length; o += 30 + n + sz; } }
  check("handoff: Hand off to agent saves a zip with the notes, the points and a picture", names.join(",") === "notes_for_agent.md,notes.json,view.png", names.join(","));
  check("handoff: the notes name each pin, its note and where it is in the model's units", /## 1/.test(md) && md.includes("Gap at the left armhole, close it") && /model_point: -?\d/.test(md), md.split("\n").slice(0, 12).join(" | ").slice(0, 300));
  check("pinpicture: the picture is a real image of the view", png > 2000, png + " bytes");
  // 8. Remove and Clear
  await pg.click(".pn-row button >> nth=0"); await pg.waitForTimeout(100);
  const left = await pg.evaluate(() => window.__clothpinApi.pinNotes().get().pins.map(p => p.n));
  check("remove: Remove 1 takes away pin 1 only", JSON.stringify(left) === "[2]", JSON.stringify(left));
  check("noerrors: no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await browser.close();
  console.log(fails ? fails + " pin checks FAILED" : "all pin checks pass");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
