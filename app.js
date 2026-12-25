// MeshTailor: put clothes and props on a body by hand. Pick a garment up, it sticks to the cursor, gravity keys
// drape it, pins hold it, tighten cinches it; solid props move and turn but never bend. Everything stays in the browser.
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const D = window.DrapeCore;
  const canvas = $("view"), stage = $("stage");

  /* ---------- renderer and scene (Y is up) ---------- */
  Suite.mount({ tool: "meshtailor" });   // the bar with the five tools (suite.js)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 200);
  scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 0.8));
  const headLight = new THREE.DirectionalLight(0xffffff, 0.6);
  headLight.position.set(0.6, 0.8, 0.4); camera.add(headLight); camera.add(headLight.target); headLight.target.position.set(0, 0, -1);
  const root = new THREE.Group(); scene.add(root);
  const grid = new THREE.GridHelper(3, 12, 0x8a919a, 0xb8bec6); grid.material.transparent = true; grid.material.opacity = 0.5; scene.add(grid);
  function cssToken(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#dde1e6"; }
  function applyTheme() { renderer.setClearColor(new THREE.Color(cssToken("--stage")), 1); }
  try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme); } catch (e) {}
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  applyTheme();

  /* ---------- state ---------- */
  const BREAK_ROLL = /BREAKROLL/.test("");
  const BREAK_BAKEFAST = /BREAKBAKEFAST/.test("");
  const S = {
    pieces: [], sel: null, live: null, tool: "grab", handCm: 4, paused: false,
    grav: "down", gStrength: 1, unit: 1, ground: 0,
    files: [],              // [{name, bytes}] every model file the user gave, kept for saves
    undo: [], redo: [], doneSteps: [], dirty: false, savedAt: 0,
    bodyCol: null, col: null, colDirty: true, hugField: null, steps: 16, stepTune: 0,
    hold: null,             // what the cursor is holding
    orbit: { target: new THREE.Vector3(0, 0.9, 0), az: 0, el: 0.1, dist: 3.2 }, home: null,
    showNet: false, showInside: true, exportBody: true, exportRig: true, jointsByClick: null, jointClick: null,
  };
  // Clothe's Cloth choice (the band's cloth in a dye, or the pattern's own paint), kept between visits
  try { S.clothePaint = localStorage.getItem("meshtailor:clothePaint") || null; } catch (e) {}
  window.__clothpin = S; // for the checks

  /* ---------- camera (the same feel as MeshShears) ---------- */
  function placeCamera() {
    const o = S.orbit, ce = Math.cos(o.el);
    camera.position.set(o.target.x + o.dist * ce * Math.sin(o.az), o.target.y + o.dist * Math.sin(o.el), o.target.z + o.dist * ce * Math.cos(o.az));
    camera.lookAt(o.target); camera.updateMatrixWorld();
  }
  function rotateBy(dx, dy) { S.orbit.az -= dx * 0.008; S.orbit.el = Math.max(-1.5, Math.min(1.5, S.orbit.el + dy * 0.008)); placeCamera(); followCursor(); }
  function panBy(dx, dy) {
    const h = stage.clientHeight || 1, scale = 2 * S.orbit.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / h;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    S.orbit.target.addScaledVector(right, -dx * scale).addScaledVector(up, dy * scale); placeCamera(); followCursor();
  }
  function zoomAt(cssX, cssY, factor) {
    const o = S.orbit, lim = S.unit;
    const nd = Math.max(0.12 * lim, Math.min(S.zoomMax || 12 * lim, o.dist * factor)), f = nd / o.dist;
    const rect = canvas.getBoundingClientRect();
    const p = new THREE.Vector3((cssX / rect.width) * 2 - 1, -(cssY / rect.height) * 2 + 1, 0.5).unproject(camera);
    const dir = p.sub(camera.position).normalize(), fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    const q = camera.position.clone().addScaledVector(dir, o.dist / Math.max(0.2, dir.dot(fwd)));
    o.target.sub(q).multiplyScalar(f).add(q); o.dist = nd; placeCamera(); followCursor();
  }
  function setView(name) {
    const o = S.orbit, h = S.home; if (!h) return;
    if (name === "reset") { o.target.copy(h.target); o.dist = h.dist; o.az = 0; o.el = 0.1; }
    placeCamera();
  }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); kick();
  }
  new ResizeObserver(resize).observe(stage);

  /* ---------- loading models ---------- */
  function baseName(p) { return p.split(/[\\/]/).pop(); }
  function urlMap(files) {
    const map = {}, urls = [];
    for (const f of files) { const u = URL.createObjectURL(f); urls.push(u); map[baseName(f.name).toLowerCase()] = u; }
    const mgr = new THREE.LoadingManager();
    mgr.setURLModifier(url => { if (/^(blob:|data:)/.test(url)) return url; return map[baseName(decodeURIComponent(url)).toLowerCase()] || url; });
    return { map, mgr, release: () => urls.forEach(u => URL.revokeObjectURL(u)) };
  }
  let draco = null;
  async function dracoLoader() {
    if (draco) return draco;
    if (!window.DracoAssets) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/draco_assets.js"; s.onload = res; s.onerror = () => rej(new Error("The Draco decoder did not load.")); document.head.appendChild(s); });
    const A = window.DracoAssets, bin = atob(A.wasm), wasm = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) wasm[i] = bin.charCodeAt(i);
    draco = new THREE.DRACOLoader(); draco.setDecoderConfig({ type: "wasm" });
    draco._loadLibrary = (url, type) => Promise.resolve(type === "arraybuffer" ? wasm.buffer.slice(0) : A.wrapper);
    return draco;
  }
  function usesDraco(data) {
    if (typeof data === "string") return data.indexOf("KHR_draco_mesh_compression") >= 0;
    const u8 = new Uint8Array(data, 0, Math.min(data.byteLength, 20 + new DataView(data).getUint32(12, true)));
    return new TextDecoder().decode(u8).indexOf("KHR_draco_mesh_compression") >= 0;
  }
  function waitMaps(root) {
    const ps = [];
    root.traverse(o => { if (!o.isMesh) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      if (m && m.map && !(m.map.image && m.map.image.width)) ps.push(new Promise(r => { const t0 = Date.now(); (function w() { if ((m.map.image && m.map.image.width) || Date.now() - t0 > 8000) r(); else setTimeout(w, 50); })(); }));
    }); });
    return Promise.all(ps);
  }
  async function parseFile(main, files) {
    const name = main.name, ext = name.split(".").pop().toLowerCase(), um = urlMap(files);
    try {
      if (ext === "glb" || ext === "gltf") {
        const loader = new THREE.GLTFLoader(um.mgr);
        const data = ext === "glb" ? await main.arrayBuffer() : await main.text();
        if (usesDraco(data)) loader.setDRACOLoader(await dracoLoader());
        const gltf = await new Promise((res, rej) => loader.parse(data, "", res, e => rej(new Error((e && e.message) || "That file could not be read as glTF."))));
        return gltf.scene;
      }
      if (ext === "obj") {
        const text = await main.text(), loader = new THREE.OBJLoader(um.mgr);
        const mtlName = (text.match(/^mtllib\s+(.+)$/m) || [])[1];
        if (mtlName && um.map[baseName(mtlName.trim()).toLowerCase()]) {
          const mtl = await new Promise((res, rej) => new THREE.MTLLoader(um.mgr).load(baseName(mtlName.trim()), res, undefined, rej)).catch(() => null);
          if (mtl) { mtl.preload(); loader.setMaterials(mtl); }
        }
        const r = loader.parse(text); await waitMaps(r); return r;
      }
      if (ext === "fbx") { const r = new THREE.FBXLoader(um.mgr).parse(await main.arrayBuffer(), ""); await waitMaps(r); return r; }
      if (ext === "stl" || ext === "ply") {
        const g = new (ext === "stl" ? THREE.STLLoader : THREE.PLYLoader)().parse(await main.arrayBuffer());
        if (ext === "stl") g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: g.attributes.color ? 0xffffff : 0xb0b0b0, vertexColors: !!g.attributes.color }));
        m.name = name.replace(/\.[^.]+$/, ""); return m;
      }
      throw new Error("Only .glb, .gltf, .obj, .fbx, .stl, .ply and .zip files can be added.");
    } finally { setTimeout(um.release, 60000); }
  }
  // a mesh baked to world space (pose and placement applied), with an index and its own copy of the materials
  function bakeMesh(src) {
    let g = src.geometry.clone();
    let rig = null;
    if (src.isSkinnedMesh && g.attributes.skinIndex) {
      src.skeleton.update();
      if (!S.noRig) rig = captureRig(src, g);
      const pos = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); src.boneTransform(i, v); pos.setXYZ(i, v.x, v.y, v.z); }
      g.deleteAttribute("skinIndex"); g.deleteAttribute("skinWeight"); if (!S.noOpen8) { g.deleteAttribute("joints_1"); g.deleteAttribute("weights_1"); }
      g.applyMatrix4(src.bindMatrix.clone().invert().premultiply(src.bindMatrixInverse.clone().invert()).invert());
      g.applyMatrix4(src.matrixWorld);
    } else g.applyMatrix4(src.matrixWorld);
    if (g.morphAttributes) g.morphAttributes = {};
    if (!g.index) { const n = g.attributes.position.count, a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
    if (!g.attributes.normal) g.computeVertexNormals();
    const mats = (Array.isArray(src.material) ? src.material : [src.material]).map(m => { const c = m.clone(); c.side = THREE.DoubleSide; return c; });
    const mesh = new THREE.Mesh(g, Array.isArray(src.material) ? mats : mats[0]);
    mesh.name = src.name || (src.parent && src.parent.name) || "piece";
    if (rig) mesh.userData.rig = rig;
    return mesh;
  }
  // a rigged mesh's bones and weights, kept as they were at load: the loaded pose becomes the rest pose, so every
  // bone's place in the world then is its bind (the figure comes out exactly where it was drawn)
  const skelSeen = new WeakMap(), comp4 = (A, i, k) => k === 0 ? A.getX(i) : k === 1 ? A.getY(i) : k === 2 ? A.getZ(i) : A.getW(i);
  function captureRig(src, g) {
    const sk = src.skeleton; if (!sk || !sk.bones.length) return null;
    let rec = skelSeen.get(sk);
    if (!rec) {
      const bones = sk.bones, at = new Map(bones.map((b, i) => [b, i]));
      rec = { bones: bones.map(b => { let q = b.parent; while (q && !at.has(q)) q = q.parent; return { name: b.name || "bone", parent: q ? at.get(q) : -1, world: b.matrixWorld.toArray() }; }) };
      skelSeen.set(sk, rec);
    }
    // (all eight weights a point when the file has them: JOINTS_1 / WEIGHTS_1, which the loader keeps under small letters. Read
    // as four, an opened body's cloth lost the twist and helper bones, and the saved body had its first four weights brought
    // to 1 with the second four left on top; 21 Dec 2026, flag noOpen8, break open8)
    const n = g.attributes.position.count, I2 = g.attributes.joints_1, Wt2 = g.attributes.weights_1, K = I2 && Wt2 && !S.noOpen8 ? 8 : 4, idx = new Uint16Array(n * K), w = new Float32Array(n * K);
    const sets = [[g.attributes.skinIndex, g.attributes.skinWeight]].concat(K === 8 ? [[I2, Wt2]] : []), maxOf = W => W.normalized ? (W.array instanceof Uint8Array ? 255 : W.array instanceof Uint16Array ? 65535 : 1) : 1, used = new Uint8Array(rec.bones.length);
    for (let i = 0; i < n; i++) { let s = 0; sets.forEach(([I, W], q) => { const m = maxOf(W); for (let k = 0; k < 4; k++) { const c = i * K + q * 4 + k; idx[c] = comp4(I, i, k); w[c] = comp4(W, i, k) / m; s += w[c]; } });
      // (the loader has already brought the first four to 1 by themselves: they are put back to what the second four leave)
      if (K === 8) { const s2 = w[i * 8 + 4] + w[i * 8 + 5] + w[i * 8 + 6] + w[i * 8 + 7], s1 = s - s2; if (s2 > 0 && s2 < 1 && Math.abs(s1 - 1) < 1e-3) { for (let k = 0; k < 4; k++) w[i * 8 + k] *= (1 - s2) / s1; s = 1; } }
      if (s > 0) for (let c = i * K; c < i * K + K; c++) { w[c] /= s; if (w[c] > 0.05) used[idx[c]] = 1; } else w[i * K] = 1; }
    rec.used = rec.used || used; if (rec.used !== used) for (let i = 0; i < used.length; i++) rec.used[i] |= used[i];
    return { skel: rec, idx, w, k: K };
  }

  const SOLID_WORDS = /knife|dagger|sword|blade|axe|hatchet|spear|arrow|bow\b|boot|shoe|sandal|clog|buckle|bead|bracelet|bangle|ring\b|necklace|amulet|pendant|helmet|helm\b|shield|horn|bone|stone|tooth|claw|club|staff|hammer|pick\b|sheath|scabbard|button|brooch|pin\b|crown|mask|glasses|earring/i;
  const BODY_WORDS = /body|makehuman|skin|human|figure|character|mannequin|avatar/i;
  // a piece named as clothing is never taken for the body by its size alone (25 Nov: no body is needed, so a tunic
  // loaded on its own, or with small pieces, stays a garment)
  const GARMENT_WORDS = /tunic|shirt|dress|robe|skirt|trouser|pants|legging|cloak|cape|coat|jacket|tabard|gown|apron|vest|top\b|blouse|kilt|wrap|sash|scarf|shawl|poncho|tunica|smock|frock|hood|sleeve|loincloth|garment|cloth/i;
  const looksWorn = name => !S.noGarmentNotBody && GARMENT_WORDS.test(name) && !BODY_WORDS.test(name);
  function guessRole(name, hasBody) {
    if (!hasBody && BODY_WORDS.test(name)) return "body";
    if (SOLID_WORDS.test(name)) return "solid";
    return "cloth";
  }

  // which piece is the body when no name says so: the tallest, but only if it is at least 1.5 times as tall as every other piece
  function bodyFallback(heights) {
    if (heights.length < 2) return -1;
    let k = 0; heights.forEach((h, i) => { if (h > heights[k]) k = i; });
    return heights.every((h, i) => i === k || heights[k] >= 1.5 * h) ? k : -1;
  }
  let pieceSeq = 0;
  function addPiece(mesh, role, fileName) {
    const g = mesh.geometry, P = g.attributes.position.array;
    const p = {
      id: "p" + (++pieceSeq), name: mesh.name, file: fileName, role, mesh,
      base: new Float32Array(P), origBase: new Float32Array(P), tris: g.index.count / 3, origTris: g.index.count / 3,
      cloth: null, proxy: null, bind: null, opts: { bend: 0.5, size: 0, grip: 0.5, gapMm: 3 },
      solid: null, everLive: false,
    };
    mesh.userData.piece = p; p.rig = mesh.userData.rig || null;
    S.pieces.push(p); root.add(mesh);
    return p;
  }

  async function openFiles(fileList, opts) {
    opts = opts || {};
    let files = [...fileList]; const steps = [];
    // a zip (MeshShears' exported pieces, or any zip of models) is opened as its files
    const zips = files.filter(f => /\.zip$/i.test(f.name));
    for (const z of zips) {
      const u8 = new Uint8Array(await z.arrayBuffer());
      const ent = fflate.unzipSync(u8);
      if (ent["clothpin_project.json"]) { await openProject(u8); return; }
      if (ent[PipelineCore.FILE]) { // a zip that has been through the tools says which file is the figure: the prop on its own and the figure's other copies stay out
        const p = PipelineCore.read(ent); if (!p.ok) { toast(p.say, 7000); return; }
        carry(ent, p); steps.push(...(p.manifest.steps || []).map(s => s.id)); if (p.figure) { files.push(new File([ent[p.figure]], baseName(p.figure))); continue; }
      }
      for (const n in ent) if (!/\/$/.test(n) && n !== PipelineCore.FILE) files.push(new File([ent[n]], baseName(n)));
    }
    files = files.filter(f => !/\.zip$/i.test(f.name));
    // a MeshShears export holds each piece twice (one file with all of them, and one file a piece): take the one with all
    if (files.some(f => /_all_pieces\.glb$|\.joins\.json$/i.test(f.name))) steps.push("cut");
    if (files.some(f => /_all_pieces\.glb$/i.test(f.name))) { const pre = files.filter(f => /_all_pieces\.glb$/i.test(f.name)).map(f => f.name.replace(/_all_pieces\.glb$/i, "_"));
      files = files.filter(f => !/\.glb$/i.test(f.name) || /_all_pieces\.glb$/i.test(f.name) || !pre.some(x => f.name.startsWith(x))); }
    // Keep joined (MeshShears): pieces that touch, with the points they share, to join where they meet
    const joins = [], joinSeen = new Set(), addJoins = list => { for (const j of list || []) { const k = j.a + "|" + j.b; if (!joinSeen.has(k) && Array.isArray(j.pts)) { joinSeen.add(k); joins.push(j); } } };
    for (const f of files.filter(f => /joins\.json$/i.test(f.name))) { try { const d = JSON.parse(await f.text()); if (d && d.format === "meshshears-joins") addJoins(d.joins); } catch (e) {} }
    const mains = files.filter(f => /\.(glb|gltf|obj|fbx|stl|ply)$/i.test(f.name));
    if (!mains.length) { toast("Add .glb, .gltf, .obj, .fbx, .stl, .ply or .zip files.", 5000); return; }
    showLoading("Opening " + mains.map(f => f.name).join(", ") + "…");
    const n0 = S.pieces.length;
    try {
      for (const f of files) S.files.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      for (const main of mains) {
        const r = await parseFile(main, files);
        r.updateMatrixWorld(true); addJoins(r.userData && r.userData.meshshearsJoins);
        const found = []; r.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) found.push(o); });
        for (const src of found) {
          const mesh = bakeMesh(src);
          if (!src.name && found.length === 1) mesh.name = main.name.replace(/\.[^.]+$/, "");
          const hasBody = S.pieces.some(p => p.role === "body");
          let guess = guessRole(mesh.name + " " + main.name, hasBody);
          if (!hasBody && found.length === 1 && mains.length === 1 && S.pieces.length === 0 && !looksWorn(mesh.name)) guess = "body";
          // everything but the body comes in as Solid, so it is placed first and made Cloth after (the name's guess is kept)
          const role = guess === "body" ? "body" : "solid";
          addPiece(mesh, role, main.name).guess = guess;
        }
      }
      if (!S.pieces.some(p => p.role === "body")) { // a piece much taller than all the others is probably the body
        const k = bodyFallback(S.pieces.map(p => new THREE.Box3().setFromObject(p.mesh).getSize(new THREE.Vector3()).y));
        if (k >= 0 && !looksWorn(S.pieces[k].name)) S.pieces[k].role = "body";
        else if (k < 0) toast("No body among these pieces. One layer and the brushes work without one; to fit clothes on a body, add its file or set a piece to Body in the list.", 7000);
      }
      const joined = joinPieces(S.pieces.slice(n0), joins);
      if (!opts.inPlace) { layAside(S.pieces.slice(n0).filter(p => !joined.followers.has(p))); for (const p of joined.leads) carryAttached(p); }
      afterPiecesChanged(true);
      stitchJoins(joined.links);
      if (joined.links.length && !opts.quiet) setTimeout(() => toast("Joined where they meet: " + joined.links.map(l => l.a.name + " + " + l.b.name).join(", ") + ". They move together.", 5000), 4200);
      if (!opts.quiet) toast(S.pieces.length + " pieces. Click a garment to pick it up.", 4000);
      if (joins.length) steps.push("cut"); addSteps(steps); markDirty();
    } catch (e) { toast(e.message || String(e), 8000); console.error(e); }
    finally { hideLoading(); }
  }
  // What came with the work and is not MeshTailor's own goes on to the next tool as it came: every file, and every part of
  // pipeline.json. Left out: the figure's older copies, which the dressed figure takes the place of, and a cut piece's own
  // file when the file with all of them is there.
  function carry(ent, p) {
    const was = S.pack && S.pack.manifest, files = {}, all = Object.keys(ent).filter(n => /_all_pieces\.glb$/i.test(n)).map(n => n.replace(/_all_pieces\.glb$/i, "_"));
    for (const n of Object.keys(ent)) { if (/\/$/.test(n) || n === PipelineCore.FILE) continue; if (/\.glb$/i.test(n)) { if (!/_all_pieces\.glb$/i.test(n) && all.some(a => n.startsWith(a))) continue; if (n === p.figure || (p.body && sameBody(ent[n], p.body))) continue; } files[n] = ent[n]; }
    S.pack = { files: Object.assign({}, S.pack && S.pack.files, files), manifest: was ? Object.assign({}, was, p.manifest, { steps: (was.steps || []).filter(x => !(p.manifest.steps || []).some(y => y.id === x.id)).concat(p.manifest.steps || []) }) : p.manifest }; S.packSaved = false; showCarried();
  }
  function sameBody(bytes, body) { try { return PipelineCore.bodyOf(bytes) === body; } catch (e) { return false; } }
  function showCarried() { const m = S.pack && S.pack.manifest, t = m ? PipelineCore.carries(m) : ""; $("carries").textContent = t ? "This file carries: " + t : ""; $("carries").hidden = !t; }
  // the steps these files have been through, ticked in the bar at the top (suite.js)
  function addSteps(list) { S.doneSteps = [...new Set(S.doneSteps.concat(list))]; Suite.setDone(S.doneSteps); }

  // Keep joined: for each pair MeshShears marked, the two new pieces that both have points at the shared spots. The
  // smaller follows the bigger: attached while both are Solid, and stitched both ways at the shared points (a Cloth
  // piece's stitches hold it to the other while that one is Solid)
  function joinPieces(list, joins) {
    const out = { links: [], leads: new Set(), followers: new Set() };
    if (S.noJoins || !joins.length) return out;
    const cand = list.filter(p => p.role !== "body"); if (cand.length < 2) return out;
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of cand) { const P = p.base; for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < lo[a]) lo[a] = P[i]; if (P[i] > hi[a]) hi[a] = P[i]; } }
    const tol = Math.max(1e-6, 2e-5 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])), key = (x, y, z) => Math.floor(x / tol) + "," + Math.floor(y / tol) + "," + Math.floor(z / tol);
    const grids = cand.map(p => { const g = new Map(), P = p.base; for (let i = 0; i < P.length; i += 3) { const k = key(P[i], P[i + 1], P[i + 2]); if (!g.has(k)) g.set(k, i / 3); } return g; });
    const at = (gi, x, y, z) => { const g = grids[gi], cx = Math.floor(x / tol), cy = Math.floor(y / tol), cz = Math.floor(z / tol);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const v = g.get((cx + a) + "," + (cy + b) + "," + (cz + c)); if (v !== undefined) return v; } return -1; };
    const pairs = new Map();
    for (const j of joins) for (let i = 0; i + 2 < j.pts.length; i += 3) {
      const x = j.pts[i], y = j.pts[i + 1], z = j.pts[i + 2], hit = [];
      cand.forEach((p, gi) => { if (at(gi, x, y, z) >= 0) hit.push(gi); });
      for (let u = 0; u < hit.length; u++) for (let w = u + 1; w < hit.length; w++) { const k = hit[u] + "-" + hit[w]; let e = pairs.get(k); if (!e) pairs.set(k, e = { u: hit[u], w: hit[w], pts: [] }); e.pts.push(x, y, z); }
    }
    for (const e of pairs.values()) {
      if (e.pts.length < 9) continue;   // three shared points at least
      let a = cand[e.u], b = cand[e.w]; if (b.tris > a.tris) [a, b] = [b, a];   // a leads, b follows
      if (out.followers.has(a)) continue;
      a.mesh.updateMatrixWorld(); b.mesh.updateMatrixWorld();
      const rel = a.mesh.matrixWorld.clone().invert().multiply(b.mesh.matrixWorld);
      b.attach = (b.attach || []).filter(x => x.to !== a.id); b.attach.push({ to: a.id, rel: rel.toArray() });
      out.links.push({ a, b, pts: e.pts }); out.leads.add(a); out.followers.add(b);
    }
    return out;
  }
  function stitchJoins(links) {
    const v = new THREE.Vector3();
    for (const { a, b, pts } of links) for (const [p, q] of [[b, a], [a, b]]) {
      const c = ensureCloth(p); p.mesh.updateMatrixWorld(); q.mesh.updateMatrixWorld();
      const toQ = q.mesh.matrixWorld.clone().invert().multiply(p.mesh.matrixWorld), ids = new Set();
      for (let i = 0; i + 2 < pts.length; i += 3) { const k = c.nearestPoint(pts[i], pts[i + 1], pts[i + 2]); if (k >= 0) ids.add(k); }
      p.stitch = (p.stitch || []).filter(st => !ids.has(st.i));
      for (const i of ids) { v.set(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]).applyMatrix4(toQ); p.stitch.push({ i, to: q.id, l: [v.x, v.y, v.z] }); c.pin[i] = 1; }
    }
    if (links.length) updateNet();
  }
  // new pieces wait beside the body, an arm's length out on either side, in a row each side (biggest nearest);
  // they are only slid sideways, so each keeps its height and shape, and H puts one back where it was drawn to be worn
  function layAside(list) {
    const body = S.pieces.find(p => p.role === "body"); if (!body || S.noAside) return 0;
    const bb = new THREE.Box3().setFromObject(body.mesh), arm = 0.6 * Math.max(0.05, (bb.max.y - bb.min.y) / 1.75), gap = arm * 0.25;
    const todo = list.filter(p => p.role === "solid").map(p => ({ p, b: new THREE.Box3().setFromObject(p.mesh) }));
    todo.sort((a, c) => (c.b.max.x - c.b.min.x) * (c.b.max.y - c.b.min.y) - (a.b.max.x - a.b.min.x) * (a.b.max.y - a.b.min.y));
    // the body's trunk width (its middle third of height), not the outstretched arms
    let tl = Infinity, tr = -Infinity; { const P = body.mesh.geometry.attributes.position.array, y0 = bb.min.y + (bb.max.y - bb.min.y) * 0.45, y1 = bb.min.y + (bb.max.y - bb.min.y) * 0.75;
      for (let i = 0; i < P.length; i += 3) if (P[i + 1] > y0 && P[i + 1] < y1 && Math.abs(P[i] - (bb.min.x + bb.max.x) / 2) < arm * 0.5) { tl = Math.min(tl, P[i]); tr = Math.max(tr, P[i]); } }
    if (!(tr > tl)) { tl = bb.min.x; tr = bb.max.x; }
    let right = Math.max(tr + arm, bb.max.x + gap), left = Math.min(tl - arm, bb.min.x - gap), side = 1;
    for (const { p, b } of todo) {
      const w = b.max.x - b.min.x, dx = side > 0 ? right - b.min.x : left - b.max.x;
      if (side > 0) right += w + gap; else left -= w + gap;
      p.mesh.position.x += dx; p.mesh.updateMatrixWorld(); p.solidVersion = (p.solidVersion || 0) + 1; p.aside = true;
      side = right - (tr + arm) > (tl - arm) - left ? -1 : 1;
    }
    return todo.length;
  }
  // H: the piece under the cursor (or the one picked) goes back to where it was drawn to be worn
  function putOn(p) {
    if (!p || p.role === "body") return false;
    if (p.role !== "solid") { toast("Set " + p.name + " to Solid first, then H puts it on where it was drawn.", 3000); return true; }
    pushUndo("Put on " + p.name);
    p.mesh.position.set(0, 0, 0); p.mesh.quaternion.identity(); p.mesh.scale.setScalar(1); p.mesh.updateMatrixWorld();
    p.aside = false; p.solidVersion = (p.solidVersion || 0) + 1; solidMoved(p); S.colDirty = true; wake(); markDirty();
    toast(p.name + " is on, where it was drawn.", 1800); return true;
  }
  // Get dressed: every piece laid aside goes on where it was drawn, all at once (one Ctrl+Z)
  function getDressed() {
    const list = S.pieces.filter(p => p.aside && p.role !== "body" && p.role !== "hidden"); if (!list.length || S.noDress) { toast("Everything is already on.", 1800); return 0; }
    pushUndo("Get dressed"); let n = 0;
    for (const p of list) { if (p.role !== "solid") continue; p.mesh.position.set(0, 0, 0); p.mesh.quaternion.identity(); p.mesh.scale.setScalar(1); p.mesh.updateMatrixWorld(); p.aside = false; p.solidVersion = (p.solidVersion || 0) + 1; solidMoved(p); n++; }
    S.colDirty = true; wake(); markDirty(); refreshPieceCard();
    const left = list.length - n; toast("Dressed: " + n + " " + (n === 1 ? "piece" : "pieces") + " put on where drawn." + (left ? " " + left + " set to Cloth stayed aside (set them to Solid first)." : "") + " Ctrl+Z undoes it.", 3000);
    return n;
  }
  function afterPiecesChanged(frame) {
    // (a trim goes with the garment it is sewn on: put away when that is, and back on with it; flag noTrimWith, break trimwith)
    if (!S.noTrimWith) for (const p of S.pieces) if (p.trimOf) { const on = S.pieces.find(q => q !== p && q.name === p.trimOf), off = !on || on.role === "hidden"; if (off && p.role !== "hidden") { p.role = "hidden"; p.trimOff = true; } else if (!off && p.role === "hidden" && p.trimOff) { p.role = "solid"; p.trimOff = false; } }

    if (poseView) closePose(); setPoseStatus();
    const body = S.pieces.find(p => p.role === "body");
    const box = new THREE.Box3();
    (body ? [body] : S.pieces).forEach(p => { if (p.role !== "hidden") box.expandByObject(p.mesh); });
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      S.unit = Math.max(0.05, Math.max(size.y, size.x * 0.6) / 1.75);
      const all = new THREE.Box3(); S.pieces.forEach(p => { if (p.role !== "hidden") all.expandByObject(p.mesh); });
      S.zoomMax = Math.max(12 * S.unit, 4 * all.getSize(new THREE.Vector3()).length());
      camera.far = Math.max(S.unit * 200, S.zoomMax * 4); camera.updateProjectionMatrix();
      S.ground = box.min.y;
      grid.position.set(c.x, box.min.y, c.z); grid.scale.setScalar(S.unit);
      if (frame || !S.home) {
        if (S.pieces.some(p => p.aside && p.role !== "hidden")) { const fb = box.clone(); S.pieces.forEach(p => { if (p.aside && p.role !== "hidden") fb.expandByObject(p.mesh); }); size.x = Math.max(size.x, (fb.max.x - fb.min.x) * 0.62); }
        S.home = { target: c.clone(), dist: Math.max(size.y, size.x) * 1.9 + 0.2 * S.unit };
        S.orbit.target.copy(c); S.orbit.dist = S.home.dist; S.orbit.az = 0; S.orbit.el = 0.1;
        camera.near = S.unit * 0.01; camera.far = Math.max(S.unit * 200, (S.zoomMax || 0) * 4); camera.updateProjectionMatrix();
      }
    }
    S.pieces.forEach(p => { p.mesh.visible = p.role !== "hidden"; });
    S.bodyCol = null; S.hugField = null; S.colDirty = true;
    document.getElementById("app").classList.toggle("nomodel", !S.pieces.length);
    $("empty").hidden = !!S.pieces.length; $("export").disabled = !S.pieces.length;
    $("modelInfo").textContent = S.pieces.length ? S.pieces.length + " pieces" : "";
    placeCamera(); buildPiecesUI(); refreshPieceCard();
    if (body && !(S.field && S.fieldFor === body.id)) measureBodySoon();
  }
  // the body grid takes a second or two: build it straight after loading, with a note, not on the first touch
  function measureBodySoon() {
    showLoading("Measuring the body so clothes can rest on it…");
    setTimeout(() => requestAnimationFrame(() => setTimeout(() => { try { bodyField(); } finally { hideLoading(); } }, 0)), 30);
  }

  /* ---------- what cloth rests on ---------- */
  function worldPositions(p) {
    if (p.role === "solid") { p.mesh.updateMatrixWorld(); const out = new Float32Array(p.base.length), v = new THREE.Vector3(), a = p.mesh.geometry.attributes.position.array;
      for (let i = 0; i < out.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(p.mesh.matrixWorld); out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z; } return out; }
    return p.mesh.geometry.attributes.position.array;
  }
  function trisOf(p) { return p.mesh.geometry.index.array; }
  function bodyCollider() {
    if (S.bodyCol) return S.bodyCol;
    const body = S.pieces.find(p => p.role === "body"), u = S.unit;
    const parts = [];
    if (body) parts.push(bodySurf(body));
    S.bodyCol = new D.Collider(0.015 * u, 0.008 * u).build(parts);
    return S.bodyCol;
  }
  // an open garment's triangles are turned to face away from the body, so whatever rests on it goes to the outside
  function facingOut(P, T) {
    const F = hugField(); if (!F) return T;
    const out = new Uint32Array(T), { lo, cs, nx, ny, nz, dir } = F;
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3;
      const cx = (P[a] + P[b] + P[d]) / 3, cy = (P[a + 1] + P[b + 1] + P[d + 1]) / 3, cz = (P[a + 2] + P[b + 2] + P[d + 2]) / 3;
      const ix = Math.round((cx - lo[0]) / cs), iy = Math.round((cy - lo[1]) / cs), iz = Math.round((cz - lo[2]) / cs);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) continue;
      const o = ((ix * ny + iy) * nz + iz) * 3;
      const ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], fx = P[d] - P[a], fy = P[d + 1] - P[a + 1], fz = P[d + 2] - P[a + 2];
      const n0 = ey * fz - ez * fy, n1 = ez * fx - ex * fz, n2 = ex * fy - ey * fx;
      // dir points toward the body: a face whose front looks toward the body is turned round
      if (n0 * dir[o] + n1 * dir[o + 1] + n2 * dir[o + 2] > 0) { out[t + 1] = T[t + 2]; out[t + 2] = T[t + 1]; }
    }
    return out;
  }
  function bodySurf(body) {
    if (body.surf && body.surfFor === "b") return body.surf;
    const P = worldPositions(body), T = trisOf(body);
    const pr = T.length / 3 > 40000 ? D.buildProxy(P, T, 20000) : { P, tris: T };
    body.surf = { P: pr.P, T: pr.tris, closed: true }; body.surfFor = "b";
    return body.surf;
  }
  function floorPart() {
    const u = S.unit, c = grid.position, s = 3 * u, y = S.ground;
    return { P: new Float32Array([c.x - s, y, c.z - s, c.x + s, y, c.z - s, c.x - s, y, c.z + s, c.x + s, y, c.z + s]), T: new Uint32Array([0, 2, 1, 1, 2, 3]), closed: true };
  }
  function collider() {
    if (S.col && !S.colDirty) return S.col;
    const t0 = performance.now(), u = S.unit, parts = [];
    const body = S.pieces.find(p => p.role === "body");
    if (body) parts.push(bodySurf(body));
    for (const p of S.pieces) {
      if (p === S.live || p.role === "hidden" || p.role === "body") continue;
      // what cloth rests on only needs about a centimetre of detail: a thinned copy, faced away from the body
      const ver = p.mesh.geometry.attributes.position.version + ":" + (p.solidVersion || 0);
      if (!p.surf || p.surfFor !== ver) {
        const P = new Float32Array(worldPositions(p)), T = trisOf(p);
        const pr = T.length / 3 > 4000 ? D.buildProxy(P, T, 3000) : { P, tris: T };
        p.surf = { P: pr.P, T: facingOut(pr.P, pr.tris) }; p.surfFor = ver;
      }
      parts.push(p.surf);
    }
    parts.push(floorPart());
    S.col = new D.Collider(0.015 * u, 0.008 * u).build(parts); S.colDirty = false;
    S.colMs = performance.now() - t0;
    return S.col;
  }

  /* ---------- the body as a distance grid, with the settled layers stacked on it ---------- */
  function bodyField() {
    const body = S.pieces.find(p => p.role === "body"); if (!body) return null;
    if (S.field && S.fieldFor === body.id) return S.field;
    S.fieldFor = body.id;
    const t0 = performance.now(), sf = bodySurf(body);
    S.field = new D.BodyField(sf.P, sf.T, 0.01 * S.unit, 0.15 * S.unit);
    S.fieldMs = performance.now() - t0; S.layersKey = null;
    return S.field;
  }
  function samplePoints(p, max) { // a piece's points in the world, at most `max` of them
    const P = p.cloth && p.role === "cloth" ? p.cloth.x : worldPositions(p), n = P.length / 3;
    if (n <= max) return P;
    const step = n / max, out = new Float32Array(max * 3);
    for (let k = 0; k < max; k++) { const i = Math.floor(k * step) * 3; out[k * 3] = P[i]; out[k * 3 + 1] = P[i + 1]; out[k * 3 + 2] = P[i + 2]; }
    return out;
  }
  // layer order: counted out from the skin. Pieces start in the order of how far they sit from the body
  function ensureLayers() {
    const F = bodyField(), s = [0, 0, 0, 0];
    for (const p of S.pieces) {
      if (p.layer !== undefined) continue;
      const P = samplePoints(p, 600), d = [];
      if (F) for (let i = 0; i < P.length; i += 3) if (F.sample(P[i], P[i + 1], P[i + 2], s)) d.push(s[0]);
      d.sort((a, b) => a - b); p.layer = (d.length ? d[d.length >> 1] : 0) + layerRank(p.name) * S.unit;
      if (p.role === "solid") p.layer = (/boot|shoe|sandal|clog|helmet|helm\b|bracelet|bangle|glove|ring\b/i.test(p.name) ? 1.5 : 3) * S.unit + Math.max(0, p.layer % S.unit); // worn hard pieces sit with the clothes; a knife or a buckle goes over everything
    }
  }
  // names help: underwear goes in, belts and capes go out (how far a piece sits from the skin decides within a rank)
  const INNER_WORDS = /under|loincloth|lining|inner|sock|stocking|legging|undershirt|bra\b|brief|wrap/i, OUTER_WORDS = /belt|sash|strap|cape|cloak|pelt|mantle|scarf|shawl|apron|bag|pouch|quiver|harness|baldric|girdle|cord|rope/i;
  function layerRank(name) { return INNER_WORDS.test(name) ? 0 : OUTER_WORDS.test(name) ? 2 : 1; }
  function layered() { ensureLayers(); return S.pieces.filter(p => p.role === "cloth" || p.role === "solid").sort((a, b) => a.layer - b.layer); }
  function moveLayer(p, dir) {
    const L = layered(), i = L.indexOf(p), j = i + dir; if (i < 0 || j < 0 || j >= L.length) return;
    pushUndo((dir < 0 ? "Closer to the body: " : "Farther out: ") + p.name);
    const t = L[j].layer; L[j].layer = p.layer; p.layer = t; if (p.layer === L[j].layer) p.layer += dir * 1e-4;
    S.colDirty = true; refreshPieceCard(); markDirty();
  }
  // everything under the moving piece is stacked on the body grid; whatever is over it is left alone,
  // so a strap never gets caught between both sides of a tunic
  // what a piece under the moving one adds to what it rests on: only what is worn. A solid that is not on the body
  // (herbs on the floor beside her, a bag held up in the air) adds nothing, and any part of a piece hanging well away
  // from the skin is left out, or the cloth would be held out to it like a tent and the skirt balloon
  function wornPoints(F, q) {
    const P = samplePoints(q, 12000), s = [0, 0, 0, 0], u = S.unit, out = []; let near = 0, all = 0;
    for (let i = 0; i < P.length; i += 3) { if (!F.sample(P[i], P[i + 1], P[i + 2], s)) continue; all++; if (s[0] < 0.06 * u) near++; if (s[0] < 0.12 * u) out.push(P[i], P[i + 1], P[i + 2]); }
    if (!all || q.role === "solid" && near < 0.3 * all) return null;
    return new Float32Array(out);
  }
  function stackLayers() {
    const F = bodyField(); if (!F || !S.live) return F;
    if (!S.colDirty && S.layersKey === S.live.id) return F;
    F.clearLayers();
    const L = layered(), me = L.indexOf(S.live), u = S.unit;
    for (let k = 0; k < me; k++) { const q = L[k]; if (q.role === "hidden") continue; const P = S.oldStack ? samplePoints(q, 12000) : wornPoints(F, q); if (P) F.addLayer(P, 0.002 * u, 0.012 * u); }
    if (me > 0 && !S.noRamp) F.smoothLayers(S.rampSlope || 0.6);
    S.layersKey = S.live.id; S.colDirty = false; S.layerBuilds = (S.layerBuilds || 0) + 1;
    return F;
  }

  // fitted pieces are worn over the made garment they were fitted onto (belt, straps, pelt and what hangs from them; boots
  // stay under its hem): Tobb's belt sat under the made tunic in the layer order, so the cloth was pushed out over it and hid
  // it (1,741 of 1,743 belt points under the cloth). Flag noFitOver: the order is left as it was
  function wearFittedOver(gp) {
    if (S.noFitOver || !gp) return; const L = layered(); if (!L.includes(gp)) return; let top = Math.max(...L.map(q => q.layer)); let moved = false;
    for (const q of L) if (q !== gp && q.fit && q.fit.kind !== "footwear" && q.layer <= gp.layer) { q.layer = ++top; moved = true; }
    if (moved) S.colDirty = true;
  }


  /* ---------- cloth on a piece ---------- */
  const NET_POINTS = 2600;
  // The cloth net is made from the garment's own faces as loaded. Cloth added later (painted on, holes closed or healed)
  // is not part of it: it rides on the net, each point tied to the nearest net triangle, so adding cloth never rebuilds
  // or loosens the net (rebuilt with a big patch in it, the patch's loose net flapped out and the fit fell apart)
  function ownVerts(p) { return S.oldNet || !p.origBase ? p.base.length / 3 : Math.min(p.origBase.length, p.base.length) / 3; }
  function bindAll(p, P) {
    // smooth riding (24 Nov 19:29: "as soon as i try to move it with the hand it gets ugly fast"): see drape_core
    const smb = !!S.smoothBind, nO = ownVerts(p), n = P.length / 3; if (nO >= n) return D.bindMesh(P, p.proxy, smb);
    const b0 = D.bindMesh(P.subarray(0, nO * 3), p.proxy, smb), tri = new Int32Array(n), bary = new Float32Array(n * 3), off = new Float32Array(n * 3);
    tri.set(b0.tri); bary.set(b0.bary); off.set(b0.off);
    // each added point follows the few net points nearest it, by how far they have moved (no turning about a far
    // triangle: tied to one triangle at the edge of a big hole, a point swung out like a lever when the cloth moved)
    const NP = p.proxy.P, np = NP.length / 3, K = 6; let el = 0; const NT = p.proxy.tris; for (let t = 0; t < Math.min(NT.length / 3, 500); t++) el += Math.hypot(NP[NT[t * 3] * 3] - NP[NT[t * 3 + 1] * 3], NP[NT[t * 3] * 3 + 1] - NP[NT[t * 3 + 1] * 3 + 1], NP[NT[t * 3] * 3 + 2] - NP[NT[t * 3 + 1] * 3 + 2]);
    const cell = Math.max(1e-5, 1.5 * el / Math.max(1, Math.min(NT.length / 3, 500))), grid = new Map(), key = (x, y, z) => x + "," + y + "," + z;
    for (let k = 0; k < np; k++) { const g = key(Math.floor(NP[k * 3] / cell), Math.floor(NP[k * 3 + 1] / cell), Math.floor(NP[k * 3 + 2] / cell)); let l = grid.get(g); if (!l) grid.set(g, l = []); l.push(k); }
    const m = n - nO, exIdx = new Int32Array(m * K), exW = new Float32Array(m * K), exP = new Float32Array(m * 3);
    for (let i = nO; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell), j = i - nO; let found = [];
      for (let r = 0; r <= 60 && found.length < K; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) { if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue; const l = grid.get(key(cx + a, cy + b, cz + c)); if (l) for (const k of l) found.push([(NP[k * 3] - x) ** 2 + (NP[k * 3 + 1] - y) ** 2 + (NP[k * 3 + 2] - z) ** 2, k]); }
      found.sort((u, v) => u[0] - v[0]); found = found.slice(0, K); const d0 = Math.max(1e-12, found.length ? found[0][0] : 1); let ws = 0;
      for (let q = 0; q < K; q++) { const f = found[q]; if (!f) { exIdx[j * K + q] = found.length ? found[0][1] : 0; exW[j * K + q] = 0; continue; } const w = 1 / (f[0] + 0.25 * d0 + 1e-12); exIdx[j * K + q] = f[1]; exW[j * K + q] = w; ws += w; }
      for (let q = 0; q < K; q++) exW[j * K + q] /= ws || 1; exP[j * 3] = x; exP[j * 3 + 1] = y; exP[j * 3 + 2] = z;
      tri[i] = -1; bary[i * 3] = found.length ? found[0][1] : 0;
    }
    const mode = b0.mode ? new Uint8Array(n) : null; if (mode) mode.set(b0.mode);
    return { tri, bary, off, sm: b0.sm, mode, ex: { start: nO, K, idx: exIdx, w: exW, P: exP } };
  }
  function ensureCloth(p) {
    if (p.cloth) return p.cloth;
    const P = p.mesh.geometry.attributes.position.array, nO = ownVerts(p), I = p.mesh.geometry.index.array;
    const own = nO < P.length / 3 ? I.subarray(0, p.origTris * 3) : I;
    const proxy = D.buildProxy(nO < P.length / 3 ? P.subarray(0, nO * 3) : P, own, NET_POINTS, 0.01 * S.unit, S.noWall ? 0 : 0.012 * S.unit); // (the last: a garment with thickness acts as one sheet)
    p.proxy = proxy; p.bind = bindAll(p, P);
    p.cloth = new D.Cloth(proxy, {});
    applyPieceOpts(p);
    return p.cloth;
  }
  function applyPieceOpts(p) {
    if (!p.cloth) return;
    const o = p.opts, c = p.cloth;
    c.opts.bend = 1 - o.bend;               // slider: 0 floppy .. 1 stiff
    c.opts.friction = o.grip;
    c.opts.gap = o.gapMm / 1000 * S.unit;
    c.opts.damping = 0.02;
    c.opts.iters = 2;                       // two passes over the stretch rule each substep: straps hang without sagging
    c.opts.hemMemory = !S.noHemMemory;   // hems spring back to their fitted shape (drape_core)
    // the cloth in your hand stays out of the body like the rest (24 Nov 19:50: "make it harder for things to pass
    // through the body again that seems to be causing issues"); passing through is there only when switched on
    c.opts.pullThrough = !!S.pullThrough;
    c.opts.ringPush = S.ringPush === undefined ? 1 : S.ringPush;   // and the cloth round it is pushed out as usual (0.15: gently)
  }
  // the body's hand edges (GarmentCore.handEdges), worked out once per body field
  function handEdgesOf(F) { if (F._handEdges) return F._handEdges; try { F._handEdges = GarmentCore.handEdges(GarmentCore.bodyLandmarks(F, S.unit, F.P), F.P, F.T); } catch (e) { F._handEdges = new Int32Array(0); } return F._handEdges; }
  function writeMesh(p, exact) {
    const g = p.mesh.geometry, a = g.attributes.position;
    D.applyBind(a.array, p.bind, p.cloth.x, p.proxy.tris);
    const ex = p.bind.ex; if (ex) { const X = p.cloth.x, R0 = p.proxy.P, K = ex.K, A = a.array;
      for (let j = 0, m = ex.P.length / 3; j < m; j++) { let dx = 0, dy = 0, dz = 0; for (let q = 0; q < K; q++) { const k = ex.idx[j * K + q], w = ex.w[j * K + q]; dx += w * (X[k * 3] - R0[k * 3]); dy += w * (X[k * 3 + 1] - R0[k * 3 + 1]); dz += w * (X[k * 3 + 2] - R0[k * 3 + 2]); }
        const i = ex.start + j; A[i * 3] = ex.P[j * 3] + dx; A[i * 3 + 1] = ex.P[j * 3 + 1] + dy; A[i * 3 + 2] = ex.P[j * 3 + 2] + dz; } }
    // when it rests, the drawn cloth is also checked against the skin's own triangles, which catch sharp small shapes
    // (nipples, knuckles) finer than the grid; too slow to do every frame while it moves
    const resting = exact || p !== S.live || S.asleep || S.paused;
    // the net is coarser than the garment: fine detail riding between net points can dip into the skin, so the
    // full mesh is pushed back out of the body here (the net itself is already kept out by the cloth rules)
    const F = S.field && !S.noSkinFix ? S.field : null; if (F && p.role === "cloth") { F.pushOut(a.array, Math.min(p.cloth.opts.gap, 0.0015 * S.unit), null, 0.005 * S.unit); p.pokes = F.lastDeep; if (resting && !S.noExactSkin) { const gg = Math.min(p.cloth.opts.gap, 0.0015 * S.unit); F.exactOut(a.array, gg); if (!S.noTips) for (let k = 0; k < 3 && F.tipsOut(a.array, gg, 0.012 * S.unit); k++);
      // a made garment's faces kept off the hands (a thumb is thinner than the cloth's points are apart; Joel 4 Dec "thumbs are
      // clipping through the sleeves"; flag noHandsOut)
      if (p.garment && !S.noHandsOut && g.index && F.edgesOut) F.edgesOut(a.array, g.index.array, handEdgesOf(F), gg, 6); } } else p.pokes = undefined;
    // shading: while a big garment moves its light is worked out every second redraw (a moving fold looks the same);
    // in full whenever it rests
    a.needsUpdate = true; p._nrm = (p._nrm || 0) + 1;
    if (resting || S.noLightDraw || a.count < 20000 || p._nrm % 2 === 0) { g.computeVertexNormals(); seamNormals(p); S.normalWrites = (S.normalWrites || 0) + 1; }
    g.computeBoundingSphere(); g.computeBoundingBox();
  }
  // one shading across a seam in the picture: the copies of a point (same place, other picture place) share one normal,
  // so a rebuilt piece (One layer splits points at every picture seam) shows no light and dark flecks along them
  function seamNormals(p) {
    if (S.noSeamNormals || !p.oneLayer) return; const g = p.mesh.geometry, X = g.attributes.position.array, Nn = g.attributes.normal.array, n = X.length / 3;
    let sg = p.seamGroups; if (!sg || sg.n !== n || sg.geo !== g.index) { const q = 1e-6 * S.unit, key = new Map(), next = new Int32Array(n).fill(-1);
      for (let i = 0; i < n; i++) { const k = Math.round(X[i * 3] / q) + "," + Math.round(X[i * 3 + 1] / q) + "," + Math.round(X[i * 3 + 2] / q); const j = key.get(k); if (j !== undefined) { next[i] = next[j]; next[j] = i; } else key.set(k, i); }
      const heads = []; for (const j of key.values()) if (next[j] >= 0) heads.push(j); sg = p.seamGroups = { n, geo: g.index, heads: Int32Array.from(heads), next }; }
    for (const h of sg.heads) { let x = 0, y = 0, z = 0; for (let i = h; i >= 0; i = sg.next[i]) { x += Nn[i * 3]; y += Nn[i * 3 + 1]; z += Nn[i * 3 + 2]; } const l = Math.hypot(x, y, z) || 1;
      for (let i = h; i >= 0; i = sg.next[i]) { Nn[i * 3] = x / l; Nn[i * 3 + 1] = y / l; Nn[i * 3 + 2] = z / l; } }
    g.attributes.normal.needsUpdate = true;
  }
  function setLive(p) {
    wake();
    if (S.live === p) return;
    if (S.live && S.live.cloth) { S.live.cloth.release(); S.live.cloth.v.fill(0); }
    S.live = p && p.role === "cloth" ? p : null;
    S.colDirty = true;
    if (S.live) {
      const c = ensureCloth(S.live);
      if (!S.live.everLive) { // first time it moves: anything that starts inside the body comes out
        S.live.everLive = true;
        const F = bodyField(), n = F ? F.insideCount(c.x, 0.002 * S.unit) : 0;
        c.prev.set(c.x);
        if (n) toast(n + " points of " + S.live.name + " were inside the body. They are coming out.", 3000);
      }
    }
    buildPiecesUI(); updateNet();
  }

  /* ---------- gravity ---------- */
  const GRAV_NAMES = { down: "Down", up: "Up", left: "Left", right: "Right", toward: "Toward you", away: "Away from you", hug: "Onto the body", out: "Off the body", off: "Off" };
  function gravityVector() {
    const g = 9.8 * S.unit * S.gStrength, v = [0, 0, 0];
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, -1); fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    switch (S.grav) {
      case "down": v[1] = -g; break; case "up": v[1] = g; break;
      case "left": v[0] = -right.x * g; v[2] = -right.z * g; break; case "right": v[0] = right.x * g; v[2] = right.z * g; break;
      case "toward": v[0] = -fwd.x * g; v[2] = -fwd.z * g; break; case "away": v[0] = fwd.x * g; v[2] = fwd.z * g; break;
    }
    return v;
  }
  // pull toward (or away from) the nearest body surface: a grid of directions, made once per body
  function hugField() {
    if (S.hugField) return S.hugField;
    const body = S.pieces.find(p => p.role === "body"); if (!body) return null;
    const P = worldPositions(body), u = S.unit, cs = 0.02 * u, pad = 0.3 * u;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
    for (let k = 0; k < 3; k++) { lo[k] -= pad; hi[k] += pad; }
    const nx = Math.ceil((hi[0] - lo[0]) / cs) + 1, ny = Math.ceil((hi[1] - lo[1]) / cs) + 1, nz = Math.ceil((hi[2] - lo[2]) / cs) + 1;
    // nearest body point for every grid node: seed the nodes that hold body points, then spread outward
    const N = nx * ny * nz, src = new Int32Array(N).fill(-1), dist = new Float32Array(N).fill(Infinity), queue = new Int32Array(N * 4);
    let qh = 0, qt = 0;
    const idxOf = (x, y, z) => (x * ny + y) * nz + z;
    for (let i = 0; i < P.length; i += 3) {
      const x = Math.round((P[i] - lo[0]) / cs), y = Math.round((P[i + 1] - lo[1]) / cs), z = Math.round((P[i + 2] - lo[2]) / cs), k = idxOf(x, y, z);
      const d = (lo[0] + x * cs - P[i]) ** 2 + (lo[1] + y * cs - P[i + 1]) ** 2 + (lo[2] + z * cs - P[i + 2]) ** 2;
      if (d < dist[k]) { if (src[k] < 0) queue[qt++] = k; dist[k] = d; src[k] = i; }
    }
    while (qh < qt) {
      const k = queue[qh++], z = k % nz, y = ((k - z) / nz) % ny, x = (k - z - y * nz) / (ny * nz), s0 = src[k];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const X = x + a, Y = y + b, Z = z + c; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const m = idxOf(X, Y, Z), d = (lo[0] + X * cs - P[s0]) ** 2 + (lo[1] + Y * cs - P[s0 + 1]) ** 2 + (lo[2] + Z * cs - P[s0 + 2]) ** 2;
        if (d + 1e-12 < dist[m]) { dist[m] = d; src[m] = s0; if (qt < queue.length) queue[qt++] = m; }
      }
    }
    const dir = new Float32Array(N * 3);
    for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
      const k = idxOf(x, y, z), bi = src[k]; if (bi < 0) continue;
      const dx = P[bi] - (lo[0] + x * cs), dy = P[bi + 1] - (lo[1] + y * cs), dz = P[bi + 2] - (lo[2] + z * cs), l = Math.hypot(dx, dy, dz);
      if (l < 1e-9) continue; // on the body itself: no direction
      dir[k * 3] = dx / l; dir[k * 3 + 1] = dy / l; dir[k * 3 + 2] = dz / l;
    }
    S.hugField = { lo, cs, nx, ny, nz, dir };
    return S.hugField;
  }
  function fieldFor(sign) {
    const B = bodyField();
    if (B) { const g = 9.8 * S.unit * S.gStrength * sign, s = [0, 0, 0, 0];
      return (x, y, z, out) => { if (!B.sample(x, y, z, s)) { out[0] = 0; out[1] = -Math.abs(g) * 0.3; out[2] = 0; return; } out[0] = -s[1] * g; out[1] = -s[2] * g; out[2] = -s[3] * g; }; }
    const F = hugField(); if (!F) return null;
    const g = 9.8 * S.unit * S.gStrength * sign, { lo, cs, nx, ny, nz, dir } = F;
    return (x, y, z, out) => {
      const ix = Math.round((x - lo[0]) / cs), iy = Math.round((y - lo[1]) / cs), iz = Math.round((z - lo[2]) / cs);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) { out[0] = 0; out[1] = -Math.abs(g) * 0.3; out[2] = 0; return; }
      const o = ((ix * ny + iy) * nz + iz) * 3; out[0] = dir[o] * g; out[1] = dir[o + 1] * g; out[2] = dir[o + 2] * g;
    };
  }
  function setGravity(name) {
    S.grav = name;
    document.querySelectorAll("#gravPad button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.g === name)));
    drawGravArrow();
    if (S.live && S.live.cloth) S.live.cloth.v.fill(0);
  }
  function drawGravArrow() {
    const paths = { down: "M32 14v34M22 38l10 10 10-10", up: "M32 50V16M22 26l10-10 10 10", left: "M50 32H16M26 22L16 32l10 10", right: "M14 32h34M38 22l10 10-10 10",
      toward: "M42 22L20 44M20 32v12h12", away: "M22 42l22-22M32 20h12v12", hug: "M32 32m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M14 14l10 10M50 14L40 24M14 50l10-10M50 50L40 40",
      out: "M32 32m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M24 24L12 12M40 24l12-12M24 40L12 52M40 40l12 12", off: "M32 32m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0" };
    $("gravPath").setAttribute("d", paths[S.grav] || paths.down);
    $("gravArrow").title = "Gravity: " + GRAV_NAMES[S.grav];
  }

  /* ---------- the simulation loop ---------- */
  let lastT = 0, simMs = 0, frames = 0, fpsAt = 0, drawMs = 0, drawTick = 0, lastDraw = -1e9, lastCam = "", kickUntil = 0;
  function kick(ms) { kickUntil = Math.max(kickUntil, performance.now() + (ms || 700)); }
  function frame(t) {
    requestAnimationFrame(frame); let drawn = false;
    const realDt = Math.min(0.25, Math.max(0, (t - lastT) / 1000 || 1 / 60)); lastT = t;
    // tightening goes by the clock, so it is the same speed on a slow computer
    if (S.hold && S.hold.kind === "tighten" && S.live) { const c = S.live.cloth, h = S.hold.point; if (h) { c.resize(h.x, h.y, h.z, handR(), (S.hold.shift ? 0.25 : -0.25) * realDt); S.hold.used = true; } }
    if (S.colLater && !(S.hold && S.hold.piece && S.hold.piece.role === "solid") && !held.size) { S.colLater = false; S.colDirty = true; }
    if (!S.noStitch) followStitches();
    if (S.live && S.live.cloth && !S.paused && !S.asleep) {
      const sdf = stackLayers(), t0 = performance.now();
      const world = { gravity: S.grav === "hug" || S.grav === "out" || S.grav === "off" ? [0, 0, 0] : gravityVector(), sdf, floorY: S.ground, steps: S.steps, selfHit: true };
      if (S.grav === "hug") world.field = fieldFor(1); else if (S.grav === "out") world.field = fieldFor(-1);
      S.live.cloth.step(1 / 60, world);
      const t1 = performance.now(); simMs = simMs * 0.9 + (t1 - t0) * 0.1;
      // lighter (25 Nov: "it also still seems pretty laggy ... it will not let me record"): a fine garment whose redraw and
      // cloth together do not fit in one picture is redrawn every second (or third) picture while it moves; the cloth
      // itself still moves every picture, and it is drawn in full as soon as it rests or is let go
      const every = S.noLightDraw ? 1 : (simMs + drawMs > (S.frameBudget || 16) * 1.75 ? 3 : simMs + drawMs > (S.frameBudget || 16) ? 2 : 1);
      S.drawEvery = every;
      if (++drawTick >= every) { drawTick = 0; writeMesh(S.live); drawMs = drawMs * 0.8 + (performance.now() - t1) * 0.2; S.meshWrites = (S.meshWrites || 0) + 1; drawn = true; }
      // more substeps give firmer cloth: use as many as fit in about 12 ms a picture (10 to 24)
      if (++S.stepTune > 30) { S.stepTune = 0; if (simMs > 14 && S.steps > 10) S.steps -= 2; else if (simMs < 9 && S.steps < 24) S.steps += 2; }
      if (S.showNet || S.showInside) updateNet();
      const en = S.live.cloth.energy();
      if (en > 1e-10) markDirty(true);
      // resting: once the cloth has stopped moving for a moment the page stops working it, until anything is touched
      S.still = S.live.cloth.typicalSpeed() < 0.004 * S.unit && !S.hold ? (S.still || 0) + 1 : 0;
      if (S.still > 45) { S.asleep = true; writeMesh(S.live, true); drawn = true; $("speedNote").textContent = "Cloth resting. Touch anything to wake it."; followFit(); }
    }
    if (patchView && !S.noPatchFollow) followPatchView();   // the edges ride on the cloth as it moves
    // nothing moving and nothing touched: the same picture is not drawn again 60 times a second (only now and then, in
    // case something changed out of sight), which leaves the computer free for a screen recorder
    const moving = !!(S.live && S.live.cloth && !S.paused && !S.asleep), camKey = camera.matrixWorld.elements.join(",") + camera.projectionMatrix.elements[0];
    if (S.noIdleSkip || moving || drawn || S.hold || camKey !== lastCam || t < kickUntil || t - lastDraw > 250) { renderer.render(scene, camera); lastDraw = t; lastCam = camKey; S.renders = (S.renders || 0) + 1; }
    frames++;
    if (t - fpsAt > 1000 && !S.asleep) { $("speedNote").textContent = "Cloth: " + simMs.toFixed(1) + " ms a step, " + frames + " pictures a second."; frames = 0; fpsAt = t; }
  }

  function wake() { S.asleep = false; S.still = 0; }
  ["pointerdown", "keydown", "wheel", "input", "change"].forEach(ev => window.addEventListener(ev, wake, true));
  ["pointerdown", "pointermove", "pointerup", "keydown", "keyup", "wheel", "input", "change"].forEach(ev => window.addEventListener(ev, () => kick(), true));

  /* ---------- the cloth net and inside marks ---------- */
  const netGeo = new THREE.BufferGeometry(), netLines = new THREE.LineSegments(netGeo, new THREE.LineBasicMaterial({ color: 0x2f62b3, transparent: true, opacity: 0.5, depthTest: false }));
  netLines.renderOrder = 5; scene.add(netLines);
  const dotGeo = new THREE.BufferGeometry(), dots = new THREE.Points(dotGeo, new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, vertexColors: true, depthTest: false }));
  dots.renderOrder = 6; scene.add(dots);
  let insideAt = 0;
  function updateNet() {
    const p = S.sel && S.sel.cloth ? S.sel : S.live;
    netLines.visible = !!(S.showNet && p && p.cloth);
    if (netLines.visible) {
      const c = p.cloth, E = c.E, a = new Float32Array(E.length * 3);
      for (let e = 0; e < E.length; e++) { const i = E[e] * 3; a[e * 3] = c.x[i]; a[e * 3 + 1] = c.x[i + 1]; a[e * 3 + 2] = c.x[i + 2]; }
      netGeo.setAttribute("position", new THREE.BufferAttribute(a, 3));
    }
    // pins (orange) and, now and then, points inside the body (red)
    const pts = [], cols = [];
    for (const q of S.pieces) if (q.cloth && q.role === "cloth") for (let i = 0; i < q.cloth.n; i++) if (q.cloth.pin[i]) { pts.push(q.cloth.x[i * 3], q.cloth.x[i * 3 + 1], q.cloth.x[i * 3 + 2]); cols.push(1, 0.55, 0.1); }
    if (S.showInside && p && p.cloth && performance.now() - insideAt > 250) {
      insideAt = performance.now();
      const F = bodyField(), x = p.cloth.x, c = [0, 0, 0, 0];
      p._inside = [];
      if (F) for (let i = 0; i < p.cloth.n; i++) if (F.sample(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], c) && c[0] < -0.002 * S.unit) p._inside.push(i);
      pokeNote();
    }
    if (S.showInside && p && p.cloth && p._inside) for (const i of p._inside) if (i < p.cloth.n) { pts.push(p.cloth.x[i * 3], p.cloth.x[i * 3 + 1], p.cloth.x[i * 3 + 2]); cols.push(0.9, 0.1, 0.1); }
    dotGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3));
    dotGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(cols), 3));
    dots.visible = pts.length > 0;
  }

  /* ---------- picking ---------- */
  const ray = new THREE.Raycaster();
  function cssXY(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; }
  function setRay(p) { ray.setFromCamera(new THREE.Vector2((p.x / p.w) * 2 - 1, -(p.y / p.h) * 2 + 1), camera); }
  // the piece under the cursor; `skip` passes over that many pieces (Tab reaches the layer behind)
  function hitAt(p, filter, skip) {
    setRay(p);
    const list = S.pieces.filter(q => q.role !== "hidden" && (!filter || filter(q))).map(q => q.mesh);
    const all = ray.intersectObjects(list, false), seen = [];
    for (const h of all) { if (seen.some(s => s.piece === h.object.userData.piece)) continue; seen.push({ piece: h.object.userData.piece, point: h.point.clone(), dist: h.distance }); }
    if (!seen.length) return null;
    return seen[(skip || 0) % seen.length];
  }
  function layersAt(p) { return (hitAt(p) ? 1 : 0) && (() => { setRay(p); const s = new Set(); ray.intersectObjects(S.pieces.filter(q => q.role !== "hidden").map(q => q.mesh), false).forEach(h => s.add(h.object.userData.piece)); return s.size; })(); }
  function handR() { return S.handCm / 100 * S.unit; }

  /* ---------- holding things ---------- */
  function pointAlongRay(p, dist) { setRay(p); return ray.ray.origin.clone().addScaledVector(ray.ray.direction, dist); }
  let lastCursor = null;
  function followCursor() {
    const h = S.hold; if (!h || !lastCursor) return;
    if (h.kind === "grab") {
      const target = pointAlongRay(lastCursor, h.dist);
      if (h.piece.role === "solid" && S.shiftDown && !S.noShiftTurn) {
        // Shift held: the mouse turns the held solid any way (left-right round the screen's up, up-down round its
        // side), on the spot; the piece does not travel while Shift is down
        if (h.turnAt) { if (S.oldShiftTurn) turnFree(h.piece, (lastCursor.x - h.turnAt.x) * 0.012, (lastCursor.y - h.turnAt.y) * 0.012); else rollBall(h.piece, h.turnAt, lastCursor); }
        else showTurnRing(h.piece);
        h.turnAt = { x: lastCursor.x, y: lastCursor.y, w: lastCursor.w, h: lastCursor.h };
        h.startPos.copy(h.piece.mesh.position).sub(target.clone().sub(h.startHit));
      } else if (h.piece.role === "solid") { if (h.turnAt) hideTurnRing(); h.turnAt = null; h.piece.mesh.position.copy(h.startPos).add(target.clone().sub(h.startHit)); h.piece.solidVersion = (h.piece.solidVersion || 0) + 1; solidMoved(h.piece); }
      else {
        // over the body, the held spot rides on its skin (so a sash can be slid round a shoulder); off it, it stays
        // at the depth it was picked up at (the wheel changes that)
        const body = S.pieces.find(q => q.role === "body"), bh = body && !S.altDown ? hitAt(lastCursor, q => q === body) : null;
        if (bh) { const nrm = bodySkinNormal(bh.point), lift = h.piece.cloth.opts.gap * 2 + 0.01 * S.unit; target.copy(bh.point).addScaledVector(nrm, lift); h.dist = bh.dist; }
        h.piece.cloth.moveGrab(target.x, target.y, target.z);
      }
    } else if (h.kind === "move") {
      const target = pointAlongRay(lastCursor, h.dist), d = target.clone().sub(h.last); h.last.copy(target);
      if (h.turn) { // Shift: turn the piece
        const dx = (lastCursor.x - h.cx), dy = (lastCursor.y - h.cy); h.cx = lastCursor.x; h.cy = lastCursor.y;
        turnPiece(h.piece, dx * 0.01, dy * 0.01);
      } else movePiece(h.piece, d);
    } else if (h.kind === "sew") { sewPick(lastCursor);
    } else if (h.kind === "clone") { cloneMove(h);
    } else if (h.kind === "fill") { fillMove(h);
    } else if (h.kind === "smooth") { smoothMove(h);
    } else if (h.kind === "shape") { shapeMove(h);
    } else if (h.kind === "patch") { patchPick(lastCursor);
    } else if (h.kind === "tighten") {
      const hit = hitAt(lastCursor, q => q === h.piece); h.point = hit ? hit.point : null;
    }
  }
  function bodySkinNormal(pt) { const F = bodyField(), s = [0, 0, 0, 0]; if (F && F.sample(pt.x, pt.y, pt.z, s)) return new THREE.Vector3(s[1], s[2], s[3]); return pointAlongRay(lastCursor, 0).sub(pt).normalize(); }
  // a solid being carried or turned: what the cloth rests on is rebuilt once it is let go, not every frame (a
  // heavy piece, such as a bunch of herbs with 100,000 faces, made carrying it lag)
  function solidMoved(p) { if (p) carryAttached(p); if (S.noColLater) S.colDirty = true; else S.colLater = true; }
  // solids attached to one another (Pin on a solid over another solid) move as one: whichever is moved, turned or
  // sized, the others keep the same place relative to it. Each link is kept as p.attach = [{to, rel}], where
  // rel = (to's world)^-1 * (p's world)
  const _mA = new THREE.Matrix4(), _mB = new THREE.Matrix4();
  function attachLinks(p) {
    const out = [];
    for (const a of p.attach || []) { const q = S.pieces.find(x => x.id === a.to); if (q) out.push({ q, m: _mA.clone().fromArray(a.rel).invert() }); }
    for (const q of S.pieces) for (const a of q.attach || []) if (a.to === p.id && q !== p) out.push({ q, m: _mA.clone().fromArray(a.rel) });
    return out; // q's world = p's world * m
  }
  function carryAttached(lead) {
    if (S.noAttach || lead.role !== "solid") return;
    const done = new Set([lead]), queue = [lead];
    while (queue.length) {
      const p = queue.shift(); p.mesh.updateMatrixWorld();
      for (const { q, m } of attachLinks(p)) {
        if (done.has(q) || q.role !== "solid") continue; done.add(q); queue.push(q);
        _mB.multiplyMatrices(p.mesh.matrixWorld, m);
        if (q.mesh.parent) { q.mesh.parent.updateMatrixWorld(); _mB.premultiply(_mA.copy(q.mesh.parent.matrixWorld).invert()); }
        _mB.decompose(q.mesh.position, q.mesh.quaternion, q.mesh.scale); q.mesh.updateMatrixWorld(); q.solidVersion = (q.solidVersion || 0) + 1; q.aside = lead.aside;
      }
    }
  }
  function movePiece(p, d) {
    if (p.role === "solid") { p.mesh.position.add(d); p.solidVersion = (p.solidVersion || 0) + 1; solidMoved(p); return; }
    if (p.role !== "cloth") return;
    const c = ensureCloth(p);
    for (let i = 0; i < c.n; i++) { c.x[i * 3] += d.x; c.x[i * 3 + 1] += d.y; c.x[i * 3 + 2] += d.z; c.prev[i * 3] += d.x; c.prev[i * 3 + 1] += d.y; c.prev[i * 3 + 2] += d.z; }
    writeMesh(p); if (p !== S.live) S.colDirty = true; markDirty();
  }
  function turnPiece(p, yaw, pitch) {
    const centre = pieceCentre(p), right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromAxisAngle(right, pitch));
    if (p.role === "solid") {
      p.mesh.quaternion.premultiply(q); p.mesh.position.sub(centre).applyQuaternion(q).add(centre);
      p.solidVersion = (p.solidVersion || 0) + 1; solidMoved(p); return;
    }
    if (p.role !== "cloth") return;
    const c = ensureCloth(p), v = new THREE.Vector3();
    for (let i = 0; i < c.n; i++) { v.set(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]).sub(centre).applyQuaternion(q).add(centre); c.x[i * 3] = v.x; c.x[i * 3 + 1] = v.y; c.x[i * 3 + 2] = v.z; }
    c.prev.set(c.x); writeMesh(p); if (p !== S.live) S.colDirty = true;
  }
  function turnFree(p, ax, ay) {
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const q = new THREE.Quaternion().setFromAxisAngle(up, ax).multiply(new THREE.Quaternion().setFromAxisAngle(right, ay)), centre = pieceCentre(p);
    p.mesh.quaternion.premultiply(q); p.mesh.position.sub(centre).applyQuaternion(q).add(centre);
    p.solidVersion = (p.solidVersion || 0) + 1; solidMoved(p);
  }
  // Shift + mouse: the held solid sits in a ball drawn round it on screen; the spot of the ball under the cursor
  // stays under the cursor, so the piece rolls the way you drag (near the ring's edge it spins like a wheel)
  function turnBall(p) {
    const c = pieceCentre(p), r = new THREE.Box3().setFromObject(p.mesh).getSize(new THREE.Vector3()).length() / 2, rect = canvas.getBoundingClientRect();
    const a = c.clone().project(camera), side = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), b = c.clone().addScaledVector(side, r).project(camera);
    const cx = (a.x + 1) / 2 * rect.width, cy = (1 - a.y) / 2 * rect.height, R = Math.max(70, Math.min(0.42 * Math.min(rect.width, rect.height), Math.abs(b.x - a.x) / 2 * rect.width));
    return { cx, cy, R };
  }
  function ballPoint(b, m) {
    let x = (m.x - b.cx) / b.R, y = -(m.y - b.cy) / b.R; const d = x * x + y * y;
    if (d > 1) { const l = Math.sqrt(d); return new THREE.Vector3(x / l, y / l, 0); }
    return new THREE.Vector3(x, y, Math.sqrt(1 - d));
  }
  function rollBall(p, from, to) {
    const b = turnBall(p), v0 = ballPoint(b, from), v1 = ballPoint(b, to); if (v0.distanceTo(v1) < 1e-6) return;
    const qc = new THREE.Quaternion().setFromUnitVectors(v0, v1), cq = camera.quaternion.clone();
    if (BREAK_ROLL) qc.invert();
    const q = cq.clone().multiply(qc).multiply(cq.clone().invert()), centre = pieceCentre(p);
    p.mesh.quaternion.premultiply(q); p.mesh.position.sub(centre).applyQuaternion(q).add(centre);
    p.solidVersion = (p.solidVersion || 0) + 1; solidMoved(p); showTurnRing(p);
  }
  function showTurnRing(p) { const b = turnBall(p), el = $("turnRing"); el.style.left = b.cx + "px"; el.style.top = b.cy + "px"; el.style.width = el.style.height = 2 * b.R + "px"; el.hidden = false; }
  function hideTurnRing() { $("turnRing").hidden = true; }
  function pieceCentre(p) { p.mesh.updateMatrixWorld(); const b = new THREE.Box3().setFromObject(p.mesh); return b.getCenter(new THREE.Vector3()); }

  function pickUp(hit, e) {
    const p = hit.piece;
    if (p.role === "body") { toast("That is the body. Pick up a garment or a prop.", 2500); return false; }
    pushUndo("Pick up " + p.name);
    p.aside = false;
    select(p);
    if (p.role === "cloth") {
      setLive(p); const c = ensureCloth(p), F = S.noAutoFit ? null : stackLayers();
      // a piece that starts well inside the body (a garment from a smaller figure) comes straight out first, or the
      // pull of the hand and the skin pushing it every which way fold it into a ball
      // A piece that is only touching in a few places (a hem over a boot) has just those spots set outside, by the
      // nearest way out: the rest is not touched, so a fitted skirt keeps its shape and does not balloon out
      const nIn = F ? netInside(c, F) : 0;
      if (nIn > 0.02 * c.n && (nIn > 0.25 * c.n || S.oldPickFit)) { c.fitOut(F, { maxDist: 0.3 * S.unit, smooth: 4 }); writeMesh(p); toast("Brought " + p.name + " out of the body first.", 2500); }
      else if (nIn > 0) { F.pushOut(c.x, c.opts.gap, c.pin); c.prev.set(c.x); c.v.fill(0); writeMesh(p); }
      // the hems remember the shape the piece has as you take hold of it, and ease back to it when let go
      if (!S.noHemMemory) c.hemFromCurrent();
      c.grab(hit.point.x, hit.point.y, hit.point.z, handR()); }
    S.hold = { kind: "grab", piece: p, dist: hit.dist, startHit: hit.point.clone(), startPos: p.mesh.position.clone(), downAt: { x: e.clientX, y: e.clientY }, moved: false, locked: false };
    showHolding();
    return true;
  }
  // Settle (a solid: boots, a knife, a buckle): the piece is moved, turned a little and evenly sized a little (never bent)
  // so it rests on what is under it (the body, the floor, the worn pieces in the layers below) just clear of it: nothing
  // pokes in, and the parts near the skin close in on it. Each round solves the best small move, turn and size for
  // every sampled point at once (least squares on the distance along the surface's facing).
  function settleSolid(p) {
    if (!p || p.role !== "solid") return null; ensureLayers();
    // first lifted straight out of the layers it sinks into (the way they face), so it never goes on through an open
    // layer to the skin inside it; then the fine fit
    const lifted = S.noSettleLift ? 0 : seatOnLayers(p);
    const u = S.unit, parts = [], body = S.pieces.find(q => q.role === "body"); if (body) parts.push(bodySurf(body));
    const linked = new Set([p]); for (const q of S.pieces) if ((q.attach || []).some(a => a.to === p.id) || (p.attach || []).some(a => a.to === q.id)) linked.add(q);
    for (const q of S.pieces) {
      if (linked.has(q) || q.role === "hidden" || q.role === "body" || q.aside || !(q.layer < p.layer)) continue;
      const ver = q.mesh.geometry.attributes.position.version + ":" + (q.solidVersion || 0);
      if (!q.surf || q.surfFor !== ver) { const P = new Float32Array(worldPositions(q)), T = trisOf(q), pr = T.length / 3 > 4000 ? D.buildProxy(P, T, 3000) : { P, tris: T }; q.surf = { P: pr.P, T: facingOut(pr.P, pr.tris) }; q.surfFor = ver; }
      parts.push(q.surf);
    }
    parts.push(floorPart());
    const col = new D.Collider(0.015 * u, 0.008 * u).build(parts), P0 = worldPositions(p), st = Math.max(1, Math.floor(P0.length / 3 / 2500)) * 3;
    const X = []; for (let i = 0; i < P0.length; i += st) X.push(P0[i], P0[i + 1], P0[i + 2]); const n = X.length / 3;
    let cx = 0, cy = 0, cz = 0; for (let i = 0; i < n; i++) { cx += X[i * 3]; cy += X[i * 3 + 1]; cz += X[i * 3 + 2]; } cx /= n; cy /= n; cz /= n;
    const gap = (S.settleGapMm === undefined ? 2.5 : S.settleGapMm) / 1000 * u, reach = 0.012 * u, R = 0.05 * u, c8 = [0, 0, 0, 0, 0, 0, 0, 0];
    // the whole change so far: x' = C + t + s * Rot * (x - C)
    const Rm = new THREE.Matrix4(), q = new THREE.Quaternion(), t = new THREE.Vector3(); let sc = 1;
    const v = new THREE.Vector3(), cur = new Float64Array(n * 3);
    const place = () => { Rm.makeRotationFromQuaternion(q); for (let i = 0; i < n; i++) { v.set(X[i * 3] - cx, X[i * 3 + 1] - cy, X[i * 3 + 2] - cz).applyMatrix4(Rm).multiplyScalar(sc); cur[i * 3] = cx + t.x + v.x; cur[i * 3 + 1] = cy + t.y + v.y; cur[i * 3 + 2] = cz + t.z + v.z; } };
    const measure = () => { let inside = 0, near = 0, deep = 0, sum = 0; for (let i = 0; i < n; i++) { const sd = col.signed(cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2], R, c8); if (sd === null) continue; if (sd < 0.5 * gap) { inside++; deep = Math.max(deep, gap - sd); sum += gap - sd; } else if (sd < gap + reach) near++; } return { inside, near, deep, sum }; };
    place(); const before = measure(); if (!before.inside && !before.near) return { before, after: before, far: !lifted, lifted, moveMm: (lifted || 0) / u * 1000, turnDeg: 0, size: 1 };
    for (let it = 0; it < 150; it++) {
      place(); const A = new Float64Array(49), b = new Float64Array(7); let worst = 0;
      const ccx = cx + t.x, ccy = cy + t.y, ccz = cz + t.z;
      for (let i = 0; i < n; i++) {
        const px = cur[i * 3], py = cur[i * 3 + 1], pz = cur[i * 3 + 2], sd = col.signed(px, py, pz, R, c8); if (sd === null) continue;
        let r, w; if (sd < gap) { r = gap - sd; w = 1; worst = Math.max(worst, r); } else if (sd < gap + reach && !S.noSettleHug) { r = gap - sd; w = 0.08; } else continue;
        const tr = c8[7], nx = col.N[tr * 3], ny = col.N[tr * 3 + 1], nz = col.N[tr * 3 + 2], qx = px - ccx, qy = py - ccy, qz = pz - ccz;
        // d = t + w x q + k q ; n.d = r
        const J = [nx, ny, nz, qy * nz - qz * ny, qz * nx - qx * nz, qx * ny - qy * nx, nx * qx + ny * qy + nz * qz];
        for (let a = 0; a < 7; a++) { b[a] += w * J[a] * r; for (let c = 0; c < 7; c++) A[a * 7 + c] += w * J[a] * J[c]; }
      }
      const lam = [1, 1, 1, 4, 4, 4, 400]; let tr0 = 0; for (let a = 0; a < 7; a++) tr0 += A[a * 8]; for (let a = 0; a < 7; a++) A[a * 8] += 1e-3 * tr0 / 7 * lam[a] + 1e-12;
      // solve A x = b (Gauss)
      const M = Array.from({ length: 7 }, (_, a) => [...A.slice(a * 7, a * 7 + 7), b[a]]);
      for (let a = 0; a < 7; a++) { let pv = a; for (let r2 = a + 1; r2 < 7; r2++) if (Math.abs(M[r2][a]) > Math.abs(M[pv][a])) pv = r2; [M[a], M[pv]] = [M[pv], M[a]]; const d = M[a][a] || 1e-30; for (let c = a; c < 8; c++) M[a][c] /= d; for (let r2 = 0; r2 < 7; r2++) if (r2 !== a) { const f = M[r2][a]; for (let c = a; c < 8; c++) M[r2][c] -= f * M[a][c]; } }
      const x = M.map(row => row[7]);
      // small steps: at most 4 mm, 2 degrees and 0.5% a round
      const tl = Math.hypot(x[0], x[1], x[2]), tk = Math.min(1, 0.004 * u / (tl || 1)); t.x += x[0] * tk; t.y += x[1] * tk; t.z += x[2] * tk;
      const maxT = 0.03 * u; if (t.length() > maxT) t.setLength(maxT);   // a settle is a nudge: at most 3 cm in all
      const wl = Math.hypot(x[3], x[4], x[5]); if (wl > 1e-9 && !S.noSettleTurn && 2 * Math.acos(Math.min(1, Math.abs(q.w))) < 0.26) { const ang = Math.min(wl, 0.035); q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x[3] / wl, x[4] / wl, x[5] / wl), ang)); }
      if (!S.noSettleTurn) sc = Math.min(1.03, Math.max(0.97, sc * (1 + Math.max(-0.005, Math.min(0.005, x[6])))));
      if (worst < 0.0003 * u && it > 10) break;
    }
    // never turned more than 15 degrees in all
    const ang = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
    place(); const after = measure();
    // no better (a ring smaller than the limb it is on cannot come clear without bending): left where it was
    if (!S.noSettleKeep && after.sum > 0.8 * before.sum && before.sum > 0) return { before, after, lifted, noGain: true, moveMm: (lifted || 0) / u * 1000, turnDeg: 0, size: 1 };
    // onto the piece: world' = Tc * T(t) * S(sc) * Rot * Tc^-1 * world
    const C = new THREE.Vector3(cx, cy, cz), Mw = new THREE.Matrix4().makeTranslation(-cx, -cy, -cz);
    Mw.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).premultiply(new THREE.Matrix4().makeScale(sc, sc, sc)).premultiply(new THREE.Matrix4().makeTranslation(cx + t.x, cy + t.y, cz + t.z));
    p.mesh.updateMatrixWorld(); const W = p.mesh.matrixWorld.clone().premultiply(Mw), par = p.mesh.parent ? p.mesh.parent.matrixWorld.clone().invert() : new THREE.Matrix4(); W.premultiply(par);
    W.decompose(p.mesh.position, p.mesh.quaternion, p.mesh.scale); const sm = (p.mesh.scale.x + p.mesh.scale.y + p.mesh.scale.z) / 3; p.mesh.scale.setScalar(sm);
    p.mesh.updateMatrixWorld(); p.solidVersion = (p.solidVersion || 0) + 1; solidMoved(p); S.colDirty = true; void C;
    return { before, after, lifted, moveMm: (t.length() + (lifted || 0)) / u * 1000, turnDeg: ang * 180 / Math.PI, size: sc };
  }
  function netInside(c, F) { const s = [0, 0, 0, 0]; let k = 0; for (let i = 0; i < c.n; i++) if (F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s) && s[0] < 0) k++; return k; }
  // a solid put down sits on the pieces in the layers under it (and the body): it is lifted the least way that takes it out
  // of them, so a strap laid over a fur collar rests on the fur instead of sinking in. Pieces in layers over it are left alone
  function seatOnLayers(p) {
    if (S.noSolidSeat || !p || p.role !== "solid") return 0;
    ensureLayers(); const u = S.unit, parts = [], body = S.pieces.find(q => q.role === "body");
    if (body) parts.push(bodySurf(body));
    const linked = new Set([p]); for (const q of S.pieces) if ((q.attach || []).some(a => a.to === p.id) || (p.attach || []).some(a => a.to === q.id)) linked.add(q);
    for (const q of S.pieces) {
      if (linked.has(q) || q.role === "hidden" || q.role === "body" || !(q.layer < p.layer)) continue;
      const ver = q.mesh.geometry.attributes.position.version + ":" + (q.solidVersion || 0);
      if (!q.surf || q.surfFor !== ver) { const P = new Float32Array(worldPositions(q)), T = trisOf(q), pr = T.length / 3 > 4000 ? D.buildProxy(P, T, 3000) : { P, tris: T }; q.surf = { P: pr.P, T: facingOut(pr.P, pr.tris) }; q.surfFor = ver; }
      parts.push(q.surf);
    }
    if (parts.length < 2) return 0;
    // lifted one way only: the mean facing of the surfaces it sinks into (an open layer such as a fur collar has no inside
    // to push out of, so a nearest-surface push can send it the wrong way, through the layer)
    const col = new D.Collider(0.015 * u, 0.008 * u).build(parts), P = worldPositions(p), gap = 0.002 * u, R = 0.1 * u, c = [0, 0, 0, 0, 0, 0, 0, 0], st = Math.max(1, Math.floor(P.length / 3 / 3000)) * 3;
    const dir = [0, 0, 0]; for (let i = 0; i < P.length; i += st) { const sd = col.signed(P[i], P[i + 1], P[i + 2], R, c); if (sd === null || sd >= gap) continue; const t = c[7], w = gap - sd; dir[0] += col.N[t * 3] * w; dir[1] += col.N[t * 3 + 1] * w; dir[2] += col.N[t * 3 + 2] * w; }
    const dl = Math.hypot(dir[0], dir[1], dir[2]); if (dl < 1e-12) { S.lastSeat = 0; return 0; } dir[0] /= dl; dir[1] /= dl; dir[2] /= dl;
    let lift = 0;
    for (let it = 0; it < 12; it++) {
      let need = 0;
      for (let i = 0; i < P.length; i += st) {
        const sd = col.signed(P[i] + dir[0] * lift, P[i + 1] + dir[1] * lift, P[i + 2] + dir[2] * lift, R, c); if (sd === null || sd >= gap) continue;
        const t = c[7], f = col.N[t * 3] * dir[0] + col.N[t * 3 + 1] * dir[1] + col.N[t * 3 + 2] * dir[2]; if (f < 0.3) continue;   // a surface facing away is not one it rests on
        need = Math.max(need, (gap - sd) / f);
      }
      if (need < 1e-5) break; lift += need;
    }
    const m = [dir[0] * lift, dir[1] * lift, dir[2] * lift], d = lift; S.lastSeat = d;
    if (d < 1e-6 || d > 0.1 * u) return 0;   // already resting, or so deep it would jump: left where it was put
    p.mesh.position.x += m[0]; p.mesh.position.y += m[1]; p.mesh.position.z += m[2]; p.solidVersion = (p.solidVersion || 0) + 1; carryAttached(p);
    return d;
  }
  function putDown() {
    hideTurnRing();
    const h = S.hold; if (!h) return;
    if (h.kind === "grab" && h.piece.cloth && h.piece.role === "cloth") {
      const c = h.piece.cloth; c.release();
      // cloth carried through the body and let go there comes straight out (as Out of the body does), not over many frames
      const F = c.opts.pullThrough && !S.noPullOut ? bodyField() : null;
      if (F && F.insideCount(c.x, 0.002 * S.unit) > 0) { c.fitOut(F, { maxDist: 0.3 * S.unit, smooth: 2 }); c.prev.set(c.x); c.v.fill(0); writeMesh(h.piece); }
    }
    if (h.kind === "grab" && h.piece && h.piece.role === "solid") { const d = seatOnLayers(h.piece); if (d) toast(h.piece.name + " rests on the layers under it (lifted " + (d / S.unit * 100).toFixed(1) + " cm).", 2000); }
    if (h.piece && h.piece.role === "solid") S.colDirty = true;
    S.hold = null; showHolding(); markDirty();
  }
  function showHolding() {
    const h = S.hold, el = $("holding");
    if (!h || h.kind !== "grab") { el.hidden = true; return; }
    el.textContent = "Holding " + h.piece.name + (h.locked ? " · click to put it down" : "") + " · wheel: nearer or farther" + (h.piece.role === "solid" ? " · Q E: turn · hold Shift and move the mouse: turn any way" : "") + (h.at && !h.moved && layersAt(h.at) > 1 ? " · Tab: the layer behind" : "");
    el.hidden = false;
  }

  /* ---------- pointer ---------- */
  const pointers = new Map(); let drag = null, spaceDown = false, pinNotes = null;
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  canvas.addEventListener("pointerdown", e => {
    if (!S.pieces.length) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    lastCursor = cssXY(e);
    if (e.pointerType === "touch" && pointers.size === 2) { drag = { kind: "two" }; return; }
    if (e.button === 1 || (e.button === 2 && e.shiftKey)) { drag = { kind: "pan" }; e.preventDefault(); return; }
    if (e.button === 2 || (e.button === 0 && (spaceDown || S.tool === "turn"))) { drag = { kind: "rotate" }; return; }
    if (e.button !== 0) return;
    // a click while something is stuck to the cursor puts it down
    if (S.hold && S.hold.kind === "grab" && S.hold.locked) { putDown(); drag = { kind: "none" }; return; }
    // Pin notes: while "Pin a note" is on, a plain click drops a numbered note pin instead of starting the tool
    // (a finger drops its pin when it lifts, so a second finger still turns and zooms as always)
    // Show me the joints: a plain click marks the next joint (a finger marks it when it lifts)
    if (S.jointClick) { drag = e.pointerType === "touch" ? { kind: "jointtap", x: e.clientX, y: e.clientY } : (jointClickAt(e.clientX, e.clientY), { kind: "none" }); return; }
    // the pose check shows a posed copy and changes nothing, so there a left drag only turns the view
    if (poseView) { drag = { kind: "rotate" }; return; }
    if (pinNotes && !S.noPinNotes && pinNotes.active()) { drag = e.pointerType === "touch" ? { kind: "pintap", x: e.clientX, y: e.clientY } : pinNotes.tryDrop(e.clientX, e.clientY) && { kind: "none" }; return; }
    const p = cssXY(e);
    if (S.tool === "grab") {
      const hit = hitAt(p); if (!hit) { drag = { kind: "none" }; return; }
      if (pickUp(hit, e)) { drag = { kind: "hold" }; S.hold.at = Object.assign(p, { cx: e.clientX, cy: e.clientY }); S.hold.layer = 0; } else drag = { kind: "none" };
      return;
    }
    if (S.tool === "pin") {
      const hit = hitAt(p, q => q.role === "cloth" || q.role === "solid"); if (!hit) { drag = { kind: "none" }; return; }
      pinAt(hit, e.shiftKey, e.altKey && !e.shiftKey); drag = { kind: "none" }; return;
    }
    if (S.tool === "tighten") {
      const hit = hitAt(p, q => q.role === "cloth"); if (!hit) { drag = { kind: "none" }; return; }
      pushUndo((e.shiftKey ? "Loosen " : "Tighten ") + hit.piece.name);
      select(hit.piece); setLive(hit.piece);
      S.hold = { kind: "tighten", piece: hit.piece, point: hit.point, shift: e.shiftKey };
      drag = { kind: "hold" }; return;
    }
    if (S.tool === "patch") {
      // the patch brush: the edge points the hand passes over are gathered, and joined when the button comes up
      const hit = hitAt(p, q => q.role === "cloth" || q.role === "solid");
      // the piece picked in the list is the one patched (the hand may be over a belt or the body in the gap); with
      // nothing picked, the piece under the hand
      const piece = S.sel && S.sel.role !== "body" && S.sel.role !== "hidden" ? S.sel : hit ? hit.piece : null;
      if (!piece) { toast("Brush across a gap in a garment. Pick the garment first if the hand is over the gap.", 2500); drag = { kind: "none" }; return; }
      select(piece); const found = patchView && patchView.piece === piece ? patchView.found : HealCore.findLoops(piece.base, piece.mesh.geometry.index.array);
      // Shift + drag draws a sewing line on the cloth itself (edge or not): one line each side of a gap, then cloth is sewn between them
      if (e.shiftKey && !S.noSew) { if (S.sewFirst && S.sewFirst.piece !== piece) clearSew(); S.hold = { kind: "sew", piece, found, ids: [], line: null }; sewPick(p); drag = { kind: "hold" }; return; }
      S.hold = { kind: "patch", piece, found, picked: new Set(), surf: new Set() }; if (!patchView || patchView.piece !== piece) showPatchView(piece, found);
      patchPick(p); drag = { kind: "hold" }; return;
    }
    if (S.tool === "shape") {
      const hit = pieceHit(p); if (!hit) { drag = { kind: "none" }; return; }
      select(hit.piece); drag = startShape(hit) ? { kind: "hold" } : { kind: "none" }; return;
    }
    if (S.tool === "smooth") {
      const hit = pieceHit(p); if (!hit) { drag = { kind: "none" }; return; }
      select(hit.piece); drag = startSmooth(hit) ? { kind: "hold" } : { kind: "none" }; return;
    }
    if (S.tool === "fill") {
      const hit = hitAt(p, q => q.role !== "hidden"); if (!hit) { drag = { kind: "none" }; return; }
      if (e.altKey) { const ph = pieceHit(p); if (ph && isGarment(ph.piece)) { S.cloneSrc = { piece: ph.piece, at: ph.at, world: [ph.point.x, ph.point.y, ph.point.z] }; select(ph.piece); toast("Copying cloth and folds from here.", 1500); } drag = { kind: "none" }; return; }
      drag = startFill(hit, e.shiftKey) ? { kind: "hold" } : { kind: "none" }; return;
    }
    if (S.tool === "clone") {
      const hit = pieceHit(p); if (!hit || S.noClone) { drag = { kind: "none" }; return; }
      if (e.altKey) { S.cloneSrc = { piece: hit.piece, at: hit.at, world: [hit.point.x, hit.point.y, hit.point.z] }; select(hit.piece); toast("Copying from here. Now drag over the spot to cover.", 2000); drag = { kind: "none" }; return; }
      select(hit.piece); drag = startClone(hit) ? { kind: "hold" } : { kind: "none" }; return;
    }
    if (S.tool === "move") {
      const hit = hitAt(p, q => q.role === "cloth" || q.role === "solid"); if (!hit) { drag = { kind: "none" }; return; }
      pushUndo("Move " + hit.piece.name); select(hit.piece);
      if (hit.piece.role === "cloth") ensureCloth(hit.piece);
      S.hold = { kind: "move", piece: hit.piece, dist: hit.dist, last: hit.point.clone(), turn: e.shiftKey, cx: p.x, cy: p.y };
      drag = { kind: "hold" }; return;
    }
  });
  canvas.addEventListener("pointermove", e => {
    const prev = pointers.get(e.pointerId), cur = { x: e.clientX, y: e.clientY };
    lastCursor = cssXY(e);
    if (drag && drag.kind === "two" && prev && pointers.size >= 2) {
      const pts = [...pointers.values()], other = pts.find(q => q !== prev);
      const m0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 }, m1 = { x: (cur.x + other.x) / 2, y: (cur.y + other.y) / 2 };
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(cur.x - other.x, cur.y - other.y);
      panBy(m1.x - m0.x, m1.y - m0.y); if (d0 > 10 && d1 > 10) { const r = canvas.getBoundingClientRect(); zoomAt(m1.x - r.left, m1.y - r.top, d0 / d1); }
      pointers.set(e.pointerId, cur); return;
    }
    if (prev) pointers.set(e.pointerId, cur);
    if (drag && prev) {
      const dx = cur.x - prev.x, dy = cur.y - prev.y;
      if (drag.kind === "rotate") rotateBy(dx, dy);
      else if (drag.kind === "pan") panBy(dx, dy);
    }
    if (S.hold) {
      S.shiftDown = e.shiftKey;
      if (S.hold.kind === "grab" && S.hold.downAt && Math.hypot(e.clientX - S.hold.downAt.x, e.clientY - S.hold.downAt.y) > 6) S.hold.moved = true;
      followCursor();
    }
    showCursor(e);
  });
  function pointerEnd(e) {
    pointers.delete(e.pointerId);
    if (drag && drag.kind === "jointtap") { if (pointers.size === 0) jointClickAt(drag.x, drag.y); drag = null; return; }
    if (drag && drag.kind === "pintap") { if (pinNotes && pointers.size === 0) pinNotes.tryDrop(drag.x, drag.y); drag = null; return; }
    const h = S.hold;
    if (drag && drag.kind === "hold" && h) {
      if (h.kind === "grab") {
        // a quick click (no drag) keeps it stuck to the cursor; a drag puts it down where the button comes up
        if (h.moved) putDown(); else { h.locked = true; h.downAt = null; showHolding(); }
      } else if (h.kind === "clone") { S.hold = null; finishClone(h);
      } else if (h.kind === "fill") { S.hold = null; finishFill(h);
      } else if (h.kind === "smooth") { S.hold = null; finishSmooth(h);
      } else if (h.kind === "shape") { S.hold = null; finishShape(h);
      } else if (h.kind === "sew") { S.hold = null; finishSew(h);
      } else if (h.kind === "patch") { S.hold = null; patchApply(h); showPatchView(h.piece); }
      else { if (h.kind === "move" && h.piece.role === "cloth" && h.piece !== S.live) S.colDirty = true; S.hold = null; markDirty(); }
    }
    drag = null;
  }
  canvas.addEventListener("pointerup", pointerEnd);
  canvas.addEventListener("pointercancel", e => { pointers.delete(e.pointerId); drag = null; });
  canvas.addEventListener("pointerleave", () => { $("cursor").hidden = true; });
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    const f = Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.05 : 0.0015))));
    if (S.hold && S.hold.kind === "grab") { S.hold.dist = Math.max(0.05 * S.unit, S.hold.dist * (1 + (f - 1) * 0.5)); lastCursor = cssXY(e); followCursor(); return; }
    const r = canvas.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, f);
  }, { passive: false });
  let cursorAt = 0;
  function showCursor(e) {
    const cur = $("cursor");
    if (e.pointerType === "touch" || S.tool === "turn" || S.tool === "move" || (S.hold && S.hold.kind === "grab") || spaceDown || (drag && drag.kind !== "hold")) { cur.hidden = true; return; }
    const now = performance.now(); if (now - cursorAt < 30) return; cursorAt = now;
    const p = cssXY(e), hit = hitAt(p, q => q.role === "cloth" || ((S.tool === "grab" || S.tool === "patch" || S.tool === "clone" || S.tool === "smooth" || S.tool === "shape" || S.tool === "fill") && q.role === "solid") || ((S.tool === "patch" || S.tool === "fill") && q.role === "body"));
    if (!hit) { cur.hidden = true; return; }
    // the hand's size on screen at that depth
    const fpx = (p.h / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), d = 2 * handR() * fpx / hit.dist;
    cur.style.width = cur.style.height = Math.max(6, d).toFixed(1) + "px"; cur.style.left = p.x + "px"; cur.style.top = p.y + "px"; cur.hidden = false;
  }

  /* ---------- pins ---------- */
  function pinAt(hit, unpin, tight) {
    const p = hit.piece;
    if (tight) return pinTight(hit);
    const c = ensureCloth(p);
    // pinning never starts the piece moving: it stays exactly where it lies. A piece still set to Solid can be pinned
    // too (a strap laid on a bag while it holds its shape): the pins and stitches take hold when it becomes Cloth
    pushUndo((unpin ? "Unpin " : "Pin ") + p.name); select(p); if (S.oldPinLive) setLive(p);
    const asSolid = p.role === "solid"; p.mesh.updateMatrixWorld();
    const toLocal = asSolid ? p.mesh.matrixWorld.clone().invert() : null, toWorld = asSolid ? p.mesh.matrixWorld : null;
    const lp = asSolid ? hit.point.clone().applyMatrix4(toLocal) : hit.point;
    let ids = c.near(lp.x, lp.y, lp.z, (unpin ? handR() : handR() * 0.5) / (asSolid ? p.mesh.scale.x : 1));
    if (!ids.length) { const i = c.nearestPoint(lp.x, lp.y, lp.z); if (i >= 0) ids = [i]; }
    for (const i of ids) c.pin[i] = unpin ? 0 : 1;
    // stitching: a pin over a solid ties those points to the solid, so they follow it when it moves or turns
    if (p.stitch) p.stitch = p.stitch.filter(s => !ids.includes(s.i));
    const sol = unpin || S.noStitch ? null : solidNear(hit.point, p);
    if (unpin && asSolid && !S.noAttach) { p.attach = null; for (const q of S.pieces) if (q.attach) q.attach = q.attach.filter(a => a.to !== p.id); }
    let attached = false;
    if (sol && asSolid && !S.noAttach) { // a solid over a solid: the two are attached and move as one
      sol.mesh.updateMatrixWorld(); const rel = sol.mesh.matrixWorld.clone().invert().multiply(p.mesh.matrixWorld);
      p.attach = (p.attach || []).filter(a => a.to !== sol.id); if (sol.attach) sol.attach = sol.attach.filter(a => a.to !== p.id);
      p.attach.push({ to: sol.id, rel: rel.toArray() }); attached = true;
    }
    if (sol) {
      sol.mesh.updateMatrixWorld(); const inv = sol.mesh.matrixWorld.clone().invert(), v = new THREE.Vector3();
      p.stitch = p.stitch || [];
      for (const i of ids) { v.set(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]); if (toWorld) v.applyMatrix4(toWorld); v.applyMatrix4(inv); p.stitch.push({ i, to: sol.id, l: [v.x, v.y, v.z] }); }
    }
    updateNet(); markDirty();
    toast(unpin ? "Took " + ids.length + " pins away" + (asSolid && !S.noAttach ? " and let go of what " + p.name + " was attached to." : ".") : attached ? "Attached " + p.name + " to " + sol.name + ". They move together now (Shift-click with Pin to let go)." : sol ? "Stitched " + ids.length + " points to " + sol.name + ". They follow it when it moves" + (asSolid ? ", once this is Cloth." : ".") : "Pinned " + ids.length + " points. They stay put" + (asSolid ? " once it is Cloth." : "."), 2200);
  }

  // pin tight (Alt-click with Pin): the cloth under the whole hand is pressed down onto the skin (at the piece's gap
  // from it) and pinned there
  function pinTight(hit) {
    const p = hit.piece, F = bodyField();
    if (p.role !== "cloth") { toast("Pin tight works on cloth: set " + p.name + " to Cloth first.", 2500); return; }
    if (!F) { toast("There is no body to pin it to.", 2500); return; }
    pushUndo("Pin tight " + p.name); select(p);
    const c = ensureCloth(p), gap = c.opts.gap, s = [0, 0, 0, 0];
    let ids = c.near(hit.point.x, hit.point.y, hit.point.z, handR());
    if (!ids.length) { const i = c.nearestPoint(hit.point.x, hit.point.y, hit.point.z); if (i >= 0) ids = [i]; }
    let moved = 0;
    for (const i of ids) {
      let ok = false;
      for (let it = 0; it < 3 && !S.noPinTight; it++) {     // the skin's distance field is a grid: a few steps land it exactly
        if (!F.sample(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2], s) || s[0] > 0.15 * S.unit) break;
        const d = s[0] - gap; for (let k = 0; k < 3; k++) { c.x[i * 3 + k] -= s[1 + k] * d; c.prev[i * 3 + k] = c.x[i * 3 + k]; } ok = true;
      }
      if (ok) moved++;
      c.pin[i] = 1;
    }
    if (p.stitch) p.stitch = p.stitch.filter(st => !ids.includes(st.i));
    writeMesh(p); updateNet(); wake(); markDirty();
    toast("Pinned " + ids.length + " points tight to the body" + (moved < ids.length ? " (" + (ids.length - moved) + " were too far from it and stay where they are)" : "") + ". Shift-click with Pin lets go.", 2500);
  }
  // the solid whose surface is within 2.5 cm of a spot (the nearest), or null
  function solidNear(pt, not) {
    let best = null, bd = 0.025 * S.unit; const v = new THREE.Vector3();
    for (const q of S.pieces) {
      if (q.role !== "solid" || !q.mesh.visible || q === not) continue;
      q.mesh.updateMatrixWorld(); const bb = new THREE.Box3().setFromObject(q.mesh);
      if (bb.distanceToPoint(pt) > bd) continue;
      const P = q.mesh.geometry.attributes.position.array, M = q.mesh.matrixWorld;
      for (let i = 0; i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(M); const d = v.distanceTo(pt); if (d < bd) { bd = d; best = q; } }
    }
    return best;
  }
  // stitched points go where their solid now is; a stitched piece that is left behind wakes up and drapes after it
  function followStitches() {
    for (const p of S.pieces) {
      if (!p.cloth || !p.stitch || !p.stitch.length || p.role !== "cloth") continue;
      const c = p.cloth, v = new THREE.Vector3(); let moved = false;
      for (const st of p.stitch) {
        const q = S.pieces.find(q => q.id === st.to); if (!q || q.role !== "solid" || st.i >= c.n) continue;
        q.mesh.updateMatrixWorld(); v.fromArray(st.l).applyMatrix4(q.mesh.matrixWorld); const k = st.i * 3;
        if (Math.abs(c.x[k] - v.x) + Math.abs(c.x[k + 1] - v.y) + Math.abs(c.x[k + 2] - v.z) > 1e-6 * S.unit) {
          c.x[k] = v.x; c.x[k + 1] = v.y; c.x[k + 2] = v.z; c.prev[k] = v.x; c.prev[k + 1] = v.y; c.prev[k + 2] = v.z; c.pin[st.i] = 1; moved = true;
        }
      }
      if (moved) { if (S.live !== p && !(S.hold && S.hold.piece === p)) { if (!S.hold || S.hold.piece.role === "solid") setLive(p); else writeMesh(p); } wake(); }
    }
  }

  /* ---------- keys ---------- */
  const MOVE_KEYS = { KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", Equal: "+", NumpadAdd: "+", Minus: "-", NumpadSubtract: "-" };
  const GRAV_KEYS = { "1": "down", "2": "hug", "3": "out", "4": "left", "5": "right", "6": "toward", "7": "away", "8": "up", "0": "off" };
  const held = new Set(); let moving = false, lastMoveT = 0;
  document.addEventListener("keydown", e => {
    const t = e.target;
    if (t && (t.tagName === "INPUT" && t.type !== "checkbox" && t.type !== "range" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "Z")) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && (k === "y" || k === "Y")) { e.preventDefault(); redo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === "Escape" && (S.jointClick || poseView)) { if (S.jointClick) { S.jointClick = null; setPoseStatus(); toast("Stopped marking joints.", 1500); } else { closePose(); setPoseStatus(); } return; }
    if (poseView && !/^(Arrow|Page|Home|End|Shift|Control|Alt|Meta)/.test(k) && k !== " ") closePose();
    if (k === "Escape") { if (S.sewFirst) { clearSew(); toast("Sewing line cleared.", 1500); return; } if (S.hold) { putDown(); return; } closeMenu(); $("guide").hidden = true; return; }
    if (k === " ") { spaceDown = true; $("cursor").hidden = true; if (t === canvas || t === document.body) e.preventDefault(); return; }
    if (GRAV_KEYS[k] !== undefined) { setGravity(GRAV_KEYS[k]); toast("Gravity: " + GRAV_NAMES[S.grav], 1200); return; }
    if (k === "Tab" && S.hold && S.hold.kind === "grab" && S.hold.at && !S.hold.moved) {
      e.preventDefault();
      const at = S.hold.at, depth = (S.hold.layer || 0) + 1, prevPiece = S.hold.piece;
      putDown(); { const s0 = S.undo.pop(); if (s0) restoreSnap(s0); updateUndoUI(); } // as if that pick-up never happened
      const hit = hitAt(at, null, depth);
      if (hit && hit.piece !== prevPiece && pickUp(hit, { clientX: at.cx, clientY: at.cy })) { S.hold.locked = true; S.hold.downAt = null; S.hold.layer = depth; S.hold.at = at; showHolding(); toast("Now holding " + hit.piece.name + ". Tab again goes deeper.", 2000); }
      else toast("Nothing else under the cursor there.", 1800);
      return;
    }
    if ((k === "q" || k === "e" || k === "Q" || k === "E") && S.hold && S.hold.kind === "grab" && S.hold.piece.role === "solid") {
      const s = (k.toLowerCase() === "q" ? 1 : -1) * 0.12; if (e.shiftKey) turnPiece(S.hold.piece, 0, s); else turnPiece(S.hold.piece, s, 0);
      S.hold.startPos.copy(S.hold.piece.mesh.position).sub(pointAlongRay(lastCursor, S.hold.dist).sub(S.hold.startHit)); return;
    }
    if (MOVE_KEYS[e.code]) { held.add(MOVE_KEYS[e.code]); startMoving(); e.preventDefault(); return; }
    if (k === "H" && e.shiftKey && !S.hold) { getDressed(); return; }
    if ((k === "h" || k === "H") && !S.hold) { const hit = lastCursor ? hitAt(lastCursor) : null, p = hit && hit.piece.role !== "body" ? hit.piece : S.sel; if (!putOn(p)) toast("Point at a piece (or pick one in the list) and press H to put it on.", 2500); return; }
    if (k === "r" || k === "R") { setView("reset"); return; }
    if (k === "x" || k === "X") { setPaused(!S.paused); return; }
    const tools = { g: "grab", n: "pin", t: "tighten", m: "move", p: "patch", k: "clone", o: "smooth", j: "shape", f: "fill" };
    if (tools[k.toLowerCase()]) { setTool(tools[k.toLowerCase()]); return; }
    if (k === "[" || k === "]") { setHand(k === "]" ? S.handCm * 1.25 : S.handCm / 1.25); return; }
  });
  window.addEventListener("keydown", e => { S.altDown = e.altKey; S.shiftDown = e.shiftKey; }, true);
  window.addEventListener("keyup", e => { S.altDown = e.altKey; S.shiftDown = e.shiftKey; if (!e.shiftKey && S.hold) { S.hold.turnAt = null; hideTurnRing(); } if (e.key === "Alt") e.preventDefault(); }, true);
  document.addEventListener("keyup", e => { if (e.key === " ") spaceDown = false; if (MOVE_KEYS[e.code]) held.delete(MOVE_KEYS[e.code]); });
  window.addEventListener("blur", () => { spaceDown = false; S.shiftDown = false; held.clear(); });
  function startMoving() { if (moving) return; moving = true; lastMoveT = performance.now(); requestAnimationFrame(moveStep); }
  function moveStep(t) {
    if (!held.size) { moving = false; return; }
    const dt = Math.min(0.05, (t - lastMoveT) / 1000); lastMoveT = t;
    const px = 420 * dt, rot = 1.6 * dt; let sx = 0, sy = 0;
    if (held.has("a")) sx += px; if (held.has("d")) sx -= px; if (held.has("w")) sy += px; if (held.has("s")) sy -= px;
    if (sx || sy) panBy(sx, sy);
    if (held.has("ArrowLeft")) S.orbit.az += rot; if (held.has("ArrowRight")) S.orbit.az -= rot;
    if (held.has("ArrowUp")) S.orbit.el = Math.min(1.5, S.orbit.el + rot); if (held.has("ArrowDown")) S.orbit.el = Math.max(-1.5, S.orbit.el - rot);
    if (held.has("+") || held.has("-")) S.orbit.dist = Math.max(0.12 * S.unit, Math.min(S.zoomMax || 12 * S.unit, S.orbit.dist * Math.exp((held.has("-") ? 1 : -1) * 1.4 * dt)));
    placeCamera(); followCursor(); requestAnimationFrame(moveStep);
  }

  /* ---------- panel ---------- */
  function setTool(t) {
    if (S.hold) putDown();
    S.tool = t; document.querySelectorAll(".tools button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tool === t)));
    if (t === "patch") showPatchView(S.sel); else { clearPatchView(); clearSew(); }
    $("cursor").hidden = true; $("foldsRow").hidden = t !== "fill" || !S.sheetBrush;
  }
  S.foldAmount = 0.6;
  $("folds").addEventListener("input", e => { S.foldAmount = +e.target.value / 100; $("foldsVal").textContent = e.target.value + "%"; });
  document.querySelectorAll(".tools button").forEach(b => b.addEventListener("click", () => setTool(b.dataset.tool)));
  function setHand(v) { S.handCm = Math.max(1, Math.min(30, Math.round(v * 2) / 2)); $("hand").value = S.handCm; $("handVal").textContent = S.handCm + " cm"; }
  $("hand").addEventListener("input", e => setHand(+e.target.value));
  document.querySelectorAll("#gravPad button").forEach(b => b.addEventListener("click", () => setGravity(b.dataset.g)));
  $("gStrength").addEventListener("input", e => { S.gStrength = +e.target.value / 100; $("gStrengthVal").textContent = e.target.value + "%"; });
  function setPaused(v) { S.paused = v; $("pause").textContent = v ? "Play" : "Pause"; $("paused").hidden = !v; }
  $("pause").addEventListener("click", () => setPaused(!S.paused));

  function select(p) { const was = S.sel; S.sel = p; buildPiecesUI(); refreshPieceCard(); updateNet(); if (S.tool === "patch" && (p !== was || !patchView)) showPatchView(p); }
  const ROLE_TEXT = { body: "Body", cloth: "Cloth", solid: "Solid", hidden: "Hidden" };
  function buildPiecesUI() {
    const el = $("pieces"); el.innerHTML = "";
    for (const p of S.pieces) {
      const row = document.createElement("div"); row.className = "pc" + (S.sel === p ? " current" : "");
      const st = p === S.live ? "Moving" : p.role === "cloth" ? "Still" : p.fit && p.role === "solid" ? "Fitted (" + (FitCore.KIND_TEXT[p.fit.kind] || p.fit.kind).toLowerCase() + ")" : p.role === "solid" ? "Never bends" : p.role === "body" ? "Everything rests on it" : "Not shown";
      row.innerHTML = '<span class="state' + (p === S.live ? " live" : "") + '"></span><span class="nm"><b></b><span></span></span>';
      row.querySelector("b").textContent = p.name; row.querySelector(".nm span").textContent = st;
      const sel = document.createElement("select"); sel.setAttribute("aria-label", "What " + p.name + " is");
      for (const r of ["body", "cloth", "solid", "hidden"]) { const o = document.createElement("option"); o.value = r; o.textContent = ROLE_TEXT[r]; sel.appendChild(o); }
      sel.value = p.role;
      sel.addEventListener("click", e => e.stopPropagation());
      sel.addEventListener("change", () => setRole(p, sel.value));
      row.appendChild(sel);
      row.addEventListener("click", () => { select(p); if (p.role === "cloth") setLive(p); });
      el.appendChild(row);
    }
    document.getElementById("app").classList.toggle("sel-none", !S.sel || S.sel.role === "body" || S.sel.role === "hidden");
  }
  function setRole(p, role) {
    pushUndo("Make " + p.name + " " + ROLE_TEXT[role]);
    if (role === "body") S.pieces.forEach(q => { if (q.role === "body" && q !== p) q.role = "cloth"; });
    if (p === S.live) setLive(null);
    if (p.role === "solid" && role === "cloth" && !S.noSolidCarry) carrySolidPlacement(p);
    p.role = role;
    afterPiecesChanged(false); markDirty();
  }
  // a piece placed (moved, turned, sized) as a solid keeps that place when it becomes cloth: the move goes into the cloth
  // itself and the piece's own placement goes back to none, so what you see is what the cloth collides with
  function carrySolidPlacement(p) {
    const m = p.mesh; m.updateMatrix();
    if (m.position.lengthSq() < 1e-12 && Math.abs(m.quaternion.w) > 1 - 1e-9 && Math.abs(m.scale.x - 1) < 1e-6) return;
    const c = ensureCloth(p), M = m.matrix.clone(), v = new THREE.Vector3(), k = m.scale.x;
    for (const arr of [c.x, c.prev, c.rest]) for (let i = 0; i < c.n; i++) { v.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]).applyMatrix4(M); arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z; }
    if (Math.abs(k - 1) > 1e-6) { for (let e = 0; e < c.size.length; e++) c.size[e] *= k; for (let b = 0; b < c.bendSize.length; b++) c.bendSize[b] *= k; }
    c.v.fill(0); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.setScalar(1); m.updateMatrix(); m.updateMatrixWorld();
    writeMesh(p); S.colDirty = true;
  }
  function refreshPieceCard() {
    const p = S.sel;
    $("selName").textContent = p ? p.name : "No piece picked";
    const solid = p && p.role === "solid";
    $("clothOpts").hidden = !!solid; $("solidOpts").hidden = !solid; $("clearPins").hidden = !!solid;
    if (!p) return;
    { const show = p.role !== "body" && !p.garment, ks = $("fitKind"); $("kindRow").hidden = !show;
      if (show) { ks.options[0].textContent = "Automatic: " + FitCore.KIND_TEXT[FitCore.kindByName(p.name) || pieceGuess(p).kind].toLowerCase(); ks.value = p.opts.kind || ""; $("kindHow").textContent = kindHow(p);
        $("fitWorn").textContent = p.fit ? "Fit again (from as drawn)" : "Fit onto the body"; $("fitWorn").disabled = pieceKind(p) === "none"; $("fitNote").textContent = p.fit ? "Fitted: " + fitLine(p.fit.report) + "." : ""; } }
    const L = layered(), li = L.indexOf(p);
    $("layerNum").textContent = li >= 0 ? li + 1 : "–"; $("layerOf").textContent = L.length;
    $("layerIn").disabled = li <= 0; $("layerOut").disabled = li < 0 || li >= L.length - 1;
    $("gType").value = p.opts.gType || ""; $("gFit").value = p.opts.gFit || 0; $("gFitVal").textContent = (p.opts.gFit || 0) + "%"; $("gQuick").checked = !!p.opts.gQuick;
    $("garmentBox").hidden = p.role === "body"; $("newGarment").disabled = !!p.garment;
    { const t = p.opts.tex || {}, can = !!(p.garment && p.garment.close); $("texBox").hidden = !can; if (can) { $("texKind").value = t.kind || p.garment.close.kind; $("texGrain").value = Math.round(50 * Math.log2(t.grain || 1)); $("texGrainVal").textContent = (t.grain || 1).toFixed(1) + "×"; const s = Math.round(100 * (t.strong === undefined ? 1 : t.strong)); $("texStrong").value = s; $("texStrongVal").textContent = s + "%"; } }
    // Paint from: the cut's own paint first (on by default when the cut is painted), then any other painted piece
    { const sel = $("gPaint"), names = S.pieces.filter(q => q.role !== "body" && hasPicture(q)).map(q => q.name).sort((a, b) => (b === p.name) - (a === p.name)), pick = garmentPaintName(p);
      sel.innerHTML = '<option value="">None (one colour)</option>' + names.map(n => '<option value="' + n.replace(/[<&"]/g, "") + '">' + (n === p.name ? "Its own paint (" + n.replace(/[<&"]/g, "") + ")" : n.replace(/[<&"]/g, "")) + '</option>').join("");
      sel.value = pick && names.includes(pick) ? pick : ""; }
    { const w = garmentWearer(); if (w) $("gWearer").value = w; }
    if (solid) { const s = Math.round(p.mesh.scale.x * 100); $("solidSize").value = s; $("solidSizeVal").textContent = s + "%"; return; }
    const o = p.opts;
    $("stiff").value = Math.round(o.bend * 100); $("stiffVal").textContent = Math.round(o.bend * 100);
    $("fitSize").value = o.size; $("fitSizeVal").textContent = (o.size > 0 ? "+" : "") + o.size + "%";
    $("grip").value = Math.round(o.grip * 100); $("gripVal").textContent = Math.round(o.grip * 100);
    $("gap").value = o.gapMm; $("gapVal").textContent = o.gapMm + " mm";
    $("fabric").value = o.fabric || "";
    pokeNote();
  }
  // how many points of the picked cloth's full mesh sit inside the body (shown on its card and checked at export)
  function pokeCount(p) {
    const F = bodyField(); if (!F || !p || p.role !== "cloth") return 0;
    // the drawn garment is kept on the skin's surface, so what counts is how much of it the net had taken over 5 mm in
    if (p.pokes !== undefined && S.field) return p.pokes;
    return F.insideCount(p.mesh.geometry.attributes.position.array, 0.001 * S.unit);
  }
  let pokeAt = 0;
  function pokeNote() {
    const p = S.sel, el = $("pokeNote"); if (!el) return;
    if (!p || p.role !== "cloth" || !S.field) { el.textContent = ""; return; }
    if (performance.now() - pokeAt < 400) return; pokeAt = performance.now();
    const n = pokeCount(p); el.textContent = n ? n + " spots poke into the body (red when marking is on). Out of the body fixes them." : "Nothing pokes into the body.";
  }
  // fabrics: one choice sets stiffness, grip and thickness together
  const FABRICS = { silk: { bend: 0.15, grip: 0.35, gapMm: 2 }, cotton: { bend: 0.45, grip: 0.5, gapMm: 3 }, wool: { bend: 0.6, grip: 0.6, gapMm: 4 }, leather: { bend: 0.85, grip: 0.7, gapMm: 3 }, fur: { bend: 0.7, grip: 0.8, gapMm: 8 } };
  $("fabric").addEventListener("change", e => { const p = S.sel, f = FABRICS[e.target.value]; if (!p || !f) return; pushUndo("Fabric " + e.target.value + ": " + p.name); Object.assign(p.opts, f, { fabric: e.target.value }); applyPieceOpts(p); refreshPieceCard(); markDirty(); });
  $("layerIn").addEventListener("click", () => { if (S.sel) moveLayer(S.sel, -1); });
  $("layerOut").addEventListener("click", () => { if (S.sel) moveLayer(S.sel, 1); });
  function onPieceSlider(id, fn) { $(id).addEventListener("pointerdown", () => { if (S.sel) pushUndo("Change " + S.sel.name); }); $(id).addEventListener("input", e => { if (S.sel) { if (id !== "fitSize" && id !== "solidSize") S.sel.opts.fabric = ""; fn(S.sel, +e.target.value); refreshPieceCard(); markDirty(); } }); }
  onPieceSlider("stiff", (p, v) => { p.opts.bend = v / 100; applyPieceOpts(p); });
  onPieceSlider("grip", (p, v) => { p.opts.grip = v / 100; applyPieceOpts(p); });
  onPieceSlider("gap", (p, v) => { p.opts.gapMm = v; applyPieceOpts(p); });
  // Loose <-> tight scales the size the piece has now (a skirt already fitted keeps its fit and only grows or shrinks
  // from it), not the size it came in at
  onPieceSlider("fitSize", (p, v) => {
    const c = ensureCloth(p), was = p.opts.size || 0; p.opts.size = v;
    if (S.oldLoose) c.resizeAll(1 - v / 100);
    else { if (!p._sizeFrom) p._sizeFrom = { s: c.size.slice(), b: c.bendSize.slice(), f: 1 - was / 100 }; const z = p._sizeFrom, k = (1 - v / 100) / z.f;
      for (let e = 0; e < c.size.length; e++) c.size[e] = Math.max(0.3, Math.min(3, z.s[e] * k)); for (let e = 0; e < c.bendSize.length; e++) c.bendSize[e] = Math.max(0.3, Math.min(3, z.b[e] * k)); }
    if (p.role === "cloth") setLive(p); });
  $("fitSize").addEventListener("change", () => { if (S.sel) S.sel._sizeFrom = null; });
  $("fitSize").addEventListener("pointerdown", () => { if (S.sel) S.sel._sizeFrom = null; });
  onPieceSlider("solidSize", (p, v) => {
    if (p.role !== "solid") return; const c = pieceCentre(p), k = (v / 100) / p.mesh.scale.x;
    p.mesh.scale.setScalar(v / 100); p.mesh.position.sub(c).multiplyScalar(k).add(c); p.solidVersion = (p.solidVersion || 0) + 1; carryAttached(p); S.colDirty = true;
  });
  $("getDressed").addEventListener("click", () => getDressed());

  /* ---------- One layer: the piece remade as one sheet over the body (its outermost cloth only) ---------- */
  function setPieceGeometry(p, L) {
    // L: { P (as loaded, piece frame), UV, T, groups: [[start, count, mat], ...] }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(L.P), 3));
    if (L.UV) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(L.UV), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(L.T), 1));
    if (L.groups.some(q => q[2] > 0)) ensurePatchMat(p);
    for (const q of L.groups) g.addGroup(q[0], q[1], q[2]);
    g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    p.mesh.geometry = g; p.base = new Float32Array(L.P); p.origBase = L.own ? new Float32Array(L.P.subarray ? L.P.subarray(0, L.own.n * 3) : L.P.slice(0, L.own.n * 3)) : new Float32Array(L.P); p.tris = L.T.length / 3; p.origTris = L.own ? L.own.tris : p.tris;
    p.heals = null; p.oneLayer = L; p.cloth = null; p.proxy = null; p.bind = null; p.stitch = null; p.coverCache = null; p.finder = null; p.solid = null; p.seamGroups = null; seamNormals(p);
  }
  function makeOneLayer(p) {
    const body = S.pieces.find(q => q.role === "body"); if (!p || p === body) return null;
    const u = S.unit, g0 = p.mesh.geometry;
    p.mesh.updateMatrixWorld(); if (body) body.mesh.updateMatrixWorld();
    const toWorld = (A, m) => { const W = new Float32Array(A), v = new THREE.Vector3(); for (let i = 0; i < W.length; i += 3) { v.fromArray(W, i).applyMatrix4(m); v.toArray(W, i); } return W; };
    // a piece laid beside the body is read where it was drawn to be worn (its own placement left out), so it need not be put on
    const onM = p.aside && !S.noOneLayerAside ? p.mesh.parent.matrixWorld : p.mesh.matrixWorld, PW = toWorld(g0.attributes.position.array, onM), TI = g0.index.array;
    const ol = { far: (S.oneLayerFar || 0.25) * u, inside: (S.oneLayerInside || 0.02) * u, cell: 0.03 * u, noFringe: !!S.noOneLayerFringe, fringeScore: S.fringeScore, fringeMin: S.fringeMin, debug: S.fringeDebug };
    let r = null, bodyM = null, standIn = null;
    if (body && !S.oneLayerStandInOnly) {
      const bg = body.mesh.geometry;
      bodyM = { P: toWorld(bg.attributes.position.array, body.mesh.matrixWorld), T: bg.index ? bg.index.array : Uint32Array.from({ length: bg.attributes.position.count }, (_, i) => i) };
      if (!S.coverSamples || S.coverSamplesFor !== body.id) { S.coverSamples = CoverCore.samples(bodyM); S.coverSamplesFor = body.id; S.sampleGrid = null; }
      r = CoverCore.oneLayer(S.coverSamples, bodyM, { P: PW, T: TI }, ol);
    }
    // no body, or the piece is not over it (25 Nov: "make it so i do not need a body"): the garment makes its own stand-in
    // for the body (the space it wraps round, as a smooth skin a little inside it) and the layer is looked for from that
    if (!r && !S.noStandIn) {
      standIn = CoverCore.standIn({ P: PW, T: TI }, { cell: (S.standInCell || 0.015) * u, reach: 0.4 * u });
      if (standIn) { bodyM = { P: standIn.P, T: standIn.T }; r = CoverCore.oneLayer(CoverCore.samples(bodyM), bodyM, { P: PW, T: TI }, ol); if (r) r.standIn = standIn; }
      S.lastStandIn = standIn ? { verts: standIn.P.length / 3, tris: standIn.T.length / 3, parts: standIn.parts, used: !!r } : null;
    }
    if (!r) return null;
    // where each corner landed on the garment: its picture place and material
    const UV0 = g0.attributes.uv ? g0.attributes.uv.array : null, nT0 = TI.length / 3, matOfTri = new Uint8Array(nT0);
    if (g0.groups && g0.groups.length) for (const gr of g0.groups) for (let t = gr.start / 3; t < Math.min(nT0, (gr.start + gr.count) / 3); t++) matOfTri[t] = gr.materialIndex;
    const uvAt = (tri, a, b, out) => { if (!UV0) { out[0] = out[1] = 0; return; } const i0 = TI[tri * 3], i1 = TI[tri * 3 + 1], i2 = TI[tri * 3 + 2], w0 = 1 - a - b;
      out[0] = w0 * UV0[i0 * 2] + a * UV0[i1 * 2] + b * UV0[i2 * 2]; out[1] = w0 * UV0[i0 * 2 + 1] + a * UV0[i1 * 2 + 1] + b * UV0[i2 * 2 + 1]; };
    // a corner's picture place read through another corner's garment triangle (its flat map carried on a little)
    const uvVia = (tri, x, y, z, out) => { const i0 = TI[tri * 3], i1 = TI[tri * 3 + 1], i2 = TI[tri * 3 + 2];
      const ax = PW[i0 * 3], ay = PW[i0 * 3 + 1], az = PW[i0 * 3 + 2], e1x = PW[i1 * 3] - ax, e1y = PW[i1 * 3 + 1] - ay, e1z = PW[i1 * 3 + 2] - az, e2x = PW[i2 * 3] - ax, e2y = PW[i2 * 3 + 1] - ay, e2z = PW[i2 * 3 + 2] - az;
      const px = x - ax, py = y - ay, pz = z - az, d11 = e1x * e1x + e1y * e1y + e1z * e1z, d12 = e1x * e2x + e1y * e2y + e1z * e2z, d22 = e2x * e2x + e2y * e2y + e2z * e2z, p1 = px * e1x + py * e1y + pz * e1z, p2 = px * e2x + py * e2y + pz * e2z, den = d11 * d22 - d12 * d12;
      if (!(Math.abs(den) > 1e-20)) return uvAt(tri, 0, 0, out); let a = (d22 * p1 - d12 * p2) / den, b = (d11 * p2 - d12 * p1) / den;
      // kept on that triangle's own piece of the picture: carried on past it, the picture place ran into another part of
      // the picture and left loose odd-coloured flecks (24 Nov 23:00: "spots ... shimmering")
      if (!S.noOneLayerClampUv) { if (a < 0) a = 0; if (b < 0) b = 0; const sb = a + b; if (sb > 1) { a /= sb; b /= sb; } }
      uvAt(tri, a, b, out); };
    // how far apart picture places are for a given distance on the cloth, per material (a smooth stretch stays near that)
    const uvPerM = {}; if (UV0) { const acc = {}; for (let t = 0; t < nT0; t += Math.max(1, (nT0 / 3000) | 0)) { const a = TI[t * 3], b = TI[t * 3 + 1], dp = Math.hypot(PW[a * 3] - PW[b * 3], PW[a * 3 + 1] - PW[b * 3 + 1], PW[a * 3 + 2] - PW[b * 3 + 2]);
      if (dp > 0) (acc[matOfTri[t]] = acc[matOfTri[t]] || []).push(Math.hypot(UV0[a * 2] - UV0[b * 2], UV0[a * 2 + 1] - UV0[b * 2 + 1]) / dp); }
      for (const k in acc) { acc[k].sort((x, y) => x - y); uvPerM[k] = acc[k][acc[k].length >> 1]; } }
    const nF = r.T.length / 3, inv = p.mesh.parent.matrixWorld.clone().invert(), v = new THREE.Vector3(), cu = [[0, 0], [0, 0], [0, 0]], tmp = [0, 0];
    const byMat = new Map(); let mended = 0;
    for (let f = 0; f < nF; f++) {
      const c = [r.T[f * 3], r.T[f * 3 + 1], r.T[f * 3 + 2]], tris = c.map(k => r.hitTri[k]), mats = tris.map(t => matOfTri[t]);
      for (let j = 0; j < 3; j++) uvAt(tris[j], r.hitU[c[j]], r.hitV[c[j]], cu[j]);
      // one material and one smooth stretch of picture: as landed; else all three read through one corner's triangle
      let ok = mats[0] === mats[1] && mats[1] === mats[2], m = mats[0];
      if (ok && UV0 && !S.noOneLayerUvFix) { const k = uvPerM[m] || 0; for (let a = 0; a < 3 && ok; a++) { const b = (a + 1) % 3, dw = Math.hypot(r.P[c[a] * 3] - r.P[c[b] * 3], r.P[c[a] * 3 + 1] - r.P[c[b] * 3 + 1], r.P[c[a] * 3 + 2] - r.P[c[b] * 3 + 2]);
        if (Math.hypot(cu[a][0] - cu[b][0], cu[a][1] - cu[b][1]) > 2 * dw * k + 0.002) ok = false; } }
      if (!ok && !S.noOneLayerUvFix) { const cnt = [0, 1, 2].map(j => mats.filter(x => x === mats[j]).length); const a0 = cnt.indexOf(Math.max(...cnt)); m = mats[a0];
        for (let j = 0; j < 3; j++) if (j !== a0) uvVia(tris[a0], r.P[c[j] * 3], r.P[c[j] * 3 + 1], r.P[c[j] * 3 + 2], cu[j]); mended++; }
      let L = byMat.get(m); if (!L) byMat.set(m, L = { P: [], UV: [], T: [], at: new Map() });
      // a corner shared with the next face (same sheet point, same picture place) is one point: about a fifth as many
      // points as one per face corner, so the page stays quick (24 Nov: "the new rebuilt mesh causes sme lag")
      for (let j = 0; j < 3; j++) { const key = S.noOneLayerWeld ? null : c[j] + "," + Math.round(cu[j][0] * 2e5) + "," + Math.round(cu[j][1] * 2e5); let id = key === null ? undefined : L.at.get(key);
        if (id === undefined) { id = L.P.length / 3; v.set(r.P[c[j] * 3], r.P[c[j] * 3 + 1], r.P[c[j] * 3 + 2]).applyMatrix4(inv); L.P.push(v.x, v.y, v.z); L.UV.push(cu[j][0], cu[j][1]); if (key !== null) L.at.set(key, id); }
        L.T.push(id); }
    }
    // the fringe the sheet left out: the garment's own triangles there, as they were (points, picture places, material)
    // (they come after the sheet: the cloth net is made from the sheet alone and they ride it like painted cloth)
    let fringeTris = 0; const frMat = new Map();
    if (r.keepTri && r.keepTri.length && !S.noOneLayerFringe) { const remap = new Map();
      for (const t of r.keepTri) { const m = matOfTri[t]; let L = frMat.get(m); if (!L) frMat.set(m, L = { P: [], UV: [], T: [] });
        for (let j = 0; j < 3; j++) { const i = TI[t * 3 + j], key = m + ":" + i; let id = remap.get(key);
          if (id === undefined) { id = L.P.length / 3; v.set(PW[i * 3], PW[i * 3 + 1], PW[i * 3 + 2]).applyMatrix4(inv); L.P.push(v.x, v.y, v.z); L.UV.push(UV0 ? UV0[i * 2] : 0, UV0 ? UV0[i * 2 + 1] : 0); remap.set(key, id); }
          L.T.push(id); } fringeTris++; } }
    // split only where the picture jumps (a seam) or the material changes; the cloth net joins corners at one spot as one
    const P = [], UV = [], T = [], groups = []; for (const [m, L] of [...byMat.entries()].sort((a, b) => a[0] - b[0])) { const s0 = T.length, n0 = P.length / 3;
      for (let i = 0; i < L.P.length; i++) P.push(L.P[i]); for (let i = 0; i < L.UV.length; i++) UV.push(L.UV[i]); for (const q of L.T) T.push(n0 + q); groups.push([s0, T.length - s0, m]); }
    const own = { n: P.length / 3, tris: T.length / 3 };
    for (const [m, L] of [...frMat.entries()].sort((a, b) => a[0] - b[0])) { const s0 = T.length, n0 = P.length / 3;
      for (let i = 0; i < L.P.length; i++) P.push(L.P[i]); for (let i = 0; i < L.UV.length; i++) UV.push(L.UV[i]); for (const q of L.T) T.push(n0 + q); groups.push([s0, T.length - s0, m]); }
    return { L: { P: new Float32Array(P), UV: UV0 ? new Float32Array(UV) : null, T: new Uint32Array(T), groups, own: fringeTris ? own : null }, faces: nF + fringeTris, before: nT0, kept: r.kept, dropped: r.dropped, mended, fringe: r.fringe, fringeTris, standIn: !!r.standIn };
  }
  function oneLayerPiece(p) {
    if (!p) { toast("Pick a piece first.", 2000); return null; }
    if (p.role === "body") { toast("Pick a garment, not the body.", 2000); return null; }
    showLoading("Making one layer…");
    try {
      const r = S.noOneLayer ? null : makeOneLayer(p);
      if (!r) { toast("No layer could be made from " + p.name + ": it does not wrap round any space (a flat strap or a scrap).", 3500); return null; }
      pushUndo("One layer: " + p.name); const wasCloth = p.role === "cloth", wasLive = S.live === p;
      if (!p.aside) { p.mesh.position.set(0, 0, 0); p.mesh.quaternion.identity(); p.mesh.scale.setScalar(1); }
      setPieceGeometry(p, r.L);
      if (wasCloth) { ensureCloth(p); applyPieceOpts(p); writeMesh(p, true); if (wasLive) setLive(p); }
      S.colDirty = true; refreshPieceCard(); markDirty();
      toast(p.name + " is one layer now: " + r.faces.toLocaleString("en-US") + " faces (was " + r.before.toLocaleString("en-US") + ")" + (r.standIn ? ", read from the garment itself (no body under it)" : "") + ". Ctrl+Z undoes it.", 3500);
      return r;
    } finally { hideLoading(); }
  }
  $("oneLayer").addEventListener("click", () => oneLayerPiece(S.sel));

  /* ---------- New garment: a brand-new garment cut from flat panels, measured from this cut (cloth plan, Stages 1-4) ----------
     The cut piece (a Meshy garment cut out in MeshShears) is only measured: length, widths, neck, armholes, where the belt
     sits. A new garment of two flat panels is cut to those numbers and this body, sewn at the shoulders and sides, hung with
     real cloth and its belt drawn in, and it takes the cut's place. The type (two shoulders or one) is set once and kept with
     the cut, so a two-strap dress never comes out as a one-shoulder toga; "Fitted" draws it toward the body. */
  // what each accessory is (fitting plan step 3): the kind set in the piece card, else by its name, else guessed from its
  // shape and where it sits on the body (shown, never silent); nothing on a figure depends on renaming its pieces
  function bodyMarks() {
    const body = S.pieces.find(q => q.role === "body"), F = bodyField(); if (!body || !F) return null;
    if (S.marks && S.marksFor === body.id) return S.marks;
    const sf = bodySurf(body); try { S.marks = { L: GarmentCore.bodyLandmarks(F, S.unit, sf.P), P: sf.P }; } catch (e) { S.marks = null; } S.marksFor = body.id; return S.marks;
  }
  function pieceGuess(q) {
    const key = (S.marksFor || "") + ":" + (q.solidVersion || 0) + ":" + (q.aside ? 1 : 0);
    if (q.kindGuess && q.kindGuessKey === key) return q.kindGuess;
    const M = bodyMarks(); if (!M) return { kind: "soft", why: "no body" };
    q.mesh.updateMatrixWorld(); const P = q.cloth && q.role === "cloth" ? new Float32Array(q.cloth.x) : worldPositions(q);
    q.kindGuess = FitCore.guessKind(P, M.L, M.P, S.unit); q.kindGuessKey = key; return q.kindGuess;
  }
  function pieceKind(q) {
    if (!q || q.role === "body") return null;
    if (q.opts.kind && FitCore.KINDS.includes(q.opts.kind)) return q.opts.kind;
    return FitCore.kindByName(q.name) || pieceGuess(q).kind;
  }
  function kindHow(q) { return q.opts.kind ? "set by you" : FitCore.kindByName(q.name) ? "by its name" : "guessed: " + pieceGuess(q).why; }
  function garmentInput(p) {
    const body = S.pieces.find(q => q.role === "body"); if (!body) return null;
    const toWorld = (A, m) => { const W = new Float32Array(A), v = new THREE.Vector3(); for (let i = 0; i < W.length; i += 3) { v.fromArray(W, i).applyMatrix4(m); v.toArray(W, i); } return W; };
    // every piece is read where it was drawn to be worn, wherever it sits now: laid out beside the body, picked up and put
    // down somewhere, or on (Joel 1 Dec: "nothing needs to be on the body to work"; a tunic tapped beside the body was read
    // there and "does not go round the trunk"; flag S.noAsDrawn: as before). A cloth piece hanging on the body is read as it hangs.
    const bb = new THREE.Box3().setFromObject(body.mesh).expandByScalar(0.05 * S.unit);
    const ptsOf = q => { q.mesh.updateMatrixWorld();
      if (q.cloth && q.role === "cloth") { const C = new Float32Array(q.mesh.geometry.attributes.position.array), cb = new THREE.Box3().setFromArray(C);
        if (S.noAsDrawn || bb.intersectsBox(cb)) return C; return toWorld(q.base, q.mesh.parent.matrixWorld); }
      return toWorld(q.mesh.geometry.attributes.position.array, S.noAsDrawn && !q.aside ? q.mesh.matrixWorld : q.mesh.parent.matrixWorld); };
    const sf = bodySurf(body), o = p.opts;
    // Clothe's garment: its reference cut, read on the body it was made on and graded to this one (its belt line with it)
    if (p.refCut) { const R = p.refCut; return { u: S.unit, body: { P: new Float32Array(sf.P), T: new Uint32Array(sf.T) }, cut: new Float32Array(R.cut), from: { P: new Float32Array(R.from.P), T: new Uint32Array(R.from.T) },
      extras: R.extras.map(e => new Float32Array(e)), covers: [], coverNames: [], shoulders: o.gType || null, fit: S.noGarmentFit ? 0 : (o.gFit || 0) / 100, fine: o.gQuick ? 0 : 1, finish: garmentFinishInput(p, ptsOf) }; }
    return { u: S.unit, body: { P: new Float32Array(sf.P), T: new Uint32Array(sf.T) }, cut: ptsOf(p), pattern: o.pattern && (window.MeshTailorPatterns || {})[o.pattern] ? Object.assign({ wearer: garmentWearer() }, window.MeshTailorPatterns[o.pattern]) : null,
      // (what the new garment is cut to: its length, flare and belt; and the garments made before it that are worn further in, which
      // it is measured and hung over; flag noUnderGarments: as if on bare skin)
      tailor: o.tailor || null, under: o.pattern && !S.noUnderGarments ? S.pieces.filter(q => q !== p && q.garment && q.role === "cloth" && !q.aside && q.opts.pattern && GarmentCore.layerOf(q.opts.pattern) < GarmentCore.layerOf(o.pattern)).map(q => ({ x: ptsOf(q), T: new Uint32Array(q.mesh.geometry.index.array) })) : [],
      extras: S.pieces.filter(q => q !== p && q.role !== "body" && q.role !== "hidden" && (!q.aside || !S.noAsDrawn) && pieceKind(q) === "belt").map(ptsOf),
      // every other worn piece (a pelt, a strap, a cape): a shoulder bare in the cut but under a wide one is read as covered, not sure
      ...(() => { const pn = garmentPaintName(p), cv = S.pieces.filter(q => q !== p && q.role !== "body" && q.role !== "hidden" && (!q.aside || !S.noAsDrawn) && q.name !== pn && pieceKind(q) !== "belt" && pieceKind(q) !== "none");
        return { covers: cv.map(ptsOf), coverNames: cv.map(q => q.name) }; })(),
      shoulders: o.gType || null, fit: S.noGarmentFit ? 0 : (o.gFit || 0) / 100, fine: o.gQuick ? 0 : 1, finish: garmentFinishInput(p, ptsOf) };
  }
  // Stage 6, on by default: the paint carried from the painted garment kept with the cut (Paint from), the belts drawn tight
  // onto the new garment, the boots onto the legs and the rest of the gear kept outside it
  function finishParts(p) {
    const pn = garmentPaintName(p), others = S.pieces.filter(q => q !== p && q.role !== "body" && q.role !== "hidden" && (!q.aside || !S.noAsDrawn) && q.name !== pn);
    const k = q => pieceKind(q);
    // the boots onto the legs by the boot fit (fitting step 8: each turned, sized and moved over its foot, its shaft over the
    // shin, eased where the leg came through; the old fit tore them, Joel 1 Dec "it mangles the booots"; flag noFitBoots: as drawn)
    return { belts: others.filter(q => k(q) === "belt" && !(q.garment && q.opts.pattern)),   // (a sash made from its pattern is tied already)
      boots: S.noFitBoots ? [] : others.filter(q => k(q) === "footwear"),
      gear: others.filter(q => !["belt", "footwear", "none"].includes(k(q)) && !q.garment) };
  }
  function hasPicture(q) { return (Array.isArray(q.mesh.material) ? q.mesh.material : [q.mesh.material]).some(m => m && m.map && m.map.image); }
  // the piece whose paint the new garment wears: the one chosen in Paint from; left unset, the cut's own paint when it has one
  // ("" = chosen None; break ownpaint: the cut's own paint is never offered or used)
  function garmentPaintName(p) {
    const v = p.opts.gPaint, own = !S.noOwnPaint;
    if (v === "") return null;
    if (v) return v === p.name && !own ? null : v;
    return own && hasPicture(p) ? p.name : null;
  }
  // who the body is (kept with the body): men and women wear all the gear, elders and children only the belt and boots
  // (GarmentCore.GEAR_BY_WEARER); left unset, a body under 1.45 m is a child, any other a man or a woman by its build
  function garmentWearer() { const b = S.pieces.find(q => q.role === "body"); if (!b) return null;
    if (b.opts.wearer) return b.opts.wearer; const sf = bodySurf(b), k = S.unit + ":" + sf.P.length + ":" + sf.P[1] + ":" + sf.P[sf.P.length - 2]; if (!b.wearerRead || b.wearerRead[0] !== k) b.wearerRead = [k, GarmentCore.readWearer(DrapeCore, new Float32Array(sf.P), new Uint32Array(sf.T), S.unit)]; return b.wearerRead[1]; }
  // the dye of the band's cloth a garment is painted in (a key of GarmentCore.BAND_PALETTE), or null for the reference's (or
  // the cut's) own paint: the piece's own choice, else Clothe's Cloth choice; a garment with no paint of its own to carry (the
  // long robe from the pattern index) takes the band's cloth in red ochre rather than a plain colour
  function bandDye(p) {
    if (p.opts.band !== undefined) return p.opts.band || null;
    return p.opts.pattern && !garmentPaintName(p) ? "linen:red_ochre" : null;   // (made linen since 22 Dec 2026, Joel: away from Meshy; the band's swatch is Tobb's Meshy paint and is only used when picked)
  }
  // a made cloth's swatch (ClothCore; or the piece's own cloth picture, kept with the piece as a small picture), made once a pick
  async function madeCloth(p, ck) {
    if (ck.kind !== "own") { const plain = !S.noCloseUp, key = ck.kind + ":" + ck.dye + (plain ? ":plain" : ""); if (!S.madeCloths) S.madeCloths = {}; return S.madeCloths[key] || (S.madeCloths[key] = ClothCore.makeCloth(ck.kind, { dye: ClothCore.dyeOf(ck.dye), seed: 5, plain })); }
    if (!p.opts.clothPic) throw new Error("choose a picture of the cloth first");
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("that picture could not be opened")); i.src = p.opts.clothPic; });
    const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0);
    return ClothCore.fromPicture({ w: cv.width, h: cv.height, data: cx.getImageData(0, 0, cv.width, cv.height).data }, (p.opts.clothPicWide || 20) / 100);
  }
  // the paint asked for on a made cloth: a border along the hem, neck and cuffs, a handprint on the chest (22 Dec 2026, Joel: "a hem
  // pattern and a handprint on a muddy red tunic"); a cloth with neither is given back as it is
  async function paintedCloth(p, sw) {
    const none = { w: 1, h: 1, data: new Uint8ClampedArray(4) }, K = ClothCore.BORDERS[p.opts.border], ink = ClothCore.INKS[p.opts.ink] || (/^#[0-9a-f]{6}$/i.test(p.opts.ink || "") ? ClothCore.dyeOf(p.opts.ink) : ClothCore.INKS.chalk); if (!K && p.opts.hand !== true) return sw;
    if (p.opts.hand === true && !window.MeshTailorHandprint) await testScript("patterns/handprint.js");
    return Object.assign({}, sw, { painted: true, bandHemGap: 0.012, band: K ? ClothCore.border(p.opts.border, { ink, ink2: p.opts.ink === "soot" ? ClothCore.INKS.chalk : ClothCore.INKS.soot }) : none, emblem: p.opts.hand === true ? ClothCore.handprint(window.MeshTailorHandprint, { ink }) : none });
  }
  function bodyHeightM() { const b = S.pieces.find(q => q.role === "body"); if (!b) return 1.8; const P = bodySurf(b).P; let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return (hi - lo) / (S.unit || 1); }
  // the band's swatch (patterns/band_swatch.js, made by tools/make_band_swatch.py): its three pictures read once
  async function loadBandSwatch() {
    if (S.bandSwatchData) return S.bandSwatchData;
    if (!(window.MeshTailorPatterns || {}).band_swatch) await testScript("patterns/band_swatch.js");
    const j = window.MeshTailorPatterns.band_swatch, read = k => new Promise((res, rej) => { const im = new Image(); im.onload = () => { const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height;
      const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0); res({ w: im.width, h: im.height, data: cx.getImageData(0, 0, im.width, im.height).data }); }; im.onerror = () => rej(new Error("a picture of the swatch")); im.src = "data:image/png;base64," + j.png[k]; });
    S.bandSwatchData = { metresPerPixel: j.metresPerPixel, cloth: await read("cloth"), band: await read("band"), emblem: await read("emblem"), bandHemGap: j.band.hemGap, clothMean: j.cloth.meanRGB };
    return S.bandSwatchData;
  }
  function garmentFinishInput(p, ptsOf) {
    if (S.noGarmentFinish || p.opts.gFinish === false) return null;
    const fp = finishParts(p), pn = garmentPaintName(p), src = pn ? S.pieces.find(q => q.name === pn) : null; let paint = null;
    if (src) { const g = src.mesh.geometry, m = (Array.isArray(src.mesh.material) ? src.mesh.material : [src.mesh.material])[0], im = m && m.map && m.map.image;
      if (im && g.attributes.uv) { const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0);
        const d = cx.getImageData(0, 0, cv.width, cv.height); const flip = m.map.flipY, UV = new Float32Array(g.attributes.uv.array); if (flip) for (let i = 1; i < UV.length; i += 2) UV[i] = 1 - UV[i];
        paint = { P: ptsOf(src), T: new Uint32Array(g.index.array), UV, img: { w: cv.width, h: cv.height, ch: 4, data: d.data } };
        // Clothe's reference paint: carried by place on the reference, on its own body (garment_core placeOnRef)
        if (src === p && p.refCut && p.refCut.cut.length === paint.P.length) { paint.P = new Float32Array(p.refCut.cut); paint.ref = { body: { P: new Float32Array(p.refCut.from.P), T: new Uint32Array(p.refCut.from.T) }, over: (p.refCut.over || []).map(q => new Float32Array(q)) }; } } }
    const gearRigid = q => q.fit ? q.fit.rigid : q.role === "solid" && pieceKind(q) === "gear", from = q => q.fit && !S.noFitSrc ? new Float32Array(q.fit.src) : ptsOf(q);
    // the band's cloth (Clothe's Cloth choice): every garment of the band painted from one swatch of Tobb's tunic, in a dye of
    // the palette, its bands and print sized with the body (Tobb 1.8 m) (flag noBandPaint: the reference's paint, or none)
    const dn = bandDye(p), ck = ClothCore.pick(dn), band = ck ? (S.madeClothNow && !S.noBandPaint ? { swatch: S.madeClothNow, dye: ck.kind === "own" ? ClothCore.dyeOf(ck.dye) : null, dyeName: dn, scale: 1, hem: !!S.madeClothNow.painted, neck: !!S.madeClothNow.painted, cuffs: !!S.madeClothNow.painted, emblem: p.opts.hand === true && !!S.madeClothNow.emblem.metresPerPixel, mud: p.opts.mud || 0, relief: true, wear: p.opts.worn === false ? 0 : 0.7 } : null) : dn !== null && S.bandSwatchData && !S.noBandPaint ? { swatch: S.bandSwatchData, dye: GarmentCore.BAND_PALETTE[dn] || null, dyeName: dn, scale: bodyHeightM() / 1.8, emblem: S.bandEmblem === true } : null;
    return { paint: band ? null : paint, band, wearer: garmentWearer(), sz: S.garmentPicSize || 2048, belts: fp.belts.map(from), boots: fp.boots.map(from), beltsT: fp.belts.map(q => new Uint32Array(q.mesh.geometry.index.array)), bootsT: fp.boots.map(q => new Uint32Array(q.mesh.geometry.index.array)),
      gear: fp.gear.map(q => ({ name: q.name, P: from(q), T: new Uint32Array(q.mesh.geometry.index.array), rigid: gearRigid(q), kind: pieceKind(q) })) };
  }
  // the garment is made on a core of its own (a worker started from the two cores' own text, so it also works when the tool
  // is opened from disk, the way MeshShears finds pieces): the page stays live, a bar shows the step and the time left, and
  // Stop ends it (break garmentworker: made on the page itself, which stalls for minutes)
  function garmentWorkerMain() {
    self.onmessage = e => {
      let last = 0; const inp = Object.assign({ D: self.DrapeCore }, e.data);
      inp.onStep = (text, frac) => { const t = Date.now(); if (t - last > 250 || frac >= 0.88) { last = t; self.postMessage({ step: text, frac }); } };
      if (inp.fitOnly) { try { const f = self.FitCore.fitPieces(inp); self.postMessage({ done: f }, [...new Set(f.P.map(a => a.buffer))]); } catch (err) { self.postMessage({ error: String(err && err.message || err) }); } return; }
      try { const r = self.GarmentCore.makeAndFinish(inp); if (r.read) { self.postMessage({ done: r }); return; } const g = r.g, tr = [g.x.buffer, g.T.buffer, g.uv.buffer, g.side.buffer];
        if (r.fin) { tr.push(r.fin.pack.P.buffer, r.fin.pack.T.buffer, r.fin.pack.U.buffer); if (r.fin.picture) { tr.push(r.fin.picture.data.buffer); if (r.fin.picture.normal) tr.push(r.fin.picture.normal.buffer); } }
        self.postMessage({ done: r }, tr); }
      catch (err) { self.postMessage({ error: String(err && err.message || err) }); }
    };
  }
  function runGarment(inp, onStep) {
    const viaWorker = !S.noGarmentWorker && typeof Worker !== "undefined" && DrapeCore.source && GarmentCore.source && FitCore.source;
    if (viaWorker) return new Promise((res, rej) => { let w;
      try { const url = URL.createObjectURL(new Blob([DrapeCore.source + "\n" + GarmentCore.source + "\n" + FitCore.source + "\n(" + garmentWorkerMain.toString() + ")();"], { type: "text/javascript" })); w = new Worker(url); URL.revokeObjectURL(url); }
      catch (e) { w = null; }
      if (!w) { setTimeout(() => { try { res(coreRun(Object.assign({ D }, inp))); } catch (e) { rej(e); } }, 30); return; }
      S.garmentStop = () => { w.terminate(); S.garmentStop = null; rej(new Error("stopped")); };
      w.onmessage = e => { const d = e.data || {}; if (d.step !== undefined) { if (onStep) onStep(d.step, d.frac); return; }
        w.terminate(); S.garmentStop = null; if (d.error) rej(new Error(d.error)); else res(d.done); };
      w.onerror = e => { e.preventDefault && e.preventDefault(); w.terminate(); S.garmentStop = null; rej(new Error(e.message || "the garment maker stopped")); };
      w.postMessage(inp); });
    return new Promise((res, rej) => setTimeout(() => { try { res(coreRun(Object.assign({ D, onStep }, inp))); } catch (e) { rej(e); } }, 30));
  }
  function coreRun(inp) { return inp.fitOnly ? FitCore.fitPieces(inp) : GarmentCore.makeAndFinish(inp); }
  function fmtLeft(ms) { const m = Math.round(ms / 60000); return m < 1 ? "under a minute left" : m === 1 ? "about a minute left" : "about " + m + " minutes left"; }
  function makingNote(text, frac) { $("makingText").textContent = text; $("makingBar").style.width = Math.round(100 * Math.max(0, Math.min(1, frac || 0))) + "%"; }
  // the cut's own overall colour (its picture averaged), for the new garment until its paint is carried (Stage 6)
  function cutColour(p) {
    const m = (Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material])[0]; let c = m && m.color ? "#" + m.color.getHexString() : "#8a7a60";
    try { const im = m && m.map && m.map.image; if (im && im.width) { const cv = document.createElement("canvas"); cv.width = cv.height = 16; const g = cv.getContext("2d"); g.drawImage(im, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
      if (n) c = "#" + [r, gg, b].map(v => Math.round(v / n).toString(16).padStart(2, "0")).join(""); } } catch (e) {}
    return c;
  }
  function reliefOn(m, cv) { const t = new THREE.CanvasTexture(cv); t.flipY = false; m.normalMap = t; if (!S.noReliefUp) m.normalScale.set(1, -1);   // (the picture's green points up the cloth, as in a file; three.js takes it as down unless told, and lit every fold from below; flag noReliefUp)
    m.userData.reliefCanvas = cv; m.needsUpdate = true; }
  // The close-up of a cloth (22 Dec 2026, Joel: "Every material looks like linen if you zoom in"). A garment's picture has a dot every
  // 1.5 mm, as wide as a thread, so it cannot hold a weave. It keeps the dye, folds and wear; over it goes a square of the cloth itself
  // (ClothCore.tile, a dot every quarter millimetre), repeated at its real size: its light and dark, its slopes, its shine and its
  // fuzz. Seen from far off it evens out. p.opts.tex: { kind, grain (how coarse, 1 as made), strong (1 as made) }. Flag noCloseUp
  function closeTile(kind) { if (!S.closeTiles) S.closeTiles = {}; if (S.closeTiles[kind]) return S.closeTiles[kind];
    const t = ClothCore.tile(kind, { seed: 5 }), x = new THREE.DataTexture(new Uint8Array(t.data.buffer), t.w, t.h, THREE.RGBAFormat); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter; x.generateMipmaps = true; x.anisotropy = 8; x.flipY = false; x.needsUpdate = true;
    return S.closeTiles[kind] = { x, metres: t.metres, tile: t }; }
  // on a material (its userData.close: { kind, flat: metres across the garment's picture, grain, strong }, which a copy of it keeps)
  function closeUpOn(m) {
    const c = m.userData.close; if (!c || !m.map || S.noCloseUp) return m; const K = ClothCore.CLOTHS[c.kind], t = closeTile(c.kind), uni = { closeMap: { value: t.x }, closeRep: { value: c.flat / (t.metres * (c.grain || 1)) }, closeOn: { value: c.strong === undefined ? 1 : c.strong }, closeRim: { value: K.rim } };
    // (three.js binds a material's numbers once for a program it already has: a second cloth on the same material goes into the same slots)
    if (m.closeUni) { for (const k in uni) m.closeUni[k].value = uni[k].value; m.roughness = K.rough; return m; }
    m.roughness = K.rough; m.onBeforeCompile = s => { Object.assign(s.uniforms, uni); const C = THREE.ShaderChunk, put = (n, f) => { s.fragmentShader = s.fragmentShader.replace("#include <" + n + ">", f(C[n])); };
      s.fragmentShader = "uniform sampler2D closeMap; uniform float closeRep, closeOn, closeRim;\n" + s.fragmentShader;
      put("map_fragment", a => a + "\nvec4 closeT = texture2D(closeMap, vUv * closeRep); diffuseColor.rgb *= max(0.0, 1.0 + closeOn * (closeT.r * 1.9922 - 1.0));");
      put("roughnessmap_fragment", a => a + "\nroughnessFactor = clamp(roughnessFactor + closeOn * 0.25 * (0.6 - closeT.g), 0.2, 1.0);");
      put("normal_fragment_maps", a => a.replace("mapN.xy *= normalScale;", "mapN.xy = mapN.xy / max(mapN.z, 0.2) * normalScale - closeOn * 4.0 * (closeT.ba - 0.5); mapN = normalize(vec3(mapN.xy, 1.0));") + "\ndiffuseColor.rgb *= 1.0 + closeOn * closeRim * pow(1.0 - min(1.0, abs(dot(normal, normalize(vViewPosition)))), 2.5);"); };
    m.customProgramCacheKey = () => "closeUp"; m.closeUni = uni; m.needsUpdate = true; return m;
  }
  // the close-up as this piece has it now: its cloth, and what the Texture controls say
  function closeUpOf(p) { const g = p.garment, o = p.opts.tex || {}, ck = g && ClothCore.pick(bandDye(p)), kind = o.kind || (g && g.close && g.close.kind) || null; if (!g || !g.close || kind === "none" || !ClothCore.CLOTHS[kind]) return null; return { kind, flat: g.close.flat, grain: o.grain || 1, strong: o.strong === undefined ? 1 : o.strong }; }
  function texOnto(p) { const m = Array.isArray(p.mesh.material) ? p.mesh.material[0] : p.mesh.material; if (!m || !p.garment || !p.garment.close) return; const c = closeUpOf(p); if (c) { m.userData.close = c; closeUpOn(m); } else { delete m.userData.close; if (m.closeUni) m.closeUni.closeOn.value = 0; m.roughness = 0.9; } }
  // for a file, which cannot say "repeat this small picture over that one": the close-up laid into the garment's own picture and its
  // relief, as fine as that picture is
  function closeUpBaked(m) {
    const c = m.userData && m.userData.close; if (!c || S.noCloseUp || !m.map || !m.map.image) return m; const im = m.map.image, W = im.width, H = im.height, t = closeTile(c.kind).tile, step = c.flat / W / (t.metres / t.w * (c.grain || 1)), f = Math.max(1, Math.round(step)), n = Math.floor(t.w / f), small = new Float32Array(n * n * 4), rep = c.flat / (t.metres * (c.grain || 1)), on = c.strong === undefined ? 1 : c.strong;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < 4; k++) { let s = 0; for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) s += t.data[((y * f + b) * t.w + x * f + a) * 4 + k]; small[(y * n + x) * 4 + k] = s / (f * f); }
    const cvOf = i => { const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d"); g.drawImage(i, 0, 0, W, H); return [cv, g, g.getImageData(0, 0, W, H)]; }, [cv, g, d] = cvOf(im), rl = m.normalMap && m.normalMap.image ? cvOf(m.normalMap.image) : null, D = d.data, R = rl && rl[2].data;
    // (light is measured in the eye's scale in the picture and in the lamp's on the page: a share r there is r to the 1/2.2 here)
    const lut = new Float32Array(512); for (let i = 0; i < 512; i++) lut[i] = Math.pow(Math.max(0, 1 + on * (i / 2 / 128 - 1)), 1 / 2.2);
    for (let j = 0; j < H; j++) { const ty = Math.floor(((j + 0.5) / H * rep % 1) * n); for (let i = 0; i < W; i++) { const q = (j * W + i) * 4, s = (ty * n + Math.floor(((i + 0.5) / W * rep % 1) * n)) * 4, k = lut[Math.min(511, Math.round(small[s] * 2))]; D[q] *= k; D[q + 1] *= k; D[q + 2] *= k;
      if (R) { const z = Math.max(0.2, R[q + 2] / 127.5 - 1), a = (R[q] / 127.5 - 1) / z - on * 4 * (small[s + 2] / 255 - 0.5), b = (R[q + 1] / 127.5 - 1) / z + on * 4 * (small[s + 3] / 255 - 0.5), l = Math.hypot(a, b, 1); R[q] = 127.5 + 127.5 * a / l; R[q + 1] = 127.5 + 127.5 * b / l; R[q + 2] = 127.5 + 127.5 / l; } } }
    g.putImageData(d, 0, 0); if (rl) rl[1].putImageData(rl[2], 0, 0); const o = new THREE.MeshStandardMaterial({ name: m.name, color: m.color, roughness: ClothCore.CLOTHS[c.kind].rough, metalness: 0, side: m.side }), tx = (v, like) => { const x = new THREE.CanvasTexture(v); x.flipY = like.flipY; x.encoding = like.encoding; return x; };
    o.map = tx(cv, m.map); if (rl) { o.normalMap = tx(rl[0], m.normalMap); o.normalScale.copy(m.normalScale); } o.userData.cloth = { kind: c.kind, metresAcross: c.flat, grain: c.grain || 1 }; return o;
  }
  function garmentLook(p, pic) {
    const g = p.garment; if (!g) return;
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(g.painted ? "#ffffff" : g.color || "#8a7a60"), roughness: 0.9, side: THREE.DoubleSide });
    if (g.painted) { const cv = document.createElement("canvas"); cv.width = cv.height = g.picSize || 2048; const cx = cv.getContext("2d");
      if (pic) cx.putImageData(new ImageData(new Uint8ClampedArray(pic.data.buffer || pic.data), pic.w, pic.h), 0, 0); else { cx.fillStyle = g.color || "#8a7a60"; cx.fillRect(0, 0, cv.width, cv.height); }
      const tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.encoding = THREE.sRGBEncoding; m.map = tex; m.userData.paintCanvas = cv;
      // (a made cloth's threads and creases as a picture of slopes, which goes out with the file; flag noClothRelief)
      if (pic && pic.normal && !S.noClothRelief) { const nc = document.createElement("canvas"); nc.width = pic.w; nc.height = pic.h; nc.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pic.normal.buffer || pic.normal), pic.w, pic.h), 0, 0); reliefOn(m, nc); } }
    if (g.close) { const c = closeUpOf(p); if (c) { m.userData.close = c; closeUpOn(m); } }
    p.mesh.material = m;
  }
  // a worn piece given its finished place (world points): kept as a solid with no placement of its own
  function placeWorn(q, W) {
    if (q.cloth) { q.cloth = null; q.proxy = null; q.bind = null; } q.role = "solid";
    q.mesh.geometry = q.mesh.geometry.clone();   // (a new geometry, so Ctrl+Z puts the piece's own back)
    q.mesh.position.set(0, 0, 0); q.mesh.quaternion.identity(); q.mesh.scale.setScalar(1); q.aside = false; q.mesh.updateMatrixWorld();
    const inv = q.mesh.parent.matrixWorld.clone().invert(), v = new THREE.Vector3(), X = q.mesh.geometry.attributes.position.array;
    for (let i = 0; i < X.length; i += 3) { v.set(W[i], W[i + 1], W[i + 2]).applyMatrix4(inv); X[i] = v.x; X[i + 1] = v.y; X[i + 2] = v.z; }
    q.base = new Float32Array(X); q.mesh.geometry.attributes.position.needsUpdate = true; q.mesh.geometry.computeVertexNormals(); q.mesh.geometry.computeBoundingSphere();
    q.solidVersion = (q.solidVersion || 0) + 1; q.solid = null;
  }
  async function newGarment(p) {
    if (!p) { toast("Pick the cut garment first.", 2000); return null; }
    if (p.role === "body") { toast("Pick a garment, not the body.", 2000); return null; }
    if (p.garment) { toast(p.name + " is already a new garment. Ctrl+Z goes back to the cut.", 3000); return null; }
    if (S.garmentBusy) { toast("A garment is being made already.", 2000); return null; }
    { const ck = ClothCore.pick(bandDye(p)); S.madeClothNow = null; if (ck) { try { S.madeClothNow = await paintedCloth(p, await madeCloth(p, ck)); } catch (e) { toast("The cloth could not be made: " + e.message + ".", 4000); return null; } } }
    if (bandDye(p) !== null && !S.madeClothNow) { try { await loadBandSwatch(); } catch (e) { toast("The band's cloth could not be read: " + e.message, 4000); return null; } }
    const inp = garmentInput(p); if (!inp) { toast("A new garment is cut to a body: open the body too.", 3000); return null; }
    S.garmentBusy = true; $("making").hidden = false; $("newGarment").disabled = true; makingNote("Making a new " + p.name + ": starting…", 0);
    try {
      // the type is confirmed once and kept with the cut: until it is, the cut is read on its own and the card asks before
      // anything is hung (a shoulder under a pelt reads "not sure"; Tobb's tunic came out a toga). Flag S.noTypeCard skips it
      // a labelled cut (its MeshShears label) picks its pattern with no card; a label with no pattern yet says so
      const lab = p.opts.gTypeConfirmed ? null : FitCore.garmentByName(p.name);
      if (lab && lab.missing) { toast("MeshTailor has no " + lab.family + " pattern yet (only tunics, shirts, dresses, togas, robes and skirts), so nothing was made.", 4000); return null; }
      // (a cut labelled Robe is made from the index's long robe, sleeves and all; flag noRobeLabel, break robelabel)
      if (lab && /robe/.test(lab.label) && !p.opts.pattern && !S.noRobeLabel) { try { await loadPattern("long_robe"); p.opts.pattern = "long_robe"; } catch (e) {} }
      if (lab) { p.opts.gType = lab.shoulders; p.opts.gTypeConfirmed = true; p.opts.gTypeFrom = "label"; inp.shoulders = lab.shoulders; if (S.sel === p) $("gType").value = lab.shoulders; markDirty(); }
      if (!p.opts.gTypeConfirmed && !S.noTypeCard) {
        makingNote("Reading the " + p.name + "…", 0.02); const tr = performance.now();
        const rd = (await runGarment(Object.assign({}, inp, { readOnly: true, finish: null }))).read; S.lastTypeRead = { secs: +((performance.now() - tr) / 1000).toFixed(1), type: rd.type, notes: rd.notes };
        $("making").hidden = true;
        // (the family comes first: the tunic family (tunics, shirts, dresses, togas, robes) and skirts are made; trousers or an open
        // front is said so and nothing is made, as for a label with no pattern yet (cloth plan stage 5; flag noFamilyRead, break familyread))
        const fam = rd.family; S.lastFamily = fam;
        if (fam && fam.family !== "tunic" && fam.family !== "skirt" && !S.noFamilyRead) { const nm = { trousers: "trousers", open: "open-front garment (a coat or open robe)" }[fam.family] || fam.family;
          toast("The " + p.name + " reads as a " + nm + ": " + fam.why.join("; ") + ". MeshTailor has no pattern for that yet (only tunics, shirts, dresses, togas, robes and skirts), so nothing was made. If it is one of those, name it so in MeshShears.", 7000); return null; }
        const pick = await typeCard(p, rd); if (!pick) { toast("Nothing was made. The " + p.name + " is as it was.", 2500); return null; }
        if (!S.pieces.includes(p)) return null;
        p.opts.gType = pick; p.opts.gTypeConfirmed = true; inp.shoulders = pick; if (S.sel === p) $("gType").value = pick; markDirty();
        $("making").hidden = false; makingNote("Making a new " + p.name + ": starting…", 0);
      }
      // unlabelled accessories are asked about once (their guess picked), labelled ones never (flag S.noKindCard skips it)
      const unl = S.pieces.filter(q => q !== p && q.role !== "body" && q.role !== "hidden" && !q.aside && !q.garment && !q.opts.kind && !FitCore.kindByName(q.name) && !FitCore.garmentByName(q.name) && q.name !== garmentPaintName(p));
      if (unl.length && !S.noKindCard) { $("making").hidden = true; const ks = await kindCard(unl); if (!ks) { toast("Nothing was made. Pick what each piece is, or set it to Leave alone.", 3000); return null; }
        pushUndo("Kinds of " + unl.length + " pieces"); unl.forEach((q, i) => { q.opts.kind = ks[i]; }); markDirty(); $("making").hidden = false; Object.assign(inp, garmentInput(p)); }
      const color = cutColour(p), t0 = performance.now(), name = p.name;
      const rr = await runGarment(inp, (text, frac) => { const el = performance.now() - t0; S.garmentStep = { text, frac };
        makingNote("New " + name + ": " + text + (frac > 0.04 ? ", " + fmtLeft(el * (1 - frac) / frac) : "") + ". You can keep working.", frac); });
      const r = rr.g, fin = rr.fin || null;
      if (!S.pieces.includes(p)) { toast("The new " + name + " was made, but the cut was removed meanwhile, so nothing was changed.", 4000); return null; }
      pushUndo("New garment: " + p.name);
      // (the new garment is made on the body, wherever its cut was waiting)
      p.mesh.position.set(0, 0, 0); p.mesh.quaternion.identity(); p.mesh.scale.setScalar(1); p.aside = false;
      p.mesh.updateMatrixWorld(); const inv = p.mesh.matrixWorld.clone().invert(), v = new THREE.Vector3(), P = new Float32Array(r.x.length);
      for (let i = 0; i < P.length; i += 3) { v.set(r.x[i], r.x[i + 1], r.x[i + 2]).applyMatrix4(inv); v.toArray(P, i); }
      if (fin) { const Q = fin.pack.P, P2 = new Float32Array(Q.length); for (let i = 0; i < Q.length; i += 3) { v.set(Q[i], Q[i + 1], Q[i + 2]).applyMatrix4(inv); v.toArray(P2, i); }
        setPieceGeometry(p, { P: P2, UV: fin.pack.U, T: fin.pack.T, groups: [[0, fin.pack.T.length, 0]] }); }
      else setPieceGeometry(p, { P, UV: r.uv, T: r.T, groups: [[0, r.T.length, 0]] });
      // the type is kept with the cut from now on (read once if it was left to the cut)
      if (!p.opts.gType) p.opts.gType = r.type.shoulders;
      p.garment = { from: p.name, type: r.type.shoulders, guessed: r.type.guessed, sure: r.type.sure !== false, readNotes: (r.report && r.report.readNotes) || [], fit: p.opts.gFit || 0, fine: inp.fine, color, report: r.report, pattern: r.pattern, secs: +((performance.now() - t0) / 1000).toFixed(1),
        fitReports: fin && fin.reports ? fin.reports : [], belt: r.belt || null, painted: !!(fin && fin.picture), paintPlaced: fin && fin.picture ? fin.picture.placed || null : null, paintFrom: fin && fin.picture ? garmentPaintName(p) : null, picSize: fin && fin.picture ? fin.picture.w : 0, paintApart: fin && fin.picture ? fin.picture.d95 : null, finished: [] };
      // (metres across the garment's picture, by the pack's own layout: what the close-up needs to lie at its real size)
      if (S.madeClothNow && S.madeClothNow.plain && fin && fin.picture) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < r.uv.length; i += 2) { x0 = Math.min(x0, r.uv[i]); x1 = Math.max(x1, r.uv[i]); y0 = Math.min(y0, r.uv[i + 1]); y1 = Math.max(y1, r.uv[i + 1]); } p.garment.close = { kind: S.madeClothNow.kind, flat: Math.max((x1 - x0) * 2.08, (y1 - y0) * 1.04) / S.unit }; }
      garmentLook(p, fin && fin.picture);
      if (fin) { const fp = finishParts(p), fi = inp.finish; let ri = 0; [[fp.belts, fin.belts, fi.belts], [fp.boots, fin.boots, fi.boots], [fp.gear, fin.gear, fi.gear.map(x => x.P)]].forEach(([qs, Ws, Src]) => qs.forEach((q, k) => { const rep = Ws[k] ? p.garment.fitReports[ri] : null; if (rep) { rep.piece = q.name; ri++; }
          if (Ws[k]) { const kind = pieceKind(q), rigid = Ws === fin.gear ? !!fi.gear[k].rigid : false; placeWorn(q, Ws[k]); q.fit = { kind, rigid, src: Src[k], method: rep ? rep.method : null, report: rep || null }; p.garment.finished.push(q.name); } else if (Ws === fin.gear) { q.role = "hidden"; (p.garment.leftOff = p.garment.leftOff || []).push(q.name); } }));
        const pn = p.garment.paintFrom, src = pn && pn !== p.name ? S.pieces.find(q => q.name === pn) : null; if (src && !S.keepPaintSource) src.role = "hidden"; }
      if (S.live === p) setLive(null); p.role = "cloth"; afterPiecesChanged(false); ensureCloth(p); applyPieceOpts(p);
      // a skirt has no shoulders to hang from: its waist edge is pinned, as its tie would hold it, so it does not slide down
      // when the live cloth wakes (it went 6 to 9 cm; Clear pins lets it go; flag noWaistPins, break waistpins)
      if (r.pattern.skirt && p.cloth && !S.noWaistPins) { const c = p.cloth; for (let i = 0; i < c.n; i++) if (v.set(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]).applyMatrix4(p.mesh.matrixWorld).y > r.pattern.waistY - 0.003 * S.unit) c.pin[i] = 1; }
      // (a wrap's tie, a sash, a cape's pin and a hood's crown are held the same way)
      if (r.pattern.pins && p.cloth && !S.noWaistPins) { const c = p.cloth, near = new Set(), key = (x, y, z) => [x, y, z].map(q => Math.round(q / (0.002 * S.unit))).join(); for (const q of r.pattern.pins) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) near.add([q[0], q[1], q[2]].map((w, k) => Math.round(w / (0.002 * S.unit)) + [a, b, d][k]).join());
        for (let i = 0; i < c.n; i++) { v.set(c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]).applyMatrix4(p.mesh.matrixWorld); if (near.has(key(v.x, v.y, v.z))) c.pin[i] = 1; } }
      writeMesh(p, true); wearFittedOver(p);
      // a sash pulled tight presses down the cloth it goes over (GarmentCore.pressUnder; flag noSashPress)
      if (p.opts.pattern === "sash" && p.cloth && !S.noSashPress) { const wx = q => { const o = new Float32Array(q.cloth.x); q.mesh.updateMatrixWorld(); for (let i = 0; i < o.length; i += 3) { v.fromArray(o, i).applyMatrix4(q.mesh.matrixWorld); v.toArray(o, i); } return o; }, sash = { x: wx(p), T: new Uint32Array(p.mesh.geometry.index.array) }; let k = 0;
        for (const q of S.pieces) if (q !== p && q.garment && q.role === "cloth" && !q.aside && q.cloth && q.opts.pattern && GarmentCore.layerOf(q.opts.pattern) < GarmentCore.layerOf("sash")) { const X = wx(q), m = GarmentCore.pressUnder(X, sash, S.unit); if (!m) continue; k += m; const inv = new THREE.Matrix4().copy(q.mesh.matrixWorld).invert(); for (let i = 0; i < X.length; i += 3) { v.fromArray(X, i).applyMatrix4(inv); v.toArray(X, i); } q.cloth.x.set(X); q.cloth.prev.set(X); writeMesh(q, true); } p.garment.pressed = k; }
      S.asleep = true; S.still = 0; S.colDirty = true; refreshPieceCard(); markDirty(); if (S.pieces.some(q => q.fit)) noteFitShape();
      const rep = r.report;
      toast("New " + p.name + ": " + (p.opts.pattern ? "from its drawn pattern" : { two: "two shoulders", one: "one shoulder", skirt: "a skirt" }[r.type.shoulders]) + (p.garment.painted && p.garment.paintFrom ? ", painted from " + p.garment.paintFrom : "") + (p.garment.finished.length ? ", " + p.garment.finished.join(", ") + " fitted onto it" : "") + (p.garment.leftOff ? ", " + p.garment.leftOff.join(", ") + " left off (" + garmentWearer() + ": belt and boots only)" : "") + ", " + rep.n.toLocaleString("en-US") + " points, " + rep.inside + " inside the body, " + rep.cross + " folded through itself, stretch " + (rep.strain95 * 100).toFixed(1) + "%. Ctrl+Z goes back to the cut.", 6000);
      return p.garment;
    } catch (e) { toast(e.message === "stopped" ? "Stopped. The cut is as it was." : "The new garment could not be made: " + e.message, 5000); return null; }
    finally { S.garmentBusy = false; S.garmentStop = null; $("making").hidden = true; $("newGarment").disabled = false; }
  }
  $("newGarment").addEventListener("click", () => newGarment(S.sel));
  // Clothe: a tunic or a toga on the body from our own references, never a made-up shape (Joel 1 Dec: "how are we just making
  // things up when we hhave references"). A tunic is Tobb's tunic (with his belt line); a toga is the one-cloth toga cut in
  // Marvelous Designer from the developer's one-shoulder sketch, on the boy. The reference is put on the loaded body by its
  // marks (floor, armpit, neck) and its paint kept, then made like any new garment from that cut, read on the body it was
  // made on and graded to this one (heights by the body's marks, widths by girth): in the background with the bar and Stop,
  // belts, boots and gear fitted onto it
  const MADE_CLOTHS = Object.keys(ClothCore.CLOTHS).concat("own");
  function clotheDyeRow() { const v = $("clothePaint").value; $("clotheDyeRow").hidden = $("clothePaintRow").hidden = !MADE_CLOTHS.includes(v); $("clotheOwnRow").hidden = v !== "own"; $("clotheOwnName").textContent = S.ownCloth ? S.ownCloth.name : "No picture yet."; }
  // your own cloth picture, kept at 1024 pixels at most (it stays on this computer, and in the fitting you save)
  function ownCloth(f) { return new Promise(res => { const im = new Image(), url = URL.createObjectURL(f); im.onerror = () => { URL.revokeObjectURL(url); toast("That picture could not be opened.", 3000); res(null); };
    im.onload = () => { URL.revokeObjectURL(url); const k = Math.min(1, 1024 / Math.max(im.width, im.height)), cv = document.createElement("canvas"); cv.width = Math.max(2, Math.round(im.width * k)); cv.height = Math.max(2, Math.round(im.height * k)); cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
      S.ownCloth = { name: f.name, url: cv.toDataURL("image/jpeg", 0.92) }; clotheDyeRow(); res(S.ownCloth); }; im.src = url; }); }
  // the card's choice put on the piece that is about to be made
  function clothePaintOnto(p) { const v = S.clothePaint; if (!v) return; if (!MADE_CLOTHS.includes(v)) { p.opts.band = v; return; }
    p.opts.band = v + ":" + (S.clotheDye || (v === "own" ? "undyed" : "red_ochre")); p.opts.worn = S.clotheWorn !== false; p.opts.mud = +S.clotheMud || 0; if (v === "own" && S.ownCloth) { p.opts.clothPic = S.ownCloth.url; p.opts.clothPicWide = S.ownClothWide || 20; } }
  // Clothe's garments made from drawn patterns (patterns/<key>.js), as a picture each to pick from (docs/img/garments/<key>.jpg,
  // tools/make_garment_pictures.js): [key, button id, name, what it is, the piece's name]
  const GARMENTS = [["t_tunic", "clotheTunic", "T-tunic", "Knee length, long sleeves", "Tunic"], ["shift", "clotheDress", "Shift dress", "Mid-calf, elbow sleeves", "Dress"], ["long_robe", "clotheRobe", "Long robe", "Floor length, bell sleeves", "Robe"],
    ["roman_tunic", "clotheRoman", "Roman tunic", "Wide, belted, no sleeves", "Roman tunic"], ["wrap_mantle", "clotheToga", "Toga", "One piece of cloth, no seams", "Toga", { hem: 0.22 }], ["chiton", "clotheChiton", "Chiton", "Greek, floor length, belted", "Chiton"], ["tabard", "clotheTabard", "Tabard", "Open sides, worn over clothes", "Tabard"], ["tank_top", "clotheTank", "Tank top", "Close fitting, hip length", "Tank top"],
    ["trousers", "clotheTrousers", "Trousers", "Waist to ankle, straight leg", "Trousers"], ["leggings", "clotheLeggings", "Leggings", "Close fitting, waist to ankle", "Leggings"],
    ["wrap_skirt", "clotheWrap", "Wrap skirt", "Wound round, slanted hem", "Wrap skirt", { hem: 0.37, slant: 0.1 }], ["one_strap", "clotheOneStrap", "One-strap top", "Short, one shoulder bare", "One-strap top", { hem: 0.64, crop: true, oneShoulder: true }, "tank_top"],
    ["sash", "clotheSash", "Sash", "Goes on over the rest", "Sash", { wide: 0.05 }], ["shoulder_cape", "clotheCape", "Shoulder cape", "Half circle, pinned in front", "Shoulder cape"], ["hood_with_cape", "clotheHood", "Hood", "Medieval, with a short cape", "Hood"], ["roman_cloak", "clotheCloak", "Long cloak", "Roman, pinned at the throat", "Cloak", { hem: 0.1 }], ["apron", "clotheApron", "Apron", "With a bib, tied at the waist", "Apron", { hem: 0.27 }], ["fitted_hood", "clotheFitHood", "Fitted hood", "Sewn to the neckline of a coat", "Fitted hood"], ["gored_cap", "clotheCap", "Cap", "Six gores, to the head", "Cap"],
    ["hide_shoe", "clotheShoe", "Hide shoes", "One piece, laced, as dug up", "Hide shoes"], ["hide_boot", "clotheBoot", "Hide boots", "To mid-calf, trousers tucked in", "Hide boots", { to: 0.2 }], ["hide_sandal", "clotheSandal", "Sandals", "A sole and thongs", "Sandals"]];
  // whole outfits, a base for each climate (GarmentCore.OUTFITS), a button each; the man's, the woman's or the child's by the body
  const OUTFIT_ABOUT = { temperate: "Belted tunic or dress", grassland: "Full tunic, sash, trousers, tall cap", hot_dry: "Wide robe, belted, hood", hot_wet: "One-piece toga, tie, cap", mountain: "Tunic, leggings, wraps, cape, cap", cold_forest: "Hide coat, trousers, fur hood" };
  (() => { for (const key in GarmentCore.OUTFITS) { const b = document.createElement("button"); b.id = "outfit_" + key; b.className = "garment"; const im = document.createElement("img"); im.src = "docs/img/outfits/" + key + ".jpg"; im.alt = ""; im.loading = "lazy"; const n = document.createElement("b"), w = document.createElement("span"); n.textContent = GarmentCore.OUTFITS[key].name; w.textContent = OUTFIT_ABOUT[key] || ""; b.append(im, n, w); $("outfitGrid").append(b); } })();
  for (const [id, of] of [["outfitJob", GarmentCore.JOBS], ["outfitAge", GarmentCore.AGES]]) for (const k in of) { const o = document.createElement("option"); o.value = k; o.textContent = of[k]; $(id).append(o); }
  (() => { for (const [key, id, name, what] of GARMENTS) { const b = document.createElement("button"); b.id = id; b.className = "garment"; const im = document.createElement("img"); im.src = "docs/img/garments/" + key + ".jpg"; im.alt = ""; im.loading = "lazy"; const n = document.createElement("b"), w = document.createElement("span"); n.textContent = name; w.textContent = what; b.append(im, n, w); $("clotheGrid").append(b); } })();
  function clotheCard() {
    return new Promise(res => { const box = $("clotheCard"); box.hidden = false; S.clotheCardOpen = true;
      const done = v => { box.hidden = true; S.clotheCardOpen = false; $("clotheRefTunic").onclick = $("clotheRefDress").onclick = $("clotheRefToga").onclick = $("clotheCancel").onclick = null; for (const g of GARMENTS) $(g[1]).onclick = null; for (const k in GarmentCore.OUTFITS) $("outfit_" + k).onclick = null; res(v); };
      const cp = $("clothePaint"); cp.value = S.clothePaint || ""; cp.onchange = () => { S.clothePaint = cp.value || null; try { localStorage.setItem("meshtailor:clothePaint", cp.value); } catch (e) {} if (cp.value === "own") { dy.value = "undyed"; keep(); } clotheDyeRow(); };
      if (S.clotheDye === undefined) S.clotheDye = "red_ochre"; const dy = $("clotheDye"), dc = $("clotheDyeColour"), keep = () => { S.clotheDye = dy.value === "custom" ? dc.value : dy.value; dc.hidden = dy.value !== "custom"; };
      if (S.clotheDye[0] === "#") { dy.value = "custom"; dc.value = S.clotheDye; } else dy.value = S.clotheDye; dy.onchange = dc.oninput = keep; keep(); $("clotheWorn").checked = S.clotheWorn !== false; $("clotheWorn").onchange = () => { S.clotheWorn = $("clotheWorn").checked; };
      for (const [id, k] of [["clotheBorder", "clotheBorder"], ["clotheInk", "clotheInk"], ["clotheMud", "clotheMud"]]) { if (S[k] !== undefined) $(id).value = S[k]; $(id).onchange = () => { S[k] = $(id).value; }; } $("clotheHand").checked = S.clotheHand === true; $("clotheHand").onchange = () => { S.clotheHand = $("clotheHand").checked; };
      $("clotheOwnPick").onclick = () => $("clotheOwnFile").click(); $("clotheOwnFile").onchange = e => { const f = e.target.files[0]; if (f) ownCloth(f); e.target.value = ""; }; $("clotheOwnWide").onchange = () => { S.ownClothWide = Math.max(1, Math.min(300, +$("clotheOwnWide").value || 20)); };
      // (a profession's outfit in the climate picked, in one of the two ages; no profession: the climate's plain base outfit)
      { const oj = $("outfitJob"), oa = $("outfitAge"), show = () => { oa.disabled = !oj.value; }; oj.value = S.outfitJob || ""; oa.value = S.outfitAge || "stone"; oj.onchange = () => { S.outfitJob = oj.value; show(); }; oa.onchange = () => { S.outfitAge = oa.value; }; show(); }
      clotheDyeRow();
      for (const [key, id] of GARMENTS) $(id).onclick = () => done(key); for (const k in GarmentCore.OUTFITS) $("outfit_" + k).onclick = () => done("outfit:" + k); $("clotheRefTunic").onclick = () => done("tunic"); $("clotheRefDress").onclick = () => done("dress"); $("clotheRefToga").onclick = () => done("toga"); $("clotheCancel").onclick = () => done(null);
      // (the pattern the figure's own garment is labelled with is offered first: a piece cut as Dress in MeshShears offers the
      // dress; flag noPatternByLabel, break patternlabel)
      const want = S.noPatternByLabel ? "tunic" : clothePatternOf(); ["Tunic", "Dress", "Robe", "Toga"].forEach(k => $("clothe" + k).classList.toggle("primary", k.toLowerCase() === want)); $("clothe" + want[0].toUpperCase() + want.slice(1)).focus({ preventScroll: true }); document.querySelector(".clothegrids").scrollTop = 0; });
  }
  // which built-in pattern the figure's own garment asks for, by its label: dress (dress, gown, frock), toga (one shoulder), else tunic
  function clothePatternOf() {
    for (const q of S.pieces) { if (q.role === "body" || q.role === "hidden" || q.garment) continue; const g = FitCore.garmentByName(q.name); if (!g || g.missing) continue;
      if (g.family !== "tunic") continue; if (g.shoulders === "one") return "toga"; if (/robe/.test(g.label) && !S.noRobeLabel) return "robe"; if (/dress|gown|frock/.test(g.label)) return "dress"; return "tunic"; }
    return "tunic";
  }
  const CLOTHE_REFS = {
    tunic: { files: [["test_model/tobb_body.js", "Tobb_body.glb"], ["test_model/tobb_pieces.js", "Tobb_hunter_test_model_all_pieces.glb"]], body: m => m.f === 0, cut: m => m.f === 1 && m.mesh.name === "Tunic", extras: m => m.f === 1 && m.mesh.name === "Belt",
      // (his other pieces lay over the tunic and left their colour on its picture: belt and strap lines, the pelt's shadow)
      over: m => m.f === 1 && !/^(Tunic|underwear|Boots)/.test(m.mesh.name) },
    // (Mara's dress, cut in MeshShears from her painted Meshy figure, on her MakeHuman body; her belt marks the waist; her strap,
    // bag, herbs and belt lay over it and left their colour on its picture)
    dress: { files: [["test_model/mara_dress.js", "Mara_dress_reference.glb"]], body: m => m.mesh.name === "Mara_body", cut: m => m.mesh.name === "Dress", extras: m => m.mesh.name === "Belt",
      over: m => /^(Strap|Bag|Herbs|Belt)$/.test(m.mesh.name) },
    toga: { files: [["test_model/boy_toga.js", "Boy_toga_reference.glb"]], body: m => m.k === 0, cut: m => m.k === 1, extras: () => false, over: () => false, pushOut: 0.004 } };
  async function clotheRef(kind) {
    const R = CLOTHE_REFS[kind], M = window.MeshTailorTestModel || {}, all = [];
    for (const [src, key] of R.files) if (!(window.MeshTailorTestModel || {})[key]) await testScript(src);
    for (let f = 0; f < R.files.length; f++) { const key = R.files[f][1], b = atob(window.MeshTailorTestModel[key]), u8 = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i);
      const sc = await parseFile(new File([u8], key), []); sc.updateMatrixWorld(true); let k = 0; sc.traverse(o => { if (o.isMesh) all.push({ f, k: k++, mesh: bakeMesh(o) }); }); }
    const one = t => { const m = all.find(t); if (!m) throw new Error("the reference is missing a part"); return m.mesh; }, pos = m => new Float32Array(m.geometry.attributes.position.array);
    const body = one(R.body), cut = one(R.cut), extras = all.filter(R.extras).map(m => pos(m.mesh));
    return { body: { P: pos(body), T: new Uint32Array(body.geometry.index.array) }, cutMesh: cut, cut: pos(cut), extras, over: all.filter(R.over).map(m => pos(m.mesh)), pushOut: R.pushOut || 0 };
  }
  // How close for a garment from Clothe (16 Dec 2026, Joel: "fitting clothes tighter all around ... the baseline we have atm is
  // pretty loose"): the tightest setting, of 0/25/50/75/100 measured on a man, a woman and a child, at which 95% of the cloth
  // stays under about 5% stretch. Room over the body then: tunic chest 9-14 cm, hip 10 cm (was 14-17 and 13-16); toga waist and
  // hip 16 cm (was 21); dress hip 7-8 cm (was 9); robe chest 8-11, waist 14, hip 10-11 cm (was 17, 41-44, 23-37). The slider
  // still moves it either way (flag noClotheFit: made as loose as the reference; break fitdefault)
  const CLOTHE_FIT = { tunic: 50, toga: 25, dress: 25, long_robe: 75, t_tunic: 50, shift: 50, tank_top: 50 };
  async function clothe(kind) {
    const body = S.pieces.find(q => q.role === "body"); if (!body) { toast("Open a body first, or start from a new body.", 3000); return null; }
    if (S.garmentBusy) { toast("A garment is being made already.", 2000); return null; }
    kind = kind || await clotheCard(); if (!kind) return null;
    // (a tunic and a dress from the pattern index's own T-tunic and shift, 22 Dec 2026, Joel's card "Remake both from our patterns";
    // "tunic" and "dress" are the two cut from the test model's figures, kept under their own names)
    if (kind.startsWith("outfit:")) return clotheOutfit(kind.slice(7));
    if (kind === "robe") kind = "long_robe"; if (GARMENTS.some(g => g[0] === kind)) return clotheFromPattern(kind);
    const name = kind === "toga" ? "Toga" : kind === "dress" ? "Dress" : "Tunic";
    showLoading("Putting the reference " + name.toLowerCase() + " on the body…"); await new Promise(r => setTimeout(r, 30));
    let ref, warped;
    try { ref = await clotheRef(kind);
      // the reference is brought to this body's height (the file's own units do not matter), then put on it by its marks
      const sf = bodySurf(body), hOf = P => { let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return hi - lo; };
      const s = hOf(sf.P) / hOf(ref.body.P), sc = P => { for (let i = 0; i < P.length; i++) P[i] *= s; return P; };
      sc(ref.body.P); sc(ref.cut); ref.extras.forEach(sc); ref.over.forEach(sc);
      const u = S.unit, RF = new D.BodyField(ref.body.P, ref.body.T, 0.01 * u, 0.15 * u);
      if (ref.pushOut) RF.pushOut(ref.cut, ref.pushOut * u);   // (the MD toga dips up to 1 cm into the boy at the shoulder)
      const BF = new D.BodyField(sf.P, sf.T, 0.01 * u, 0.15 * u);
      warped = GarmentCore.warpToBody(GarmentCore.bodyLandmarks(RF, u, ref.body.P), GarmentCore.bodyLandmarks(BF, u, sf.P), [ref.cut]).pts[0]; }
    catch (e) { hideLoading(); toast("The " + name.toLowerCase() + " could not be put on this body: " + e.message, 5000); return null; }
    const m = ref.cutMesh; m.geometry.attributes.position.array.set(warped); m.geometry.attributes.position.needsUpdate = true; m.geometry.computeVertexNormals(); m.name = name;
    const n0 = S.pieces.length; await openFiles([new File([await glbOf(m)], name + ".glb")], { inPlace: true, quiet: true }); hideLoading();
    const p = S.pieces.slice(n0).find(q => q.role !== "body"); if (!p) { toast("The " + name.toLowerCase() + " could not be added.", 4000); return null; }
    p.role = "solid"; p.aside = false; p.opts.gType = kind === "toga" ? "one" : "two"; clothePaintOnto(p);
    if (p.opts.gFit === undefined && !S.noClotheFit) p.opts.gFit = CLOTHE_FIT[kind] || 0;
    if (!S.noClotheRef) p.refCut = { cut: ref.cut, from: ref.body, extras: ref.extras, over: ref.over };   // (flag noClotheRef: the cut read as it lies on this body)
    select(p);
    const r = await newGarment(p);
    if (!r && S.pieces.includes(p) && !p.garment) { root.remove(p.mesh); S.pieces = S.pieces.filter(q => q !== p); afterPiecesChanged(false); }
    return r;
  }
  // Clothe from a pattern of the pattern index (the long robe; Joel 4 Dec): there is no reference cut, so the new garment is
  // made in place of the figure's own garment cut (its paint, its belt), or of a plain stand-in when it has none, from the
  // pattern drafted for the index body nearest this one and sized to it (in the background, like any new garment)
  async function loadPattern(key) { if (!(window.MeshTailorPatterns || {})[key]) await testScript("patterns/" + key + ".js"); return window.MeshTailorPatterns[key]; }
  async function clotheFromPattern(name, o) {
    if (ShoeCore.KINDS[name]) return clotheShoes(name);
    o = o || {}; const entry = GARMENTS.find(g => g[0] === name) || [], key = entry[6] || name, tailor = o.tailor || entry[5] || null;
    try { await loadPattern(key); } catch (e) { toast("The " + key.replace(/_/g, " ") + " pattern could not be read: " + e.message, 4000); return null; }
    let p = o.fresh || Math.floor(GarmentCore.layerOf(key)) !== 2 ? null : S.pieces.find(q => q.role !== "body" && q.role !== "hidden" && !q.garment && (FitCore.garmentByName(q.name) || {}).family === "tunic");
    if (!p) { const g = new THREE.BoxGeometry(0.3 * S.unit, 0.6 * S.unit, 0.2 * S.unit), m = new THREE.Mesh(g.toNonIndexed(), new THREE.MeshStandardMaterial({ color: 0x8a5a3a })); const nm = entry[4] || "Garment"; m.name = nm;
      const n0 = S.pieces.length; await openFiles([new File([await glbOf(m)], nm + ".glb")], { inPlace: true, quiet: true }); p = S.pieces.slice(n0).find(q => q.role !== "body"); if (!p) return null; p.role = "solid"; }
    clothePaintOnto(p);
    // (a border goes on what is seen of an outfit: not on trousers, a belt or a hood; a handprint only on a chest)
    { const made = MADE_CLOTHS.includes(S.clothePaint), edge = !/trousers|leggings|shorts|sash|hood|cap$/.test(key), chest = edge && !/skirt|cape/.test(key); p.opts.border = made && edge ? S.clotheBorder || "" : ""; p.opts.ink = S.clotheInk || "chalk"; p.opts.hand = made && chest && S.clotheHand === true; }
    p.opts.pattern = key; if (tailor) p.opts.tailor = tailor; if (o.fit !== undefined) p.opts.gFit = Math.round(100 * o.fit); if (S.outfitQuick) p.opts.gQuick = true; p.opts.gType = "two"; if (!p.opts.gFit && o.fit === undefined && !S.noClotheFit) p.opts.gFit = CLOTHE_FIT[key] || 0; p.opts.gTypeConfirmed = true; p.opts.gTypeFrom = "pattern"; select(p);
    return newGarment(p);
  }
  // the fur edges, cap band, leg wraps and sash end of an outfit (TrimCore), each a piece of its own that keeps its place on the
  // garment (it is not simulated); flag noTrims
  async function sewTrims(list, made, only) {
    const body = S.pieces.find(q => q.role === "body"), sf = bodySurf(body), v = new THREE.Vector3(), at = q => { const A = new Float32Array(q.mesh.geometry.attributes.position.array); q.mesh.updateMatrixWorld(); for (let i = 0; i < A.length; i += 3) { v.fromArray(A, i).applyMatrix4(q.mesh.matrixWorld); v.toArray(A, i); } return A; };
    const trims = TrimCore.forOutfit(GarmentCore, DrapeCore, list, made.map(q => ({ x: at(q), T: new Uint32Array(q.mesh.geometry.index.array) })), { P: new Float32Array(sf.P), T: new Uint32Array(sf.T) }, S.unit), px = 1024, mpp = 0.0004;
    // (trousers tucked into boots: the garment itself lies so from now on)
    if (!S.noShoeTuck) for (const { on, tuck } of trims.tucked || []) { const q = made[on]; if (!q.cloth) continue; const X = new Float32Array(q.cloth.x), by = m => { for (let i = 0; i < X.length; i += 3) { v.fromArray(X, i).applyMatrix4(m); v.toArray(X, i); } }; by(q.mesh.matrixWorld); tuck(X); by(new THREE.Matrix4().copy(q.mesh.matrixWorld).invert()); q.cloth.x.set(X); q.cloth.prev.set(X); writeMesh(q, true); }
    for (const t of trims) { if (only && !only(t)) continue; const sw = ClothCore.makeCloth(t.cloth, { dye: t.dye, seed: 9, px, mpp }), cv = document.createElement("canvas"); cv.width = cv.height = px; const im = new ImageData(new Uint8ClampedArray(sw.cloth.data), px, px); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; cv.getContext("2d").putImageData(im, 0, 0);
      const map = new THREE.CanvasTexture(cv); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.encoding = THREE.sRGBEncoding; map.flipY = false; const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(t.x, 3)); g.setAttribute("uv", new THREE.BufferAttribute(t.uv.map(q => q / (px * mpp * S.unit)), 2)); g.setIndex(new THREE.BufferAttribute(t.T, 1)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, side: THREE.DoubleSide })); m.name = t.name; const n0 = S.pieces.length; await openFiles([new File([await glbOf(m)], t.name + ".glb")], { inPlace: true, quiet: true }); const p = S.pieces.slice(n0).find(q => q.role !== "body"); if (p) { p.role = "solid"; p.opts.kind = "none"; if (t.bend === null) p.shoes = true; else { p.trimOf = made[t.on].name; p.bendOn = made[t.bend].name; } } }
    afterPiecesChanged(false); return trims.length;
  }
  // shoes from the gallery (ShoeCore), in the card's cloth and dye when one is picked, else in hide: made to the feet, the trousers that
  // are on go into a boot (flag noShoeTuck); the ones worn before are put away
  async function clotheShoes(name) {
    const e = GARMENTS.find(g => g[0] === name), worn = S.pieces.filter(q => q.garment && q.role === "cloth" && !q.aside && q.opts.pattern && GarmentCore.layerOf(q.opts.pattern) === 0), own = MADE_CLOTHS.includes(S.clothePaint) && S.clothePaint !== "own", list = worn.length ? worn.map(q => ({ pattern: q.opts.pattern })) : [{ pattern: "bare" }];
    list[0].shoes = { kind: name, to: (e[5] || {}).to, cloth: own ? S.clothePaint : "hide", dye: own ? ClothCore.dyeOf(S.clotheDye) : [112, 84, 56] }; pushUndo(e[4]); const was = S.undo[S.undo.length - 1], old = new Set(S.pieces.map(q => q.id)); S.pieces.forEach(q => { if (q.shoes) q.role = "hidden"; });
    const n = await sewTrims(list, worn); for (const q of snapshot("").pieces) if (!old.has(q.id)) was.pieces.push(Object.assign(q, { role: "hidden" }));   // (Ctrl+Z puts the new pair away)
    const p = S.pieces.filter(q => q.shoes && q.role !== "hidden").pop(); if (p) select(p); toast(n ? e[4] + " made to these feet." : "The shoes could not be made.", 3000); return p || null;
  }
  // a whole outfit: its garments one after the other from the skin out, each hung over those before it, in the outfit's own cloth and
  // dyes (the card's Cloth choice is left as it was); with a profession picked, that profession's garb for the climate and the age
  // (flags noOutfitJob, noOutfitPaint)
  async function clotheOutfit(key) {
    const body = S.pieces.find(q => q.role === "body"), set = GarmentCore.OUTFITS[key], w = garmentWearer(), job = S.noOutfitJob ? "" : S.outfitJob || "", age = S.outfitAge || "stone", list = job ? GarmentCore.jobOutfit(key, job, age, w) : set[w] || set[/woman/.test(w || "") ? "woman" : "man"], was = [S.clothePaint, S.clotheDye, S.clotheBorder, S.clotheInk], made = [], hex = c => "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
    const called = job ? set.name + " " + (w === "child" ? "child" : GarmentCore.JOBS[job].toLowerCase()) + ", " + GarmentCore.AGES[age] : set.name;
    // (what the figure wore before, cut or made, is put away: an outfit is the whole of its clothes; Ctrl+Z brings it back)
    const off = S.pieces.filter(q => q.role !== "body" && q.role !== "hidden" && (q.garment || q.shoes || FitCore.garmentByName(q.name))); if (off.length) { pushUndo(called + " outfit"); off.forEach(q => { q.role = "hidden"; }); afterPiecesChanged(false); }
    try { for (const l of list) { S.clothePaint = l.cloth; S.clotheDye = l.dye ? hex(l.dye) : "undyed"; if (job && !S.noOutfitPaint) { S.clotheBorder = l.paint ? l.paint.kind : ""; S.clotheInk = l.paint ? hex(l.paint.ink) : was[3]; } const g = await clotheFromPattern(l.pattern, { fresh: true, fit: l.fit, tailor: l.tailor }); if (!g || !S.pieces.includes(body)) break; made.push(g); } }
    finally { [S.clothePaint, S.clotheDye, S.clotheBorder, S.clotheInk] = was; }
    if (made.length === list.length && !S.noTrims) await sewTrims(list, made.map(g => S.pieces.find(q => q.garment === g)));
    S.lastOutfit = { key, job, age: job ? age : "", made: made.length, of: list.length };
    toast(made.length === list.length ? called + " outfit: " + made.length + " garments on, from the skin out." : "The outfit (" + called + ") stopped after " + made.length + " of " + list.length + " garments. Ctrl+Z takes them off.", 5000); return made.length ? made : null;
  }
  $("clothe").addEventListener("click", () => clothe());
  // Fit accessories (fitting plan step 5): the picked piece, or every worn accessory, fitted onto the body and the new garment
  // on a core of its own, each from the place it was drawn in (a refit never drifts); one Ctrl+Z undoes the run. A soft piece
  // (pelt, strap, other soft) gets the smooth seat, falling back to the rigid seat or to as drawn when the seat would be worse
  const FIT_KINDS = ["belt", "footwear", "strap", "pelt", "gear", "soft"];
  function fitTargets(p) {
    const ok = q => q && q.role !== "body" && q.role !== "hidden" && !q.garment && FIT_KINDS.includes(pieceKind(q)) && (!S.noFitBoots || pieceKind(q) !== "footwear");   // (flag noFitBoots: boots as drawn)
    if (p) return ok(p) ? [p] : [];
    return S.pieces.filter(q => ok(q) && !q.aside && (q.role === "solid" || q.fit));
  }
  async function fitAccessories(p, o) {
    o = o || {}; const body = S.pieces.find(q => q.role === "body"); if (!body) { if (!o.auto) toast("Fitting is onto a body: open the body too.", 3000); return null; }
    if (S.garmentBusy) { if (!o.auto) toast("A garment or a fit is being made already.", 2000); return null; }
    // (o.auto: the refit after the garment changed: only the pieces fitted before, no undo step of its own (the change's
    // own Ctrl+Z takes back both))
    const list = o.auto ? fitTargets(null).filter(q => q.fit) : fitTargets(p); if (o.auto && !list.length) return null; if (!list.length) { toast(p ? (pieceKind(p) === "footwear" ? p.name + " stays as drawn (boot fitting is off)." : p.name + " is not an accessory (set What it is first).") : "There is nothing worn to fit.", 3000); return null; }
    const toWorld = (A, m) => { const W = new Float32Array(A), v = new THREE.Vector3(); for (let i = 0; i < W.length; i += 3) { v.fromArray(W, i).applyMatrix4(m); v.toArray(W, i); } return W; };
    const ptsOf = q => { q.mesh.updateMatrixWorld(); if (q.cloth && q.role === "cloth") return new Float32Array(q.mesh.geometry.attributes.position.array); return toWorld(q.mesh.geometry.attributes.position.array, q.aside ? q.mesh.parent.matrixWorld : q.mesh.matrixWorld); };
    const sf = bodySurf(body), gp = S.pieces.find(q => q.garment && q.role === "cloth");
    const pieces = list.map(q => ({ name: q.name, kind: pieceKind(q), P: q.fit && !S.noFitSrc ? new Float32Array(q.fit.src) : ptsOf(q), T: new Uint32Array(q.mesh.geometry.index ? q.mesh.geometry.index.array : []), rigid: q.fit ? q.fit.rigid : pieceKind(q) === "gear" }));
    const src = pieces.map(x => new Float32Array(x.P));
    // (pieces fitted before and not fitted now ride along as hosts only (a knife fitted alone still hangs from its fitted belt),
    // and as what a strap or pelt fitted now lies on)
    for (const q of S.pieces) if (q.fit && !list.includes(q) && q.role !== "hidden") pieces.push({ name: q.name, kind: q.fit.kind, P: new Float32Array(q.fit.src), fixed: ptsOf(q), T: new Uint32Array(q.mesh.geometry.index ? q.mesh.geometry.index.array : []) });
    // (what straps lie on besides the new garment: the worn pieces that are not accessories, as a tunic as drawn)
    const under = S.pieces.filter(q => q !== gp && q.role !== "body" && q.role !== "hidden" && !q.aside && !list.includes(q) && !FIT_KINDS.includes(pieceKind(q)) && q.mesh.geometry.index).map(q => ({ X: ptsOf(q), T: new Uint32Array(q.mesh.geometry.index.array) }));
    const inp = { fitOnly: true, u: S.unit, body: { P: sf.P, T: sf.T }, cloth: gp ? { x: ptsOf(gp), T: new Uint32Array(gp.mesh.geometry.index.array), belt: gp.garment.belt || null } : null, under, pieces };
    S.garmentBusy = true; $("making").hidden = false; makingNote("Fitting " + (list.length === 1 ? list[0].name : list.length + " pieces") + "…", 0); const t0 = performance.now();
    try {
      const r = await runGarment(inp, (text, frac) => makingNote(text + ". You can keep working.", frac));
      const alive = list.filter(q => S.pieces.includes(q)); if (!alive.length) return null;
      if (!S.noFitUndo && !o.auto) pushUndo("Fit " + (list.length === 1 ? list[0].name : list.length + " pieces"));
      const kept = []; list.forEach((q, k) => { if (!S.pieces.includes(q)) return; const rep = r.reports[k] || {}; rep.piece = q.name;
        // (following a changed garment, a piece whose new fit fell back to as drawn keeps the fit it had: a waist taken in
        // hard left Tobb's belt jumping 28 mm back to where it was drawn; flag noKeepFit: it jumps)
        if (o.auto && rep.method === "as drawn" && q.fit && q.fit.method && q.fit.method !== "as drawn" && !S.noKeepFit) { kept.push(q.name); return; }
        placeWorn(q, r.P[k]); q.fit = { kind: pieces[k].kind, rigid: pieces[k].rigid, src: src[k], method: rep.method || null, report: rep }; });
      const filled = fillUnder(alive, list.map((q, k) => alive.includes(q) ? src[k] : null).filter(Boolean));
      S.lastFit = { filled, secs: +((performance.now() - t0) / 1000).toFixed(1), reports: r.reports };
      S.colDirty = true; afterPiecesChanged(false); refreshPieceCard(); markDirty();
      wearFittedOver(gp); noteFitShape();
      if (o.auto) { S.lastFollow = { at: Date.now(), moved: alive.filter(q => !kept.includes(q.name)).map(q => q.name), kept };
        toast("The fitted pieces followed " + (gp ? gp.name : "the garment") + ": " + S.lastFollow.moved.join(", ") + (kept.length ? "; " + kept.join(", ") + " could not fit the new shape and stayed where they were" : "") + ". Ctrl+Z takes back the change and the refit together.", 4000); return r.reports; }
      const one = list.length === 1 ? r.reports[0] : null, fillNote = filled.length ? " Closed the opening the cut left under it in " + filled.join(", ") + "." : "";
      toast(one ? "Fitted " + list[0].name + ": " + fitLine(one) + "." + fillNote + " Ctrl+Z undoes it." : "Fitted " + list.length + " pieces (" + list.map((q, k) => q.name + ": " + (r.reports[k] && r.reports[k].method || "?")).join(", ") + ")." + fillNote + " Ctrl+Z undoes them all.", 6000);
      return r.reports;
    } catch (e) { toast(e.message === "stopped" ? "Stopped. Nothing was moved." : "The fit could not be made: " + e.message, 5000); return null; }
    finally { S.garmentBusy = false; S.garmentStop = null; $("making").hidden = true; }
  }
  // fill under (fitting step 9): a cut piece is open where a strap or pelt lay on it as drawn (the cut gave that cloth to the
  // strap). Once the strap is fitted off its drawn place the opening shows the skin along its edges (Tobb's tunic, 1 Dec). Each
  // opening in a worn piece that the moved pieces alone covered as drawn is closed the way Show holes' Close does it: new cloth
  // tucked under the edge, its picture taken from the cloth beside it. A made garment has no such openings and is not
  // touched. Flag noFillUnder: left open. Returns "Tunic (34 cm²)" lines
  function fillUnder(moved, srcs) {
    const body = S.pieces.find(q => q.role === "body"); if (S.noFillUnder || !body) return [];
    const soft = moved.map((q, k) => ({ q, P: srcs[k] })).filter(x => x.P && ["strap", "pelt", "soft"].includes(pieceKind(x.q))); if (!soft.length) return [];
    const u = S.unit, cs = 0.02 * u, g = new Set(), key = (x, y, z) => Math.floor(x / cs) + "," + Math.floor(y / cs) + "," + Math.floor(z / cs);
    for (const x of soft) for (let i = 0; i < x.P.length; i += 3) g.add(key(x.P[i], x.P[i + 1], x.P[i + 2]));
    const near = (X, i) => { const a = Math.floor(X[i] / cs), b = Math.floor(X[i + 1] / cs), c = Math.floor(X[i + 2] / cs);
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) if (g.has((a + da) + "," + (b + db) + "," + (c + dc))) return true; return false; };
    // (as if every strap, pelt and soft accessory worn were off: a slot partly under the pelt shows once the strap beside it moves)
    const out = [], mv = S.pieces.filter(q => q.role !== "body" && q.role !== "hidden" && !q.aside && ["strap", "pelt", "soft"].includes(pieceKind(q)));
    const bases = S.pieces.filter(b => !b.garment && b.role !== "cloth" && b.role !== "body" && b.role !== "hidden" && !b.aside && b.mesh.visible && !moved.includes(b) && !FIT_KINDS.includes(pieceKind(b)) && b.mesh.geometry.index);
    for (const b of bases) { const r = coverMapOf(b, false, mv), r0 = r && coverMapOf(b, false); if (!r || !r0 || r.S.length !== r0.S.length) continue; let area = 0;
      // (only the skin the moved pieces alone covered: seen through b without them and not with them, within 2 to 4 cm of
      // them as drawn; an opening of b's own (a neckline, a hole the cut made elsewhere) is left as it is)
      const own = new Set(); for (const pl of r0.places) for (const i of pl.ids) own.add(i);
      // (grown by 1.5 cm into the cloth round it, so the new cloth reaches under the cut's ragged edge: one sample short left
      // hairline cracks along Tobb's strap)
      const gs = 0.015 * u, sg = new Map(), sk = i => Math.floor(r.S[i * 3] / gs) + "," + Math.floor(r.S[i * 3 + 1] / gs) + "," + Math.floor(r.S[i * 3 + 2] / gs);
      for (let i = 0; i < r.S.length / 3; i++) { const k = sk(i); (sg.get(k) || sg.set(k, []).get(k)).push(i); }
      const grow = ids => { if (S.noFillGrow) return ids; const set = new Set(ids); for (const i of ids) { const a = Math.floor(r.S[i * 3] / gs), b2 = Math.floor(r.S[i * 3 + 1] / gs), c = Math.floor(r.S[i * 3 + 2] / gs);
          for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) for (const j of sg.get((a + da) + "," + (b2 + db) + "," + (c + dc)) || []) if (!set.has(j) && !own.has(j) && Math.hypot(r.S[j * 3] - r.S[i * 3], r.S[j * 3 + 1] - r.S[i * 3 + 1], r.S[j * 3 + 2] - r.S[i * 3 + 2]) <= gs) set.add(j); }
        return [...set]; };
      for (const pl of r.places) { let ids = pl.ids.filter(i => !own.has(i) && near(r.S, i * 3)); if (ids.length < 3) continue; ids = grow(ids);
        if (closeIds(b, r, ids, { quiet: true })) area += pl.area * ids.length / pl.ids.length; }
      if (area > 0) out.push(b.name + " (" + Math.round(area / (u * u) * 1e4) + " cm²)"); }
    return out;
  }
  // follow the garment (Joel 1 Dec: "What happens when i make a made garment tighter? Di i then have to manually adjust edgy
  // accessory?"): the made garment's shape is noted at each fit; when it comes to rest changed by more than 2 mm anywhere
  // (tightened, loosened, moved, pinned, made again), the pieces fitted before are fitted again onto it, with no undo step
  // of their own. Flag noFollowFit: they stay where they were
  function garmentShape() { const gp = S.pieces.find(q => q.garment && q.role === "cloth"); if (!gp) return null; return { id: gp.id, P: new Float32Array(gp.mesh.geometry.attributes.position.array) }; }
  function noteFitShape() { S.fitShape = garmentShape(); }
  function followFit() {
    if (S.noFollowFit || S.garmentBusy || S.hold || !S.fitShape) { if (S.fitRebase && !S.hold) { S.fitRebase = false; S.fitShape = garmentShape(); } return false; }
    const now = garmentShape(); if (!now) return false;
    if (S.fitRebase) { S.fitRebase = false; S.fitShape = now; return false; }
    if (!S.pieces.some(q => q.fit && q.role !== "hidden" && !q.aside)) { S.fitShape = now; return false; }
    let moved = now.id !== S.fitShape.id || now.P.length !== S.fitShape.P.length;
    if (!moved) { const lim = 0.002 * S.unit, A = now.P, B2 = S.fitShape.P; for (let i = 0; i < A.length; i += 3) if (Math.abs(A[i] - B2[i]) > lim || Math.abs(A[i + 1] - B2[i + 1]) > lim || Math.abs(A[i + 2] - B2[i + 2]) > lim) { moved = true; break; } }
    if (!moved) return false;
    S.fitShape = now; fitAccessories(null, { auto: true }); return true;
  }
  // the numbers a fit is judged by, in words
  function fitLine(m) {
    if (!m || m.inside === undefined) return (m && m.method) || "fitted";
    const mm = v => (+v).toFixed(1) + " mm", pc = v => (100 * v).toFixed(0) + "%";
    return m.method + (m.fellBack ? " (" + m.fellBack + ")" : "") + ", " + m.inside + " points inside the body, " + m.show + " spots showing through" + (m.gapP50 !== undefined ? ", gap " + mm(m.gapP50) : "") + ", stretch " + pc(m.stretchP95) + (m.pairs ? ", walls changed " + pc(m.thickP95) : "") + (m.flipped ? ", " + m.flipped + " faces turned over" : "");
  }
  $("fitWorn").addEventListener("click", () => fitAccessories(S.sel));
  $("fitAll").addEventListener("click", () => fitAccessories(null));
  $("makingStop").addEventListener("click", () => { if (S.garmentStop) { makingNote("Stopping…", 0); S.garmentStop(); } });
  $("fitKind").addEventListener("change", () => { const p = S.sel; if (!p) return; pushUndo("Kind of " + p.name); p.opts.kind = $("fitKind").value || null; refreshPieceCard(); markDirty(); });
  $("gType").addEventListener("change", () => { if (S.sel) { S.sel.opts.gType = $("gType").value || null; S.sel.opts.gTypeConfirmed = !!S.sel.opts.gType; markDirty(); } });
  // the kinds card: one row per unlabelled piece, its guess picked; resolves the kinds in order, or null on Cancel
  function kindCard(list) {
    return new Promise(res => {
      const box = $("kindCard"), rows = $("kindCardRows"); rows.innerHTML = "";
      const sels = list.map(q => { const r = document.createElement("div"); r.className = "row"; const l = document.createElement("span"); l.className = "grow"; l.textContent = q.name;
        const sel = document.createElement("select"); sel.setAttribute("aria-label", "What " + q.name + " is"); for (const k of FitCore.KINDS) { const o = document.createElement("option"); o.value = k; o.textContent = FitCore.KIND_TEXT[k]; sel.appendChild(o); }
        const g = pieceGuess(q); sel.value = g.kind; sel.title = "Guessed: " + g.why; r.append(l, sel); rows.appendChild(r); return sel; });
      box.hidden = false; S.kindCardOpen = list.map((q, i) => ({ piece: q.name, guess: sels[i].value }));
      const done = v => { box.hidden = true; S.kindCardOpen = null; $("kindOk").onclick = $("kindCancel").onclick = null; res(v); };
      $("kindOk").onclick = () => done(sels.map(s => s.value)); $("kindCancel").onclick = () => done(null); $("kindOk").focus();
    });
  }
  // the type card: what was read, how sure, why; the user picks once and it is kept with the cut. Resolves "two" | "one" | "skirt" | null
  function typeCard(p, rd) {
    return new Promise(res => {
      const box = $("typeCard"), t = rd.type, two = t.shoulders === "two", skirt = t.shoulders === "skirt";
      $("typeCardTitle").textContent = "New " + p.name + ": " + (skirt ? "a skirt" : two ? "two shoulders" : "one shoulder") + (t.sure === false ? ", not sure" : "") + "?";
      const why = (rd.notes || []).filter(n => /under another piece/.test(n));
      $("typeCardWhy").textContent = (rd.family ? "It reads as a " + (skirt ? "skirt" : "tunic or dress") + " (" + rd.family.why.join("; ") + "). " : "") + (why.length ? why.join(". ") + "." : skirt ? "A new skirt is cut to its widths and length and tied at its waist." : "Read from the cut: " + (two ? "both shoulders are covered." : "one shoulder is bare (a toga or a one-shoulder dress).")) + " Your answer is kept with the cut and not asked again.";
      const ks = S.pieces.filter(q => q !== p && q.role !== "body" && q.role !== "hidden" && !q.aside && !q.garment).map(q => q.name + ": " + FitCore.KIND_TEXT[pieceKind(q)].toLowerCase() + (q.opts.kind || FitCore.kindByName(q.name) ? "" : " (guessed)"));
      $("typeCardKinds").textContent = ks.length ? "The other pieces will be fitted as: " + ks.join("; ") + ". Change any in its piece card." : "";
      $("typeTwo").classList.toggle("primary", two); $("typeOne").classList.toggle("primary", !two); $("typeTwo").hidden = $("typeOne").hidden = skirt; $("typeSkirt").hidden = !skirt; $("typeSkirt").classList.toggle("primary", skirt);
      box.hidden = false; S.typeCardOpen = { piece: p.name, read: t.shoulders, sure: t.sure !== false };
      const done = v => { box.hidden = true; S.typeCardOpen = null; $("typeTwo").onclick = $("typeOne").onclick = $("typeSkirt").onclick = $("typeCancel").onclick = null; res(v); };
      $("typeTwo").onclick = () => done("two"); $("typeOne").onclick = () => done("one"); $("typeSkirt").onclick = () => done("skirt"); $("typeCancel").onclick = () => done(null);
      (skirt ? $("typeSkirt") : two ? $("typeTwo") : $("typeOne")).focus();
    });
  }
  // the Texture controls: a made garment's cloth changed as you look at it, with nothing cut again
  { const set = (k, v) => { const p = S.sel; if (!p || !p.garment || !p.garment.close) return; p.opts.tex = Object.assign({}, p.opts.tex, { [k]: v }); texOnto(p); refreshPieceCard(); markDirty(); };
    $("texKind").addEventListener("change", e => { pushUndo("Texture: " + S.sel.name); set("kind", e.target.value); }); $("texGrain").addEventListener("input", e => set("grain", +Math.pow(2, e.target.value / 50).toFixed(2))); $("texStrong").addEventListener("input", e => set("strong", e.target.value / 100)); }
  $("gFit").addEventListener("input", e => { if (S.sel) { S.sel.opts.gFit = +e.target.value; $("gFitVal").textContent = S.sel.opts.gFit + "%"; markDirty(); } });
  $("gPaint").addEventListener("change", () => { if (S.sel) { S.sel.opts.gPaint = $("gPaint").value; markDirty(); } });
  $("gWearer").addEventListener("change", () => { const b = S.pieces.find(q => q.role === "body"); if (b) { b.opts.wearer = $("gWearer").value; markDirty(); } });
  $("gQuick").addEventListener("change", () => { if (S.sel) { S.sel.opts.gQuick = $("gQuick").checked; markDirty(); } });
  $("settle").addEventListener("click", () => {
    const p = S.sel; if (!p) { toast("Pick a piece first.", 2000); return; }
    if (p.role !== "solid") { toast("Settle is for solid pieces (boots, a knife, a buckle). Set " + p.name + " to Solid first.", 3000); return; }
    if (p.aside) { toast("Put " + p.name + " on first (H), then Settle.", 2500); return; }
    pushUndo("Settle " + p.name); const r = S.noSettle ? null : settleSolid(p);
    if (!r) { S.undo.pop(); updateUndoUI(); return; }
    if (r.far) { S.undo.pop(); updateUndoUI(); toast(p.name + " is not near the body or anything worn. Move it into place first.", 3000); return; }
    if (r.noGain) { toast(r.lifted ? "Lifted " + p.name + " " + r.moveMm.toFixed(0) + " mm out of what it sank into; turning or sizing it a little would not take it clearer (it may be smaller than what it goes round: make it bigger with the size slider, or set it to Cloth)." : p.name + " can't come clear by a small move, turn or size (it may be smaller than what it goes round): make it bigger with the size slider, or set it to Cloth.", 5000); if (!r.lifted) { S.undo.pop(); updateUndoUI(); } markDirty(); return; }
    toast("Settled " + p.name + ": moved " + r.moveMm.toFixed(0) + " mm, turned " + r.turnDeg.toFixed(1) + "°, size " + ((r.size - 1) * 100).toFixed(1) + "%. " + (r.after.inside ? r.after.inside + " spots still touching." : "Nothing pokes in.") + " Ctrl+Z undoes it.", 3500);
    markDirty();
  });
  $("popOut").addEventListener("click", () => {
    const p = S.sel; if (!p) return;
    { const named = p.opts.kind || FitCore.kindByName(p.name); if (!S.noFitGuard && p.role === "cloth" && !p.garment && named && named !== "none" && !FitCore.garmentByName(p.name)) {
      S.lastGuard = p.name; toast(p.name + " is set to fit as " + FitCore.KIND_TEXT[named].toLowerCase() + ": Out of the body would push each point on its own and can crush it. Use Fit onto the body in its card instead (it keeps the piece's shape). Nothing was moved.", 6000); return; } }
    pushUndo("Out of the body: " + p.name);
    if (p.role === "solid") {
      const prevLive = S.live; S.colDirty = true;
      const save = p.role; p.role = "hidden"; const col = collider(); p.role = save; S.colDirty = true;
      const m = D.seatSolid(col, worldPositions(p), 0.002 * S.unit, 30, 0.1 * S.unit);
      p.mesh.position.x += m[0]; p.mesh.position.y += m[1]; p.mesh.position.z += m[2]; p.solidVersion = (p.solidVersion || 0) + 1; carryAttached(p);
      toast(Math.hypot(m[0], m[1], m[2]) > 1e-6 ? "Moved " + p.name + " " + (Math.hypot(m[0], m[1], m[2]) / S.unit * 100).toFixed(1) + " cm out." : p.name + " was already outside.", 2500);
      if (prevLive) S.colDirty = true;
    } else if (p.role === "cloth") {
      setLive(p); const c = ensureCloth(p), F = stackLayers(), n0 = pokeCount(p);
      if (F && !S.oldPopOut) c.fitOut(F, { maxDist: 0.3 * S.unit, smooth: 4 });
      settleFit(p, c, F);
      const n1 = pokeCount(p);
      toast(n0 ? "Brought " + p.name + " out of the body: " + n0 + " spots inside before, " + n1 + " now." : "Nothing was inside.", 3000);
    }
    markDirty();
  });
  function settleFit(p, c, F) {
    for (let f = 0; f < (S.oldPopOut ? 90 : 30); f++) c.step(1 / 60, { gravity: [0, 0, 0], sdf: F, floorY: S.ground, steps: 10, selfHit: true });
    c.v.fill(0); writeMesh(p, true); pokeAt = 0; pokeNote();
  }
  $("skinTight").addEventListener("click", () => {
    const p = S.sel; if (!p) return;
    if (p.role !== "cloth") { toast("Skin tight is for cloth. Set " + p.name + " to Cloth first.", 2500); return; }
    if (!bodyField()) { toast("Add a body first.", 2500); return; }
    pushUndo("Skin tight: " + p.name);
    setLive(p); const c = ensureCloth(p), F = stackLayers();
    const moved = c.fitOut(F, { maxDist: 0.3 * S.unit, tight: true, reach: 0.2 * S.unit, smooth: 6 });
    settleFit(p, c, F);
    // pins stay where they were put: say so, as a pinned spot left out from the skin holds the cloth out with it
    let np = 0; if (!S.noPinNote) for (let i = 0; i < c.n; i++) if (c.pin[i]) np++;
    const healed = autoHealSmall(p); refreshPieceCard();
    const pinNote = np ? " " + np + " pinned " + (np === 1 ? "spot was" : "spots were") + " left where " + (np === 1 ? "it is" : "they are") + " (Clear pins first to fit them too)." : "";
    if (healed) { toast("Fitted " + p.name + " skin tight and closed " + healed + " small " + (healed === 1 ? "hole" : "holes") + "." + pinNote + " Ctrl+Z undoes it.", np ? 6000 : 3500); return; }
    toast((moved ? "Fitted " + p.name + " skin tight." : p.name + " was already skin tight.") + pinNote + " Ctrl+Z undoes it.", np ? 6000 : 3000);
    markDirty();
  });
  /* ---------- healing holes ---------- */
  // Heal holes finds the gaps in the piece's edge and lists them: holes and gaps (two edges a little apart, where a
  // belt was cut out) are ticked, the piece's own openings (neck, armholes, hem) are not. Heal ticked closes the ticked
  // ones with new cloth joined to the edge, textured from the cloth round it. Undo takes it back; saving keeps it.
  let healState = null;
  const HEAL_COLS = { hole: 0x2f9e44, gap: 0x1971c2, opening: 0x868e96 };
  function healTarget(p) { const P = p.base, T = p.mesh.geometry.index.array; let s = 0, k = 0; for (let t = 0; t < T.length && k < 3000; t += 3 * Math.max(1, Math.floor(T.length / 9000))) { const a = T[t] * 3, b = T[t + 1] * 3; s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); k++; }
    return Math.max(0.012 * S.unit, (k ? s / k : 0.01) * 2); }
  function clearHealLines() { if (healState && healState.lines) { healState.lines.parent && healState.lines.parent.remove(healState.lines); healState.lines.geometry.dispose(); } }
  function drawHealLines() {
    clearHealLines(); const h = healState; if (!h) return;
    const p = h.piece, cur = p.mesh.geometry.attributes.position.array, w = h.found.weld, pts = [], cols = [], col = new THREE.Color();
    h.choices.forEach((ch, k) => {
      col.setHex(ch.heal ? HEAL_COLS[ch.kind] : HEAL_COLS.opening);
      for (const li of ch.loops) { const L = h.found.loops[li].pts; for (let i = 0; i < L.length; i++) { const a = w.first[L[i]] * 3, b = w.first[L[(i + 1) % L.length]] * 3; pts.push(cur[a], cur[a + 1], cur[a + 2], cur[b], cur[b + 1], cur[b + 2]); cols.push(col.r, col.g, col.b, col.r, col.g, col.b); } }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    h.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
    h.lines.renderOrder = 10; p.mesh.add(h.lines);
  }
  function closeHeal() { clearHealLines(); healState = null; $("healBox").hidden = true; }
  // the piece's picture as a colour lookup by texture place (null when it has none)
  function pictureOf(p) {
    const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material], m = mats.find(q => q && q.map && q.map.image);
    if (!m) return null; const img = m.map.image, w = Math.min(1024, img.width || 0), h = Math.min(1024, img.height || 0); if (!w || !h) return null;
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d"); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, flip = m.map.flipY;
    return (u, v) => { u = u - Math.floor(u); v = v - Math.floor(v); if (flip) v = 1 - v; const x = Math.min(w - 1, Math.floor(u * w)), y = Math.min(h - 1, Math.floor(v * h)), i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  }
  // with the Patch tool on, the picked garment's open edges are drawn (orange) and the points the brush has picked
  // light up (yellow), so what it reads is plain to see
  let patchView = null;
  function clearPatchView() { if (!patchView) return; if (patchView.mat) { const mt = patchView.mat; [mt.polygonOffset, mt.polygonOffsetFactor, mt.polygonOffsetUnits] = patchView.matOff; mt.needsUpdate = true; } for (const o of [patchView.lines, patchView.dots]) if (o) { o.parent && o.parent.remove(o); o.geometry.dispose(); } patchView = null; }
  function showPatchView(p, found, picked) {
    clearPatchView(); if (S.noPatchView || S.tool !== "patch" || !p || p.role === "body" || p.role === "hidden") return;
    found = found || HealCore.findLoops(p.base, p.mesh.geometry.index.array);
    const cur = p.mesh.geometry.attributes.position.array, w = found.weld, pts = [];
    for (const L of found.loops) for (let i = 0; i < L.pts.length; i++) { const a = w.first[L.pts[i]] * 3, b = w.first[L.pts[(i + 1) % L.pts.length]] * 3; pts.push(cur[a], cur[a + 1], cur[a + 2], cur[b], cur[b + 1], cur[b + 2]); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xff8a00, depthTest: !S.noPatchDepth, transparent: true, opacity: 0.9 }));
    lines.renderOrder = 10; lines.frustumCulled = false; p.mesh.add(lines); patchView = { piece: p, found, lines, dots: null, edges: pts.length / 6 };
    // only the edges you can see are drawn (never the far side through the cloth): the garment sits a hair behind its own edge lines
    const mt = p.mesh.material; patchView.mat = mt; patchView.matOff = [mt.polygonOffset, mt.polygonOffsetFactor, mt.polygonOffsetUnits]; mt.polygonOffset = true; mt.polygonOffsetFactor = 1; mt.polygonOffsetUnits = 2; mt.needsUpdate = true;
    if (picked) showPicked(picked);
  }
  function followPatchView() {
    const v = patchView, p = v.piece, cur = p.mesh.geometry.attributes.position.array, w = v.found.weld;
    if (v.lastCur === cur && v.lastVer === p.mesh.geometry.attributes.position.version) return;
    v.lastCur = cur; v.lastVer = p.mesh.geometry.attributes.position.version;
    const L = v.lines.geometry.attributes.position, A = L.array; let o = 0;
    for (const lp of v.found.loops) for (let i = 0; i < lp.pts.length; i++) { const a = w.first[lp.pts[i]] * 3, b = w.first[lp.pts[(i + 1) % lp.pts.length]] * 3; A[o++] = cur[a]; A[o++] = cur[a + 1]; A[o++] = cur[a + 2]; A[o++] = cur[b]; A[o++] = cur[b + 1]; A[o++] = cur[b + 2]; }
    L.needsUpdate = true; v.lines.geometry.computeBoundingSphere();
    if (v.dots && v.pickedSet) { const D = v.dots.geometry.attributes.position, B = D.array; let k = 0; for (const id of v.pickedSet) { const a = w.first[id] * 3; B[k++] = cur[a]; B[k++] = cur[a + 1]; B[k++] = cur[a + 2]; } D.needsUpdate = true; }
  }
  function showPicked(picked) {
    if (!patchView) return; const p = patchView.piece, w = patchView.found.weld, cur = p.mesh.geometry.attributes.position.array, pts = [];
    for (const id of picked) { const a = w.first[id] * 3; pts.push(cur[a], cur[a + 1], cur[a + 2]); }
    if (patchView.dots) { patchView.dots.parent && patchView.dots.parent.remove(patchView.dots); patchView.dots.geometry.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    patchView.dots = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe066, size: 6, sizeAttenuation: false, depthTest: !S.noPatchDepth, transparent: true }));
    patchView.dots.renderOrder = 11; p.mesh.add(patchView.dots); patchView.picked = picked.size; patchView.pickedSet = picked;
  }
  // patch brush: the garment's edge points under the hand's circle on screen (the near side only) are picked
  function patchPick(sp) {
    const h = S.hold; if (!h || h.kind !== "patch" || !sp) return;
    const p = h.piece, w = h.found.weld, cur = p.mesh.geometry.attributes.position.array; p.mesh.updateMatrixWorld();
    const fpx = (sp.h / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), cand = [], R = handR();
    const M = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(p.mesh.matrixWorld).elements, Wm = p.mesh.matrixWorld.elements, cp = camera.position;
    const look = (i, edge) => {
      const x0 = cur[i * 3], y0 = cur[i * 3 + 1], z0 = cur[i * 3 + 2], cw = M[3] * x0 + M[7] * y0 + M[11] * z0 + M[15]; if (cw <= 0) return;
      const sx = ((M[0] * x0 + M[4] * y0 + M[8] * z0 + M[12]) / cw + 1) / 2 * sp.w, sy = (1 - (M[1] * x0 + M[5] * y0 + M[9] * z0 + M[13]) / cw) / 2 * sp.h;
      const wx = Wm[0] * x0 + Wm[4] * y0 + Wm[8] * z0 + Wm[12], wy = Wm[1] * x0 + Wm[5] * y0 + Wm[9] * z0 + Wm[13], wz = Wm[2] * x0 + Wm[6] * y0 + Wm[10] * z0 + Wm[14];
      const depth = Math.hypot(wx - cp.x, wy - cp.y, wz - cp.z);
      if (Math.hypot(sx - sp.x, sy - sp.y) <= R * fpx / depth) cand.push([w.id[i], depth, edge]);
    };
    for (const L of h.found.loops) for (const id of L.pts) look(w.first[id], true);
    // the cloth under the hand too: where one side of the gap is a closed rim, the patch joins to it
    if (!S.noPatchRim) for (let i = 0; i < cur.length / 3; i++) if (w.first[w.id[i]] === i) look(i, false);
    if (!cand.length) return;
    const near = Math.min(...cand.map(c => c[1]));
    for (const [id, d, edge] of cand) if (d < near + 1.5 * R) (edge ? h.picked : h.surf).add(id);   // the near side only, never the far side of an opening
    showPicked(h.picked);
  }
  // sewing lines: the cloth point under the cursor is added to the line as the hand moves (the near side, as seen)
  function drawSew(h) {
    const p = h.piece, w = h.found.weld, cur = p.mesh.geometry.attributes.position.array, pts = [];
    for (const id of h.ids) { const a = w.first[id] * 3; pts.push(cur[a], cur[a + 1], cur[a + 2]); }
    if (h.line) { h.line.parent && h.line.parent.remove(h.line); h.line.geometry.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    h.line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x33d6ff, depthTest: false, transparent: true })); h.line.renderOrder = 12; h.line.frustumCulled = false; p.mesh.add(h.line);
  }
  function sewPick(sp) {
    const h = S.hold; if (!h || h.kind !== "sew" || !sp) return;
    setRay(sp); const p = h.piece, hit = ray.intersectObject(p.mesh, false)[0]; if (!hit || !hit.face) return;
    const loc = p.mesh.worldToLocal(hit.point.clone()), cur = p.mesh.geometry.attributes.position.array; let best = -1, bd = Infinity;
    for (const v of [hit.face.a, hit.face.b, hit.face.c]) { const d = Math.hypot(cur[v * 3] - loc.x, cur[v * 3 + 1] - loc.y, cur[v * 3 + 2] - loc.z); if (d < bd) { bd = d; best = v; } }
    const id = h.found.weld.id[best]; if (h.ids[h.ids.length - 1] !== id) { h.ids.push(id); drawSew(h); }
  }
  function clearSew() { const f = S.sewFirst; if (f && f.line) { f.line.parent && f.line.parent.remove(f.line); f.line.geometry.dispose(); } S.sewFirst = null; }
  function finishSew(h) {
    if (h.ids.length < 2) { if (h.line) { h.line.parent && h.line.parent.remove(h.line); } toast("Hold Shift and drag along the cloth to draw a sewing line.", 2500); return; }
    const f = S.sewFirst;
    if (!f) { S.sewFirst = h; toast("One side drawn (blue). Hold Shift and draw the other side of the gap. Esc clears it.", 3500); return; }
    const p = h.piece, choices = HealCore.sewRuns(h.found, f.ids, h.ids);
    if (h.line) { h.line.parent && h.line.parent.remove(h.line); h.line.geometry.dispose(); } clearSew();
    if (!choices.length) { toast("Could not sew those two lines. Draw each one along the cloth.", 3000); return; }
    pushUndo("Sew " + p.name);
    const g = p.mesh.geometry, UV = g.attributes.uv ? g.attributes.uv.array : null;
    const r = HealCore.heal(p.base, g.index.array, UV, h.found, choices, { target: healTarget(p), gapMax: 0.08 * S.unit, colourAt: S.noHealColour ? null : pictureOf(p) });
    applyHeal(p, { P: r.P.slice(p.base.length), UV: r.UV ? r.UV.slice(UV.length) : null, T: r.T.slice(g.index.array.length), parts: r.parts }, true);
    S.colDirty = true; refreshPieceCard(); markDirty(); showPatchView(p);
    toast("Sewed " + p.name + " with " + r.added.toLocaleString("en-US") + " new faces between the two lines. Ctrl+Z undoes it.", 3000);
  }
  function patchApply(h) {
    if (S.noPatch) return;
    const p = h.piece, choices = HealCore.brushRuns(h.found, h.picked, S.noPatchReach ? Infinity : 2 * handR(), h.surf);
    if (!choices.length) { toast(h.picked.size ? "The hand picked " + h.picked.size + " edge points but only on one side. Brush across the gap so it touches the orange edge on both sides." : "No open edge (orange) under the hand there.", 3000); return; }
    pushUndo("Patch " + p.name);
    const g = p.mesh.geometry, UV = g.attributes.uv ? g.attributes.uv.array : null;
    const r = HealCore.heal(p.base, g.index.array, UV, h.found, choices, { target: healTarget(p), gapMax: 0.08 * S.unit, colourAt: S.noHealColour ? null : pictureOf(p) });
    applyHeal(p, { P: r.P.slice(p.base.length), UV: r.UV ? r.UV.slice(UV.length) : null, T: r.T.slice(g.index.array.length), parts: r.parts }, true);
    S.colDirty = true; refreshPieceCard(); markDirty();
    toast("Patched " + p.name + " with " + r.added.toLocaleString("en-US") + " new faces" + (choices[0].kind === "hole" ? " (a hole closed)" : " across the gap") + ". Ctrl+Z undoes it.", 3000);
  }
  function findHoles(p) {
    const g = p.mesh.geometry, found = HealCore.findLoops(p.base, g.index.array);
    // where the body passes through a loop (neck, armholes, hem), it is the garment's own opening: tested where the
    // piece is now, at points spread across the loop's middle
    const F = bodyField(), cur = g.attributes.position.array, M = p.mesh.matrixWorld, v = new THREE.Vector3(), s = [0, 0, 0, 0], w = found.weld;
    p.mesh.updateMatrixWorld();
    const at = id => v.set(cur[w.first[id] * 3], cur[w.first[id] * 3 + 1], cur[w.first[id] * 3 + 2]).applyMatrix4(M).clone();
    const through = F && !S.noHealBody ? L => {
      const c = new THREE.Vector3(), n = L.pts.length; for (const id of L.pts) c.add(at(id)); c.multiplyScalar(1 / n);
      const probe = [c]; for (let k = 0; k < 12; k++) { const e = at(L.pts[Math.floor(k * n / 12)]); for (const f of [0.35, 0.7]) probe.push(c.clone().lerp(e, f)); }
      let inside = 0; for (const q of probe) if (F.sample(q.x, q.y, q.z, s) && s[0] < -0.01 * S.unit) inside++; // well inside: a hole on a tight garment can dip a little
      return inside >= 4;
    } : null;
    const choices = HealCore.classify(found, 0.08 * S.unit, { rimMax: 0.015 * S.unit, through });
    return { piece: p, found, choices };
  }
  $("healFind").addEventListener("click", () => {
    const p = S.sel; if (!p || p.role === "body" || p.role === "hidden") { toast("Pick a garment or a prop first.", 2500); return; }
    closeHeal(); healState = findHoles(p);
    const h = healState, list = $("healList"); list.textContent = "";
    if (!h.choices.length) { toast(p.name + " has no holes: its edge is closed all round.", 3000); healState = null; return; }
    h.choices.sort((a, b) => (a.kind === "opening") - (b.kind === "opening") || b.around - a.around);
    const word = { hole: "Hole", gap: "Gap between two edges", opening: "Opening (neck, sleeve or hem?)" };
    h.choices.forEach((ch, k) => {
      const row = document.createElement("label"), box = document.createElement("input"), sw = document.createElement("span"), tx = document.createElement("span");
      box.type = "checkbox"; box.checked = ch.heal; box.addEventListener("change", () => { ch.heal = box.checked; ch.force = box.checked; drawHealLines(); });
      sw.className = "swatch"; sw.style.background = "#" + new THREE.Color(HEAL_COLS[ch.kind]).getHexString();
      tx.textContent = word[ch.kind] + ", " + Math.round(ch.around / S.unit * 100) + " cm" + (ch.kind === "gap" ? " long" : " around");
      row.append(box, sw, tx); list.appendChild(row);
    });
    const n = h.choices.filter(c => c.heal).length;
    $("healIntro").textContent = "Found " + h.choices.length + " gaps in the edge of " + p.name + ". Green and blue ones are ticked to heal; grey ones look like the garment's own openings. Tick or untick, then Heal ticked.";
    $("healBox").hidden = false; drawHealLines();
    if (!n) toast("Nothing looks like a hole. Tick any you want closed.", 3000);
  });
  /* ---------- Show holes: where can the body be seen through this piece (where it was drawn to be worn)? ---------- */
  // The body is the judge, not the piece's edges: closed rims, edges hidden on the inner wall and ragged cuts do not
  // matter. Holes glow on the body (magenta: closed in all round; blue: a narrow strip that runs into an opening).
  let cover = null; const COVER_COLS = { hole: 0xe0007a, gap: 0x1c7ed6 };
  const coverPts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 6, sizeAttenuation: false, vertexColors: true, depthTest: true }));
  coverPts.renderOrder = 5; scene.add(coverPts); coverPts.visible = false;
  function bodySamples() {   // points spread over the body's skin (world space), made once per body
    const body = S.pieces.find(q => q.role === "body"); if (!body) return null;
    if (S.coverSamples && S.coverSamplesFor === body.id) return S.coverSamples;
    const bg = body.mesh.geometry; body.mesh.updateMatrixWorld(); const BP = new Float32Array(bg.attributes.position.array), v = new THREE.Vector3();
    for (let i = 0; i < BP.length; i += 3) { v.fromArray(BP, i).applyMatrix4(body.mesh.matrixWorld); v.toArray(BP, i); }
    S.coverSamples = CoverCore.samples({ P: BP, T: bg.index ? bg.index.array : Uint32Array.from({ length: BP.length / 3 }, (_, i) => i) }); S.coverSamplesFor = body.id; S.sampleGrid = null;
    return S.coverSamples;
  }
  function coverMapOf(p, current, skip) {
    const body = S.pieces.find(q => q.role === "body"); if (!body || !p) return null;
    const u = S.unit, bg = body.mesh.geometry, pg = p.mesh.geometry;
    body.mesh.updateMatrixWorld(); const BP = new Float32Array(bg.attributes.position.array); { const v = new THREE.Vector3(); for (let i = 0; i < BP.length; i += 3) { v.fromArray(BP, i).applyMatrix4(body.mesh.matrixWorld); v.toArray(BP, i); } }
    const bodyM = { P: BP, T: bg.index ? bg.index.array : Uint32Array.from({ length: BP.length / 3 }, (_, i) => i) };
    if (!S.coverSamples || S.coverSamplesFor !== body.id) { S.coverSamples = CoverCore.samples(bodyM); S.coverSamplesFor = body.id; S.sampleGrid = null; }
    // the piece where it was drawn to be worn (its loaded shape), wherever it is now
    // the other garments being worn (not laid aside or hidden) cover the body too, as they are shown now
    const also = S.pieces.filter(q => q !== p && q !== body && !(skip && skip.includes(q)) && q.role !== "hidden" && q.role !== "body" && !q.aside && q.mesh.visible).map(q => {
      q.mesh.updateMatrixWorld(); const qg = q.mesh.geometry, QP = new Float32Array(qg.attributes.position.array), v = new THREE.Vector3();
      for (let i = 0; i < QP.length; i += 3) { v.fromArray(QP, i).applyMatrix4(q.mesh.matrixWorld); v.toArray(QP, i); }
      return { P: QP, T: qg.index ? qg.index.array : Uint32Array.from({ length: QP.length / 3 }, (_, i) => i) };
    });
    // current: the piece as it is shown now (fitted, draped, moved), for the Cloth brush; else as it was drawn to be worn
    let PP = p.base; if (current) { p.mesh.updateMatrixWorld(); PP = new Float32Array(pg.attributes.position.array); const v = new THREE.Vector3(); for (let i = 0; i < PP.length; i += 3) { v.fromArray(PP, i).applyMatrix4(p.mesh.matrixWorld); v.toArray(PP, i); } }
    return CoverCore.coverMap(bodyM, { P: PP, T: pg.index.array }, { also, samples: S.coverSamples, far: 0.15 * u, gapWidth: 0.06 * u, mergeR: 0.02 * u, minArea: 0, cell: 0.03 * u });
  }
  function drawCover() {
    if (!cover) { coverPts.visible = false; return; }
    const min = cover.min * 1e-4 * S.unit * S.unit, pts = [], cols = [], c = new THREE.Color();
    cover.r.places.forEach((pl, k) => { if (pl.area < min) return; c.setHex(COVER_COLS[pl.kind]); if (cover.focus === k) c.lerp(new THREE.Color(1, 1, 0.3), 0.6);
      for (const i of pl.ids) { pts.push(cover.r.S[i * 3], cover.r.S[i * 3 + 1], cover.r.S[i * 3 + 2]); cols.push(c.r, c.g, c.b); } });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    coverPts.geometry.dispose(); coverPts.geometry = g; coverPts.visible = pts.length > 0;
    const list = $("coverList"); list.textContent = ""; let shown = 0;
    cover.r.places.forEach((pl, k) => {
      if (pl.area < min) return; shown++; if (shown > 60) return;
      const row = document.createElement("button"), sw = document.createElement("span"); row.className = "coverRow ghost";
      sw.className = "swatch"; sw.style.background = "#" + new THREE.Color(COVER_COLS[pl.kind]).getHexString();
      row.append(sw, document.createTextNode((pl.kind === "hole" ? "Hole" : "Gap") + ", " + Math.round(pl.area / (S.unit * S.unit) * 1e4) + " cm² " + whereOnBody(pl.centre)));
      row.addEventListener("click", () => { cover.focus = k; S.orbit.target.fromArray(pl.centre); S.orbit.dist = Math.min(S.orbit.dist, 0.9 * S.unit); placeCamera(); drawCover(); });
      const close = document.createElement("button"); close.className = "coverClose"; close.textContent = "Close"; close.title = "Grow cloth over this hole, tucked under its edge, textured from the cloth beside it";
      close.addEventListener("click", e => { e.stopPropagation(); closeHole(k); });
      const wrap = document.createElement("div"); wrap.className = "coverItem"; wrap.append(row, close); list.appendChild(wrap);
    });
    $("coverIntro").textContent = shown ? shown + (shown === 1 ? " spot" : " spots") + " where the body shows through " + cover.piece.name + " (magenta: a hole closed in all round; blue: a narrow gap running into an opening). Click one to look at it." : "No holes bigger than that: the body is covered everywhere except the openings.";
  }
  function whereOnBody(c) {
    const body = S.pieces.find(q => q.role === "body"); if (!body) return ""; const bb = new THREE.Box3().setFromObject(body.mesh), h = (c[1] - bb.min.y) / (bb.max.y - bb.min.y);
    const zone = h > 0.8 ? "neck / shoulders" : h > 0.62 ? "chest" : h > 0.5 ? "waist" : h > 0.4 ? "hips" : h > 0.25 ? "thighs" : "legs";
    // front or back of the body at that height (feet and hands do not move the middle)
    const P = cover.r.S; let zs = 0, n = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - c[1]) < 0.03 * S.unit && Math.abs(P[i] - c[0]) < 0.15 * S.unit) { zs += P[i + 2]; n++; }
    const front = c[2] > (n ? zs / n : (bb.min.z + bb.max.z) / 2) ? "front" : "back"; return "(" + zone + ", " + front + ")";
  }
  function closeCover() { cover = null; coverPts.visible = false; $("coverBox").hidden = true; }

  /* ---------- Cloth brush (F): paint where the body shows; cloth grows there ---------- */
  // Where he paints (on skin, on a leftover inside wall, on a ragged edge: whatever is under the brush), the body samples
  // under the brush light green; on letting go they become cloth, made as Close makes it: at the garment's distance from
  // the body, reaching about 1 cm under the cloth around it, its picture copied from beside it (or from the Alt-click
  // spot). Shift-drag rubs painted-on cloth away. Each stroke is one undo.
  const brushPts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 5, sizeAttenuation: false, color: 0x3ad16b, depthTest: false, transparent: true, opacity: 0.85 }));
  brushPts.renderOrder = 6; scene.add(brushPts); brushPts.visible = false;
  function sampleGrid() {
    const sm = bodySamples(); if (!sm) return null; if (S.sampleGrid && S.sampleGrid.sm === sm) return S.sampleGrid;
    const cell = 0.02 * S.unit, g = new Map(), P = sm.S, key = (x, y, z) => Math.floor(x / cell) + "," + Math.floor(y / cell) + "," + Math.floor(z / cell);
    for (let i = 0; i < P.length / 3; i++) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let l = g.get(k); if (!l) g.set(k, l = []); l.push(i); }
    const near = (x, y, z, r) => { const out = [], n = Math.ceil(r / cell), cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let c = -n; c <= n; c++) { const l = g.get((cx + a) + "," + (cy + b) + "," + (cz + c)); if (l) for (const i of l) if ((P[i * 3] - x) ** 2 + (P[i * 3 + 1] - y) ** 2 + (P[i * 3 + 2] - z) ** 2 <= r * r) out.push(i); }
      return out; };
    return S.sampleGrid = { sm, near };
  }
  function coverOf(p) {   // the piece's cover map as it is shown now, kept until the piece changes or moves
    p.mesh.updateMatrixWorld(); const g = p.mesh.geometry, key = g.uuid + ":" + g.attributes.position.version + ":" + p.mesh.matrixWorld.elements.map(v => v.toFixed(5)).join(",");
    if (!p.coverCache || p.coverCache.key !== key || S.noFillCurrent) p.coverCache = { key, r: coverMapOf(p, !S.noFillCurrent) };
    return p.coverCache.r;
  }
  const isGarment = q => q && (q.role === "cloth" || q.role === "solid");
  function startFill(hit, erase) {
    if (S.noFill) return false;
    const p = isGarment(hit.piece) ? hit.piece : isGarment(S.sel) ? S.sel : null;
    if (!p) { toast("Click the garment first, then paint where the body shows.", 2500); return false; }
    const viewFill = !S.bodyFill;
    if (!viewFill && !sampleGrid()) { toast("The Cloth brush needs a body.", 2500); return false; }
    select(p);
    if (erase) {
      if (!(p.heals || []).some(h => h.parts && h.parts.some(q => q.brush))) { toast("Shift-drag rubs away cloth made with this brush; " + p.name + " has none.", 2500); return false; }
      pushUndo("Rub away cloth on " + p.name);
      p.mesh.geometry = p.mesh.geometry.clone(); p.heals = p.heals.map(h => h.parts && h.parts.some(q => q.brush) ? Object.assign({}, h, { T: h.T.slice() }) : h);
      S.hold = { kind: "fill", piece: p, erase: true, gone: 0 };
    } else {
      if (viewFill) S.hold = { kind: "fill", piece: p, erase: false, view: true, dabs: [], ids: new Set(), at: hit.point.clone(), dist: camera.position.distanceTo(hit.point) };
      else {
      showLoading("Reading where " + p.name + " covers the body…");
      try { S.hold = { kind: "fill", piece: p, erase: false, ids: new Set(), r: coverOf(p), at: hit.point.clone() }; } finally { hideLoading(); }
      if (!S.hold.r) { S.hold = null; return false; } }
    }
    fillDab(S.hold, hit.point); return true;
  }
  function fillDab(h, pt) {
    const R = handR();
    if (h.erase) {
      const p = h.piece, g = p.mesh.geometry, A = g.attributes.position.array, I = g.index.array; p.mesh.updateMatrixWorld();
      const lp = pt.clone().applyMatrix4(p.mesh.matrixWorld.clone().invert()), r = R / (p.mesh.scale.x || 1);
      for (const hl of p.heals) for (const part of hl.parts || []) {
        if (!part.brush) continue;
        for (let t = 0; t < part.count; t++) {
          const o = (part.start + t) * 3, a = I[o], b = I[o + 1], c = I[o + 2]; if (a === b && b === c) continue;
          const x = (A[a * 3] + A[b * 3] + A[c * 3]) / 3, y = (A[a * 3 + 1] + A[b * 3 + 1] + A[c * 3 + 1]) / 3, z = (A[a * 3 + 2] + A[b * 3 + 2] + A[c * 3 + 2]) / 3;
          if ((x - lp.x) ** 2 + (y - lp.y) ** 2 + (z - lp.z) ** 2 > r * r) continue;
          I[o + 1] = I[o + 2] = a; const k = o - (part.start * 3) + 0; hl.T[k + 1] = hl.T[k + 2] = hl.T[k]; h.gone++; onceMap.delete(hl);
        }
      }
      g.index.needsUpdate = true; S.colDirty = true; return;
    }
    if (h.view) {   // the stroke is kept as dabs on the screen; the cloth is made from the view when it ends
      h.dabs.push(pt.clone()); h.dist = camera.position.distanceTo(pt);
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), pts = [];
      for (const d of h.dabs) for (let k = 0; k < 12; k++) { const a = k / 12 * 2 * Math.PI; const q = d.clone().addScaledVector(right, Math.cos(a) * R).addScaledVector(up, Math.sin(a) * R); pts.push(q.x, q.y, q.z); }
      brushPts.geometry.dispose(); brushPts.geometry = new THREE.BufferGeometry(); brushPts.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3)); brushPts.visible = true; return;
    }
    const G = sampleGrid(), P = G.sm.S, N = G.sm.N;
    let near = G.near(pt.x, pt.y, pt.z, Math.max(R, 0.06 * S.unit)); if (!near.length) return;
    let best = near[0], bd = Infinity; for (const i of near) { const d = (P[i * 3] - pt.x) ** 2 + (P[i * 3 + 1] - pt.y) ** 2 + (P[i * 3 + 2] - pt.z) ** 2; if (d < bd) { bd = d; best = i; } }
    const view = new THREE.Vector3(); camera.getWorldDirection(view);
    for (const i of G.near(P[best * 3], P[best * 3 + 1], P[best * 3 + 2], R)) if (N[i * 3] * view.x + N[i * 3 + 1] * view.y + N[i * 3 + 2] * view.z < 0.35) h.ids.add(i);
    const pts = new Float32Array(h.ids.size * 3); let k = 0; for (const i of h.ids) { pts[k++] = P[i * 3]; pts[k++] = P[i * 3 + 1]; pts[k++] = P[i * 3 + 2]; }
    brushPts.geometry.dispose(); brushPts.geometry = new THREE.BufferGeometry(); brushPts.geometry.setAttribute("position", new THREE.BufferAttribute(pts, 3)); brushPts.visible = pts.length > 0;
  }
  function fillMove(h) { const hit = hitAt(lastCursor, q => q.role !== "hidden"); if (hit) fillDab(h, hit.point); else if (h.view && !h.erase) fillDab(h, pointAlongRay(lastCursor, h.dist)); }

  // The Cloth brush from the view (24 Nov: "there need to be a way to do all of it without it being on the body at
  // all"): the stroke is a patch of screen. A grid of sight lines across it (and a ring round it) meets this piece only,
  // never the body: where a line meets the cloth near where the cloth round it says it should be, that is cloth; where
  // it meets nothing, or only cloth far behind (the other side, seen through the hole), that is hole. The hole's depth
  // is filled smoothly from the cloth round it, and the new cloth reaches two grid steps under the cloth at its edge,
  // 1.5 mm behind it, so the cut stays the visible edge. Faces face the viewer.
  function viewShape(p, dabs, R) {
    if (!dabs.length) return null; const u = S.unit; camera.updateMatrixWorld(); p.mesh.updateMatrixWorld();
    // screen places with x scaled by the view's width over height, so a circle on screen is a circle here
    const asp = camera.aspect || 1, W = new THREE.Vector3(), proj = d => { W.copy(d).project(camera); return [W.x * asp, W.y]; };
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const cs = dabs.map(d => { const c = proj(d), e = proj(d.clone().addScaledVector(right, R)); return [c[0], c[1], Math.hypot(e[0] - c[0], e[1] - c[1])]; });
    // grid spacing: about 4 mm at the stroke's depth
    const d0 = camera.position.distanceTo(dabs[0]), eps = proj(dabs[0].clone().addScaledVector(right, 0.004 * u)), c0 = proj(dabs[0]), cell = Math.max(1e-4, Math.hypot(eps[0] - c0[0], eps[1] - c0[1]));
    const rad = Math.max(...cs.map(c => c[2]));
    // this piece only, as shown now
    const g = p.mesh.geometry, PA = g.attributes.position.array, PW = new Float32Array(PA.length); for (let i = 0; i < PA.length; i += 3) { W.fromArray(PA, i).applyMatrix4(p.mesh.matrixWorld); W.toArray(PW, i); }
    const grid = CoverCore.Grid([{ P: PW, T: g.index.array }], 0.03 * u), bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity], o = camera.position;
    const TI = g.index.array, faceN = new Float32Array(TI.length); for (let t = 0; t < TI.length; t += 3) { const a = TI[t] * 3, b = TI[t + 1] * 3, c = TI[t + 2] * 3;
      const ux = PW[b] - PW[a], uy = PW[b + 1] - PW[a + 1], uz = PW[b + 2] - PW[a + 2], vx = PW[c] - PW[a], vy = PW[c + 1] - PW[a + 1], vz = PW[c + 2] - PW[a + 2]; faceN[t] = uy * vz - uz * vy; faceN[t + 1] = uz * vx - ux * vz; faceN[t + 2] = ux * vy - uy * vx; }
    for (let i = 0; i < PW.length; i += 3) for (let k = 0; k < 3; k++) { bmin[k] = Math.min(bmin[k], PW[i + k] - 0.001 * u); bmax[k] = Math.max(bmax[k], PW[i + k] + 0.001 * u); }
    // the ring round the stroke: about 4 cm past it, reaching further out (to about 10 cm) only while it meets little cloth (a
    // stroke inside a big hole reaches the hole's edge)
    let refD = 0, outSgn = 1, margin = 0.5 * rad + 10 * cell, first, hitAt, x0, x1, y0, y1, step, nx, ny, n, inMask, inRing, dir, hits, depth, fixed, nFix = 0, sum = 0;
    for (let tryM = 0; tryM < 5; tryM++, margin *= 1.8) {
      if (tryM && (S.noViewRing || margin > 25 * cell + 0.5 * rad)) break;
      x0 = Infinity; x1 = -Infinity; y0 = Infinity; y1 = -Infinity; for (const c of cs) { x0 = Math.min(x0, c[0] - c[2] - margin); x1 = Math.max(x1, c[0] + c[2] + margin); y0 = Math.min(y0, c[1] - c[2] - margin); y1 = Math.max(y1, c[1] + c[2] + margin); }
      step = cell; while ((x1 - x0) / step * (y1 - y0) / step > 40000) step *= 1.25;
      nx = Math.ceil((x1 - x0) / step) + 1; ny = Math.ceil((y1 - y0) / step) + 1; n = nx * ny; inMask = new Uint8Array(n); inRing = new Uint8Array(n);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * step, y = y0 + j * step, k = j * nx + i; let m = Infinity;
        for (const c of cs) m = Math.min(m, Math.hypot(x - c[0], y - c[1]) - c[2]); if (m <= 0) inMask[k] = 1; else if (m <= margin) inRing[k] = 1; }
      dir = new Float32Array(n * 3); hits = new Array(n); hitAt = new Array(n); first = new Float64Array(n).fill(Infinity);
      for (let k = 0; k < n; k++) { if (!inMask[k] && !inRing[k]) continue; const i = k % nx, j = (k / nx) | 0; W.set((x0 + i * step) / asp, y0 + j * step, 0.5).unproject(camera).sub(o).normalize(); dir[k * 3] = W.x; dir[k * 3 + 1] = W.y; dir[k * 3 + 2] = W.z;
        // the grid is walked from where the line enters the piece's box (the camera is outside it)
        let t0 = 0, t1 = 20 * d0; for (let a2 = 0; a2 < 3; a2++) { const oa = a2 === 0 ? o.x : a2 === 1 ? o.y : o.z, da = a2 === 0 ? W.x : a2 === 1 ? W.y : W.z;
          if (Math.abs(da) < 1e-12) { if (oa < bmin[a2] || oa > bmax[a2]) t1 = -1; continue; } let ta = (bmin[a2] - oa) / da, tb = (bmax[a2] - oa) / da; if (ta > tb) { const q = ta; ta = tb; tb = q; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); }
        // only cloth seen from its outside counts: a face turned away (a lining, or the inside of the far side, seen
        // through the hole) is part of the hole
        const all = t1 < t0 ? [] : grid.castAll(o.x + W.x * t0, o.y + W.y * t0, o.z + W.z * t0, W.x, W.y, W.z, t1 - t0 + 1e-6); first[k] = all.length ? all[0][0] + t0 : Infinity;
        for (const hh of all) { hh[0] += t0; hh.push(faceN[hh[2] * 3] * W.x + faceN[hh[2] * 3 + 1] * W.y + faceN[hh[2] * 3 + 2] * W.z); } hits[k] = all; }
      // which way the cloth's faces turn toward the viewer: as most of the nearest cloth round the stroke does (a
      // garment may be made with its faces turned in or out; the far side seen through the hole does not count)
      { const fs = []; for (let k = 0; k < n; k++) if (inRing[k] && first[k] < Infinity) fs.push(first[k]); fs.sort((a, b) => a - b);
        const near = fs.length ? fs[Math.floor(fs.length * 0.05)] + 0.04 * u : 0; let fac = 0;
        for (let k = 0; k < n; k++) if (inRing[k] && hits[k] && hits[k].length && hits[k][0][0] <= near) fac += hits[k][0][5] < 0 ? 1 : -1; outSgn = fac >= 0 ? 1 : -1; }
      for (let k = 0; k < n; k++) { if (!hits[k]) continue; const all = hits[k]; hits[k] = all.filter(hh => S.noViewFacing || hh[5] * outSgn < 0).map(hh => hh[0]); hitAt[k] = all.find(hh => hh[0] === hits[k][0]) || null; }
      // the cloth round the stroke: the nearest thing each ring line meets, unless it is far behind the nearest of them
      // (the far side of the garment, seen through the hole)
      const firsts = []; for (let k = 0; k < n; k++) if (inRing[k] && hits[k].length) firsts.push(hits[k][0]); firsts.sort((p1, p2) => p1 - p2);
      depth = new Float64Array(n); fixed = new Uint8Array(n); nFix = 0; sum = 0;
      if (firsts.length) { const ref = firsts[Math.floor(firsts.length * 0.05)], lim = ref + 0.04 * u; refD = ref;
        for (let k = 0; k < n; k++) if (inRing[k] && hits[k].length && hits[k][0] <= lim) { depth[k] = hits[k][0]; fixed[k] = 1; nFix++; sum += depth[k]; } }
      // enough of the ring met cloth (a ring still mostly in the hole, meeting only the far side here and there, grows)
      { let nR = 0; for (let k = 0; k < n; k++) if (inRing[k]) nR++; if (nFix >= Math.max(6, 0.15 * nR)) break; }
    }
    if (nFix < 6) return { fail: "nocloth" };
    // the colours of the cloth round the stroke (its own picture where the ring lines met it)
    let pal = null; { const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material], read = texReader(mats[0]), UVA = g.attributes.uv ? g.attributes.uv.array : null, labs = [], t4 = [0, 0, 0, 0];
      if (read && UVA) for (let k = 0; k < n && labs.length < 800; k++) { if (!fixed[k] || !hitAt[k]) continue; const q = hitAt[k][2]; if (q >= p.origTris) continue; const a = TI[q * 3], b = TI[q * 3 + 1], c = TI[q * 3 + 2], w1 = hitAt[k][3], w2 = hitAt[k][4], w0 = 1 - w1 - w2;
        read(UVA[a * 2] * w0 + UVA[b * 2] * w1 + UVA[c * 2] * w2, UVA[a * 2 + 1] * w0 + UVA[b * 2 + 1] * w1 + UVA[c * 2 + 1] * w2, t4); const r = t4[0] / 255, gg = t4[1] / 255, bl = t4[2] / 255; labs.push([0.3 * r + 0.59 * gg + 0.11 * bl, r - gg, (r + gg) / 2 - bl]); }
      if (labs.length > 20) { const med = k => { const q = labs.map(l => l[k]).sort((x, y) => x - y); return q[q.length >> 1]; }, m = [med(0), med(1), med(2)], mad = k => { const q = labs.map(l => Math.abs(l[k] - m[k])).sort((x, y) => x - y); return Math.max(0.02, q[q.length >> 1]); };
        pal = { m, s: [mad(0), mad(1), mad(2)] }; } }
    const fillIn = () => { const mean = sum / nFix; for (let k = 0; k < n; k++) if (!fixed[k]) depth[k] = mean;
      for (let it = 0; it < 400; it++) for (let k = 0; k < n; k++) { if (fixed[k] || (!inMask[k] && !inRing[k])) continue; const i = k % nx, j = (k / nx) | 0; let s2 = 0, c = 0;
        if (i > 0) { s2 += depth[k - 1]; c++; } if (i < nx - 1) { s2 += depth[k + 1]; c++; } if (j > 0) { s2 += depth[k - nx]; c++; } if (j < ny - 1) { s2 += depth[k + nx]; c++; } if (c) depth[k] = s2 / c; } };
    fillIn();
    // inside the stroke: a line that meets cloth close to that guess is cloth (fixed); the rest is hole
    const tol = 0.02 * u, hole = new Uint8Array(n); let nHole = 0;
    for (let pass = 0; pass < 2; pass++) { for (let k = 0; k < n; k++) { if (!inMask[k]) continue; const near = hits[k].find(s => Math.abs(s - depth[k]) < tol);
        if (near !== undefined && !S.noViewDepth) { if (!fixed[k]) { fixed[k] = 1; nFix++; sum += near; } depth[k] = near; hole[k] = 0; } else if (S.noViewDepth && hits[k].length) { fixed[k] = 1; depth[k] = hits[k][0]; hole[k] = 0; } else { hole[k] = 1; if (fixed[k]) { fixed[k] = 0; nFix--; } } }
      fillIn(); }
    // the new cloth always lies in front of whatever shows through the hole (a lining just behind, seen from inside)
    for (let k = 0; k < n; k++) if (hole[k] && !S.noViewFront && first[k] < depth[k] + 0.0015 * u) depth[k] = first[k] - 0.0015 * u;
    for (let k = 0; k < n; k++) if (hole[k]) nHole++;
    if (nHole < 3) return { fail: "nohole" };
    // the patch: the hole, and two steps of the cloth round it (just behind it)
    const keep = new Uint8Array(n); for (let k = 0; k < n; k++) if (hole[k]) keep[k] = 1;
    for (let r2 = 0; r2 < 2; r2++) { const add = []; for (let k = 0; k < n; k++) { if (keep[k] || !fixed[k]) continue; const i = k % nx, j = (k / nx) | 0;
        if ((i > 0 && keep[k - 1]) || (i < nx - 1 && keep[k + 1]) || (j > 0 && keep[k - nx]) || (j < ny - 1 && keep[k + nx])) add.push(k); } for (const k of add) keep[k] = 2; }
    const idx = new Int32Array(n).fill(-1), P = [], UV2 = [], T = []; const back = 0.0015 * u;
    for (let k = 0; k < n; k++) { if (!keep[k]) continue; idx[k] = P.length / 3; const s2 = depth[k] + (keep[k] === 2 ? back : 0);
      P.push(o.x + dir[k * 3] * s2, o.y + dir[k * 3 + 1] * s2, o.z + dir[k * 3 + 2] * s2); UV2.push((k % nx) * step / cell * 0.004 * u, ((k / nx) | 0) * step / cell * 0.004 * u); }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = idx[j * nx + i], b = idx[j * nx + i + 1], c = idx[(j + 1) * nx + i + 1], d = idx[(j + 1) * nx + i];
      if (a >= 0 && b >= 0 && c >= 0) T.push(a, c, b); if (a >= 0 && c >= 0 && d >= 0) T.push(a, d, c); }
    if (T.length < 9) return null;
    // facing the viewer
    { const a = T[0], b = T[1], c = T[2], ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx; if (fx * (P[a * 3] - o.x) + fy * (P[a * 3 + 1] - o.y) + fz * (P[a * 3 + 2] - o.z) > 0) for (let t = 0; t < T.length; t += 3) { const q = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = q; } }
    // the patch's picture is cloned from the cloth as it is seen: each point takes the picture of the cloth one hole's
    // width away on screen (the way that finds most cloth for this hole, then the others), like the clone brush by hand
    let clone = null; { const UVA = g.attributes.uv ? g.attributes.uv.array : null;
      if (UVA && !S.noViewClone) { const box = (dx, dy, dz) => { let t0 = 0, t1 = 20 * d0; const dd = [dx, dy, dz], oo = [o.x, o.y, o.z];
          for (let a2 = 0; a2 < 3; a2++) { if (Math.abs(dd[a2]) < 1e-12) { if (oo[a2] < bmin[a2] || oo[a2] > bmax[a2]) t1 = -1; continue; } let ta = (bmin[a2] - oo[a2]) / dd[a2], tb = (bmax[a2] - oo[a2]) / dd[a2]; if (ta > tb) { const q = ta; ta = tb; tb = q; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); } return [t0, t1]; };
        const cq = step / 3, cache = new Map(), V = new THREE.Vector3();
        // the picture place of the cloth seen at screen spot (x, y): only this garment's own first-made cloth, at about
        // the depth of the cloth round the hole (not the far side seen through another hole)
        const castAt = (x, y) => { const key = Math.round(x / cq) + "," + Math.round(y / cq); let r = cache.get(key); if (r !== undefined) return r; r = null;
          V.set(x / asp, y, 0.5).unproject(camera).sub(o).normalize(); const [t0, t1] = box(V.x, V.y, V.z);
          if (t1 > t0) { const all = grid.castAll(o.x + V.x * t0, o.y + V.y * t0, o.z + V.z * t0, V.x, V.y, V.z, t1 - t0 + 1e-6), h = all[0];
            if (h && h[2] < p.origTris && (faceN[h[2] * 3] * V.x + faceN[h[2] * 3 + 1] * V.y + faceN[h[2] * 3 + 2] * V.z) * outSgn < 0 && Math.abs(h[0] + t0 - refD) < 0.06 * u) {
              const a = TI[h[2] * 3], b = TI[h[2] * 3 + 1], c = TI[h[2] * 3 + 2], w1 = h[3], w2 = h[4], w0 = 1 - w1 - w2; r = [UVA[a * 2] * w0 + UVA[b * 2] * w1 + UVA[c * 2] * w2, UVA[a * 2 + 1] * w0 + UVA[b * 2 + 1] * w1 + UVA[c * 2 + 1] * w2]; } }
          cache.set(key, r); return r; };
        const hs = []; for (let k = 0; k < n; k++) if (hole[k]) hs.push([x0 + (k % nx) * step, y0 + ((k / nx) | 0) * step]);
        const cands = []; for (let a = 0; a < 8; a++) { const dx = Math.cos(a * Math.PI / 4), dy = Math.sin(a * Math.PI / 4);
          // one brush width away and a little more (out of the stroke, across it), then further
          for (const f of [2.2, 3.5, 5]) { const L = f * rad + 3 * cell; let good = 0, tried = 0; for (let i = 0; i < hs.length; i += Math.max(1, (hs.length / 150) | 0)) { tried++; if (castAt(hs[i][0] + dx * L, hs[i][1] + dy * L)) good++; } cands.push({ dx: dx * L, dy: dy * L, score: good / Math.max(1, tried) }); } }
        cands.sort((a, b) => b.score - a.score); const use = cands.filter(c => c.score > 0.2).slice(0, 8);
        if (use.length) clone = { tries: use.map(c => +c.score.toFixed(2)), at(x, y, z, ok) { const c = proj(V.set(x, y, z)); for (const t of use) { const r = castAt(c[0] + t.dx, c[1] + t.dy); if (r && (!ok || ok(r))) return r; } return null; } }; } }
    return { P: new Float32Array(P), T: new Uint32Array(T), UV2: new Float32Array(UV2), pal, clone, info: { grid: nx + "x" + ny, hole: nHole, ring: nFix, faces: T.length / 3, pal: !!pal, clone: clone ? clone.tries : null } };
  }
  function finishFill(h) {
    brushPts.visible = false;
    if (h.erase) { refreshPieceCard(); markDirty(); toast(h.gone ? "Rubbed away " + h.gone + " faces of painted-on cloth. Ctrl+Z brings them back." : "Nothing painted-on under the brush there.", 2000); if (!h.gone) S.undo.pop(), updateUndoUI(); return h.gone > 0; }
    if (h.view) { const src = S.cloneSrc, srcAt = src && src.piece === h.piece ? src.at : null;
      const sh = viewShape(h.piece, h.dabs, handR());
      if (!sh || sh.fail) { toast(sh && sh.fail === "nocloth" ? "No cloth round the stroke to join to: paint over a hole with the garment around it." : sh && sh.fail === "nohole" ? "No hole under the stroke: the cloth there is whole." : "That stroke is too small.", 3000); return false; }
      h.piece.lastView = sh.info; const ok = closeIds(h.piece, null, null, { brush: true, srcAt, current: true, shape: sh });
      if (ok) toast("Cloth painted on, joined to the cloth round it. Ctrl+Z undoes it; Shift-drag rubs it away.", 2200); return ok; }
    const ids = [...h.ids]; if (ids.length < 3) return false;
    const r = h.r;   // the painted spots are closed whatever the rays met there (a leftover inside wall reads as covered)
    const src = S.cloneSrc, srcAt = src && src.piece === h.piece ? src.at : null, srcWorld = src && src.piece === h.piece && src.world ? src.world : null;
    let ok;
    // the laid-on sheet (24 Nov rework) is OFF: on real Meshy cloth it made spiky planes and fell apart when fitted
    if (!S.sheetBrush) ok = closeIds(h.piece, r, ids, { brush: true, srcAt, current: !S.noFillCurrent });
    else { const tb = performance.now(); const sh = S.testNoSheet ? null : brushSheet(h.piece, ids, { srcWorld }); if (S.timing) console.log("sheet ms", (performance.now() - tb) | 0);
      if (!sh) {   // nothing round the stroke to lay the sheet on: cover it the older way (tucked under) rather than do nothing
        ok = closeIds(h.piece, r, ids, { brush: true, srcAt, current: true });
        if (ok) toast("Cloth painted on, tucked under the edge (no cloth round the stroke to lay it on). Ctrl+Z undoes it.", 3000); return ok; }
      S.lastSheet = sh; ok = addSheet(h.piece, sh); h.piece.lastSheet = { nPin: sh.nPin, nShift: sh.nShift, nClean: sh.nClean, n: sh.n, blobs: sh.blobs }; }
    if (ok) toast("Cloth painted on. Ctrl+Z undoes it; Shift-drag rubs it away.", 2000);
    return ok;
  }
  // The painted-on sheet (consult 24 Nov): built on a fine copy of the body under the stroke (body faces split twice, a
  // few mm apart). Each point measures this piece's OUTER surface straight out from the body (not the inside wall, not
  // other pieces). The outer band of the ring round the stroke is laid exactly on top of the cloth (0.4 mm above it),
  // so the join has no gap and no step and keeps the cloth's slope; the inner ring only has to stay above the cloth (it
  // bridges a belt's groove); across the hole the heights are filled smoothly (slope as well as height, a biharmonic
  // fill), plus the folds of the clean cloth it copies, by the Folds slider. Its picture and folds come from the nearest
  // clean cloth (at least 1.2 cm from the stroke, its colour like the cloth round the hole); the band shows the cloth
  // right under it, fading to the copy. It is carried onto the piece as loaded through the triangles it was measured on.
  function solveFill(nbr, val, fixed, iters) {   // biharmonic fill: minimise |L h|^2 with the fixed values held (CG)
    const n = val.length, x = Float64Array.from(val), free = []; for (let i = 0; i < n; i++) if (!fixed[i]) free.push(i);
    if (!free.length) return x;
    const L = v => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { const nb = nbr[i]; if (!nb.length) continue; let s = 0; for (const j of nb) s += v[j]; o[i] = v[i] - s / nb.length; } return o; };
    const LT = v => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { const nb = nbr[i]; if (!nb.length) continue; o[i] += v[i]; const w = v[i] / nb.length; for (const j of nb) o[j] -= w; } return o; };
    const A = v => LT(L(v));
    // start from a few rounds of neighbour averaging (warm start), then conjugate gradients on the free values
    for (let it = 0; it < 40; it++) for (const i of free) { const nb = nbr[i]; if (!nb.length) continue; let s = 0; for (const j of nb) s += x[j]; x[i] = s / nb.length; }
    let r = A(x); for (let i = 0; i < n; i++) r[i] = fixed[i] ? 0 : -r[i];
    let pp = Float64Array.from(r), rr = 0; for (const i of free) rr += r[i] * r[i];
    for (let it = 0; it < (iters || 400) && rr > 1e-24; it++) {
      const Ap = A(pp); let pAp = 0; for (const i of free) pAp += pp[i] * Ap[i]; if (!(pAp > 0)) break;
      const a = rr / pAp; let rn = 0; for (const i of free) { x[i] += a * pp[i]; r[i] -= a * Ap[i]; rn += r[i] * r[i]; }
      const b = rn / rr; rr = rn; for (const i of free) pp[i] = r[i] + b * pp[i];
    }
    return x;
  }
  function pieceGridOf(p) {   // the piece as shown, in world space, and a ray grid over it (kept until it changes)
    p.mesh.updateMatrixWorld(); const g = p.mesh.geometry, key = g.uuid + ":" + g.attributes.position.version + ":" + p.mesh.matrixWorld.elements.map(v => v.toFixed(5)).join(",");
    if (p.rayGrid && p.rayGrid.key === key) return p.rayGrid;
    const A = g.attributes.position.array, PW = new Float32Array(A.length), v = new THREE.Vector3();
    for (let i = 0; i < A.length; i += 3) { v.fromArray(A, i).applyMatrix4(p.mesh.matrixWorld); v.toArray(PW, i); }
    const I = g.index.array; return p.rayGrid = { key, PW, I, grid: CoverCore.Grid([{ P: PW, T: I }], 0.02 * S.unit) };
  }
  const palOn = () => !S.noFillPalette;   // the colour test on the copied cloth (sources and texels)
  function brushSheet(p, ids, o) {
    const u = S.unit, sm = S.coverSamples, BS = sm.S, BN = sm.N, nv = sm.nv, BT = sm.T, step = sm.step;
    const tuck = Math.max(0.012 * u, 1.6 * step), band = 0.006 * u, lift = 0.0004 * u, zoneR = tuck + 0.03 * u, cleanGap = 0.012 * u;
    const dt = CoverCore.spread(sm.nb, ids, zoneR * 1.01);
    // 1. a fine copy of the body under the stroke and round it
    const pos = [], nrm = [], dd = [], vid = new Map(); let F = [];
    const addV = i => { let k = vid.get(i); if (k === undefined) { k = pos.length / 3; vid.set(i, k); for (let c = 0; c < 3; c++) { pos.push(BS[i * 3 + c]); nrm.push(BN[i * 3 + c]); } dd.push(dt[i]); } return k; };
    for (let t = 0; t < BT.length; t += 3) { const a = BT[t], b = BT[t + 1], c = BT[t + 2]; if (dt[a] <= zoneR && dt[b] <= zoneR && dt[c] <= zoneR) F.push(addV(a), addV(b), addV(c)); }
    if (!F.length) return null;
    for (let lev = 0; lev < (S.noFillSplit ? 0 : 2); lev++) {
      const mid = new Map(), F2 = [];
      const mp = (a, b) => { const key = a < b ? a + "," + b : b + "," + a; let m = mid.get(key); if (m === undefined) { m = pos.length / 3; for (let c = 0; c < 3; c++) { pos.push((pos[a * 3 + c] + pos[b * 3 + c]) / 2); nrm.push(nrm[a * 3 + c] + nrm[b * 3 + c]); } const l = Math.hypot(nrm[m * 3], nrm[m * 3 + 1], nrm[m * 3 + 2]) || 1; for (let c = 0; c < 3; c++) nrm[m * 3 + c] /= l; dd.push((dd[a] + dd[b]) / 2); mid.set(key, m); } return m; };
      for (let t = 0; t < F.length; t += 3) { const a = F[t], b = F[t + 1], c = F[t + 2], ab = mp(a, b), bc = mp(b, c), ca = mp(c, a); F2.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
      F = F2;
    }
    const n = pos.length / 3, nbr = Array.from({ length: n }, () => []);
    for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) { const a = F[t + k], b = F[t + (k + 1) % 3]; if (!nbr[a].includes(b)) nbr[a].push(b); if (!nbr[b].includes(a)) nbr[b].push(a); }
    // 2. this piece's outer surface straight out from each point
    const RG = pieceGridOf(p), PW = RG.PW, I = RG.I, far = 0.07 * u, start = -0.008 * u;   // from just inside the skin: tight cloth often dips under it (a waist band)
    const hm = new Float64Array(n).fill(NaN), anc = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      const nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2], ox = pos[i * 3] + nx * start, oy = pos[i * 3 + 1] + ny * start, oz = pos[i * 3 + 2] + nz * start;
      const hits = RG.grid.castAll(ox, oy, oz, nx, ny, nz, far); if (!hits.length) continue;
      const s0 = hits[0][0]; let pick = null, last = null;
      for (const h of hits) { if (h[0] > s0 + 0.015 * u) break; last = h; const q = h[2], a = I[q * 3] * 3, b = I[q * 3 + 1] * 3, c = I[q * 3 + 2] * 3;
        const ux = PW[b] - PW[a], uy = PW[b + 1] - PW[a + 1], uz = PW[b + 2] - PW[a + 2], vx = PW[c] - PW[a], vy = PW[c + 1] - PW[a + 1], vz = PW[c + 2] - PW[a + 2];
        const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx, fl = Math.hypot(fx, fy, fz) || 1;
        if ((fx * nx + fy * ny + fz * nz) / fl > 0.2) pick = h; }
      const h = S.noFillOuter ? hits[0] : (pick || last); hm[i] = h[0] + start; anc[i] = { q: h[2], b: [1 - h[3] - h[4], h[3], h[4]] };
    }
    // 3. which points do what
    const hole = new Uint8Array(n), ring = new Uint8Array(n), pin = new Uint8Array(n), sheet = new Uint8Array(n);
    for (let i = 0; i < n; i++) { sheet[i] = dd[i] <= tuck ? 1 : 0; hole[i] = dd[i] < 0.5 * step ? 1 : 0; ring[i] = sheet[i] && !hole[i] && !isNaN(hm[i]) ? 1 : 0; pin[i] = ring[i] && dd[i] >= tuck - band ? 1 : 0; }
    if (!pin.some(Boolean)) return null;
    // 4. clean cloth to copy from: away from the stroke, its colour like the cloth round the hole
    const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material], read = texReader(mats[0]), UVA = p.mesh.geometry.attributes.uv ? p.mesh.geometry.attributes.uv.array : null;
    const colAt = i => colAtA(anc[i]), colAtA = an => { if (!read || !UVA || !an) return null; const q = an.q, w = an.b, a = I[q * 3], b = I[q * 3 + 1], c = I[q * 3 + 2]; const t = [0, 0, 0, 0]; read(UVA[a * 2] * w[0] + UVA[b * 2] * w[1] + UVA[c * 2] * w[2], UVA[a * 2 + 1] * w[0] + UVA[b * 2 + 1] * w[1] + UVA[c * 2 + 1] * w[2], t); return t; };
    const toLab = t => { const r = t[0] / 255, g = t[1] / 255, b = t[2] / 255; return [0.3 * r + 0.59 * g + 0.11 * b, r - g, (r + g) / 2 - b]; };
    const cand = []; for (let i = 0; i < n; i++) if (!isNaN(hm[i]) && dd[i] >= cleanGap) cand.push(i);
    let pal = null; if (cand.length > 8 && read) {
      const labs = cand.map(i => toLab(colAt(i))), med = k => { const a = labs.map(l => l[k]).sort((x, y) => x - y); return a[a.length >> 1]; }, m0 = [med(0), med(1), med(2)];
      const mad = k => { const a = labs.map(l => Math.abs(l[k] - m0[k])).sort((x, y) => x - y); return Math.max(0.02, a[a.length >> 1]); }; pal = { m: m0, s: [mad(0), mad(1), mad(2)] };
    }
    const palOK = t => { if (!pal || !palOn()) return true; if (!t) return false; const l = toLab(t); return Math.abs(l[0] - pal.m[0]) < 4 * pal.s[0] + 0.12 && Math.abs(l[1] - pal.m[1]) < 3 * pal.s[1] + 0.05 && Math.abs(l[2] - pal.m[2]) < 3 * pal.s[2] + 0.05; };
    const clean = cand.filter(i => palOK(colAt(i)));
    // nearest clean point along the fine body for every point (Dijkstra carrying its source)
    const src = new Int32Array(n).fill(-1), sd = new Float64Array(n).fill(Infinity), heap = [];
    const push = (i, x) => { heap.push([x, i]); let c = heap.length - 1; while (c) { const q = (c - 1) >> 1; if (heap[q][0] <= heap[c][0]) break; [heap[q], heap[c]] = [heap[c], heap[q]]; c = q; } };
    const popH = () => { const t = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return t; };
    for (const i of clean) { sd[i] = 0; src[i] = i; push(i, 0); }
    while (heap.length) { const [x, i] = popH(); if (x > sd[i]) continue; for (const j of nbr[i]) { const y = x + Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]); if (y < sd[j]) { sd[j] = y; src[j] = src[i]; push(j, y); } } }
    // the cloth this piece's outer surface has at any spot near the body (world), measured as at the sheet's points
    const SG = sampleGrid(), dtS = CoverCore.spread(sm.nb, ids, 0.5 * u);
    const measure = (qx, qy, qz) => {
      const nearL = SG.near(qx, qy, qz, 2.5 * step); let j = -1, bd = Infinity; for (const k of nearL) { const d2 = (BS[k * 3] - qx) ** 2 + (BS[k * 3 + 1] - qy) ** 2 + (BS[k * 3 + 2] - qz) ** 2; if (d2 < bd) { bd = d2; j = k; } }
      if (j < 0 || dtS[j] < cleanGap) return null;
      const nx = BN[j * 3], ny = BN[j * 3 + 1], nz = BN[j * 3 + 2], off = (qx - BS[j * 3]) * nx + (qy - BS[j * 3 + 1]) * ny + (qz - BS[j * 3 + 2]) * nz;
      const ox = qx - off * nx + nx * start, oy = qy - off * ny + ny * start, oz = qz - off * nz + nz * start;
      const hits = RG.grid.castAll(ox, oy, oz, nx, ny, nz, far); if (!hits.length) return null;
      const s0 = hits[0][0]; let pick = null;
      for (const hh of hits) { if (hh[0] > s0 + 0.015 * u) break; const q = hh[2], a = I[q * 3] * 3, b = I[q * 3 + 1] * 3, c = I[q * 3 + 2] * 3;
        const ux = PW[b] - PW[a], uy = PW[b + 1] - PW[a + 1], uz = PW[b + 2] - PW[a + 2], vx = PW[c] - PW[a], vy = PW[c + 1] - PW[a + 1], vz = PW[c + 2] - PW[a + 2];
        const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx, fl = Math.hypot(fx, fy, fz) || 1; if ((fx * nx + fy * ny + fz * nz) / fl > 0.2) pick = hh; }
      if (!pick) return null; const an = { q: pick[2], b: [1 - pick[3] - pick[4], pick[3], pick[4]] };
      if (!palOK(colAtA(an))) return null;
      return { h: pick[0] + start, an };
    };
    // the stroke's blobs, each copied from beside itself: moved across its own short way by its width and a margin
    // (or by the Alt-click spot), the same move for every point, so the copied folds and picture stay whole
    const blob = new Int32Array(n).fill(-1), blobs = [];
    for (let i0 = 0; i0 < n; i0++) { if (!hole[i0] || blob[i0] >= 0) continue; const L = [i0]; blob[i0] = blobs.length;
      for (let t = 0; t < L.length; t++) for (const j of nbr[L[t]]) if (hole[j] && blob[j] < 0) { blob[j] = blobs.length; L.push(j); }
      blobs.push(L); }
    { // every other point belongs to the blob it is nearest along the body
      const Q = []; for (let i = 0; i < n; i++) if (blob[i] >= 0) Q.push(i);
      for (let t = 0; t < Q.length; t++) { const i = Q[t]; for (const j of nbr[i]) if (blob[j] < 0) { blob[j] = blob[i]; Q.push(j); } }
    }
    const shiftOf = blobs.map(L => {
      let cx = 0, cy = 0, cz = 0, mx = 0, my = 0, mz = 0; for (const i of L) { cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; mx += nrm[i * 3]; my += nrm[i * 3 + 1]; mz += nrm[i * 3 + 2]; }
      cx /= L.length; cy /= L.length; cz /= L.length; const ml = Math.hypot(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml;
      if (o.srcWorld) { const d = [o.srcWorld[0] - cx, o.srcWorld[1] - cy, o.srcWorld[2] - cz]; return { dirs: [d], c: [cx, cy, cz] }; }
      // a frame on the blob's middle, and its spread there
      const hx = Math.abs(my) < 0.9 ? 0 : 1, hy = 1 - hx; let e1 = [my * 0 - mz * hy, mz * hx - mx * 0, mx * hy - my * hx];
      { const l = Math.hypot(...e1) || 1; e1 = e1.map(x => x / l); } const e2 = [my * e1[2] - mz * e1[1], mz * e1[0] - mx * e1[2], mx * e1[1] - my * e1[0]];
      let s11 = 0, s12 = 0, s22 = 0; const pr = L.map(i => { const dx = pos[i * 3] - cx, dy = pos[i * 3 + 1] - cy, dz = pos[i * 3 + 2] - cz, a = dx * e1[0] + dy * e1[1] + dz * e1[2], b = dx * e2[0] + dy * e2[1] + dz * e2[2]; s11 += a * a; s12 += a * b; s22 += b * b; return [a, b]; });
      const th = 0.5 * Math.atan2(2 * s12, s11 - s22), c1 = Math.cos(th), sn = Math.sin(th);
      const major = [0, 1, 2].map(k => e1[k] * c1 + e2[k] * sn), minor = [0, 1, 2].map(k => -e1[k] * sn + e2[k] * c1);
      let lo = Infinity, hi = -Infinity, lo2 = Infinity, hi2 = -Infinity; for (const [a, b] of pr) { const s = -a * sn + b * c1, t = a * c1 + b * sn; lo = Math.min(lo, s); hi = Math.max(hi, s); lo2 = Math.min(lo2, t); hi2 = Math.max(hi2, t); }
      const w1 = hi - lo + cleanGap + 0.006 * u, w2 = hi2 - lo2 + cleanGap + 0.006 * u;
      return { dirs: [minor.map(x => x * w1), minor.map(x => -x * w1), major.map(x => x * w2), major.map(x => -x * w2)], c: [cx, cy, cz] };
    });
    // each point's source: the blob's move laid along the body at that point
    const srcH = new Float64Array(n).fill(NaN), srcAn = new Array(n).fill(null);
    const tryDir = (i, d) => { const nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2], dn = d[0] * nx + d[1] * ny + d[2] * nz; let tx = d[0] - dn * nx, ty = d[1] - dn * ny, tz = d[2] - dn * nz; const L0 = Math.hypot(...d), tl = Math.hypot(tx, ty, tz) || 1; tx *= L0 / tl; ty *= L0 / tl; tz *= L0 / tl; return measure(pos[i * 3] + tx, pos[i * 3 + 1] + ty, pos[i * 3 + 2] + tz); };
    let nShift = 0;
    blobs.forEach((L, bi) => {
      const mine = []; for (let i = 0; i < n; i++) if (blob[i] === bi && (sheet[i] || dd[i] < tuck + 0.01 * u)) mine.push(i);
      const dirs = shiftOf[bi].dirs; let order = dirs.map((d, k) => k);
      if (dirs.length > 1) { const score = dirs.map(d => { let ok = 0; for (let t = 0; t < mine.length; t += Math.max(1, (mine.length / 30) | 0)) if (tryDir(mine[t], d)) ok++; return ok; }); order.sort((a, b) => score[b] - score[a] || a - b); }
      for (const i of mine) for (const k of order) { const r = tryDir(i, dirs[k]); if (r) { srcH[i] = r.h; srcAn[i] = r.an; nShift++; break; } }
    });
    // last resort: the nearest clean point along the body
    for (let i = 0; i < n; i++) if (!srcAn[i] && src[i] >= 0 && anc[src[i]]) { srcH[i] = hm[src[i]]; srcAn[i] = anc[src[i]]; }
    // 5. heights: smooth fill from the laid-on band, plus the copied folds
    const fixed = new Uint8Array(n), h0 = new Float64Array(n); let hs = 0, hn = 0;
    for (let i = 0; i < n; i++) if (pin[i]) { fixed[i] = 1; h0[i] = hm[i] + lift; hs += h0[i]; hn++; }
    for (let i = 0; i < n; i++) if (!fixed[i]) h0[i] = hs / hn;
    const isS = i => sheet[i] || fixed[i];
    const nbrS = nbr.map((l, i) => isS(i) ? l.filter(isS) : []);
    let hS = solveFill(nbrS, h0, fixed);
    const amount = S.foldAmount === undefined ? 0.6 : S.foldAmount;
    let h = hS;
    if (amount > 0 && srcAn.some(Boolean)) {
      const hsrc = new Float64Array(n); for (let i = 0; i < n; i++) hsrc[i] = !isNaN(srcH[i]) ? srcH[i] : hS[i];
      const e0 = new Float64Array(n); for (let i = 0; i < n; i++) e0[i] = fixed[i] ? h0[i] - hsrc[i] : 0;
      const e = solveFill(nbrS, e0, fixed); h = new Float64Array(n); for (let i = 0; i < n; i++) h[i] = hS[i] + amount * (hsrc[i] + e[i] - hS[i]);
    }
    // the inner ring only has to stay above the cloth; clamp and fill again a few times
    // (only the lift is filled across, so the copied folds stay)
    for (let it = 0; it < 3; it++) { const d0 = new Float64Array(n); let moved = 0; for (let i = 0; i < n; i++) if (ring[i] && !fixed[i] && h[i] < hm[i] + lift) { d0[i] = hm[i] + lift - h[i]; fixed[i] = 1; moved++; } if (!moved) break;
      const dl = solveFill(nbrS, d0, fixed); for (let i = 0; i < n; i++) if (isS(i)) h[i] += dl[i]; }
    // 6. the sheet in world space, and where each point goes on the piece as loaded
    const PS = new Float64Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) PS[i * 3 + c] = pos[i * 3 + c] + nrm[i * 3 + c] * h[i];
    p.mesh.updateMatrixWorld(); const inv = p.mesh.matrixWorld.clone().invert(), G = p.mesh.geometry.attributes.position.array, B = p.base, v = new THREE.Vector3();
    // a world point on (or just off) a shown triangle, to the same place on that triangle as loaded
    const frame = (P, q) => { const a = I[q * 3] * 3, b = I[q * 3 + 1] * 3, c = I[q * 3 + 2] * 3; let ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2]; const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; let nx = ey * vz - ez * vy, ny = ez * vx - ex * vz, nz = ex * vy - ey * vx; const nl = Math.hypot(nx, ny, nz) || 1, el = Math.hypot(ex, ey, ez) || 1; nx /= nl; ny /= nl; nz /= nl; ex /= el; ey /= el; ez /= el; return [ex, ey, ez, ny * ez - nz * ey, nz * ex - nx * ez, nx * ey - ny * ex, nx, ny, nz]; };
    const toBase = (wx, wy, wz, an) => { v.set(wx, wy, wz).applyMatrix4(inv); const q = an.q, w = an.b, a = I[q * 3] * 3, b = I[q * 3 + 1] * 3, c = I[q * 3 + 2] * 3;
      const fs = frame(G, q), fb = frame(B, q), ox = v.x - (G[a] * w[0] + G[b] * w[1] + G[c] * w[2]), oy = v.y - (G[a + 1] * w[0] + G[b + 1] * w[1] + G[c + 1] * w[2]), oz = v.z - (G[a + 2] * w[0] + G[b + 2] * w[1] + G[c + 2] * w[2]);
      const k1 = ox * fs[0] + oy * fs[1] + oz * fs[2], k2 = ox * fs[3] + oy * fs[4] + oz * fs[5], k3 = ox * fs[6] + oy * fs[7] + oz * fs[8];
      return [0, 1, 2].map(k => B[a + k] * w[0] + B[b + k] * w[1] + B[c + k] * w[2] + k1 * fb[k] + k2 * fb[3 + k] + k3 * fb[6 + k]); };
    const local = i => { v.set(PS[i * 3], PS[i * 3 + 1], PS[i * 3 + 2]).applyMatrix4(inv); return [v.x, v.y, v.z]; };
    // the move from shown to loaded, exact where the point was measured on the cloth, filled smoothly across the hole
    const dsp = [new Float64Array(n), new Float64Array(n), new Float64Array(n)], dfix = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (anc[i] && (ring[i] || !sheet[i])) { const bp = toBase(PS[i * 3], PS[i * 3 + 1], PS[i * 3 + 2], anc[i]), lp = local(i); for (let k = 0; k < 3; k++) dsp[k][i] = bp[k] - lp[k]; dfix[i] = 1; }
    const nbrA = nbr; const dfill = dsp.map(ch => solveFill(nbrA, ch, dfix, 200));
    // 7. picture: where each point copies from (on the piece as loaded): the cloth right under it in the band, fading
    // to the clean source across the hole
    const ancB = an => { const q = an.q, w = an.b, a = I[q * 3] * 3, b = I[q * 3 + 1] * 3, c = I[q * 3 + 2] * 3; return [0, 1, 2].map(k => B[a + k] * w[0] + B[b + k] * w[1] + B[c + k] * w[2]); };
    const LA = new Float64Array(n * 3).fill(NaN), LB = new Float64Array(n * 3).fill(NaN), LW = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const w = Math.min(1, Math.max(0, (tuck - band - dd[i]) / Math.max(1e-6, tuck - band - 0.5 * step))); LW[i] = w * w * (3 - 2 * w);
      if (anc[i] && ring[i]) LA.set(ancB(anc[i]), i * 3);
      if (srcAn[i]) LB.set(ancB(srcAn[i]), i * 3);
    }
    // 8. the sheet's faces (only where all three corners are on the sheet), welded, facing out from the body
    const SF = []; for (let t = 0; t < F.length; t += 3) if (sheet[F[t]] && sheet[F[t + 1]] && sheet[F[t + 2]]) SF.push(F[t], F[t + 1], F[t + 2]);
    if (!SF.length) return null;
    const used = new Map(); for (const i of SF) if (!used.has(i)) used.set(i, used.size);
    const m = used.size, vs = [...used.keys()];
    const Pbase = new Float32Array(m * 3), Pshow = new Float32Array(m * 3), LkA = new Float32Array(m * 3), LkB = new Float32Array(m * 3), LkW = new Float32Array(m);
    vs.forEach((i, k) => { const lp = local(i); for (let c = 0; c < 3; c++) { Pshow[k * 3 + c] = lp[c]; Pbase[k * 3 + c] = lp[c] + dfill[c][i]; LkA[k * 3 + c] = LA[i * 3 + c]; LkB[k * 3 + c] = LB[i * 3 + c]; } LkW[k] = isNaN(LA[i * 3]) ? 1 : isNaN(LB[i * 3]) ? 0 : LW[i]; });
    const T = new Uint32Array(SF.length);
    for (let t = 0; t < SF.length; t += 3) { let a = used.get(SF[t]), b = used.get(SF[t + 1]), c = used.get(SF[t + 2]); const i0 = SF[t];
      const ux = PS[SF[t + 1] * 3] - PS[i0 * 3], uy = PS[SF[t + 1] * 3 + 1] - PS[i0 * 3 + 1], uz = PS[SF[t + 1] * 3 + 2] - PS[i0 * 3 + 2], wx = PS[SF[t + 2] * 3] - PS[i0 * 3], wy = PS[SF[t + 2] * 3 + 1] - PS[i0 * 3 + 1], wz = PS[SF[t + 2] * 3 + 2] - PS[i0 * 3 + 2];
      if ((uy * wz - uz * wy) * nrm[i0 * 3] + (uz * wx - ux * wz) * nrm[i0 * 3 + 1] + (ux * wy - uy * wx) * nrm[i0 * 3 + 2] < 0) { const q = b; b = c; c = q; }
      T[t] = a; T[t + 1] = b; T[t + 2] = c; }
    // a flat layout for its picture, round the body's up line (world), cut at the widest empty arc
    const bodyP = S.pieces.find(q => q.role === "body"), bc = new THREE.Box3().setFromObject(bodyP.mesh).getCenter(new THREE.Vector3());
    const ang = vs.map(i => Math.atan2(PS[i * 3] - bc.x, PS[i * 3 + 2] - bc.z)), sorted = ang.slice().sort((a, b) => a - b);
    let gapA = sorted[0] + 2 * Math.PI - sorted[m - 1], gapAt = sorted[m - 1]; for (let k = 1; k < m; k++) if (sorted[k] - sorted[k - 1] > gapA) { gapA = sorted[k] - sorted[k - 1]; gapAt = sorted[k - 1]; }
    let R = 0; vs.forEach(i => { R += Math.hypot(PS[i * 3] - bc.x, PS[i * 3 + 2] - bc.z); }); R /= m;
    const UV2 = new Float32Array(m * 2); vs.forEach((i, k) => { let a = ang[k] - gapAt; while (a <= 0) a += 2 * Math.PI; while (a > 2 * Math.PI) a -= 2 * Math.PI; UV2[k * 2] = a * R; UV2[k * 2 + 1] = PS[i * 3 + 1]; });
    return { Pbase, Pshow, T, UV2, LkA, LkB, LkW, pal, nShift, blobs: blobs.length, hole, srcH, hS, dd, nPin: pin.reduce((a, b) => a + b, 0), nClean: clean.length, nCand: cand.length, n, hm, pos, nrm, h, pin, PS };
  }
  // the brush's sheet made into cloth on the piece: its own picture baked from the clean cloth, appended welded
  function addSheet(p, sh) {
    const u = S.unit, m = sh.Pbase.length / 3, nT = sh.T.length / 3;
    let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity; for (let k = 0; k < m; k++) { umin = Math.min(umin, sh.UV2[k * 2]); umax = Math.max(umax, sh.UV2[k * 2]); vmin = Math.min(vmin, sh.UV2[k * 2 + 1]); vmax = Math.max(vmax, sh.UV2[k * 2 + 1]); }
    let dens = 1000 / u; const fit = Math.min((PATCH_TEX - 16) / ((umax - umin) * dens || 1), (PATCH_TEX - 16) / ((vmax - vmin) * dens || 1), 1); dens *= fit;
    const rect = patchRect(p, (umax - umin) * dens + 2, (vmax - vmin) * dens + 2), UV = new Float32Array(m * 2);
    for (let k = 0; k < m; k++) { UV[k * 2] = (rect.x + 1 + (sh.UV2[k * 2] - umin) * dens) / PATCH_TEX; UV[k * 2 + 1] = (rect.y + 1 + (vmax - sh.UV2[k * 2 + 1]) * dens) / PATCH_TEX; }
    showLoading("Making the cloth…");
    try {
      bakeSheet(p, sh, UV, rect);
      pushUndo("Cloth brush on " + p.name);
      const f0 = p.mesh.geometry.index.count / 3, nb = p.base.length / 3, TT = new Uint32Array(nT * 3); for (let i = 0; i < nT * 3; i++) TT[i] = nb + sh.T[i];
      applyHeal(p, { P: sh.Pbase, UV, T: TT, parts: [{ start: f0, count: nT, mat: 1, brush: true }], shown: sh.Pshow }, true);
      S.colDirty = true; refreshPieceCard(); markDirty(); p.coverCache = null;
      if (cover && cover.piece === p) { cover.r = coverMapOf(p); cover.focus = -1; drawCover(); }
      return true;
    } finally { hideLoading(); }
  }
  // the painted sheet's picture, texel by texel: the cloth right under it (A) fading into the clean cloth it copies (B),
  // both read on the piece as loaded; a copied texel whose colour is not the cloth's own is dropped; texels that found
  // nothing take their filled neighbours' colour (no smearing along rows), and the rest of its spot is filled the same way
  function bakeSheet(p, sh, UV, rect) {
    const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material], read = texReader(mats[0]), u = S.unit;
    const ctx = p.patchCanvas.getContext("2d"), W = rect.w + 2, H = rect.h + 2, img = ctx.getImageData(rect.x, rect.y, W, H), d = img.data, done = new Uint8Array(W * H);
    if (!read) { ctx.fillStyle = "#999"; ctx.fillRect(rect.x, rect.y, W, H); mats[p.patchMat].map.needsUpdate = true; return; }
    const find = faceFinder(p), cache = new Map(), qs = 0.0005 * u, tA = [0, 0, 0, 0], tB = [0, 0, 0, 0];
    const look = (x, y, z, out) => { const k = Math.round(x / qs) + "," + Math.round(y / qs) + "," + Math.round(z / qs); let uv = cache.get(k);
      if (uv === undefined) { const r = find(x, y, z, 0.006 * u); uv = r && r.uv && r.dist < 0.004 * u ? r.uv : null; cache.set(k, uv); }
      return uv ? read(uv[0], uv[1], out) : null; };
    const pal = sh.pal, palOK = t => { if (!pal || !palOn()) return true; const r = t[0] / 255, g = t[1] / 255, b = t[2] / 255, l = [0.3 * r + 0.59 * g + 0.11 * b, r - g, (r + g) / 2 - b];
      return Math.abs(l[0] - pal.m[0]) < 4 * pal.s[0] + 0.12 && Math.abs(l[1] - pal.m[1]) < 3 * pal.s[1] + 0.05 && Math.abs(l[2] - pal.m[2]) < 3 * pal.s[2] + 0.05; };
    const A = sh.LkA, B = sh.LkB, Wt = sh.LkW, T = sh.T; let nMiss = 0, nDrop = 0;
    for (let t = 0; t < T.length; t += 3) {
      const v = [T[t], T[t + 1], T[t + 2]], xs = v.map(k => UV[k * 2] * PATCH_TEX - rect.x), ys = v.map(k => UV[k * 2 + 1] * PATCH_TEX - rect.y);
      const okA = v.every(k => !isNaN(A[k * 3])), okB = v.every(k => !isNaN(B[k * 3]));
      const den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2]); if (Math.abs(den) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)) + 1), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 1), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)) + 1);
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const j = py * W + px; if (done[j]) continue; const fx = px + 0.5, fy = py + 0.5;
        let l0 = ((ys[1] - ys[2]) * (fx - xs[2]) + (xs[2] - xs[1]) * (fy - ys[2])) / den, l1 = ((ys[2] - ys[0]) * (fx - xs[2]) + (xs[0] - xs[2]) * (fy - ys[2])) / den, l2 = 1 - l0 - l1;
        if (l0 < -0.05 || l1 < -0.05 || l2 < -0.05) continue; l0 = Math.max(0, l0); l1 = Math.max(0, l1); l2 = Math.max(0, l2); const ls = l0 + l1 + l2; l0 /= ls; l1 /= ls; l2 /= ls;
        const at = (P, c) => P[v[0] * 3 + c] * l0 + P[v[1] * 3 + c] * l1 + P[v[2] * 3 + c] * l2;
        let w = okA ? (okB ? Wt[v[0]] * l0 + Wt[v[1]] * l1 + Wt[v[2]] * l2 : 0) : 1;
        const ca = okA && w < 1 ? look(at(A, 0), at(A, 1), at(A, 2), tA) : null;
        let cb = okB && w > 0 ? look(at(B, 0), at(B, 1), at(B, 2), tB) : null; if (cb && !palOK(cb)) { cb = null; nDrop++; }
        if (!ca && !cb) { nMiss++; continue; } if (!ca) w = 1; else if (!cb) w = 0;
        const i = j * 4; for (let c = 0; c < 3; c++) d[i + c] = (ca ? ca[c] : 0) * (1 - w) + (cb ? cb[c] : 0) * w; d[i + 3] = 255; done[j] = 1;
      }
    }
    // fill the rest outward from what was found, each texel the mean of its filled neighbours
    const Q = []; for (let j = 0; j < W * H; j++) if (done[j]) Q.push(j);
    if (!Q.length) { for (let j = 0; j < W * H; j++) { d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = 150; d[j * 4 + 3] = 255; } }
    for (let t = 0; t < Q.length; t++) { const j = Q[t], x = j % W, y = (j / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const k = Y * W + X; if (done[k]) continue;
        let r = 0, g = 0, b = 0, m = 0; for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X2 = X + ex, Y2 = Y + ey; if (X2 < 0 || Y2 < 0 || X2 >= W || Y2 >= H) continue; const q = Y2 * W + X2; if (done[q]) { r += d[q * 4]; g += d[q * 4 + 1]; b += d[q * 4 + 2]; m++; } }
        d[k * 4] = r / m; d[k * 4 + 1] = g / m; d[k * 4 + 2] = b / m; d[k * 4 + 3] = 255; done[k] = 1; Q.push(k); } }
    ctx.putImageData(img, rect.x, rect.y); mats[p.patchMat].map.needsUpdate = true;
    p.lastBake = { texels: W * H, miss: nMiss, dropped: nDrop, lookups: cache.size };
  }

  /* ---------- closing a hole: cloth grown out from the body, tucked under the cut edge ---------- */
  // The patch follows the body's curve at the garment's own distance from it, reaches about a centimetre under the cut
  // edge all round (the cut stays the visible edge, so a little slip never opens a gap), and joins the garment's cloth
  // net there, so it moves with the garment. Its picture is its own (the garment's picture is never changed): copied
  // from the cloth just beside the hole, as if with a clone brush.
  function ensurePatchMat(p) {
    if (p.patchMat !== undefined) return p.patchMat;
    const mats = Array.isArray(p.mesh.material) ? p.mesh.material.slice() : [p.mesh.material], m0 = mats[0];
    const cv = document.createElement("canvas"); cv.width = cv.height = PATCH_TEX; const g = cv.getContext("2d"); g.fillStyle = "#888"; g.fillRect(0, 0, cv.width, cv.height);
    const tex = new THREE.CanvasTexture(cv); tex.flipY = false; if (m0.map) { tex.encoding = m0.map.encoding; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; }
    const m = m0.clone(); m.map = tex; m.normalMap = null; m.name = (m0.name || p.name) + "_patches"; m.needsUpdate = true;
    mats.push(m); p.mesh.material = mats; p.patchMat = mats.length - 1; p.patchCanvas = cv; p.patchShelf = { x: 0, y: 0, row: 0 };
    return p.patchMat;
  }
  const PATCH_TEX = 2048;
  function patchRect(p, w, h) {   // a free spot in the piece's patch picture, shelf by shelf
    ensurePatchMat(p); const sh = p.patchShelf, W = PATCH_TEX, pad = 4; w = Math.min(W - 2 * pad, Math.ceil(w)); h = Math.min(W - 2 * pad, Math.ceil(h));
    if (sh.x + w + 2 * pad > W) { sh.x = 0; sh.y += sh.row; sh.row = 0; }
    if (sh.y + h + 2 * pad > W) { sh.x = 0; sh.y = 0; sh.row = 0; }   // full: start over at the top (older patches may be painted over)
    const r = { x: sh.x + pad, y: sh.y + pad, w, h }; sh.x += w + 2 * pad; sh.row = Math.max(sh.row, h + 2 * pad); return r;
  }
  // the garment's own picture at full size, read by texture place
  function texReader(m) {
    if (!m || !m.map || !m.map.image) return null; const img = m.map.image, w = img.width || 0, h = img.height || 0; if (!w || !h) return null;
    let d; if (img.getContext) d = img.getContext("2d").getImageData(0, 0, w, h).data; else { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d"); g.drawImage(img, 0, 0); d = g.getImageData(0, 0, w, h).data; }
    const flip = m.map.flipY;
    return (u, v, out) => { u -= Math.floor(u); v -= Math.floor(v); if (flip) v = 1 - v; const x = Math.min(w - 1, (u * w) | 0), y = Math.min(h - 1, (v * h) | 0), i = (y * w + x) * 4; out[0] = d[i]; out[1] = d[i + 1]; out[2] = d[i + 2]; out[3] = d[i + 3]; return out; };
  }
  // nearest point on the garment's own faces (as loaded, not patches): face, and its texture place
  function faceFinder(p) {
    const P = p.base, T = p.mesh.geometry.index.array, nf = p.origTris, UV = p.mesh.geometry.attributes.uv ? p.mesh.geometry.attributes.uv.array : null;
    let s = 0; for (let f = 0; f < Math.min(nf, 3000); f++) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3; s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); }
    const cell = Math.max(1e-4, 3 * s / Math.min(nf, 3000)), grid = new Map(), key = (x, y, z) => x + "," + y + "," + z;
    for (let f = 0; f < nf; f++) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3; const k = key(Math.floor((P[a] + P[b] + P[c]) / 3 / cell), Math.floor((P[a + 1] + P[b + 1] + P[c + 1]) / 3 / cell), Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / cell)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(f); }
    const q = [0, 0, 0, 0, 0, 0];
    return (x, y, z, maxR) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell); let best = Infinity, bf = -1, bu = 0, bv = 0, bw = 0;
      for (let r = 1; r <= Math.max(1, Math.ceil(maxR / cell)) + 1; r++) {
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) { if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r && r > 1) continue; const l = grid.get(key(cx + a, cy + b, cz + c)); if (l) for (const f of l) { const d = D.closestOnTri(x, y, z, P, T[f * 3] * 3, T[f * 3 + 1] * 3, T[f * 3 + 2] * 3, q); if (d < best) { best = d; bf = f; bu = q[3]; bv = q[4]; bw = q[5]; } } }
        if (bf >= 0 && Math.sqrt(best) < (r - 1) * cell) break;
      }
      if (bf < 0) return null; const dist = Math.sqrt(best);
      const uv = UV ? [UV[T[bf * 3] * 2] * bu + UV[T[bf * 3 + 1] * 2] * bv + UV[T[bf * 3 + 2] * 2] * bw, UV[T[bf * 3] * 2 + 1] * bu + UV[T[bf * 3 + 1] * 2 + 1] * bv + UV[T[bf * 3 + 2] * 2 + 1] * bw] : null;
      return { f: bf, dist, uv, u: bu, v: bv, w: bw };
    };
  }
  function faceMaterial(p, f) { const g = p.mesh.geometry, mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material]; if (!g.groups || !g.groups.length) return mats[0]; const i = f * 3, gr = g.groups.find(q => i >= q.start && i < q.start + q.count); return mats[gr ? gr.materialIndex : 0]; }
  function closeHole(k) {
    const c = cover; if (!c || S.noClose) return false; const pl = c.r.places[k]; if (!pl) return false;
    return closeIds(c.piece, c.r, pl.ids, {});
  }
  // new cloth over these body samples (ids), on piece p, from its cover map r. o.brush marks it as painted on (the Cloth
  // brush can rub it away again); o.off moves where its picture is copied from (the Alt-click source)
  function closeIds(p, r, ids, o) {
    const u = S.unit;
    const ps = o.shape || CoverCore.patchShape(S.coverSamples, r, ids, { tuck: 0.012 * u, under: 0.0015 * u, standoff: 0.01 * u });
    if (!ps) { toast("That spot is too small to close this way.", 2500); return false; }
    // one round of splitting each face in four, so the patch is about as fine as the garment's net (a shape made from
    // the view is fine already)
    let P = Array.from(ps.P), U2 = Array.from(ps.UV2), T = Array.from(ps.T); if (!o.shape) { const mid = new Map(), T2 = [];
      const mp = (a, b) => { const key = a < b ? a + "," + b : b + "," + a; let m = mid.get(key); if (m === undefined) { m = P.length / 3; for (let q = 0; q < 3; q++) P.push((P[a * 3 + q] + P[b * 3 + q]) / 2); U2.push((U2[a * 2] + U2[b * 2]) / 2, (U2[a * 2 + 1] + U2[b * 2 + 1]) / 2); mid.set(key, m); } return m; };
      for (let t = 0; t < T.length; t += 3) { const a = T[t], b = T[t + 1], cc = T[t + 2], ab = mp(a, b), bc = mp(b, cc), ca = mp(cc, a); T2.push(a, ab, ca, ab, b, bc, ca, bc, cc, ab, bc, ca); } T = T2; }
    // made on the piece as it is shown now (the Cloth brush): carried back onto the piece as loaded, so it rides the cloth
    // net in the right place however the piece has been fitted, tightened or moved
    const Pw = o.shape && o.shape.clone ? P.slice() : null;
    if (o.current) { p.mesh.updateMatrixWorld(); const inv = p.mesh.matrixWorld.clone().invert(), v = new THREE.Vector3(), g = p.mesh.geometry, o3 = [0, 0, 0];
      const map = faceMap(g.attributes.position.array, p.base, g.index.array, g.index.count / 3);
      for (let i = 0; i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(inv); map(v.x, v.y, v.z, o3); P[i] = o3[0]; P[i + 1] = o3[1]; P[i + 2] = o3[2]; } }
    // the Alt-click source: the picture is copied from there (its offset from the patch's middle, on the piece as loaded)
    if (o.srcAt && !o.off) { let x = 0, y = 0, z = 0; const n = P.length / 3; for (let i = 0; i < P.length; i += 3) { x += P[i]; y += P[i + 1]; z += P[i + 2]; } o.off = [o.srcAt[0] - x / n, o.srcAt[1] - y / n, o.srcAt[2] - z / n]; }
    // each face its own corners (so the band's seam can carry on past the end of its picture)
    const nT = T.length / 3, SP = new Float32Array(nT * 9), SPw = Pw ? new Float32Array(nT * 9) : null, SU = new Float32Array(nT * 6); let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity, span = 0;
    for (let k2 = 0; k2 < U2.length; k2 += 2) { umin = Math.min(umin, U2[k2]); umax = Math.max(umax, U2[k2]); } span = umax - umin;
    for (let t = 0; t < nT; t++) { const us = [0, 1, 2].map(j => U2[T[t * 3 + j] * 2]); const wrap = Math.max(...us) - Math.min(...us) > span / 2;
      for (let j = 0; j < 3; j++) { const v = T[t * 3 + j]; for (let q = 0; q < 3; q++) { SP[t * 9 + j * 3 + q] = P[v * 3 + q]; if (SPw) SPw[t * 9 + j * 3 + q] = Pw[v * 3 + q]; } let uu = U2[v * 2]; if (wrap && uu < umin + span / 2) uu += span; SU[t * 6 + j * 2] = uu; SU[t * 6 + j * 2 + 1] = U2[v * 2 + 1]; } }
    umin = Infinity; umax = -Infinity; for (let k2 = 0; k2 < SU.length; k2 += 2) { umin = Math.min(umin, SU[k2]); umax = Math.max(umax, SU[k2]); vmin = Math.min(vmin, SU[k2 + 1]); vmax = Math.max(vmax, SU[k2 + 1]); }
    // its picture: about as fine as the garment's, in a free spot of the piece's patch picture
    let dens = 1000 / u; const fit = Math.min((PATCH_TEX - 16) / ((umax - umin) * dens || 1), (PATCH_TEX - 16) / ((vmax - vmin) * dens || 1), 1); dens *= fit;
    const rect = patchRect(p, (umax - umin) * dens + 2, (vmax - vmin) * dens + 2), UV = new Float32Array(nT * 6);
    for (let k2 = 0; k2 < SU.length; k2 += 2) { UV[k2] = (rect.x + 1 + (SU[k2] - umin) * dens) / PATCH_TEX; UV[k2 + 1] = (rect.y + 1 + (vmax - SU[k2 + 1]) * dens) / PATCH_TEX; }
    if (!o.quiet) showLoading(o.brush ? "Making the cloth…" : "Closing the hole…");
    try {
      const tb = performance.now(); bakePatch(p, SP, UV, rect, o.off, o.shape && o.shape.pal, SPw && !o.off ? { at: o.shape.clone.at, SPw } : null); if (S.timing) console.log("bake ms", (performance.now() - tb) | 0);
      if (!o.quiet) pushUndo((o.brush ? "Cloth brush on " : "Close a hole in ") + p.name);
      const f0 = p.mesh.geometry.index.count / 3, nb = p.base.length / 3, TT = new Uint32Array(nT * 3); for (let i = 0; i < nT * 3; i++) TT[i] = nb + i;
      const part = { start: f0, count: nT, mat: 1 }; if (o.brush) part.brush = true;
      const th = performance.now(); applyHeal(p, { P: SP, UV, T: TT, parts: [part] }, true); if (S.timing) console.log("heal ms", (performance.now() - th) | 0);
      S.colDirty = true; refreshPieceCard(); markDirty(); p.coverCache = null;
      // it is covered now: look again
      if (cover && cover.piece === p) { const tc = performance.now(); cover.r = coverMapOf(p); cover.focus = -1; drawCover(); if (S.timing) console.log("cover ms", (performance.now() - tc) | 0); }
      if (!o.brush && !o.quiet) toast("Closed: new cloth tucked under the edge all round, " + nT.toLocaleString("en-US") + " faces. Ctrl+Z undoes it.", 3000);
      return true;
    } finally { hideLoading(); }
  }
  // the patch's picture: every texel takes the garment's picture from just beside the hole (moved across it by a bit
  // more than the hole is wide, up or down, or sideways for a tall narrow gap), as a clone brush would
  function bakePatch(p, SP, UV, rect, off, palIn, clone) {
    const T0 = performance.now(), mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material], read = texReader(mats[0]), T1 = performance.now(), find = faceFinder(p), u = S.unit; const T2 = performance.now(); let nSmooth = 0, nLook = 0;
    const ctx = p.patchCanvas.getContext("2d"), img = ctx.getImageData(rect.x, rect.y, rect.w + 2, rect.h + 2), d = img.data, W = rect.w + 2;
    // how far to move: across the hole's short way
    let y0 = Infinity, y1 = -Infinity; for (let i = 1; i < SP.length; i += 3) { y0 = Math.min(y0, SP[i]); y1 = Math.max(y1, SP[i]); }
    let a0 = Infinity, a1 = -Infinity; for (let k = 0; k < UV.length; k += 2) { a0 = Math.min(a0, UV[k]); a1 = Math.max(a1, UV[k]); }
    const tall = y1 - y0, wide = (a1 - a0) * PATCH_TEX / (1000 / u);
    // the colours of the cloth round the hole as it is seen (from the Cloth brush): a copied texel far from them (a
    // lining's or a trim's colour, found where the copy landed next to another hole) is not used
    const bakePal = S.noBakePalette ? null : palIn || null;
    const bakePalOK = t => { if (!bakePal) return true; const r = t[0] / 255, g = t[1] / 255, bl = t[2] / 255, l = [0.3 * r + 0.59 * g + 0.11 * bl, r - g, (r + g) / 2 - bl];
      return Math.abs(l[0] - bakePal.m[0]) < 4 * bakePal.s[0] + 0.12 && Math.abs(l[1] - bakePal.m[1]) < 3 * bakePal.s[1] + 0.05 && Math.abs(l[2] - bakePal.m[2]) < 3 * bakePal.s[2] + 0.05; };
    const vertical = tall <= wide * 1.2, reach = (vertical ? tall : Math.min(wide, 0.3 * u)) + 0.025 * u;
    const tmp = [0, 0, 0, 0], tmpUV = [0, 0], miss = new Uint8Array(W * (rect.h + 2)), done = new Uint8Array(W * (rect.h + 2));
    // try both ways (up and down, or left and right) on a few points; take the one that lands on cloth more
    const sampleShift = sgn => { let hit = 0; for (let t = 0; t < SP.length / 9; t += Math.max(1, (SP.length / 9 / 40) | 0)) { const x = SP[t * 9], y = SP[t * 9 + 1], z = SP[t * 9 + 2]; const q = shiftPoint(x, y, z, sgn); const r = find(q[0], q[1], q[2], 0.03 * u); if (r && r.dist < 0.02 * u) hit++; } return hit; };
    const side = new THREE.Vector3(), bodyP = S.pieces.find(q => q.role === "body"), bc = bodyP ? new THREE.Box3().setFromObject(bodyP.mesh).getCenter(new THREE.Vector3()) : new THREE.Vector3();
    function shiftPoint(x, y, z, sgn) {
      if (off) return [x + off[0], y + off[1], z + off[2]];   // copied from the spot he Alt-clicked
      if (vertical) return [x, y + sgn * reach, z];
      // sideways round the body, along the cloth
      side.set(z - bc.z, 0, -(x - bc.x)).normalize(); return [x + side.x * sgn * reach, y, z + side.z * sgn * reach];
    }
    // how far apart two spots on the garment's picture are for a given distance on the cloth (middle of a few faces)
    const uvPerM = (() => { const P = p.base, T = p.mesh.geometry.index.array, A = p.mesh.geometry.attributes.uv, r = []; if (!A) return 0;
      for (let f = 0; f < p.origTris; f += Math.max(1, (p.origTris / 400) | 0)) { const a = T[f * 3], b = T[f * 3 + 1], dp = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (dp > 0) r.push(Math.hypot(A.array[a * 2] - A.array[b * 2], A.array[a * 2 + 1] - A.array[b * 2 + 1]) / dp); }
      r.sort((x, y) => x - y); return r.length ? r[r.length >> 1] : 0; })();
    const sgn = sampleShift(1) >= sampleShift(-1) ? 1 : -1, cache = new Map(), qs = 0.0006 * u;   // texels this close share a lookup
    if (!read) { ctx.fillStyle = "#999"; ctx.fillRect(rect.x, rect.y, rect.w + 2, rect.h + 2); p.patchMatTex && (p.patchMatTex.needsUpdate = true); return; }
    const look = (q, maxR) => { const ck = Math.round(q[0] / qs) + "," + Math.round(q[1] / qs) + "," + Math.round(q[2] / qs); let uvq = cache.get(ck); if (uvq === undefined) { const r = find(q[0], q[1], q[2], maxR); uvq = r && r.uv && r.dist < 0.03 * u ? r.uv : null; cache.set(ck, uvq); } return uvq; };
    // draw every face's texels. A face (or a quarter of it, and so on down) whose three moved corners land on one smooth
    // stretch of the garment's picture just blends the three picture places; only small leftovers look texel by texel
    const smoothOK = (cq, cu) => { if (BREAK_BAKEFAST || !(uvPerM > 0) || !cu[0] || !cu[1] || !cu[2]) return false;
      for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, dw = Math.hypot(cq[a][0] - cq[b][0], cq[a][1] - cq[b][1], cq[a][2] - cq[b][2]), du = Math.hypot(cu[a][0] - cu[b][0], cu[a][1] - cu[b][1]); if (du > 1.6 * dw * uvPerM + 1e-4) return false; } return true; };
    function raster(xs, ys, mode, cu, t, L) {   // mode 0: blend corners, 1: look per texel, 2: nothing found
      const minx = Math.max(0, Math.floor(Math.min(xs[0], xs[1], xs[2])) - 1), maxx = Math.min(W - 1, Math.ceil(Math.max(xs[0], xs[1], xs[2])) + 1), miny = Math.max(0, Math.floor(Math.min(ys[0], ys[1], ys[2])) - 1), maxy = Math.min(rect.h + 1, Math.ceil(Math.max(ys[0], ys[1], ys[2])) + 1);
      const den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2]); if (Math.abs(den) < 1e-9) return;
      for (let py = miny; py <= maxy; py++) for (let px = minx; px <= maxx; px++) {
        const fx = px + 0.5, fy = py + 0.5, l0 = ((ys[1] - ys[2]) * (fx - xs[2]) + (xs[2] - xs[1]) * (fy - ys[2])) / den, l1 = ((ys[2] - ys[0]) * (fx - xs[2]) + (xs[0] - xs[2]) * (fy - ys[2])) / den, l2 = 1 - l0 - l1;
        if (l0 < -0.08 || l1 < -0.08 || l2 < -0.08) continue;   // a little past the edge, so no seams show between faces
        const j = py * W + px, i = j * 4; if (done[j]) continue;   // already drawn by a neighbour
        let uvq = null; const m0 = Math.max(0, l0), m1 = Math.max(0, l1), m2 = Math.max(0, l2), ms = m0 + m1 + m2;
        if (mode === 0) { uvq = tmpUV; uvq[0] = (cu[0][0] * m0 + cu[1][0] * m1 + cu[2][0] * m2) / ms; uvq[1] = (cu[0][1] * m0 + cu[1][1] * m1 + cu[2][1] * m2) / ms; }
        else if (mode === 1) { const w0 = (L[0][0] * m0 + L[1][0] * m1 + L[2][0] * m2) / ms, w1 = (L[0][1] * m0 + L[1][1] * m1 + L[2][1] * m2) / ms, w2 = 1 - w0 - w1;
          if (clone) { const Q = clone.SPw; uvq = clone.at(Q[t * 9] * w0 + Q[t * 9 + 3] * w1 + Q[t * 9 + 6] * w2, Q[t * 9 + 1] * w0 + Q[t * 9 + 4] * w1 + Q[t * 9 + 7] * w2, Q[t * 9 + 2] * w0 + Q[t * 9 + 5] * w1 + Q[t * 9 + 8] * w2, cloneOK); if (uvq) nClone++; }
          if (!uvq) uvq = lookAround(SP[t * 9] * w0 + SP[t * 9 + 3] * w1 + SP[t * 9 + 6] * w2, SP[t * 9 + 1] * w0 + SP[t * 9 + 4] * w1 + SP[t * 9 + 7] * w2, SP[t * 9 + 2] * w0 + SP[t * 9 + 5] * w1 + SP[t * 9 + 8] * w2); }
        if (!uvq) { miss[j] = 1; continue; } read(uvq[0], uvq[1], tmp); if (!bakePalOK(tmp)) { miss[j] = 1; continue; } miss[j] = 0; done[j] = 1; d[i] = tmp[0]; d[i + 1] = tmp[1]; d[i + 2] = tmp[2]; d[i + 3] = 255;
      }
    }
    // a texel whose copy lands off the cloth (in another hole, past the garment's edge) or on a colour not the
    // garment's (a lining, a trim) looks again a little further off each way: 3, 6, 10 and 16 cm up, down and sideways
    const tmp2 = [0, 0, 0, 0], tmp3 = [0, 0, 0, 0]; let nClone = 0; const cloneOK = r => { read(r[0], r[1], tmp3); return bakePalOK(tmp3); };
    function lookAround(x, y, z) {
      const q0 = shiftPoint(x, y, z, sgn); let r = look(q0, 0.015 * u); if (r) { read(r[0], r[1], tmp2); if (bakePalOK(tmp2)) return r; }
      if (off || S.noBakeAround) return null;
      for (const dd of [0.03, 0.06, 0.1, 0.16]) { const D = dd * u; side.set(z - bc.z, 0, -(x - bc.x)).normalize();
        for (const o2 of [[0, D, 0], [0, -D, 0], [side.x * D, 0, side.z * D], [-side.x * D, 0, -side.z * D]]) { r = look([x + o2[0], y + o2[1], z + o2[2]], 0.015 * u); if (r) { read(r[0], r[1], tmp2); if (bakePalOK(tmp2)) return r; } } }
      return null;
    }
    function sub(t, L, depth) {   // L: the piece's three corners as shares of face t's corners
      if (clone) { const xs = L.map(l => (UV[t * 6] * l[0] + UV[t * 6 + 2] * l[1] + UV[t * 6 + 4] * l[2]) * PATCH_TEX - rect.x), ys = L.map(l => (UV[t * 6 + 1] * l[0] + UV[t * 6 + 3] * l[1] + UV[t * 6 + 5] * l[2]) * PATCH_TEX - rect.y); return raster(xs, ys, 1, null, t, L); }
      const cq = L.map(l => shiftPoint(SP[t * 9] * l[0] + SP[t * 9 + 3] * l[1] + SP[t * 9 + 6] * l[2], SP[t * 9 + 1] * l[0] + SP[t * 9 + 4] * l[1] + SP[t * 9 + 7] * l[2], SP[t * 9 + 2] * l[0] + SP[t * 9 + 5] * l[1] + SP[t * 9 + 8] * l[2], sgn));
      const cu = cq.map(q => look(q, 0.015 * u)).map(v => v && [v[0], v[1]]);
      const xs = L.map(l => (UV[t * 6] * l[0] + UV[t * 6 + 2] * l[1] + UV[t * 6 + 4] * l[2]) * PATCH_TEX - rect.x), ys = L.map(l => (UV[t * 6 + 1] * l[0] + UV[t * 6 + 3] * l[1] + UV[t * 6 + 5] * l[2]) * PATCH_TEX - rect.y);
      if (smoothOK(cq, cu)) { nSmooth++; return raster(xs, ys, 0, cu, t, L); }
      const area = Math.abs((xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0])) / 2;
      if (area > 6 && depth < 7 && !BREAK_BAKEFAST) { const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], a = m(L[0], L[1]), b2 = m(L[1], L[2]), c2 = m(L[2], L[0]);
        sub(t, [L[0], a, c2], depth + 1); sub(t, [a, L[1], b2], depth + 1); sub(t, [c2, b2, L[2]], depth + 1); sub(t, [a, b2, c2], depth + 1); return; }
      raster(xs, ys, !cu[0] && !cu[1] && !cu[2] && area <= 6 ? 2 : 1, cu, t, L);
    }
    for (let t = 0; t < SP.length / 9; t++) sub(t, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 0);
    // texels that found no cloth (the shift landed in another hole) take their nearest filled neighbour's colour
    for (let pass = 0; pass < 2; pass++) for (let py = 0; py < rect.h + 2; py++) { let last = -1;
      for (let k = 0; k < W; k++) { const px = pass ? W - 1 - k : k, i = (py * W + px) * 4; const j = py * W + px; if (done[j]) last = i; else if (last >= 0 && miss[j]) { d[i] = d[last]; d[i + 1] = d[last + 1]; d[i + 2] = d[last + 2]; d[i + 3] = 255; miss[j] = 0; done[j] = 1; } } }
    // texels that found no cloth at all (a big stroke whose copy landed in another hole) take the garment's usual
    // colour (the middle of its picture over its own faces), not the patch picture's blank grey
    const nDone = done.reduce((a, b) => a + b, 0);
    if (!S.noBakeGrow) { const T = p.mesh.geometry.index.array, A = p.mesh.geometry.attributes.uv, cs = [[], [], []];
      if (A) for (let f = 0; f < p.origTris; f += Math.max(1, (p.origTris / 600) | 0)) { const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2]; read((A.array[a * 2] + A.array[b * 2] + A.array[c * 2]) / 3, (A.array[a * 2 + 1] + A.array[b * 2 + 1] + A.array[c * 2 + 1]) / 3, tmp); for (let k = 0; k < 3; k++) cs[k].push(tmp[k]); }
      // the cloth this patch did copy, if enough of it found cloth (its own shade); else the whole garment's
      if (nDone > 200) { cs[0] = []; cs[1] = []; cs[2] = []; for (let j = 0; j < W * (rect.h + 2); j += 3) if (done[j]) for (let k = 0; k < 3; k++) cs[k].push(d[j * 4 + k]); }
      const med = cs.map(a => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 150; });
      for (let j = 0; j < W * (rect.h + 2); j++) if (!done[j]) { d[j * 4] = med[0]; d[j * 4 + 1] = med[1]; d[j * 4 + 2] = med[2]; d[j * 4 + 3] = 255; done[j] = 1; } }
    ctx.putImageData(img, rect.x, rect.y);
    mats[p.patchMat].map.needsUpdate = true;
    p.lastBake = { cloned: nClone, texels: nDone, filled: done.reduce((a, b) => a + b, 0), all: W * (rect.h + 2), lookups: cache.size, ms: performance.now() - T0 };
    if (S.timing) console.log("bake parts ms: read", (T1 - T0) | 0, "finder", (T2 - T1) | 0, "texels", (performance.now() - T2) | 0, "faces", SP.length / 9, "smooth-tried", nSmooth, "lookups", cache.size, "rect", rect.w, rect.h);
  }
  /* ---------- clone brush (K): copy the garment's own cloth from one spot onto another ---------- */
  // Alt-click sets where to copy from. Dragging then paints: each texel under the hand takes the picture found the same
  // distance and direction away on the cloth (measured on the piece as it was loaded, so a drape does not smear it), as
  // a clone brush in a paint program does. Works on the garment's own picture and on the pictures of closed holes.
  function pieceHit(p2, filter) {   // the face under the cursor and the spot on the piece as loaded
    setRay(p2); const list = S.pieces.filter(q => q.role !== "hidden" && q.role !== "body" && (!filter || filter(q))).map(q => q.mesh), h = ray.intersectObjects(list, false)[0]; if (!h || !h.face) return null;
    const p = h.object.userData.piece, g = p.mesh.geometry, X = g.attributes.position.array, a = h.face.a, b = h.face.b, c = h.face.c;
    const lp = h.point.clone(); p.mesh.updateMatrixWorld(); lp.applyMatrix4(p.mesh.matrixWorld.clone().invert());
    const bc = new THREE.Vector3(); THREE.Triangle.getBarycoord(lp, new THREE.Vector3(X[a * 3], X[a * 3 + 1], X[a * 3 + 2]), new THREE.Vector3(X[b * 3], X[b * 3 + 1], X[b * 3 + 2]), new THREE.Vector3(X[c * 3], X[c * 3 + 1], X[c * 3 + 2]), bc);
    const B = p.base, at = [0, 1, 2].map(q => B[a * 3 + q] * bc.x + B[b * 3 + q] * bc.y + B[c * 3 + q] * bc.z);
    return { piece: p, at, face: h.faceIndex, point: h.point.clone(), dist: h.distance };
  }
  function paintCanvasOf(p, m) {   // a material's picture as a canvas that can be painted (made once, shared by every piece using it)
    if (m === undefined) return null; const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material];
    if (p.patchMat !== undefined && m === mats[p.patchMat]) return p.patchCanvas;
    if (m.userData.paintCanvas) return m.userData.paintCanvas; if (!m.map || !m.map.image) return null;
    const img = m.map.image, cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; if (!cv.width || !cv.height) return null;
    cv.getContext("2d").drawImage(img, 0, 0); const old = m.map, tex = new THREE.CanvasTexture(cv);
    tex.flipY = old.flipY; tex.encoding = old.encoding; tex.wrapS = old.wrapS; tex.wrapT = old.wrapT; tex.anisotropy = old.anisotropy; tex.offset.copy(old.offset); tex.repeat.copy(old.repeat);
    m.map = tex; m.needsUpdate = true; m.userData.paintCanvas = cv; return cv;
  }
  function faceGridOf(p) {   // every face (patches too) by its middle on the piece as loaded
    const T = p.mesh.geometry.index.array, nf = T.length / 3; if (p.faceGrid && p.faceGrid.nf === nf && p.faceGrid.base === p.base) return p.faceGrid;
    const P = p.base; let s = 0, n = Math.min(nf, 3000); for (let f = 0; f < n; f++) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3; s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); }
    const cell = Math.max(1e-4, 4 * s / n), map = new Map();
    for (let f = 0; f < nf; f++) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3, k = Math.floor((P[a] + P[b] + P[c]) / 3 / cell) + "," + Math.floor((P[a + 1] + P[b + 1] + P[c + 1]) / 3 / cell) + "," + Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / cell); let l = map.get(k); if (!l) map.set(k, l = []); l.push(f); }
    return (p.faceGrid = { nf, base: p.base, cell, map, near(x, y, z, r) { const out = [], R = Math.ceil(r / cell) + 1, cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const l = map.get((cx + i) + "," + (cy + j) + "," + (cz + k)); if (l) out.push(...l); } return out; } });
  }
  function startClone(hit) {
    const src = S.cloneSrc; if (!src || src.piece !== hit.piece) { toast(src ? "Alt-click on this piece to set where to copy from (the source is on " + src.piece.name + ")." : "Alt-click first, on the cloth you want to copy from.", 2800); return false; }
    const p = hit.piece; if (!p.finder || p.finder.origTris !== p.origTris || p.finder.base !== p.base) p.finder = { origTris: p.origTris, base: p.base, find: faceFinder(p) };
    S.hold = { kind: "clone", piece: p, off: [src.at[0] - hit.at[0], src.at[1] - hit.at[1], src.at[2] - hit.at[2]], work: new Map(), last: null, cache: new Map() };
    cloneDab(S.hold, hit); return true;
  }
  function cloneWork(h, cv) {   // the canvas's pixels for this stroke, and a copy of them as they were (the source, and undo)
    let w = h.work.get(cv); if (w) return w; const g = cv.getContext("2d"), img = g.getImageData(0, 0, cv.width, cv.height);
    w = { cv, g, img, before: new Uint8ClampedArray(img.data), box: [Infinity, Infinity, -Infinity, -Infinity], dab: null }; h.work.set(cv, w); return w;
  }
  function cloneDab(h, hit) {
    const p = h.piece, u = S.unit, R = handR() / (p.mesh.scale.x || 1), c = hit.at; h.last = c.slice();
    const g = p.mesh.geometry, T = g.index.array, UVa = g.attributes.uv ? g.attributes.uv.array : null; if (!UVa) return;
    const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material], srcMat = mats[0], srcCv = paintCanvasOf(p, srcMat); if (!srcCv) return;
    const src = cloneWork(h, srcCv), sw = srcCv.width, sh = srcCv.height, sflip = srcMat.map.flipY, find = p.finder.find, P = p.base, off = h.off, qs = 0.0006 * u, cache = h.cache, tmpUV = [0, 0];
    const look = (x, y, z) => { const k = Math.round(x / qs) + "," + Math.round(y / qs) + "," + Math.round(z / qs); let v = cache.get(k); if (v === undefined) { const r = find(x, y, z, 0.015 * u); v = r && r.uv && r.dist < 0.03 * u ? r.uv : null; cache.set(k, v); } return v; };
    const uvPerM = cloneUvPerM(p);
    for (const f of faceGridOf(p).near(c[0], c[1], c[2], R)) {
      const ia = T[f * 3], ib = T[f * 3 + 1], ic = T[f * 3 + 2];
      // skip faces wholly outside the hand
      let dmin = Infinity; for (const v of [ia, ib, ic]) dmin = Math.min(dmin, Math.hypot(P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2])); const ex = Math.hypot(P[ia * 3] - P[ib * 3], P[ia * 3 + 1] - P[ib * 3 + 1], P[ia * 3 + 2] - P[ib * 3 + 2]); if (dmin > R + ex) continue;
      const m = faceMaterial(p, f), cv = paintCanvasOf(p, m); if (!cv) continue; const w = cloneWork(h, cv), W = cv.width, H = cv.height, flip = m.map ? m.map.flipY : false, d = w.img.data;
      const corner = v => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], C = [corner(ia), corner(ib), corner(ic)];
      const tx = v => { let x = UVa[v * 2], y = UVa[v * 2 + 1]; x -= Math.floor(x); y -= Math.floor(y); return [x * W, (flip ? 1 - y : y) * H]; }, TX = [tx(ia), tx(ib), tx(ic)];
      if (Math.max(TX[0][0], TX[1][0], TX[2][0]) - Math.min(TX[0][0], TX[1][0], TX[2][0]) > W / 2 || Math.max(TX[0][1], TX[1][1], TX[2][1]) - Math.min(TX[0][1], TX[1][1], TX[2][1]) > H / 2) continue;   // a face across the picture's wrap
      const sub = (L, depth) => {
        const pts = L.map(l => [0, 1, 2].map(q => C[0][q] * l[0] + C[1][q] * l[1] + C[2][q] * l[2])), cq = pts.map(q => [q[0] + off[0], q[1] + off[1], q[2] + off[2]]), cu = cq.map(q => look(q[0], q[1], q[2]));
        const xs = L.map(l => TX[0][0] * l[0] + TX[1][0] * l[1] + TX[2][0] * l[2]), ys = L.map(l => TX[0][1] * l[0] + TX[1][1] * l[1] + TX[2][1] * l[2]);
        let smooth = !S.noCloneFast && uvPerM > 0 && cu[0] && cu[1] && cu[2];
        if (smooth) for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, dw = Math.hypot(cq[a][0] - cq[b][0], cq[a][1] - cq[b][1], cq[a][2] - cq[b][2]), du = Math.hypot(cu[a][0] - cu[b][0], cu[a][1] - cu[b][1]); if (du > 1.6 * dw * uvPerM + 1e-4) { smooth = false; break; } }
        const area = Math.abs((xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0])) / 2;
        if (!smooth && area > 6 && depth < 7) { const md = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], a = md(L[0], L[1]), b = md(L[1], L[2]), c2 = md(L[2], L[0]); sub([L[0], a, c2], depth + 1); sub([a, L[1], b], depth + 1); sub([c2, b, L[2]], depth + 1); sub([a, b, c2], depth + 1); return; }
        if (!smooth && !cu[0] && !cu[1] && !cu[2]) return;
        const den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2]); if (Math.abs(den) < 1e-9) return;
        const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)) + 1), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 1), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)) + 1);
        for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
          const fx = px + 0.5, fy = py + 0.5, l0 = ((ys[1] - ys[2]) * (fx - xs[2]) + (xs[2] - xs[1]) * (fy - ys[2])) / den, l1 = ((ys[2] - ys[0]) * (fx - xs[2]) + (xs[0] - xs[2]) * (fy - ys[2])) / den, l2 = 1 - l0 - l1;
          if (l0 < -0.08 || l1 < -0.08 || l2 < -0.08) continue;
          const m0 = Math.max(0, l0), m1 = Math.max(0, l1), m2 = Math.max(0, l2), ms = m0 + m1 + m2;
          const x = (pts[0][0] * m0 + pts[1][0] * m1 + pts[2][0] * m2) / ms, y = (pts[0][1] * m0 + pts[1][1] * m1 + pts[2][1] * m2) / ms, z = (pts[0][2] * m0 + pts[1][2] * m1 + pts[2][2] * m2) / ms;
          const dd = Math.hypot(x - c[0], y - c[1], z - c[2]); if (dd >= R) continue; const wt = Math.min(1, (R - dd) / (0.35 * R)); if (wt <= 0) continue;
          let uv; if (smooth) { uv = tmpUV; uv[0] = (cu[0][0] * m0 + cu[1][0] * m1 + cu[2][0] * m2) / ms; uv[1] = (cu[0][1] * m0 + cu[1][1] * m1 + cu[2][1] * m2) / ms; } else uv = look(x + off[0], y + off[1], z + off[2]);
          if (!uv) continue; let su = uv[0] - Math.floor(uv[0]), sv = uv[1] - Math.floor(uv[1]); if (sflip) sv = 1 - sv;
          const si = (Math.min(sh - 1, (sv * sh) | 0) * sw + Math.min(sw - 1, (su * sw) | 0)) * 4, i = (py * W + px) * 4, sb = src.before;
          d[i] = d[i] + (sb[si] - d[i]) * wt; d[i + 1] = d[i + 1] + (sb[si + 1] - d[i + 1]) * wt; d[i + 2] = d[i + 2] + (sb[si + 2] - d[i + 2]) * wt;
          const bx = w.box; if (px < bx[0]) bx[0] = px; if (py < bx[1]) bx[1] = py; if (px > bx[2]) bx[2] = px; if (py > bx[3]) bx[3] = py;
          const dbx = w.dab || (w.dab = [px, py, px, py]); if (px < dbx[0]) dbx[0] = px; if (py < dbx[1]) dbx[1] = py; if (px > dbx[2]) dbx[2] = px; if (py > dbx[3]) dbx[3] = py;
        }
      };
      sub([[1, 0, 0], [0, 1, 0], [0, 0, 1]], 0);
    }
    for (const w of h.work.values()) if (w.dab) { const b = w.dab; w.g.putImageData(w.img, 0, 0, b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1); w.dab = null; cloneTexOf(p, w.cv).needsUpdate = true; }
  }
  function cloneUvPerM(p) {
    if (p.uvPerM !== undefined) return p.uvPerM; const P = p.base, T = p.mesh.geometry.index.array, A = p.mesh.geometry.attributes.uv, r = []; if (!A) return (p.uvPerM = 0);
    for (let f = 0; f < p.origTris; f += Math.max(1, (p.origTris / 400) | 0)) { const a = T[f * 3], b = T[f * 3 + 1], dp = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (dp > 0) r.push(Math.hypot(A.array[a * 2] - A.array[b * 2], A.array[a * 2 + 1] - A.array[b * 2 + 1]) / dp); }
    r.sort((x, y) => x - y); return (p.uvPerM = r.length ? r[r.length >> 1] : 0);
  }
  function cloneTexOf(p, cv) { const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material]; for (const m of mats) if (m.map && m.map.image === cv) return m.map; return { set needsUpdate(v) {} }; }
  function cloneMove(h) {
    const hit = pieceHit(lastCursor, q => q === h.piece); if (!hit) return; const R = handR() / (h.piece.mesh.scale.x || 1);
    if (h.last && Math.hypot(hit.at[0] - h.last[0], hit.at[1] - h.last[1], hit.at[2] - h.last[2]) < 0.25 * R) return; cloneDab(h, hit);
  }
  function finishClone(h) {   // one undo step per stroke: the changed rectangle of each picture, before and after
    const pix = []; for (const w of h.work.values()) { const b = w.box; if (b[2] < b[0]) continue; const bw = b[2] - b[0] + 1, bh = b[3] - b[1] + 1, W = w.cv.width;
      const before = new ImageData(bw, bh), after = w.g.getImageData(b[0], b[1], bw, bh); for (let y = 0; y < bh; y++) before.data.set(w.before.subarray(((b[1] + y) * W + b[0]) * 4, ((b[1] + y) * W + b[0] + bw) * 4), y * bw * 4);
      pix.push({ cv: w.cv, piece: h.piece, x: b[0], y: b[1], before, after }); }
    if (!pix.length) return; S.undo.push({ label: "Clone on " + h.piece.name, pixels: pix }); if (S.undo.length > 60) S.undo.shift(); S.redo = []; updateUndoUI(); markDirty();
  }
  function putPixels(s, which) { for (const q of s.pixels) { q.cv.getContext("2d").putImageData(q[which], q.x, q.y); cloneTexOf(q.piece, q.cv).needsUpdate = true; } }
  /* ---------- match shape (J): lay rough spots onto the shape of the good cloth around them ---------- */
  // 24 Nov: "is there any way to make the smoothing tool that matches topography as i run it over the finished
  // piece", "something that finds the original topography from the garment and then matches the patching to it".
  // Each dab reads the cloth within two hand widths as it is shown now, and fits one smooth curved surface to it, trusting
  // the garment's own well-made faces and hardly the painted-on patches, the thin slivers and the spikes (each pass leans
  // less on points far off the surface). Points under the hand then move part of the way onto that surface, along it
  // only up and down: shards and spikes sink back, flat patches take the curve of the cloth round them, and the folds
  // wider than the hand stay. Copies of a point (seams in the picture) move together. One stroke is one undo step.
  function shapeTrust(p) {   // how much each point says about the garment's real shape: 1 on its own well-made faces
    const T = p.mesh.geometry.index.array, X = p.mesh.geometry.attributes.position.array, n = X.length / 3, w = new Float32Array(n).fill(0.15);
    for (let t = 0; t < T.length; t += 3) { if (t / 3 >= p.origTris) continue; const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const e1 = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]), e2 = Math.hypot(X[b] - X[c], X[b + 1] - X[c + 1], X[b + 2] - X[c + 2]), e3 = Math.hypot(X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]);
      const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2], ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2, L = Math.max(e1, e2, e3);
      if (L > 0 && ar / (L * L) > 0.12) for (const v of [T[t], T[t + 1], T[t + 2]]) w[v] = 1; }   // not a sliver (thinner than about 1 in 4)
    return w;
  }
  function startShape(hit) {
    const p = hit.piece; pushUndo("Match shape on " + p.name);
    p.base = new Float32Array(p.base); const g = p.mesh.geometry.clone(); p.mesh.geometry = g; p.faceGrid = null; p.finder = null;
    copyBind(p);   // the undo step keeps the old ties
    S.hold = { kind: "shape", piece: p, last: null, moved: new Set(), trust: S.noShapeTrust ? new Float32Array(g.attributes.position.count).fill(1) : shapeTrust(p) }; shapeDab(S.hold, hit); return true;
  }
  function shapeDab(h, hit) {
    const p = h.piece, sc = p.mesh.scale.x || 1, R = handR() / sc, g = p.mesh.geometry, X = g.attributes.position.array, P = p.base, n = X.length / 3, Tw = h.trust;
    p.mesh.updateMatrixWorld(); const c = hit.point.clone().applyMatrix4(p.mesh.matrixWorld.clone().invert()); h.last = [c.x, c.y, c.z];
    // the cloth round the hand: within two hand widths, and not far above or below it (another part of the garment)
    // 24 Nov 23:01: "gets worse if you try to use shape or smooth": a wide hand at a hem or side seam took in the
    // front and the back wall together, fitted a plane across the tube and threw points out sideways as long spikes.
    // Now only the wall under the hand counts (its points face the same way as the cloth there), and a dab moves a point
    // at most a quarter of the hand's width.
    const NR = g.attributes.normal ? g.attributes.normal.array : null, one = !S.noShapeWall && NR;
    let rx = 0, ry = 0, rz = 0; if (one) for (let i = 0; i < n; i++) { const dx = X[i * 3] - c.x, dy = X[i * 3 + 1] - c.y, dz = X[i * 3 + 2] - c.z; if (dx * dx + dy * dy + dz * dz < 0.09 * R * R && Tw[i] > 0.5) { rx += NR[i * 3]; ry += NR[i * 3 + 1]; rz += NR[i * 3 + 2]; } }
    if (one && Math.hypot(rx, ry, rz) < 1e-9 && hit.face !== undefined && hit.face !== null) { const T = g.index.array, f = hit.face; for (const v of [T[f * 3], T[f * 3 + 1], T[f * 3 + 2]]) if (v !== undefined) { rx += NR[v * 3]; ry += NR[v * 3 + 1]; rz += NR[v * 3 + 2]; } }
    const rl = Math.hypot(rx, ry, rz), Nref = rl > 1e-9 ? new THREE.Vector3(rx / rl, ry / rl, rz / rl) : null;
    const sameWall = i => !Nref || NR[i * 3] * Nref.x + NR[i * 3 + 1] * Nref.y + NR[i * 3 + 2] * Nref.z > 0.5;
    const near = []; for (let i = 0; i < n; i++) { const dx = X[i * 3] - c.x, dy = X[i * 3 + 1] - c.y, dz = X[i * 3 + 2] - c.z, d = Math.hypot(dx, dy, dz); if (d < 2 * R && (sameWall(i) || (Tw[i] < 0.5 && d < R))) near.push(i); }
    if (near.length < 12) return;
    // its plane: the middle of the trusted points and their least spread
    let mx = 0, my = 0, mz = 0, sw = 0; for (const i of near) { const w = Tw[i]; mx += X[i * 3] * w; my += X[i * 3 + 1] * w; mz += X[i * 3 + 2] * w; sw += w; } mx /= sw; my /= sw; mz /= sw;
    const C = [0, 0, 0, 0, 0, 0]; for (const i of near) { const w = Tw[i], x = X[i * 3] - mx, y = X[i * 3 + 1] - my, z = X[i * 3 + 2] - mz; C[0] += w * x * x; C[1] += w * x * y; C[2] += w * x * z; C[3] += w * y * y; C[4] += w * y * z; C[5] += w * z * z; }
    const M = new THREE.Matrix3().set(C[0], C[1], C[2], C[1], C[3], C[4], C[2], C[4], C[5]); let N = new THREE.Vector3(1, 1, 1).normalize();
    // the least spread way: power steps on (trace - M)
    { const tr = C[0] + C[3] + C[5], e = M.elements; for (let it = 0; it < 40; it++) { const x = N.x, y = N.y, z = N.z; N.set(tr * x - (e[0] * x + e[3] * y + e[6] * z), tr * y - (e[1] * x + e[4] * y + e[7] * z), tr * z - (e[2] * x + e[5] * y + e[8] * z)).normalize(); } }
    if (Nref) { if (N.dot(Nref) < 0) N.negate(); if (N.dot(Nref) < 0.5) N.copy(Nref); }   // never a plane standing across the cloth
    const U = new THREE.Vector3(Math.abs(N.x) < 0.9 ? 1 : 0, Math.abs(N.x) < 0.9 ? 0 : 1, 0).cross(N).normalize(), V = new THREE.Vector3().crossVectors(N, U);
    const loc = near.map(i => { const x = X[i * 3] - mx, y = X[i * 3 + 1] - my, z = X[i * 3 + 2] - mz; return [(x * U.x + y * U.y + z * U.z) / R, (x * V.x + y * V.y + z * V.z) / R, (x * N.x + y * N.y + z * N.z) / R]; });
    // a curved surface h = a + b u + c v + d u2 + e uv + f v2, refitted four times, each time trusting less the points far off it
    let coef = [0, 0, 0, 0, 0, 0], rw = near.map(i => Tw[i]);
    for (let pass = 0; pass < 4; pass++) {
      const A = Array.from({ length: 6 }, () => new Float64Array(7));
      loc.forEach((q, k) => { const w = rw[k] * Math.max(0, 1 - (q[0] * q[0] + q[1] * q[1]) / 4); if (w <= 0) return; const f = [1, q[0], q[1], q[0] * q[0], q[0] * q[1], q[1] * q[1]];
        for (let r = 0; r < 6; r++) { for (let s2 = 0; s2 < 6; s2++) A[r][s2] += w * f[r] * f[s2]; A[r][6] += w * f[r] * q[2]; } });
      for (let r = 0; r < 6; r++) A[r][r] += r < 3 ? 1e-6 : 0.02;   // a little stiffness: no wild curve from few points
      for (let col = 0; col < 6; col++) { let pv = col; for (let r = col + 1; r < 6; r++) if (Math.abs(A[r][col]) > Math.abs(A[pv][col])) pv = r; const tmpR = A[col]; A[col] = A[pv]; A[pv] = tmpR; if (Math.abs(A[col][col]) < 1e-12) continue;
        for (let r = 0; r < 6; r++) if (r !== col) { const fct = A[r][col] / A[col][col]; for (let s2 = col; s2 < 7; s2++) A[r][s2] -= fct * A[col][s2]; } }
      coef = A.map((r, i) => Math.abs(r[i]) > 1e-12 ? r[6] / r[i] : 0);
      const res = loc.map(q => Math.abs(q[2] - (coef[0] + coef[1] * q[0] + coef[2] * q[1] + coef[3] * q[0] * q[0] + coef[4] * q[0] * q[1] + coef[5] * q[1] * q[1])));
      const sr = res.filter((r, k) => Tw[near[k]] > 0.5).sort((a, b) => a - b), scale = Math.max(0.02, 2.5 * (sr.length ? sr[sr.length >> 1] : 0.1));
      rw = near.map((i, k) => { const t = res[k] / (2 * scale); return Tw[i] * (t < 1 ? (1 - t * t) * (1 - t * t) : 0); });   // far off it: not trusted
    }
    // the points under the hand move part of the way onto it, up or down only
    const str = S.shapeStrength || 0.6; let moved = 0; const Dm = new Map();
    loc.forEach((q, k) => { const i = near[k], d = Math.hypot(q[0], q[1]); if (d >= 1) return; const fall = Math.min(1, (1 - d) / 0.4), hs = coef[0] + coef[1] * q[0] + coef[2] * q[1] + coef[3] * q[0] * q[0] + coef[4] * q[0] * q[1] + coef[5] * q[1] * q[1];
      let dh = (hs - q[2]) * R * str * fall; if (one) { if (!sameWall(i) && Tw[i] >= 0.5) return; const cap = 0.25 * R; if (dh > cap) dh = cap; else if (dh < -cap) dh = -cap; } if (one) { const cum = h.cum || (h.cum = new Map()), was = cum.get(i) || 0, lim = 0.4 * R; dh = Math.max(-lim - was, Math.min(lim - was, dh)); }   // one stroke moves a point at most 0.4 hand widths in all
      if (Math.abs(dh) < 1e-7) return; Dm.set(i, dh); });
    if (one) {
      // copies of a point (a seam in the picture) take the same move
      const adj = shapeAdj(h, g), grp = new Map(); for (const [i, dh] of Dm) { const w = adj.wid[i], e = grp.get(w); if (e) { e[0] += dh; e[1]++; } else grp.set(w, [dh, 1]); }
      Dm.clear(); for (const [w, [s0, k]] of grp) for (const i of adj.copies(w)) Dm.set(i, s0 / k);
      // no edge may stretch: a point whose move would pull a face long gives up part of it (never a spike)
      const L = (a, b, da, db) => Math.hypot(X[a * 3] + N.x * da - X[b * 3] - N.x * db, X[a * 3 + 1] + N.y * da - X[b * 3 + 1] - N.y * db, X[a * 3 + 2] + N.z * da - X[b * 3 + 2] - N.z * db);
      for (let pass = 0; pass < 8; pass++) { let bad = 0;
        for (const [i, dh] of Dm) { if (!dh) continue; let worst = 1; for (let e = adj.off[i]; e < adj.off[i + 1]; e++) { const j = adj.nb[e], dj = Dm.get(j) || 0, l0 = L(i, j, 0, 0), l1 = L(i, j, dh, dj), lim = 1.3 * l0 + 0.002 * S.unit; if (l1 > lim) worst = Math.min(worst, 0.5); }
          if (worst < 1) { Dm.set(i, dh * worst); bad++; } }
        if (!bad) break; }
      // copies keep one move (the smallest any of them was allowed), so no seam opens
      for (const w of grp.keys()) { const l = adj.copies(w); let m = Infinity, sv = 0; for (const i of l) { const v = Dm.get(i) || 0; if (Math.abs(v) < m) { m = Math.abs(v); sv = v; } } for (const i of l) Dm.set(i, sv); }
    }
    // a cloth piece's drawn points ride its net: each move is written into the point's tie to the net (in the net
    // triangle's own frame as it is now), so the point stays where it was shown when the cloth is drawn again. Tying the
    // moved points on afresh from the piece's own shape threw them up to 14 cm (24 Nov 23:01: spikes in Cloth mode)
    const tie = p.cloth && p.bind && !S.noShapeFrame, bo = [0, 0, 0], gbase = new Map();
    if (tie) h.direct = true;
    for (const [i, dh] of Dm) { if (Math.abs(dh) < 1e-7) continue; const dx = N.x * dh, dy = N.y * dh, dz = N.z * dh;
      let bx = dx, by = dy, bz = dz; if (tie) { moveTied(p, i, dx, dy, dz, bo); bx = bo[0]; by = bo[1]; bz = bo[2];
        if (one) { const w = shapeAdj(h, g).wid[i], k = gbase.get(w); if (k) { bx = k[0]; by = k[1]; bz = k[2]; } else gbase.set(w, [bx, by, bz]); } }   // copies keep one place
      if (h.cum) h.cum.set(i, (h.cum.get(i) || 0) + dh);
      X[i * 3] += dx; X[i * 3 + 1] += dy; X[i * 3 + 2] += dz; if (p.cloth) { P[i * 3] += bx; P[i * 3 + 1] += by; P[i * 3 + 2] += bz; } else { P[i * 3] = X[i * 3]; P[i * 3 + 1] = X[i * 3 + 1]; P[i * 3 + 2] = X[i * 3 + 2]; } h.moved.add(i); moved++; }
    if (moved) { g.attributes.position.needsUpdate = true; g.computeVertexNormals(); seamNormals(p); }
  }
  // moves a drawn point of a cloth piece where it is shown, by writing the move into its tie to the net (in the net
  // triangle's frame as it is now); o gets the same move in the piece's own shape. Tying moved points on afresh from the
  // piece's own shape threw them up to 14 cm (24 Nov 23:01: spikes after Shape and Smooth in Cloth mode)
  const tieF = new Array(9), tieR = new Array(9);
  function moveTied(p, i, dx, dy, dz, o) {
    const bd = p.bind, t = bd.tri[i]; o[0] = dx; o[1] = dy; o[2] = dz;
    if (t < 0 && bd.ex && i >= bd.ex.start) { const j = i - bd.ex.start; bd.ex.P[j * 3] += dx; bd.ex.P[j * 3 + 1] += dy; bd.ex.P[j * 3 + 2] += dz; return; }
    if (t < 0) { bd.off[i * 3] += dx; bd.off[i * 3 + 1] += dy; bd.off[i * 3 + 2] += dz; return; }
    const NT = p.proxy.tris, A0 = NT[t * 3], B0 = NT[t * 3 + 1], C0 = NT[t * 3 + 2]; D.triFrame(p.cloth.x, A0, B0, C0, tieF); D.triFrame(p.proxy.P, A0, B0, C0, tieR);
    const o0 = tieF[0] * dx + tieF[1] * dy + tieF[2] * dz, o1 = tieF[3] * dx + tieF[4] * dy + tieF[5] * dz, o2 = tieF[6] * dx + tieF[7] * dy + tieF[8] * dz;
    bd.off[i * 3] += o0; if (!(bd.mode && bd.mode[i])) { bd.off[i * 3 + 1] += o1; bd.off[i * 3 + 2] += o2; }
    o[0] = tieR[0] * o0 + tieR[3] * o1 + tieR[6] * o2; o[1] = tieR[1] * o0 + tieR[4] * o1 + tieR[7] * o2; o[2] = tieR[2] * o0 + tieR[5] * o1 + tieR[8] * o2;
  }
  function copyBind(p) { if (!p.bind) return; const b = p.bind; p.bind = Object.assign({}, b, { tri: b.tri.slice(), bary: b.bary.slice(), off: b.off.slice(), mode: b.mode ? b.mode.slice() : b.mode, ex: b.ex ? Object.assign({}, b.ex, { P: b.ex.P.slice() }) : b.ex }); }
  function shapeAdj(h, g) {   // each point's neighbours along the faces, and which points are copies of one another (made once a stroke)
    if (h.adj) return h.adj; const X = g.attributes.position.array, T = g.index.array, n = X.length / 3, q = 1e-5 * S.unit, key = new Map(), wid = new Int32Array(n), cl = [];
    for (let i = 0; i < n; i++) { const k = Math.round(X[i * 3] / q) + "," + Math.round(X[i * 3 + 1] / q) + "," + Math.round(X[i * 3 + 2] / q); let w = key.get(k); if (w === undefined) { w = cl.length; key.set(k, w); cl.push([]); } wid[i] = w; cl[w].push(i); }
    const deg = new Int32Array(n + 1); for (let t = 0; t < T.length; t++) deg[T[t]] += 2; const off = new Int32Array(n + 1); for (let i = 0; i < n; i++) off[i + 1] = off[i] + deg[i]; const fill = off.slice(0, n), nb = new Int32Array(off[n]);
    for (let t = 0; t < T.length; t += 3) for (let j = 0; j < 3; j++) { const a = T[t + j], b = T[t + (j + 1) % 3], c = T[t + (j + 2) % 3]; nb[fill[a]++] = b; nb[fill[a]++] = c; }
    return (h.adj = { wid, off, nb, copies: w => cl[w] });
  }
  function shapeMove(h) {
    const hit = pieceHit(lastCursor, q => q === h.piece); if (!hit) return; const R = handR() / (h.piece.mesh.scale.x || 1);
    if (h.lastPt && hit.point.distanceTo(h.lastPt) < 0.2 * R * (h.piece.mesh.scale.x || 1)) return; h.lastPt = hit.point.clone(); shapeDab(h, hit);
  }
  function finishShape(h) {
    const p = h.piece; if (!h.moved.size) { const s0 = S.undo.pop(); if (s0) restoreSnap(s0); updateUndoUI(); return; }
    if (p.cloth && p.proxy) { if (!h.direct) p.bind = bindAll(p, p.base); writeMesh(p, true); }
    p.mesh.geometry.computeBoundingSphere(); p.mesh.geometry.computeBoundingBox(); S.colDirty = true; markDirty();
    toast("Matched " + h.moved.size + " points to the shape of the cloth round them. Ctrl+Z undoes it.", 1800);
  }
  /* ---------- smooth brush (O): smooth a rough cut edge; only the open edge's own points move ---------- */
  // Each point of the open edge under the hand moves part of the way toward the middle of its two neighbours along the
  // edge, so teeth and notches shrink and the cut becomes a smooth line. Points inside the cloth never move. Copies of a
  // point (a seam in the picture) move together. One stroke is one undo step.
  function edgeRingOf(p) {
    const T = p.mesh.geometry.index.array; if (p.edgeRing && p.edgeRing.T === T && p.edgeRing.base === p.base) return p.edgeRing;
    const P = p.base, n = P.length / 3, q = 1e-5 * S.unit, key = new Map(), wid = new Int32Array(n); let nw = 0;
    for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] / q) + "," + Math.round(P[i * 3 + 1] / q) + "," + Math.round(P[i * 3 + 2] / q); let w = key.get(k); if (w === undefined) { w = nw++; key.set(k, w); } wid[i] = w; }
    const cnt = new Map(), ek = (a, b) => a < b ? a * nw + b : b * nw + a;
    for (let t = 0; t < T.length; t += 3) for (let j = 0; j < 3; j++) { const a = wid[T[t + j]], b = wid[T[t + (j + 1) % 3]]; if (a === b) continue; const k = ek(a, b); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const nb = new Map(); for (const [k, c] of cnt) if (c === 1) { const a = Math.floor(k / nw), b = k - a * nw; (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a); }
    const copies = new Map(); for (let i = 0; i < n; i++) if (nb.has(wid[i])) (copies.get(wid[i]) || copies.set(wid[i], []).get(wid[i])).push(i);
    const pos = new Map(); for (const [w, l] of copies) pos.set(w, [P[l[0] * 3], P[l[0] * 3 + 1], P[l[0] * 3 + 2]]);
    return (p.edgeRing = { T, base: p.base, nb, copies, pos });
  }
  function startSmooth(hit) {
    const p = hit.piece, ring = edgeRingOf(p); if (!ring.nb.size) { toast(p.name + " has no open edge to smooth.", 2500); return false; }
    pushUndo("Smooth an edge of " + p.name);
    // a fresh copy of the piece's shape, so the undo step keeps the old one
    p.base = new Float32Array(p.base); const g = p.mesh.geometry.clone(); p.mesh.geometry = g; ring.base = p.base; ring.T = g.index.array; p.faceGrid = null;
    S.hold = { kind: "smooth", piece: p, last: null, moved: new Set() }; smoothDab(S.hold, hit); return true;
  }
  function smoothDab(h, hit) {
    const p = h.piece, R = handR() / (p.mesh.scale.x || 1), P = p.base, X = p.mesh.geometry.attributes.position.array, c = hit.at; h.last = c.slice();
    // Tidy (24 Nov 23:02: "can we devise a way to clean up edge like that"): teeth up to three faces deep under the
    // hand (faces with two of their sides on the open edge) are cut off first, then the edge is smoothed into a line
    if (!S.noTidy) for (let k = 0; k < 3 && trimTeeth(h, c, R); k++);
    const ring = edgeRingOf(p), RP = ring.pos;
    // Tidy (24 Nov 23:02: "can we devise a way to clean up edge like that"): teeth one face deep under the hand
    // (a face with two of its sides on the open edge) are cut off first, then the edge is smoothed into a line
    const near = []; for (const [w, q] of RP) { const d = Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]); if (d < R) near.push([w, Math.min(1, (R - d) / (0.4 * R))]); }
    if (!near.length || S.noSmooth) return;
    for (let it = 0; it < 3; it++) {
      // a point where more than two edges meet (two flaps touching at a corner) stays, and no point moves more than a
      // fifth of the hand per pass (24 Nov 23:01: spikes after smoothing)
      const safe = !S.noSmoothSafe, cap = 0.2 * R;
      const next = near.map(([w, f]) => { const q = RP.get(w), l = ring.nb.get(w); if (safe && l.length !== 2) return q; let mx = 0, my = 0, mz = 0; for (const b of l) { const r = RP.get(b); mx += r[0]; my += r[1]; mz += r[2]; } mx /= l.length; my /= l.length; mz /= l.length;
        if (!S.noTidy) { // the middle of the edge two steps each way too: a longer, steadier line through the notches
          let sx = 0, sy = 0, sz = 0, sc = 0; for (const b of l) { const l2 = ring.nb.get(b); for (const b2 of l2) if (b2 !== w) { const r = RP.get(b2); sx += r[0]; sy += r[1]; sz += r[2]; sc++; } }
          if (sc) { mx = 0.6 * mx + 0.4 * sx / sc; my = 0.6 * my + 0.4 * sy / sc; mz = 0.6 * mz + 0.4 * sz / sc; } }
        const k = 0.5 * f; let ox = (mx - q[0]) * k, oy = (my - q[1]) * k, oz = (mz - q[2]) * k; const L = Math.hypot(ox, oy, oz); if (safe && L > cap) { ox *= cap / L; oy *= cap / L; oz *= cap / L; } return [q[0] + ox, q[1] + oy, q[2] + oz]; });
      near.forEach(([w], i) => RP.set(w, next[i]));
    }
    for (const [w] of near) { const q = RP.get(w); for (const i of ring.copies.get(w)) {
      const dx = q[0] - P[i * 3], dy = q[1] - P[i * 3 + 1], dz = q[2] - P[i * 3 + 2]; P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2];
      if (p.cloth) { X[i * 3] += dx; X[i * 3 + 1] += dy; X[i * 3 + 2] += dz; } else { X[i * 3] = q[0]; X[i * 3 + 1] = q[1]; X[i * 3 + 2] = q[2]; } h.moved.add(i); } }
    const g = p.mesh.geometry; g.attributes.position.needsUpdate = true; g.computeVertexNormals(); seamNormals(p);
  }
  // cuts off the teeth of an open edge under the hand: faces with two sides on the edge (a one-face spike or tooth),
  // up to three faces deep; the cut faces are folded to nothing (kept in the save, Ctrl+Z puts them back)
  function trimTeeth(h, c, R) {
    const p = h.piece, g = p.mesh.geometry, T = g.index.array, ring = edgeRingOf(p), RP = ring.pos; if (h.trims === undefined) h.trims = 0; if (h.trims >= 400) return false;
    const onEdge = new Set(); for (const [w, q] of RP) if (Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < R) onEdge.add(w); if (!onEdge.size) return false;
    // weld ids of the drawn points, to read the faces' sides as the edge does
    const wid = new Map(); for (const [w, l] of ring.copies) for (const i of l) wid.set(i, w);
    const isB = (a, b) => { const la = ring.nb.get(a); return !!la && la.includes(b); };
    const cut = []; for (let f = 0; f < T.length / 3; f++) { const a = wid.get(T[f * 3]), b = wid.get(T[f * 3 + 1]), d = wid.get(T[f * 3 + 2]); if (a === undefined || b === undefined || d === undefined) continue;
      if (T[f * 3] === T[f * 3 + 1] && T[f * 3 + 1] === T[f * 3 + 2]) continue; if (!onEdge.has(a) && !onEdge.has(b) && !onEdge.has(d)) continue;
      if ((isB(a, b) ? 1 : 0) + (isB(b, d) ? 1 : 0) + (isB(d, a) ? 1 : 0) >= 2) cut.push(f); }
    if (!cut.length) return false;
    for (const f of cut) { T[f * 3 + 1] = T[f * 3]; T[f * 3 + 2] = T[f * 3]; }
    g.index.needsUpdate = true; h.trims += cut.length; h.cut = (h.cut || 0) + cut.length;
    p.edgeRing = null; edgeRingOf(p);   // the edge is read again
    return true;
  }
  function smoothMove(h) {
    const hit = pieceHit(lastCursor, q => q === h.piece); if (!hit) return; const R = handR() / (h.piece.mesh.scale.x || 1);
    if (h.last && Math.hypot(hit.at[0] - h.last[0], hit.at[1] - h.last[1], hit.at[2] - h.last[2]) < 0.2 * R) return; smoothDab(h, hit);
  }
  function finishSmooth(h) {
    const p = h.piece; if (!h.moved.size && !h.cut) { const s0 = S.undo.pop(); if (s0) restoreSnap(s0); updateUndoUI(); return; }
    // a cloth piece's drawn mesh rides its net: tie the moved points on again where they now are
    if (p.cloth && p.proxy) { p.bind = bindAll(p, p.base); writeMesh(p, true); }
    p.edgeRing = null; p.mesh.geometry.computeBoundingSphere(); p.mesh.geometry.computeBoundingBox(); S.colDirty = true; markDirty();
    toast((h.cut ? "Cut off " + h.cut + (h.cut === 1 ? " tooth" : " teeth") + " and smoothed " : "Smoothed ") + h.moved.size + " edge points. Ctrl+Z undoes it.", 1600);
  }
  $("coverFind").addEventListener("click", () => {
    const p = S.sel; if (!p || p.role === "body" || p.role === "hidden") { toast("Pick a garment first.", 2500); return; }
    if (!S.pieces.some(q => q.role === "body")) { toast("Show holes needs the body.", 2500); return; }
    if (S.noCover) return;
    closeHeal(); showLoading("Looking for where the body shows through " + p.name + "…");
    setTimeout(() => { try { const r = coverMapOf(p); cover = { piece: p, r, min: +$("coverMin").value, focus: -1 }; $("coverBox").hidden = false; drawCover(); } finally { hideLoading(); } }, 30);
  });
  $("coverMin").addEventListener("input", e => { $("coverMinVal").textContent = e.target.value + " cm²"; if (cover) { cover.min = +e.target.value; drawCover(); } });
  $("coverClose").addEventListener("click", closeCover);
  $("healCancel").addEventListener("click", closeHeal);
  $("healGo").addEventListener("click", () => {
    const h = healState; if (!h) return; const p = h.piece;
    if (!h.choices.some(c => c.heal)) { toast("Nothing is ticked.", 2000); return; }
    pushUndo("Heal holes: " + p.name);
    const g = p.mesh.geometry, UV = g.attributes.uv ? g.attributes.uv.array : null;
    const r = HealCore.heal(p.base, g.index.array, UV, h.found, h.choices, { target: healTarget(p), gapMax: 0.08 * S.unit, colourAt: S.noHealColour ? null : pictureOf(p) });
    const add = { P: r.P.slice(p.base.length), UV: r.UV ? r.UV.slice(UV.length) : null, T: r.T.slice(g.index.array.length), parts: r.parts };
    closeHeal();
    applyHeal(p, add, true);
    toast("Healed " + r.healed + (r.healed === 1 ? " gap" : " gaps") + " in " + p.name + " with " + r.added.toLocaleString("en-US") + " new faces. Ctrl+Z undoes it.", 4000);
    S.colDirty = true; refreshPieceCard(); markDirty();
  });
  // pulling cloth tight opens up the small holes in it: these close by themselves (under 8 cm round, never an opening
  // the body passes through, nor a gap between two edges). Returns how many closed
  function autoHealSmall(p) {
    if (S.noAutoHeal || !p.cloth) return 0;
    const h = findHoles(p); let n = 0;
    for (const ch of h.choices) { ch.heal = ch.kind === "hole" && !ch.slot && ch.around < 0.08 * S.unit; if (ch.heal) n++; }
    if (!n) return 0;
    const g = p.mesh.geometry, UV = g.attributes.uv ? g.attributes.uv.array : null;
    const r = HealCore.heal(p.base, g.index.array, UV, h.found, h.choices, { target: healTarget(p), gapMax: 0.08 * S.unit, colourAt: S.noHealColour ? null : pictureOf(p) });
    applyHeal(p, { P: r.P.slice(p.base.length), UV: r.UV ? r.UV.slice(UV.length) : null, T: r.T.slice(g.index.array.length), parts: r.parts }, true);
    S.colDirty = true; markDirty();
    return r.healed;
  }
  // adds a heal to a piece: new points (in the piece's own loaded shape), their texture places and faces. A piece that
  // is cloth keeps its drape: the new net takes the drape of the old one, point by nearest point.
  // carries points from one shape of a mesh to another shape of the same mesh (same triangles): each point keeps its
  // place on its nearest triangle and its height off it, so a point beside a stretched or tightened part moves with it
  function faceMap(Ps, Pd, T, nf) {
    let s0 = 0; const m = Math.min(nf, 3000); for (let f = 0; f < m; f++) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3; s0 += Math.hypot(Ps[a] - Ps[b], Ps[a + 1] - Ps[b + 1], Ps[a + 2] - Ps[b + 2]); }
    const cell = Math.max(1e-5, 3 * s0 / Math.max(1, m)), grid = new Map(), key = (x, y, z) => x + "," + y + "," + z;
    for (let f = 0; f < nf; f++) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3; if (a === b || b === c || a === c) continue; const k = key(Math.floor((Ps[a] + Ps[b] + Ps[c]) / 3 / cell), Math.floor((Ps[a + 1] + Ps[b + 1] + Ps[c + 1]) / 3 / cell), Math.floor((Ps[a + 2] + Ps[b + 2] + Ps[c + 2]) / 3 / cell)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(f); }
    const q = [0, 0, 0, 0, 0, 0], nrm = (P, f, o) => { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; o[0] = x / l; o[1] = y / l; o[2] = z / l; return o; };
    const ns = [0, 0, 0], nd = [0, 0, 0];
    return (x, y, z, out) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell); let best = Infinity, bf = -1, bu = 0, bv = 0, bw = 0;
      for (let r = 1; r <= 6; r++) {
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) { if (r > 1 && Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue; const l = grid.get(key(cx + a, cy + b, cz + c)); if (l) for (const f of l) { const d = D.closestOnTri(x, y, z, Ps, T[f * 3] * 3, T[f * 3 + 1] * 3, T[f * 3 + 2] * 3, q); if (d < best) { best = d; bf = f; bu = q[3]; bv = q[4]; bw = q[5]; } } }
        if (bf >= 0 && Math.sqrt(best) < (r - 1) * cell) break;
      }
      if (bf < 0) { out[0] = x; out[1] = y; out[2] = z; return false; }
      const A = T[bf * 3] * 3, B = T[bf * 3 + 1] * 3, C = T[bf * 3 + 2] * 3; nrm(Ps, bf, ns); nrm(Pd, bf, nd);
      // the whole offset from the nearest spot (across a hole too, not only straight up), in the triangle's own frame
      const frame = (P, n) => { let x = P[B] - P[A], y = P[B + 1] - P[A + 1], z = P[B + 2] - P[A + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; return [x, y, z, n[1] * z - n[2] * y, n[2] * x - n[0] * z, n[0] * y - n[1] * x]; };
      const fs = frame(Ps, ns), fd = frame(Pd, nd);
      const ox = x - (Ps[A] * bu + Ps[B] * bv + Ps[C] * bw), oy = y - (Ps[A + 1] * bu + Ps[B + 1] * bv + Ps[C + 1] * bw), oz = z - (Ps[A + 2] * bu + Ps[B + 2] * bv + Ps[C + 2] * bw);
      const a1 = ox * fs[0] + oy * fs[1] + oz * fs[2], a2 = ox * fs[3] + oy * fs[4] + oz * fs[5], h = ox * ns[0] + oy * ns[1] + oz * ns[2];
      for (let k = 0; k < 3; k++) out[k] = Pd[A + k] * bu + Pd[B + k] * bv + Pd[C + k] * bw + a1 * fd[k] + a2 * fd[3 + k] + h * nd[k];
      return true;
    };
  }
  function applyHeal(p, add, keepDrape) {
    const g0 = p.mesh.geometry, oldCloth = p.cloth, oldProxy = p.proxy, oldBase = p.base; p.stitch = null;
    const P = new Float32Array(p.base.length + add.P.length); P.set(p.base); P.set(add.P, p.base.length);
    const T0 = g0.index.array, T = new Uint32Array(T0.length + add.T.length); T.set(T0); T.set(add.T, T0.length);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    if (g0.attributes.uv) { const U0 = g0.attributes.uv.array, U = new Float32Array(U0.length + (add.UV ? add.UV.length : add.P.length / 3 * 2)); U.set(U0); if (add.UV) U.set(add.UV, U0.length); g.setAttribute("uv", new THREE.BufferAttribute(U, 2)); }
    g.setIndex(new THREE.BufferAttribute(T, 1));
    // a patch with its own picture (closing a hole from Show holes) uses the piece's patch material
    if ((add.parts || []).some(pt => pt.mat !== undefined)) {
      const mi = ensurePatchMat(p);
      if (!(g0.groups && g0.groups.length)) g.addGroup(0, T0.length, 0); else g0.groups.forEach(gr => g.addGroup(gr.start, gr.count, gr.materialIndex));
      for (const part of add.parts) g.addGroup(part.start * 3, part.count * 3, part.mat !== undefined ? mi : 0);
    } else
    // patches go with the material of the face they copy
    if (g0.groups && g0.groups.length) {
      g0.groups.forEach(gr => g.addGroup(gr.start, gr.count, gr.materialIndex));
      const matOf = f => { const i = f * 3; const gr = g0.groups.find(q => i >= q.start && i < q.start + q.count); return gr ? gr.materialIndex : 0; };
      for (const part of add.parts || []) g.addGroup(part.start * 3, part.count * 3, matOf(part.from));
    }
    g.computeVertexNormals();
    p.heals = (p.heals || []).concat([add]); p.base = new Float32Array(P); p.tris = T.length / 3;
    p.mesh.geometry = g; p.cloth = null; p.proxy = null; p.bind = null;
    if (keepDrape && oldCloth && p.role === "cloth" && !S.oldNet && ownVerts(p) < P.length / 3) {
      // the net stays as it is (same points, same drape, same sizes); only the new cloth is tied onto it
      p.cloth = oldCloth; p.proxy = oldProxy; p.bind = bindAll(p, P); writeMesh(p, true); if (S.live === p) S.live = p;
    } else if (keepDrape && oldCloth && p.role === "cloth") {
      const c = ensureCloth(p), Pn = p.proxy.P, Po = oldProxy.P, no = oldCloth.n;
      if (!S.oldHealCarry) {
        // each new net point goes where its place on the garment is now: its nearest triangle as loaded, carried to that
        // triangle as it is shown (fitted, tightened, draped), at the same height off it
        let map; const o3 = [0, 0, 0];
        if (add.shown && !S.noSheetShown) { const Pd = new Float32Array(P.length); Pd.set(g0.attributes.position.array); Pd.set(add.shown, oldBase.length); map = faceMap(P, Pd, T, T.length / 3); }
        else map = faceMap(oldBase, g0.attributes.position.array, g0.index.array, g0.index.count / 3);
        for (let i = 0; i < c.n; i++) { map(Pn[i * 3], Pn[i * 3 + 1], Pn[i * 3 + 2], o3); c.x[i * 3] = o3[0]; c.x[i * 3 + 1] = o3[1]; c.x[i * 3 + 2] = o3[2]; }
      } else {
      // a coarse grid over the old net's first shape, to find each new point's nearest old one
      const cell = Math.max(1e-6, oldProxy.cell || oldCloth.meanEdge), grid = new Map(), key = (x, y, z) => Math.floor(x / cell) + "," + Math.floor(y / cell) + "," + Math.floor(z / cell);
      for (let i = 0; i < no; i++) { const k = key(Po[i * 3], Po[i * 3 + 1], Po[i * 3 + 2]); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
      for (let i = 0; i < c.n; i++) {
        const x = Pn[i * 3], y = Pn[i * 3 + 1], z = Pn[i * 3 + 2]; let best = -1, bd = Infinity;
        for (let r = 1; r <= 8 && best < 0; r *= 2) { const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
          for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let d = -r; d <= r; d++) { const l = grid.get((cx + a) + "," + (cy + b) + "," + (cz + d)); if (l) for (const j of l) { const dd = (Po[j * 3] - x) ** 2 + (Po[j * 3 + 1] - y) ** 2 + (Po[j * 3 + 2] - z) ** 2; if (dd < bd) { bd = dd; best = j; } } } }
        if (best < 0) continue;
        for (let k = 0; k < 3; k++) c.x[i * 3 + k] = oldCloth.x[best * 3 + k] + (Pn[i * 3 + k] - Po[best * 3 + k]);
      }
      }
      // the new net keeps the size the old one was fitted to (else a skin-tight piece shrinks back into the body)
      if (!S.noHealSize) { c.setRestFromCurrent(); const F = bodyField(); if (F) F.pushOut(c.x, c.opts.gap); }
      c.prev.set(c.x); c.v.fill(0); applyPieceOpts(p); writeMesh(p);
      if (S.live === p) S.live = p;
    }
  }
  $("clearPins").addEventListener("click", () => { const p = S.sel; if (!p || !p.cloth) return; pushUndo("Clear pins"); p.cloth.pin.fill(0); p.stitch = null; updateNet(); markDirty(); });
  $("resetPiece").addEventListener("click", () => {
    const p = S.sel; if (!p) return; pushUndo("Start over: " + p.name);
    if (p.role === "solid") { p.mesh.position.set(0, 0, 0); p.mesh.quaternion.identity(); p.mesh.scale.setScalar(1); p.solidVersion = (p.solidVersion || 0) + 1; }
    else if (p.cloth) { const c = p.cloth; c.x.set(c.rest); c.prev.set(c.rest); c.v.fill(0); c.pin.fill(0); c.resizeAll(1); p.opts.size = 0; p.everLive = false; writeMesh(p); }
    S.colDirty = true; refreshPieceCard(); markDirty();
  });
  $("showNet").addEventListener("change", e => { S.showNet = e.target.checked; updateNet(); });
  $("showInside").addEventListener("change", e => { S.showInside = e.target.checked; updateNet(); });
  $("exportBody").addEventListener("change", e => { S.exportBody = e.target.checked; });

  /* ---------- undo ---------- */
  function snapshot(label) {
    return { label, live: S.live ? S.live.id : null, pieces: S.pieces.map(p => ({ id: p.id, role: p.role, opts: Object.assign({}, p.opts), everLive: p.everLive, layer: p.layer, aside: !!p.aside,
      cloth: p.cloth ? p.cloth.snapshot() : null, pos: p.mesh.position.clone(), quat: p.mesh.quaternion.clone(), scale: p.mesh.scale.clone(),
      stitch: p.stitch ? p.stitch.map(s => ({ i: s.i, to: s.to, l: s.l.slice() })) : null,
      attach: p.attach ? p.attach.map(a => ({ to: a.to, rel: a.rel.slice() })) : null,
      topo: { geo: p.mesh.geometry, base: p.base, cloth: p.cloth, proxy: p.proxy, bind: p.bind, heals: p.heals, tris: p.tris, origBase: p.origBase, origTris: p.origTris, oneLayer: p.oneLayer, mat: p.mesh.material, garment: p.garment, fit: p.fit } })) };
  }
  function restoreSnap(s) {
    if (S.hold) { S.hold = null; showHolding(); }
    for (const q of s.pieces) {
      const p = S.pieces.find(x => x.id === q.id); if (!p) continue;
      p.role = q.role; p.opts = Object.assign({}, q.opts); p.everLive = q.everLive; p.layer = q.layer; p.aside = !!q.aside;
      p.stitch = q.stitch ? q.stitch.map(s => ({ i: s.i, to: s.to, l: s.l.slice() })) : null;
      p.attach = q.attach ? q.attach.map(a => ({ to: a.to, rel: a.rel.slice() })) : null;
      p.mesh.position.copy(q.pos); p.mesh.quaternion.copy(q.quat); p.mesh.scale.copy(q.scale); p.solidVersion = (p.solidVersion || 0) + 1;
      // a heal changes the piece's faces: undoing it puts the whole piece (faces, net, drape) back as it was
      if (q.topo && q.topo.geo !== p.mesh.geometry) { const o = q.topo; p.mesh.geometry = o.geo; p.base = o.base; p.cloth = o.cloth; p.proxy = o.proxy; p.bind = o.bind; p.heals = o.heals; p.tris = o.tris; if (o.origBase) { p.origBase = o.origBase; p.origTris = o.origTris; p.oneLayer = o.oneLayer; p.finder = null; p.coverCache = null; } if (o.mat) p.mesh.material = o.mat; p.garment = o.garment; p.fit = o.fit; }
      if (p.garment && p.garment.close) texOnto(p);   // (the Texture controls' own undo)
      if (q.cloth && p.cloth) { p.cloth.restore(q.cloth); applyPieceOpts(p); writeMesh(p); }
      else if (!q.cloth && p.cloth) { p.cloth = null; p.proxy = null; p.bind = null; p.mesh.geometry.attributes.position.array.set(p.base); p.mesh.geometry.attributes.position.needsUpdate = true; p.mesh.geometry.computeVertexNormals(); }
    }
    S.fitRebase = true;   // (after an undo the garment's shape at its next rest is taken as it is: nothing refits)
    S.live = null; const live = S.pieces.find(x => x.id === s.live); if (live) S.live = live;
    S.colDirty = true; wake(); afterPiecesChanged(false); markDirty();
  }
  function pushUndo(label) { if (poseView) closePose(); S.undo.push(snapshot(label)); if (S.undo.length > 60) S.undo.shift(); S.redo = []; updateUndoUI(); }
  function undo() { const s = S.undo.pop(); if (!s) return; if (s.pixels) { putPixels(s, "before"); S.redo.push(s); updateUndoUI(); toast("Undid: " + s.label, 1500); return; } S.redo.push(snapshot(s.label)); restoreSnap(s); updateUndoUI(); if (S.tool === "patch") showPatchView(S.sel); toast("Undid: " + s.label, 1500); }
  function redo() { const s = S.redo.pop(); if (!s) return; if (s.pixels) { putPixels(s, "after"); S.undo.push(s); updateUndoUI(); toast("Redid: " + s.label, 1500); return; } S.undo.push(snapshot(s.label)); restoreSnap(s); updateUndoUI(); if (S.tool === "patch") showPatchView(S.sel); toast("Redid: " + s.label, 1500); }
  function updateUndoUI() { $("undo").disabled = !S.undo.length; $("redo").disabled = !S.redo.length; }
  $("undo").addEventListener("click", undo); $("redo").addEventListener("click", redo);

  /* ---------- export ---------- */
  function exportGroup(includeBody) {
    const g = new THREE.Group();
    for (const p of S.pieces) {
      if (p.role === "hidden" || (p.role === "body" && !includeBody) || (p.aside && !S.noAsideExport)) continue;
      p.mesh.updateMatrixWorld();
      const geo = p.mesh.geometry.clone(); geo.applyMatrix4(p.mesh.matrixWorld); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, p.mesh.material); m.name = p.name; g.add(m);
    }
    return g;
  }
  /* ---------- the body's bones in the export, and the pose check (rig_core.js) ---------- */
  // the body whose skeleton came with it (and still matches its points)
  function rigBody() { autoSkeleton(); return S.pieces.find(p => p.role === "body" && p.rig && p.rig.idx.length / (p.rig.k || 4) === p.mesh.geometry.attributes.position.count) || null; }
  // a body with no bones of its own, built on MakeHuman's 13,380 points: the game skeleton (game_skeleton.js) is
  // fitted to it, joints moved to its shape, and its weights come with it (eight a point)
  function autoSkeleton() {
    if (S.noAutoSkeleton || !window.BodyCore || !window.MeshTailorSkeleton) return;
    for (const p of S.pieces) {
      if (p.role === "body" && p.rig && !p.rig.auto) { knuckles(p); continue; }
      if (p.role !== "body" || p.autoTried === p.mesh.geometry) continue;
      p.autoTried = p.mesh.geometry; const g = p.mesh.geometry;
      if (!BodyCore.onMakeHumanPoints(g.attributes.position.count, g.index && g.index.array)) continue;
      p.mesh.updateMatrixWorld(); const P = new Float32Array(g.attributes.position.array); { const v = new THREE.Vector3(); for (let i = 0; i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(p.mesh.matrixWorld); P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; } }
      const f = BodyCore.fitSkeleton(P); if (!f) continue;
      // the fit is in the world as the body stands now; the rig keeps bones in the body's own frame
      const inv = p.mesh.matrixWorld.clone().invert(), used = new Uint8Array(f.bones.length); for (let i = 0; i < f.idx.length; i++) if (f.w[i] > 0.05) used[f.idx[i]] = 1;
      p.rig = { skel: { bones: f.bones.map(b => Object.assign({ name: b.name, parent: b.parent, kind: b.kind, world: new THREE.Matrix4().fromArray(b.world).premultiply(inv).toArray() }, b.swing ? { swing: b.swing } : {})), used, game: true }, idx: f.idx, w: f.w, k: f.k, auto: true, knuckles: f.knuckles };
    }
  }
  // a body that came with the game skeleton (by its bone names, as from the game or an earlier export): its finger
  // knuckles moved to their measured place and its skin round them to match, once (BodyCore.fixKnuckles). The bones
  // are shared with the pieces rigged with it, so they all follow
  function knuckles(p) {
    const r = p.rig; if (S.noKnuckleFix || !window.BodyCore || !r || r.knuckles || !r.skel || !r.skel.bones.some(b => b.name === "index_01_l" || b.name === "index_01_r")) return;
    const g = p.mesh.geometry, n = g.attributes.position.count, K = r.k || 4; if (r.idx.length / K !== n) return;
    const f = BodyCore.fixKnuckles(r.skel.bones, g.attributes.position.array, r.idx, r.w, K, g.index && g.index.array);
    f.bones.forEach((b, i) => { r.skel.bones[i].world = b.world; }); r.idx = f.idx; r.w = f.w; r.knuckles = f.moved;
  }
  // a group holding the body's bones and every piece as a skinned mesh on them, in the world as it stands now.
  // The body keeps its own weights; a piece that came rigged with the body and was never moved (eyes, teeth) keeps
  // its own; every other piece gets the body's weights copied on (a Solid piece all on one bone). only: one piece.
  function riggedGroup(includeBody, only, exact) {
    const body = rigBody(); if (!body) return null;
    const g = new THREE.Group(); body.mesh.updateMatrixWorld(); let M = body.mesh.matrixWorld; const sk = body.rig.skel;
    const bones = sk.bones.map(b => { const o = new THREE.Bone(); o.name = b.name; return o; });
    // (Face +X: the export turned a quarter round the up axis so the figure faces +X, as clips made facing +X expect: the
    // game's clips played on Tobb turned him 90 degrees in Unreal, 2 Dec; the file's points and bones turn together)
    // (break nofacex: the switch does nothing)
    const R = exact && S.exportFaceX ? new THREE.Matrix4().makeRotationY(Math.PI / 2) : null;
    if (R) M = R.clone().multiply(M);
    const W = sk.bones.map(b => new THREE.Matrix4().fromArray(b.world).premultiply(M));
    // bones go out at scale 1 (metres, as glTF expects): a scaled bone (the game skeleton's 0.01, made in centimetres)
    // makes Blender and Unreal show the body a hundred times too big at rest and shrink it back when posed
    if (!S.keepBoneScale) for (const m of W) { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); m.compose(p, q, new THREE.Vector3(1, 1, 1)); }
    sk.bones.forEach((b, i) => { const L = b.parent >= 0 ? W[b.parent].clone().invert().multiply(W[i]) : W[i].clone(); L.decompose(bones[i].position, bones[i].quaternion, bones[i].scale); (b.parent >= 0 ? bones[b.parent] : g).add(bones[i]); });
    g.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones), byName = new Map(sk.bones.map((b, i) => [b.name, i]));
    const bg = body.mesh.geometry.clone(); bg.applyMatrix4(M);
    const BP = bg.attributes.position.array, BT = bg.index.array, surf = RigCore.surface(BP, BT), bodyW = { P: BP, T: BT, idx: body.rig.idx, w: body.rig.w, k: body.rig.k || 4 };
    // (cloth below the hip joints keeps the weights copied from the skin under it: the fill is for sleeves; a long skirt between
    // the legs is left as it was until it has its own way of moving)
    let belowHips = null; { const r0 = boneRoles(sk); if (r0.ok) { const hd = W.map(m => new THREE.Vector3().setFromMatrixPosition(m)), F = RigCore.bodyFrame(r0.map, hd), hj = hd[r0.map.thigh_L].clone().add(hd[r0.map.thigh_R]).multiplyScalar(0.5);
      belowHips = (i, P) => (P[i * 3] - hj.x) * F.up.x + (P[i * 3 + 1] - hj.y) * F.up.y + (P[i * 3 + 2] - hj.z) * F.up.z < 0; } }
    // (the swing bones (body_core addSwingBones): their chains and the capsules round the body, for loose cloth; flag noSwing)
    let swRig = null; if (!S.noSwing) { const r0 = boneRoles(sk); if (r0.ok) swRig = RigCore.swingRig(sk.bones, W.map(m => new THREE.Vector3().setFromMatrixPosition(m)), r0.map, bodyW, S.unit); }
    const parts = []; let sewnOn = null;
    // the garment a trim is sewn on, rigged (already in this group, or on its own when one piece alone is asked for)
    const trimBase = p => { if (!p.trimOf || S.noTrimBend) return null; const at = nm => S.pieces.find(q => q !== p && q.name === nm && q.role !== "hidden" && !q.aside), on = (S.noEndBend ? null : at(p.bendOn)) || at(p.trimOf); if (!on) return null; const r = parts.find(q => q.p === on); if (r) return r; const g2 = riggedGroup(false, on, exact); return g2 && g2.parts.find(q => q.p === on) || null; };
    for (const p of S.pieces) {
      if (p.role === "hidden" || (p.aside && !S.noAsideExport) || (p.role === "body" && p !== body)) continue;
      if (p === body && !includeBody) continue;
      if (only && p !== only && p !== body) continue;
      p.mesh.updateMatrixWorld();
      let geo = p.mesh.geometry.clone(); geo.applyMatrix4(p.mesh.matrixWorld); if (R) geo.applyMatrix4(R); geo.computeVertexNormals();
      let G = geo.attributes.position.array, n = G.length / 3, wt = null, how = "copied", triFrom = null;
      if (p === body) { wt = { idx: body.rig.idx, w: body.rig.w, k: body.rig.k || 4 }; how = "own";
        // (the thumb's base, finer, as the body is saved out: BodyCore.addHandDetail splits the skin edges of the ball of the
        // thumb and the web once, new points after the old ones; a body saved this way before (userData.handDetail) is left;
        // owner's card 18 Dec 2026, thenar plan stage 3; flag noHandDetail, break handdetail)
        if (exact && !S.noHandDetail && geo.index && !(p.mesh.userData && p.mesh.userData.handDetail)) {
          const hb = sk.bones.map((b, i) => ({ name: b.name, world: W[i].elements })), K0 = wt.k, d = BodyCore.addHandDetail(hb, G, geo.index.array, wt.idx, wt.w, K0);
          if (d.added) { const ng = new THREE.BufferGeometry(); ng.setAttribute("position", new THREE.BufferAttribute(d.P, 3));
            for (const nm of Object.keys(geo.attributes)) { if (nm === "position" || nm === "normal") continue; const at = geo.attributes[nm]; ng.setAttribute(nm, new THREE.BufferAttribute(BodyCore.handDetailAttr(at.array, at.itemSize, d.pairs, d.n0), at.itemSize, at.normalized)); }
            ng.setIndex(new THREE.BufferAttribute(d.T, 1)); for (const gr of geo.groups) ng.addGroup(gr.start === 0 && geo.groups.length === 1 ? 0 : gr.start, geo.groups.length === 1 ? d.T.length : gr.count, gr.materialIndex); ng.computeVertexNormals();
            geo = ng; G = d.P; n = d.P.length / 3; wt = { idx: d.idx, w: d.w, k: K0 }; triFrom = d.from; how = "own, thumb base finer (+" + d.added + " points)"; } } }
      else if (p.rig && p.rig.skel !== sk && p.rig.idx.length / (p.rig.k || 4) === n && p.mesh.matrix.equals(new THREE.Matrix4()) && p.role !== "cloth" && p.rig.skel.bones.every(b => byName.has(b.name))) {
        const re = p.rig.skel.bones.map(b => byName.get(b.name)), idx = new Uint16Array(p.rig.idx.length); for (let i = 0; i < idx.length; i++) idx[i] = re[p.rig.idx[i]]; wt = { idx, w: p.rig.w, k: p.rig.k || 4 }; how = "own"; }
      else if (p.rig && p.rig.skel === sk && p.rig.idx.length / (p.rig.k || 4) === n && p.mesh.matrix.equals(new THREE.Matrix4()) && p.role !== "cloth") { wt = { idx: p.rig.idx, w: p.rig.w, k: p.rig.k || 4 }; how = "own"; }
      else if ((sewnOn = trimBase(p))) {
        // (fur, a leg wrap, a cap's band, a sash's end: it bends with the cloth it is sewn on, point for point, so it takes that
        // garment's weights at the nearest place, not the skin's; flag noTrimBend, break trimbend)
        const { idx, w } = RigCore.transferWeights({ P: sewnOn.rest, T: sewnOn.T, idx: sewnOn.idx, w: sewnOn.w, k: sewnOn.k }, G, geo.index ? geo.index.array : null, { smooth: 0, k: sewnOn.k }); wt = { idx, w, k: sewnOn.k }; how = "as " + sewnOn.p.name; }
      else {
        // (a fitted piece follows the bones its own fit kind says: a belt, boots, a strap or a pelt take the body's weights
        // under them so they bend at the waist, knee and ankle with it; a knife or buckle (a rigid fit) stays on one bone.
        // Tobb's boots on one bone let the shin show past their tops in a crouch, 4 Dec; flag noFitBend: every fitted piece
        // on one bone, break onebone)
        const rigid = p.role === "solid" && !S.noRigidSolids && (p.fit ? !!p.fit.rigid || !!S.noFitBend : p.guess !== "cloth" || !!S.noGarmentBend);
        // (loose cloth: copied only where it lies on the skin and filled smoothly over the rest, so a sleeve's underside follows its arm
        // and a skirt does not tear between the legs; flag noInpaint)
        const inpaint = p.role === "cloth" && !rigid && !S.noInpaint ? { keep: belowHips } : null;
        // (and loose cloth keeps eight weights a point when the skin has eight (the game skeleton's twist and helper bones): cut to
        // four, a robe's sleeve lost the twist and shoulder helpers the skin under it follows and broke at the elbow and shoulder,
        // up to 5% of its edges pulled past twice their length with the arms up (sleeve plan, 16 Dec 2026; flag noCloth8, break cloth4))
        // (the filled weights are kept with the piece until it, the body or its bones change: the fill takes some seconds)
        const ck = inpaint ? wtKey(p, body) : null;
        if (ck && p.wtCache && p.wtCache.key === ck) wt = p.wtCache.wt;
        else { wt = RigCore.transferWeights(bodyW, G, geo.index ? geo.index.array : null, { rigid, smooth: S.noWeightSmooth ? 0 : 6, surf, inpaint, k: inpaint && !S.noCloth8 && (body.rig.k || 4) === 8 ? 8 : 4 }); if (ck) p.wtCache = { key: ck, wt }; }
        // (loose cloth that hangs free goes onto the swing bones: the skirt's chains below the hips, the sleeve bones on the arms;
        // cloth on the skin keeps the body's weights; flag noSwingWeights, break swingweights)
        if (swRig && inpaint && !S.noSwingWeights) { const sw = RigCore.swingWeights(G, wt, swRig, surf, S.unit, null, geo.index ? geo.index.array : null); if (sw.swung) { wt = sw; how = "copied, filled, swing"; } }
        if (how !== "copied, filled, swing") how = rigid ? "one bone" : inpaint ? "copied, filled" + (wt.k === 8 ? ", 8 a point" : "") : "copied";
        // (a fitted soft piece: a belt or strap is worn on the trunk, so what it read off the thighs and upper arms goes to the
        // bone above them (Tobb's belt pulled 71% out of shape down his thighs in a crouch, 4 Dec; flag noFitFold, break fitfold))
        if (p.fit && !rigid) {
          const fold = { belt: ["thigh", "upperarm"], strap: ["thigh", "upperarm"], pelt: ["thigh", "forearm"] }[p.fit.kind];
          if (fold && !S.noFitFold) { const rm = boneRoles(sk).map; wt = RigCore.foldWeights(wt, sk.bones, fold.flatMap(r => [rm[r + "_L"], rm[r + "_R"]])); }
        } }
      if (S.noWeightCopy && p !== body) { wt = { idx: new Uint16Array(n * 4), w: new Float32Array(n * 4) }; for (let i = 0; i < n; i++) wt.w[i * 4] = 1; }
      // four weights a point for drawing; a body with eight keeps all eight in the file (JOINTS_1 / WEIGHTS_1)
      const K = wt.k || 4, I0 = new Uint16Array(n * 4), W0 = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { let s4 = 0; for (let k = 0; k < 4; k++) { I0[i * 4 + k] = wt.idx[i * K + k]; W0[i * 4 + k] = wt.w[i * K + k]; s4 += W0[i * 4 + k]; } if (!exact && K > 4 && s4 > 0) for (let k = 0; k < 4; k++) W0[i * 4 + k] /= s4; }
      geo.setAttribute("skinIndex", new THREE.BufferAttribute(I0, 4)); geo.setAttribute("skinWeight", new THREE.BufferAttribute(W0, 4));
      if (exact && K > 4 && !S.noEightWeights) { const I1 = new Uint16Array(n * 4), W1 = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { I1[i * 4 + k] = wt.idx[i * K + 4 + k]; W1[i * 4 + k] = wt.w[i * K + 4 + k]; } geo.setAttribute("JOINTS_1", new THREE.BufferAttribute(I1, 4)); geo.setAttribute("WEIGHTS_1", new THREE.BufferAttribute(W1, 4)); }
      // three.js r128 draws a skinned mesh only with skinning switched on in its material (a copy: the fitting's own stays as it is)
      const skinMat = mt => { const c = mt.clone(); c.skinning = true; return exact ? c : closeUpOn(c); }, mat = Array.isArray(p.mesh.material) ? p.mesh.material.map(skinMat) : skinMat(p.mesh.material);
      const m = new THREE.SkinnedMesh(geo, mat); m.name = p.name; if (how.includes("thumb base finer")) m.userData.handDetail = n - p.mesh.geometry.attributes.position.count; g.add(m); m.bind(skeleton, new THREE.Matrix4());
      parts.push({ p, mesh: m, how, rest: new Float32Array(G), T: geo.index ? geo.index.array : null, idx: wt.idx, w: wt.w, k: K, triFrom });
    }
    const out = { group: g, skeleton, bones, parts, body, bodyRest: BP, bodyT: BT, heads: W.map(m => new THREE.Vector3().setFromMatrixPosition(m)), swing: swRig };
    // (the export names the poses each piece rules out by the knee-fold rule, in its extras: ruledOutPoses)
    if (exact && !S.noRuleOut) { const roles = boneRoles(sk); if (roles.ok) { const kr = kneeRules(out, roles.map);
      for (const q of parts) { if (q.p === body) continue; const so = kr.standoff(q), outP = {}; for (const nm of ["a", "t", "armsup", "crouch", "stride", "run", "lying"]) { const ro = RigCore.ruledOut(nm, so, S.unit); if (ro) outP[nm] = ro.why; }
        if (Object.keys(outP).length) q.mesh.userData.ruledOutPoses = outP; } } }
    // (the body under the clothes, sleeve plan stage 3, 16 Dec 2026: the skin a garment covers in every pose it may take goes out
    // as its own part, "<body>_under_clothes" (material "UnderClothes"), for the game to leave undrawn; nothing is deleted. Flag noUnderClothes, break underclothes)
    if (exact && includeBody && !S.noUnderClothes) { const bq = parts.find(q => q.p === body); if (bq && parts.some(q => q.p.role === "cloth")) underClothes(bq, parts); }
    // (the swing bones' settings go in the file's extras, so the game reads them instead of guessing: each chain's bones by name,
    // the spring (stiffness, damping, gravity) and the capsules round the body (bone names and radius in metres); flag noSwingExport,
    // break swingexport)
    if (exact && swRig && !S.noSwingExport) g.userData.swing = RigCore.swingExport(swRig, sk.bones.map(b => b.name), S.unit);
    return out;
  }
  const UNDER_POSES = ["a", "t", "armsup", "stride", "elbow90", "elbow130", "reach", "across", "armsdown"];
  function underClothes(bq, parts) {
    const ck = parts.filter(q => q.p.role === "cloth").map(q => wtKey(q.p, bq.p)).join("#");
    let mask, restN, poses; if (S.underCache && S.underCache.key === ck) ({ mask, restN, poses } = S.underCache); else { const r = underMask(); if (!r) return; ({ mask, restN, poses } = r); S.underCache = { key: ck, mask, restN, poses }; }
    // (a body saved with the thumb's base finer has more triangles: each takes its old triangle's mark)
    if (bq.triFrom && bq.triFrom.length !== mask.length) { const m0 = mask; mask = new Uint8Array(bq.triFrom.length); for (let t = 0; t < mask.length; t++) mask[t] = m0[bq.triFrom[t]]; }
    const geo = bq.mesh.geometry, I = geo.index ? geo.index.array : null; if (!I || I.length / 3 !== mask.length || BRK_UNDER) return;
    const vis = [], hid = []; for (let t = 0; t < mask.length; t++) (mask[t] ? hid : vis).push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
    if (!hid.length) return;
    // (its own skinned piece on the same bones, "<body>_under_clothes", beside the body: in a glTF a mesh of two materials goes out
    // under made-up names; the body keeps its own name, groups and materials for what shows)
    const g2 = new THREE.BufferGeometry(); for (const k in geo.attributes) g2.setAttribute(k, geo.attributes[k]); g2.setIndex(new THREE.BufferAttribute(new (I.constructor)(hid), 1));
    const groups = geo.groups.slice(); if (groups.length) { const tg = new Int32Array(mask.length); groups.forEach((gr, k) => { for (let i = gr.start / 3; i < (gr.start + gr.count) / 3; i++) tg[i] = gr.materialIndex; });
      const byM = new Map(); for (let t = 0; t < mask.length; t++) if (!mask[t]) { let a = byM.get(tg[t]); if (!a) byM.set(tg[t], a = []); a.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]); }
      const all = []; geo.clearGroups(); for (const [mi, a] of [...byM].sort((x, y) => x[0] - y[0])) { geo.addGroup(all.length, a.length, mi); for (const v of a) all.push(v); } geo.setIndex(new THREE.BufferAttribute(new (I.constructor)(all), 1)); }
    else geo.setIndex(new THREE.BufferAttribute(new (I.constructor)(vis), 1));
    const mt = Array.isArray(bq.mesh.material) ? bq.mesh.material[0] : bq.mesh.material, m2 = mt.clone(); m2.name = "UnderClothes";
    const um = new THREE.SkinnedMesh(g2, m2); um.name = bq.mesh.name + "_under_clothes"; bq.mesh.parent.add(um); um.bind(bq.mesh.skeleton, bq.mesh.bindMatrix.clone());
    um.userData.underClothes = bq.mesh.userData.underClothes = { triangles: hid.length / 3, of: mask.length, coveredAtRest: restN, poses };
    return um;
  }
  function underMask() {
    const pr = riggedGroup(true); if (!pr) return null; const roles = boneRoles(pr.body.rig.skel); if (!roles.ok) return null;
    const keep = pr.bones.map(b => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]), bp = pr.parts.find(q => q.p === pr.body), cl = pr.parts.filter(q => q.p.role === "cloth");
    const ro = new Set(); { const kr = kneeRules(pr, roles.map); for (const q of cl) for (const nm of UNDER_POSES) if (RigCore.ruledOut(nm, kr.standoff(q), S.unit)) ro.add(nm); }
    // (the hands, feet and head are never hidden: skin whose weights are mostly on those bones or bones below them)
    const sk = pr.body.rig.skel, endB = new Uint8Array(sk.bones.length), roots = ["hand_L", "hand_R", "foot_L", "foot_R", "head"].map(r => roles.map[r]).filter(i => i !== undefined);
    sk.bones.forEach((b, i) => { let k = i; while (k >= 0) { if (roots.includes(k)) { endB[i] = 1; break; } k = sk.bones[k].parent; } });
    const K = bp.k || 4, nvb = bp.rest.length / 3, never = new Uint8Array(nvb); for (let v = 0; v < nvb; v++) { let e = 0; for (let k = 0; k < K; k++) if (endB[bp.idx[v * K + k]]) e += bp.w[v * K + k]; if (e > 0.3) never[v] = 1; }
    const poses = ["rest"].concat(UNDER_POSES.filter(n => !ro.has(n))); let mask = null, restN = 0;
    for (const nm of poses) { pr.bones.forEach((b, i) => { b.position.copy(keep[i][0]); b.quaternion.copy(keep[i][1]); b.scale.copy(keep[i][2]); }); pr.group.updateMatrixWorld(true);
      if (nm !== "rest") { RigCore.applyPose(nm, pr.bones, roles.map, toesOf(pr, roles.map)); pr.group.updateMatrixWorld(true); }
      const Ms = pr.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, pr.skeleton.boneInverses[i]).elements);
      const c = RigCore.covered(RigCore.skin(bp.rest, bp.idx, bp.w, Ms, bp.k), pr.bodyT, cl.map(q => ({ X: RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), T: q.T })), S.unit, { through: nm !== "rest", never });
      if (!mask) { mask = c; restN = c.reduce((a, x) => a + x, 0); } else for (let t = 0; t < c.length; t++) mask[t] &= c[t]; }
    return { mask, restN, poses };
  }
  const BRK_UNDER = false;
  // a key for a piece's copied weights: its points where they are now, the body and its bones
  function wtKey(p, body) {
    const A = p.mesh.geometry.attributes.position; let h = 0; for (let i = 0; i < A.array.length; i++) h = (h * 31 + Math.round(A.array[i] * 1e5)) | 0;
    body.mesh.updateMatrixWorld(); let hb = 0; for (const b of body.rig.skel.bones) for (const x of b.world) hb = (hb * 31 + Math.round(x * 1e5)) | 0;
    return [A.count, h, p.mesh.matrixWorld.elements.map(x => x.toFixed(5)).join(","), body.mesh.uuid, body.mesh.matrixWorld.elements.map(x => x.toFixed(5)).join(","), hb, S.unit, S.noCloth8 ? 0 : 1].join("|");
  }
  // which bone is which: from the names, then whatever the user clicked (by bone name, saved with the work)
  function boneRoles(sk) {
    const r = RigCore.mapBones(sk.bones, S.noRoleUsed ? null : sk.used), names = sk.bones.map(b => b.name);
    if (S.jointsByClick) for (const role in S.jointsByClick) { const i = names.indexOf(S.jointsByClick[role]); if (i >= 0) r.map[role] = i; }
    r.missing = RigCore.NEEDED.filter(k => r.map[k] === undefined); r.ok = !r.missing.length;
    return r;
  }
  // a spot ahead of each ankle: the middle of the body's points that hang on that foot (the toes reach further forward
  // than the heel goes back), to tell forward from backward
  function toesOf(rg, map) {
    const out = {}, sk = rg.body.rig.skel, idx = rg.body.rig.idx, w = rg.body.rig.w, P = rg.bodyRest, K = rg.body.rig.k || 4;
    for (const s of ["L", "R"]) {
      const f = map["foot_" + s]; if (f === undefined) continue;
      const under = new Set([f]); let grew = true; while (grew) { grew = false; sk.bones.forEach((b, i) => { if (!under.has(i) && under.has(b.parent)) { under.add(i); grew = true; } }); }
      let x = 0, y = 0, z = 0, n = 0;
      for (let i = 0; i < idx.length / K; i++) if (w[i * K] > 0.5 && under.has(idx[i * K])) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2]; n++; }
      if (n) out[s] = new THREE.Vector3(x / n, y / n, z / n);
    }
    return out;
  }
  let poseView = null;
  const poseDots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xe03131, size: 7, sizeAttenuation: false, depthTest: false }));
  poseDots.renderOrder = 9; poseDots.visible = false; scene.add(poseDots);
  // any change to the fitting, or a press anywhere in the panel but the pose card, brings the fitting back
  $("panel").addEventListener("pointerdown", e => { if (poseView && !e.target.closest("#poseCheck")) closePose(); }, true);
  document.querySelectorAll("#poseList button").forEach(b => b.addEventListener("click", () => showPose(b.dataset.pose)));
  $("jointsGo").addEventListener("click", startJointClicks);
  $("exportRig").addEventListener("change", e => { S.exportRig = e.target.checked; });
  $("exportFaceX").addEventListener("change", e => { S.exportFaceX = e.target.checked; });
  function closePose() {
    if (S.hangStop) S.hangStop(); $("hangRow").hidden = true;
    if (!poseView) return;
    scene.remove(poseView.group); poseView = null; root.visible = true; poseDots.visible = false;
    document.querySelectorAll("#poseList button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pose === "rest"))); kick();
  }
  // the knee-fold rule's measures at rest: how far each piece's cloth behind each knee stands off the skin (the 90th percentile of
  // its points within 12 cm of the knee joint, behind it: a skirt spans the gap behind the knee, a trouser leg hugs it; null when it has fewer than 10 there), and whether a point is above the hip joints
  function kneeRules(rg, map) {
    const F = RigCore.bodyFrame(map, rg.heads, toesOf(rg, map)), surf0 = RigCore.surface(rg.bodyRest, rg.bodyT), u = S.unit, cache = new Map();
    const standoff = q => { if (cache.has(q)) return cache.get(q); const out = {};
      for (const s of ["L", "R"]) { const k = rg.heads[map["shin_" + s]], d = []; if (!k) { out[s] = null; continue; }
        for (let i = 0; i < q.rest.length / 3; i++) { const x = q.rest[i * 3] - k.x, y = q.rest[i * 3 + 1] - k.y, z = q.rest[i * 3 + 2] - k.z;
          if (x * x + y * y + z * z > (0.12 * u) ** 2 || x * F.fwd.x + y * F.fwd.y + z * F.fwd.z > 0) continue;
          const h = RigCore.nearest(surf0, q.rest[i * 3], q.rest[i * 3 + 1], q.rest[i * 3 + 2]); if (h) d.push(Math.sqrt(h.d2)); }
        d.sort((a, b) => a - b); out[s] = d.length >= 10 ? d[Math.floor(0.9 * (d.length - 1))] : null; }
      cache.set(q, out); return out; };
    const aboveHips = (P, i) => (P[i * 3] - F.hips.x) * F.up.x + (P[i * 3 + 1] - F.hips.y) * F.up.y + (P[i * 3 + 2] - F.hips.z) * F.up.z > 0;
    return { standoff, aboveHips, frame: F };
  }
  // shows the figure in a pose with what it wears, and counts the garment spots the pose pushes into the body.
  // Nothing in the fitting changes; any edit (or Rest) brings the fitting back
  function showPose(name) {
    closePose(); if (name === "rest" || !RigCore.POSES[name]) { setPoseStatus(); return null; }
    const rg = riggedGroup(true); if (!rg) { setPoseStatus("This body has no bones, so it can't be posed. Load a body that comes with a skeleton."); return null; }
    const roles = boneRoles(rg.body.rig.skel);
    if (!roles.ok) { setPoseStatus("I can't tell which bone is which in this skeleton. Press Show me the joints and click them once."); return null; }
    // (the pose view shows what the game will: the skin under the clothes left undrawn; flag noPoseUnder)
    if (!S.noUnderClothes && !S.noPoseUnder && rg.parts.some(q => q.p.role === "cloth")) { const bq = rg.parts.find(q => q.p === rg.body), um = bq && underClothes(bq, rg.parts); if (um) um.visible = false; }
    const rest = rg.bones.map(b => ({ t: b.position.toArray(), q: b.quaternion.toArray(), s: b.scale.toArray() }));
    const res = RigCore.applyPose(name, rg.bones, roles.map, toesOf(rg, roles.map));
    if (res.lift && res.up) rg.group.position.addScaledVector(res.up, res.lift);
    rg.group.updateMatrixWorld(true);
    // (the swing bones settle in the pose: hung, sprung back and pushed off the legs and hips. Off unless flag swingSettle: measured
    // 17 Dec on the fitted robe it changed nothing in the stride (over-stretched 1458 with, 1464 without) and put one more skirt
    // point in the body; the gain is all in the weights. The game springs the chains from the file's extras instead)
    if (rg.swing && S.swingSettle) { RigCore.swingSettle(rg.bones, rg.swing, S.unit); rg.group.updateMatrixWorld(true); }
    rg.skeleton.update();
    const Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements);
    const bodyPart = rg.parts.find(q => q.p === rg.body), BP = RigCore.skin(bodyPart.rest, bodyPart.idx, bodyPart.w, Ms, bodyPart.k), surf = RigCore.surface(BP, rg.bodyT);
    const counts = [], dots = [], kr = kneeRules(rg, roles.map);
    for (const q of rg.parts) {
      if (q.p === rg.body || q.p.role !== "cloth" && !q.p.fit) continue;
      const G = RigCore.skin(q.rest, q.idx, q.w, Ms, q.k); let ins = RigCore.insidePoints(BP, rg.bodyT, G, 0.002 * S.unit, surf);
      // (the knee-fold rule: a piece with cloth hanging free behind a knee rules this pose out when it folds that knee past
      // 60 degrees; what is above the hip joints is still counted; flag noRuleOut, break ruleout)
      const ro = S.noRuleOut ? null : RigCore.ruledOut(name, kr.standoff(q), S.unit);
      if (ro) ins = ins.filter(i => kr.aboveHips(q.rest, i));
      counts.push({ name: q.p.name, inside: ins.length, of: G.length / 3, ruledOut: ro ? ro.why : null }); for (const i of ins) dots.push(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]);
    }
    poseDots.geometry.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3)); poseDots.geometry.computeBoundingSphere(); poseDots.visible = dots.length > 0;
    scene.add(rg.group); root.visible = false; poseView = { name, group: rg.group, counts, rg, rest }; { const can = rg.parts.some(q => q.p.role === "cloth" && q.T); $("hangRow").hidden = !can; $("hangGo").disabled = false; $("hangGo").textContent = "Hang the clothes in this pose"; $("hangSave").hidden = true; }
    document.querySelectorAll("#poseList button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pose === name)));
    const bad = counts.filter(c => c.inside > 0), outs = counts.filter(c => c.ruledOut);
    setPoseStatus(RigCore.POSES[name].label + ": " + (outs.length ? "ruled out for " + outs.map(c => c.name + " (" + c.ruledOut + ")").join(", ") + "; " : "") + (counts.length ? (bad.length ? bad.map(c => c.name + " has " + c.inside + " spot" + (c.inside > 1 ? "s" : "") + " in the body (red)").join("; ") : "nothing worn goes into the body") : "no cloth or fitted pieces to check") + ". Any edit brings the fitting back.");
    kick(); return poseView;
  }
  // the clothes of the pose view hung again in the pose (pose_core.js, 25 Dec 2026): on a core of its own where the browser can, one
  // layer over the other, clear of what the hands hold. The fitting itself is not changed; Save as a still model keeps the result
  function hangWorkerMain() {
    self.onmessage = e => { let last = 0; try { const r = self.PoseCore.hang(Object.assign({ D: self.DrapeCore, G: self.GarmentCore, R: self.RigCore, TR: self.TrimCore, progress: f => { const t = Date.now(); if (t - last > 250) { last = t; self.postMessage({ frac: f }); } } }, e.data)); self.postMessage({ done: r }); } catch (err) { self.postMessage({ error: String(err && err.message || err) }); } };
  }
  function hangJob(v) {
    const rg = v.rg, u = S.unit, bp = rg.parts.find(q => q.p === rg.body), idx = new Map(rg.bones.map((b, i) => [b, i])), cloths = rg.parts.filter(q => q.p.role === "cloth" && q.T).sort((a, b) => (a.p.layer || 0) - (b.p.layer || 0)), trims = rg.parts.filter(q => (q.p.trimOf || q.p.shoes) && q.p.role !== "cloth" && q.T);
    const pc = q => ({ key: q.p.role === "cloth" ? q.p.garment && q.p.opts.pattern || "" : "", name: q.p.name.replace(/_/g, " "), x: new Float32Array(q.rest), T: new Uint32Array(q.T), trim: q.p.role !== "cloth", onBody: !!q.p.shoes });
    // (what the hands hold: a hard piece named as a thing held, or its handle, worn in its place, not beside the body)
    const held = rg.parts.filter(q => q.p.role === "solid" && !q.p.fit && !q.p.trimOf && !q.p.shoes && q.T && (MeshLabels.isHandle(q.p.name) || MeshLabels.heldByName(q.p.name))), Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements);
    let prop = null; if (held.length && !S.noHangProp) { const P = [], T = []; for (const q of held) { const X = RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), b = P.length / 3; for (const c of X) P.push(c); for (const t of q.T) T.push(t + b); } prop = { P: new Float32Array(P), T: new Uint32Array(T) }; }
    return { parts: cloths.concat(trims), inp: { u, frames: S.hangQuick ? 12 : undefined, settle: S.hangQuick ? 10 : undefined, report: true, body: { P: new Float32Array(bp.rest), T: new Uint32Array(rg.bodyT), idx: new Uint16Array(bp.idx), w: new Float32Array(bp.w), k: bp.k }, names: rg.bones.map(b => b.name), prop, pieces: cloths.concat(trims).map(pc),
      path: { nodes: rg.bones.map((b, i) => ({ parent: idx.has(b.parent) ? idx.get(b.parent) : -1, rest: v.rest[i], to: { t: b.position.toArray(), q: b.quaternion.toArray() } })), joints: rg.bones.map((_, i) => i), bind: rg.skeleton.boneInverses.map(m => m.toArray()), rise: rg.group.position.toArray() } } };
  }
  function runHang(inp, onStep) {
    const src = [DrapeCore, GarmentCore, RigCore, TrimCore, PoseCore].map(c => c.source); let w = null; if (!S.noGarmentWorker && !S.noHangWorker && typeof Worker !== "undefined" && src.every(Boolean)) try { const url = URL.createObjectURL(new Blob(["self.RigNames = {}; /* (bone names are read on the page) */\n" + src.join("\n") + "\n(" + hangWorkerMain.toString() + ")();"], { type: "text/javascript" })); w = new Worker(url); URL.revokeObjectURL(url); } catch (e) { w = null; }
    return new Promise((res, rej) => { const end = f => x => { if (w) w.terminate(); S.hangStop = null; f(x); }, ok = end(res), no = end(rej); let stopped = false; S.hangStop = () => { stopped = true; no(new Error("stopped")); };
      if (w) { w.onmessage = e => { const d = e.data || {}; if (d.frac !== undefined) onStep(d.frac); else if (d.error) no(new Error(d.error)); else ok(d.done); }; w.onerror = e => { e.preventDefault && e.preventDefault(); no(new Error(e.message || "the hanging stopped")); }; w.postMessage(inp); return; }
      const it = PoseCore.hanging(Object.assign({ D: DrapeCore, G: GarmentCore, R: RigCore, TR: TrimCore }, inp)), go = () => { if (stopped) return; try { const r = it.next(); if (r.done) ok(r.value); else { onStep(r.value); setTimeout(go, 0); } } catch (e) { no(e); } }; setTimeout(go, 30); });
  }
  async function hangPose() {
    const v = poseView; if (!v || S.hangStop) return null; const { parts, inp } = hangJob(v); if (!inp.pieces.some(q => !q.trim)) return null; $("hangGo").disabled = true; $("hangGo").textContent = "Hanging the clothes: 0%"; let r;
    try { r = await runHang(inp, f => { if (poseView === v) $("hangGo").textContent = "Hanging the clothes: " + Math.round(100 * f) + "%"; }); }
    catch (e) { if (poseView === v) { $("hangGo").disabled = false; $("hangGo").textContent = "Hang the clothes in this pose"; setPoseStatus("The clothes could not be hung: " + e.message + "."); } return null; }
    if (poseView !== v) return null; const g = v.group, lift = g.position, swap = (q, x, T, uv) => { const geo = new THREE.BufferGeometry(), a = new Float32Array(x), from = q.mesh.geometry, m0 = q.mesh.material; for (let i = 0; i < a.length; i += 3) { a[i] -= lift.x; a[i + 1] -= lift.y; a[i + 2] -= lift.z; }
      geo.setAttribute("position", new THREE.BufferAttribute(a, 3)); if (uv) geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); else for (const k of Object.keys(from.attributes)) if (!/^(position|normal|skin|JOINTS|WEIGHTS)/.test(k)) geo.setAttribute(k, from.attributes[k]);
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(T), 1)); for (const gr of from.groups) geo.addGroup(gr.start, gr.count, gr.materialIndex); geo.computeVertexNormals(); const flat = m => { const c = m.clone(); c.skinning = false; return closeUpOn(c); }, m = new THREE.Mesh(geo, Array.isArray(m0) ? m0.map(flat) : flat(m0)); m.name = q.mesh.name; q.mesh.visible = false; g.add(m); return m; };
    v.hung = parts.map((q, i) => ({ p: q.p, x: r.pieces[i].x, mesh: swap(q, r.pieces[i].x, r.pieces[i].T, r.pieces[i].uv && new Float32Array(r.pieces[i].uv)) })); { const b = v.rg.parts.find(q => q.p === v.rg.body); v.still = swap(b, r.shown, v.rg.bodyT, null); }
    g.traverse(m => { if (m.userData && m.userData.underClothes) m.visible = false; }); poseDots.visible = false; v.report = r.report; $("hangGo").textContent = "Hung"; $("hangSave").hidden = false; const left = r.report.through.after.reduce((a, s) => a + s.area, 0) / 100, cut = (r.report.prop || []).filter(q => q[1]);
    setPoseStatus(RigCore.POSES[v.name].label + ": the clothes are hung in this pose" + (inp.prop ? ", clear of what the hands hold" : "") + ". " + (left < 1 ? "No layer shows through another." : "About " + left.toFixed(0) + " cm\u00b2 of a lower layer still shows through.") + (cut.length ? " The thing held still cuts " + cut.map(q => q[0]).join(", ") + "." : "") + " Any edit brings the fitting back."); kick(); return v;
  }
  // the figure as it stands in the pose view: what is seen, as plain meshes
  async function hangGlb() { const v = poseView; if (!v || !v.hung) return null; const g = new THREE.Group(); g.name = "posed_figure"; const Ms = v.rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, v.rg.skeleton.boneInverses[i]).elements);
    for (const m of v.hung.map(q => q.mesh).concat(S.exportBody === false ? [] : [v.still])) { const c = m.clone(); c.position.copy(v.group.position); g.add(c); }
    for (const q of v.rg.parts) if (q.mesh.visible) { const geo = q.mesh.geometry.clone(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RigCore.skin(q.rest, q.idx, q.w, Ms, q.k)), 3)); for (const k of Object.keys(geo.attributes)) if (/^(skin|JOINTS|WEIGHTS)/.test(k)) geo.deleteAttribute(k); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, q.mesh.material); m.name = q.mesh.name; g.add(m); }
    return glbOf(g); }
  $("hangGo").addEventListener("click", () => { hangPose(); }); $("hangSave").addEventListener("click", async () => { const b = await hangGlb(); if (b) download(b, "posed_" + poseView.name + ".glb", "model/gltf-binary"); });
  // the pose table (fitting plan step 10): every fitted piece in every pose, against itself at rest: points in the body,
  // footprint where what is under it shows past it (share, and at rest), how far it is from a rigid move of itself, stretch
  // and how far its walls part (95th percentile). Nothing in the fitting changes
  function poseTable(poses) {
    poses = poses || ["a", "t", "armsup", "crouch", "stride"]; const rows = {}, u = S.unit;
    const rg0 = riggedGroup(true); if (!rg0) return null;
    const clothRest = rg0.parts.filter(q => q.p.role === "cloth").map(q => q.rest), bodyRest = rg0.parts.find(q => q.p === rg0.body).rest;
    const cell = (G, q, under, BP, surf) => { const m = FitCore.measureWorn({ P: G, T: q.T, src: q.rest, u, under, noCross: true });
      return { inside: BP ? RigCore.insidePoints(BP, rg0.bodyT, G, 0.002 * u, surf).length : 0, show: m.showShare, rigidErr: m.rigidErr, stretch: m.stretchP95, walls: m.thickP95 }; };
    { const surf = RigCore.surface(bodyRest, rg0.bodyT); for (const q of rg0.parts) if (q.p.fit) rows[q.p.name] = { kind: q.p.fit.kind, bones: q.how, rest: cell(q.rest, q, [bodyRest].concat(clothRest), bodyRest, surf) }; }
    for (const name of poses) {
      const v = showPose(name); if (!v) { closePose(); return null; }
      for (const c of v.counts) if (c.ruledOut && rows[c.name]) rows[c.name][name + "_ruledOut"] = c.ruledOut;
      const rg = v.rg, Ms = rg.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rg.skeleton.boneInverses[i]).elements);
      const bp = rg.parts.find(q => q.p === rg.body), BP = RigCore.skin(bp.rest, bp.idx, bp.w, Ms, bp.k), surf = RigCore.surface(BP, rg.bodyT);
      const cloth = rg.parts.filter(q => q.p.role === "cloth").map(q => RigCore.skin(q.rest, q.idx, q.w, Ms, q.k));
      for (const q of rg.parts) if (q.p.fit && rows[q.p.name]) rows[q.p.name][name] = cell(RigCore.skin(q.rest, q.idx, q.w, Ms, q.k), q, [BP].concat(cloth), BP, surf);
    }
    closePose(); return rows;
  }
  function setPoseStatus(msg) {
    const el = $("poseStatus"); if (!el) return;
    if (msg) { el.textContent = msg; return; }
    const b = rigBody(); if (!b) { showJointsButton(false); el.textContent = S.pieces.some(p => p.role === "body") ? "This body has no bones: the export is a still model. Load a body with a skeleton to rig and pose." : "Load a body with a skeleton to rig the export and try poses."; return; }
    const r = boneRoles(b.rig.skel); showJointsButton(!r.ok || !!S.jointsByClick); el.textContent = (b.rig.auto ? "The game skeleton, fitted to this MakeHuman body: " : "") + b.rig.skel.bones.length + " bones" + (r.ok ? ", every limb found" + (S.jointsByClick ? " (from your clicks)" : "") + ". The export carries them, with the weights copied onto each piece." : ". I can't tell which bone is which: press Show me the joints.");
  }
  // "Show me the joints" is offered only where it is needed: bones whose names say nothing (or joints clicked before)
  function showJointsButton(on) { const el = $("jointsGo"); if (el && el.parentElement) el.parentElement.style.display = on || S.alwaysJointsButton ? "" : "none"; }
  // click the joints: for a skeleton whose names say nothing. Each click takes the body bone that starts nearest
  function startJointClicks() {
    const b = rigBody(); if (!b) { setPoseStatus(); return; }
    if (pinNotes && pinNotes.active() && !S.noModeSwap) pinNotes.setActive(false);
    closePose(); S.jointClick = { k: 0, map: {}, taken: new Set() }; jointPrompt();
  }
  function jointPrompt() { const j = S.jointClick; if (!j) return; setPoseStatus("Click " + RigCore.CLICKS[j.k][1] + " (" + (j.k + 1) + " of " + RigCore.CLICKS.length + "). Esc stops."); }
  function jointClickAt(cx, cy) {
    const j = S.jointClick, b = rigBody(); if (!j || !b) return false;
    const hit = hitAt(cssXY({ clientX: cx, clientY: cy }), q => q.role === "body"); if (!hit) { toast("Click on the body.", 1500); return true; }
    b.mesh.updateMatrixWorld(); const M = b.mesh.matrixWorld, heads = [];
    for (const bn of b.rig.skel.bones) { const v = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(bn.world).premultiply(M)); heads.push(v.x, v.y, v.z); }
    const k = RigCore.nearestBone(heads, hit.point.x, hit.point.y, hit.point.z, j.taken); if (k < 0) return true;
    j.map[RigCore.CLICKS[j.k][0]] = b.rig.skel.bones[k].name; j.taken.add(k); j.k++;
    if (j.k >= RigCore.CLICKS.length) { S.jointsByClick = j.map; S.jointClick = null; markDirty(); setPoseStatus(); toast("Joints saved. The poses work on this body now.", 3000); }
    else jointPrompt();
    return true;
  }
  /* ---------- New body (body_core.js; MakeHuman's shapes are loaded the first time) ---------- */
  function loadScriptOnce(src) {
    return new Promise((res, rej) => { if (document.querySelector('script[data-src="' + src + '"]')) return res(); const el = document.createElement("script"); el.src = src; el.dataset.src = src; el.onload = () => res(); el.onerror = () => rej(new Error("Could not load " + src)); document.head.appendChild(el); });
  }
  const NB = ["Gender", "Age", "Muscle", "Weight", "Height"];
  function nbValues() { const v = {}; for (const k of NB) v[k.toLowerCase()] = +$("nb" + k).value / 100; return v; }
  function nbShow(v) { for (const k of NB) $("nb" + k).value = Math.round(v[k.toLowerCase()] * 100); nbAgeLabel(); }
  function nbAgeLabel() { const a = +$("nbAge").value / 100; $("nbAgeVal").textContent = Math.round(a < 0.5 ? 1 + 48 * a : 25 + 130 * (a - 0.5)); }
  // MakeHuman's age scale: 0.1875 is 10 years, 0.5 is 25, 1 is 90
  async function newBody(values, label) {
    showLoading("Making a body…");
    try {
      if (!window.MeshTailorBodyShapes) await loadScriptOnce("body_shapes.js");
      const b = BodyCore.makeBody(values); if (!b) throw new Error("The body shapes could not be read.");
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(b.P, 3)); g.setIndex(new THREE.BufferAttribute(b.T, 1)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd9b59c, roughness: 0.8 })); m.name = "body";
      const bytes = await glbOf(m);
      for (const p of S.pieces) if (p.role === "body") p.role = "hidden";
      const name = "new_body_" + (label || "set").replace(/\W+/g, "_") + ".glb";
      await openFiles([new File([bytes], name)], { inPlace: true, quiet: true });
      const nb = rigBody(); setPoseStatus(); if (nb && nb.name && values && values.gender !== undefined && b.height >= 1.45) nb.opts.wearer = values.gender < 0.5 ? "woman" : "man";
      toast("New body, " + (b.height).toFixed(2) + " m" + (nb && nb.rig.auto ? ", with the game skeleton (" + nb.rig.skel.bones.length + " bones)" : "") + ". The old body is hidden (Hidden in the list).", 5000);
      return b;
    } catch (e) { toast(e.message || String(e), 6000); console.error(e); return null; }
    finally { hideLoading(); }
  }
  $("nbRandom").addEventListener("click", () => { const kind = $("nbKind").value, v = BodyCore.randomValues(kind, (Date.now() ^ (Math.random() * 4294967296)) >>> 0); nbShow(v); newBody(v, kind); });
  $("nbMake").addEventListener("click", () => newBody(nbValues(), "set"));
  $("emptyBody").addEventListener("click", () => $("nbRandom").click());
  // the test model: Tobb, a Meshy model from our game, cut in MeshShears into tunic, pelt, strap, belt, knife, boots and
  // underwear (the same paint as MeshShears' test model), on his MakeHuman body; the files are script files beside the
  // page (test_model/), read when asked for, so it works opened from disk too. It replaces what is open.
  const TEST_FILES = [["test_model/tobb_body.js", "Tobb_body.glb"], ["test_model/tobb_pieces.js", "Tobb_hunter_test_model_all_pieces.glb"]];
  function testScript(src) { return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not read " + src)); document.head.appendChild(s); }); }
  async function loadTestModel() {
    showLoading("Loading the test model (Tobb, about 17 MB)…");
    try {
      const M = window.MeshTailorTestModel || {};
      for (const [src, name] of TEST_FILES) if (!M[name]) await testScript(src);
      const files = TEST_FILES.map(([, name]) => { const b = atob(window.MeshTailorTestModel[name]), u8 = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i); return new File([u8], name); });
      clearScene(); $("empty").hidden = true;
      await openFiles([files[0]], { quiet: true }); await openFiles([files[1]]);
    } catch (e) { hideLoading(); toast((e && e.message) || "The test model could not be loaded.", 6000); }
  }
  $("emptyTest").addEventListener("click", () => loadTestModel().then(firstGuide));
  $("loadTestModel").addEventListener("click", () => { closeMenu(); loadTestModel(); });
  $("nbAge").addEventListener("input", nbAgeLabel); nbAgeLabel();
  function glbOf(obj) {
    // (each cloth's close-up is laid into its picture for the file, the piece's own look put back after)
    const was = [], done = new Map(), bake = m => { if (!done.has(m)) done.set(m, closeUpBaked(m)); return done.get(m); }; obj.traverse(o => { if (o.isMesh && o.material) { was.push([o, o.material]); o.material = Array.isArray(o.material) ? o.material.map(bake) : bake(o.material); } });
    return new Promise((res, rej) => new THREE.GLTFExporter().parse(obj, r => res(new Uint8Array(r)), { binary: true, onlyVisible: false })).finally(() => { for (const [o, m] of was) o.material = m; }); }
  function download(bytes, name, type) {
    const url = URL.createObjectURL(new Blob([bytes], { type })), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function asideNote(held) { const n = S.noAsideExport ? 0 : S.pieces.filter(p => p.aside && p.role !== "hidden" && p.role !== "body" && !(held && (MeshLabels.isHandle(p.name) || MeshLabels.heldByName(p.name)))).length; return n ? " " + n + " piece" + (n > 1 ? "s" : "") + " still beside the body " + (n > 1 ? "were" : "was") + " left out." : ""; }
  function pokeWarning() {
    const bad = S.pieces.filter(p => p.role === "cloth" && p.cloth).map(p => [p.name, pokeCount(p)]).filter(a => a[1] > 0);
    return bad.length ? " Note: " + bad.map(a => a[0] + " has " + a[1] + " spots inside the body").join(", ") + "." : "";
  }
  async function exportDressed() { showLoading("Making the file…"); try { closePose(); const rg = S.exportRig && !S.noRigExport ? riggedGroup(S.exportBody, null, true) : null; const b = await glbOf(rg ? rg.group : exportGroup(S.exportBody)); S.lastExport = b; download(b, "dressed.glb", "model/gltf-binary");
      // (the swing hand-off goes beside the file too, the same content as its extras, so the importer never depends on extras
      // passing through; flag noSwingSidecar)
      const sw = rg && rg.group.userData.swing; if (sw && !S.noSwingSidecar) { S.lastSidecar = JSON.stringify(sw, null, 1); download(new TextEncoder().encode(S.lastSidecar), "dressed.swing.json", "application/json"); } const w = pokeWarning() + asideNote(); toast("Saved dressed.glb" + (rg ? ", rigged on the body's " + rg.bones.length + " bones" : "") + "." + w, w ? 7000 : 2500); } finally { hideLoading(); } }
  async function exportEach() {
    showLoading("Making the files…");
    try { closePose();
      const files = {}, used = {};
      for (const p of S.pieces) {
        if (p.role === "hidden" || (p.role === "body" && !S.exportBody) || (p.aside && !S.noAsideExport)) continue;
        const rg = S.exportRig && !S.noRigExport ? riggedGroup(p.role === "body", p, true) : null;
        let g = rg ? rg.group : null;
        if (!g) { g = new THREE.Group(); p.mesh.updateMatrixWorld(); const geo = p.mesh.geometry.clone(); geo.applyMatrix4(p.mesh.matrixWorld); geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, p.mesh.material); m.name = p.name; g.add(m); }
        let n = (p.name || "piece").replace(/[^\w\- ]+/g, "_"); if (used[n]) n += "_" + (++used[n]); else used[n] = 1;
        files[n + ".glb"] = await glbOf(g);
        if (rg && rg.group.userData.swing && !S.noSwingSidecar) files[n + ".swing.json"] = new TextEncoder().encode(JSON.stringify(rg.group.userData.swing, null, 1));
      }
      download(fflate.zipSync(files, { level: 0 }), "pieces.zip", "application/zip"); toast("Saved pieces.zip", 2500);
    } finally { hideLoading(); }
  }
  // The zip for the next tool: the dressed figure with its body, each held item left beside it (a Sword, with its Handle) as a
  // file of its own, what came in with the work, and pipeline.json, which says what is what.
  async function nextFiles() {
    closePose(); const rg = S.noRigExport ? null : riggedGroup(true, null, true); if (!rg) throw new Error("this figure has no bones yet, and the next tools need them. Load a body with a skeleton, or make a New body.");
    const add = { "dressed.glb": await glbOf(rg.group) }, sw = rg.group.userData.swing; if (sw && !S.noSwingSidecar) add["dressed.swing.json"] = PipelineCore.text(sw);
    const pack = S.pack || { files: {}, manifest: null }, m = pack.manifest, held = [], body = rigBody();
    for (const p of S.pieces) { const h = p.aside && p.role !== "hidden" && p.role !== "body" && !p.fit && !p.garment && (MeshLabels.isHandle(p.name) ? ["Handle"] : MeshLabels.heldByName(p.name)); if (!h) continue;
      // (as it was drawn, not where it lies beside the body)
      const geo = p.mesh.geometry.clone(); geo.computeVertexNormals(); const o = new THREE.Mesh(geo, p.mesh.material), g = new THREE.Group(); o.name = p.name; g.add(o);
      let n = "props/" + (p.name || h[0]).replace(/[^\w\- ]+/g, "_"); while (add[n + ".glb"]) n += "_2"; add[n + ".glb"] = await glbOf(g); held.push({ path: n + ".glb", label: h[0], ...(h[1] ? { grip: h[1] } : {}) }); }
    const worn = S.pieces.filter(p => p.role !== "body" && p.role !== "hidden" && !p.aside).map(p => { const q = rg.parts.find(x => x.p === p); return { mesh: p.name, kind: pieceKind(p) || "", made: p.garment ? "from a pattern" : "cut", ...(q ? { bones: q.how } : {}) }; });
    const old = (m && m.outfit) || {}, was = ((m && m.props && m.props.held) || []).filter(h => !held.some(x => x.path === h.path));
    return PipelineCore.write(pack.files, m, { add, step: { id: "dress", tool: "MeshTailor", version: "1" }, steps: S.doneSteps.filter(x => x !== "dress"), figure: { path: "dressed.glb", info: { bones: rg.bones.length, units: "metres", facing: S.exportFaceX ? "+X" : "+Z", ...(body.opts.wearer ? { kind: body.opts.wearer } : {}) } },
      parts: { outfit: { worn, ...(old.excluded_poses ? { excluded_poses: old.excluded_poses } : {}) }, ...(held.length ? { props: { held: was.concat(held) } } : {}) } }).files;
  }
  async function nextZip() { showLoading("Making the file…"); try { await new Promise(r => setTimeout(r, 20)); return { name: "dressed.zip", bytes: fflate.zipSync(await nextFiles(), { level: 1 }) }; } finally { hideLoading(); } }
  $("exportNext").addEventListener("click", async () => { closeMenu(); try { const z = await nextZip(); download(z.bytes, z.name, "application/zip"); const w = pokeWarning() + asideNote(true); toast("Saved " + z.name + ". Drop it on MeshGrip or MeshPoses." + w, w ? 7000 : 4000); } catch (e) { toast("The file could not be made: " + ((e && e.message) || e), 7000); } });
  Suite.mountSend({ make: nextZip, say: toast, save: (b, n) => download(b, n, "application/zip"), follow: $("export") });
  $("export").addEventListener("click", exportDressed);
  $("exportDressed").addEventListener("click", () => { closeMenu(); exportDressed(); });
  $("exportEach").addEventListener("click", () => { closeMenu(); exportEach(); });

  /* ---------- saving: the browser keeps everything; a project file carries it elsewhere ---------- */
  const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  // a painted garment picture is saved once, with the first piece that uses it
  const onceMap = new WeakMap();
  function once(o, make) { if (S.noSaveCache) return make(); let r = onceMap.get(o); if (!r) onceMap.set(o, r = make()); return r; }
  // a picture is written again only after it was drawn on (its texture's version moves on each change)
  function picOnce(cv, mat, make) { const ver = mat && mat.map ? mat.map.version : -1; if (S.noSaveCache || ver < 0) return make(); let r = onceMap.get(cv); if (!r || r.ver !== ver) onceMap.set(cv, r = { ver, url: make() }); return r.url; }
  // (a made cloth's relief, saved beside its picture; flag noReliefSave)
  // (saved whole, not as a JPEG: slopes this shallow lose a third of their strength in one; break reliefjpeg)
  function reliefOf(p) { const m = (Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material])[0]; return m && m.userData.reliefCanvas && m.normalMap ? picOnce(m.userData.reliefCanvas, { map: m.normalMap }, () => m.userData.reliefCanvas.toDataURL("image/png")) : null; }
  function paintedOf(p) { if (S.noPaintSave) return null; const m = (Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material])[0]; if (!m || !m.userData.paintCanvas) return null;
    for (const q of S.pieces) { if (q === p) break; const m2 = (Array.isArray(q.mesh.material) ? q.mesh.material : [q.mesh.material])[0]; if (m2 === m) return null; }
    return picOnce(m.userData.paintCanvas, m, () => m.userData.paintCanvas.toDataURL("image/jpeg", 0.95)); }
  // points moved by the Smooth brush: where they differ from the piece as loaded plus its heals
  function smoothEditsOf(p) {
    if (S.noSmoothSave || !p.origBase) return null; const ref = new Float32Array(p.base.length), r0 = p.oneLayer && p.oneLayer.own ? p.oneLayer.P : p.origBase; ref.set(r0.subarray(0, Math.min(r0.length, ref.length))); let o = r0.length; for (const h of p.heals || []) { ref.set(h.P, o); o += h.P.length; }
    const idx = [], pos = []; for (let i = 0; i < p.base.length / 3; i++) if (p.base[i * 3] !== ref[i * 3] || p.base[i * 3 + 1] !== ref[i * 3 + 1] || p.base[i * 3 + 2] !== ref[i * 3 + 2]) { idx.push(i); pos.push(p.base[i * 3], p.base[i * 3 + 1], p.base[i * 3 + 2]); }
    return idx.length ? { idx, pos: b64(new Uint8Array(new Float32Array(pos).buffer)) } : null;
  }
  // faces cut off by the Tidy brush: folded to nothing in the piece's faces (rubbed-off painted faces are the same and
  // come back folded by their own save)
  function trimmedOf(p) { if (S.noTrimSave) return null; const T = p.mesh.geometry.index ? p.mesh.geometry.index.array : null; if (!T) return null; const out = [];
    for (let f = 0; f < T.length / 3; f++) if (T[f * 3] === T[f * 3 + 1] && T[f * 3 + 1] === T[f * 3 + 2]) out.push(f); return out.length ? b64(new Uint8Array(Int32Array.from(out).buffer)) : null; }
  function stateJson() {
    return { version: 1, tool: "MeshTailor", pins: pinNotes ? pinNotes.get() : null, steps: S.doneSteps, joints: S.noJointSave ? null : S.jointsByClick, grav: S.grav, gStrength: S.gStrength, handCm: S.handCm, live: S.live ? S.pieces.indexOf(S.live) : -1,
      files: S.files.map(f => f.name),
      pieces: S.pieces.map(p => ({ name: p.name, file: p.file, role: p.role, opts: p.opts, trimOf: p.trimOf, bendOn: p.bendOn, shoes: p.shoes, trimOff: p.trimOff, everLive: p.everLive, layer: p.layer, aside: !!p.aside,
        pos: p.mesh.position.toArray(), quat: p.mesh.quaternion.toArray(), scale: p.mesh.scale.toArray(),
        stitch: p.stitch && p.stitch.length ? p.stitch.map(s => ({ i: s.i, to: S.pieces.findIndex(q => q.id === s.to), l: s.l })).filter(s => s.to >= 0) : null,
        attach: !S.noAttachSave && p.attach && p.attach.length ? p.attach.map(a => ({ to: S.pieces.findIndex(q => q.id === a.to), rel: a.rel })).filter(a => a.to >= 0) : null,
        // the big parts that do not change while the cloth moves are written once and kept (24 Nov 19:34: "more
        // stutters than lag": the page's own save every few seconds wrote them all out again each time)
        heals: p.heals ? p.heals.map(h => once(h, () => ({ P: b64(new Uint8Array(h.P.buffer.slice(0))), UV: h.UV ? b64(new Uint8Array(h.UV.buffer.slice(0))) : null, T: b64(new Uint8Array(h.T.buffer.slice(0))), parts: h.parts }))) : null,
        oneLayer: p.oneLayer && !S.noOneLayerSave ? once(p.oneLayer, () => ({ P: b64(new Uint8Array(p.oneLayer.P.buffer.slice(0))), UV: p.oneLayer.UV ? b64(new Uint8Array(p.oneLayer.UV.buffer.slice(0))) : null, T: b64(new Uint8Array(p.oneLayer.T.buffer.slice(0))), groups: p.oneLayer.groups, own: p.oneLayer.own || null })) : null,
        paintImg: paintedOf(p), reliefImg: S.noReliefSave ? null : reliefOf(p), smooth: smoothEditsOf(p), trim: trimmedOf(p), garment: p.garment && !S.noGarmentSave ? p.garment : null,
        // a fitted piece keeps its fitted place and the place it was drawn in (a refit starts from that)
        fit: p.fit && !S.noFitSave ? once(p.fit, () => ({ kind: p.fit.kind, rigid: p.fit.rigid, method: p.fit.method, report: p.fit.report, src: b64(new Uint8Array(new Float32Array(p.fit.src).buffer)), P: b64(new Uint8Array(new Float32Array(p.mesh.geometry.attributes.position.array).buffer)) })) : null,
        patchPNG: p.patchCanvas && !S.noPatchSave ? picOnce(p.patchCanvas, (Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material])[p.patchMat], () => p.patchCanvas.toDataURL("image/png")) : null, patchShelf: p.patchShelf || null,
        cloth: p.cloth ? { x: b64(new Uint8Array(p.cloth.x.buffer.slice(0))), pin: b64(p.cloth.pin), size: b64(new Uint8Array(p.cloth.size.buffer.slice(0))), bendSize: b64(new Uint8Array(p.cloth.bendSize.buffer.slice(0))), memX: p.cloth.memX ? b64(new Uint8Array(p.cloth.memX.buffer.slice(0))) : null } : null })) };
  }
  function applyState(st) {
    if (pinNotes) pinNotes.set(st.pins || null);
    addSteps(st.steps || []);
    S.jointsByClick = st.joints || null;
    S.grav = st.grav || "down"; setGravity(S.grav); S.gStrength = st.gStrength || 1; $("gStrength").value = Math.round(S.gStrength * 100); $("gStrengthVal").textContent = Math.round(S.gStrength * 100) + "%";
    setHand(st.handCm || 4);
    // pieces are matched by name and file (a model's meshes can come back in another order)
    const used = new Set(), match = q => S.pieces.find(p => !used.has(p) && p.name === q.name && p.file === q.file) || S.pieces.find(p => !used.has(p) && p.name === q.name);
    const order = st.pieces.map(q => { const p = match(q); if (p) used.add(p); return p; });
    st.pieces.forEach((q, i) => {
      const p = order[i]; if (!p) return;
      p.role = q.role; Object.assign(p.opts, q.opts); if (q.shoes) p.shoes = true; if (q.trimOf) { p.trimOf = q.trimOf; p.bendOn = q.bendOn; p.trimOff = !!q.trimOff; } p.everLive = !!q.everLive; p.aside = !!q.aside; if (q.layer !== undefined && q.layer !== null) p.layer = q.layer;
      p.mesh.position.fromArray(q.pos); p.mesh.quaternion.fromArray(q.quat); p.mesh.scale.fromArray(q.scale);
      if (q.oneLayer) setPieceGeometry(p, { P: new Float32Array(unb64(q.oneLayer.P).buffer), UV: q.oneLayer.UV ? new Float32Array(unb64(q.oneLayer.UV).buffer) : null, T: new Uint32Array(unb64(q.oneLayer.T).buffer), groups: q.oneLayer.groups, own: q.oneLayer.own || null });
      if (q.garment && !S.noGarmentSave) { p.garment = q.garment; garmentLook(p); }
      if (q.fit && !S.noFitSave) { const X = new Float32Array(unb64(q.fit.P).buffer), g = p.mesh.geometry;
        if (X.length === g.attributes.position.array.length) { p.mesh.geometry = g.clone(); p.mesh.geometry.attributes.position.array.set(X); p.base = new Float32Array(X); p.mesh.geometry.attributes.position.needsUpdate = true; p.mesh.geometry.computeVertexNormals(); p.mesh.geometry.computeBoundingSphere(); p.solidVersion = (p.solidVersion || 0) + 1; p.solid = null;
          p.fit = { kind: q.fit.kind, rigid: !!q.fit.rigid, method: q.fit.method, report: q.fit.report, src: new Float32Array(unb64(q.fit.src).buffer) }; } }
      if (q.heals && !p.heals) for (const h of q.heals) applyHeal(p, { P: new Float32Array(unb64(h.P).buffer), UV: h.UV ? new Float32Array(unb64(h.UV).buffer) : null, T: new Uint32Array(unb64(h.T).buffer), parts: h.parts }, false);
      if (q.smooth && q.smooth.idx) { const pos = new Float32Array(unb64(q.smooth.pos).buffer), X = p.mesh.geometry.attributes.position.array; p.base = new Float32Array(p.base);
        q.smooth.idx.forEach((i, k) => { if (i * 3 + 2 < p.base.length) for (let c = 0; c < 3; c++) { p.base[i * 3 + c] = pos[k * 3 + c]; if (!p.cloth) X[i * 3 + c] = pos[k * 3 + c]; } });
        p.mesh.geometry.attributes.position.needsUpdate = true; p.mesh.geometry.computeVertexNormals(); if (p.cloth && p.proxy) p.bind = bindAll(p, p.base); }
      if (q.trim && !S.noTrimSave) { const F = new Int32Array(unb64(q.trim).buffer), g = p.mesh.geometry, T = g.index.array; let n = 0; for (const f of F) if (f * 3 + 2 < T.length) { T[f * 3 + 1] = T[f * 3]; T[f * 3 + 2] = T[f * 3]; n++; } if (n) { g.index.needsUpdate = true; p.edgeRing = null; } }
      if (q.paintImg) { const m = (Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material])[0], cv = paintCanvasOf(p, m), im = new Image();
        if (cv) { im.onload = () => { cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height); m.map.needsUpdate = true; p.paintLoaded = true; }; im.src = q.paintImg; } }
      if (q.reliefImg) { const m = (Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material])[0], im = new Image();
        im.onload = () => { const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; cv.getContext("2d").drawImage(im, 0, 0); reliefOn(m, cv); }; im.src = q.reliefImg; }
      if (q.patchPNG) { ensurePatchMat(p); if (q.patchShelf) p.patchShelf = Object.assign({}, q.patchShelf); const im = new Image(), cv = p.patchCanvas, mi = p.patchMat;
        im.onload = () => { cv.getContext("2d").drawImage(im, 0, 0); const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material]; if (mats[mi] && mats[mi].map) mats[mi].map.needsUpdate = true; p.patchLoaded = true; }; im.src = q.patchPNG; }
      p.stitch = q.stitch ? q.stitch.filter(s => st.pieces[s.to] && order[s.to]).map(s => ({ i: s.i, to: order[s.to].id, l: s.l.slice() })) : null;
      p.attach = q.attach ? q.attach.filter(a => order[a.to]).map(a => ({ to: order[a.to].id, rel: a.rel.slice() })) : null;
      if (q.cloth) {
        const c = ensureCloth(p), x = new Float32Array(unb64(q.cloth.x).buffer);
        if (x.length === c.x.length) { c.x.set(x); c.prev.set(x); c.pin.set(unb64(q.cloth.pin)); c.size.set(new Float32Array(unb64(q.cloth.size).buffer)); c.bendSize.set(new Float32Array(unb64(q.cloth.bendSize).buffer)); if (c.memX) { const hs = q.cloth.memX ? new Float32Array(unb64(q.cloth.memX).buffer) : null; if (hs && hs.length === c.memX.length) c.memX.set(hs); else c.hemFromCurrent(); } applyPieceOpts(p); writeMesh(p); }
      }
    });
    afterPiecesChanged(true);
    if (st.live >= 0 && order[st.live]) { S.live = order[st.live]; ensureCloth(S.live); buildPiecesUI(); }
    // reopened work stays exactly as it was kept until something is touched
    if (!S.noRestAfterLoad) { S.asleep = true; S.still = 0; $("speedNote").textContent = "Cloth resting. Touch anything to wake it."; }
  }
  // IndexedDB: one record with the model files and the state
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open("clothpin", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function idbPut(k, v) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  async function idbGet(k) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction("kv"), r = t.objectStore("kv").get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function idbDel(k) { const db = await idb(); return new Promise(res => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").delete(k); t.oncomplete = res; }); }
  let saveTimer = 0, filesSaved = 0;
  // a change is kept about a second and a half later; while cloth keeps moving it is kept every few seconds
  function markDirty(quiet) {
    kick(); S.dirty = true; if (!quiet) $("saveStatus").textContent = "Changes not saved yet";
    if (quiet) { if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = 0; saveLocal(); }, 4000); return; }
    clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveTimer = 0; saveLocal(); }, 1500);
  }
  async function saveLocal() {
    if (!S.pieces.length) return;
    try {
      if (filesSaved !== S.files.length) { await idbPut("files", S.files); filesSaved = S.files.length; }
      if (!S.packSaved) { await idbPut("pack", S.pack || null); S.packSaved = true; }
      await idbPut("state", stateJson());
      S.dirty = false; S.savedAt = Date.now();
      $("saveStatus").textContent = "Kept in this browser at " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch (e) { $("saveStatus").textContent = "Could not keep it in this browser (" + (e.message || e) + "). Use File, Save the project."; }
  }
  window.addEventListener("pagehide", () => { if (S.dirty) saveLocal(); });
  async function resume() {
    const files = await idbGet("files"), st = await idbGet("state"); if (!files || !st) return;
    await openFiles(files.map(f => new File([f.bytes], f.name)), { quiet: true });
    S.files = files; filesSaved = files.length; S.pack = (await idbGet("pack")) || null; S.packSaved = true; showCarried();
    applyState(st); S.undo = []; S.redo = []; updateUndoUI();
    toast("Back where you left off.", 2500);
  }
  $("resume").addEventListener("click", () => resume().catch(e => toast("Could not bring it back: " + e.message, 6000)));
  idbGet("state").then(st => { if (st && st.pieces && st.pieces.length) { $("resume").hidden = false; $("resume").textContent = "Continue where you left off (" + st.pieces.length + " pieces)"; } }).catch(() => {});
  async function saveProject() {
    const files = { "clothpin_project.json": new TextEncoder().encode(JSON.stringify(stateJson())) };
    S.files.forEach((f, i) => { files["models/" + i + "_" + f.name] = f.bytes; });
    if (S.pack) { files[PipelineCore.FILE] = PipelineCore.text(S.pack.manifest); for (const n in S.pack.files) files["came_with/" + n] = S.pack.files[n]; }
    const zip = fflate.zipSync(files, { level: 1 }); S.lastProject = zip;
    download(zip, "fitting.meshtailor.zip", "application/zip"); toast("Saved fitting.meshtailor.zip. Open it here later to carry on.", 4000);
  }
  async function openProject(u8) {
    const ent = fflate.unzipSync(u8), st = JSON.parse(new TextDecoder().decode(ent["clothpin_project.json"]));
    const names = Object.keys(ent).filter(n => n.startsWith("models/")).sort((a, b) => parseInt(a.slice(7)) - parseInt(b.slice(7)));
    clearScene();
    await openFiles(names.map(n => new File([ent[n]], n.slice(7).replace(/^\d+_/, ""))), { quiet: true });
    if (ent[PipelineCore.FILE]) { const came = {}; for (const n in ent) if (n.startsWith("came_with/")) came[n.slice(10)] = ent[n]; S.pack = { files: came, manifest: JSON.parse(new TextDecoder().decode(ent[PipelineCore.FILE])) }; S.packSaved = false; showCarried(); }
    applyState(st); markDirty(); toast("Project opened.", 2500);
  }
  function clearScene() {
    if (S.hold) putDown();
    for (const p of S.pieces) { root.remove(p.mesh); p.mesh.geometry.dispose(); }
    S.doneSteps = []; Suite.setDone([]); S.pack = null; S.packSaved = false; showCarried(); S.pieces = []; S.files = []; filesSaved = 0; S.sel = null; S.live = null; S.undo = []; S.redo = []; S.col = null; S.bodyCol = null; S.hugField = null; S.field = null;
    afterPiecesChanged(false); updateUndoUI(); updateNet();
  }
  $("saveProject").addEventListener("click", () => { closeMenu(); saveProject(); });
  $("openProject").addEventListener("click", () => { closeMenu(); $("projectInput").click(); });
  $("projectInput").addEventListener("change", async e => { const f = e.target.files[0]; e.target.value = ""; if (f) { try { await openProject(new Uint8Array(await f.arrayBuffer())); } catch (err) { toast("That is not a project file: " + err.message, 6000); } } });
  $("forget").addEventListener("click", async () => { closeMenu(); clearScene(); await idbDel("files"); await idbDel("state"); await idbDel("pack"); await Suite.forget(); $("resume").hidden = true; $("saveStatus").textContent = "Nothing yet"; toast("Cleared.", 2000); });

  /* ---------- menus, toasts, files ---------- */
  function closeMenu() { $("fileMenu").hidden = true; $("fileMenuBtn").setAttribute("aria-expanded", "false"); }
  $("fileMenuBtn").addEventListener("click", e => { e.stopPropagation(); const m = $("fileMenu"); m.hidden = !m.hidden; $("fileMenuBtn").setAttribute("aria-expanded", String(!m.hidden)); });
  document.addEventListener("click", e => { if (!$("fileMenu").hidden && !$("fileMenu").contains(e.target)) closeMenu(); });
  $("showGuide").addEventListener("click", () => { closeMenu(); $("guide").hidden = false; });
  $("guideOk").addEventListener("click", () => { $("guide").hidden = true; try { localStorage.setItem("clothpin:guide", "1"); } catch (e) {} });
  $("guideX").addEventListener("click", () => $("guideOk").click());
  let toastTimer = 0;
  function toast(msg, ms) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2500); }
  function showLoading(msg) { $("loading").textContent = msg; $("loading").hidden = false; }
  function hideLoading() { $("loading").hidden = true; }
  $("openModel").addEventListener("click", () => $("modelInput").click());
  $("emptyOpen").addEventListener("click", () => $("modelInput").click());
  $("modelInput").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) openFiles(f).then(firstGuide); });
  let dragDepth = 0;
  stage.addEventListener("dragenter", e => { e.preventDefault(); dragDepth++; $("dropzone").hidden = false; });
  stage.addEventListener("dragover", e => e.preventDefault());
  stage.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("dropzone").hidden = true; } });
  stage.addEventListener("drop", e => { e.preventDefault(); dragDepth = 0; $("dropzone").hidden = true; const f = [...e.dataTransfer.files]; if (f.length) openFiles(f).then(firstGuide); });
  function firstGuide() { let seen = false; try { seen = !!localStorage.getItem("clothpin:guide"); } catch (e) {} if (!seen && S.pieces.length) $("guide").hidden = false; }
  $("theme").addEventListener("click", () => {
    const r = document.documentElement, cur = r.getAttribute("data-theme"), next = cur === "dark" ? "light" : cur === "light" ? null : "dark";
    if (next) r.setAttribute("data-theme", next); else r.removeAttribute("data-theme");
    try { localStorage.setItem("clothpin:theme", next || ""); } catch (e) {}
  });
  try { const t = localStorage.getItem("clothpin:theme"); if (t) document.documentElement.setAttribute("data-theme", t); } catch (e) {}

  /* ---------- the legend: every key and mouse move, in rows at the bottom left ---------- */
  const LEGEND = [
    ["View", [["Right drag", "turn"], ["Middle drag", "slide"], ["Wheel", "zoom"], ["W A S D / arrows", "slide / turn"], ["R", "reset"]]],
    ["Pieces", [["Click", "pick up / put down"], ["Wheel (holding)", "nearer / farther"], ["Q E", "turn held solid"], ["Shift + mouse", "roll held solid"], ["H", "put on where drawn"], ["Shift H", "get dressed (all on)"], ["Tab", "take the layer behind"], ["Alt (holding)", "lift off the skin"], ["Esc", "put down"]]],
    ["Tools", [["G", "grab"], ["N", "pin (Alt: tight, Shift: unpin)"], ["T", "tighten (Shift loosens)"], ["M", "move (Shift turns)"], ["P", "patch a gap (Shift: sew line)"], ["F", "paint cloth on (Shift rubs off)"], ["K", "clone (Alt-click source)"], ["O", "tidy an edge (cuts teeth)"], ["J", "match shape (shards, patches)"], ["[ ]", "brush size"]]],
    ["Gravity", [["1-8", "down, body, out, left, right, near, far, up"], ["0", "off"], ["X", "pause"]]],
    ["Undo", [["Ctrl Z / Ctrl Y", "undo / redo"]]]];
  const TOUCH_LEGEND = [["Touch", [["Tap", "pick up or put down"], ["Two fingers", "slide"], ["Pinch", "zoom"], ["Turn tool", "makes one finger turn"]]]];
  function setHelp() {
    const touch = matchMedia("(pointer: coarse)").matches, el = $("help"), esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    el.innerHTML = '<button class="lg-head" id="helpHead" aria-expanded="true">Keys and mouse ▾</button><div class="lg-body">' +
      (touch ? TOUCH_LEGEND : LEGEND).map(([g, rows]) => '<div class="lg-group">' + esc(g) + "</div>" + rows.map(([k, v]) => '<div class="lg-row"><kbd>' + esc(k) + "</kbd><span>" + esc(v) + "</span></div>").join("")).join("") + "</div>";
    let folded = false; try { folded = localStorage.getItem("clothpin:legend") === "folded"; } catch (e) {}
    const apply = () => { el.classList.toggle("folded", folded); $("helpHead").setAttribute("aria-expanded", String(!folded)); $("helpHead").textContent = "Keys and mouse " + (folded ? "▸" : "▾"); };
    $("helpHead").addEventListener("click", () => { folded = !folded; try { localStorage.setItem("clothpin:legend", folded ? "folded" : ""); } catch (e) {} apply(); });
    apply();
  }
  setHelp();

  /* ---------- pin notes (pin_notes.js) ---------- */
  // numbered note pins for an AI helper; they add no keys and change no control (only a plain click while the
  // "Pin a note" button is on; see the pointerdown handler)
  pinNotes = window.PinNotes && $("pinNotes") ? PinNotes.create({
    tool: "MeshTailor", panel: $("pinNotes"), stage: $("stage"), canvas, camera,
    pick: (cx, cy) => { const h = hitAt(cssXY({ clientX: cx, clientY: cy }), q => q.role !== "hidden"); return h ? { point: h.point, object: h.piece.mesh, info: { piece: h.piece.name } } : null; },
    objectId: o => o.userData.piece ? o.userData.piece.name : null,
    findObject: nm => { const q = S.pieces.find(x => x.name === nm); return q ? q.mesh : null; },
    toModel: pt => [pt.x, pt.y, pt.z],
    lookAt: () => S.orbit.target.toArray().map(v => Math.round(v * 1e4) / 1e4),
    snapshot: () => { renderer.render(scene, camera); return canvas; },
    modelName: () => (S.files[0] && S.files[0].name || "").replace(/\.[^.]+$/, ""),
    onChange: () => markDirty(), render: () => kick(),
  }) : null;

  // turning Pin a note on stops joint clicking, so its clicks go to pins
  if (pinNotes && $("pinNoteToggle")) $("pinNoteToggle").addEventListener("click", () => { if (pinNotes.active() && S.jointClick && !S.noModeSwap) { S.jointClick = null; setPoseStatus(); } });

  /* ---------- start ---------- */
  setTool("grab"); setGravity("down"); setHand(4); updateUndoUI(); resize(); placeCamera();
  requestAnimationFrame(frame);
  Suite.receive(f => openFiles([f]));   // what another tool sent here (Send to)

  // hooks for the checks
  window.__clothpinApi = { hangPose, hangGlb, poseNow: () => poseView, openGroup: async (o, name) => { await openFiles([new File([await glbOf(o)], name + ".glb")], { inPlace: true, quiet: true }); return S.pieces[S.pieces.length - 1]; }, nextFiles, clothe, clotheFromPattern, fillUnder, pieceKind, followFit, noteFitShape, loadTestModel, pinNotes: () => pinNotes, newBody, fitAccessories, fitTargets, autoSkeleton, riggedGroup, boneRoles, showPose, closePose, poseTable, poseView: () => poseView, startJointClicks, jointClickAt, rigBody, newGarment, garmentInput, runGarment, viewShape, makeOneLayer, oneLayerPiece, settleSolid, getDressed, startFill, fillDab, finishFill, closeIds, sampleGrid, startSmooth, smoothDab, smoothMove, moveTied, bindAllX: (p, P) => bindAll(p, P), finishSmooth, startShape, shapeDab, finishShape, edgeRingOf, closeHole, pieceHit, startClone, cloneMove, finishClone, setTool, coverMapOf, coverState: () => cover, coverPoints: () => coverPts, layAside, putOn, seatOnLayers, patchView: () => patchView, writeMesh, bodyFallback, afterPiecesChanged, zoomAt, solidNear, followStitches, saveLocal, useGuessedRoles: () => { S.pieces.forEach(p => { if (p.role === "solid" && p.guess === "cloth") p.role = "cloth"; }); afterPiecesChanged(false); }, findHoles, applyHeal, healState: () => healState, netInside, pokeWarning, bodyField, stackLayers, layered, moveLayer, pokeCount, wake, openFiles, select, setLive, setGravity, setRole, pinAt, hitAt, pickUp, putDown, undo, redo, pushUndo, exportGroup, glbOf, stateJson, applyState,
    saveProject, openProject, clearScene, collider, bodyCollider, ensureCloth, writeMesh, setPaused, setTool, movePiece, turnPiece, worldPositions, legend: LEGEND, gravityVector, camera, cssXY: (x, y) => ({ x, y, w: canvas.clientWidth, h: canvas.clientHeight }) };
})();
