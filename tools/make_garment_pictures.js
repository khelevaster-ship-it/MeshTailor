// The pictures on Clothe's card (docs/img/garments/<key>.jpg): each built-in pattern made on the test model's man or woman, in a
// cloth made by cloth_core.js, drawn on a plain grey figure.   NODE_PATH=$(npm root -g) node tools/make_garment_pictures.js [key ...]
//   (a minute or three a garment; CACHE=<folder> keeps the made garments, so only the pictures are drawn again)
"use strict";
const fs = require("fs"), path = require("path"), R = path.join(__dirname, ".."), D = require("../drape_core.js"), G = require("../garment_core.js"), C = require("../cloth_core.js"), { chromium } = require("playwright");
global.window = global.window || {};
// [pattern, body, How close, cloth, dye]
const ALL = [["t_tunic", "man", 0.5, "linen", "red_ochre"], ["shift", "woman", 0.5, "linen", "yellow_ochre"], ["long_robe", "man", 0.75, "wool", "umber"], ["roman_tunic", "man", 0, "linen", "undyed"], ["chiton", "woman", 0, "linen", "#46688c"], ["tabard", "man", 0, "wool", "#7a2430"], ["tank_top", "man", 0.5, "linen", "charcoal"],
  ["trousers", "man", 0, "wool", "umber"], ["leggings", "man", 0, "wool", "charcoal"], ["shorts", "man", 0, "linen", "#46688c"]];
const W = 360, H = 480, SZ = 1536, CACHE = process.env.CACHE || "";
function body(who) { const m = require("../test/glb_read.js")(path.join(R, "test_model", who === "woman" ? "mara_dress.js" : "tobb_body.js")).meshes, b = m.find(q => /body/i.test(q.name)) || m[0], P = new Float32Array(b.P); let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return { P, T: new Uint32Array(b.T), u: (hi - lo) / (who === "woman" ? 1.66 : 1.78) }; }
function made(key, who, fit) { const f = CACHE && path.join(CACHE, "pic_" + key + ".json"); if (f && fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  const b = body(who); require("../patterns/" + key + ".js"); const g = G.makeGarment({ D, u: b.u, body: { P: b.P, T: b.T }, pattern: Object.assign({ wearer: who }, window.MeshTailorPatterns[key]), fine: 0.5, fit }), pk = G.packPanels(g.x, g.T, g.uv, g.side);
  const o = { uv: Array.from(g.uv), kind: g.kind, side: Array.from(g.side), P: Array.from(pk.P), T: Array.from(pk.T), U: Array.from(pk.U) }; if (f) fs.writeFileSync(f, JSON.stringify(o)); return o; }
(async () => {
  const want = process.argv.slice(2), out = path.join(R, "docs", "img", "garments"); fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), pg = await br.newPage({ viewport: { width: W, height: H } });
  await pg.setContent(`<body style="margin:0"><canvas id="c" width="${W}" height="${H}"></canvas>`); await pg.addScriptTag({ path: path.join(R, "vendor", "three.min.js") });
  for (const [key, who, fit, kind, dye] of ALL.filter(a => !want.length || want.includes(a[0]))) {
    const g = made(key, who, fit), b = body(who), sw = C.makeCloth(kind, { dye: C.dyeOf(dye), seed: 5 }), p = G.bandPaint(g, null, sw, { u: b.u, sz: SZ, scale: 1, hem: false, neck: false, cuffs: false, relief: true, wear: 0.7 });
    const jpg = await pg.evaluate(({ P, T, U, B, BT, c, n, S, W, H }) => {
      const pic = s => { const a = atob(s), d = new Uint8ClampedArray(a.length); for (let i = 0; i < a.length; i++) d[i] = a.charCodeAt(i); const cv = document.createElement("canvas"); cv.width = cv.height = S; cv.getContext("2d").putImageData(new ImageData(d, S, S), 0, 0); const t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = 8; return t; };
      const R = window.__r || (window.__r = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), preserveDrawingBuffer: true, antialias: true })); R.outputEncoding = THREE.sRGBEncoding; R.setClearColor(0xe9e6df); R.shadowMap.enabled = true;
      const mk = (P, T, U, m) => { const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); if (U) q.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(U), 2)); q.setIndex(T); q.computeVertexNormals(); const z = new THREE.Mesh(q, m); z.castShadow = z.receiveShadow = true; return z; };
      let lo = 1e9, hi = -1e9, gl = 1e9, gh = -1e9; for (let i = 1; i < B.length; i += 3) { lo = Math.min(lo, B[i]); hi = Math.max(hi, B[i]); } for (let i = 1; i < P.length; i += 3) { gl = Math.min(gl, P[i]); gh = Math.max(gh, P[i]); }
      const h0 = hi - lo, map = pic(c), nm = pic(n); map.encoding = THREE.sRGBEncoding; const s = new THREE.Scene(), g = new THREE.Group(); s.add(g); s.add(new THREE.HemisphereLight(0xffffff, 0x8a7a68, 0.65)); const l = new THREE.DirectionalLight(0xfff2dd, 1.0); l.position.set(1.4 * h0, lo + 2 * h0, 1.8 * h0); l.target.position.set(0, lo + h0 / 2, 0); s.add(l.target); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -h0, right: h0, top: h0, bottom: -h0, near: 0.01 * h0, far: 6 * h0 }); l.shadow.normalBias = 0.004 * h0; s.add(l);
      g.add(mk(B, BT, null, new THREE.MeshStandardMaterial({ color: 0x86827b, roughness: 0.9 }))); g.add(mk(P, T, U, new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 0.95, side: THREE.DoubleSide }))); g.rotation.y = 0.42;
      // framed on the garment, from a little over it to a little under it, never closer than half the figure
      const top = Math.min(hi, gh + 0.16 * h0), bot = Math.max(lo, gl - 0.05 * h0), sp = Math.max(top - bot, 0.6 * h0) * 1.06, mid = (top + bot) / 2, k = new THREE.OrthographicCamera(-sp * W / H / 2, sp * W / H / 2, sp / 2, -sp / 2, 0.01 * h0, 10 * h0); k.position.set(0, mid + 0.25 * h0, 3 * h0); k.lookAt(0, mid, 0); R.setSize(W, H, false); R.render(s, k); return document.getElementById("c").toDataURL("image/jpeg", 0.85).split(",")[1];
    }, { P: g.P, T: g.T, U: g.U, B: Array.from(b.P), BT: Array.from(b.T), c: Buffer.from(p.data.buffer).toString("base64"), n: Buffer.from(p.normal.buffer).toString("base64"), S: SZ, W, H });
    fs.writeFileSync(path.join(out, key + ".jpg"), Buffer.from(jpg, "base64")); console.log("wrote " + key);
  }
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
