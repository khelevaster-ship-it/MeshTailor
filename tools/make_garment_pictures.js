// The pictures on Clothe's card (docs/img/garments/<key>.jpg): each built-in pattern made on the test model's man or woman, in a
// cloth made by cloth_core.js, drawn on a plain grey figure.   NODE_PATH=$(npm root -g) node tools/make_garment_pictures.js [key ...]
//   (a minute or three a garment, about five an outfit; CACHE=<folder> keeps the made garments, so only the pictures are drawn again)
"use strict";
const fs = require("fs"), path = require("path"), R = path.join(__dirname, ".."), D = require("../drape_core.js"), G = require("../garment_core.js"), C = require("../cloth_core.js"), TR = require("../trim_core.js"), { chromium } = require("playwright");
global.window = global.window || {};
// [pattern, body, How close, cloth, dye]
const ALL = [["t_tunic", "man", 0.5, "linen", "red_ochre"], ["shift", "woman", 0.5, "linen", "yellow_ochre"], ["long_robe", "man", 0.75, "wool", "umber"], ["roman_tunic", "man", 0, "linen", "undyed"], ["chiton", "woman", 0, "linen", "#46688c"], ["tabard", "man", 0, "wool", "#7a2430"], ["tank_top", "man", 0.5, "linen", "charcoal"],
  ["trousers", "man", 0, "wool", "umber"], ["leggings", "man", 0, "wool", "charcoal"]];
// worn over others, or a whole outfit: the climate outfit it comes from (docs/img/outfits/<climate>.jpg is the outfit itself), and
// which of its layers the picture is of (the ones under it are drawn in plain undyed linen)
// (the skirt and the one-strap top were the hot and wet outfit until its toga became one piece of cloth, 22 Dec 2026)
const PAIR = { man: [{ pattern: "wrap_skirt", fit: 0, cloth: "linen", dye: [200, 190, 158], tailor: { hem: 0.37, slant: 0.1 } }, { pattern: "tank_top", fit: 0.8, cloth: "linen", dye: [226, 220, 198], tailor: { hem: 0.64, crop: true, oneShoulder: true } }] }, SETS = Object.assign({ pair: PAIR }, G.OUTFITS);
const WORN = { wrap_skirt: ["pair", "wrap_skirt"], one_strap: ["pair", "tank_top"], wrap_mantle: ["hot_wet", "wrap_mantle"], sash: ["grassland", "sash"], shoulder_cape: ["mountain", "shoulder_cape"], hood_with_cape: ["hot_dry", "hood_with_cape"], fitted_hood: ["cold_forest", "fitted_hood"], gored_cap: ["mountain", "gored_cap"] };
// (the apron and the long cloak are a profession's, shown on that profession's outfit)
SETS.crafter = { man: G.jobOutfit("temperate", "crafter", "villager", "man") }; SETS.elder = { man: G.jobOutfit("temperate", "elder", "villager", "man") }; Object.assign(WORN, { apron: ["crafter", "apron"], roman_cloak: ["elder", "roman_cloak"] });
// (the shoes, close up, on bare feet; the boots with a pair of trousers in them would be another picture)
for (const [k, to] of [["hide_shoe"], ["hide_boot", 0.2], ["hide_sandal"]]) { SETS[k] = { man: [{ pattern: k, shoes: { kind: k, to, dye: [112, 84, 56] } }] }; ALL.push([k, "man", [k, null]]); }
for (const k in WORN) ALL.push([k, "man", WORN[k]]); for (const k in G.OUTFITS) ALL.push(["outfit_" + k, "man", [k, null]]);
const W = 360, H = 480, SZ = 1536, CACHE = process.env.CACHE || "";
function body(who) { const m = require("../test/glb_read.js")(path.join(R, "test_model", who === "woman" ? "mara_dress.js" : "tobb_body.js")).meshes, b = m.find(q => /body/i.test(q.name)) || m[0], P = new Float32Array(b.P); let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return { P, T: new Uint32Array(b.T), u: (hi - lo) / (who === "woman" ? 1.66 : 1.78) }; }
function made(key, who, layers) { const f = CACHE && path.join(CACHE, "pic_" + key + ".json"); if (f && fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  const b = body(who), under = [], o = []; for (const l of layers) { require("../patterns/" + l.pattern + ".js"); const g = G.makeGarment({ D, u: b.u, body: { P: b.P, T: b.T }, pattern: Object.assign({ wearer: who }, window.MeshTailorPatterns[l.pattern]), fine: 0.5, fit: l.fit, tailor: l.tailor, under: under.slice() }), pk = G.packPanels(g.x, g.T, g.uv, g.side);
    under.push({ x: g.x, T: g.T }); o.push({ uv: Array.from(g.uv), kind: g.kind, side: Array.from(g.side), P: Array.from(pk.P), T: Array.from(pk.T), U: Array.from(pk.U) }); } if (f) fs.writeFileSync(f, JSON.stringify(o)); return o; }
(async () => {
  const want = process.argv.slice(2), out = path.join(R, "docs", "img", "garments"); fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), pg = await br.newPage({ viewport: { width: W, height: H } });
  await pg.setContent(`<body style="margin:0"><canvas id="c" width="${W}" height="${H}"></canvas>`); await pg.addScriptTag({ path: path.join(R, "vendor", "three.min.js") });
  for (const [key, who, fit, kind, dye] of ALL.filter(a => !want.length || want.includes(a[0]))) {
    const worn = Array.isArray(fit), all = worn ? SETS[fit[0]][who] : [{ pattern: key, fit, cloth: kind, dye: C.dyeOf(dye), tailor: null }], feet = worn && /^hide_/.test(fit[0]), layers = worn && fit[1] ? all.slice(0, all.findIndex(l => l.pattern === fit[1]) + 1) : all;
    const sz = worn ? 1024 : SZ;   // (four layers at the full size are too much for one page)
    const gs = feet ? [] : (worn && CACHE ? made("outfit_" + fit[0], who, all) : made(key, who, layers)).slice(0, layers.length), b = body(who), g = gs[gs.length - 1], b64 = q => Buffer.from(q.buffer).toString("base64");
    const pics = gs.map((q, k) => { const l = layers[k], plain = worn && fit[1] && k < gs.length - 1, sw = C.makeCloth(plain ? "linen" : l.cloth, { dye: plain ? C.dyeOf("undyed") : l.dye, seed: 5 + k }), p = G.bandPaint(q, null, sw, { u: b.u, sz, scale: 1, hem: false, neck: false, cuffs: false, relief: true, wear: 0.7 }); return { P: q.P, T: q.T, U: q.U, c: b64(p.data), n: b64(p.normal) }; });
    // what is sewn or wound on the garment pictured (on every one of a whole outfit)
    const sewn = worn ? TR.forOutfit(G, D, layers, gs.map(q => ({ x: new Float32Array(q.P), T: new Uint32Array(q.T) })), { P: b.P, T: b.T }, b.u) : []; for (const { on, x } of sewn.tucked || []) pics[on].P = Array.from(x);
    for (const t of sewn) { if (fit[1] && (t.on !== gs.length - 1 || t.bend === null)) continue; const px = 512, mpp = 0.0008, sw = C.makeCloth(t.cloth, { dye: t.dye, seed: 9, px, mpp }).cloth.data, d = new Uint8ClampedArray(sw); for (let i = 3; i < d.length; i += 4) d[i] = 255; pics.push({ P: Array.from(t.x), T: Array.from(t.T), U: Array.from(t.uv, v => v / (px * mpp * b.u)), c: b64(d), S: px }); }
    const jpg = await pg.evaluate(({ pics, own, whole, feet, B, BT, S, W, H }) => {
      const pic = (s, S) => { const a = atob(s), d = new Uint8ClampedArray(a.length); for (let i = 0; i < a.length; i++) d[i] = a.charCodeAt(i); const cv = document.createElement("canvas"); cv.width = cv.height = S; cv.getContext("2d").putImageData(new ImageData(d, S, S), 0, 0); const t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = 8; return t; };
      const R = window.__r || (window.__r = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), preserveDrawingBuffer: true, antialias: true })); R.outputEncoding = THREE.sRGBEncoding; R.setClearColor(0xe9e6df); R.shadowMap.enabled = true;
      const mk = (P, T, U, m) => { const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); if (U) q.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(U), 2)); q.setIndex(T); q.computeVertexNormals(); const z = new THREE.Mesh(q, m); z.castShadow = z.receiveShadow = true; return z; };
      let lo = 1e9, hi = -1e9, gl = 1e9, gh = -1e9; for (let i = 1; i < B.length; i += 3) { lo = Math.min(lo, B[i]); hi = Math.max(hi, B[i]); } for (const { P } of whole ? pics : pics.slice(own)) for (let i = 1; i < P.length; i += 3) { gl = Math.min(gl, P[i]); gh = Math.max(gh, P[i]); }
      const h0 = hi - lo, s = new THREE.Scene(), g = new THREE.Group(); s.add(g); s.add(new THREE.HemisphereLight(0xffffff, 0x8a7a68, 0.65)); const l = new THREE.DirectionalLight(0xfff2dd, 1.0); l.position.set(1.4 * h0, lo + 2 * h0, 1.8 * h0); l.target.position.set(0, lo + h0 / 2, 0); s.add(l.target); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -h0, right: h0, top: h0, bottom: -h0, near: 0.01 * h0, far: 6 * h0 }); l.shadow.normalBias = 0.004 * h0; s.add(l);
      g.add(mk(B, BT, null, new THREE.MeshStandardMaterial({ color: 0x86827b, roughness: 0.9 }))); for (const { P, T, U, c, n, S: s1 } of pics) { const map = pic(c, s1 || S), nm = n ? pic(n, S) : null; if (s1) map.wrapS = map.wrapT = THREE.RepeatWrapping; map.encoding = THREE.sRGBEncoding; g.add(mk(P, T, U, new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 0.95, side: THREE.DoubleSide }))); } g.rotation.y = 0.42;
      // framed on the garment, from a little over it to a little under it, never closer than half the figure
      const top = Math.min(hi, gh + 0.16 * h0), bot = Math.max(lo, gl - 0.05 * h0), sp = feet ? 0.46 * h0 : Math.max(top - bot, 0.6 * h0) * 1.06, mid = feet ? lo + 0.17 * h0 : (top + bot) / 2, k = new THREE.OrthographicCamera(-sp * W / H / 2, sp * W / H / 2, sp / 2, -sp / 2, 0.01 * h0, 10 * h0); k.position.set(0, mid + 0.25 * h0, 3 * h0); k.lookAt(0, mid, 0); R.setSize(W, H, false); R.render(s, k); return document.getElementById("c").toDataURL("image/jpeg", 0.85).split(",")[1];
    }, { pics, own: gs.length - 1, whole: worn && !fit[1], feet, B: Array.from(b.P), BT: Array.from(b.T), S: sz, W, H });
    const to = key.startsWith("outfit_") ? path.join(R, "docs", "img", "outfits", key.slice(7) + ".jpg") : path.join(out, key + ".jpg"); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, Buffer.from(jpg, "base64")); console.log("wrote " + key);
  }
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
