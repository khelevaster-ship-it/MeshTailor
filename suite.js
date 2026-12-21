// The suite: the five tools and the pipeline bar that every one of them shows at the top, the same everywhere.
// This file and suite.css are the same, byte for byte, in every tool; their home is MeshTailor, the others copy and pin
// them (tools/sync_shared.py). A tool that goes public changes one word here (live: true).
//   Suite.mount({ tool: "meshposes" })     draws the bar into #bar, after the brand
//   Suite.setDone(["cut", "dress"])        ticks the steps the open file has been through
//   Suite.next("meshgrip")                 the step after a tool that is public now (skipping none that must be done)
// The bar adds no keys and takes no mouse or touch from the view: plain links and one button, each with its own click.
// Plain script, no build step, works opened from disk.
(function suiteSource(root) {
  "use strict";
  const SITE = "https://khelevaster-ship-it.github.io/";
  const TOOLS = [
    { id: "meshshears", step: "cut", verb: "Cut", name: "MeshShears", url: SITE + "Meshshears/", live: true, what: "Cut a fused model into separate pieces" },
    { id: "meshtailor", step: "dress", verb: "Dress", name: "MeshTailor", url: SITE + "MeshTailor/", live: true, what: "Dress a body with the pieces, on a game skeleton" },
    { id: "meshbarber", step: "hair", verb: "Hair", name: "MeshBarber", url: SITE + "MeshBarber/", live: false, optional: true, what: "Give the figure hair" },
    { id: "meshgrip", step: "grip", verb: "Grip", name: "MeshGrip", url: SITE + "MeshGrip/", live: true, optional: true, what: "Put a prop in a hand and close the fingers on it" },
    { id: "meshposes", step: "pose", verb: "Pose", name: "MeshPoses", url: SITE + "MeshPoses/", live: false, what: "Put the whole body into a pose" },
  ];
  const VERSION = 1;
  let nav = null, here = null, done = new Set();
  const doc = () => root.document;
  const el = (tag, cls, text) => { const e = doc().createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  function mount(o) {
    here = TOOLS.find(t => t.id === o.tool) || null;
    const bar = o.bar || doc().getElementById("bar"), brand = bar.querySelector(".brand");
    nav = el("nav", "suite"); nav.id = "suite"; nav.setAttribute("aria-label", "The steps, one tool each");
    const n = TOOLS.indexOf(here) + 1, fold = el("button", "suite-fold", "Step " + n + " of " + TOOLS.length + ": " + (here ? here.verb : "")); fold.type = "button"; fold.setAttribute("aria-expanded", "false"); fold.setAttribute("aria-controls", "suiteSteps");
    const ol = el("ol", "suite-steps"); ol.id = "suiteSteps"; nav.append(fold, ol);
    TOOLS.forEach((t, i) => {
      const li = el("li"), link = t !== here && t.live, a = el(link ? "a" : "span", "suite-step"); a.dataset.step = t.step;
      if (link) { a.href = t.url; a.target = "_blank"; a.rel = "noopener"; }
      if (t === here) a.setAttribute("aria-current", "step"); else if (!t.live) a.classList.add("suite-later");
      a.append(el("b", "suite-n", String(i + 1)), el("span", "suite-verb", t.verb), el("span", "suite-tool", t.name));
      if (t !== here && !t.live) a.append(el("span", "suite-soon", "soon"));
      li.append(a); ol.append(li);
    });
    fold.addEventListener("click", () => open(!nav.classList.contains("open")));
    doc().addEventListener("click", e => { if (!nav.contains(e.target)) open(false); });
    if (brand) brand.after(nav); else bar.prepend(nav);
    setDone([...done]); return nav;
  }
  function open(on) { nav.classList.toggle("open", on); nav.querySelector(".suite-fold").setAttribute("aria-expanded", String(on)); }
  function setDone(steps) {
    done = new Set(steps || []); if (!nav) return;
    TOOLS.forEach((t, i) => {
      const a = nav.querySelector('[data-step="' + t.step + '"]'), on = done.has(t.step) && t !== here; a.classList.toggle("done", on); a.querySelector(".suite-n").textContent = on ? "✓" : String(i + 1);
      a.title = "Step " + (i + 1) + (t.optional ? " (optional)" : "") + ", " + t.name + ": " + t.what + (t === here ? ". You are here" : on ? ". Done on this file" : t.live ? "" : ". Coming soon");
    });
  }
  function next(id) { const i = TOOLS.findIndex(t => t.id === id); return TOOLS.slice(i + 1).find(t => t.live) || null; }
  const api = { VERSION, TOOLS, mount, setDone, next, done: () => [...done] };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.Suite = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
