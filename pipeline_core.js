// Pipeline core: the file that carries a figure from tool to tool. Every tool's zip may hold a pipeline.json: which tools
// have worked on it, which file is the figure, and one part for each tool (pieces, outfit, props, grips, poses, notes).
// A tool rewrites only its own part and files; everything else, known or not, is carried through as it came.
// A part made on a figure (a grip, a pose) names that figure's body by a fingerprint of its skin and bones. Adding a clip
// does not change the fingerprint; dressing or fitting again does, and then the part is stale.
// The same file, byte for byte, in every tool; its home is MeshPoses.
// Plain JavaScript, no libraries: the same file runs in the page and in the checks (node).
(function pipelineCoreSource(root) {
  "use strict";
  const NODE = typeof module !== "undefined" && module.exports;
  const BRK = (typeof process !== "undefined" && process.env && process.env.MESHPOSES_BREAK) || (root && root.MESHPOSES_BREAK) || "";
  const G = NODE ? require("./glb_core.js") : root.GlbCore;
  const FILE = "pipeline.json", FORMAT = "mesh-suite", VERSION = 1, text = o => new TextEncoder().encode(JSON.stringify(o, null, 1) + "\n");

  // SHA-256 of bytes, as hex (the browser's own is not there for a page opened from disk in every browser)
  const K = (() => { const k = [], root3 = (n, p) => Math.floor((Math.pow(n, 1 / p) % 1) * 4294967296); for (let n = 2; k.length < 64; n++) { let q = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) q = false; if (q) k.push([root3(n, 3), root3(n, 2)]); } return k; })();
  function sha256(bytes) {
    const n = bytes.length, h = Int32Array.from(K.slice(0, 8), x => x[1]), k = Int32Array.from(K, x => x[0]), w = new Int32Array(64), tail = new Uint8Array((n % 64 < 56 ? 64 : 128)), whole = n - (n % 64);
    tail.set(bytes.subarray(whole)); tail[n % 64] = 0x80; const tv = new DataView(tail.buffer); tv.setUint32(tail.length - 8, Math.floor(n / 536870912)); tv.setUint32(tail.length - 4, (n << 3) >>> 0);
    const run = (dv, end) => { for (let o = 0; o < end; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getInt32(o + i * 4);
      for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + ((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ (a >>> 3)) + w[i - 7] + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ (b >>> 10))) | 0; }
      let [a, b, c, d, e, f, g, x] = h;
      for (let i = 0; i < 64; i++) { const t = (x + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0, u = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; x = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0; }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += x; } };
    run(new DataView(bytes.buffer, bytes.byteOffset, whole), whole); run(tv, tail.length);
    return Array.from(h, x => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }
  // a figure's body: its skinned meshes' names, points and weights, its bones' names and bind matrices. The hair is not
  // the body: MeshBarber's meshes (hair_solid_..., hair_cards_...), the skins only they use and the bones named hair_...
  // are left out, so a grip or a pose made before the hair still holds after it.
  function bodyOf(bytes) {
    const g = G.parse(bytes), json = g.json, name = i => json.nodes[i].name || "", hair = n => BRK !== "haircounts" && /^hair_(solid|cards)_/.test(n || ""), parts = [], users = (json.skins || []).map(() => []); json.nodes.forEach(n => { if (n.mesh !== undefined && n.skin !== undefined) users[n.skin].push(n.name); });
    for (const m of G.skinnedMeshes(g)) if (!hair(m.name)) parts.push(m.name, m.P, m.J, m.W, m.T);
    (json.skins || []).forEach((s, k) => {
      if (users[k].length && users[k].every(hair)) return; const own = s.joints.map((_, i) => i).filter(i => BRK === "haircounts" || !/^hair_/.test(name(s.joints[i]))); parts.push(own.map(i => json.nodes[s.joints[i]].name).join()); if (s.inverseBindMatrices === undefined) return;
      const M = g.accessor(s.inverseBindMatrices); parts.push(own.length === s.joints.length ? M : Float64Array.from(own.flatMap(i => Array.from(M.subarray(i * 16, i * 16 + 16)))));
    });
    return sha256(new TextEncoder().encode(parts.map(p => (typeof p === "string" ? p : sha256(new Uint8Array(p.buffer, p.byteOffset, p.byteLength)))).join("\n")));
  }

  const MADE_BY = { grips: "MeshGrip", poses: "MeshPoses" };
  // files: { path: bytes }. { ok, manifest (null: a zip from before the manifest), figure: its path, stale: [part...], say }
  function read(files) {
    const no = say => ({ ok: false, say }); if (!files[FILE]) return { ok: true, manifest: null, figure: null, stale: [], say: [] };
    let m; try { m = JSON.parse(new TextDecoder().decode(files[FILE])); } catch (e) { return no("The zip's pipeline.json can't be read. Export it again from the last tool."); }
    if (!m || m.format !== FORMAT) return no("The zip's pipeline.json is not from these tools."); if (m.version > VERSION && BRK !== "newerok") return no("This file was made by a newer version of the tools. Update this tool.");
    const figure = (m.figure && m.figure.path) || null; if (BRK === "needfigure" && !figure) return no("There is no figure in this zip.");
    if (!figure) return { ok: true, manifest: m, figure, body: null, stale: [], say: [] };   // pieces cut, no figure made yet
    if (!files[figure]) return no("The figure named in pipeline.json is not in the zip. Export it again from the last tool.");
    const body = bodyOf(files[figure]), stale = BRK === "handoffstale" ? [] : Object.keys(MADE_BY).filter(p => m[p] && m[p].on && m[p].on !== body);
    return { ok: true, manifest: m, figure, body, stale, say: stale.map(p => "The " + p + " in this file were made on an earlier version of this figure. Run " + MADE_BY[p] + " again.") };
  }
  // The zip's files with this tool's work: before: what came in (files and read()'s manifest, or null); o.add: this tool's
  // files; o.drop: paths of its own older files, or of the figure's older copies, that these replace; o.figure: { path,
  // info } (none: pieces cut, no figure made yet); o.step: { id, tool, version }; o.part, o.value: this tool's own part, or
  // o.parts: { name: value } for more than one (null takes a part out); o.steps: earlier steps known without a manifest.
  function write(before, manifest, o) {
    const files = Object.assign({}, before); for (const d of o.drop || []) delete files[d]; Object.assign(files, o.add);
    const m = manifest ? JSON.parse(JSON.stringify(manifest)) : { format: FORMAT, version: VERSION, steps: (o.steps || []).map(id => ({ id })) };
    if (BRK === "dropunknown") for (const k of Object.keys(m)) if (!["format", "version", "steps", "figure"].includes(k)) delete m[k];
    m.steps = (m.steps || []).filter(s => s.id !== o.step.id).concat([o.step]); let on = null;
    if (o.figure) { const bytes = files[o.figure.path]; on = bodyOf(bytes); m.figure = Object.assign({}, m.figure, o.figure.info, { path: o.figure.path, sha256: sha256(bytes), body: on }); }
    const parts = Object.assign({}, o.parts); if (o.part) parts[o.part] = o.value;
    for (const k of Object.keys(parts)) { if (parts[k] === null) delete m[k]; else m[k] = Object.assign({}, parts[k], on ? { on } : {}); if (BRK === "onepart") break; }
    files[FILE] = text(m); return { files, manifest: m };
  }
  // what a file carries, in a few words, for a card: "figure, 7 worn pieces, 1 grip, 3 poses"
  function carries(m) {
    if (!m) return ""; const n = (k, one, many) => (k ? k + " " + (k === 1 ? one : many) : ""), len = (p, k) => ((m[p] && m[p][k]) || []).length;
    return [m.figure ? "figure" : n(len("pieces", "list"), "cut piece", "cut pieces"), n(len("outfit", "worn"), "worn piece", "worn pieces"), m.hair && BRK !== "hairunnamed" ? "hair" : "", n(((m.props || {}).held || []).filter(h => h.label !== "Handle").length, "held item", "held items"), n(len("grips", "hands"), "grip", "grips"), n(len("poses", "clips"), "pose", "poses")].filter(Boolean).join(", ");
  }

  const api = { FILE, FORMAT, VERSION, sha256, bodyOf, read, write, carries, text };
  if (NODE) module.exports = api;
  if (root) root.PipelineCore = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
