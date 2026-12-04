// The labels the three tools share (MeshShears names a piece, MeshTailor fits it, MeshGrip puts it in a hand). This file
// is the same, byte for byte, in all three; its home is MeshTailor, and the other two copy it and pin it.
//   worn:   what MeshTailor fits onto a body (a garment pattern or an accessory kind)
//   held:   what MeshGrip puts in a hand, each with its grip
//   handle: the part of a held item the hand closes on (painted as its own label, kept joined to the item)
(function labelsSource(root) {
  "use strict";
  const worn = [
    ["Tunic", "garment"], ["Shirt", "garment"], ["Dress", "garment"], ["Robe", "garment"], ["Gown", "garment"], ["Smock", "garment"], ["Tabard", "garment"], ["Blouse", "garment"], ["Toga", "garment, one shoulder"],
    ["Pants", "garment, no pattern yet"], ["Trousers", "garment, no pattern yet"], ["Skirt", "garment, no pattern yet"],
    ["Belt", "belt"], ["Sash", "belt"], ["Girdle", "belt"],
    ["Footwear", "boots, shoes"], ["Boots", "boots, shoes"], ["Shoes", "boots, shoes"], ["Sandals", "boots, shoes"], ["Leg wraps", "boots, shoes"],
    ["Strap", "strap"], ["Baldric", "strap"], ["Pelt", "pelt, cape"], ["Cape", "pelt, cape"], ["Mantle", "pelt, cape"], ["Cloak", "pelt, cape"],
    ["Knife", "rigid gear"], ["Sheath", "rigid gear"], ["Pouch", "rigid gear"], ["Bag", "rigid gear"], ["Buckle", "rigid gear"], ["Beads", "rigid gear"],
  ];
  // held items and their grips (MeshGrip's grip table names the grips)
  const held = [
    ["Sword", "sword"], ["Dagger", "dagger"], ["Axe", "sword"], ["Mace", "sword"], ["Hammer", "sword"], ["Mallet", "sword"], ["Club", "sword"], ["Spear", "staff"], ["Staff", "staff"], ["Hoe", "staff"],
    ["Pistol", "pistol"], ["Shield", "shield"], ["Cup", "wrap"], ["Torch", "wrap"], ["Bottle", "wrap"],
  ];
  const handle = { name: "Handle", words: ["handle", "hilt", "grip", "haft"] };
  // a name with one of these words is worn even when it also names a held item ("Dagger sheath" goes on the belt)
  const WORN_WORDS = /sheath|scabbard|hanger|holster|belt|pouch/i;
  const words = s => String(s || "").replace(/[_\-.]+/g, " ");
  const heldRe = new RegExp("\\b(" + held.map(h => h[0].toLowerCase()).join("|") + ")(e?s)?\\b", "i");
  const handleRe = new RegExp("\\b(" + handle.words.join("|") + ")\\b", "i");
  // the held item a name says, or null: [label, grip]
  function heldByName(name) {
    const s = words(name); if (WORN_WORDS.test(s) || handleRe.test(s)) return null;
    const m = heldRe.exec(s); return m ? held.find(h => h[0].toLowerCase() === m[1].toLowerCase()) : null;
  }
  // is this the handle of a held item?
  function isHandle(name) { const s = words(name); return handleRe.test(s) && !WORN_WORDS.test(s); }
  const L = { worn, held, handle, WORN_WORDS, heldByName, isHandle };
  L.source = "(" + labelsSource.toString() + ")(self);";   // (for a worker: MeshTailor's fitting runs there too)
  if (typeof module !== "undefined" && module.exports) module.exports = L;
  if (root) root.MeshLabels = L;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
