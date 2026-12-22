// MeshTailor rig names: which bone is which, read from the names of the usual skeletons (MakeHuman, Mixamo, Meshy, the
// Unreal mannequin, Blender's Rigify, VRM, Character Creator, 3ds Max biped) and checked against the bones' parents, or
// from joints the user clicks. Names and parents in, bone numbers out: no weights, no poses, no libraries.
// SHARED FILE. Home: MeshTailor (rig_core.js uses it). MeshPoses copies it as it is and pins the copy.
// Plain JavaScript: the same file runs in the page and in node.
"use strict";
(function (root) {
  const SIDES = ["L", "R"];
  const LIMB = ["upperarm", "forearm", "hand", "thigh", "shin", "foot"];
  const ROLES = ["hips", "chest", "head"].concat(...SIDES.map(s => LIMB.map(r => r + "_" + s)));
  // the roles a pose needs (the others are found from these when their names say nothing)
  const NEEDED = [].concat(...SIDES.map(s => LIMB.map(r => r + "_" + s)));
  const PART = [
    ["upperarm", /^(upperarm|uparm|arm|humerus)$/],
    ["forearm", /^(forearm|lowerarm|loarm|elbow|radius|ulna)$/],
    ["hand", /^(hand|wrist|palm)$/],
    ["thigh", /^(thigh|upleg|upperleg|femur|hip)$/],
    ["shin", /^(shin|calf|leg|lowerleg|loleg|knee|tibia)$/],
    ["foot", /^(foot|ankle)$/],
  ];
  const CENTRE = [["hips", /^(hips|hip|pelvis)$/], ["head", /^head$/]];

  // a bone name taken apart: its side ("L", "R" or ""), its part and its place in a chain of the same part
  function parseName(name) {
    let s = String(name || "").trim();
    s = s.replace(/^.*[:|]/, "")                                     // mixamorig:LeftArm, Armature|Hips
      .replace(/^(DEF|ORG|MCH)[-_.]/i, "").replace(/^J_(Bip|Adj|Sec)_/i, "").replace(/^CC_Base_/i, "")
      .replace(/^Bip0?\d[ _]/i, "").replace(/^mixamorig\d*_?/i, "").replace(/^C[._ ]/, "");
    let seg = 0, m = s.match(/[._](\d{3})$/); if (m) { seg = +m[1]; s = s.slice(0, -4); }
    let side = "";
    if ((m = s.match(/^(left|right)(?=[A-Z_. \-]|$)/)) || (m = s.match(/^(Left|Right|LEFT|RIGHT)/))) { side = m[1][0].toUpperCase(); s = s.slice(m[1].length); }
    else if ((m = s.match(/^([LRlr])[._ \-]/))) { side = m[1].toUpperCase(); s = s.slice(2); }
    else if ((m = s.match(/[._ \-]([LRlr])$/))) { side = m[1].toUpperCase(); s = s.slice(0, -2); }
    else if ((m = s.match(/[._ \-]?(left|right)$/i))) { side = m[1][0].toUpperCase(); s = s.slice(0, -m[0].length); }
    // three.js takes the dots and colons out of node names when it loads a glTF: upperarm01.L comes in as upperarm01L
    else if ((m = s.match(/^(.*[a-z0-9])([LR])(\d{3})?$/))) { side = m[2]; s = m[1]; if (m[3]) seg = +m[3]; }
    if (!seg && (m = s.match(/[._](\d{3})$/))) { seg = +m[1]; s = s.slice(0, -4); }
    let core = s.toLowerCase().replace(/[^a-z0-9]/g, ""), num = 0;
    if ((m = core.match(/^(.*?)(\d+)$/)) && m[1]) { core = m[1]; num = +m[2]; }
    let part = "";
    if (side) { for (const [p, re] of PART) if (re.test(core)) { part = p; break; } }
    else for (const [p, re] of CENTRE) if (re.test(core)) { part = p; break; }
    return { side, part, num, seg, core };
  }

  // bones: [{ name, parent (index or -1) }], used: which bones move any skin (optional). Returns role -> bone index.
  function mapBones(bones, used) {
    const depth = bones.map((b, i) => { let d = 0, k = b.parent; while (k >= 0 && d < 999) { d++; k = bones[k].parent; } return d; });
    const best = {};
    bones.forEach((b, i) => {
      const q = parseName(b.name); if (!q.part) return;
      const role = q.side ? q.part + "_" + q.side : q.part;
      const score = (used && !used[i] ? 1e6 : 0) + depth[i] * 1000 + q.seg * 10 + q.num;
      if (!(role in best) || score < best[role].score) best[role] = { i, score };
    });
    const map = {}; for (const r in best) map[r] = best[r].i;
    const anc = i => { const a = []; while (i >= 0) { a.push(i); i = bones[i].parent; } return a; };
    const lca = (a, b) => { if (a === undefined || b === undefined) return undefined; const A = new Set(anc(a)); for (const k of anc(b)) if (A.has(k)) return k; return undefined; };
    if (map.hips === undefined) map.hips = lca(map.thigh_L, map.thigh_R);
    map.chest = lca(map.upperarm_L, map.upperarm_R);
    if (map.chest === undefined) delete map.chest; if (map.hips === undefined) delete map.hips;
    // a chain must run the right way: forearm under its upper arm, shin under its thigh, and so on
    const under = (c, p) => c !== undefined && p !== undefined && anc(c).includes(p);
    for (const s of SIDES) for (const [c, p] of [["forearm", "upperarm"], ["hand", "forearm"], ["shin", "thigh"], ["foot", "shin"]])
      if (map[c + "_" + s] !== undefined && map[p + "_" + s] !== undefined && !under(map[c + "_" + s], map[p + "_" + s])) delete map[c + "_" + s];
    const missing = NEEDED.filter(r => map[r] === undefined);
    return { map, missing, ok: !missing.length };
  }
  // the joints the user clicks when the names say nothing, in order; each click takes the bone that starts nearest
  const CLICKS = [
    ["upperarm_L", "the shoulder on the figure's left"], ["forearm_L", "the elbow on the figure's left"], ["hand_L", "the wrist on the figure's left"],
    ["upperarm_R", "the shoulder on the figure's right"], ["forearm_R", "the elbow on the figure's right"], ["hand_R", "the wrist on the figure's right"],
    ["thigh_L", "the hip joint on the figure's left"], ["shin_L", "the knee on the figure's left"], ["foot_L", "the ankle on the figure's left"],
    ["thigh_R", "the hip joint on the figure's right"], ["shin_R", "the knee on the figure's right"], ["foot_R", "the ankle on the figure's right"],
  ];
  // heads: bone start points (flat xyz). Returns the bone whose start is nearest the clicked spot.
  function nearestBone(heads, x, y, z, skip) {
    let k = -1, d = Infinity;
    for (let i = 0; i < heads.length / 3; i++) { if (skip && skip.has(i)) continue; const e = (heads[i * 3] - x) ** 2 + (heads[i * 3 + 1] - y) ** 2 + (heads[i * 3 + 2] - z) ** 2; if (e < d) { d = e; k = i; } }
    return k;
  }

  const api = { ROLES, NEEDED, CLICKS, parseName, mapBones, nearestBone };
  if (typeof module === "object" && module.exports) module.exports = api; else root.RigNames = api;
})(typeof window !== "undefined" ? window : globalThis);
