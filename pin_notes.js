// Pin notes: drop numbered pins on the model, write what is wrong at each one, then hand the lot to an AI helper
// (a zip with the notes, the points in the model's own units and a picture of the view with the pins drawn on).
// Shared by MeshShears and MeshTailor; the same file in both. Plain script, no build step, works opened from disk.
//
// The host keeps every control it has. This file adds no keys and no listeners on the canvas: the host calls
// PinNotes.tryDrop(clientX, clientY) from the spot where a plain left click (or one-finger tap) would start its own
// tool, and only while the "Pin a note" button is on. Turning, sliding, zooming and two-finger moves never reach it,
// and the pins drawn on the view let every click and drag through to the model (pointer-events: none).
//
// PinNotes.create({ tool, panel, stage, canvas, camera, pick, toModel, snapshot, modelName, onChange, render })
//   pick(clientX, clientY) -> { point: THREE.Vector3 (world), object?: THREE.Object3D, info?: {piece, face, ...} } | null
//   toModel(point, object, info) -> [x, y, z] in the model file's own units (optional)
//   snapshot() -> a canvas holding the current view, freshly drawn (optional; the hand-off picture)
//   modelName() -> text;  onChange() -> host marks its work unsaved;  render() -> host draws a frame
(function (root) {
  "use strict";
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  // a plain stored zip (no compression): enough for a few text files and one picture
  function zip(files) {
    const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      parts.push(new Uint8Array(h.buffer), name, data); dir.push(new Uint8Array(c.buffer), name); off += 30 + name.length + data.length;
    }
    const dsize = dir.reduce((s, d) => s + d.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dsize, true); e.setUint32(16, off, true);
    const all = parts.concat(dir, [new Uint8Array(e.buffer)]), out = new Uint8Array(all.reduce((s, a) => s + a.length, 0)); let o = 0;
    for (const a of all) { out.set(a, o); o += a.length; }
    return out;
  }
  const r4 = v => Math.round(v * 1e4) / 1e4;
  const COL = ["#e8553e", "#3d8bd9"];

  function create(o) {
    const doc = root.document, THREE = root.THREE;
    const st = { on: false, pins: [], next: 1, focus: 0 };
    const css = doc.createElement("style");
    css.textContent = `
.pn-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 3; }
.pn-pin { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%; color: #fff; font: 600 13px/26px var(--font-ui, system-ui);
  text-align: center; border: 2px solid rgba(0,0,0,.55); box-shadow: 0 1px 3px rgba(0,0,0,.35); pointer-events: none; user-select: none; }
.pn-pin.pn-far { opacity: .45; }
.pn-pin.pn-hot { outline: 3px solid var(--accent, #2f62b3); outline-offset: 1px; }
.pn-list { display: flex; flex-direction: column; gap: 8px; margin: 6px 0; }
.pn-row { display: grid; grid-template-columns: 26px 1fr; gap: 6px; align-items: start; }
.pn-num { width: 24px; height: 24px; border-radius: 50%; color: #fff; font: 600 12px/24px var(--font-ui, system-ui); text-align: center; cursor: pointer; }
.pn-row textarea { width: 100%; min-height: 44px; resize: vertical; box-sizing: border-box; font: inherit; }
.pn-meta { grid-column: 2; display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--muted, #5d6773); }
.pn-meta button { padding: 1px 8px; font-size: 12px; }
.pn-on { background: var(--accent, #2f62b3) !important; color: var(--accent-fg, #fff) !important; }`;
    doc.head.appendChild(css);
    const layer = doc.createElement("div"); layer.className = "pn-layer"; o.stage.appendChild(layer);
    if (getComputedStyle(o.stage).position === "static") o.stage.style.position = "relative";

    // the panel card
    const p = o.panel; p.innerHTML = "";
    const sum = doc.createElement("summary"); sum.textContent = "Pin notes"; p.appendChild(sum);
    const sub = doc.createElement("div"); sub.className = "sub";
    sub.textContent = "Turn on Pin a note, then click the model where something is wrong and write what it is. Add as many as you like, then hand them to your AI helper.";
    p.appendChild(sub);
    const row1 = doc.createElement("div"); row1.className = "row";
    const btn = doc.createElement("button"); btn.id = "pinNoteToggle"; btn.textContent = "Pin a note"; btn.title = "While this is on, a left click (or a tap) on the model drops a numbered pin. Turning and zooming work as always.";
    row1.appendChild(btn); p.appendChild(row1);
    const list = doc.createElement("div"); list.className = "pn-list"; p.appendChild(list);
    const row2 = doc.createElement("div"); row2.className = "row";
    const hand = doc.createElement("button"); hand.id = "pinNoteHand"; hand.textContent = "Hand off to agent"; hand.title = "Saves a zip: the notes, where each pin is in the model's own units, and a picture of this view with the pins";
    const copy = doc.createElement("button"); copy.id = "pinNoteCopy"; copy.className = "ghost"; copy.textContent = "Copy notes"; copy.title = "Copies the notes as text, to paste to your AI helper";
    const clear = doc.createElement("button"); clear.id = "pinNoteClear"; clear.className = "ghost"; clear.textContent = "Clear"; clear.title = "Takes away every pin";
    row2.append(hand, copy, clear); p.appendChild(row2);

    const changed = () => { draw(); if (o.onChange) o.onChange(); if (o.render) o.render(); };
    function setOn(v) { st.on = !!v; btn.classList.toggle("pn-on", st.on); btn.setAttribute("aria-pressed", st.on ? "true" : "false"); btn.textContent = st.on ? "Pin a note: on" : "Pin a note"; }
    btn.addEventListener("click", () => setOn(!st.on));
    clear.addEventListener("click", () => { if (!st.pins.length) return; st.pins = []; st.next = 1; changed(); });
    copy.addEventListener("click", async () => { const t = markdown(); try { await root.navigator.clipboard.writeText(t); copy.textContent = "Copied"; } catch (e) { copy.textContent = "Copy failed"; } setTimeout(() => { copy.textContent = "Copy notes"; }, 1500); });
    hand.addEventListener("click", () => handOff());

    // where a pin is now: on its object (which may have moved), else where it was dropped
    const tmp = THREE ? new THREE.Vector3() : null;
    function worldOf(pin) {
      const obj = pin.objectId && o.findObject ? o.findObject(pin.objectId) : null;
      if (obj && pin.local) { tmp.set(pin.local[0], pin.local[1], pin.local[2]); obj.updateMatrixWorld(); return obj.localToWorld(tmp); }
      return tmp.set(pin.world[0], pin.world[1], pin.world[2]);
    }
    function drop(hit) {
      const pt = hit.point, pin = { n: st.next++, text: "", world: [pt.x, pt.y, pt.z], info: hit.info || {}, at: new Date().toISOString() };
      if (hit.object && o.objectId) { pin.objectId = o.objectId(hit.object); const l = hit.object.worldToLocal(pt.clone()); pin.local = [l.x, l.y, l.z]; }
      if (o.toModel) { try { pin.model = o.toModel(pt, hit.object, hit.info).map(r4); } catch (e) {} }
      const c = o.camera; pin.view = { eye: c.position.toArray().map(r4), look: (o.lookAt ? o.lookAt() : null) };
      st.pins.push(pin); st.focus = pin.n; changed();
      const ta = list.querySelector('textarea[data-n="' + pin.n + '"]'); if (ta) ta.focus({ preventScroll: false });
      return pin;
    }
    // called by the host where a plain left click would start its tool; true means the click was used for a pin
    function tryDrop(cx, cy) {
      if (!st.on) return false;
      const hit = o.pick(cx, cy); if (hit && hit.point) drop(hit);
      return true;
    }
    function draw() {
      list.textContent = "";
      for (const pin of st.pins) {
        const r = doc.createElement("div"); r.className = "pn-row";
        const num = doc.createElement("div"); num.className = "pn-num"; num.style.background = COL[(pin.n - 1) % 2]; num.textContent = pin.n; num.title = "Show this pin";
        num.addEventListener("click", () => { st.focus = pin.n; place(); });
        const ta = doc.createElement("textarea"); ta.placeholder = "What's wrong here?"; ta.value = pin.text; ta.dataset.n = pin.n;
        ta.addEventListener("input", () => { pin.text = ta.value; if (o.onChange) o.onChange(); });
        ta.addEventListener("focus", () => { st.focus = pin.n; place(); });
        ta.addEventListener("keydown", e => e.stopPropagation()); ta.addEventListener("keyup", e => e.stopPropagation());
        const meta = doc.createElement("div"); meta.className = "pn-meta";
        const where = doc.createElement("span"); where.textContent = pin.info && pin.info.piece ? pin.info.piece : "";
        const rm = doc.createElement("button"); rm.className = "ghost"; rm.textContent = "Remove " + pin.n;
        rm.addEventListener("click", () => { st.pins = st.pins.filter(q => q !== pin); changed(); });
        meta.append(where, rm); r.append(num, ta, meta); list.appendChild(r);
      }
      hand.disabled = copy.disabled = clear.disabled = !st.pins.length;
      place();
    }
    // the pins on the view, every frame (cheap: a few divs)
    const dots = new Map();
    function place() {
      const c = o.camera, w = o.canvas.clientWidth, h = o.canvas.clientHeight, cr = o.canvas.getBoundingClientRect(), sr = o.stage.getBoundingClientRect();
      const seen = new Set();
      for (const pin of st.pins) {
        let d = dots.get(pin.n);
        if (!d) { d = doc.createElement("div"); d.className = "pn-pin"; d.textContent = pin.n; d.style.background = COL[(pin.n - 1) % 2];
          layer.appendChild(d); dots.set(pin.n, d); }
        seen.add(pin.n);
        const v = worldOf(pin).clone().project(c), behind = v.z > 1;
        d.style.display = behind ? "none" : "";
        d.style.left = (cr.left - sr.left + (v.x + 1) / 2 * w) + "px"; d.style.top = (cr.top - sr.top + (1 - v.y) / 2 * h) + "px";
        d.classList.toggle("pn-hot", pin.n === st.focus);
      }
      for (const [n, d] of dots) if (!seen.has(n)) { d.remove(); dots.delete(n); }
    }
    (function tick() { if (st.pins.length) place(); root.requestAnimationFrame(tick); })();

    function data() {
      return { format: "pin-notes", version: 1, tool: o.tool, model: o.modelName ? o.modelName() : "", units: "the model file's own units (as in the file you opened)",
        pins: st.pins.map(q => ({ n: q.n, note: q.text, piece: q.info && q.info.piece || null, face: q.info && q.info.face != null ? q.info.face : null,
          model_point: q.model || null, page_point: q.world.map(r4), seen_from: q.view, at: q.at })) };
    }
    function markdown() {
      const d = data(), L = [];
      L.push("# Notes for the agent: " + (d.model || "model") + " (" + d.tool + ")", "");
      L.push("Each numbered pin marks a spot on the model and says what is wrong there. Fix only these spots, one small change each,",
        "and leave everything else as it is. `model_point` is in " + d.units + "; `face` is the face number in the model as " + d.tool + " opened it.",
        "`view.png` (in the hand-off zip) shows the view with the pins drawn on.", "");
      for (const q of d.pins) {
        L.push("## " + q.n + (q.piece ? ": " + q.piece : ""), "", (q.note || "(no note written)").trim(), "");
        L.push("- model_point: " + (q.model_point ? q.model_point.join(", ") : "n/a") + (q.face != null ? "  \n- face: " + q.face : "") + "  \n- seen from (page space): " + q.seen_from.eye.join(", "), "");
      }
      return L.join("\n");
    }
    function picture() {
      if (!o.snapshot) return null;
      const src = o.snapshot(); if (!src) return null;
      const cv = doc.createElement("canvas"); cv.width = src.width; cv.height = src.height; const g = cv.getContext("2d"); g.drawImage(src, 0, 0);
      const sx = src.width / o.canvas.clientWidth, R = 13 * sx;
      for (const pin of st.pins) {
        const v = worldOf(pin).clone().project(o.camera); if (v.z > 1) continue;
        const x = (v.x + 1) / 2 * src.width, y = (1 - v.y) / 2 * src.height;
        g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = COL[(pin.n - 1) % 2]; g.fill(); g.lineWidth = 2 * sx; g.strokeStyle = "rgba(0,0,0,.6)"; g.stroke();
        g.fillStyle = "#fff"; g.font = "600 " + Math.round(13 * sx) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(pin.n), x, y + sx);
      }
      return cv;
    }
    async function handOff() {
      const files = [{ name: "notes_for_agent.md", data: markdown() }, { name: "notes.json", data: JSON.stringify(data(), null, 1) }];
      const cv = picture();
      if (cv) { const blob = await new Promise(r => cv.toBlob(r, "image/png")); if (blob) files.push({ name: "view.png", data: new Uint8Array(await blob.arrayBuffer()) }); }
      const z = zip(files), a = doc.createElement("a"), url = URL.createObjectURL(new Blob([z], { type: "application/zip" }));
      const nm = ((o.modelName ? o.modelName() : "") || "model").replace(/[^\w.-]+/g, "_").slice(0, 60);
      a.href = url; a.download = nm + ".pin_notes.zip"; doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      return files;
    }

    setOn(false); draw();
    return {
      active: () => st.on, setActive: setOn, tryDrop, drop,
      get: () => ({ next: st.next, pins: st.pins.map(q => JSON.parse(JSON.stringify(q))) }),
      set: v => { st.pins = v && Array.isArray(v.pins) ? v.pins.filter(q => q && q.n > 0 && Array.isArray(q.world)).map(q => Object.assign({ text: "", info: {} }, q)) : [];
        st.next = Math.max(v && v.next | 0 || 1, 1 + st.pins.reduce((m, q) => Math.max(m, q.n), 0)); draw(); },
      data, markdown, handOff, picture, zip, crc32,
    };
  }
  root.PinNotes = { create, zip, crc32 };
})(typeof window !== "undefined" ? window : globalThis);
