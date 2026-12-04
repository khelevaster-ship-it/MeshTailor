// What each accessory is (its kind): node test/fit_kind_checks.js
//   (BREAK=<name> makes one feature wrong on purpose: kindname kindguess partweld labelindex kindgarment kindheld heldworn)
// Synthetic only: a belt, two boots, a strap, a pelt, a knife and an apron built round the test body (garment_body.json)
// and round a child made from it (70% as tall, 55% as wide), then named, guessed and split into parts.
"use strict";
const BREAK = process.env.BREAK || "";
process.env.DRAPE_BREAK = BREAK;
const D = require("../drape_core.js"), G = require("../garment_core.js"), K = require("../fit_core.js"), fs = require("fs"), path = require("path");
let pass = 0, fail = 0;
function ok(name, cond, info) { if (cond) { pass++; console.log("PASS " + name + (info ? "  " + info : "")); } else { fail++; console.log("FAIL " + name + (info ? "  " + info : "")); } }
const dec = (s, T) => { const b = Buffer.from(s, "base64"); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "garment_body.json"))), u = fx.unit;
const BP0 = dec(fx.P, Float32Array), BT = dec(fx.T, Uint32Array);
const t0 = Date.now();

// 1. by name: rigid gear before belts, Meshy's "Footwear", the cut tool's numbered parts
{ const want = { "Belt pouch": "gear", "Footwear": "footwear", "Tobb_meshy_original_Footwear_1": "footwear", "Belt_1": "belt", "Strap_2": "strap", "Pelt_1": "pelt",
    "Knife_1": "gear", "leg wraps": "footwear", "Sash": "belt", "Cape": "pelt", "Tunic_1": "none", "Hair": null };
  const got = Object.keys(want).map(n => [n, K.kindByName(n)]), bad = got.filter(([n, k]) => k !== want[n]);
  ok("name: \"Belt pouch\" is rigid gear, \"Footwear\" is footwear, numbered parts keep their kind, a tunic is left alone (break kindname)", bad.length === 0,
    bad.length ? bad.map(([n, k]) => n + " -> " + k + " (want " + want[n] + ")").join(", ") : got.length + " names right"); }

// 1a. a garment by its name is left alone, never guessed an accessory (Tobb's Tunic was guessed a strap and his underwear
//     rigid gear on 1 Dec, so the page fitted his strap onto neither; break kindgarment)
{ const want = { Tunic: "none", underwear: "none", Toga_2: "none", Robe: "none", Pants: "none", "Belt pouch": "gear", Shoulder_pelt: "pelt", Strap_1: "strap" };
  const bad = Object.entries(want).filter(([n, w]) => K.kindByName(n) !== w);
  ok("garments: a tunic, underwear, a toga, a robe and pants are left alone by their names; accessories keep their kinds (break kindgarment)", bad.length === 0,
    bad.length ? bad.map(([n, w]) => n + " -> " + K.kindByName(n) + " (want " + w + ")").join(", ") : Object.keys(want).length + " names"); }

// 1b. every name MeshShears suggests in its label box (its KNOWN_LABELS; keep the two lists the same) is read here as a
//     garment pattern or an accessory kind, so a piece labelled with one is never asked about (break labelindex)
{ const MS = { Tunic: "two", Shirt: "two", Dress: "two", Robe: "two", Gown: "two", Smock: "two", Tabard: "two", Blouse: "two", Toga: "one", Pants: "missing", Trousers: "missing", Skirt: "missing",
    Belt: "belt", Sash: "belt", Girdle: "belt", Footwear: "footwear", Boots: "footwear", Shoes: "footwear", Sandals: "footwear", "Leg wraps": "footwear", Strap: "strap", Baldric: "strap",
    Pelt: "pelt", Cape: "pelt", Mantle: "pelt", Cloak: "pelt", Knife: "gear", Sheath: "gear", Pouch: "gear", Bag: "gear", Buckle: "gear", Beads: "gear" };
  const bad = Object.entries(MS).filter(([n, w]) => { const g = K.garmentByName(n), k = K.kindByName(n); return w === "two" || w === "one" ? !(g && g.shoulders === w) : w === "missing" ? !(g && g.missing) : k !== w; });
  ok("labels: every name MeshShears suggests is read as its pattern or kind (Tunic two shoulders, Toga one, Pants no pattern yet, Belt a belt...; break labelindex)", bad.length === 0,
    bad.length ? "wrong: " + bad.map(b => b[0]).join(", ") : Object.keys(MS).length + " names"); }

// 1c. held items (the shared labels.js): a Sword, Dagger, Axe, Cup, Hammer or a Handle is for MeshGrip, so it is held, not
//     fitted; a name that also says where it is worn stays worn ("Dagger sheath" on the belt), and Knife stays rigid gear
//     (break kindheld: no held rule; break heldworn: the worn words ignored). The rule before the labels is kept for
//     projects kept before them (kindByName(name, true)): a Dagger was rigid gear there, a Sword had no kind by name
{ const want = { Sword: "held", Dagger: "held", Axe_1: "held", Cup: "held", Handle: "held", Hammer: "held", "Spear": "held", "Sword hilt": "held",
    "Dagger sheath": "gear", Knife: "gear", "Belt pouch": "gear", "Sword_belt": "belt" };
  const bad = Object.entries(want).filter(([n, w]) => K.kindByName(n) !== w);
  ok("held: a sword, dagger, axe, cup, hammer, spear or handle is a held item for MeshGrip; a dagger sheath, a knife and a belt pouch stay worn (breaks kindheld, heldworn)", bad.length === 0,
    bad.length ? bad.map(([n, w]) => n + " -> " + K.kindByName(n) + " (want " + w + ")").join(", ") : Object.keys(want).length + " names");
  const old = { Dagger: "gear", Axe_1: "gear", Cup: "gear", Hammer: "gear", Sword: null, Knife: "gear", Belt_1: "belt" };
  const badOld = Object.entries(old).filter(([n, w]) => K.kindByName(n, true) !== w);
  ok("held: the rule before the labels still answers as it did (a Dagger rigid gear, a Sword no kind by name), for projects kept before them", badOld.length === 0,
    badOld.length ? badOld.map(([n, w]) => n + " -> " + K.kindByName(n, true) + " (want " + w + ")").join(", ") : Object.keys(old).length + " names"); }

// the fixtures, round a body
function fixtures(BP) {
  const F = new D.BodyField(BP, BT, 0.01 * u, 0.15 * u), L = G.bodyLandmarks(F, u, BP), H = L.H, mA = L.mid(L.armpit), wA = L.half(L.armpit + 0.01 * H);
  // the body's surface, binned by 1 cm in x and y: the front-most and back-most z
  const bin = 0.01 * u, zf = new Map(), zb = new Map(), key = (x, y) => Math.round(x / bin) + "," + Math.round(y / bin);
  for (let i = 0; i < BP.length; i += 3) { const k = key(BP[i], BP[i + 1]); zf.set(k, Math.max(zf.has(k) ? zf.get(k) : -Infinity, BP[i + 2])); zb.set(k, Math.min(zb.has(k) ? zb.get(k) : Infinity, BP[i + 2])); }
  const out = {}, cm = 0.01 * u;
  // a band round the trunk at the waist, 4 cm tall, two walls 6 mm apart, every triangle with its own corners (unwelded)
  { const y0 = L.crotch + 0.45 * (L.armpit - L.crotch), m = L.mid(y0); let rx = 0, rz = 0; for (let i = 0; i < BP.length; i += 3) if (Math.abs(BP[i + 1] - y0) < cm && !(Math.abs(BP[i] - m[0]) > L.half(y0) + 0.5 * cm)) { rx = Math.max(rx, Math.abs(BP[i] - m[0])); rz = Math.max(rz, Math.abs(BP[i + 2] - m[1])); }
    const P = [], T = [], N = 48, pt = (a, y, w) => [m[0] + (rx + cm + w) * Math.cos(a), y, m[1] + (rz + cm + w) * Math.sin(a)];
    const quad = (A, B, C, Dd) => { const b = P.length / 3; P.push(...A, ...B, ...C, ...A, ...C, ...Dd); T.push(b, b + 1, b + 2, b + 3, b + 4, b + 5); };
    for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, a2 = (k + 1) / N * 2 * Math.PI;
      for (const w of [0, 0.6 * cm]) quad(pt(a, y0, w), pt(a2, y0, w), pt(a2, y0 + 4 * cm, w), pt(a, y0 + 4 * cm, w));
      quad(pt(a, y0, 0), pt(a2, y0, 0), pt(a2, y0, 0.6 * cm), pt(a, y0, 0.6 * cm)); quad(pt(a, y0 + 4 * cm, 0), pt(a2, y0 + 4 * cm, 0), pt(a2, y0 + 4 * cm, 0.6 * cm), pt(a, y0 + 4 * cm, 0.6 * cm)); }
    out.belt = { P: new Float32Array(P), T: new Uint32Array(T), want: "belt" }; }
  // boots: a tube round each leg from the floor to 25% of the height, and a sole
  for (const sd of [1, -1]) { const top = L.ly + 0.25 * H, pts = []; let cx = 0, cz = 0, c = 0, r = 0;
    for (let i = 0; i < BP.length; i += 3) if (BP[i + 1] < top && sd * (BP[i] - mA[0]) > 0) { cx += BP[i]; cz += BP[i + 2]; c++; } cx /= c; cz /= c;
    for (let i = 0; i < BP.length; i += 3) if (BP[i + 1] < top && sd * (BP[i] - mA[0]) > 0) r = Math.max(r, Math.hypot(BP[i] - cx, BP[i + 2] - cz));
    for (let y = L.ly; y < top; y += cm) for (let a = 0; a < 24; a++) pts.push(cx + (r + 0.5 * cm) * Math.cos(a / 24 * 2 * Math.PI), y, cz + (r + 0.5 * cm) * Math.sin(a / 24 * 2 * Math.PI));
    out[sd > 0 ? "bootL" : "bootR"] = { P: new Float32Array(pts), want: "footwear" }; }
  // a strap from the right hip at the front, over the left shoulder, down the back to the right hip, 4 cm wide
  { const pts = [], hipY = L.crotch + 0.1 * H, sh = mA[0] + 0.6 * wA, hipX = mA[0] - 0.7 * wA;
    for (const front of [true, false]) for (let t = 0; t <= 1.0001; t += 0.01) { const x = hipX + (sh - hipX) * t, y = hipY + (L.shoulder + 0.02 * H - hipY) * t;
      for (let w = -2 * cm; w <= 2 * cm; w += 0.5 * cm) { const xx = x + w, k = key(xx, y);
        if (zf.has(k)) pts.push(xx, y + 0.006 * u, front ? zf.get(k) + 0.006 * u : zb.get(k) - 0.006 * u); } }
    // and over the top of the shoulder
    for (let w = -2 * cm; w <= 2 * cm; w += 0.5 * cm) { const xx = sh + w; let top = -Infinity; for (let i = 0; i < BP.length; i += 3) if (Math.abs(BP[i] - xx) < 0.5 * cm && BP[i + 1] < L.neck) top = Math.max(top, BP[i + 1]); for (let z = -6 * cm; z <= 6 * cm; z += 0.5 * cm) pts.push(xx, top + 0.006 * u, mA[1] + z); }
    out.strap = { P: new Float32Array(pts), want: "strap" }; }
  // a pelt over the left shoulder: the body's shoulder there pushed 1.5 cm out
  { const pts = []; for (let i = 0; i < BP.length; i += 3) if (BP[i] - mA[0] > 0.2 * wA && BP[i] - mA[0] < 1.3 * wA && BP[i + 1] > L.armpit - 0.06 * H && BP[i + 1] < L.neck) {
      const dx = BP[i] - mA[0], dy = BP[i + 1] - L.armpit, dz = BP[i + 2] - mA[1], l = Math.hypot(dx, dy, dz) || 1; pts.push(BP[i] + 1.5 * cm * dx / l, BP[i + 1] + 1.5 * cm * Math.max(0, dy) / l + 0.5 * cm, BP[i + 2] + 1.5 * cm * dz / l); }
    out.pelt = { P: new Float32Array(pts), want: "pelt" }; }
  // a knife at the right hip: 3 x 20 x 2 cm, outside the body
  { const y = L.crotch + 0.02 * H, x = mA[0] - L.half(y) - 2 * cm, pts = []; for (let a = 0; a <= 3; a++) for (let b = 0; b <= 20; b++) for (let c = 0; c <= 2; c++) pts.push(x - a * 0.01 * u, y + b * cm - 10 * cm, mA[1] + c * cm);
    out.knife = { P: new Float32Array(pts), want: "gear" }; }
  // an apron: a front panel from the waist to the knee, 30 cm wide
  { const pts = [], y1 = L.crotch + 0.15 * H, y0 = L.ly + 0.3 * H; for (let y = y0; y <= y1; y += cm) for (let x = -15 * cm; x <= 15 * cm; x += cm) { const k = key(mA[0] + x, y); pts.push(mA[0] + x, y, (zf.has(k) ? zf.get(k) : mA[1] + 12 * cm) + 2 * cm); }
    out.apron = { P: new Float32Array(pts), want: "soft" }; }
  return { L, out, BP };
}

// 2. unnamed pieces guessed on a man and on a child
const child = new Float32Array(BP0); { let ly = Infinity, cx = 0, cz = 0; for (let i = 0; i < child.length; i += 3) { ly = Math.min(ly, child[i + 1]); cx += child[i]; cz += child[i + 2]; } cx /= child.length / 3; cz /= child.length / 3;
  for (let i = 0; i < child.length; i += 3) { child[i] = cx + (child[i] - cx) * 0.55; child[i + 1] = ly + (child[i + 1] - ly) * 0.7; child[i + 2] = cz + (child[i + 2] - cz) * 0.55; } }
let manFx = null;
for (const [who, BP] of [["man", BP0], ["child", child]]) {
  let f, err = null; try { f = fixtures(BP); } catch (e) { err = e.message; }
  if (!f) { ok("guess: the " + who + "'s fixtures build", false, err); continue; } if (who === "man") manFx = f;
  const res = Object.entries(f.out).map(([n, q]) => { const g = K.guessKind(q.P, f.L, f.BP, u); return [n, g.kind, q.want, g.why]; }), bad = res.filter(r => r[1] !== r[2]);
  ok("guess: unnamed pieces on the " + who + " are guessed right (belt, boots, strap, pelt, knife, apron; break kindguess)", bad.length === 0,
    bad.length ? bad.map(r => r[0] + " -> " + r[1] + " (want " + r[2] + "; " + r[3] + ")").join(", ") : res.map(r => r[0] + " " + r[1]).join(", "));
}

// 3. an unwelded two-wall belt (every triangle with its own corners) is one part
if (manFx) { const b = manFx.out.belt, r = K.pieceParts(b.P, b.T, 0.0005 * u);
  ok("parts: an unwelded two-wall belt is one part (break partweld gives many)", r.parts.length === 1, r.parts.length + " part(s), " + (b.P.length / 3) + " points welded to " + r.welded); }
// and two boots in one piece are two parts
if (manFx) { const a = manFx.out.bootL.P, b = manFx.out.bootR.P, P = new Float32Array(a.length + b.length); P.set(a); P.set(b, a.length);
  // a strip of triangles up each tube's points (24 round, consecutive rings)
  const T = []; const ring = (o, n) => { for (let i = 0; i + 24 < n; i++) { const j = (i % 24 === 23) ? i - 23 : i + 1; T.push(o + i, o + j, o + i + 24); } };
  ring(0, a.length / 3); ring(a.length / 3, b.length / 3);
  const r = K.pieceParts(P, new Uint32Array(T), 0.0005 * u);
  ok("parts: two boots in one piece are two parts", r.parts.length === 2, r.parts.length + " part(s)"); }

console.log("time " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
console.log(fail ? fail + " kind check(s) FAILED" + (BREAK ? " (BREAK=" + BREAK + ")" : "") : "all " + pass + " kind checks pass" + (BREAK ? " (BREAK=" + BREAK + ")" : ""));
process.exit(fail ? 1 : 0);
