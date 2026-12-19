// The swing hand-off's shared file (handoff_core.js): node test/handoff_checks.js
//   BREAK=<name> copies handoff_core.js with one part broken on purpose; each must fail its check:
//   noslots (a chain's bones are not held to the skeleton's slots)   norest (a hair chain may leave out its rest and tip)
//   nosort (a hair chain's sort is not checked)   nopair (two files may share a bone)   slotorder (the hair slots in another order)   handhelpers (the thumb pad's helpers in another order)
// The skeleton's slots are the villager swing plan's (18 Dec 2026): 125-148 the skirt, 149-154 the sleeves, 155-172 the 18 hair
// slots the two tool threads agreed. test/data/hair_handoffs/ holds three of MeshBarber's own hand-offs (cf310d3: a back braid
// and long locks with a beard on Tobb, a top knot's tail on the boy), so a change here that would refuse MeshBarber's files fails.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const B = process.env.BREAK || "";
const BREAKS = {
  noslots: ["if (c.bones.some(b => !slots.includes(b) || b === \"hair_root\")) bad.push", "if (false) bad.push"],
  norest: ["if (hair || c.rest !== undefined || c.tip !== undefined) {", "if (c.rest !== undefined && c.tip !== undefined) {"],
  nosort: ["if ((hair || c.sort !== undefined) && !SORTS.has(c.sort))", "if (false)"],
  nopair: ["c.bones.forEach(x => { if (bones.has(x)) bad.push(\"bone \" + x + \" in both\"); });", ""],
  handhelpers: ["\"h_thumbweb_l\", \"h_thumbweb_r\"], ALL_BONES", "\"h_thumbweb_r\", \"h_thumbweb_l\"], ALL_BONES"],
  slotorder: ["[[\"back_l\", 4], [\"back_r\", 4], [\"side_l\", 3], [\"side_r\", 3], [\"beard\", 3]]", "[[\"back_l\", 4], [\"side_l\", 3], [\"back_r\", 4], [\"side_r\", 3], [\"beard\", 3]]"],
};
let src = fs.readFileSync(path.join(__dirname, "..", "handoff_core.js"), "utf8");
if (B) { const b = BREAKS[B]; if (!b || !src.includes(b[0])) { console.error("no such break: " + B); process.exit(2); } src = src.replace(b[0], b[1]); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-")), file = path.join(tmp, "handoff_core.js"); fs.writeFileSync(file, src);
const H = require(file);
let fails = 0; const check = (n, ok, info) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + n + (info ? "  " + info : "")); };
const clone = o => JSON.parse(JSON.stringify(o));

// 1. the slots: 48 after the 125 rule and palm bones, 173 in all; the hair slots as agreed, in that order
const hairWant = ["hair_root"].concat(["back_l", "back_r"].flatMap(s => [1, 2, 3, 4].map(k => "hair_" + s + "_0" + k)), ["side_l", "side_r", "beard"].flatMap(s => [1, 2, 3].map(k => "hair_" + s + "_0" + k)));
check("slots: the swing and hair slots end at bone 173; 125-148 the skirt's 8 chains of 3, 149-154 the sleeves, 155-172 the 18 hair slots as the tool threads agreed, then 173-176 the thumb pad's helpers (177 in all) (breaks slotorder, handhelpers)",
  H.BONES === 173 && H.SLOTS.length === 48 && new Set(H.SLOTS).size === 48 && H.SWING_SLOTS.length === 30 && JSON.stringify(H.HAIR_SLOTS) === JSON.stringify(hairWant)
  && H.SLOTS.indexOf("sw_skirt_f_01") + H.FIRST === 125 && H.SLOTS.indexOf("sw_sleeve_up_01_l") + H.FIRST === 149 && H.SLOTS.indexOf("hair_root") + H.FIRST === 155 && H.SLOTS.indexOf("hair_beard_03") + H.FIRST === 172
  && JSON.stringify(H.HAND_HELPERS) === JSON.stringify(["h_thenar_l", "h_thenar_r", "h_thumbweb_l", "h_thumbweb_r"]) && H.ALL_BONES === 177,
  "hair " + H.HAIR_SLOTS.length + ": " + H.HAIR_SLOTS.slice(0, 3).join(", ") + " ... " + H.HAIR_SLOTS.slice(-2).join(", "));

// 2. MeshBarber's own files pass
const dir = path.join(__dirname, "data", "hair_handoffs"), hair = fs.readdirSync(dir).sort().map(f => ({ f, h: JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) }));
const hb = hair.map(x => x.f + ": " + H.checkHandoff(x.h).join(", ")).filter(s => !/: $/.test(s));
check("MeshBarber's own hand-offs pass the shared check (a back braid, long locks with a beard, a tail; " + hair.reduce((a, x) => a + x.h.chains.length, 0) + " chains)", hair.length === 3 && !hb.length, hb.join("; "));

// 3. a hair chain without its rest, its tip or its sort is refused; a bone outside its slots is refused
const locks = hair.find(x => /locks/.test(x.f)).h;
const refuse = [["rest left out", h => { delete h.chains[0].rest; }, /rest/], ["tip left out", h => { delete h.chains[1].tip; }, /tip/],
  ["one rest place short", h => { h.chains[2].rest.pop(); }, /rest/], ["sort left out", h => { delete h.chains[3].sort; }, /sort/],
  ["a sort not known", h => { h.chains[0].sort = "bun"; }, /sort/], ["a beard sorted as a fall", h => { h.chains[4].sort = "fall"; }, /beard chain/],
  ["a bone outside the hair slots", h => { h.chains[0].bones[0] = "hair_back_l_05"; }, /slots/], ["a skirt chain on a hair slot", h => { h.chains[0].group = "skirt"; delete h.chains[0].rest; delete h.chains[0].tip; delete h.chains[0].sort; }, /slots/],
  ["a bone in two chains", h => { h.chains[1].bones[0] = h.chains[0].bones[0]; }, /two chains/], ["a capsule with one end", h => { delete h.capsules[0].b; }, /ends/]];
const missed = refuse.filter(([, f, re]) => { const h = clone(locks); f(h); return !H.checkHandoff(h).some(s => re.test(s)); }).map(([n]) => n);
check("hair fields: a hair chain with its rest, tip or sort missing or wrong, or a bone outside its slots or in two chains, is refused (breaks norest, nosort, noslots)", !missed.length, missed.length ? "let through: " + missed.join(", ") : refuse.length + " faults each refused");

// 4. the pair: a dressed body's hand-off (MeshTailor's form, made here on the same figure) and the hair's sit together; a clash is refused
const body = { version: 2, rule: "x", step: 1 / 120, units: "metres", frame: { front: "+x", left: "+y", up: "+z" }, bodyUnit: locks.bodyUnit, collar: null,
  chains: H.SKIRT_DIRS.map(d => ({ name: "skirt_" + d, group: "skirt", bones: [1, 2, 3].map(k => "sw_skirt_" + d + "_0" + k), stiffness: 2, damping: 0.3, gravity: 0.3, wind: 0.5, cone: 35, joints: [1, 2, 3].map(() => ({ radius: { m: 0.03, body: 0.06 }, clearance: null })) })),
  capsules: ["thigh_L", "thigh_R", "shin_L", "shin_R", "hips", "trunk"].map(n => ({ name: n, from: "thigh_l", to: "calf_l", radius: { m: 0.07, body: 0.13 } })) };
const okPair = H.checkPair(body, locks), clash = clone(locks); clash.chains.push(Object.assign(clone(body.chains[0]), { name: "skirt_extra", joints: body.chains[0].joints.map(j => Object.assign({}, j, { clearance: null })) }));
const cap = clone(locks); cap.capsules[1].name = "hips"; const other = clone(locks); other.bodyUnit = 0.4014;
const pairBad = [["bone in both", H.checkPair(body, clash).some(s => /bone .* in both/.test(s))], ["capsule in both", H.checkPair(body, cap).some(s => /capsule hips in both/.test(s))], ["another figure", H.checkPair(body, other).some(s => /same figure/.test(s))]].filter(x => !x[1]).map(x => x[0]);
check("pair: a dressed body's file and the hair's file sit together with nothing shared; a bone or a capsule name in both, or another figure, is refused (break nopair)", !okPair.length && !pairBad.length, okPair.concat(pairBad.map(s => "let through: " + s)).join("; ") || "body 8 chains + hair " + locks.chains.length + " chains, 3 clashes refused");

console.log(fails ? fails + " hand-off check(s) FAILED" + (B ? " (BREAK=" + B + ")" : "") : "all hand-off checks pass" + (B ? " (BREAK=" + B + ")" : ""));
process.exit(fails ? 1 : 0);
