// Page checks for MeshTailor.  node test/checks.js            (MODEL=<a .glb with a body, cloth and a knife>)
//                            BREAK=<name> node test/checks.js   serves the page with one feature broken on purpose
// The page is served from this folder (and once from file://). Every check below must fail under its break.
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), MODEL = process.env.MODEL || path.join(DIR, "..", "models", "test_outfit.glb");
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;

// Each break undoes one feature (a [find, replace] in app.js) so its check must fail.
const BREAKS = {
  roles: ['if (SOLID_WORDS.test(name)) return "solid";', ""],
  restload: ["if (!S.noRestAfterLoad) { S.asleep = true;", "if (false) { S.asleep = true;"],
  stitch: ["const sol = unpin || S.noStitch ? null : solidNear(hit.point, p);", "const sol = null;"],
  stitchfollow: ["    if (!S.noStitch) followStitches();\n", ""],
  stitchsave: ["p.stitch = q.stitch ? q.stitch.filter(", "p.stitch = q.stitch ? [].filter("],
  zoomfar: ["S.zoomMax = Math.max(12 * S.unit, 4 * all.getSize(new THREE.Vector3()).length());", "S.zoomMax = 12 * S.unit;"],
  bodyguess: ["return heights.every((h, i) => i === k || heights[k] >= 1.5 * h) ? k : -1;", "return k;"],
  exactpage: ["if (resting && !S.noExactSkin) { const gg", "if (false) { const gg"],
  tipspage: ["if (!S.noTips) for (let k = 0; k < 3 && F.tipsOut(", "if (false) for (let k = 0; k < 3 && F.tipsOut("],
  carrylag: ["function solidMoved(p) { if (p) carryAttached(p); if (S.noColLater)", "function solidMoved(p) { if (p) carryAttached(p); if (true)"],
  attach: ["if (sol && asSolid && !S.noAttach) {", "if (false) {"],
  wornonly: ["const P = S.oldStack ? samplePoints(q, 12000) : wornPoints(F, q);", "const P = samplePoints(q, 12000);"],
  loosekeep: ["if (S.oldLoose) c.resizeAll(1 - v / 100);", "if (true) c.resizeAll(1 - v / 100);"],
  pinnote: ["let np = 0; if (!S.noPinNote)", "let np = 0; if (false)"],
  pickkeep: ["if (nIn > 0.02 * c.n && (nIn > 0.25 * c.n || S.oldPickFit))", "if (nIn > 0.02 * c.n)"],
  attachcarry: ["function solidMoved(p) { if (p) carryAttached(p);", "function solidMoved(p) {"],
  attachsave: ["p.attach = q.attach ? q.attach.filter(a => order[a.to])", "p.attach = q.attach ? [].filter(a => order[a.to])"],
  healsize: ["if (!S.noHealSize) { c.setRestFromCurrent();", "if (false) { c.setRestFromCurrent();"],
  pinstill: ["if (S.oldPinLive) setLive(p);", "setLive(p);"],
  solidpin: ["const asSolid = p.role === \"solid\";", "const asSolid = false;"],
  autoheal: ["const healed = autoHealSmall(p);", "const healed = 0;"],
  allsolid: ['const role = guess === "body" ? "body" : "solid";', 'const role = guess;'],
  legend: ['["Tab", "take the layer behind"], ', ""],
  follow: ["        h.piece.cloth.moveGrab(target.x, target.y, target.z);\n", ""],
  lock: ["if (h.moved) putDown(); else { h.locked = true;", "if (true) putDown(); else { h.locked = true;"],
  tab: ["const hit = hitAt(at, null, depth);", "const hit = hitAt(at, null, 0);"],
  gravkeys: ['const GRAV_KEYS = { "1": "down", "2": "hug",', 'const GRAV_KEYS = { "1": "down", "2": "down",'],
  sideways: ['case "left": v[0] = -right.x * g; v[2] = -right.z * g; break;', 'case "left": v[1] = -g; break;'],
  pin: ["for (const i of ids) c.pin[i] = unpin ? 0 : 1;", ""],
  tighten: ["c.resize(h.x, h.y, h.z, handR(), (S.hold.shift ? 0.25 : -0.25) * realDt);", ""],
  patchfollow: ["    if (patchView && !S.noPatchFollow) followPatchView();", ""],
  patchview: ["clearPatchView(); if (S.noPatchView ||", "clearPatchView(); if (true ||"],
  patchbrush: ["if (S.noPatch) return;", "return;"],
  solidseat: ["if (S.noSolidSeat || !p || p.role !== \"solid\") return 0;", "return 0;"],
  sew: ["if (e.shiftKey && !S.noSew) {", "if (false) {"],
  aside: ["if (!opts.inPlace) layAside(S.pieces.slice(n0));", ""],
  cover: ["    if (S.noCover) return;\n", "    return;\n"],
  fill: ["    if (S.noFill) return false;\n    const p = isGarment", "    return false;\n    const p = isGarment"],
  fillerase: ["I[o + 1] = I[o + 2] = a; const k", "const k"],
  healcarry: ["      if (!S.oldHealCarry) {", "      if (false) {"],
  fillcurrent: ["{ brush: true, srcAt, current: !S.noFillCurrent }", "{ brush: true, srcAt, current: false }"],
  fillouter: ["const h = S.noFillOuter ? hits[0] : (pick || last);", "const h = hits[0];"],
  fillband: ["h0[i] = hm[i] + lift; hs += h0[i]; hn++;", "h0[i] = hm[i] - 0.0015 * u; hs += h0[i]; hn++;"],
  fillpalette: ["const palOn = () => !S.noFillPalette;", "const palOn = () => false;"],
  fillnet: ["function ownVerts(p) { return S.oldNet || !p.origBase ? p.base.length / 3 :", "function ownVerts(p) { return true ? p.base.length / 3 :"],
  fillsolid: ["const ex = p.bind.ex; if (ex) { const X = p.cloth.x,", "const ex = p.bind.ex; if (false) { const X = p.cloth.x,"],
  bakegrow: ["if (!S.noBakeGrow) { const T = p.mesh.geometry.index.array,", "if (false) { const T = p.mesh.geometry.index.array,"],
  dress: ["if (!list.length || S.noDress) {", "if (true) {"],
  fillview: ["const viewFill = !S.bodyFill;", "const viewFill = false;"],
  viewclone: ["if (UVA && !S.noViewClone) {", "if (false) {"],
  fillviewback: ["const near = hits[k].find(s => Math.abs(s - depth[k]) < tol);", "const near = hits[k][0];"],
  onelayer: ["const r = S.noOneLayer ? null : makeOneLayer(p);", "const r = null;"],
  onelayerweld: ["const key = S.noOneLayerWeld ? null :", "const key = true ? null :"],
  shape: ["let dh = (hs - q[2]) * R * str * fall;", "let dh = 0;"],
  shapewall: ["const NR = g.attributes.normal ? g.attributes.normal.array : null, one = !S.noShapeWall && NR;", "const NR = g.attributes.normal ? g.attributes.normal.array : null, one = false;"],
  shapetie: ["const tie = p.cloth && p.bind && !S.noShapeFrame,", "const tie = false,"],
  smoothcap: ["const safe = !S.noSmoothSafe, cap = 0.2 * R;", "const safe = false, cap = 0.2 * R;"],
  tidy: ["if (!S.noTidy) for (let k = 0; k < 3 && trimTeeth(h, c, R); k++);", ""],
  trimsave: ["function trimmedOf(p) { if (S.noTrimSave) return null;", "function trimmedOf(p) { return null;"],
  seamnormals: ["if (S.noSeamNormals || !p.oneLayer) return;", "return;"],
  onelayerclamp: ["if (!S.noOneLayerClampUv) { if (a < 0) a = 0;", "if (false) { if (a < 0) a = 0;"],
  fringeown: ["groups, own: fringeTris ? own : null },", "groups, own: null },"],
  fringe: ["noFringe: !!S.noOneLayerFringe,", "noFringe: true,"],
  savecache: ["function once(o, make) { if (S.noSaveCache) return make();", "function once(o, make) { return make();"],
  hempick: ["this.memX.set(this.x); this.hemOn = true;", "this.memX.set(this.x);", "core"],
  onelayeruv: ["if (!ok && !S.noOneLayerUvFix) {", "if (false) {"],
  onelayeraside: ["const onM = p.aside && !S.noOneLayerAside ? p.mesh.parent.matrixWorld : p.mesh.matrixWorld,", "const onM = p.mesh.matrixWorld,"],
  onelayersave: ["oneLayer: p.oneLayer && !S.noOneLayerSave ?", "oneLayer: false ?"],
  settle: ["const r = S.noSettle ? null : settleSolid(p);", "const r = null;"],
  settlelift: ["const lifted = S.noSettleLift ? 0 : seatOnLayers(p);", "const lifted = 0;"],
  filltight: ["far = 0.07 * u, start = -0.008 * u;", "far = 0.07 * u, start = 0.002 * u;"],
  fillfallback: ["ok = closeIds(h.piece, r, ids, { brush: true, srcAt, current: true });", "ok = false;"],
  folds: ["const amount = S.foldAmount === undefined ? 0.6 : S.foldAmount;", "const amount = 0;"],
  joins: ["    if (S.noJoins || !joins.length) return out;", "    return out;"],
  close: ["const c = cover; if (!c || S.noClose) return false;", "const c = cover; if (true) return false;"],
  bakefast: ['const BREAK_BAKEFAST = /BREAKBAKEFAST/.test("");', 'const BREAK_BAKEFAST = true;'],
  closetex: ["ctx.putImageData(img, rect.x, rect.y);", ""],
  clone: ["cloneDab(S.hold, hit); return true;", "return true;"],
  cloneundo: ['if (s.pixels) { putPixels(s, "before");', 'if (s.pixels) {'],
  paintsave: ["if (S.noPaintSave) return null;", "return null;"],
  clonekey: ['p: "patch", k: "clone" };', 'p: "patch" };'],
  smooth: ["if (!near.length || S.noSmooth) return;", "return;"],
  smoothedge: ["for (const [k, c] of cnt) if (c === 1) {", "for (const [k, c] of cnt) if (c >= 1) {"],
  smoothundo: ["p.base = new Float32Array(p.base); const g = p.mesh.geometry.clone(); p.mesh.geometry = g;", "const g = p.mesh.geometry;"],
  smoothsave: ["if (S.noSmoothSave || !p.origBase) return null;", "return null;"],
  smoothkey: ['k: "clone", o: "smooth" };', 'k: "clone" };'],
  patchsave: ["patchPNG: p.patchCanvas && !S.noPatchSave ?", "patchPNG: false ?"],
  asidekey: ["if ((k === \"h\" || k === \"H\") && !S.hold) {", "if (false) {"],
  asideexport: ["|| (p.aside && !S.noAsideExport)) continue;\n      p.mesh.updateMatrixWorld();", ") continue;\n      p.mesh.updateMatrixWorld();"],
  pullthrough: ["c.opts.pullThrough = !!S.pullThrough;", "c.opts.pullThrough = true;"],
  patchdepth: ["depthTest: !S.noPatchDepth, transparent: true, opacity: 0.9", "depthTest: false, transparent: true, opacity: 0.9"],
  patchrim: ["if (!S.noPatchRim) for (let i = 0;", "if (false) for (let i = 0;"],
  pintight: ["return pinTight(hit);", "tight = false;"],
  shiftroll: ['const BREAK_ROLL = /BREAKROLL/.test("");', 'const BREAK_ROLL = true;'],
  shiftturn: ["if (h.piece.role === \"solid\" && S.shiftDown && !S.noShiftTurn) {", "if (false) {"],
  solidturn: ["if (e.shiftKey) turnPiece(S.hold.piece, 0, s); else turnPiece(S.hold.piece, s, 0);", ""],
  undo: ["if (q.cloth && p.cloth) { p.cloth.restore(q.cloth);", "if (q.cloth && p.cloth && false) { p.cloth.restore(q.cloth);"],
  export: ["const geo = p.mesh.geometry.clone(); geo.applyMatrix4(p.mesh.matrixWorld); geo.computeVertexNormals();\n      const m = new THREE.Mesh(geo, p.mesh.material); m.name = p.name; g.add(m);",
    "const geo = p.mesh.geometry.clone(); geo.attributes.position.array.set(p.base); geo.applyMatrix4(p.mesh.matrixWorld);\n      const m = new THREE.Mesh(geo, p.mesh.material); m.name = p.name; g.add(m);"],
  resume: ["if (x.length === c.x.length) { c.x.set(x);", "if (false) { c.x.set(x);"],
  popout: ["sdf, floorY: S.ground, steps: S.steps, selfHit: true };", "sdf: null, floorY: S.ground, steps: S.steps, selfHit: true };"],
  layers: ["for (let k = 0; k < me; k++) { const q = L[k];", "for (let k = 0; k < 0; k++) { const q = L[k];"],
  fabric: ["Object.assign(p.opts, f, { fabric: e.target.value });", "Object.assign(p.opts, { fabric: e.target.value });"],
  layerbtn: ["const t = L[j].layer; L[j].layer = p.layer; p.layer = t;", "const t = p.layer;"],
  skin: ["if (bh) { const nrm = bodySkinNormal(bh.point)", "if (false) { const nrm = bodySkinNormal(bh.point)"],
  sleep: ["if (S.still > 45) {", "if (false) {"],
  pokewarn: ["return bad.length ? \" Note: \"", "return false ? \" Note: \""],
  skintight: ["tight: true, reach: 0.2 * S.unit, smooth: 6", "tight: false, reach: 0.2 * S.unit, smooth: 6"],
  outbutton: ["if (F && !S.oldPopOut) c.fitOut(", "if (false) c.fitOut("],
  solidcarry: ['if (p.role === "solid" && role === "cloth" && !S.noSolidCarry) carrySolidPlacement(p);', ""],
  autofit: ["if (F && netInside(c, F) > 0.02 * c.n) {", "if (false) {"],
  skinfix: ["const F = S.field && !S.noSkinFix ? S.field : null;", "const F = null;"],
  pokedeep: ["if (s[0] < dd) kd++;", "", "core"],
  healthrough: ["return inside >= 4;", "return false;"],
  healapply: ["    applyHeal(p, add, true);\n", ""],
  healundo: ["if (q.topo && q.topo.geo !== p.mesh.geometry) {", "if (false) {"],
  healsave: ["if (q.heals && !p.heals) for (const h of q.heals)", "if (false) for (const h of q.heals)"],
  lightdraw: ["const every = S.noLightDraw ? 1 :", "const every = true ? 1 :"],
  lightnormals: ["if (resting || S.noLightDraw || a.count < 20000", "if (S.noLightDraw || a.count < 20000"],
  idleskip: ["if (S.noIdleSkip || moving ||", "if (true || moving ||"],
  idlewake: ["camKey !== lastCam || t < kickUntil", "t < kickUntil"],
  nobody: ["if (!r && !S.noStandIn) {", "if (false) {"],
  garmentnotbody: ["const looksWorn = name => !S.noGarmentNotBody && GARMENT_WORDS.test(name)", "const looksWorn = name => false && GARMENT_WORDS.test(name)"],
  zip: ["for (const n in ent) if (!/\\/$/.test(n)) files.push(new File([ent[n]], baseName(n)));", ""],
};
const B = process.env.BREAK;
if (B && !BREAKS[B]) throw new Error("unknown BREAK " + B);
function serveFile(f) {
  let s = fs.readFileSync(f, "utf8");
  if (B && BREAKS[B]) {
    const [a, b, where] = BREAKS[B];
    const target = where === "core" ? "drape_core.js" : "app.js";
    if (path.basename(f) === target) { if (!s.includes(a)) throw new Error("BREAK " + B + " no longer matches " + target); s = s.replace(a, b); }
  }
  return s;
}
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const srv = http.createServer((q, r) => {
  const f = path.join(DIR, decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/, "/index.html"));
  if (!f.startsWith(DIR) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  const ext = path.extname(f);
  r.writeHead(200, { "content-type": types[ext] || "application/octet-stream" });
  if (ext === ".js" && /app\.js|drape_core\.js/.test(f)) r.end(serveFile(f)); else fs.createReadStream(f).pipe(r);
}).listen(0);

const results = [];
function check(name, ok, info) { results.push({ name, ok }); console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
const want = n => !ONLY || ONLY.includes(n);
let r_balloon_note = "";

(async () => {
  const port = srv.address().port, browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  const url = "http://localhost:" + port + "/index.html";
  await pg.goto(url);
  await pg.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; localStorage.setItem("clothpin:legend", ""); } catch (e) {} });
  await pg.setInputFiles("#modelInput", MODEL);
  await pg.waitForFunction(() => window.__clothpin.pieces.length > 0, null, { timeout: 90000 });
  await pg.waitForTimeout(300);
  const E = (fn, arg) => pg.evaluate(fn, arg);
  const onScreen = name => E(n => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => p.name.includes(n));
    const bb = new THREE.Box3().setFromObject(p.mesh), c = bb.getCenter(new THREE.Vector3()); c.z = bb.max.z; const v = c.clone().project(A.camera);
    const r = document.getElementById("view").getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, name);
  const holding = () => E(() => window.__clothpin.hold ? window.__clothpin.hold.piece.name : null);
  async function pickByMouse(name) { // click at the piece, Tab until it is the one held
    const at = await onScreen(name); await pg.mouse.move(at.x, at.y); await pg.mouse.down(); await pg.mouse.up();
    for (let t = 0; t < 6; t++) { const h = await holding(); if (h && h.includes(name)) return at; await pg.keyboard.press("Tab"); }
    return (await holding() || "").includes(name) ? at : null;
  }

  // 1. roles guessed from names
  if (want("roles")) {
    const r = await E(() => Object.fromEntries(window.__clothpin.pieces.map(p => [p.name, p.role])));
    const body = Object.entries(r).filter(([n, v]) => v === "body").map(([n]) => n);
    check("allsolid: one body, and every other piece comes in as Solid", body.length === 1 && /body/.test(body[0]) && Object.values(r).filter(v => v !== "body").every(v => v === "solid"), JSON.stringify(r));
    const g = await E(() => Object.fromEntries(window.__clothpin.pieces.map(p => [p.name, p.guess])));
    check("roles: the name's guess is kept (knife and boots solid, garments cloth)", g[Object.keys(g).find(n => /knife/.test(n))] === "solid" && g[Object.keys(g).find(n => /boot/.test(n))] === "solid" && g[Object.keys(g).find(n => /tunic/.test(n))] === "cloth", JSON.stringify(g));
  }
  await E(() => window.__clothpinApi.useGuessedRoles()); // the rest of the checks work on the garments as cloth
  // 2. legend has every key the page answers to
  if (want("legend")) {
    const txt = await E(() => document.getElementById("help").textContent);
    const need = ["Right drag", "Wheel", "W A S D", "Click", "Tab", "Q E", "Esc", "G", "N", "T", "M", "P", "F", "K", "O", "H", "[ ]", "1-8", "0", "X", "Ctrl Z", "Ctrl Y", "R", "Alt"];
    const missing = need.filter(k => !txt.includes(k));
    check("legend: every key and mouse move is listed", missing.length === 0, missing.length ? "missing " + missing.join(", ") : "");
  }
  // 3-5. pick up by click, Tab to the layer behind, it sticks to the cursor, click puts it down
  if (want("grab")) {
    const at = await pickByMouse("belt");
    check("tab: Tab reaches the belt under the tunic", !!at, "holding " + (await holding()));
    const locked = await E(() => !!(window.__clothpin.hold && window.__clothpin.hold.locked));
    // 24 Nov 19:48: hems "always bounce back": taking hold of a piece makes its hems remember the shape it had
    const hem = await E(() => { const h = window.__clothpin.hold, c = h && h.piece.cloth; return c ? { on: !!c.hemOn, patches: c.hemC ? c.hemC.length : 0 } : null; });
    check("hempick: taking hold of cloth sets its hems to spring back to the shape it had", hem && hem.on, JSON.stringify(hem));
    check("lock: a click (no drag) leaves the piece stuck to the cursor", locked);
    const before = await E(() => { const c = window.__clothpin.hold.piece.cloth, i = c._grab.ids[0]; return [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]]; });
    for (let i = 1; i <= 10; i++) { await pg.mouse.move(at.x, at.y - i * 10); await pg.waitForTimeout(30); }
    await pg.waitForTimeout(300);
    const after = await E(() => { const h = window.__clothpin.hold; if (!h) return null; const c = h.piece.cloth, i = c._grab.ids[0]; return [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]]; });
    check("follow: the held spot rises with the mouse", after && after[1] - before[1] > 0.05, after ? "rose " + (after[1] - before[1]).toFixed(3) : "not held");
    await pg.mouse.down(); await pg.mouse.up();
    check("put down: a second click lets go", !(await holding()));
  }
  // 6. gravity keys
  if (want("gravity")) {
    await pg.keyboard.press("4");
    const v = await E(() => window.__clothpinApi.gravityVector());
    check("sideways: key 4 pulls sideways, not down", Math.abs(v[1]) < 1e-6 && Math.hypot(v[0], v[2]) > 5, JSON.stringify(v.map(x => +x.toFixed(2))));
    // key 2 pulls the belt in toward the body: its mean distance from the body's middle shrinks
    await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /belt/.test(p.name)); A.select(p); A.setLive(p); A.ensureCloth(p); });
    const spread = () => E(() => { const c = window.__clothpin.live.cloth; let s = 0, cx = 0, cz = 0; for (let i = 0; i < c.n; i++) { cx += c.x[i * 3]; cz += c.x[i * 3 + 2]; } cx /= c.n; cz /= c.n; for (let i = 0; i < c.n; i++) s += Math.hypot(c.x[i * 3] - cx, c.x[i * 3 + 2] - cz); return s / c.n; });
    await E(() => { const c = window.__clothpin.live.cloth; const s = c.x; for (let i = 0; i < c.n; i++) { s[i * 3] *= 1.25; s[i * 3 + 2] *= 1.25; } c.prev.set(s); }); // loosen it away from the body first
    const r0 = await spread();
    await pg.keyboard.press("2"); await pg.waitForTimeout(2500);
    const r1 = await spread();
    check("gravkeys: key 2 pulls the cloth in onto the body", (await E(() => window.__clothpin.grav)) === "hug" && r1 < r0 * 0.95, r0.toFixed(3) + " -> " + r1.toFixed(3));
    await pg.keyboard.press("1");
  }
  // 7. pins hold
  if (want("pin")) {
    await pg.keyboard.press("n");
    const at = await onScreen("tunic");
    const id = await E(at => { const A = window.__clothpinApi, S = window.__clothpin; const r = document.getElementById("view").getBoundingClientRect(); const hit = A.hitAt({ x: at.x - r.left, y: at.y - r.top, w: r.width, h: r.height }, q => q.role === "cloth"); A.pinAt(hit, false); const c = hit.piece.cloth; const i = c.pin.indexOf(1); return { i, name: hit.piece.name, p: i >= 0 ? [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]] : null }; }, at);
    await pg.keyboard.press("6"); await pg.waitForTimeout(1500); await pg.keyboard.press("1");
    const p1 = await E(id => { const p = window.__clothpin.pieces.find(p => p.name === id.name), c = p.cloth; return id.i >= 0 ? [c.x[id.i * 3], c.x[id.i * 3 + 1], c.x[id.i * 3 + 2]] : null; }, id);
    const moved = id.p && p1 ? Math.hypot(p1[0] - id.p[0], p1[1] - id.p[1], p1[2] - id.p[2]) : 1;
    check("pin: a pinned spot stays put while gravity pushes", id.i >= 0 && moved < 1e-5, id.name + " moved " + moved.toExponential(1));
    await pg.keyboard.press("g");
  }
  // 7b. pin tight: Alt-click with Pin presses the cloth under the hand onto the skin and pins it there
  if (want("pin") || want("pintight")) {
    await pg.keyboard.press("n");
    const at = await onScreen("tunic");
    await E(() => window.__clothpinApi.useGuessedRoles()); await pg.waitForTimeout(300);
    const prep = await E(at => { const A = window.__clothpinApi, S = window.__clothpin, r = document.getElementById("view").getBoundingClientRect();
      const hit = A.hitAt({ x: at.x - r.left, y: at.y - r.top, w: r.width, h: r.height }, q => q.role === "cloth"); if (!hit) return null;
      const p = hit.piece, c = A.ensureCloth(p), F = A.bodyField(), s = [0, 0, 0, 0], R = S.handCm / 100 * S.unit, ids = c.near(hit.point.x, hit.point.y, hit.point.z, R * 0.6);
      c.pin.fill(0); A.setPaused && 0;
      for (const i of ids) if (F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s)) for (let k = 0; k < 3; k++) { c.x[i * 3 + k] += s[1 + k] * 0.015 * S.unit; c.prev[i * 3 + k] = c.x[i * 3 + k]; }
      A.writeMesh(p); return { name: p.name, ids }; }, at);
    await pg.keyboard.down("Alt"); await pg.mouse.click(at.x, at.y); await pg.keyboard.up("Alt"); await pg.waitForTimeout(200);
    const r = await E(prep => { const A = window.__clothpinApi, S = window.__clothpin, p = S.pieces.find(q => q.name === prep.name), c = p.cloth, F = A.bodyField(), s = [0, 0, 0, 0];
      let off = 0, n = 0, pinned = 0; for (const i of prep.ids) { if (c.pin[i]) pinned++; if (F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s)) { off = Math.max(off, Math.abs(s[0] - c.opts.gap)); n++; } }
      c.pin.fill(0); return { off: off / S.unit * 1000, n, pinned, all: prep.ids.length }; }, prep);
    check("pintight: Alt-click with Pin presses lifted cloth back onto the skin and pins it", !!prep && r.pinned === r.all && r.n > 0 && r.off < 2, prep ? r.pinned + " of " + r.all + " pinned, worst " + r.off.toFixed(1) + " mm off the skin gap" : "no tunic hit");
    await pg.keyboard.press("g");
  }
  // 8. tighten: holding the Tighten hand on the belt makes it smaller
  if (want("tighten")) {
    await pg.keyboard.press("t");
    const r = await E(() => { const S = window.__clothpin, p = S.pieces.find(p => /belt/.test(p.name)); window.__clothpinApi.select(p); window.__clothpinApi.setLive(p); const c = window.__clothpinApi.ensureCloth(p); let s = 0; for (let e = 0; e < c.size.length; e++) s += c.size[e]; return s / c.size.length; });
    await E(() => { const S = window.__clothpin, p = S.live, c = p.cloth; let cx = 0, cy = 0, cz = 0; for (let i = 0; i < c.n; i++) { cx += c.x[i * 3]; cy += c.x[i * 3 + 1]; cz += c.x[i * 3 + 2]; } S.hold = { kind: "tighten", piece: p, point: new THREE.Vector3(cx / c.n, cy / c.n, cz / c.n), shift: false }; S.handCm = 30; });
    await pg.waitForTimeout(1200);
    const r2 = await E(() => { const S = window.__clothpin; S.hold = null; S.handCm = 4; const c = S.live.cloth; let s = 0; for (let e = 0; e < c.size.length; e++) s += c.size[e]; return s / c.size.length; });
    check("tighten: holding Tighten on the belt shortens it", r2 < r * 0.97, r.toFixed(3) + " -> " + r2.toFixed(3));
    await pg.keyboard.press("g");
  }
  // 9. solids never bend; Q turns a held one
  if (want("solid")) {
    const ok0 = await pickByMouse("knife");
    const q0 = await E(() => window.__clothpin.pieces.find(p => /knife/.test(p.name)).mesh.quaternion.toArray());
    await pg.keyboard.press("q"); await pg.keyboard.press("q");
    const at = await onScreen("knife"); await pg.mouse.move(at.x + 40, at.y - 30); await pg.waitForTimeout(100);
    await pg.mouse.down(); await pg.mouse.up();
    const r = await E(() => { const p = window.__clothpin.pieces.find(p => /knife/.test(p.name)); const a = p.mesh.geometry.attributes.position.array; let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - p.base[i])); return { q: p.mesh.quaternion.toArray(), d, pos: p.mesh.position.length() }; });
    const turned = Math.abs(r.q[1] - q0[1]) + Math.abs(r.q[0] - q0[0]) + Math.abs(r.q[2] - q0[2]) > 0.05;
    check("solidturn: Q turns the held knife and moving carries it", !!ok0 && turned && r.pos > 0.005, "turned " + turned + ", moved " + r.pos.toFixed(3));
    check("solid: the knife's own shape never changes", r.d === 0, "max change " + r.d);
    // Shift + mouse turns a held solid any way, on the spot
    const ok1 = await pickByMouse("knife"), at1 = await onScreen("knife");
    const s0 = await E(() => { const p = window.__clothpin.pieces.find(p => /knife/.test(p.name)); const c = new THREE.Box3().setFromObject(p.mesh).getCenter(new THREE.Vector3()); return { q: p.mesh.quaternion.toArray(), c: c.toArray() }; });
    await pg.keyboard.down("Shift"); for (let k = 1; k <= 6; k++) { await pg.mouse.move(at1.x + 15 * k, at1.y + 12 * k); await pg.waitForTimeout(30); } await pg.keyboard.up("Shift");
    const s1 = await E(() => { const p = window.__clothpin.pieces.find(p => /knife/.test(p.name)); const c = new THREE.Box3().setFromObject(p.mesh).getCenter(new THREE.Vector3()); return { q: p.mesh.quaternion.toArray(), c: c.toArray() }; });
    const qd = Math.abs(s0.q[0] * s1.q[0] + s0.q[1] * s1.q[1] + s0.q[2] * s1.q[2] + s0.q[3] * s1.q[3]), ang = 2 * Math.acos(Math.min(1, qd)) * 180 / Math.PI;
    const cd = Math.hypot(s1.c[0] - s0.c[0], s1.c[1] - s0.c[1], s1.c[2] - s0.c[2]);
    // the side facing you rolls the way the mouse went (right and down here), like a ball under the hand
    const roll = await E(([a, b]) => { const A = window.__clothpinApi, q0 = new THREE.Quaternion().fromArray(a), q1 = new THREE.Quaternion().fromArray(b), d = q1.multiply(q0.invert());
      const toCam = new THREE.Vector3().setFromMatrixColumn(A.camera.matrixWorld, 2), v = toCam.clone().applyQuaternion(d);
      return { right: v.dot(new THREE.Vector3().setFromMatrixColumn(A.camera.matrixWorld, 0)), up: v.dot(new THREE.Vector3().setFromMatrixColumn(A.camera.matrixWorld, 1)), ring: !document.getElementById("turnRing").hidden }; }, [s0.q, s1.q]);
    await pg.keyboard.press("Escape");
    check("shiftroll: Shift + drag rolls the knife the way the mouse goes (its front follows the hand), with a ring drawn round it", roll.right > 0.1 && roll.up < -0.1, "front moved right " + roll.right.toFixed(2) + ", up " + roll.up.toFixed(2));
    check("shiftturn: Shift + mouse turns the held knife on the spot", !!ok1 && ang > 20 && cd < 0.01, "turned " + ang.toFixed(1) + " deg, centre moved " + cd.toFixed(4));
  }
  // 10. undo brings back a cloth move
  if (want("undo")) {
    const r = await E(async () => {
      const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.select(p); A.setLive(p); A.setPaused(true);
      const c = A.ensureCloth(p), x0 = c.x.slice(); A.pushUndo("test"); A.movePiece(p, new THREE.Vector3(0, 0.2, 0));
      const moved = c.x[1] - x0[1]; A.undo(); let e = 0; for (let i = 0; i < x0.length; i++) e = Math.max(e, Math.abs(c.x[i] - x0[i])); A.setPaused(false); return { moved, e };
    });
    check("undo: Ctrl+Z puts a moved garment back", r.moved > 0.19 && r.e < 1e-6, "moved " + r.moved.toFixed(3) + ", left " + r.e.toExponential(1));
  }
  // 11. export: the file holds the draped shapes
  if (want("export")) {
    const r = await E(async () => {
      const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name));
      A.setPaused(true); A.movePiece(p, new THREE.Vector3(0, 0.05, 0));
      const bytes = await A.glbOf(A.exportGroup(true));
      const gl = await new Promise((res, rej) => new THREE.GLTFLoader().parse(bytes.buffer, "", res, rej));
      const out = {}; gl.scene.traverse(o => { if (o.isMesh) out[o.name] = o.geometry.attributes.position; });
      const name = Object.keys(out).find(n => /tunic/.test(n)), a = out[name], live = p.mesh.geometry.attributes.position.array;
      let e = 0; for (let i = 0; i < Math.min(300, a.count); i++) e = Math.max(e, Math.abs(a.getY(i) - live[i * 3 + 1]));
      A.movePiece(p, new THREE.Vector3(0, -0.05, 0)); A.setPaused(false);
      return { meshes: Object.keys(out).length, pieces: S.pieces.filter(q => q.role !== "hidden").length, e, bytes: bytes.length };
    });
    check("export: the .glb has every piece with its draped shape", r.meshes === r.pieces && r.e < 1e-4, r.meshes + "/" + r.pieces + " pieces, shape error " + r.e.toExponential(1) + ", " + (r.bytes / 1e6).toFixed(1) + " MB");
  }
  // 12. out of the body: a garment that starts inside the body comes out once it moves
  if (want("popout")) {
    const r = await E(async () => {
      const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /underwear/.test(p.name));
      const c = A.ensureCloth(p), F = A.bodyField(), tol = 0.002 * S.unit; const before = F.insideCount(c.x, tol);
      A.select(p); A.setLive(p); A.setPaused(false); A.wake();
      await new Promise(r => setTimeout(r, 2500));
      return { before, after: F.insideCount(c.x, tol), ms: S.fieldMs };
    });
    check("popout: cloth inside the body comes out when it moves", r.before > 0 && r.after === 0, r.before + " -> " + r.after + " points inside (body grid built in " + Math.round(r.ms) + " ms)");
  }
  // 13. layers: the strap is stacked over the tunic and pelt under it, ends on top of them and does not tear
  if (want("layers")) {
    const r = await E(async () => {
      const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /strap/.test(p.name));
      A.setPaused(true); A.select(p); A.setLive(p); const c = A.ensureCloth(p);
      const order = A.layered().map(q => q.name);
      S.colDirty = true; const F = A.stackLayers();
      for (let f = 0; f < 90; f++) c.step(1 / 60, { gravity: [0, -9.8 * S.unit, 0], sdf: F, floorY: S.ground, steps: 20, selfHit: true });
      let worst = 0; for (let e = 0; e < c.L.length; e++) { const a = c.E[e * 2], b = c.E[e * 2 + 1]; worst = Math.max(worst, Math.hypot(c.x[a * 3] - c.x[b * 3], c.x[a * 3 + 1] - c.x[b * 3 + 1], c.x[a * 3 + 2] - c.x[b * 3 + 2]) / (c.L[e] * c.size[e])); }
      // strap points lying on the tunic must be farther from the skin than the tunic there
      const t = S.pieces.find(q => /tunic/.test(q.name)), T = t.cloth ? t.cloth.x : t.mesh.geometry.attributes.position.array, s = [0, 0, 0, 0];
      let near = 0, under = 0;
      for (let i = 0; i < c.n; i++) {
        const px = c.x[i * 3], py = c.x[i * 3 + 1], pz = c.x[i * 3 + 2]; let best = Infinity, bj = -1;
        for (let j = 0; j < T.length; j += 9) { const d = (T[j] - px) ** 2 + (T[j + 1] - py) ** 2 + (T[j + 2] - pz) ** 2; if (d < best) { best = d; bj = j; } }
        if (Math.sqrt(best) > 0.015 * S.unit) continue; near++;
        F.sample(px, py, pz, s); const sp = s[0]; F.sample(T[bj], T[bj + 1], T[bj + 2], s); if (sp < s[0] - 0.002 * S.unit) under++;
      }
      A.setPaused(false);
      const bbs = q => { const b = D2.bounds(q); return [b.lo.map(v => +v.toFixed(2)), b.hi.map(v => +v.toFixed(2))]; }; const D2 = window.DrapeCore;
      return { worst, near, under, order, sb: bbs(c.x), tb: bbs(T) };
    });
    check("layers: the strap does not tear (no edge over 1.3x at 20 substeps)", r.worst < 1.3, "worst stretch " + r.worst.toFixed(2) + "x");
    check("layers: where the strap lies on the tunic, it is on top", r.near > 20 && r.under <= r.near * 0.03, r.under + " of " + r.near + " under; layers " + r.order.join(" < ") + " strap " + JSON.stringify(r.sb) + " tunic " + JSON.stringify(r.tb));
  }
  // 13b. fabric: Leather sets stiff, grippy cloth in one go
  if (want("fabric")) {
    const r = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.select(p); const el = document.getElementById("fabric"); el.value = "leather"; el.dispatchEvent(new Event("change")); return { bend: p.opts.bend, grip: p.opts.grip, cb: p.cloth ? p.cloth.opts.bend : null }; });
    check("fabric: choosing Leather makes the tunic stiff and grippy", r.bend > 0.8 && r.grip > 0.65, JSON.stringify(r));
    await E(() => { const el = document.getElementById("fabric"); el.value = "cotton"; el.dispatchEvent(new Event("change")); });
  }
  // 13b2. pull-through: picked-up cloth stays out of the body by default (the engine's own check proves the passing when it is on)
  if (want("pullthrough")) {
    const r = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.select(p); if (p.role !== "cloth") A.setRole(p, "cloth"); const c = A.ensureCloth(p); return { on: c.opts.pullThrough }; });
    // 24 Nov 19:50: "make it harder for things to pass through the body again": off unless switched on
    check("pullthrough: cloth you carry stays out of the body (passing through is off unless switched on)", r.on === false, JSON.stringify(r));
  }
  // 13c. layer buttons: Closer to the body moves the strap one layer in
  if (want("layerbtn")) {
    const r = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /strap/.test(p.name)); A.select(p); const i0 = A.layered().indexOf(p); document.getElementById("layerIn").click(); const i1 = A.layered().indexOf(p); document.getElementById("layerOut").click(); const i2 = A.layered().indexOf(p); return { i0, i1, i2, shown: document.getElementById("layerNum").textContent }; });
    check("layerbtn: Closer to the body and Farther out move the strap a layer", r.i1 === r.i0 - 1 && r.i2 === r.i0, JSON.stringify(r));
  }
  // 13d. a held garment carried across the body rides on its skin
  if (want("skin")) {
    await pg.keyboard.press("g");
    // find a spot on screen where the belt is under the cursor (front and middle of it) and pick it up there
    const at = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /belt/.test(p.name)), r = document.getElementById("view").getBoundingClientRect();
      if (S.hold) A.putDown();
      A.select(p); document.getElementById("resetPiece").click(); A.setPaused(true); // the belt as it loaded, held still
      const bb = new THREE.Box3().setFromObject(p.mesh), c = bb.getCenter(new THREE.Vector3()); c.z = bb.max.z; const v = c.clone().project(A.camera);
      const x0 = (v.x + 1) / 2 * r.width, y0 = (1 - v.y) / 2 * r.height;
      for (let rad = 0; rad < 80; rad += 4) for (let a = 0; a < 6.28; a += rad ? 0.5 : 7) { const x = x0 + rad * Math.cos(a), y = y0 + rad * Math.sin(a); const hit = A.hitAt({ x, y, w: r.width, h: r.height }, q => /belt/.test(q.name));
        if (hit && A.pickUp(hit, { clientX: r.left + x, clientY: r.top + y })) { S.hold.locked = true; return { x: r.left + x, y: r.top + y }; } }
      return null; });
    const picked = !!at;
    if (at) await pg.mouse.move(at.x, at.y);
    const box = !at ? null : await E(() => { const S = window.__clothpin, A = window.__clothpinApi, b = S.pieces.find(p => p.role === "body"); const bb = new THREE.Box3().setFromObject(b.mesh); const r = document.getElementById("view").getBoundingClientRect(); const pr = v => { const q = v.clone().project(A.camera); return r.left + (q.x + 1) / 2 * r.width; }; return { l: pr(new THREE.Vector3(bb.min.x, (bb.min.y + bb.max.y) / 2, bb.max.z)), r: pr(new THREE.Vector3(bb.max.x, (bb.min.y + bb.max.y) / 2, bb.max.z)) }; });
    let worst = 0;
    for (let i = 1; i <= 12 && at; i++) {
      await pg.mouse.move(at.x + 70 * i / 12, at.y); await pg.waitForTimeout(40);
      const d = await E(() => { const S = window.__clothpin, h = S.hold; if (!h || !h.piece.cloth) return null; const c = h.piece.cloth, i = c._grab.ids[0], s = [0, 0, 0, 0]; window.__clothpinApi.bodyField().sample(c.holdTo[i * 3], c.holdTo[i * 3 + 1], c.holdTo[i * 3 + 2], s); return s[0] / S.unit; });
      if (d === null) { worst = 9; break; } worst = Math.max(worst, d);
    }
    await pg.keyboard.press("Escape"); await E(() => window.__clothpinApi.setPaused(false));
    check("skin: a held belt carried round the waist stays on the skin (within 4 cm)", picked && worst < 0.04, "picked " + picked + ", farthest " + (worst * 100).toFixed(1) + " cm");
  }
  // 13e. resting: still cloth stops being worked, and a touch wakes it
  if (want("sleep")) {
    const r = await E(async () => { const S = window.__clothpin, A = window.__clothpinApi; const t = S.pieces.find(p => /tunic/.test(p.name)); A.select(t); A.setLive(t); A.setGravity("down"); S.still = 0; S.asleep = false; const en = []; for (let k = 0; k < 80 && !S.asleep; k++) { await new Promise(r => setTimeout(r, 250)); if (S.live && k % 8 === 0) en.push(Math.sqrt(S.live.cloth.energy()) / S.unit * 1000); } { const c = S.live.cloth; let bi = 0, bv = 0; for (let i = 0; i < c.n; i++) { const v = Math.hypot(c.v[i*3], c.v[i*3+1], c.v[i*3+2]); if (v > bv) { bv = v; bi = i; } } const F = A.bodyField(), q = [0,0,0,0], q2 = [0,0,0,0]; F.sample(c.x[bi*3], c.x[bi*3+1], c.x[bi*3+2], q); F.sample(c.x[bi*3], c.x[bi*3+1], c.x[bi*3+2], q2, F.F); let nfast = 0; for (let i = 0; i < c.n; i++) if (Math.hypot(c.v[i*3], c.v[i*3+1], c.v[i*3+2]) > 0.05) nfast++; en.push("d " + (q[0]*100).toFixed(2) + " floor " + (q2[0]*100).toFixed(2) + " nfast " + nfast + " steps " + S.steps + " ms " + document.getElementById("speedNote").textContent); en.push("live " + S.live.name + " fastest " + bv.toFixed(2) + " at " + Array.from(c.x.slice(bi*3, bi*3+3)).map(v => v.toFixed(2)) + " pin " + c.pin[bi] + " hold " + c.hold[bi]); } window.__en = en.map(v => typeof v === "number" ? v.toFixed(1) : v).join(","); return S.asleep; });
    await pg.keyboard.press("Shift");
    const woke = await E(() => !window.__clothpin.asleep);
    check("sleep: settled cloth rests, and a key press wakes it", r && woke, "rested " + r + ", woke " + woke + ", mm/s " + await E(() => window.__en));
  }
  // 13f. export warns when cloth pokes into the body
  if (want("pokewarn")) {
    const r = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.setPaused(true); A.bodyField(); const c = A.ensureCloth(p), keep = c.x.slice();
      const b = S.pieces.find(q => q.role === "body"), bb = new THREE.Box3().setFromObject(b.mesh), m = bb.getCenter(new THREE.Vector3());
      for (let i = 0; i < 40; i++) { c.x[i * 3] = m.x; c.x[i * 3 + 1] = m.y; c.x[i * 3 + 2] = m.z; } A.writeMesh(p); const w = A.pokeWarning(); c.x.set(keep); c.prev.set(keep); A.writeMesh(p); A.setPaused(false); return w; });
    check("pokewarn: export names a garment that pokes into the body", /tunic/.test(r), r);
  }
  // 13b. fitting a garment from a smaller figure: squeezed 15% into the body, then each button
  const squeeze = (k) => `const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.setPaused(true);
      const c = A.ensureCloth(p), F = A.bodyField(); A.pushUndo("test squeeze");
      const folds = () => { const T = c.T, nt = T.length / 3, fn = new Float32Array(nt * 3), by = new Map(); let k = 0;
        for (let q = 0; q < nt; q++) { const a = T[q * 3] * 3, b = T[q * 3 + 1] * 3, d = T[q * 3 + 2] * 3, X = c.x, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[d] - X[a], vy = X[d + 1] - X[a + 1], vz = X[d + 2] - X[a + 2];
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; fn[q * 3] = nx / l; fn[q * 3 + 1] = ny / l; fn[q * 3 + 2] = nz / l;
          for (let e = 0; e < 3; e++) { const u = T[q * 3 + e], v = T[q * 3 + (e + 1) % 3], key = u < v ? u * c.n + v : v * c.n + u, L = by.get(key); if (L) L.push(q); else by.set(key, [q]); } }
        for (const L of by.values()) if (L.length === 2 && Math.abs(fn[L[0] * 3] * fn[L[1] * 3] + fn[L[0] * 3 + 1] * fn[L[1] * 3 + 1] + fn[L[0] * 3 + 2] * fn[L[1] * 3 + 2]) < 0.5) k++; return k; };
      const f0 = folds();
      for (let i = 0; i < c.n; i++) { const a = F.axisAt(c.x[i * 3 + 1]); c.x[i * 3] = a[0] + (c.x[i * 3] - a[0]) * ${k}; c.x[i * 3 + 2] = a[1] + (c.x[i * 3 + 2] - a[1]) * ${k}; }
      c.prev.set(c.x); A.writeMesh(p); A.select(p);
      // sideways: how far a spot moved round the body (not counting straight out), so spots that leave by another side show up
      const ang = () => c.x.slice();
      const turned = (x0) => { let k = 0; for (let i = 0; i < c.n; i++) { const a = F.axisAt(x0[i * 3 + 1]); let rx = x0[i * 3] - a[0], rz = x0[i * 3 + 2] - a[1]; const l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l;
        const dx = c.x[i * 3] - x0[i * 3], dz = c.x[i * 3 + 2] - x0[i * 3 + 2], side = Math.abs(-rz * dx + rx * dz); if (side > 0.03 * S.unit) k++; } return k; };
      const body = S.pieces.find(q => q.role === "body"), bb = new THREE.Box3().setFromObject(body.mesh), yHip = bb.min.y + (bb.max.y - bb.min.y) * 0.55;
      const off = () => { const s = [0, 0, 0, 0], d = []; for (let i = 0; i < c.n; i++) if (c.x[i * 3 + 1] > yHip && F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s) && s[0] < 0.1 * S.unit) d.push(s[0]); d.sort((a, b) => a - b); return d[Math.floor(d.length * 0.9)] / S.unit; };`;
  if (want("outbutton")) {
    const r = await E(new Function("return (async () => {" + squeeze(0.55) + `
      const a0 = ang(), before = A.netInside(c, F); document.getElementById("popOut").click();
      const out = { before, after: A.netInside(c, F), turned: turned(a0), n: c.n, poke: A.pokeCount(p), f0, f1: folds() }; A.undo(); A.undo(); A.setPaused(false); return out; })()`));
    check("outbutton: Out of the body brings a garment squeezed 45% into the body out (under 1.5% of it left in) without crumpling it badly", r.before > 20 && r.after <= r.n * 0.015 && r.f1 <= r.f0 * 3, r.before + " -> " + r.after + " inside, folds " + r.f0 + " -> " + r.f1);
  }
  if (want("skintight") || want("skinfix")) {
    const r = await E(new Function("return (async () => {" + squeeze(0.85) + `
      const big = () => { for (let i = 0; i < c.n; i++) { const a = F.axisAt(c.x[i * 3 + 1]); c.x[i * 3] = a[0] + (c.x[i * 3] - a[0]) * 1.4; c.x[i * 3 + 2] = a[1] + (c.x[i * 3 + 2] - a[1]) * 1.4; } c.prev.set(c.x); A.writeMesh(p); };
      big(); const offBefore = off(); document.getElementById("skinTight").click();
      const out = { offBefore, off: off(), inside: A.netInside(c, F), n: c.n, verts: p.mesh.geometry.attributes.position.count };
      // then the net dips 3 mm into the skin (as it can between steps): the garment drawn from it still stays out
      const s = [0, 0, 0, 0]; for (let i = 0; i < c.n; i++) if (F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s) && s[0] < 0.02 * S.unit) { const m = s[0] + 0.003 * S.unit; c.x[i * 3] -= s[1] * m; c.x[i * 3 + 1] -= s[2] * m; c.x[i * 3 + 2] -= s[3] * m; }
      A.writeMesh(p); out.poke = F.insideCount(p.mesh.geometry.attributes.position.array, 0.001 * S.unit); A.undo(); A.undo(); A.setPaused(false); return out; })()`));
    if (want("skintight")) check("skintight: a garment 20% too big comes in to the skin above the hips (9 in 10 spots within 1.5 cm) and out of it", r.offBefore > 0.02 && r.off < 0.015 && r.inside <= r.n * 0.01, "9 in 10 within " + (r.offBefore * 100).toFixed(1) + " -> " + (r.off * 100).toFixed(1) + " cm, " + r.inside + " inside");
    if (want("skinfix")) check("skinfix: the full garment stays out of the skin even where its net dips 3 mm in", r.poke <= r.verts * 0.002, r.poke + " of " + r.verts + " spots poke in");
  }
  // a solid put down rests on the pieces in the layers under it: the knife pushed 3 cm into the tunic is lifted out on putting down
  // Get dressed (Shift+H or the button) puts every laid-aside piece on where it was drawn, as one Ctrl+Z; Settle rests a
  // solid on what is under it, just clear: a block sunk 1 cm into a skirt and turned 6 degrees comes out to sit on it
  if (want("dress")) {
    const dctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); const pd = await dctx.newPage(); const ed = []; pd.on("pageerror", e => ed.push(e.message));
    await pd.goto(url); await pd.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await pd.setInputFiles("#modelInput", path.join(__dirname, "test_seat.glb"));
    await pd.waitForFunction(() => window.__clothpin.pieces.length > 2, null, { timeout: 60000 }); await pd.waitForTimeout(400);
    const a0 = await pd.evaluate(() => window.__clothpin.pieces.filter(p => p.aside).length);
    await pd.click("#getDressed"); await pd.waitForTimeout(200);
    const a1 = await pd.evaluate(() => { const S = window.__clothpin; return { aside: S.pieces.filter(p => p.aside).length, off: Math.max(...S.pieces.filter(p => p.role !== "body").map(p => p.mesh.position.length())) }; });
    await pd.keyboard.press("Control+z"); await pd.waitForTimeout(200);
    const a2 = await pd.evaluate(() => window.__clothpin.pieces.filter(p => p.aside).length);
    await pd.keyboard.press("Shift+H"); await pd.waitForTimeout(200);
    const a3 = await pd.evaluate(() => window.__clothpin.pieces.filter(p => p.aside).length);
    check("dress: Get dressed puts every laid-aside piece on where it was drawn, all at once (button and Shift+H), and one Ctrl+Z lays them aside again",
      a0 > 1 && a1.aside === 0 && a1.off < 1e-6 && a2 === a0 && a3 === 0 && ed.length === 0, "aside " + a0 + " -> " + a1.aside + " (furthest " + a1.off + "), undo " + a2 + ", Shift+H " + a3 + (ed.length ? " " + ed[0] : ""));
    const rs = await pd.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, u = S.unit; A.setPaused(true);
      const t = S.pieces.find(p => /skirt/.test(p.name)), k = S.pieces.find(p => /knife/.test(p.name)); A.setRole(t, "solid"); A.setRole(k, "solid"); A.layered(); k.layer = t.layer + 0.5 * u;
      const kb0 = new THREE.Box3().setFromObject(k.mesh), kc = kb0.getCenter(new THREE.Vector3()); k.mesh.applyMatrix4(new THREE.Matrix4().makeTranslation(-kc.x, -kc.y, -kc.z).premultiply(new THREE.Matrix4().makeRotationY(0.1)).premultiply(new THREE.Matrix4().makeTranslation(kc.x, kc.y, kc.z))); k.mesh.updateMatrixWorld(); k.solidVersion++; A.select(k);
      // how much of the block is behind the skirt (nearer the middle line than the skirt at that angle and height)
      window.__behind = () => { const sk = S.pieces.find(p => /skirt/.test(p.name)), SP = sk.mesh.geometry.attributes.position.array; k.mesh.updateMatrixWorld(); const KP = k.mesh.geometry.attributes.position.array, v = new THREE.Vector3(); let n = 0, b = 0;
        for (let i = 0; i < KP.length; i += 3) { v.fromArray(KP, i).applyMatrix4(k.mesh.matrixWorld); const a = Math.atan2(v.x, v.z), r = Math.hypot(v.x, v.z); let rs = 0;
          for (let j = 0; j < SP.length; j += 3) { if (Math.abs(SP[j + 1] - v.y) > 0.015 * u) continue; let da = Math.abs(Math.atan2(SP[j], SP[j + 2]) - a); if (da > Math.PI) da = 2 * Math.PI - da; if (da < 0.06) rs = Math.max(rs, Math.hypot(SP[j], SP[j + 2])); }
          if (!rs) continue; n++; if (r < rs - 0.002 * u) b++; } return +(b / Math.max(1, n)).toFixed(3); };
      return { back0: kb0.min.z / u, behind0: window.__behind() }; });
    await pd.click("#settle"); await pd.waitForTimeout(300);
    const rs2 = await pd.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, u = S.unit, k = S.pieces.find(p => /knife/.test(p.name)); const kb = new THREE.Box3().setFromObject(k.mesh);
      const again = A.settleSolid(k); return { behind: window.__behind(), back: kb.min.z / u, inside: again.before.inside, near: again.before.near, toast: (document.body.innerText.match(/Settled[^\n]*/) || [""])[0] }; });
    check("settle: Settle rests a solid on what is under it, just clear: a block 2 cm deep in a skirt and turned 6 degrees comes out onto the skirt, not through it to the skin (under 5% of it behind the skirt), nothing poking in, still touching close",
      rs2.inside <= 2 && rs2.near >= 1 && rs.behind0 > 0.2 && rs2.behind < 0.05 && /Settled/.test(rs2.toast) && ed.length === 0, JSON.stringify(Object.assign(rs, rs2)) + (ed.length ? " " + ed[0] : ""));
    await pd.close(); await dctx.close();
  }
  // The Cloth brush from the view (24 Nov: "the painting over the holes also fails often because it has to be on the
  // body which varie in depth from thhe cloth", "there need to be a way to do all of it without it being on the body at
  // all"): with the body hidden, and with the skirt standing 4 cm further out, a stroke over the band hole is closed at the
  // cloth's own depth (from the cloth round it), not on the far side of the skirt seen through the hole
  if (want("fillview")) {
    const vctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); const pv = await vctx.newPage(); const ev = []; pv.on("pageerror", e => ev.push(e.message));
    await pv.goto(url); await pv.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pv.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pv.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pv.waitForTimeout(400);
    const runView = (out) => pv.evaluate(out => { const A = window.__clothpinApi, S = window.__clothpin, u = S.unit, sk = S.pieces.find(q => /skirt/.test(q.name)), body = S.pieces.find(q => q.role === "body" || q.wasBody);
      A.setPaused(true); sk.mesh.updateMatrixWorld();
      // the band hole on the front, from the skirt itself: its widest gap in height straight in front
      const bb = new THREE.Box3().setFromObject(sk.mesh), c = bb.getCenter(new THREE.Vector3()), P = sk.mesh.geometry.attributes.position.array, v = new THREE.Vector3(), ys = [];
      const view = new THREE.Vector3(); A.camera.getWorldDirection(view); const fx = -view.x, fz = -view.z, fl = Math.hypot(fx, fz);
      for (let i = 0; i < P.length; i += 3) { v.fromArray(P, i).applyMatrix4(sk.mesh.matrixWorld); const dx = v.x - c.x, dz = v.z - c.z, r = Math.hypot(dx, dz); if ((dx * fx + dz * fz) / (r * fl) > 0.97) ys.push([v.y, r]); }
      ys.sort((a, b) => a[0] - b[0]); let gap = 0, gy = 0, R = 0; for (let k = 1; k < ys.length; k++) if (ys[k][0] - ys[k - 1][0] > gap) { gap = ys[k][0] - ys[k - 1][0]; gy = (ys[k][0] + ys[k - 1][0]) / 2; R = (ys[k][1] + ys[k - 1][1]) / 2; }
      if (out) { for (let i = 0; i < P.length; i += 3) { const dx = P[i] - c.x, dz = P[i + 2] - c.z; P[i] = c.x + dx * (R + 0.04 * u) / R; P[i + 2] = c.z + dz * (R + 0.04 * u) / R; } sk.mesh.geometry.attributes.position.needsUpdate = true; sk.base = new Float32Array(P); sk.origBase = new Float32Array(P); sk.finder = null; R += 0.04 * u; }
      // a strip of cloth behind the band at the back (the far side, seen through the hole)
      { const g = sk.mesh.geometry, P0 = g.attributes.position.array, I0 = g.index.array, n0 = P0.length / 3, bz = c.z - fz / fl * R * 0.9, bx = c.x - fx / fl * R * 0.9, sx = fz / fl * 0.1 * u, sz = -fx / fl * 0.1 * u;
        const P2 = new Float32Array(P0.length + 12); P2.set(P0); P2.set([bx - sx, gy - 0.03 * u, bz - sz, bx + sx, gy - 0.03 * u, bz + sz, bx + sx, gy + 0.03 * u, bz + sz, bx - sx, gy + 0.03 * u, bz - sz], P0.length);
        const I2 = new Uint32Array(I0.length + 6); I2.set(I0); I2.set([n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3], I0.length);
        const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.BufferAttribute(P2, 3)); if (g.attributes.uv) { const U = new Float32Array(g.attributes.uv.array.length + 8); U.set(g.attributes.uv.array); g2.setAttribute("uv", new THREE.BufferAttribute(U, 2)); }
        g2.setIndex(new THREE.BufferAttribute(I2, 1)); g2.computeVertexNormals(); sk.mesh.geometry = g2; sk.base = new Float32Array(P2); sk.origBase = new Float32Array(P2); sk.tris = sk.origTris = I2.length / 3; sk.finder = null; }
      if (body && !body.wasBody) { body.wasBody = true; A.setRole(body, "hidden"); body.mesh.visible = false; }
      const mid = new THREE.Vector3(c.x + fx / fl * R, gy, c.z + fz / fl * R); A.camera.position.copy(mid.clone().add(new THREE.Vector3(fx / fl, 0, fz / fl).multiplyScalar(0.8 * u))); A.camera.lookAt(mid); A.camera.updateMatrixWorld();
      S.handCm = 2; const nv0 = sk.base.length / 3, f0 = sk.mesh.geometry.index.count / 3;
      const side = new THREE.Vector3(fz / fl, 0, -fx / fl), pts = []; for (let k = -6; k <= 6; k++) pts.push(mid.clone().addScaledVector(side, k * 0.01 * u));
      if (!A.startFill({ piece: sk, point: pts[0] }, false)) return { started: false }; for (const q of pts) A.fillDab(S.hold, q); const h = S.hold; S.hold = null; const ok = A.finishFill(h);
      sk.mesh.updateMatrixWorld(); const X = sk.mesh.geometry.attributes.position.array, rs = []; for (let i = nv0; i < X.length / 3; i++) { v.fromArray(X, i * 3).applyMatrix4(sk.mesh.matrixWorld); const dx = v.x - c.x, dz = v.z - c.z; rs.push((dx * fx + dz * fz) / fl); }
      rs.sort((a, b) => a - b); const cm = x => +(x / u * 100).toFixed(2);
      return { ok: !!ok, gapCm: cm(gap), Rcm: cm(R), faces: sk.mesh.geometry.index.count / 3 - f0, frontMinCm: rs.length ? cm(rs[0]) : null, frontMedCm: rs.length ? cm(rs[rs.length >> 1]) : null, frontMaxCm: rs.length ? cm(rs[rs.length - 1]) : null, bake: sk.lastBake ? { cloned: sk.lastBake.cloned, texels: sk.lastBake.texels } : null, toast: (document.querySelector("#toast") || {}).innerText || "" }; }, out);
    const v1 = await runView(false);
    check("fillview: with the body hidden, the Cloth brush closes a band hole in the skirt at the skirt's own depth, from the cloth round it (every new point within 1.5 cm of the skirt's front, none on the far side seen through the hole)",
      v1.ok && v1.faces > 20 && v1.frontMinCm > v1.Rcm - 1.5 && v1.frontMaxCm < v1.Rcm + 1 && ev.length === 0, JSON.stringify(v1) + (ev.length ? " " + ev[0] : ""));
    // its picture is the skirt's own cloth seen beside the hole (24 Nov 18:24: big painted patches showed one flat
    // brown, which read as holes): nearly every texel copied from the cloth one brush width away on screen
    check("viewclone: the painted cloth's picture is copied from the skirt seen beside the hole (at least 90% of its texels), not one flat colour",
      v1.bake && v1.bake.texels > 50 && v1.bake.cloned >= 0.9 * v1.bake.texels, JSON.stringify(v1.bake));
    await pv.reload(); await pv.evaluate(() => { try { localStorage.clear(); localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pv.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pv.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pv.waitForTimeout(400);
    const v2 = await runView(true);
    check("fillviewfar: on a skirt standing 4 cm further out from the body, the brush still closes the hole at the skirt's depth",
      v2.ok && v2.faces > 20 && v2.frontMinCm > v2.Rcm - 1.5 && v2.frontMaxCm < v2.Rcm + 1 && ev.length === 0, JSON.stringify(v2) + (ev.length ? " " + ev[0] : ""));
    await pv.close(); await vctx.close();
  }
  // One layer: the selected garment remade as one sheet over the body (its outermost cloth only), picture kept
  // (24 Nov: "is there anyway to make it so all thhe layers become one layer")
  if (want("onelayer")) {
    const octx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); const po = await octx.newPage(); const eo = []; po.on("pageerror", e => eo.push(e.message));
    await po.goto(url); await po.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await po.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await po.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await po.waitForTimeout(400);
    // a lining 6 mm inside the skirt (its own faces, same picture) so there are two layers to make into one
    const o0 = await po.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, u = S.unit, sk = S.pieces.find(q => /skirt/.test(q.name)); A.setPaused(true); A.select(sk);
      const g = sk.mesh.geometry, P = g.attributes.position.array, I = g.index.array, n = P.length / 3, N = g.attributes.normal.array, P2 = new Float32Array(P.length * 2); P2.set(P);
      if (g.attributes.uv) { const U0 = g.attributes.uv.array, b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < U0.length; i += 2) { b[0] = Math.min(b[0], U0[i]); b[1] = Math.min(b[1], U0[i + 1]); b[2] = Math.max(b[2], U0[i]); b[3] = Math.max(b[3], U0[i + 1]); } window.__uvBox = b; }
      const bb = new THREE.Box3().setFromObject(sk.mesh), c = bb.getCenter(new THREE.Vector3());
      for (let i = 0; i < n; i++) { const dx = P[i * 3] - c.x, dz = P[i * 3 + 2] - c.z, l = Math.hypot(dx, dz) || 1; P2[(n + i) * 3] = P[i * 3] - dx / l * 0.006 * u; P2[(n + i) * 3 + 1] = P[i * 3 + 1]; P2[(n + i) * 3 + 2] = P[i * 3 + 2] - dz / l * 0.006 * u; }
      const I2 = new Uint32Array(I.length * 2); I2.set(I); for (let t = 0; t < I.length; t += 3) { I2[I.length + t] = I[t] + n; I2[I.length + t + 1] = I[t + 2] + n; I2[I.length + t + 2] = I[t + 1] + n; }
      const U = g.attributes.uv ? g.attributes.uv.array : null, U2 = U ? new Float32Array(U.length * 2) : null; if (U) { U2.set(U); U2.set(U, U.length); }
      const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.BufferAttribute(P2, 3)); if (U2) g2.setAttribute("uv", new THREE.BufferAttribute(U2, 2)); g2.setIndex(new THREE.BufferAttribute(I2, 1)); g2.computeVertexNormals();
      sk.mesh.geometry = g2; sk.base = new Float32Array(P2); sk.origBase = new Float32Array(P2); sk.tris = sk.origTris = I2.length / 3; sk.cloth = null; sk.proxy = null; sk.bind = null;
      // body rays: how many of them cross the skirt more than once (hits within 1 mm are one crossing: a ray through a corner)
      window.__layers = () => { const body = S.pieces.find(q => q.role === "body"), bg = body.mesh.geometry, tw = (m, A0) => { m.updateMatrixWorld(); const W = new Float32Array(A0), v = new THREE.Vector3(); for (let i = 0; i < W.length; i += 3) { v.fromArray(W, i).applyMatrix4(m.matrixWorld); v.toArray(W, i); } return W; };
        const B = { P: tw(body.mesh, bg.attributes.position.array), T: bg.index.array }, K = { P: tw(sk.mesh, sk.mesh.geometry.attributes.position.array), T: sk.mesh.geometry.index.array }, sm = CoverCore.samples(B), G = CoverCore.Grid([B, K], 0.03 * u);
        let rays = 0, one = 0, more = 0; for (let i = 0; i < sm.nv; i += 3) { const h = G.castAll(sm.S[i * 3] + sm.N[i * 3] * 0.002 * u, sm.S[i * 3 + 1] + sm.N[i * 3 + 1] * 0.002 * u, sm.S[i * 3 + 2] + sm.N[i * 3 + 2] * 0.002 * u, sm.N[i * 3], sm.N[i * 3 + 1], sm.N[i * 3 + 2], 0.12 * u);
          let k = 0, ex = [], last = -1; for (const x of h) { if (x[1] === 0) break; if (x[0] - last > 0.001 * u) k++; last = x[0]; ex.push(+(x[0] / u * 1000).toFixed(2)); } if (!k) continue; rays++; if (k === 1) one++; else { more++; if (!window.__ex) window.__ex = ex; } } const e = window.__ex; window.__ex = null; return { rays, one, more, faces: sk.mesh.geometry.index.count / 3, ex: e }; };
      window.__seams = () => { const g = sk.mesh.geometry, P = g.attributes.position.array, U = g.attributes.uv ? g.attributes.uv.array : null, I = g.index.array; if (!U) return { bad: 0, n: 0 }; const r = [];
        for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], dp = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (dp > 0) r.push(Math.hypot(U[a * 2] - U[b * 2], U[a * 2 + 1] - U[b * 2 + 1]) / dp); }
        const s = r.slice().sort((x, y) => x - y), med = s[s.length >> 1]; return { bad: r.filter(x => x > 4 * med + 0.002 / (0.01 * u)).length, n: r.length }; };
      return Object.assign(window.__layers(), { seams: window.__seams() }); });
    await po.click("#oneLayer"); await po.waitForTimeout(300);
    const o1 = await po.evaluate(() => { const S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name)), u = S.unit, oldP = sk.oneLayer ? null : null;
      return Object.assign(window.__layers(), { seams: window.__seams(), toast: (document.body.innerText.match(/one layer now[^\n]*/) || [""])[0], saved: !!JSON.parse(JSON.stringify(window.__clothpinApi.stateJson())).pieces.find(q => /skirt/.test(q.name)).oneLayer, verts: sk.mesh.geometry.attributes.position.count, tris: sk.mesh.geometry.index.count / 3,
        kept: (() => { const A = window.__clothpinApi, i = S.pieces.indexOf(sk), a = A.stateJson().pieces[i], b = A.stateJson().pieces[i]; return a.oneLayer === b.oneLayer && !!a.oneLayer; })() }); });
    check("onelayer: One layer makes a skirt with a lining into one sheet over the body (body rays cross it once, not twice), and says so",
      o0.more > 0.5 * o0.rays && o1.rays > 0.8 * o0.rays && o1.more < 0.02 * o1.rays && /one layer now/.test(o1.toast) && eo.length === 0, JSON.stringify({ before: o0, after: o1 }) + (eo.length ? " " + eo[0] : ""));
    check("onelayeruv: its picture is read straight off the garment, with no faces smeared across the picture's seams (under 1 in 1,000)",
      o1.seams.n > 0 && o1.seams.bad < o1.seams.n / 1000, JSON.stringify(o1.seams) + " before " + JSON.stringify(o0.seams));
    // light enough to stay quick (24 Nov 19:10: "the new rebuilt mesh causes sme lag"): corners shared by faces are
    // one point (one per face corner was 3 points a face)
    check("onelayerweld: the one sheet shares its corners (fewer points than faces, not three per face)", o1.verts > 0 && o1.verts < 1.2 * o1.tris, o1.verts + " points for " + o1.tris + " faces");
    // the page's own save (every few seconds while cloth moves) does not write the one sheet out again each time (24
    // Nov 19:34: "more stutters than lag")
    check("savecache: the page's save keeps the written-out one sheet instead of writing it again each time", o1.kept, String(o1.kept));
    // even shading and no stray picture (24 Nov 23:00: "many of the spots on here are shimmering"): (seamnormals) the
    // copies of a point at a picture seam share one normal; (onelayerclamp) every corner's picture place lies inside the
    // garment's own picture places (read on its triangle, not carried past it into another part of the picture)
    const oSn = await po.evaluate(() => { const S = window.__clothpin, u = S.unit, sk = S.pieces.find(q => /skirt/.test(q.name)), g = sk.mesh.geometry, X = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv ? g.attributes.uv.array : null;
      const key = new Map(); let worst = 0, groups = 0; for (let i = 0; i < X.length / 3; i++) { const k = Math.round(X[i * 3] / (1e-6 * u)) + "," + Math.round(X[i * 3 + 1] / (1e-6 * u)) + "," + Math.round(X[i * 3 + 2] / (1e-6 * u)); const j = key.get(k); if (j === undefined) { key.set(k, i); continue; } groups++;
        worst = Math.max(worst, 1 - (N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2])); }
      let out = 0; if (U && window.__uvBox) { const b = window.__uvBox; for (let i = 0; i < U.length; i += 2) if (U[i] < b[0] - 1e-4 || U[i] > b[2] + 1e-4 || U[i + 1] < b[1] - 1e-4 || U[i + 1] > b[3] + 1e-4) out++; }
      return { groups, worst: +worst.toFixed(4), out, n: U ? U.length / 2 : 0, box: !!window.__uvBox }; });
    check("seamnormals: the one sheet's copies of a point at a picture seam share one normal (even shading, no flecks)", oSn.groups > 0 && oSn.worst < 1e-3, JSON.stringify(oSn));
    check("onelayerclamp: every picture place of the one sheet lies within the garment's own picture places", oSn.box && oSn.n > 0 && oSn.out === 0, oSn.out + " of " + oSn.n + " outside");
    // kept when the page is reloaded (its own save), and Ctrl+Z puts the two layers back
    await po.evaluate(() => window.__clothpinApi.saveLocal()); await po.waitForTimeout(300); await po.reload(); await po.waitForTimeout(500);
    let o2 = null; try { await po.waitForSelector("#resume:not([hidden])", { timeout: 15000 }); await po.click("#resume"); await po.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await po.waitForTimeout(800);
      o2 = await po.evaluate(() => { const sk = window.__clothpin.pieces.find(q => /skirt/.test(q.name)); return { faces: sk.mesh.geometry.index.count / 3, one: !!sk.oneLayer }; }); } catch (e) { o2 = { err: e.message.slice(0, 80) }; }
    check("onelayersave: a piece made one layer stays one layer when the work is opened again", o2 && o2.one && o2.faces === o1.faces, JSON.stringify(o2) + " (made " + o1.faces + ")");
    // a piece still laid beside the body: One layer reads it where it was drawn to be worn, and it stays beside the body
    const o3 = await po.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, sk = S.pieces.find(q => /skirt/.test(q.name)); A.setPaused(true);
      A.layAside([sk]); const pos0 = sk.mesh.position.clone(), f0 = sk.mesh.geometry.index.count / 3; A.select(sk); const r = A.oneLayerPiece(sk);
      return { aside: !!sk.aside, moved: +pos0.distanceTo(sk.mesh.position).toFixed(4), off: +pos0.length().toFixed(3), f0, faces: sk.mesh.geometry.index.count / 3, made: !!r }; });
    check("onelayeraside: One layer works on a piece still laid beside the body (read where it was drawn to be worn) and leaves it beside the body",
      o3.made && o3.aside && o3.off > 0.1 && o3.moved < 1e-6 && o3.faces > 1000, JSON.stringify(o3));
    await po.close(); await octx.close();
  }
  if (want("solidseat")) {
    const p5 = await ctx.newPage({ viewport: { width: 1200, height: 800 } }); const e5 = []; p5.on("pageerror", e => e5.push(e.message));
    await p5.goto(url); await p5.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await p5.setInputFiles("#modelInput", path.join(__dirname, "test_seat.glb"));
    await p5.waitForFunction(() => window.__clothpin.pieces.length > 2, null, { timeout: 60000 }); await p5.waitForTimeout(400);
    // a 3 cm block (the knife) sits 2 cm deep in a skirt's front, the skirt in the layer under it: put down, it rests on the skirt
    const r = await p5.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, u = S.unit; A.setPaused(true);
      const t = S.pieces.find(p => /skirt/.test(p.name)), k = S.pieces.find(p => /knife/.test(p.name)); A.setRole(t, "solid"); A.setRole(k, "solid"); A.layered(); k.layer = t.layer + 0.5 * u;
      const z0 = k.mesh.position.z, kc = new THREE.Box3().setFromObject(k.mesh).getCenter(new THREE.Vector3());
      A.pickUp({ piece: k, point: kc, dist: 1 }, { clientX: 0, clientY: 0 }); A.putDown();
      const kb = new THREE.Box3().setFromObject(k.mesh); return { lift: (k.mesh.position.z - z0) / u, back: kb.min.z / u, again: A.seatOnLayers(k) / u }; });
    check("solidseat: a solid put down rests on the layer under it (a block 2 cm deep in a skirt is lifted onto it)", r.lift > 0.015 && r.lift < 0.04 && r.again < 0.003 && e5.length === 0, "lifted " + (r.lift * 100).toFixed(1) + " cm, its back now " + (r.back * 100).toFixed(1) + " cm from the middle (skirt 15), still in by " + (r.again * 100).toFixed(1) + " cm" + (e5.length ? ", " + e5[0] : ""));
    await p5.close();
  }
  if (want("solidcarry")) {
    const r = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.setPaused(true); A.pushUndo("test carry");
      const c0 = new THREE.Box3().setFromObject(p.mesh).getCenter(new THREE.Vector3()); A.setRole(p, "solid"); p.mesh.position.x += 0.05 * S.unit; p.mesh.updateMatrixWorld(); A.setRole(p, "cloth");
      const c = A.ensureCloth(p); let mx = 0; for (let i = 0; i < c.n; i++) mx += c.x[i * 3]; mx /= c.n; let m0 = 0; const u = S.unit;
      const out = { shift: (new THREE.Box3().setFromObject(p.mesh).getCenter(new THREE.Vector3()).x - c0.x) / u, pos: p.mesh.position.length(), net: mx }; return out; });
    const r2 = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)), c = p.cloth; let mx = 0; for (let i = 0; i < c.n; i++) mx += c.x[i * 3]; const b = new THREE.Box3().setFromObject(p.mesh).getCenter(new THREE.Vector3()); A.undo(); A.undo(); A.undo(); A.setPaused(false); return { netVsSeen: Math.abs(mx / c.n - b.x) / S.unit }; });
    check("solidcarry: a piece moved as a solid stays there when it turns to cloth, and the cloth is where it is seen", Math.abs(r.shift - 0.05) < 0.01 && r.pos < 1e-6 && r2.netVsSeen < 0.02, "moved " + (r.shift * 100).toFixed(1) + " cm, net off what is seen by " + (r2.netVsSeen * 100).toFixed(1) + " cm");
  }
  if (want("autofit")) {
    const r = await E(new Function("return (async () => {" + squeeze(0.85) + `
      const before = A.netInside(c, F); A.setTool("grab"); A.pickUp({ piece: p, point: new THREE.Vector3(c.x[0], c.x[1], c.x[2]), dist: 1 }, { clientX: 0, clientY: 0 });
      const after = A.netInside(c, F); A.putDown(); A.undo(); A.undo(); A.setPaused(false); return { before, after, n: c.n }; })()`));
    check("autofit: picking up a garment that sits inside the body brings it out first", r.before > 20 && r.after <= r.n * 0.01, r.before + " -> " + r.after + " inside");
  }
  // 13c. heal holes: a hole cut in the tunic's front is found and ticked, the neck and hem are left as openings, the
  // hole is closed, Ctrl+Z takes it back, and a saved project brings the heal back
  if (want("heal")) {
    const r = await E(async () => { try {
      const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.setPaused(true);
      const b = S.pieces.find(q => q.role === "body"), bb = new THREE.Box3().setFromObject(b.mesh), cx = (bb.min.x + bb.max.x) / 2, cy = bb.min.y + (bb.max.y - bb.min.y) * 0.62;
      const g0 = p.mesh.geometry, P = p.base, T = g0.index.array, keepTopo = { cloth: p.cloth, proxy: p.proxy, bind: p.bind, tris: p.tris, live: S.live, sel: S.sel }; let spot = -1, bz = -Infinity;
      for (let i = 0; i < P.length / 3; i++) if (Math.abs(P[i * 3] - cx) < 0.03 * S.unit && Math.abs(P[i * 3 + 1] - cy) < 0.03 * S.unit && P[i * 3 + 2] > bz) { bz = P[i * 3 + 2]; spot = i; }
      const sp = [P[spot * 3], P[spot * 3 + 1], P[spot * 3 + 2]], keep = [];
      for (let t = 0; t < T.length; t += 3) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += P[T[t + k] * 3] / 3; y += P[T[t + k] * 3 + 1] / 3; z += P[T[t + k] * 3 + 2] / 3; } if (Math.hypot(x - sp[0], y - sp[1], z - sp[2]) > 0.03 * S.unit) keep.push(T[t], T[t + 1], T[t + 2]); }
      const g = g0.clone(); g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1)); g.clearGroups(); p.mesh.geometry = g; p.cloth = null; p.proxy = null; p.bind = null; p.tris = keep.length / 3;
      A.select(p); document.getElementById("healFind").click();
      const h = A.healState(), w = h.found.weld;
      const nearSpot = ch => ch.loops.some(li => h.found.loops[li].pts.some(id => Math.hypot(w.W[id * 3] - sp[0], w.W[id * 3 + 1] - sp[1], w.W[id * 3 + 2] - sp[2]) < 0.05 * S.unit));
      const hole = h.choices.filter(nearSpot), others = h.choices.filter(c => !nearSpot(c));
      const out = { holeTicked: hole.length > 0 && hole.every(c => c.heal), openings: others.filter(c => c.kind === "opening").length, othersTicked: others.filter(c => c.heal && c.around > 0.2 * S.unit).map(c => c.kind + " " + Math.round(c.around / S.unit * 100) + " cm") };
      out.faces0 = p.tris; others.forEach(c => { c.heal = false; });
      document.getElementById("healGo").click();
      out.faces1 = p.mesh.geometry.index.count / 3; const after = A.findHoles(p); out.loopsNear = after.choices.filter(c => c.loops.some(li => after.found.loops[li].pts.some(id => Math.hypot(after.found.weld.W[id * 3] - sp[0], after.found.weld.W[id * 3 + 1] - sp[1], after.found.weld.W[id * 3 + 2] - sp[2]) < 0.05 * S.unit))).length;
      const st = A.stateJson(); A.undo(); out.facesUndo = p.mesh.geometry.index.count / 3;
      A.applyState(st); out.facesSaved = p.mesh.geometry.index.count / 3;
      A.undo(); p.mesh.geometry = g0; p.base = P; p.cloth = keepTopo.cloth; p.proxy = keepTopo.proxy; p.bind = keepTopo.bind; p.heals = undefined; p.tris = keepTopo.tris;
      S.live = keepTopo.live; if (keepTopo.sel) A.select(keepTopo.sel); if (p.cloth) A.writeMesh(p); S.colDirty = true; A.setPaused(false); A.wake();
      return out; } catch (e) { return { err: String(e.stack).slice(0, 600) }; }
    });
    if (r.err) console.log("  heal error", r.err);
    if (want("heal")) {
      check("healfind: a hole cut in the tunic is found and ticked; the neck, sleeves and hem are left open (nothing over 20 cm ticked)", r.holeTicked && r.openings >= 2 && !r.othersTicked.length, "openings " + r.openings + (r.othersTicked.length ? ", also ticked: " + r.othersTicked.join(", ") : ""));
      check("healgo: Heal ticked closes the hole with new cloth", r.faces1 > r.faces0 && r.loopsNear === 0, r.faces0 + " -> " + r.faces1 + " faces, " + r.loopsNear + " gaps left at the spot");
      check("healundo: Ctrl+Z takes a heal back", r.facesUndo === r.faces0, r.facesUndo + " faces after undo");
      check("healsave: a saved project brings the heal back", r.facesSaved === r.faces1, r.facesSaved + " faces after loading the save");
    }
  }
  // 13z. carrying a solid does not rebuild what the cloth rests on every frame (a heavy piece made it lag)
  if (want("carrylag")) {
    await E(() => { const S = window.__clothpin, A = window.__clothpinApi; A.setLive(S.pieces.find(p => /tunic/.test(p.name))); A.setPaused(false); A.wake(); A.stackLayers(); });
    const at = await pickByMouse("knife");
    const b0 = await E(() => window.__clothpin.layerBuilds || 0);
    if (at) for (let k = 0; k < 20; k++) { await pg.mouse.move(at.x + k * 3, at.y + k); await pg.waitForTimeout(30); }
    const b1 = await E(() => window.__clothpin.layerBuilds || 0);
    await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
    const b2 = await E(() => window.__clothpin.layerBuilds || 0);
    await E(() => window.__clothpinApi.undo());
    check("carrylag: carrying a solid rebuilds what the cloth rests on once, when it is put down, not every frame", !!at && b1 - b0 <= 1 && b2 > b1, "while carried " + (b1 - b0) + ", after " + (b2 - b1));
  }
  // 13a. Skin tight closes the small holes it pulls open by itself
  if (want("autoheal")) {
    const r = await E(async () => { try {
      const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(p => /tunic/.test(p.name)); A.setPaused(true);
      const b = S.pieces.find(q => q.role === "body"), bb = new THREE.Box3().setFromObject(b.mesh), cx = (bb.min.x + bb.max.x) / 2, cy = bb.min.y + (bb.max.y - bb.min.y) * 0.62;
      const g0 = p.mesh.geometry, P = p.base, T = g0.index.array, keepTopo = { cloth: p.cloth, proxy: p.proxy, bind: p.bind, tris: p.tris, live: S.live, sel: S.sel }; let spot = -1, bz = -Infinity;
      for (let i = 0; i < P.length / 3; i++) if (Math.abs(P[i * 3] - cx) < 0.03 * S.unit && Math.abs(P[i * 3 + 1] - cy) < 0.03 * S.unit && P[i * 3 + 2] > bz) { bz = P[i * 3 + 2]; spot = i; }
      const sp = [P[spot * 3], P[spot * 3 + 1], P[spot * 3 + 2]], keep = [];
      for (let t = 0; t < T.length; t += 3) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += P[T[t + k] * 3] / 3; y += P[T[t + k] * 3 + 1] / 3; z += P[T[t + k] * 3 + 2] / 3; } if (Math.hypot(x - sp[0], y - sp[1], z - sp[2]) > 0.012 * S.unit) keep.push(T[t], T[t + 1], T[t + 2]); }
      const g = g0.clone(); g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1)); g.clearGroups(); p.mesh.geometry = g; p.cloth = null; p.proxy = null; p.bind = null; p.tris = keep.length / 3;
      // as if made for a slimmer figure: 12% narrower, so Skin tight has to stretch it onto this body
      const P2 = new Float32Array(P); for (let i = 0; i < P2.length; i += 3) { P2[i] = cx + (P2[i] - cx) * 0.88; P2[i + 2] = sp[2] - 0.12 * S.unit + (P2[i + 2] - sp[2] + 0.12 * S.unit) * 0.88; }
      p.base = P2; g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P2), 3));
      A.select(p);
      const near = () => { const h = A.findHoles(p), w = h.found.weld; return h.found.loops.filter(L => L.around < 0.3 * S.unit && L.pts.some(id => Math.hypot(w.W[id * 3] - sp[0], w.W[id * 3 + 1] - sp[1], w.W[id * 3 + 2] - sp[2]) < 0.03 * S.unit)).length; };
      const out = { before: near(), arounds: (() => { const h = A.findHoles(p), w = h.found.weld; return h.found.loops.filter(L => L.pts.some(id => Math.hypot(w.W[id * 3] - sp[0], w.W[id * 3 + 1] - sp[1], w.W[id * 3 + 2] - sp[2]) < 0.03 * S.unit)).map(L => +(L.around / S.unit * 100).toFixed(1)); })() };
      document.getElementById("skinTight").click(); out.after = near(); { const cp = new Float32Array(p.mesh.geometry.attributes.position.array); out.skin = A.bodyField().exactOut(cp, 0.0012 * S.unit); { // the drawn tunic pressed 2.5 mm closer to the skin, then drawn again at rest: nothing may stand up through it
        const c = p.cloth, B = A.bodyField(), sm = [0, 0, 0, 0], x0 = c.x.slice(); for (let i = 0; i < c.n; i++) if (B.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], sm)) { const d = Math.min(0.0025 * S.unit, Math.max(0, sm[0])); c.x[i * 3] -= sm[1] * d; c.x[i * 3 + 1] -= sm[2] * d; c.x[i * 3 + 2] -= sm[3] * d; }
        A.writeMesh(p, true); const cq = new Float32Array(p.mesh.geometry.attributes.position.array); out.tips = B.tipsOut(cq, 0.0008 * S.unit, 0.012 * S.unit); c.x.set(x0); A.writeMesh(p, true); } } { const c = p.cloth; let sum = 0, k = 0; for (let e = 0; e < c.L.length - (c.nTies || 0); e++) { const a = c.E[e * 2] * 3, b = c.E[e * 2 + 1] * 3, d = Math.hypot(c.x[a] - c.x[b], c.x[a + 1] - c.x[b + 1], c.x[a + 2] - c.x[b + 2]); sum += Math.abs(d / (c.L[e] * c.size[e]) - 1); k++; } out.strain = sum / k; } { const F = A.stackLayers(), c = p.cloth, B = A.bodyField(); for (let f = 0; f < 90; f++) c.step(1 / 60, { gravity: [0, 0, 0], sdf: F, floorY: S.ground, steps: 10, selfHit: true }); let w = 0; const sm = [0, 0, 0, 0]; for (let i = 0; i < c.n; i++) if (B.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], sm) && sm[0] < -0.004 * S.unit) w++; out.sank = w; }
      A.undo(); p.mesh.geometry = g0; p.base = P; p.cloth = keepTopo.cloth; p.proxy = keepTopo.proxy; p.bind = keepTopo.bind; p.heals = undefined; p.tris = keepTopo.tris;
      S.live = keepTopo.live; if (keepTopo.sel) A.select(keepTopo.sel); if (p.cloth) A.writeMesh(p); S.colDirty = true; A.setPaused(false); A.wake();
      return out; } catch (e) { return { err: String(e.stack).slice(0, 500) }; } });
    if (r.err) console.log("  autoheal error", r.err);
    check("exactpage: after Skin tight no drawn spot of the tunic is within 1.2 mm of the skin (checked against the skin's own triangles)", r.skin === 0, r.skin + " spots within 1.2 mm");
    check("tipspage: after Skin tight no small sharp shape of skin stands up through the drawn tunic between its points", r.tips === 0, r.tips + " skin points covered under 0.8 mm");
    check("healsize: after Skin tight closes a hole, the cloth keeps its fitted size (it does not pull back in)", r.strain < 0.03, "pulled " + (r.strain * 100).toFixed(1) + "% off its size, " + r.sank + " net spots over 4 mm in after 1.5 s");
    check("autoheal: Skin tight closes a small hole in the cloth by itself", r.before >= 1 && r.after === 0, r.before + " small holes at the spot before, " + r.after + " after " + JSON.stringify(r.arounds));
  }
  // 13b. stitching: a pin over a solid ties the cloth to it; moving the solid carries those points, and saves keep it
  if (want("stitch")) {
    const r = await E(async () => { try {
      const S = window.__clothpin, A = window.__clothpinApi, strap = S.pieces.find(p => /strap/.test(p.name)), knife = S.pieces.find(p => /knife/.test(p.name)), out = {};
      const c = A.ensureCloth ? A.ensureCloth(strap) : null; A.setLive(strap); const sc = strap.cloth, i = Math.floor(sc.n / 2);
      const pt = new THREE.Vector3(sc.x[i * 3], sc.x[i * 3 + 1], sc.x[i * 3 + 2]);
      knife.mesh.updateMatrixWorld(); const KP = knife.mesh.geometry.attributes.position.array, v = new THREE.Vector3(); let best = null, bd = Infinity;
      for (let k = 0; k < KP.length; k += 3) { v.set(KP[k], KP[k + 1], KP[k + 2]).applyMatrix4(knife.mesh.matrixWorld); const d = v.distanceTo(pt); if (d < bd) { bd = d; best = v.clone(); } }
      const pos0 = knife.mesh.position.clone(); knife.mesh.position.add(pt.clone().sub(best)); knife.mesh.updateMatrixWorld();
      A.pinAt({ piece: strap, point: pt }, false);
      out.stitched = strap.stitch ? strap.stitch.filter(s => s.to === knife.id).length : 0;
      const ids = (strap.stitch || []).map(s => s.i), x0 = ids.map(j => sc.x[j * 3]);
      A.setLive(null); knife.mesh.position.x += 0.05 * S.unit; knife.mesh.updateMatrixWorld(); A.wake();
      await new Promise(r => setTimeout(r, 400));
      out.follow = ids.length ? Math.min(...ids.map((j, n) => strap.cloth.x[j * 3] - x0[n])) / (0.05 * S.unit) : 0;
      out.woke = S.live === strap;
      const st = A.stateJson(); strap.stitch = null; A.applyState(st); out.saved = strap.stitch ? strap.stitch.filter(s => s.to === knife.id).length : 0;
      A.undo(); out.undone = !strap.stitch || !strap.stitch.length;
      knife.mesh.position.copy(pos0); knife.mesh.updateMatrixWorld(); A.wake();
      return out; } catch (e) { return { err: String(e.stack).slice(0, 500) }; } });
    if (r.err) console.log("  stitch error", r.err);
    check("stitch: a pin over a solid stitches the cloth to it", r.stitched > 0, r.stitched + " points stitched");
    check("stitchfollow: moving the solid 5 cm carries the stitched points with it, and the cloth wakes to follow", r.follow > 0.95 && r.woke, "moved " + (r.follow * 100).toFixed(0) + "% of the way, woke " + r.woke);
    check("stitchsave: a saved project keeps the stitches; Ctrl+Z takes them off", r.saved === r.stitched && r.undone, r.saved + " stitches after loading, undone " + r.undone);
  }
  // 13c. the view zooms out far enough to see a piece left far away; without a body named, a bunch of herbs is not the body
  if (want("zoomfar")) {
    const r = await E(() => { const S = window.__clothpin, A = window.__clothpinApi, k = S.pieces.find(p => /knife/.test(p.name)), x0 = k.mesh.position.x;
      k.mesh.position.x += 30 * S.unit; k.mesh.updateMatrixWorld(); A.afterPiecesChanged(false); const d0 = S.orbit.dist, t0 = S.orbit.target.clone();
      for (let i = 0; i < 80; i++) A.zoomAt(700, 450, 1.25); const far = S.orbit.dist;
      k.mesh.position.x = x0; k.mesh.updateMatrixWorld(); A.afterPiecesChanged(false); S.orbit.dist = d0; S.orbit.target.copy(t0);
      return { far: far / S.unit, b1: A.bodyFallback([0.4, 0.5, 0.3]), b2: A.bodyFallback([1.7, 0.6, 0.9]) }; });
    check("zoomfar: you can zoom out far enough to see a piece 30 body-heights away", r.far > 60, "out to " + r.far.toFixed(0) + " body-heights");
    check("bodyguess: with no body named, pieces of similar size are not taken as the body; a much taller one is", r.b1 === -1 && r.b2 === 0, JSON.stringify([r.b1, r.b2]));
  }
  // 13c2. pinning never starts a piece moving; a piece still Solid can be pinned and stitched, and it holds once Cloth
  if (want("stitch")) {
    const r = await E(async () => { try {
      const S = window.__clothpin, A = window.__clothpinApi, strap = S.pieces.find(p => /strap/.test(p.name)), knife = S.pieces.find(p => /knife/.test(p.name)), tunic = S.pieces.find(p => /tunic/.test(p.name)), out = {};
      A.setLive(tunic); A.pushUndo("check");
      const c = A.ensureCloth ? A.ensureCloth(strap) : strap.cloth; const sc = strap.cloth, i0 = Math.floor(sc.n / 3);
      A.pinAt({ piece: strap, point: new THREE.Vector3(sc.x[i0 * 3], sc.x[i0 * 3 + 1], sc.x[i0 * 3 + 2]) }, false);
      out.still = S.live === tunic;
      // the strap as a Solid, moved 3 cm, its end laid on the knife and pinned there
      A.setRole(strap, "solid"); strap.stitch = null; strap.mesh.position.x += 0.03 * S.unit; strap.mesh.updateMatrixWorld();
      const i = Math.floor(sc.n / 2), w = new THREE.Vector3(sc.x[i * 3], sc.x[i * 3 + 1], sc.x[i * 3 + 2]).applyMatrix4(strap.mesh.matrixWorld);
      knife.mesh.updateMatrixWorld(); const KP = knife.mesh.geometry.attributes.position.array, v = new THREE.Vector3(); let best = null, bd = Infinity;
      for (let k = 0; k < KP.length; k += 3) { v.set(KP[k], KP[k + 1], KP[k + 2]).applyMatrix4(knife.mesh.matrixWorld); const d = v.distanceTo(w); if (d < bd) { bd = d; best = v.clone(); } }
      const kpos = knife.mesh.position.clone(); knife.mesh.position.add(w.clone().sub(best)); knife.mesh.updateMatrixWorld();
      A.pinAt({ piece: strap, point: w }, false);
      out.stitched = strap.stitch ? strap.stitch.length : 0;
      const ids = (strap.stitch || []).map(s => s.i), wb = ids.map(j => new THREE.Vector3(sc.x[j * 3], sc.x[j * 3 + 1], sc.x[j * 3 + 2]).applyMatrix4(strap.mesh.matrixWorld));
      A.setRole(strap, "cloth");
      out.placed = ids.length ? Math.max(...ids.map((j, n) => Math.hypot(strap.cloth.x[j * 3] - wb[n].x, strap.cloth.x[j * 3 + 1] - wb[n].y, strap.cloth.x[j * 3 + 2] - wb[n].z))) / S.unit : 1;
      const x0 = ids.map(j => strap.cloth.x[j * 3]); knife.mesh.position.x += 0.05 * S.unit; knife.mesh.updateMatrixWorld(); A.wake();
      await new Promise(r => setTimeout(r, 400));
      out.follow = ids.length ? Math.min(...ids.map((j, n) => strap.cloth.x[j * 3] - x0[n])) / (0.05 * S.unit) : 0;
      knife.mesh.position.copy(kpos); knife.mesh.updateMatrixWorld(); strap.stitch = null; A.undo(); A.wake();
      return out; } catch (e) { return { err: String(e.stack).slice(0, 500) }; } });
    if (r.err) console.log("  solidpin error", r.err);
    check("pinstill: pinning a cloth piece does not start it moving", r.still);
    check("solidpin: a piece still Solid can be stitched to a solid; once Cloth the stitch is where it was laid and follows the solid", r.stitched > 0 && r.placed < 0.002 && r.follow > 0.95, r.stitched + " stitched, " + (r.placed * 100).toFixed(1) + " cm from where laid, followed " + (r.follow * 100).toFixed(0) + "%");
  }
  // 13c3. a solid pinned onto another solid is attached to it: moving or turning either moves both, the link is
  // kept in a saved project, and Undo or Shift-click takes it away
  if (want("attach")) {
    const r = await E(async () => { try {
      const S = window.__clothpin, A = window.__clothpinApi, strap = S.pieces.find(p => /strap/.test(p.name)), knife = S.pieces.find(p => /knife/.test(p.name)), out = {};
      const wp = p => { p.mesh.updateMatrixWorld(); const P = p.mesh.geometry.attributes.position.array; return new THREE.Vector3(P[0], P[1], P[2]).applyMatrix4(p.mesh.matrixWorld); };
      const kpos0 = knife.mesh.position.clone(), kq0 = knife.mesh.quaternion.clone(), role0 = strap.role;
      A.setRole(strap, "solid"); strap.attach = null; knife.attach = null; A.pushUndo("check");
      knife.mesh.updateMatrixWorld(); const KP = knife.mesh.geometry.attributes.position.array;
      const onKnife = new THREE.Vector3(KP[0], KP[1], KP[2]).applyMatrix4(knife.mesh.matrixWorld);
      A.pinAt({ piece: strap, point: onKnife }, false);
      out.linked = !!(strap.attach && strap.attach.some(a => a.to === knife.id));
      const rel = () => { knife.mesh.updateMatrixWorld(); return wp(strap).applyMatrix4(knife.mesh.matrixWorld.clone().invert()); };
      const r0 = rel(), s0 = wp(strap);
      A.movePiece(knife, new THREE.Vector3(0.05 * S.unit, 0, 0));
      out.moved = (wp(strap).x - s0.x) / (0.05 * S.unit);
      A.turnPiece(knife, 0.6, 0.2); out.turnErr = rel().distanceTo(r0) / S.unit;
      const k1 = wp(knife); A.movePiece(strap, new THREE.Vector3(0, 0.03 * S.unit, 0)); out.back = (wp(knife).y - k1.y) / (0.03 * S.unit);
      // saved and opened again: still attached
      const st = JSON.parse(JSON.stringify(A.stateJson())); strap.attach = null; A.applyState(st);
      const s2 = wp(strap); A.movePiece(knife, new THREE.Vector3(0.04 * S.unit, 0, 0)); out.saved = (wp(strap).x - s2.x) / (0.04 * S.unit);
      // Shift-click lets go
      A.pinAt({ piece: strap, point: wp(strap) }, true); const s3 = wp(strap); A.movePiece(knife, new THREE.Vector3(0.04 * S.unit, 0, 0)); out.letgo = Math.abs(wp(strap).x - s3.x) / S.unit;
      A.undo(); out.redone = !!(strap.attach && strap.attach.length); A.undo(); out.undone = !strap.attach || !strap.attach.length;
      A.setRole(strap, role0); knife.mesh.position.copy(kpos0); knife.mesh.quaternion.copy(kq0); knife.mesh.updateMatrixWorld(); strap.attach = null; knife.attach = null; A.wake();
      return out; } catch (e) { return { err: String(e.stack).slice(0, 500) }; } });
    if (r.err) console.log("  attach error", r.err);
    check("attach: Pin on a solid over another solid attaches them; moving or turning either moves both", r.linked && r.moved > 0.99 && r.moved < 1.01 && r.turnErr < 1e-4 && r.back > 0.99, JSON.stringify(r));
    check("attachsave: an attachment is kept in a saved project; Shift-click lets go; Undo brings it back, Undo again takes it away", r.saved > 0.99 && r.letgo < 1e-5 && r.redone && r.undone, "followed " + (r.saved * 100).toFixed(0) + "% after reopening");
  }
  // 13c4. a fitted skirt does not balloon: a solid that is not worn (herbs on the floor beside her) is not something
  // the cloth rests on, and Loose <-> tight scales the fitted size, not the size the piece came in at
  if (want("balloon")) {
    const r = await E(async () => { try {
      const S = window.__clothpin, A = window.__clothpinApi, knife = S.pieces.find(p => /knife/.test(p.name)), tunic = S.pieces.find(p => /tunic/.test(p.name)), body = S.pieces.find(q => q.role === "body"), out = {};
      A.pushUndo("check"); const kpos = knife.mesh.position.clone(), klayer = knife.layer, krole = knife.role; A.setRole(knife, "solid");
      const bb = new THREE.Box3().setFromObject(body.mesh), y = bb.min.y + (bb.max.y - bb.min.y) * 0.25, zc = (bb.min.z + bb.max.z) / 2;
      const kb = new THREE.Box3().setFromObject(knife.mesh), kc = kb.getCenter(new THREE.Vector3());
      const F0 = A.bodyField(), s0 = [0, 0, 0, 0]; let xs = (bb.min.x + bb.max.x) / 2; while (xs < bb.max.x && !(F0.sample(xs, y, zc, s0) && s0[0] > 0)) xs += 0.005 * S.unit;
      knife.mesh.position.add(new THREE.Vector3(xs + 0.2 * S.unit - kc.x, y - kc.y, zc - kc.z)); knife.mesh.updateMatrixWorld(); knife.solidVersion++;
      A.layered(); knife.layer = (tunic.layer === undefined ? 1 : tunic.layer / S.unit) * S.unit - 0.5 * S.unit; A.setLive(tunic); S.colDirty = true; const F = A.stackLayers(), s = [0, 0, 0, 0];
      F.sample(xs + 0.1 * S.unit, y, zc, s0); F.sample(xs + 0.1 * S.unit, y, zc, s, F.F); out.bare = s0[0] / S.unit; out.mid = (s0[0] - Math.max(0, s[0])) / S.unit;
      knife.mesh.position.copy(kpos); knife.layer = klayer; A.setRole(knife, krole); knife.solidVersion++; S.colDirty = true;
      // the slider on a piece whose fitted size is not what it came in at
      A.select(tunic); const c = A.ensureCloth(tunic); for (let e = 0; e < c.size.length; e++) c.size[e] = 0.8 + 0.04 * (e % 10); const was = c.size.slice();
      const el = document.getElementById("fitSize"); el.dispatchEvent(new Event("pointerdown")); el.value = 10; el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change"));
      let worst = 0; for (let e = 0; e < c.size.length; e++) worst = Math.max(worst, Math.abs(c.size[e] - was[e] * 0.9)); out.loose = worst;
      // picking up a fitted piece with a few spots in the skin moves only those spots, and only a little
      A.setPaused(true); const F2 = A.stackLayers(), x0 = c.x.slice(), sm = [0, 0, 0, 0]; let pushed = 0;
      for (let i = 0; i < c.n && pushed < c.n * 0.05; i += 7) { const j = i * 3; if (!F2.sample(c.x[j], c.x[j + 1], c.x[j + 2], sm)) continue; const d = sm[0] + 0.01 * S.unit; c.x[j] -= sm[1] * d; c.x[j + 1] -= sm[2] * d; c.x[j + 2] -= sm[3] * d; pushed++; }
      const x1 = c.x.slice(); A.setTool("grab"); A.pickUp({ piece: tunic, point: new THREE.Vector3(c.x[0], c.x[1], c.x[2]), dist: 1 }, { clientX: 0, clientY: 0 });
      let far = 0; for (let i = 0; i < c.n; i++) far = Math.max(far, Math.hypot(c.x[i * 3] - x1[i * 3], c.x[i * 3 + 1] - x1[i * 3 + 1], c.x[i * 3 + 2] - x1[i * 3 + 2]));
      out.pickFar = far / S.unit; out.pushed = pushed; A.putDown(); A.undo(); A.undo(); A.undo();
      // Skin tight with pins set says that the pinned spots stayed where they are
      A.select(tunic); A.pushUndo("pins"); c.pin[5] = 1; c.pin[9] = 1; document.getElementById("skinTight").click(); out.note = document.getElementById("toast").textContent; A.undo(); A.undo(); c.pin[5] = 0; c.pin[9] = 0;
      A.setPaused(false); A.wake();
      return out; } catch (e) { return { err: String(e.stack).slice(0, 500) }; } });
    if (r.err) console.log("  balloon error", r.err);
    check("wornonly: a solid 20 cm off the body does not hold the cloth out to it", r.mid > 0.07, "a spot 10 cm out from the hip reads " + (r.mid * 100).toFixed(1) + " cm clear (" + (r.bare * 100).toFixed(1) + " with nothing there) ");
    check("loosekeep: Loose <-> tight scales the fitted size, not the size the piece came in at", r.loose < 1e-4, "worst off " + r.loose.toExponential(1));
    r_balloon_note = r.note || "";
    check("pickkeep: picking up a fitted piece with a few spots in the skin moves only those, by little", r.pushed > 10 && r.pickFar < 0.03, r.pushed + " spots in, farthest moved " + (r.pickFar * 100).toFixed(1) + " cm");
  }
  if (want("balloon")) check("pinnote: Skin tight says when pinned spots were left where they are", /\d+ pinned spots were left/.test(r_balloon_note), r_balloon_note);
  // 14. browser keeps the work: reload, Continue, the same shapes come back
  if (want("resume")) {
    const before = await E(async () => { const S = window.__clothpin; window.__clothpinApi.setPaused(true); await new Promise(r => setTimeout(r, 200)); await window.__clothpinApi.saveLocal(); const p = S.pieces.find(p => /tunic/.test(p.name)); return { x: Array.from(p.cloth.x.slice(0, 30)), name: p.name, live: S.live && S.live.name, asleep: S.asleep }; });
    console.log("  resume before", before.live, before.asleep);
    await E(async () => { const S = window.__clothpin; await new Promise(r => setTimeout(r, 100)); }); // let the save timer run
    await pg.evaluate(() => new Promise(r => setTimeout(r, 4600))); // longer than the quiet save timer, so the last save is taken while paused
    await pg.reload();
    await pg.waitForSelector("#resume:not([hidden])", { timeout: 20000 });
    await pg.click("#resume");
    await pg.waitForFunction(() => window.__clothpin.pieces.length > 0, null, { timeout: 90000 });
    await pg.waitForTimeout(1500);
    const after = await E(n => { const p = window.__clothpin.pieces.find(p => p.name === n); return p && p.cloth ? Array.from(p.cloth.x.slice(0, 30)) : null; }, before.name);
    console.log("  resume debug", JSON.stringify(await E(() => ({ n: window.__clothpin.pieces.map(p => p.name + (p.cloth ? "*" : "")), st: document.getElementById("saveStatus").textContent }))));
    let e = after ? 0 : 1; if (after) for (let i = 0; i < 30; i++) e = Math.max(e, Math.abs(after[i] - before.x[i]));
    check("resume: Continue brings back the draped shapes after a reload", e < 1e-3, "difference " + e.toExponential(1));
  }
  // 15. a zip of separate pieces (as MeshShears exports) opens as pieces
  if (want("zip")) {
    const n = await E(async () => {
      const A = window.__clothpinApi, S = window.__clothpin;
      const files = {}; for (const p of S.pieces.slice(0, 3)) { const g = new THREE.Group(); g.add(new THREE.Mesh(p.mesh.geometry, new THREE.MeshStandardMaterial())); g.children[0].name = p.name; files[p.name + ".glb"] = await A.glbOf(g); }
      const zip = fflate.zipSync(files); A.clearScene();
      await A.openFiles([new File([zip], "pieces.zip")], { quiet: true }); return S.pieces.length;
    });
    check("zip: a .zip of pieces opens as separate pieces", n === 3, n + " pieces");
  }
  // 16. speed: one cloth step on a garment of this size
  if (want("speed")) {
    console.log("  speed debug", await E(() => window.__clothpin.live && window.__clothpin.live.name + " net " + window.__clothpin.live.cloth.n));
    const ms = await E(() => { const S = window.__clothpin; const t = document.getElementById("speedNote").textContent; return parseFloat((t.match(/([\d.]+) ms/) || [])[1]); });
    check("speed: a cloth step takes under 60 ms on this slow test machine (software graphics, shared cores)", !(ms > 60), ms + " ms");
  }
  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));

  // 16b. the patch brush joins a cut-out band that the hole finder cannot see (a skirt in two rings)
  if (want("patch")) {
    const p3 = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const e3 = []; p3.on("pageerror", e => e3.push(e.message));
    await p3.goto(url); await p3.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await p3.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await p3.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await p3.waitForTimeout(400);
    const loopsNow = () => p3.evaluate(() => { const p = window.__clothpin.pieces.find(q => /skirt/.test(q.name)); return HealCore.findLoops(p.base, p.mesh.geometry.index.array).loops.length; });
    const l0 = await loopsNow();
    const scr = await p3.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(q => /skirt/.test(q.name)); p.mesh.updateMatrixWorld();
      const bb = new THREE.Box3().setFromObject(p.mesh), c = bb.getCenter(new THREE.Vector3()), r = document.getElementById("view").getBoundingClientRect();
      const at = y => { const v = new THREE.Vector3(c.x, y, bb.max.z).project(A.camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
      const h = bb.max.y - bb.min.y; return { a: at(bb.min.y + h * 0.62), b: at(bb.min.y + h * 0.42) }; });
    await p3.keyboard.press("p"); await p3.evaluate(() => { document.getElementById("hand").value = 8; document.getElementById("hand").dispatchEvent(new Event("input")); });
    await p3.evaluate(() => window.__clothpinApi.select(window.__clothpin.pieces.find(q => /skirt/.test(q.name))));
    const shown = await p3.evaluate(() => { const v = window.__clothpinApi.patchView(); return v ? v.edges : 0; });
    // the drawn edges ride on the garment when it moves (a draping cloth): moved 10 cm, the lines move with it
    const follow = await p3.evaluate(async () => { const v = window.__clothpinApi.patchView(); if (!v) return -1; const p = v.piece, g = p.mesh.geometry.attributes.position;
      for (let i = 1; i < g.array.length; i += 3) g.array[i] += 0.1; g.needsUpdate = true; await new Promise(r => setTimeout(r, 300));
      const id = v.found.loops[0].pts[0], a = v.found.weld.first[id] * 3, L = v.lines.geometry.attributes.position.array, d = Math.hypot(L[0] - g.array[a], L[1] - g.array[a + 1], L[2] - g.array[a + 2]);
      for (let i = 1; i < g.array.length; i += 3) g.array[i] -= 0.1; g.needsUpdate = true; await new Promise(r => setTimeout(r, 200)); return d; });
    check("patchfollow: the drawn edges move with the garment as it drapes", follow >= 0 && follow < 1e-5, "line end off by " + follow.toFixed(4));
    await p3.mouse.move(scr.a.x, scr.a.y); await p3.mouse.down();
    for (let k = 1; k <= 8; k++) { await p3.mouse.move(scr.a.x, scr.a.y + (scr.b.y - scr.a.y) * k / 8); await p3.waitForTimeout(30); }
    const lit = await p3.evaluate(() => { const v = window.__clothpinApi.patchView(); return v ? v.picked || 0 : 0; });
    check("patchview: with Patch on, the garment's open edges are drawn and the picked points light up", shown >= 4 * 48 && lit > 4, shown + " edge segments drawn, " + lit + " points lit");
    // the lines are hidden behind cloth like anything else (the far side never shows through), and the garment sits a hair behind its own edges
    const dep = await p3.evaluate(() => { const v = window.__clothpinApi.patchView(); return v ? { l: v.lines.material.depthTest, d: v.dots ? v.dots.material.depthTest : null, o: v.piece.mesh.material.polygonOffset } : null; });
    check("patchdepth: the drawn edges and lit points are only the ones in sight (not seen through the garment)", !!dep && dep.l === true && dep.d === true && dep.o === true, JSON.stringify(dep));
    await p3.mouse.up(); await p3.waitForTimeout(300);
    const l1 = await loopsNow();
    check("patchbrush: brushing across the cut-out band joins the two rings (edge loops 4 -> 3)", l0 === 4 && l1 === 3 && e3.length === 0, "edge loops " + l0 + " -> " + l1 + (e3.length ? ", " + e3[0] : ""));
    await p3.close();
    // the part below the cut is closed over the top in a rim (no open edge there): brushing across joins the edge above to it
    const p4 = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const e4 = []; p4.on("pageerror", e => e4.push(e.message));
    await p4.goto(url); await p4.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await p4.setInputFiles("#modelInput", path.join(__dirname, "test_rim.glb"));
    await p4.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await p4.waitForTimeout(400);
    const tris = () => p4.evaluate(() => window.__clothpin.pieces.find(q => /skirt/.test(q.name)).mesh.geometry.index.count / 3);
    const t0 = await tris();
    const sr = await p4.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(q => /skirt/.test(q.name)); A.select(p); p.mesh.updateMatrixWorld();
      const r = document.getElementById("view").getBoundingClientRect(), at = y => { const v = new THREE.Vector3(0, y, 0.15).applyMatrix4(p.mesh.matrixWorld).project(A.camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
      return { a: at(1.0), b: at(0.93) }; });
    await p4.keyboard.press("p"); await p4.evaluate(() => { document.getElementById("hand").value = 6; document.getElementById("hand").dispatchEvent(new Event("input")); });
    await p4.mouse.move(sr.a.x, sr.a.y); await p4.mouse.down();
    for (let k = 1; k <= 8; k++) { await p4.mouse.move(sr.a.x, sr.a.y + (sr.b.y - sr.a.y) * k / 8); await p4.waitForTimeout(30); }
    await p4.mouse.up(); await p4.waitForTimeout(300);
    const t1 = await tris();
    check("patchrim: brushing from an open edge across the gap to a part closed over in a rim joins them", t1 > t0 && e4.length === 0, "faces " + t0 + " -> " + t1 + (e4.length ? ", " + e4[0] : ""));
    await p4.close();
  }

  // 16c. sewing: Shift-drag a line on the cloth above a cut-out band and another below it; cloth is sewn between them
  if (want("sew")) {
    const p6 = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const e6 = []; p6.on("pageerror", e => e6.push(e.message));
    await p6.goto(url); await p6.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await p6.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await p6.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await p6.waitForTimeout(400);
    const tris = () => p6.evaluate(() => window.__clothpin.pieces.find(q => /skirt/.test(q.name)).mesh.geometry.index.count / 3);
    const scr = await p6.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(q => /skirt/.test(q.name)); A.select(p); p.mesh.updateMatrixWorld();
      const bb = new THREE.Box3().setFromObject(p.mesh), c = bb.getCenter(new THREE.Vector3()), r = document.getElementById("view").getBoundingClientRect(), h = bb.max.y - bb.min.y;
      const at = (x, y) => { const v = new THREE.Vector3(x, y, bb.max.z).project(A.camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
      const w = (bb.max.x - bb.min.x) * 0.25; return { a0: at(c.x - w, bb.min.y + h * 0.75), a1: at(c.x + w, bb.min.y + h * 0.75), b0: at(c.x - w, bb.min.y + h * 0.3), b1: at(c.x + w, bb.min.y + h * 0.3) }; });
    await p6.keyboard.press("p"); const t0 = await tris();
    for (const [s0, s1] of [[scr.a0, scr.a1], [scr.b0, scr.b1]]) {
      await p6.keyboard.down("Shift"); await p6.mouse.move(s0.x, s0.y); await p6.mouse.down();
      for (let k = 1; k <= 10; k++) { await p6.mouse.move(s0.x + (s1.x - s0.x) * k / 10, s0.y + (s1.y - s0.y) * k / 10); await p6.waitForTimeout(25); }
      await p6.mouse.up(); await p6.keyboard.up("Shift"); await p6.waitForTimeout(200);
    }
    const t1 = await tris();
    check("sew: a Shift-drawn line each side of a gap sews cloth between them", t1 > t0 + 20 && e6.length === 0, "faces " + t0 + " -> " + t1 + (e6.length ? ", " + e6[0] : ""));
    await p6.close();
  }

  // 16e. Show holes: the body glows where it shows through the picked piece (where the piece was drawn to be worn,
  // even while it waits beside the body); the cut band round the skirt is listed as a hole
  if (want("cover")) {
    const p8 = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const e8 = []; p8.on("pageerror", e => e8.push(e.message));
    await p8.goto(url); await p8.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await p8.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await p8.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await p8.waitForTimeout(400);
    await p8.evaluate(() => window.__clothpinApi.select(window.__clothpin.pieces.find(q => /skirt/.test(q.name))));
    await p8.click("#coverFind"); await p8.waitForFunction(() => window.__clothpinApi.coverState(), null, { timeout: 60000 }).catch(() => {}); await p8.waitForTimeout(200);
    const cv = await p8.evaluate(() => { const c = window.__clothpinApi.coverState(), S = window.__clothpin; if (!c) return null;
      const sk = S.pieces.find(q => /skirt/.test(q.name)), bb = new THREE.Box3(); bb.setFromBufferAttribute(new THREE.BufferAttribute(sk.base, 3));
      return { aside: !!sk.aside, rows: [...document.querySelectorAll("#coverList .coverRow")].map(e => e.textContent), band: c.r.places.filter(p => p.kind === "hole" && p.centre[1] > bb.min.y && p.centre[1] < bb.max.y).map(p => p.area), glow: window.__clothpinApi.coverPoints().visible }; });
    check("cover: Show holes lists the band cut round the skirt as a hole and lights it on the body, with the skirt still beside the body", cv && cv.aside && cv.band.length >= 1 && cv.rows.some(t => /^Hole/.test(t)) && cv.glow && e8.length === 0,
      cv ? cv.rows.slice(0, 4).join(" | ") + (e8.length ? ", " + e8[0] : "") : "nothing shown" + (e8.length ? ", " + e8[0] : ""));
    // Close on the biggest hole: new cloth tucked under the edge, its own picture copied from the cloth beside it,
    // the hole gone from the list, undo takes it away, and the project save keeps the picture
    const cl = await p8.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, c = A.coverState(); if (!c) return null; const sk = c.piece;
      const k = c.r.places.reduce((b, p, i) => p.area > c.r.places[b].area ? i : b, 0), before = c.r.places[k].area, f0 = sk.mesh.geometry.index.count / 3;
      const ok = A.closeHole(k); const c2 = A.coverState(), after = c2 ? Math.max(0, ...c2.r.places.filter(p => p.kind === "hole").map(p => p.area)) : -1;
      const g = sk.mesh.geometry, nf = g.index.count / 3, grp = g.groups.find(q => q.start === f0 * 3), mats = Array.isArray(sk.mesh.material) ? sk.mesh.material : [sk.mesh.material];
      let coloured = 0; if (sk.patchCanvas) { const d = sk.patchCanvas.getContext("2d").getImageData(0, 0, 256, 256).data; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 136) + Math.abs(d[i + 1] - 136) + Math.abs(d[i + 2] - 136) > 12) coloured++; }
      const st = A.stateJson ? A.stateJson() : null, sp = st ? st.pieces.find(q => q.name === sk.name) : null;
      const lb = sk.lastBake || {}; window.__clothpinApi.undo(); const nfUndo = sk.mesh.geometry.index.count / 3;
      return { ok, before, after, added: nf - f0, patchMat: !!grp && mats[grp.materialIndex] && mats[grp.materialIndex] !== mats[0], coloured, saved: !!(sp && sp.patchPNG && sp.patchPNG.length > 100), lb, undone: nfUndo === f0 }; });
    check("close: Close on the band grows new cloth there in the piece's patch material and the list no longer shows it", cl && cl.ok && cl.added > 0 && cl.patchMat && cl.after < 0.3 * cl.before && e8.length === 0, cl ? "hole " + Math.round(cl.before * 1e4) + " -> " + Math.round(cl.after * 1e4) + " cm2, " + cl.added + " faces" : "no hole list");
    check("closetex: the new cloth's picture is copied from the garment's own picture (not left plain grey)", cl && cl.coloured > 500, cl ? cl.coloured + " coloured texels" : "-");
    check("bakefast: the picture is copied by blending face corners, not by a lookup for every texel", cl && cl.lb.texels > 0 && cl.lb.lookups < cl.lb.texels / 3, cl ? cl.lb.lookups + " lookups for " + cl.lb.texels + " texels, " + Math.round(cl.lb.ms || 0) + " ms" : "-");
    check("closeundo: Ctrl+Z takes the new cloth away again", cl && cl.undone, cl ? String(cl.undone) : "-");
    check("patchsave: the project save carries the new cloth's picture", cl && cl.saved, cl ? String(cl.saved) : "-");
    await p8.close();
  }

  // 16f. Clone brush (K): Alt-click sets where to copy from; a stroke paints that cloth over another spot of the same
  // garment's picture; Ctrl+Z puts the pixels back; the project save carries the painted picture
  if (want("clone")) {
    const p9 = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const e9 = []; p9.on("pageerror", e => e9.push(e.message));
    await p9.goto(url); await p9.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await p9.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await p9.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await p9.waitForTimeout(400);
    await p9.focus("canvas").catch(() => {}); await p9.keyboard.press("k"); await p9.waitForTimeout(100);
    const cr = await p9.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name)); A.select(sk);
      const keyOk = S.tool === "clone" && document.getElementById("tool-clone").getAttribute("aria-pressed") === "true";
      const m = Array.isArray(sk.mesh.material) ? sk.mesh.material[0] : sk.mesh.material;
      { const pc = document.createElement("canvas"); pc.width = pc.height = 512; const pg = pc.getContext("2d"); for (let y = 0; y < 512; y += 32) for (let x = 0; x < 512; x += 32) { pg.fillStyle = "hsl(" + ((x * 7 + y * 13) % 360) + ",70%,50%)"; pg.fillRect(x, y, 32, 32); } const t = new THREE.CanvasTexture(pc); t.flipY = m.map.flipY; m.map = t; m.needsUpdate = true; }   // a test picture with clear differences
      const img = m.map.image, cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; const g = cv.getContext("2d"); g.drawImage(img, 0, 0); const d0 = g.getImageData(0, 0, cv.width, cv.height).data;
      const UV = sk.mesh.geometry.attributes.uv.array, B = sk.base, W = cv.width, H = cv.height, flip = m.map.flipY;
      const col = (dd, v) => { let x = UV[v * 2] % 1, y = UV[v * 2 + 1] % 1; if (flip) y = 1 - y; const i = (Math.min(H - 1, (y * H) | 0) * W + Math.min(W - 1, (x * W) | 0)) * 4; return [dd[i], dd[i + 1], dd[i + 2]]; };
      const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      // a source and a target spot whose cloth looks different, at least 8 cm apart, with even colour around the source
      const nv = B.length / 3, R = 0.03 * S.unit; let best = null;
      // a spot in the middle of one colour block of the test picture (not on a block's edge)
      const even = v => { if (UV[v * 2] < 0.02 || UV[v * 2] > 0.98 || UV[v * 2 + 1] < 0.02 || UV[v * 2 + 1] > 0.98) return false; let x = UV[v * 2] % 1, y = UV[v * 2 + 1] % 1; if (flip) y = 1 - y; const px = (x * W) | 0, py = (y * H) | 0, c0 = [d0[(py * W + px) * 4], d0[(py * W + px) * 4 + 1]]; for (let dy = -4; dy <= 4; dy += 4) for (let dx = -4; dx <= 4; dx += 4) { const q = (Math.min(H - 1, Math.max(0, py + dy)) * W + Math.min(W - 1, Math.max(0, px + dx))) * 4; if (d0[q] !== c0[0] || d0[q + 1] !== c0[1]) return false; } return true; };
      // and not on a seam of the picture (all faces round the point use the same picture place)
      const T = sk.mesh.geometry.index.array, seam = new Set(); { const key = i => B[i * 3].toFixed(5) + "," + B[i * 3 + 1].toFixed(5) + "," + B[i * 3 + 2].toFixed(5), m = new Map(); for (let i = 0; i < nv; i++) { const k = key(i); if (m.has(k)) { seam.add(i); seam.add(m.get(k)); } else m.set(k, i); } }
      const clear = v => !seam.has(v);
      let seed = +(window.__cloneSeed || 7); const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
      for (let k = 0; k < 4000; k++) { const a = (rnd() * nv) | 0, b = (rnd() * nv) | 0; const dw = Math.hypot(B[a * 3] - B[b * 3], B[a * 3 + 1] - B[b * 3 + 1], B[a * 3 + 2] - B[b * 3 + 2]); if (dw < 0.08 * S.unit) continue; const dc = dist(col(d0, a), col(d0, b)); if ((!best || dc > best.dc) && even(a) && even(b) && clear(a) && clear(b)) best = { a, b, dc }; }
      S.handCm = 3; const at = v => [B[v * 3], B[v * 3 + 1], B[v * 3 + 2]];
      S.cloneSrc = { piece: sk, at: at(best.a) }; const ok = A.startClone({ piece: sk, at: at(best.b) }); const h = S.hold; if (h) { A.finishClone(h); S.hold = null; }
      const pc = m.userData.paintCanvas, d1 = pc ? pc.getContext("2d").getImageData(0, 0, W, H).data : d0;
      const before = dist(col(d0, best.b), col(d0, best.a)), after = dist(col(d1, best.b), col(d0, best.a));
      const st = A.stateJson(), saved = !!st.pieces.find(q => q.name === sk.name && q.paintImg && q.paintImg.length > 100);
      A.undo(); const d2 = pc ? pc.getContext("2d").getImageData(0, 0, W, H).data : d0; let diff = 0; for (let i = 0; i < d2.length; i += 4) if (d2[i] !== d0[i] || d2[i + 1] !== d0[i + 1] || d2[i + 2] !== d0[i + 2]) diff++;
      return { keyOk, ok, before, after, saved, undoDiff: diff, painted: !!pc, dbg: [best.a, best.b, UV[best.b * 2], UV[best.b * 2 + 1], UV[best.a * 2], UV[best.a * 2 + 1], Math.hypot(B[best.a * 3] - B[best.b * 3], B[best.a * 3 + 1] - B[best.b * 3 + 1], B[best.a * 3 + 2] - B[best.b * 3 + 2]) / S.unit] }; });
    check("clonekey: K picks the Clone tool", cr.keyOk, String(cr.keyOk));
    check("clone: a stroke paints the cloth from the Alt-clicked spot over the target spot", cr.ok && cr.painted && cr.before > 40 && cr.after < 0.35 * cr.before && e9.length === 0, "colour difference to the source " + cr.before + " -> " + cr.after + (e9.length ? ", " + e9[0] : ""));
    check("cloneundo: Ctrl+Z puts every pixel of the stroke back", cr.painted && cr.undoDiff === 0, cr.undoDiff + " pixels still changed");
    check("paintsave: the project save carries the painted picture", cr.saved, String(cr.saved));
    await p9.close();
  }

  // 16g. Smooth brush (O): a stroke along a rough cut edge smooths it; only the open edge's points move; undo; saved
  if (want("smooth")) {
    const pa = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const ea = []; pa.on("pageerror", e => ea.push(e.message));
    await pa.goto(url); await pa.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await pa.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pa.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pa.waitForTimeout(400);
    await pa.focus("canvas").catch(() => {}); await pa.keyboard.press("o"); await pa.waitForTimeout(100);
    const sm = await pa.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name)); A.select(sk);
      const keyOk = S.tool === "smooth" && document.getElementById("tool-smooth").getAttribute("aria-pressed") === "true";
      // make the edge rough: teeth on every edge point (in and out along the cloth, alternating)
      let ring = A.edgeRingOf(sk); const ws = [...ring.pos.keys()]; let k = 0;
      for (const w of ws) { const q = ring.pos.get(w), s = (k++ % 2 ? 1 : -1) * 0.006 * S.unit; for (const i of ring.copies.get(w)) { sk.base[i * 3 + 1] = q[1] + s; } }
      sk.mesh.geometry.attributes.position.array.set(sk.base); sk.edgeRing = null; ring = A.edgeRingOf(sk);
      const rough = (rg, c, R) => { let s = 0; for (const [w, q] of rg.pos) { if (Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) > R) continue; const l = rg.nb.get(w); let my = 0; for (const b of l) my += rg.pos.get(b)[1]; s += Math.abs(q[1] - my / l.length); } return s; };
      const w0 = ws[(ws.length / 3) | 0], c = ring.pos.get(w0).slice(), R = 0.05 * S.unit; S.handCm = 5;
      const before = rough(ring, c, R * 0.5), base0 = new Float32Array(sk.base), edge = new Set();
      { // the open edge found here on its own (not by the page): edges used by one face only, points welded by position
        const P = sk.base, T = sk.mesh.geometry.index.array, kq = i => Math.round(P[i * 3] / 1e-5) + "," + Math.round(P[i * 3 + 1] / 1e-5) + "," + Math.round(P[i * 3 + 2] / 1e-5), cnt = new Map();
        for (let t = 0; t < T.length; t += 3) for (let j = 0; j < 3; j++) { const a = kq(T[t + j]), b = kq(T[t + (j + 1) % 3]), e = a < b ? a + "|" + b : b + "|" + a; cnt.set(e, (cnt.get(e) || 0) + 1); }
        const keys = new Set(); for (const [e, n] of cnt) if (n === 1) e.split("|").forEach(x => keys.add(x)); for (let i = 0; i < P.length / 3; i++) if (keys.has(kq(i))) edge.add(i); }
      const ok = A.startSmooth({ piece: sk, at: c }); const h = S.hold; if (h) { S.hold = null; A.finishSmooth(h); }
      const after = rough(A.edgeRingOf(sk), c, R * 0.5); let inner = 0, moved = 0; for (let i = 0; i < base0.length / 3; i++) { const d = base0[i * 3] !== sk.base[i * 3] || base0[i * 3 + 1] !== sk.base[i * 3 + 1] || base0[i * 3 + 2] !== sk.base[i * 3 + 2]; if (d) { moved++; if (!edge.has(i)) inner++; } }
      const st = A.stateJson(), saved = !!st.pieces.find(q => q.name === sk.name && q.smooth && q.smooth.idx.length > 0);
      A.undo(); let back = 0; for (let i = 0; i < base0.length; i++) if (base0[i] !== sk.base[i]) back++;
      return { keyOk, ok, before, after, inner, moved, saved, back }; });
    check("smoothkey: O picks the Smooth tool", sm.keyOk, String(sm.keyOk));
    check("smooth: a stroke on a toothed cut edge makes it smoother", sm.ok && sm.moved > 0 && sm.after < 0.6 * sm.before && ea.length === 0, "roughness " + sm.before.toFixed(4) + " -> " + sm.after.toFixed(4) + ", " + sm.moved + " points moved" + (ea.length ? ", " + ea[0] : ""));
    check("smoothedge: only the open edge's own points move", sm.moved > 0 && sm.inner === 0, sm.inner + " points inside the cloth moved");
    check("smoothundo: Ctrl+Z puts the edge back exactly", sm.moved > 0 && sm.back === 0, sm.back + " values still changed");
    check("smoothsave: the project save carries the smoothed points", sm.saved, String(sm.saved));
    await pa.close();
  }

  // Match shape (J) (24 Nov: "something that finds the original topography from the garment and then matches the
  // patching to it"): on a skirt with a shard sticking 2 cm out and a dent pushed 1.5 cm in, one stroke lays both back on
  // the skirt's curve, leaves the cloth past two hand widths alone, and Ctrl+Z puts it back
  if (want("shape")) {
    const pa = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const ea = []; pa.on("pageerror", e => ea.push(e.message));
    await pa.goto(url); await pa.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pa.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pa.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pa.waitForTimeout(400);
    await pa.focus("canvas").catch(() => {}); await pa.keyboard.press("j"); await pa.waitForTimeout(100);
    const sh = await pa.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, u = S.unit, sk = S.pieces.find(q => /skirt/.test(q.name)); A.setPaused(true); A.select(sk);
      const keyOk = S.tool === "shape" && document.getElementById("tool-shape").getAttribute("aria-pressed") === "true";
      sk.mesh.updateMatrixWorld(); const X = sk.mesh.geometry.attributes.position.array, n = X.length / 3, bb = new THREE.Box3().setFromObject(sk.mesh), c = bb.getCenter(new THREE.Vector3());
      // the skirt's own radius at each point (its curve): the test's truth, read before the damage
      const rad = i => Math.hypot(X[i * 3] - c.x, X[i * 3 + 2] - c.z); const r0 = new Float32Array(n); for (let i = 0; i < n; i++) r0[i] = rad(i);
      // a front point well inside the cloth (not at its hem or band): the one most toward +z at mid height
      let best = -1, bz = -Infinity; const midY = (bb.min.y * 0.4 + bb.max.y * 0.6); for (let i = 0; i < n; i++) if (Math.abs(X[i * 3 + 1] - midY) < 0.03 * u && X[i * 3 + 2] - c.z > bz && Math.abs(X[i * 3] - c.x) < 0.05 * u) { bz = X[i * 3 + 2] - c.z; best = i; }
      const at = new THREE.Vector3(X[best * 3], X[best * 3 + 1], X[best * 3 + 2]), push = (i, d) => { const dx = X[i * 3] - c.x, dz = X[i * 3 + 2] - c.z, l = Math.hypot(dx, dz); X[i * 3] += dx / l * d; X[i * 3 + 2] += dz / l * d; sk.base[i * 3] = X[i * 3]; sk.base[i * 3 + 2] = X[i * 3 + 2]; };
      // the shard: every copy of the centre point 2 cm out; the dent: points 1.2-3.5 cm to the side 1.5 cm in
      const spike = [], dent = [], far = []; for (let i = 0; i < n; i++) { const d = Math.hypot(X[i * 3] - at.x, X[i * 3 + 1] - at.y, X[i * 3 + 2] - at.z); if (d < 1e-6 * u) spike.push(i); else if (Math.abs(X[i * 3 + 1] - at.y) < 0.012 * u && d > 0.012 * u && d < 0.035 * u) dent.push(i); else if (d > 0.13 * u) far.push(i); }
      for (const i of spike) push(i, 0.02 * u); for (const i of dent) push(i, -0.015 * u); sk.mesh.geometry.attributes.position.needsUpdate = true;
      const X0 = new Float32Array(X); S.handCm = 5; const p0 = at.clone().applyMatrix4(sk.mesh.matrixWorld);
      const ok = A.startShape({ piece: sk, point: p0 }); for (let k = 0; k < 4; k++) A.shapeDab(S.hold, { piece: sk, point: p0 }); const h = S.hold; S.hold = null; A.finishShape(h);
      const Y = sk.mesh.geometry.attributes.position.array, rr = i => Math.hypot(Y[i * 3] - c.x, Y[i * 3 + 2] - c.z), mm = x => +(x / u * 1000).toFixed(1);
      const spikeOut = Math.max(...spike.map(i => rr(i) - r0[i])), dentIn = Math.max(...dent.map(i => r0[i] - rr(i))); let farMoved = 0; for (const i of far) farMoved = Math.max(farMoved, Math.abs(Y[i * 3] - X0[i * 3]) + Math.abs(Y[i * 3 + 1] - X0[i * 3 + 1]) + Math.abs(Y[i * 3 + 2] - X0[i * 3 + 2]));
      A.undo(); const Z = sk.mesh.geometry.attributes.position.array; let back = 0; for (let i = 0; i < Z.length; i++) if (Math.abs(Z[i] - X0[i]) > 1e-6 * u) back++;
      return { keyOk, ok, nSpike: spike.length, nDent: dent.length, spikeMm: mm(spikeOut), dentMm: mm(dentIn), farMm: mm(farMoved), back }; });
    check("shapekey: J picks the Match shape tool", sh.keyOk, String(sh.keyOk));
    check("shape: a shard 2 cm out and a dent 1.5 cm in are laid back on the skirt's curve (under 3 mm off)", sh.ok && sh.nSpike > 0 && sh.nDent > 0 && sh.spikeMm < 3 && sh.dentMm < 3 && ea.length === 0, JSON.stringify(sh) + (ea.length ? " " + ea[0] : ""));
    check("shapefar: the cloth past two hand widths is not moved", sh.farMm === 0, sh.farMm + " mm");
    check("shapeundo: Ctrl+Z puts the shape back", sh.back === 0, sh.back + " values changed");
    await pa.close();
  }

  // Spikes (24 Nov 22:59-23:01: smoothing "when the solid is on the body", "gets worse if you try to use shape or
  // smooth and cloth mode"): (shapewall) a wide Match shape hand across a tube's side takes only the wall under it and
  // stretches no face; (shapetie) a cloth piece's points stay where the stroke left them when it is drawn again;
  // (smoothcap) Tidy moves no edge point more than a fifth of the hand a pass, and leaves corners where flaps meet; (tidy) teeth on a hem are cut off and (trimsave) the cut is in the save, Ctrl+Z puts it back
  if (want("spikes")) {
    const pa = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const ea = []; pa.on("pageerror", e => ea.push(e.message));
    await pa.goto(url); await pa.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pa.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pa.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pa.waitForTimeout(400);
    const sp = await pa.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, u = S.unit, sk = S.pieces.find(q => /skirt/.test(q.name)); A.setPaused(true); A.select(sk);
      const maxEdge = () => { const g = sk.mesh.geometry, X = g.attributes.position.array, T = g.index.array; let m = 0; for (let f = 0; f < T.length; f += 3) for (let j = 0; j < 3; j++) { const a = T[f + j] * 3, b = T[f + (j + 1) % 3] * 3; m = Math.max(m, Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2])); } return m; };
      A.setRole(sk, "cloth"); const c0 = A.ensureCloth(sk);
      // as if draped: the cloth turned 40 degrees about its middle and moved 4 cm (its own shape stays as loaded)
      { const bb0 = new THREE.Box3().setFromBufferAttribute(sk.mesh.geometry.attributes.position), m = bb0.getCenter(new THREE.Vector3()), ca = Math.cos(0.7), sa = Math.sin(0.7);
        for (const arr of [c0.x, c0.prev]) for (let i = 0; i < c0.n; i++) { const x = arr[i * 3] - m.x, z = arr[i * 3 + 2] - m.z; arr[i * 3] = m.x + ca * x + sa * z + 0.04 * u; arr[i * 3 + 2] = m.z - sa * x + ca * z; } }
      A.writeMesh(sk, true); sk.mesh.updateMatrixWorld();
      // the skirt's side at its hem: a wide hand there reaches the front and the back wall together
      const X = sk.mesh.geometry.attributes.position.array, n = X.length / 3, bb = new THREE.Box3().setFromBufferAttribute(sk.mesh.geometry.attributes.position);
      const side = []; for (let k = 0; k < 8; k++) { const y = bb.min.y + (0.05 + 0.5 * k / 7) * (bb.max.y - bb.min.y); let bi = -1, bx = -Infinity; for (let i = 0; i < n; i++) if (Math.abs(X[i * 3 + 1] - y) < 0.01 * u && X[i * 3] > bx) { bx = X[i * 3]; bi = i; } if (bi >= 0) side.push(new THREE.Vector3(X[bi * 3], X[bi * 3 + 1], X[bi * 3 + 2]).applyMatrix4(sk.mesh.matrixWorld)); }
      // a shard: the points within 1.5 cm of the side's middle pushed 2 cm out (into the cloth's ties, as a stroke would)
      { const q = side[3].clone().applyMatrix4(sk.mesh.matrixWorld.clone().invert()), bo = [0, 0, 0], NN = sk.mesh.geometry.attributes.normal.array; for (let i = 0; i < n; i++) if (Math.hypot(X[i * 3] - q.x, X[i * 3 + 1] - q.y, X[i * 3 + 2] - q.z) < 0.015 * u) {
          const dx = NN[i * 3] * 0.02 * u, dy = NN[i * 3 + 1] * 0.02 * u, dz = NN[i * 3 + 2] * 0.02 * u; A.moveTied(sk, i, dx, dy, dz, bo); X[i * 3] += dx; X[i * 3 + 1] += dy; X[i * 3 + 2] += dz; sk.base[i * 3] += bo[0]; sk.base[i * 3 + 1] += bo[1]; sk.base[i * 3 + 2] += bo[2]; } A.writeMesh(sk, true); }
      const e0 = maxEdge(); S.handCm = Math.max(12, (bb.max.x - bb.min.x) / u * 100 * 0.6);
      A.startShape({ piece: sk, point: side[0] }); const h = S.hold; for (let r = 0; r < 3; r++) for (const q of side) A.shapeDab(h, { piece: sk, point: q }); S.hold = null;
      const Xb = new Float32Array(sk.mesh.geometry.attributes.position.array), e1 = maxEdge(); A.finishShape(h); const Xa = sk.mesh.geometry.attributes.position.array; let jump = 0; for (let i = 0; i < Xb.length; i += 3) jump = Math.max(jump, Math.hypot(Xa[i] - Xb[i], Xa[i + 1] - Xb[i + 1], Xa[i + 2] - Xb[i + 2]));
      const cm = x => +(x / u * 100).toFixed(2);
      // a solid that keeps its draped shape: the cloth moved 6 cm to the side, then made solid
      A.undo(); A.writeMesh(sk, true); A.setRole(sk, "solid"); A.setPaused(true);
      const Y0 = new Float32Array(sk.mesh.geometry.attributes.position.array); let drape = 0; for (let i = 0; i < Y0.length; i++) drape = Math.max(drape, Math.abs(Y0[i] - sk.base[i])); sk.edgeRing = null; const ring = A.edgeRingOf(sk); S.handCm = 5;
      // the hem's lowest edge points, shown
      const Xs = sk.mesh.geometry.attributes.position.array; let lowY = Infinity; for (const [w, l] of ring.copies) lowY = Math.min(lowY, Xs[l[0] * 3 + 1]);
      const hem = []; for (const [w, l] of ring.copies) if (Xs[l[0] * 3 + 1] < lowY + 0.01 * u) hem.push(l[0]); hem.sort((a, b) => Math.atan2(Xs[a * 3], Xs[a * 3 + 2]) - Math.atan2(Xs[b * 3], Xs[b * 3 + 2]));
      const hitOf = i => { const pt = new THREE.Vector3(Xs[i * 3], Xs[i * 3 + 1], Xs[i * 3 + 2]).applyMatrix4(sk.mesh.matrixWorld); return { piece: sk, at: [sk.base[i * 3], sk.base[i * 3 + 1], sk.base[i * 3 + 2]], point: pt, face: 0 }; };
      const strip = hem.slice(0, Math.max(3, hem.length >> 3)); let ok2 = A.startSmooth(hitOf(strip[0])); const h2 = S.hold; for (const i of strip) A.smoothDab(h2, hitOf(i)); S.hold = null;
      const Y1 = new Float32Array(sk.mesh.geometry.attributes.position.array); A.finishSmooth(h2); let move = 0; for (let i = 0; i < Y1.length; i += 3) move = Math.max(move, Math.hypot(Y1[i] - Y0[i], Y1[i + 1] - Y0[i + 1], Y1[i + 2] - Y0[i + 2]));
      return { shown: h2.shown, movedN: h2.moved.size, hasBind: !!sk.bind, hasCloth: !!sk.cloth, e0: cm(e0), e1: cm(e1), jump: cm(jump), solidMove: cm(move), drape: cm(drape), started: ok2, hand: S.handCm, nSide: side.length, nStrip: strip.length }; });
    check("shapewall: a wide Match shape hand across a skirt's side stretches no face (longest edge grows under 50%)", sp.nSide > 3 && sp.e1 < 1.5 * sp.e0 + 0.3 && ea.length === 0, JSON.stringify(sp) + (ea.length ? " " + ea[0] : ""));
    check("shapetie: on cloth, the shaped points stay where the stroke left them when the cloth is drawn again (under 6 mm)", sp.jump < 0.6, sp.jump + " cm");
    // teeth: on the skirt as loaded, every other face of the lowest row is cut away, so the hem is a row of teeth
    const td = await pa.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, u = S.unit; A.undo(); A.undo(); const sk = S.pieces.find(q => /skirt/.test(q.name)); A.setRole(sk, "solid"); A.setPaused(true);
      const g = sk.mesh.geometry, T = g.index.array, X = g.attributes.position.array; let lowY = Infinity; for (let i = 0; i < X.length / 3; i++) lowY = Math.min(lowY, X[i * 3 + 1]);
      const row = []; for (let f = 0; f < T.length / 3; f++) { const ys = [0, 1, 2].map(j => X[T[f * 3 + j] * 3 + 1]); if (Math.min(...ys) < lowY + 1e-6 * u && Math.max(...ys) - Math.min(...ys) > 1e-6 * u) row.push(f); }
      row.sort((a, b) => { const ca = Math.atan2(X[T[a * 3] * 3], X[T[a * 3] * 3 + 2]), cb = Math.atan2(X[T[b * 3] * 3], X[T[b * 3] * 3 + 2]); return ca - cb; });
      // of every other quad in that row, the face with one corner on the hem goes: the other is left as a tooth
      let cut = 0; for (const f of row) { const low = [0, 1, 2].filter(j => X[T[f * 3 + j] * 3 + 1] < lowY + 1e-6 * u).length; if (low === 1 && (cut++ % 2 === 0)) { T[f * 3 + 1] = T[f * 3]; T[f * 3 + 2] = T[f * 3]; } }
      g.index.needsUpdate = true; sk.edgeRing = null;
      const ears = () => { sk.edgeRing = null; const rg = A.edgeRingOf(sk), wid = new Map(); for (const [w, l] of rg.copies) for (const i of l) wid.set(i, w); const isB = (a, b) => { const la = rg.nb.get(a); return !!la && la.includes(b); }; let e = 0; const T2 = sk.mesh.geometry.index.array;
        for (let f = 0; f < T2.length; f += 3) { const a = wid.get(T2[f]), b = wid.get(T2[f + 1]), d = wid.get(T2[f + 2]); if (a === undefined || b === undefined || d === undefined || (T2[f] === T2[f + 1] && T2[f] === T2[f + 2])) continue; if ((isB(a, b) ? 1 : 0) + (isB(b, d) ? 1 : 0) + (isB(d, a) ? 1 : 0) >= 2) e++; } return e; };
      const e0 = ears(); const ring = A.edgeRingOf(sk), Xs = sk.mesh.geometry.attributes.position.array; S.handCm = 4;
      const hem = []; for (const [w, l] of ring.copies) if (Xs[l[0] * 3 + 1] < lowY + 0.02 * u) hem.push(l[0]); hem.sort((a, b) => Math.atan2(Xs[a * 3], Xs[a * 3 + 2]) - Math.atan2(Xs[b * 3], Xs[b * 3 + 2]));
      sk.mesh.updateMatrixWorld(); const hitOf = i => ({ piece: sk, at: [sk.base[i * 3], sk.base[i * 3 + 1], sk.base[i * 3 + 2]], point: new THREE.Vector3(Xs[i * 3], Xs[i * 3 + 1], Xs[i * 3 + 2]).applyMatrix4(sk.mesh.matrixWorld), face: 0 });
      const strip = hem.slice(0, hem.length >> 2); A.startSmooth(hitOf(strip[0])); const h = S.hold; for (const i of strip) A.smoothDab(h, hitOf(i)); S.hold = null; A.finishSmooth(h); const cutN = h.cut || 0;
      const e1 = ears(), st = A.stateJson().pieces[S.pieces.indexOf(sk)], saved = !!st.trim; A.undo(); const e2 = ears();
      // a waist point pulled 6 cm up (a spike): one dab moves it at most three fifths of the hand
      const rg = A.edgeRingOf(sk); let topY = -Infinity; for (const [w, l] of rg.copies) topY = Math.max(topY, sk.base[l[0] * 3 + 1]); const w0 = [...rg.copies.keys()].find(w => sk.base[rg.copies.get(w)[0] * 3 + 1] > topY - 1e-6 * u && rg.nb.get(w).length === 2 && rg.nb.get(w).every(b => rg.nb.get(b).length === 2)), Xc = sk.mesh.geometry.attributes.position.array;
      for (const i of rg.copies.get(w0)) { sk.base[i * 3 + 1] += 0.06 * u; Xc[i * 3 + 1] += 0.06 * u; } sk.edgeRing = null; const i0 = rg.copies.get(w0)[0], y0 = sk.base[i0 * 3 + 1];
      S.noTidy = true; A.startSmooth(hitOf(i0)); const h3 = S.hold; S.hold = null; A.finishSmooth(h3); S.noTidy = false; const pull = Math.abs(sk.base[i0 * 3 + 1] - y0) / u * 100;
      return { cut, e0, e1, e2, saved, cutN, pull: +pull.toFixed(2) }; });
    check("tidy: Tidy (O) along a hem of teeth cuts them off (teeth under the hand go, the rest stay)", td.cut > 10 && td.e0 > 10 && td.e1 < td.e0 * 0.85 && td.cutN > 0, JSON.stringify(td));
    check("smoothcap: an edge point pulled 6 cm out (a spike) moves at most 3/5 of the hand (2.4 cm) in one dab of Tidy, not leaping", td.pull > 0.3 && td.pull <= 2.45, td.pull + " cm");
    check("trimsave: the cut teeth are in the save, and Ctrl+Z puts them back", td.saved && td.e2 === td.e0, JSON.stringify({ saved: td.saved, before: td.e0, afterUndo: td.e2 }));
    await pa.close();
  }

  // A fringe through One layer (24 Nov 23:00: "hitting one layer is what destroys the tassels"): strands hanging
  // from the skirt's hem stay the garment's own triangles, come after the sheet (the cloth net is made from the sheet
  // alone, the strands ride it like painted cloth), and the piece made cloth tears nowhere
  if (want("fringe")) {
    const pa = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const ea = []; pa.on("pageerror", e => ea.push(e.message));
    await pa.goto(url); await pa.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pa.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pa.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pa.waitForTimeout(400);
    const fr = await pa.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, u = S.unit, sk = S.pieces.find(q => /skirt/.test(q.name)); A.setPaused(true); A.select(sk);
      const g = sk.mesh.geometry, P = g.attributes.position.array, I = g.index.array, U = g.attributes.uv ? g.attributes.uv.array : null, n = P.length / 3; sk.mesh.updateMatrixWorld();
      const bb = new THREE.Box3().setFromBufferAttribute(g.attributes.position), c = bb.getCenter(new THREE.Vector3()); let R = 0, cnt = 0; for (let i = 0; i < n; i++) if (P[i * 3 + 1] < bb.min.y + 0.01 * u) { R += Math.hypot(P[i * 3] - c.x, P[i * 3 + 2] - c.z); cnt++; } R /= cnt || 1;
      // strands 6 mm wide every 12 mm round the hem, hanging 6 cm (own faces, the picture's first place)
      const NP = Array.from(P), NU = U ? Array.from(U) : null, NI = Array.from(I), nS = Math.round(2 * Math.PI * R / (0.012 * u)), y0 = bb.min.y; let strandTris = 0;
      for (let k = 0; k < nS; k++) { const a0 = 2 * Math.PI * k / nS, da = 0.006 * u / R, o = NP.length / 3, rows = 12;
        for (let j = 0; j <= rows; j++) for (let e = 0; e < 2; e++) { const a = a0 + e * da; NP.push(c.x + R * Math.sin(a), y0 + 0.002 * u - 0.06 * u * j / rows, c.z + R * Math.cos(a)); if (NU) NU.push(U[0], U[1]); }
        for (let j = 0; j < rows; j++) { const q = o + j * 2; NI.push(q, q + 1, q + 3, q, q + 3, q + 2); strandTris += 2; } }
      const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NP), 3)); if (NU) g2.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(NU), 2)); g2.setIndex(new THREE.BufferAttribute(new Uint32Array(NI), 1)); g2.computeVertexNormals();
      sk.mesh.geometry = g2; sk.base = new Float32Array(NP); sk.origBase = new Float32Array(NP); sk.tris = sk.origTris = NI.length / 3; sk.cloth = null; sk.proxy = null; sk.bind = null;
      const r = A.oneLayerPiece(sk); if (!r) return { none: true };
      const own = sk.origBase.length / 3, all = sk.base.length / 3; A.setRole(sk, "cloth"); A.ensureCloth(sk); A.writeMesh(sk, true);
      const X = sk.mesh.geometry.attributes.position.array, T = sk.mesh.geometry.index.array; let mx = 0; for (let f = 0; f < T.length; f += 3) for (let j = 0; j < 3; j++) { const a = T[f + j] * 3, b = T[f + (j + 1) % 3] * 3; mx = Math.max(mx, Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2])); }
      return { strandTris, fringeTris: r.fringeTris || 0, own, all, maxEdgeCm: +(mx / u * 100).toFixed(2) }; });
    check("fringe: One layer keeps a hem's strands as they were (over 90% of their faces)", !fr.none && fr.fringeTris > 0.9 * fr.strandTris && ea.length === 0, JSON.stringify(fr) + (ea.length ? " " + ea[0] : ""));
    check("fringeown: the strands come after the sheet (its cloth net is made from the sheet alone) and the cloth tears nowhere (edges under 5 cm)", fr.own < fr.all && fr.maxEdgeCm < 5, JSON.stringify(fr));
    await pa.close();
  }

  // 16j. The Cloth brush's sheet (consult 24 Nov): (outer) its edge band lies ON the cloth's outer surface, 0-1 mm above
  // it, even on a garment with an inside wall 3 mm in (no step, not tucked under); (palette) the copied picture leaves out
  // cloth whose colour is not the garment's (a belt's stain beside the hole); (folds) the folds of the cloth beside the
  // hole carry on across it, by the Folds slider (0 = plain smooth fill)
  if (want("fillsheet")) {
    const load = async () => { const pg = await ctx.newPage(); const er = []; pg.on("pageerror", e => er.push(e.message));
      await pg.goto(url); await pg.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; window.__clothpin.sheetBrush = true; window.__clothpin.bodyFill = true; } catch (e) {} });
      await pg.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
      await pg.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pg.waitForTimeout(400); return { pg, er }; };
    // shared in-page helpers: the skirt's biggest band hole, painted from the front; the skirt's axis
    const prep = () => { const A = window.__clothpinApi, S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name)), body = S.pieces.find(q => q.role === "body");
      const bb = new THREE.Box3().setFromObject(body.mesh), cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      window.__T = { A, S, sk, cx, cz, paint: () => { const r0 = A.coverMapOf(sk, true), sb = new THREE.Box3().setFromObject(sk.mesh);
        const band = r0.places.reduce((b, p) => p.kind === "hole" && p.centre[1] > sb.min.y && p.centre[1] < sb.max.y && (!b || p.area > b.area) ? p : b, null); if (!band) return null;
        const G = A.sampleGrid(), P = G.sm.S, N = G.sm.N, view = new THREE.Vector3(); A.camera.getWorldDirection(view);
        const front = band.ids.filter(i => N[i * 3] * view.x + N[i * 3 + 1] * view.y + N[i * 3 + 2] * view.z < -0.3), pt = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        if (!front.length || !A.startFill({ piece: sk, point: pt(front[0]) }, false)) return null;
        for (let k = 0; k < front.length; k += Math.max(1, (front.length / 60) | 0)) A.fillDab(S.hold, pt(front[k]));
        const h = S.hold; S.hold = null; const ok = A.finishFill(h); return ok ? { band, front } : null; } }; };
    // (outer) an inside wall 3 mm in, as Meshy's thick cloth has
    const o1 = await load();
    const ro = await o1.pg.evaluate(prep).then(() => o1.pg.evaluate(() => { const { A, S, sk, cx, cz } = window.__T, g = sk.mesh.geometry, P0 = g.attributes.position.array, I0 = g.index.array, n0 = P0.length / 3;
      sk.mesh.updateMatrixWorld(); const inv = sk.mesh.matrixWorld.clone().invert(), m = sk.mesh.matrixWorld, v = new THREE.Vector3();
      const P = new Float32Array(P0.length * 2); P.set(P0); for (let i = 0; i < n0; i++) { v.fromArray(P0, i * 3).applyMatrix4(m); const rx = v.x - cx, rz = v.z - cz, r = Math.hypot(rx, rz) || 1, k = (r - 0.003 * S.unit) / r; v.x = cx + rx * k; v.z = cz + rz * k; v.applyMatrix4(inv); v.toArray(P, (n0 + i) * 3); }
      const I = new Uint32Array(I0.length * 2); I.set(I0); for (let t = 0; t < I0.length; t += 3) { I[I0.length + t] = I0[t] + n0; I[I0.length + t + 1] = I0[t + 2] + n0; I[I0.length + t + 2] = I0[t + 1] + n0; }
      const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.BufferAttribute(P, 3)); if (g.attributes.uv) { const U = new Float32Array(g.attributes.uv.array.length * 2); U.set(g.attributes.uv.array); U.set(g.attributes.uv.array, g.attributes.uv.array.length); g2.setAttribute("uv", new THREE.BufferAttribute(U, 2)); }
      g2.setIndex(new THREE.BufferAttribute(I, 1)); g2.computeVertexNormals(); sk.mesh.geometry = g2; sk.base = new Float32Array(P); sk.tris = I.length / 3; sk.origTris = I0.length / 3; sk.coverCache = null; sk.rayGrid = null;
      const w = window.__T.paint(); if (!w) return null; const sh = S.lastSheet;
      // each edge-band point against the outer cloth: how far outside it (by distance from the skirt's middle line)
      const PW = new Float32Array(P0.length); for (let i = 0; i < n0; i++) { v.fromArray(P0, i * 3).applyMatrix4(m); v.toArray(PW, i * 3); }
      const tri = new THREE.Triangle(), cp = new THREE.Vector3(), q = new THREE.Vector3(), gaps = [];
      for (let i = 0; i < sh.n; i += 1) { if (!sh.pin[i]) continue; q.set(sh.PS[i * 3], sh.PS[i * 3 + 1], sh.PS[i * 3 + 2]); let bd = Infinity, bp = null;
        for (let t = 0; t < I0.length; t += 3) { const a = I0[t] * 3, b = I0[t + 1] * 3, c = I0[t + 2] * 3; if (Math.abs(PW[a + 1] - q.y) > 0.03 * S.unit) continue; tri.set(new THREE.Vector3(PW[a], PW[a + 1], PW[a + 2]), new THREE.Vector3(PW[b], PW[b + 1], PW[b + 2]), new THREE.Vector3(PW[c], PW[c + 1], PW[c + 2])); tri.closestPointToPoint(q, cp); const d = cp.distanceTo(q); if (d < bd) { bd = d; bp = cp.clone(); } }
        if (bp) gaps.push((Math.hypot(q.x - cx, q.z - cz) - Math.hypot(bp.x - cx, bp.z - cz)) / S.unit * 1000); }
      gaps.sort((a, b) => a - b); const f = k => gaps.length ? +gaps[Math.min(gaps.length - 1, Math.floor(k * gaps.length))].toFixed(2) : NaN;
      return { n: gaps.length, lo: f(0.05), mid: f(0.5), hi: f(0.95) }; }));
    check("fillouter: the painted cloth's edge band lies on the cloth's OUTER surface, 0 to 1 mm above it (not on the inside wall 3 mm in, not tucked under), so the join has no step",
      ro && ro.n > 10 && ro.lo > -0.25 && ro.hi < 1.0 && o1.er.length === 0, ro ? "band " + ro.n + " points, mm outside the cloth: 5% " + ro.lo + ", middle " + ro.mid + ", 95% " + ro.hi + (o1.er.length ? " " + o1.er[0] : "") : "no sheet " + o1.er.join(";"));
    await o1.pg.close();
    // (palette) a stain the colour of no cloth here, in stripes 1.5-3 cm above and below the hole
    const o2 = await load();
    const rp = await o2.pg.evaluate(prep).then(() => o2.pg.evaluate(() => { const { A, S, sk } = window.__T, G = A.sampleGrid();
      const r0 = A.coverMapOf(sk, true), sb = new THREE.Box3().setFromObject(sk.mesh), band = r0.places.reduce((b, p) => p.kind === "hole" && p.centre[1] > sb.min.y && p.centre[1] < sb.max.y && (!b || p.area > b.area) ? p : b, null); if (!band) return null;
      // a first stroke (undone) finds how far the painted spot reaches
      if (!window.__T.paint()) return null; let y0 = Infinity, y1 = -Infinity; { const sh = S.lastSheet; for (let i = 0; i < sh.n; i++) if (sh.hole[i]) { const y = sh.pos[i * 3 + 1]; y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } A.undo();
      const mats = Array.isArray(sk.mesh.material) ? sk.mesh.material : [sk.mesh.material], m0 = mats[0]; if (!m0.map || !m0.map.image) return { notex: true };
      const img = m0.map.image, cv = document.createElement("canvas"); cv.width = Math.max(512, img.width); cv.height = Math.max(512, img.height); const c2 = cv.getContext("2d"); c2.imageSmoothingEnabled = false; c2.drawImage(img, 0, 0, cv.width, cv.height);
      const g = sk.mesh.geometry, PA = g.attributes.position.array, UV = g.attributes.uv.array, I = g.index.array; sk.mesh.updateMatrixWorld(); const v = new THREE.Vector3(), u = S.unit; c2.fillStyle = "#ff00ff"; let nst = 0;
      for (let t = 0; t < I.length; t += 3) { let ys = 0; for (let k = 0; k < 3; k++) { v.fromArray(PA, I[t + k] * 3).applyMatrix4(sk.mesh.matrixWorld); ys += v.y / 3; }
        const inS = (ys > y1 + 0.015 * u && ys < y1 + 0.03 * u) || (ys < y0 - 0.015 * u && ys > y0 - 0.03 * u); if (!inS) continue; nst++;
        c2.beginPath(); for (let k = 0; k < 3; k++) { const x = UV[I[t + k] * 2] * cv.width, y = (m0.map.flipY ? 1 - UV[I[t + k] * 2 + 1] : UV[I[t + k] * 2 + 1]) * cv.height; k ? c2.lineTo(x, y) : c2.moveTo(x, y); } c2.closePath(); c2.fill(); c2.stroke(); }
      const fy = m0.map.flipY; m0.map = new THREE.CanvasTexture(cv); m0.map.flipY = fy;
      const w = window.__T.paint(); if (!w) return { nst, nopaint: true }; const sh = S.lastSheet, mi = sk.patchMat, pc = sk.patchCanvas.getContext("2d");
      // the patch's own picture at its hole points (fully the copy there)
      const hl = sk.heals[sk.heals.length - 1], U2 = hl.UV; let n = 0, mag = 0;
      for (let k = 0; k < sh.LkW.length; k++) { if (sh.LkW[k] < 0.999) continue; const x = Math.round(U2[k * 2] * 2048), y = Math.round(U2[k * 2 + 1] * 2048); const d = pc.getImageData(x, y, 1, 1).data; n++; if (d[0] > 200 && d[1] < 80 && d[2] > 200) mag++; }
      let inStripe = 0, nb2 = 0; for (let k = 0; k < sh.LkW.length; k++) { if (sh.LkW[k] < 0.999 || isNaN(sh.LkB[k * 3])) continue; v.set(sh.LkB[k * 3], sh.LkB[k * 3 + 1], sh.LkB[k * 3 + 2]).applyMatrix4(sk.mesh.matrixWorld); nb2++; if ((v.y > y1 + 0.015 * u && v.y < y1 + 0.03 * u) || (v.y < y0 - 0.015 * u && v.y > y0 - 0.03 * u)) inStripe++; }
      const ctr = c2.getImageData(0, 0, cv.width, cv.height).data; let magTex = 0; for (let i = 0; i < ctr.length; i += 4) if (ctr[i] > 200 && ctr[i + 1] < 80 && ctr[i + 2] > 200) magTex++;
      let ly0 = Infinity, ly1 = -Infinity; for (let k = 0; k < sh.LkW.length; k++) { if (sh.LkW[k] < 0.999 || isNaN(sh.LkB[k * 3])) continue; v.set(sh.LkB[k * 3], sh.LkB[k * 3 + 1], sh.LkB[k * 3 + 2]).applyMatrix4(sk.mesh.matrixWorld); ly0 = Math.min(ly0, v.y); ly1 = Math.max(ly1, v.y); }
      return { nst, n, mag, nShift: sh.nShift, mi, inStripe, nb2, magTex, y0, y1, ly0, ly1, cw: cv.width, ch: cv.height, uvs: Array.from(UV.slice(0, 6)) }; }));
    check("fillpalette: the painted cloth's picture leaves out cloth beside the hole whose colour is not the garment's (a magenta stain 1.5-3 cm beyond the painted spot): under 3% of its middle shows it",
      rp && rp.n > 20 && rp.nst > 10 && rp.mag / rp.n < 0.03 && o2.er.length === 0, rp ? JSON.stringify(rp) + (o2.er.length ? " " + o2.er[0] : "") : "no sheet " + o2.er.join(";"));
    await o2.pg.close();
    // (folds) upright folds 4 mm deep all round the skirt: painted at Folds 100% the hole's middle follows them, at 0% not
    const o3 = await load();
    const rf = await o3.pg.evaluate(prep).then(() => o3.pg.evaluate(() => { const { A, S, sk, cx, cz } = window.__T, g = sk.mesh.geometry, PA = g.attributes.position.array; sk.mesh.updateMatrixWorld();
      const m = sk.mesh.matrixWorld, inv = m.clone().invert(), v = new THREE.Vector3(), u = S.unit, K = 18, amp = 0.004 * u;
      for (let i = 0; i < PA.length; i += 3) { v.fromArray(PA, i).applyMatrix4(m); const rx = v.x - cx, rz = v.z - cz, r = Math.hypot(rx, rz) || 1, a = Math.atan2(rx, rz), k = (r + amp * Math.sin(K * a)) / r; v.x = cx + rx * k; v.z = cz + rz * k; v.applyMatrix4(inv); v.toArray(PA, i); }
      g.attributes.position.needsUpdate = true; g.computeVertexNormals(); sk.base.set(PA); sk.coverCache = null;
      // the fold the painted cloth has: its height off the body less the plain smooth fill, against the folds' pattern
      const corr = () => { const sh = S.lastSheet; let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, n = 0, amp = 0;
        for (let i = 0; i < sh.n; i++) { if (!sh.hole[i]) continue; const x = sh.PS[i * 3] - cx, z = sh.PS[i * 3 + 2] - cz, xv = Math.sin(K * Math.atan2(x, z)), yv = sh.h[i] - sh.hS[i];
          sx += xv; sy += yv; sxx += xv * xv; syy += yv * yv; sxy += xv * yv; n++; amp += Math.abs(yv); }
        const c = (n * sxy - sx * sy) / Math.sqrt(Math.max(1e-30, (n * sxx - sx * sx) * (n * syy - sy * sy))); return { n, c: +c.toFixed(2), ampMm: +(amp / Math.max(1, n) / u * 1000).toFixed(2) }; };
      S.foldAmount = 1; const w1 = window.__T.paint(); if (!w1) return null; const c1 = corr(); { const sh = S.lastSheet; c1.dbg = []; for (let i = 0; i < sh.n && c1.dbg.length < 14; i += 29) if (sh.hole[i]) { const x = sh.PS[i * 3] - cx, z = sh.PS[i * 3 + 2] - cz; c1.dbg.push([+Math.sin(K * Math.atan2(x, z)).toFixed(2), +(sh.srcH[i] / u * 1000).toFixed(1), +(sh.hS[i] / u * 1000).toFixed(1), +(sh.h[i] / u * 1000).toFixed(1)]); } } A.undo();
      S.foldAmount = 0; const w0 = window.__T.paint(); if (!w0) return null; const c0 = corr(); S.foldAmount = 0.6;
      return { at100: c1, at0: c0, nShift: S.lastSheet.nShift }; }));
    check("folds: the folds of the cloth beside the hole carry on across the painted cloth at Folds 100% (its relief follows them, r over 0.6, over 1 mm deep) and not at 0% (r under 0.4)",
      rf && rf.at100.n > 20 && rf.at100.c > 0.6 && rf.at100.ampMm > 1 && rf.at0.c < 0.4 && o3.er.length === 0, rf ? JSON.stringify(rf) + (o3.er.length ? " " + o3.er[0] : "") : "no sheet " + o3.er.join(";"));
    await o3.pg.close();
    // (tight) the skirt's edges round the hole pulled 6 mm into the body, as a tight waist band sits: the brush still
    // lays its sheet on them; and (fallback) where it finds nothing to lay a sheet on, it still makes cloth
    const o4 = await load();
    const rt = await o4.pg.evaluate(prep).then(() => o4.pg.evaluate(() => { const { A, S, sk } = window.__T, G = A.sampleGrid(), u = S.unit, body = S.pieces.find(q => q.role === "body");
      const g = sk.mesh.geometry, PA = g.attributes.position.array; sk.mesh.updateMatrixWorld(); const m = sk.mesh.matrixWorld, inv = m.clone().invert(), v = new THREE.Vector3(), P = G.sm.S, N = G.sm.N;
      const r0 = A.coverMapOf(sk, true), sb = new THREE.Box3().setFromObject(sk.mesh), band = r0.places.reduce((b, p) => p.kind === "hole" && p.centre[1] > sb.min.y && p.centre[1] < sb.max.y && (!b || p.area > b.area) ? p : b, null); if (!band) return null;
      let y0 = Infinity, y1 = -Infinity; for (const i of band.ids) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
      for (let i = 0; i < PA.length; i += 3) { v.fromArray(PA, i).applyMatrix4(m); if (v.y < y0 - 0.15 * u || v.y > y1 + 0.08 * u) continue; let bd = Infinity, bj = -1; for (const j of G.near(v.x, v.y, v.z, 0.08 * u)) { const d = (P[j * 3] - v.x) ** 2 + (P[j * 3 + 1] - v.y) ** 2 + (P[j * 3 + 2] - v.z) ** 2; if (d < bd) { bd = d; bj = j; } }
        if (bj < 0) continue; const off = (v.x - P[bj * 3]) * N[bj * 3] + (v.y - P[bj * 3 + 1]) * N[bj * 3 + 1] + (v.z - P[bj * 3 + 2]) * N[bj * 3 + 2], k = -0.006 * u - off;
        v.x += N[bj * 3] * k; v.y += N[bj * 3 + 1] * k; v.z += N[bj * 3 + 2] * k; v.applyMatrix4(inv); v.toArray(PA, i); }
      g.attributes.position.needsUpdate = true; g.computeVertexNormals(); sk.base.set(PA); sk.coverCache = null;
      S.lastSheet = null; const w = window.__T.paint(); const sheet = !!S.lastSheet, nPin = S.lastSheet ? S.lastSheet.nPin : 0; const hp = []; if (S.lastSheet) { const sh = S.lastSheet; for (let i = 0; i < sh.n; i++) if (sh.pin[i]) hp.push([+(sh.hm[i] / u * 1000).toFixed(1), +sh.pos[i * 3 + 1].toFixed(3)]); } A.undo();
      S.testNoSheet = true; const f0 = sk.mesh.geometry.index.count; const w2 = window.__T.paint(); const fb = sk.mesh.geometry.index.count - f0; S.testNoSheet = false;
      return { painted: !!w, sheet, nPin, fallbackFaces: fb / 3, under: hp.filter(q => q[0] < 0).length }; }));
    check("filltight: on cloth pulled 6 mm into the skin (a tight waist band) the brush still finds it and lays its sheet's edge on it (over 10 edge points locked to cloth under the skin)",
      rt && rt.painted && rt.sheet && rt.under > 10 && o4.er.length === 0, rt ? JSON.stringify(rt) + (o4.er.length ? " " + o4.er[0] : "") : "-");
    check("fillfallback: where there is no cloth round the stroke to lay a sheet on, the brush still makes cloth (tucked under), never nothing",
      rt && rt.fallbackFaces > 0 && o4.er.length === 0, rt ? "faces " + rt.fallbackFaces : "-");
    await o4.pg.close();
  }

  // 16d. pieces arrive an arm's length beside the body, on both sides; H puts one on; pieces still aside stay out of exports
  if (want("aside")) {
    const p7 = await ctx.newPage({ viewport: { width: 1400, height: 900 } }); const e7 = []; p7.on("pageerror", e => e7.push(e.message));
    await p7.goto(url); await p7.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await p7.setInputFiles("#modelInput", MODEL);
    await p7.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 90000 }); await p7.waitForTimeout(400);
    const lay = await p7.evaluate(() => { const S = window.__clothpin, body = S.pieces.find(p => p.role === "body"), bb = new THREE.Box3().setFromObject(body.mesh), cx = (bb.min.x + bb.max.x) / 2, H = bb.max.y - bb.min.y;
      const out = S.pieces.filter(p => p.role === "solid").map(p => { const b = new THREE.Box3().setFromObject(p.mesh); return { n: p.name, aside: !!p.aside, lo: b.min.x - cx, hi: b.max.x - cx, moved: p.mesh.position.length() }; });
      return { out, H, bodyMoved: body.mesh.position.length() }; });
    const arm = 0.6 * lay.H / 1.75 * 0.9, clear = lay.out.every(o => o.aside && (o.lo > arm * 0.5 || o.hi < -arm * 0.5)), both = lay.out.some(o => o.lo > 0) && lay.out.some(o => o.hi < 0);
    check("aside: every piece arrives beside the body (clear of it, on both sides), the body stays put", lay.out.length > 1 && clear && both && lay.bodyMoved === 0 && e7.length === 0,
      lay.out.map(o => o.n + (o.aside ? "" : "(not aside)") + " " + (o.lo * 100).toFixed(0) + ".." + (o.hi * 100).toFixed(0) + " cm").join(", "));
    const ex0 = await p7.evaluate(() => window.__clothpinApi.exportGroup(true).children.length);
    // point at the first piece and press H: it goes back where it was drawn, and the export now holds it
    const tgt = await p7.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, p = S.pieces.find(q => q.role === "solid"), bb = new THREE.Box3().setFromObject(p.mesh), c = bb.getCenter(new THREE.Vector3()); c.z = bb.max.z;
      const v = c.project(A.camera), r = document.getElementById("view").getBoundingClientRect(); return { n: p.name, x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
    await p7.evaluate(n => window.__clothpinApi.select(window.__clothpin.pieces.find(q => q.name === n)), tgt.n);
    await p7.mouse.move(tgt.x, tgt.y); await p7.waitForTimeout(100); await p7.keyboard.press("h"); await p7.waitForTimeout(200);
    const on = await p7.evaluate(n => { const p = window.__clothpin.pieces.find(q => q.name === n); return { pos: p.mesh.position.length(), aside: !!p.aside, ex: window.__clothpinApi.exportGroup(true).children.length }; }, tgt.n);
    check("aside: H puts the piece on where it was drawn; pieces still aside are left out of the export", on.pos < 1e-6 && !on.aside && ex0 === 1 && on.ex === 2, "export " + ex0 + " -> " + on.ex + " meshes, " + tgt.n + " at " + on.pos.toFixed(3));
    await p7.keyboard.press("Control+z"); await p7.waitForTimeout(200);
    const un = await p7.evaluate(n => { const p = window.__clothpin.pieces.find(q => q.name === n); return { pos: p.mesh.position.length(), aside: !!p.aside }; }, tgt.n);
    check("aside: undo takes the piece back beside the body", un.pos > 0.1 && un.aside, "at " + un.pos.toFixed(2));
    await p7.close();
  }

  // 16h. Keep joined: a MeshShears export (all pieces in one file, one file a piece, the shared points in the scene's
  // extras) comes in as two pieces, not four, joined where they meet: moving the bag carries the strap
  if (want("joins")) {
    const p9 = await ctx.newPage(); const e9 = []; p9.on("pageerror", e => e9.push(e.message));
    await p9.goto(url); await p9.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await p9.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await p9.waitForFunction(() => window.__clothpin.pieces.length > 0, null, { timeout: 60000 }); await p9.waitForTimeout(300);
    const glbs = await p9.evaluate(async () => {
      const quad = (x0, y0, w, h, n) => { const g = new THREE.PlaneGeometry(w, h, n, n); g.translate(x0 + w / 2, y0 + h / 2, 0.3); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); return m; };
      const bag = quad(0.2, 0.9, 0.2, 0.2, 10), strap = quad(0.27, 1.1, 0.06, 0.3, 6); bag.name = "Bag"; strap.name = "Strap";
      const pts = []; for (let i = 0; i <= 6; i++) pts.push(+(0.27 + 0.01 * i).toFixed(5), 1.1, 0.3);
      const sc = new THREE.Scene(); sc.add(bag, strap); sc.userData.meshshearsJoins = [{ a: "Bag", b: "Strap", pts }];
      const one = new THREE.Scene(); one.add(strap.clone());
      const glb = o => new Promise(r => new THREE.GLTFExporter().parse(o, x => { const u = new Uint8Array(x); let b = ""; for (let i = 0; i < u.length; i++) b += String.fromCharCode(u[i]); r(btoa(b)); }, { binary: true }));
      return [await glb(sc), await glb(one)];
    });
    await p9.setInputFiles("#modelInput", [{ name: "kit_all_pieces.glb", mimeType: "model/gltf-binary", buffer: Buffer.from(glbs[0], "base64") }, { name: "kit_Strap.glb", mimeType: "model/gltf-binary", buffer: Buffer.from(glbs[1], "base64") }]);
    await p9.waitForFunction(() => window.__clothpin.pieces.some(p => p.name === "Strap"), null, { timeout: 30000 }); await p9.waitForTimeout(300);
    const jr = await p9.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, bag = S.pieces.find(p => p.name === "Bag"), st = S.pieces.filter(p => p.name === "Strap");
      const strap = st[0], d0 = strap.mesh.position.clone().sub(bag.mesh.position);
      A.movePiece(bag, new THREE.Vector3(0.1, 0.05, 0)); const d1 = strap.mesh.position.clone().sub(bag.mesh.position);
      return { straps: st.length, attached: !!(strap.attach && strap.attach.some(a => a.to === bag.id)), stitches: (strap.stitch || []).filter(x => x.to === bag.id).length, back: (bag.stitch || []).filter(x => x.to === strap.id).length, kept: d0.distanceTo(d1), aside: !!bag.aside && !!strap.aside }; });
    check("joins: a MeshShears export comes in once (not each piece twice), its Keep joined pieces attached and stitched where they meet, and moving one carries the other",
      jr.straps === 1 && jr.attached && jr.stitches > 0 && jr.back > 0 && jr.kept < 1e-6 && jr.aside && e9.length === 0, JSON.stringify(jr) + (e9.length ? " errors: " + e9[0] : ""));
    await p9.close();
  }

  // 16i. Cloth brush (F): painting over the band cut round the skirt grows cloth there, even where the rays read the spot
  // as covered (a leftover inside wall); Shift-drag rubs painted-on cloth away; undo; the save keeps it marked as painted
  if (want("fill")) {
    // this first page checks the older brush built from the body (kept as an option: bodyFill)
    const pa = await ctx.newPage(); const ea = []; pa.on("pageerror", e => ea.push(e.message));
    await pa.goto(url); await pa.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; window.__clothpin.bodyFill = true; } catch (e) {} });
    await pa.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pa.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pa.waitForTimeout(400);
    const fr = await pa.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name));
      const r0 = A.coverMapOf(sk), band = r0.places.reduce((b, p) => p.kind === "hole" && (!b || p.area > b.area) ? p : b, null); if (!band) return null;
      const P = A.sampleGrid().sm.S, N = A.sampleGrid().sm.N, view = new THREE.Vector3(); A.camera.getWorldDirection(view);
      const front = band.ids.filter(i => N[i * 3] * view.x + N[i * 3 + 1] * view.y + N[i * 3 + 2] * view.z < -0.3), pt = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      const f0 = sk.mesh.geometry.index.count / 3;
      if (!A.startFill({ piece: sk, point: pt(front[0]) }, false)) return { started: false };
      // as if a leftover inside wall covered the painted spots: the brush must still make cloth there
      for (const i of band.ids) { S.hold.r.covered[i] = 1; S.hold.r.dist[i] = 0.004 * S.unit; }
      for (let k = 0; k < front.length; k += Math.max(1, (front.length / 60) | 0)) A.fillDab(S.hold, pt(front[k]));
      const painted = S.hold.ids.size, h = S.hold; S.hold = null; const ok = A.finishFill(h);
      // the new cloth stands off the body as the skirt around it does (not down at the leftover wall's 4 mm)
      const around = []; for (let i = 0; i < r0.covered.length; i++) if (r0.covered[i] === 1 && r0.dist[i] > 0 && Math.abs(P[i * 3 + 1] - band.centre[1]) < 0.08 * S.unit) around.push(r0.dist[i]); around.sort((a, b) => a - b);
      const hl = sk.heals[sk.heals.length - 1], G = A.sampleGrid(), ds = []; for (let k = 0; k < hl.P.length; k += 27) { const x = hl.P[k], y = hl.P[k + 1], z = hl.P[k + 2]; if (Math.abs(y - band.centre[1]) > 0.01 * S.unit) continue; let bd = Infinity; for (const i of G.near(x, y, z, 0.1 * S.unit)) bd = Math.min(bd, Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y, P[i * 3 + 2] - z)); if (bd < Infinity) ds.push(bd); } ds.sort((a, b) => a - b);
      const standoff = around.length ? around[around.length >> 1] : 0, patchOff = ds.length ? ds[ds.length >> 1] : 0;
      const r1 = A.coverMapOf(sk), after = r1.places.filter(p => p.kind === "hole").reduce((a, p) => a + p.ids.filter(i => front.includes(i)).length, 0);
      const brushFaces = (sk.heals || []).reduce((a, hl) => a + hl.parts.filter(q => q.brush).reduce((b, q) => b + q.count, 0), 0);
      const st = A.stateJson(), sp = st.pieces.find(q => q.name === sk.name), savedBrush = !!(sp.heals && sp.heals.some(hl => hl.parts.some(q => q.brush)));
      // Shift-drag over the middle of it rubs some away
      const I = () => { const a = sk.mesh.geometry.index.array; let d = 0; for (let t = f0; t < a.length / 3; t++) if (a[t * 3] === a[t * 3 + 1] && a[t * 3 + 1] === a[t * 3 + 2]) d++; return d; };
      const mid = pt(front[(front.length / 2) | 0]); let gone = 0;
      if (A.startFill({ piece: sk, point: mid }, true)) { const e = S.hold; S.hold = null; A.finishFill(e); gone = e.gone; }
      const degAfter = I(); A.undo(); const degUndo = I();
      return { started: true, ok, painted, frontHole: front.length, after, standoffMm: +(standoff / S.unit * 1000).toFixed(1), patchMm: +(patchOff / S.unit * 1000).toFixed(1), brushFaces, savedBrush, gone, degAfter, degUndo };
    });
    check("fill: the Cloth brush painted over the band (even where a leftover inside wall reads as covered) grows cloth there standing off the body (not down at the leftover wall's 4 mm), marked as painted on, and the save keeps it",
      fr && fr.ok && fr.painted > 20 && fr.brushFaces > 0 && fr.after < 0.3 * fr.frontHole && fr.patchMm > 8 && fr.savedBrush && ea.length === 0, fr ? JSON.stringify(fr) + (ea.length ? " " + ea[0] : "") : "no band");
    // (fillerase check follows)
    // the skirt made Cloth and pulled in 8% all round (as if tightened): painted-on cloth lands on the skirt as it is
    // now, not where it was drawn
    const pb = await ctx.newPage(); const eb = []; pb.on("pageerror", e => eb.push(e.message));
    await pb.goto(url); await pb.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pb.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pb.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pb.waitForTimeout(400);
    const fd = await pb.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name)), body = S.pieces.find(q => q.role === "body");
      A.setPaused(true); A.setRole(sk, "cloth"); const c = A.ensureCloth(sk), bb = new THREE.Box3().setFromObject(body.mesh), cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      for (let i = 0; i < c.n; i++) { c.x[i * 3] = cx + (c.x[i * 3] - cx) * 0.92; c.x[i * 3 + 2] = cz + (c.x[i * 3 + 2] - cz) * 0.92; } c.prev.set(c.x); A.writeMesh(sk, true);
      const sb = new THREE.Box3(); sb.setFromBufferAttribute(new THREE.BufferAttribute(sk.base, 3));
      const r0 = A.coverMapOf(sk, true), band = r0.places.reduce((b, p) => p.kind === "hole" && p.centre[1] > sb.min.y && p.centre[1] < sb.max.y && (!b || p.area > b.area) ? p : b, null); if (!band) return null;
      const G = A.sampleGrid(), P = G.sm.S, N = G.sm.N, view = new THREE.Vector3(); A.camera.getWorldDirection(view);
      const front = band.ids.filter(i => N[i * 3] * view.x + N[i * 3 + 1] * view.y + N[i * 3 + 2] * view.z < -0.3), pt = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      let y0 = Infinity, y1 = -Infinity; for (const i of front) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
      const f0 = sk.mesh.geometry.index.count / 3; if (!A.startFill({ piece: sk, point: pt(front[0]) }, false)) return { started: false };
      for (let k = 0; k < front.length; k += Math.max(1, (front.length / 60) | 0)) A.fillDab(S.hold, pt(front[k]));
      const h = S.hold; S.hold = null; A.finishFill(h);
      const g = sk.mesh.geometry, D = g.attributes.position.array, I = g.index.array, rad = i => Math.hypot(D[i * 3] - cx, D[i * 3 + 2] - cz);
      const pr = [], gr = []; for (let t = f0; t < I.length / 3; t++) { const i = I[t * 3], y = D[i * 3 + 1]; if (y > y0 - 0.01 * S.unit && y < y1 + 0.01 * S.unit && D[i * 3 + 2] > cz) pr.push(rad(i)); }
      for (let t = 0; t < f0; t++) { const i = I[t * 3], y = D[i * 3 + 1]; if (((y > y1 + 0.01 * S.unit && y < y1 + 0.04 * S.unit) || (y < y0 - 0.01 * S.unit && y > y0 - 0.04 * S.unit)) && D[i * 3 + 2] > cz) gr.push(rad(i)); }
      const med = a => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
      // and on the skirt as loaded (what Solid, Start over and a reload show), it sits on the loaded skirt
      const Bp = sk.base, brad = i => Math.hypot(Bp[i * 3] - cx, Bp[i * 3 + 2] - cz), bpr = [], bgr = [];
      for (let t = f0; t < I.length / 3; t++) { const i = I[t * 3], y = Bp[i * 3 + 1]; if (y > y0 - 0.01 * S.unit && y < y1 + 0.01 * S.unit && Bp[i * 3 + 2] > cz) bpr.push(brad(i)); }
      for (let t = 0; t < f0; t++) { const i = I[t * 3], y = Bp[i * 3 + 1]; if (((y > y1 + 0.01 * S.unit && y < y1 + 0.04 * S.unit) || (y < y0 - 0.01 * S.unit && y > y0 - 0.04 * S.unit)) && Bp[i * 3 + 2] > cz) bgr.push(brad(i)); }
      return { started: true, patch: med(pr) / S.unit * 1000, garment: med(gr) / S.unit * 1000, bpatch: med(bpr) / S.unit * 1000, bgarment: med(bgr) / S.unit * 1000, n: pr.length, ng: gr.length, y0, y1, f0, nf: I.length / 3, role: sk.role };
    });
    check("filldeform: on a skirt that has been pulled in, painted-on cloth lands on the skirt as it is now (within 6 mm of the cloth beside it), not where it was drawn, and sits on the skirt as loaded too (what Solid and Start over show)",
      fd && fd.started && fd.n > 10 && Math.abs(fd.patch - fd.garment) < 6 && Math.abs(fd.bpatch - fd.bgarment) < 6 && eb.length === 0, fd ? "patch at " + fd.patch.toFixed(1) + " mm from the middle, skirt beside it " + fd.garment.toFixed(1) + " mm, " + fd.n + " points " + JSON.stringify(fd) + (eb.length ? " " + eb[0] : "") : "no band");
    await pb.close();
    // (net) painting on a piece that is Cloth leaves its cloth net as it was (same points, same places): the new cloth
    // rides on it; then pulled 20% tighter and left to settle, no painted point flaps away from the skirt (a big
    // stroke, as the owner paints, on the old rebuilt net flew out like an accordion); (bake) no texel is left blank grey
    const pn = await ctx.newPage(); const en = []; pn.on("pageerror", e => en.push(e.message));
    await pn.goto(url); await pn.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pn.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pn.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pn.waitForTimeout(400);
    const fn = await pn.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name));
      A.setPaused(true); A.setRole(sk, "cloth"); const c = A.ensureCloth(sk); A.writeMesh(sk, true); const n0 = c.n, x0 = c.x.slice();
      const sb = new THREE.Box3().setFromObject(sk.mesh), r0 = A.coverMapOf(sk, true), band = r0.places.reduce((b, p) => p.kind === "hole" && p.centre[1] > sb.min.y && p.centre[1] < sb.max.y && (!b || p.area > b.area) ? p : b, null); if (!band) return null;
      const G = A.sampleGrid(), P = G.sm.S, N = G.sm.N, view = new THREE.Vector3(); A.camera.getWorldDirection(view);
      const front = band.ids.filter(i => N[i * 3] * view.x + N[i * 3 + 1] * view.y + N[i * 3 + 2] * view.z < -0.3), pt = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      const nv0 = sk.base.length / 3; if (!A.startFill({ piece: sk, point: pt(front[0]) }, false)) return { started: false };
      for (let k = 0; k < front.length; k += Math.max(1, (front.length / 60) | 0)) A.fillDab(S.hold, pt(front[k]));
      const h = S.hold; S.hold = null; A.finishFill(h); const c1 = sk.cloth; let moved = 0; if (c1.n === n0) for (let i = 0; i < n0 * 3; i++) moved = Math.max(moved, Math.abs(c1.x[i] - x0[i]));
      const bake = sk.lastBake;
      const farOf = () => { const X = sk.mesh.geometry.attributes.position.array, nv = X.length / 3, cell = 0.02 * S.unit, grid = new Map(), key = (x, y, z) => Math.floor(x / cell) + "," + Math.floor(y / cell) + "," + Math.floor(z / cell);
        for (let i = 0; i < nv0; i++) { const k = key(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
        let far = 0; for (let i = nv0; i < nv; i += 3) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; let bd = Infinity;
          for (let r = 1; r <= 6 && bd === Infinity; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let cc = -r; cc <= r; cc++) { const l = grid.get((Math.floor(x / cell) + a) + "," + (Math.floor(y / cell) + b) + "," + (Math.floor(z / cell) + cc)); if (l) for (const j of l) bd = Math.min(bd, Math.hypot(X[j * 3] - x, X[j * 3 + 1] - y, X[j * 3 + 2] - z)); }
          far = Math.max(far, bd); } return far; };
      A.writeMesh(sk, true); const far0 = farOf();
      // tighter by a fifth, settle
      for (let e = 0; e < c1.size.length; e++) c1.size[e] *= 0.8; for (let e = 0; e < c1.bendSize.length; e++) c1.bendSize[e] *= 0.8;
      const F = A.bodyField(); for (let f = 0; f < 120; f++) c1.step(1 / 60, { gravity: [0, -9.8 * S.unit, 0], sdf: F, floorY: -10, steps: 6 }); A.writeMesh(sk, true);
      // each painted point against the nearest point of the skirt's own cloth
      const X = sk.mesh.geometry.attributes.position.array, nv = X.length / 3, cell = 0.02 * S.unit, grid = new Map(), key = (x, y, z) => Math.floor(x / cell) + "," + Math.floor(y / cell) + "," + Math.floor(z / cell);
      for (let i = 0; i < nv0; i++) { const k = key(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
      let far = 0; for (let i = nv0; i < nv; i += 3) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; let bd = Infinity;
        for (let r = 1; r <= 6 && bd === Infinity; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let cc = -r; cc <= r; cc++) { const l = grid.get((Math.floor(x / cell) + a) + "," + (Math.floor(y / cell) + b) + "," + (Math.floor(z / cell) + cc)); if (l) for (const j of l) bd = Math.min(bd, Math.hypot(X[j * 3] - x, X[j * 3 + 1] - y, X[j * 3 + 2] - z)); }
        far = Math.max(far, bd); }
      return { n0, n1: c1.n, movedMm: +(moved / S.unit * 1000).toFixed(2), far0Cm: +(far0 / S.unit * 100).toFixed(2), farCm: +(far / S.unit * 100).toFixed(2), bake }; });
    check("fillnet: painting on a Cloth piece leaves its cloth net as it was (same points, not moved) and, pulled a fifth tighter and settled, no painted point moves over 3 cm further from the piece's own cloth than when painted (no flaps flying out)",
      fn && fn.n1 === fn.n0 && fn.movedMm < 0.01 && fn.farCm - fn.far0Cm < 3 && en.length === 0, fn ? JSON.stringify(fn) + (en.length ? " " + en[0] : "") : "no band");
    check("bakegrow: every texel of the painted cloth's picture is filled (none left blank grey where the copy found no cloth)",
      fn && fn.bake && fn.bake.filled === fn.bake.all, fn && fn.bake ? JSON.stringify(fn.bake) : "-");
    await pn.close();
    // (solid) painted while the piece is Solid, then set to Cloth and pulled a fifth tighter: the painted cloth rides
    // the piece's own net (24 Nov: "it worked so good....until i turned it into cloth and tried too fit it" = streaks)
    const ps = await ctx.newPage(); const es = []; ps.on("pageerror", e => es.push(e.message));
    await ps.goto(url); await ps.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await ps.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await ps.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await ps.waitForTimeout(400);
    const fs2 = await ps.evaluate(() => { const A = window.__clothpinApi, S = window.__clothpin, sk = S.pieces.find(q => /skirt/.test(q.name));
      A.setPaused(true); A.setRole(sk, "solid");
      const sb = new THREE.Box3().setFromObject(sk.mesh), r0 = A.coverMapOf(sk, true), band = r0.places.reduce((b, p) => p.kind === "hole" && p.centre[1] > sb.min.y && p.centre[1] < sb.max.y && (!b || p.area > b.area) ? p : b, null); if (!band) return null;
      const G = A.sampleGrid(), P = G.sm.S, N = G.sm.N, view = new THREE.Vector3(); A.camera.getWorldDirection(view);
      const front = band.ids.filter(i => N[i * 3] * view.x + N[i * 3 + 1] * view.y + N[i * 3 + 2] * view.z < -0.3), pt = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      const nv0 = sk.base.length / 3; if (!A.startFill({ piece: sk, point: pt(front[0]) }, false)) return { started: false };
      for (let k = 0; k < front.length; k += Math.max(1, (front.length / 60) | 0)) A.fillDab(S.hold, pt(front[k]));
      const h = S.hold; S.hold = null; A.finishFill(h); const nv1 = sk.base.length / 3; if (nv1 <= nv0) return { added: 0 };
      const X0 = sk.mesh.geometry.attributes.position.array.slice();
      A.setRole(sk, "cloth"); const c1 = A.ensureCloth(sk); A.writeMesh(sk, true);
      const XC = sk.mesh.geometry.attributes.position.array.slice();
      for (let e = 0; e < c1.size.length; e++) c1.size[e] *= 0.8; for (let e = 0; e < c1.bendSize.length; e++) c1.bendSize[e] *= 0.8;
      const F = A.bodyField(); for (let f = 0; f < 120; f++) c1.step(1 / 60, { gravity: [0, 0, 0], sdf: F, floorY: -10, steps: 6 }); A.writeMesh(sk, true);
      const near = (X) => { const cell = 0.02 * S.unit, grid = new Map(), key = (x, y, z) => Math.floor(x / cell) + "," + Math.floor(y / cell) + "," + Math.floor(z / cell);
        for (let i = 0; i < nv0; i++) { const k = key(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
        const ds = []; for (let i = nv0; i < X.length / 3; i += 2) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; let bd = Infinity;
          for (let r = 1; r <= 6 && bd === Infinity; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let cc = -r; cc <= r; cc++) { const l = grid.get((Math.floor(x / cell) + a) + "," + (Math.floor(y / cell) + b) + "," + (Math.floor(z / cell) + cc)); if (l) for (const j of l) bd = Math.min(bd, Math.hypot(X[j * 3] - x, X[j * 3 + 1] - y, X[j * 3 + 2] - z)); }
          ds.push(bd); } return ds; };
      const d0 = near(X0);
      const X = sk.mesh.geometry.attributes.position.array, nv = X.length / 3, cell = 0.02 * S.unit, grid = new Map(), key = (x, y, z) => Math.floor(x / cell) + "," + Math.floor(y / cell) + "," + Math.floor(z / cell);
      for (let i = 0; i < nv0; i++) { const k = key(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
      const ds = []; for (let i = nv0; i < nv; i += 2) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; let bd = Infinity;
        for (let r = 1; r <= 6 && bd === Infinity; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let cc = -r; cc <= r; cc++) { const l = grid.get((Math.floor(x / cell) + a) + "," + (Math.floor(y / cell) + b) + "," + (Math.floor(z / cell) + cc)); if (l) for (const j of l) bd = Math.min(bd, Math.hypot(X[j * 3] - x, X[j * 3 + 1] - y, X[j * 3 + 2] - z)); }
        ds.push(bd); }
      ds.sort((a, b) => a - b); const cm = v => +(v / S.unit * 100).toFixed(2);
      // how far each painted point moved against how far the skirt around it moved (it should move with it)
      let mv = 0, gm = 0, ng = 0; for (let i = nv0; i < nv; i++) mv += Math.hypot(X[i * 3] - X0[i * 3], X[i * 3 + 1] - X0[i * 3 + 1], X[i * 3 + 2] - X0[i * 3 + 2]);
      for (let i = 0; i < nv0; i++) { gm += Math.hypot(X[i * 3] - X0[i * 3], X[i * 3 + 1] - X0[i * 3 + 1], X[i * 3 + 2] - X0[i * 3 + 2]); ng++; }
      const d1 = near(X), dc = near(XC); let same = 0, sameC = 0; for (let k = 0; k < d0.length; k++) { if (Math.abs(d1[k] - d0[k]) < 0.004 * S.unit + 0.4 * d0[k]) same++; if (Math.abs(dc[k] - d0[k]) < 0.002 * S.unit + 0.1 * d0[k]) sameC++; }
      return { added: nv1 - nv0, keptShape: +(same / d0.length).toFixed(3), keptAtCloth: +(sameC / d0.length).toFixed(3), solidMedCm: +(d0[d0.length >> 1] / S.unit * 100).toFixed(2), solidMaxCm: +(Math.max(...d0) / S.unit * 100).toFixed(2), medCm: cm(ds[ds.length >> 1]), p95Cm: cm(ds[Math.floor(ds.length * 0.95)]), maxCm: cm(ds[ds.length - 1]), patchMoveCm: cm(mv / (nv - nv0)), skirtMoveCm: cm(gm / ng) }; });
    check("fillsolid: cloth painted while the piece is Solid stays where it was painted when the piece is set to Cloth (9 in 10 points keep their gap to its cloth), then moves with it when pulled a fifth tighter (none over 3 cm further from it than when painted): no streaks",
      fs2 && fs2.added > 10 && fs2.keptAtCloth > 0.9 && fs2.keptShape > 0.5 && fs2.maxCm - fs2.solidMaxCm < 3 && es.length === 0, fs2 ? JSON.stringify(fs2) + (es.length ? " " + es[0] : "") : "no band");
    await ps.close();
    check("fillerase: Shift-drag rubs painted-on cloth away, and Ctrl+Z brings it back", fr && fr.gone > 0 && fr.degAfter >= fr.gone && fr.degUndo === 0, fr ? "rubbed " + fr.gone + ", after undo " + fr.degUndo : "-");
    await pa.close();
  }


  // lighter (25 Nov: "it also still seems pretty laggy ... it will not let me record and use the cloth tool")
  if (want("light")) {
    const lctx = await browser.newContext({ viewport: { width: 900, height: 700 } }); const pl = await lctx.newPage(); const el = []; pl.on("pageerror", e => el.push(e.message));
    await pl.goto(url); await pl.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pl.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pl.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pl.waitForTimeout(400);
    const span = ms => pl.evaluate(ms => new Promise(res => { const S = window.__clothpin; const a = { m: S.meshWrites || 0, r: S.renders || 0 }; let f = 0; const t0 = performance.now();
      const go = () => { f++; if (performance.now() - t0 < ms) requestAnimationFrame(go); else res({ frames: f, writes: (S.meshWrites || 0) - a.m, renders: (S.renders || 0) - a.r, every: S.drawEvery }); }; requestAnimationFrame(go); }), ms);
    // (lightdraw) a garment that cannot be redrawn and moved inside one picture is redrawn every second or third picture
    await pl.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, sk = S.pieces.find(q => /skirt/.test(q.name)); A.select(sk); A.setRole(sk, "cloth"); A.setLive(sk); S.frameBudget = 0.0001; A.setPaused(false); S.asleep = false; S.still = -1e9; });
    await pl.waitForTimeout(300); const mv = await span(1500);
    check("lightdraw: a moving garment that does not fit in one picture is redrawn every third picture, not every picture", mv.frames >= 6 && mv.writes > 0 && mv.writes <= Math.ceil(mv.frames / 2), JSON.stringify(mv));
    // (lightnormals) once at rest its shading is worked out in full, whatever the count of redraws in between
    const ln = await pl.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, sk = S.pieces.find(q => /skirt/.test(q.name)), g = sk.mesh.geometry; A.setPaused(true);
      const c = sk.cloth; for (let i = 0; i < c.n; i++) c.x[i * 3 + 2] += 0.02 * S.unit * Math.sin(i); sk._nrm = 0; const big = g.attributes.position.count;
      g.attributes.position.count = 30000; A.writeMesh(sk, true); g.attributes.position.count = big; const N1 = new Float32Array(g.attributes.normal.array); g.computeVertexNormals(); const N2 = g.attributes.normal.array;
      let worst = 0; for (let i = 0; i < N1.length; i++) worst = Math.max(worst, Math.abs(N1[i] - N2[i])); return { worst: +worst.toFixed(5), n: big }; });
    check("lightnormals: at rest the garment's shading is worked out in full (no light left over from before it moved)", ln.worst < 1e-4, JSON.stringify(ln));
    // (idleskip) nothing moving and nothing touched: the picture is drawn only now and then
    await pl.evaluate(() => { const S = window.__clothpin; S.asleep = true; S.paused = true; }); await pl.waitForTimeout(1000);
    const id = await span(1500);
    check("idleskip: with nothing moving or touched the view is drawn only a few times a second, freeing the computer (a screen recorder)", id.frames >= 6 && id.renders <= Math.max(8, id.frames / 3), JSON.stringify(id));
    // (idlewake) a turn of the view is drawn straight away, even with no mouse event
    const wk = await pl.evaluate(() => new Promise(res => { const S = window.__clothpin, A = window.__clothpinApi, r0 = S.renders; A.camera.position.x += 0.3 * S.unit; A.camera.lookAt(0, 0.5 * S.unit, 0); A.camera.updateMatrixWorld();
      requestAnimationFrame(() => requestAnimationFrame(() => res({ drawn: S.renders - r0 }))); }));
    check("idlewake: a change of view is drawn at once (the next picture)", wk.drawn >= 1, JSON.stringify(wk));
    await pl.close(); await lctx.close();
  }
  // no body (25 Nov: "make it so i do not need a body"): One layer reads the garment from a stand-in made from itself
  if (want("nobody")) {
    const nctx = await browser.newContext({ viewport: { width: 900, height: 700 } }); const pn = await nctx.newPage(); const en = []; pn.on("pageerror", e => en.push(e.message));
    await pn.goto(url); await pn.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); window.__clothpin.noAside = true; } catch (e) {} });
    await pn.setInputFiles("#modelInput", path.join(__dirname, "test_patch.glb"));
    await pn.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }); await pn.waitForTimeout(400);
    const nb = await pn.evaluate(() => { const S = window.__clothpin, A = window.__clothpinApi, u = S.unit, sk = S.pieces.find(q => /skirt/.test(q.name)), body = S.pieces.find(q => q.role === "body"); A.setPaused(true);
      body.role = "hidden"; body.mesh.visible = false; sk.mesh.updateMatrixWorld(); const b0 = new THREE.Box3().setFromObject(sk.mesh); A.select(sk); const r = A.oneLayerPiece(sk); sk.mesh.updateMatrixWorld();
      const b1 = new THREE.Box3().setFromObject(sk.mesh), d = Math.max(...["x", "y", "z"].map(k => Math.max(Math.abs(b0.min[k] - b1.min[k]), Math.abs(b0.max[k] - b1.max[k])))) / u;
      return { made: !!r, standIn: !!(r && r.standIn), faces: sk.mesh.geometry.index.count / 3, boxShiftCm: +(d * 100).toFixed(2), info: S.lastStandIn }; });
    check("nobody: with no body at all, One layer still makes the garment one layer, from a stand-in made from the garment itself, in the garment's own place",
      nb.made && nb.standIn && nb.faces > 1000 && nb.boxShiftCm < 3, JSON.stringify(nb));
    await pn.close(); await nctx.close();
  }
  // a garment is never taken for the body by its size alone (no body is needed, so a tunic loaded with small pieces stays a garment)
  if (want("garmentnotbody")) {
    const glb = (meshes) => { const parts = [], bvs = [], accs = [], ms = []; let off = 0;
      for (const m of meshes) { const P = Buffer.from(new Float32Array(m.P).buffer), I = Buffer.from(new Uint32Array(m.T).buffer); const mn = [0, 1, 2].map(k => Math.min(...m.P.filter((_, i) => i % 3 === k))), mx = [0, 1, 2].map(k => Math.max(...m.P.filter((_, i) => i % 3 === k)));
        bvs.push({ buffer: 0, byteOffset: off, byteLength: P.length }); parts.push(P); off += P.length; bvs.push({ buffer: 0, byteOffset: off, byteLength: I.length }); parts.push(I); off += I.length;
        accs.push({ bufferView: bvs.length - 2, componentType: 5126, count: m.P.length / 3, type: "VEC3", min: mn, max: mx }, { bufferView: bvs.length - 1, componentType: 5125, count: m.T.length, type: "SCALAR" });
        ms.push({ name: m.name, primitives: [{ attributes: { POSITION: accs.length - 2 }, indices: accs.length - 1 }] }); }
      const bin = Buffer.concat(parts), j = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: meshes.map((_, i) => i) }], nodes: meshes.map((m, i) => ({ name: m.name, mesh: i })), meshes: ms, accessors: accs, bufferViews: bvs, buffers: [{ byteLength: bin.length }] };
      let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const b2 = Buffer.concat([bin, Buffer.alloc((4 - bin.length % 4) % 4)]);
      const h = Buffer.alloc(12); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + b2.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.writeUInt32LE(0x4E4F534A, 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(b2.length, 0); c2.writeUInt32LE(0x004E4942, 4);
      return Buffer.concat([h, c1, js, c2, b2]); };
    const tube = (name, r, y0, y1) => { const P = [], T = [], n = 24; for (const y of [y0, y1]) for (let i = 0; i < n; i++) P.push(r * Math.cos(2 * Math.PI * i / n), y, r * Math.sin(2 * Math.PI * i / n)); for (let i = 0; i < n; i++) { const a = i, b = (i + 1) % n; T.push(a, b, a + n, b, b + n, a + n); } return { name, P, T }; };
    const fn = path.join(require("os").tmpdir(), "garment_only_" + process.pid + ".glb"); fs.writeFileSync(fn, glb([tube("Tunic", 0.15, 0.6, 1.4), tube("Belt", 0.16, 0.95, 1.0)]));
    const gp = await ctx.newPage(); const eg = []; gp.on("pageerror", e => eg.push(e.message));
    await gp.goto(url); await gp.evaluate(() => { try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
    await gp.setInputFiles("#modelInput", fn); await gp.waitForFunction(() => window.__clothpin.pieces.length > 1, null, { timeout: 60000 }).catch(() => {}); await gp.waitForTimeout(300);
    const gr = await gp.evaluate(() => window.__clothpin.pieces.map(p => p.name + ":" + p.role).join(", ")); fs.unlinkSync(fn);
    check("garmentnotbody: a file of a tunic and a belt (no body) loads with the tunic as a garment, not taken for the body by its size", /Tunic:(solid|cloth)/.test(gr) && !/:body/.test(gr) && eg.length === 0, gr + (eg.length ? " " + eg[0] : ""));
    await gp.close();
  }

  // 17. works when index.html is opened straight from disk
  if (want("file") && !B) {
    const p2 = await ctx.newPage(); const e2 = []; p2.on("pageerror", e => e2.push(e.message));
    await p2.goto("file://" + path.join(DIR, "index.html"));
    await p2.setInputFiles("#modelInput", MODEL);
    await p2.waitForFunction(() => window.__clothpin.pieces.length > 0, null, { timeout: 90000 }).catch(() => {});
    const n = await p2.evaluate(() => window.__clothpin.pieces.length);
    check("file: opened from disk (file://) it loads models too", n > 0 && e2.length === 0, n + " pieces" + (e2.length ? ", " + e2[0] : ""));
  }

  const failed = results.filter(r => !r.ok);
  console.log(failed.length ? failed.length + " of " + results.length + " checks FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all " + results.length + " checks passed");
  await browser.close(); srv.close();
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
