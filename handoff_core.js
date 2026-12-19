// handoff_core.js: the swing hand-off (version 2) shared by MeshTailor, MeshBarber and the game's importer: the skeleton's
// fixed swing and hair slots, and the importer's own data check (villager swing plan, 18 Dec 2026,
// claude.ai/artifact/H9NdP1msCYwC15Svdi2aRi). Its home is MeshTailor, with the suite's other shared files; MeshBarber syncs
// and pins it, so both tools' files pass the very same check as the game's.
//   - SLOTS: bones 125 to 172 of the skeleton of record (173 bones; 0-120 main, twist and helper, 121-124 the palm, see
//     SKELETON.md): the skirt's 8 chains of 3 under pelvis (125-148), the sleeves' 3 bones an arm (149-154, kept as slots),
//     then the 18 hair slots under head, agreed by the two tool threads on 18 Dec 2026 (155-172): hair_root, hair_back_l
//     and _r (4 bones each), hair_side_l and _r (3 each), hair_beard (3). A style uses only the slots it needs.
//   - HAND_HELPERS: bones 173 to 176, after the slots: the thumb pad's helpers h_thenar_l, h_thenar_r, h_thumbweb_l,
//     h_thumbweb_r (under hand_l / hand_r; thenar plan stage 4, 19 Dec 2026; their rule tables in skeleton_rules.json
//     "hand_helpers"). A body file from MeshTailor carries all 177 bones: the hair slots as bare bones under head (no skin
//     weight, resting at the head), so a hair file reuses them by name. They are not swing slots: no chain may use them.
//   - checkHandoff(h): the problems in one hand-off (none for a good file). The hair's own fields (each chain's rest and tip
//     in the head bone's frame and its sort, each capsule's two ends a and b) are checked where present, and a hair or beard
//     chain must have them.
//   - checkPair(a, b): the problems in two hand-offs for one figure (the dressed body's from MeshTailor, the hair style's
//     from MeshBarber). Neither tool merges the two: each file keeps its own, and the importer reads both. This check is
//     what makes that safe: no chain name or bone in both, no capsule name in both, the same figure (body unit within 1%).
"use strict";
(function (root) {
  const pad = k => String(k).padStart(2, "0");
  const SKIRT_DIRS = ["f", "fl", "l", "bl", "b", "br", "r", "fr"];
  const SWING_SLOTS = [].concat(
    ...SKIRT_DIRS.map(d => [1, 2, 3].map(s => "sw_skirt_" + d + "_" + pad(s))),
    ...["l", "r"].map(s => ["sw_sleeve_up_01_" + s, "sw_sleeve_lo_01_" + s, "sw_sleeve_lo_02_" + s]));
  const HAIR_SIZES = [["back_l", 4], ["back_r", 4], ["side_l", 3], ["side_r", 3], ["beard", 3]];
  const HAIR_SLOTS = ["hair_root"].concat(...HAIR_SIZES.map(([n, k]) => Array.from({ length: k }, (_, i) => "hair_" + n + "_" + pad(i + 1))));
  const FIRST = 125, SLOTS = SWING_SLOTS.concat(HAIR_SLOTS), BONES = FIRST + SLOTS.length;   // 173
  const HAND_HELPERS = ["h_thenar_l", "h_thenar_r", "h_thumbweb_l", "h_thumbweb_r"], ALL_BONES = BONES + HAND_HELPERS.length;   // 177
  const SORTS = new Set(["fall", "tail", "braid", "beard"]);

  function checkHandoff(h) {
    const bad = [], num = v => typeof v === "number" && isFinite(v), len2 = v => v && num(v.m) && num(v.body) && v.m > 0 && v.body > 0;
    const p3 = v => Array.isArray(v) && v.length === 3 && v.every(num);
    if (!h || h.version !== 2) return ["not version 2"];
    if (!num(h.bodyUnit) || h.bodyUnit <= 0) bad.push("bodyUnit");
    if (!h.frame || h.frame.front !== "+x" || h.frame.left !== "+y" || h.frame.up !== "+z") bad.push("frame");
    const caps = h.capsules || []; if (!caps.length) bad.push("no capsules");
    caps.forEach(c => { if (!c.name || !c.from || !c.to || !len2(c.radius)) bad.push("capsule " + c.name);
      if ((c.a !== undefined || c.b !== undefined) && !(p3(c.a) && p3(c.b))) bad.push("capsule " + c.name + ": ends"); });
    const groups = new Set(["skirt", "sleeve", "hair", "beard"]), seen = new Set(), used = new Set();
    (h.chains || []).forEach(c => { const w = "chain " + c.name, hair = c.group === "hair" || c.group === "beard";
      if (!c.name || seen.has(c.name)) bad.push(w + ": name"); seen.add(c.name);
      if (!groups.has(c.group)) bad.push(w + ": group");
      if (!Array.isArray(c.bones) || !c.bones.length || c.bones.some(b => typeof b !== "string")) bad.push(w + ": bones");
      else { const slots = hair ? HAIR_SLOTS : SWING_SLOTS;
        if (c.bones.some(b => !slots.includes(b) || b === "hair_root")) bad.push(w + ": bones not in its slots");
        if (c.bones.some(b => used.has(b))) bad.push(w + ": a bone in two chains"); c.bones.forEach(b => used.add(b)); }
      for (const k of ["stiffness", "damping", "gravity", "wind", "cone"]) if (!num(c[k]) || c[k] < 0) bad.push(w + ": " + k);
      if (num(c.cone) && (c.cone <= 0 || c.cone > 180)) bad.push(w + ": cone range");
      if (!Array.isArray(c.joints) || c.joints.length !== (c.bones || []).length) bad.push(w + ": joints");
      else c.joints.forEach((j, k) => { if (!len2(j.radius)) bad.push(w + ": joint " + k + " radius"); if (j.clearance !== null && (!Array.isArray(j.clearance) || j.clearance.length !== caps.length)) bad.push(w + ": joint " + k + " clearance"); });
      // the hair's own fields: each bone's start and the last bone's end in the head bone's frame, and its sort
      if (hair || c.rest !== undefined || c.tip !== undefined) {
        if (!Array.isArray(c.rest) || c.rest.length !== (c.bones || []).length || !c.rest.every(p3)) bad.push(w + ": rest");
        if (!p3(c.tip)) bad.push(w + ": tip"); }
      if ((hair || c.sort !== undefined) && !SORTS.has(c.sort)) bad.push(w + ": sort");
      if (c.group === "beard" && c.sort !== "beard") bad.push(w + ": a beard chain's sort");
    });
    if (!(h.chains || []).length) bad.push("no chains");
    return bad;
  }

  function checkPair(a, b) {
    const bad = checkHandoff(a).map(s => "first: " + s).concat(checkHandoff(b).map(s => "second: " + s));
    if (bad.length) return bad;
    const names = new Set(a.chains.map(c => c.name)), bones = new Set([].concat(...a.chains.map(c => c.bones))), capn = new Set(a.capsules.map(c => c.name));
    b.chains.forEach(c => { if (names.has(c.name)) bad.push("chain " + c.name + " in both");
      c.bones.forEach(x => { if (bones.has(x)) bad.push("bone " + x + " in both"); }); });
    b.capsules.forEach(c => { if (capn.has(c.name)) bad.push("capsule " + c.name + " in both"); });
    if (Math.abs(a.bodyUnit / b.bodyUnit - 1) > 0.01) bad.push("not the same figure: body unit " + a.bodyUnit + " and " + b.bodyUnit);
    return bad;
  }

  const api = { FIRST, BONES, SLOTS, HAND_HELPERS, ALL_BONES, SWING_SLOTS, HAIR_SLOTS, HAIR_SIZES, SKIRT_DIRS, SORTS: [...SORTS], checkHandoff, checkPair };
  if (typeof module === "object" && module.exports) module.exports = api; else root.HandoffCore = api;
})(typeof window !== "undefined" ? window : globalThis);
