// The suite: the five tools and the pipeline bar that every one of them shows at the top, the same everywhere.
// This file and suite.css are the same, byte for byte, in every tool; their home is MeshTailor, the others copy and pin
// them (tools/sync_shared.py). A tool that goes public changes one word here (live: true).
//   Suite.mount({ tool: "meshposes" })     draws the bar into #bar, after the brand
//   Suite.setDone(["cut", "dress"])        ticks the steps the open file has been through
//   Suite.next("meshgrip")                 the step after a tool that is public now (skipping none that must be done)
//   Suite.mountSend({ make, say, save, follow })   Send to, beside Export: hands the open work to the next tool's page
//       make(): { name, bytes }, the zip Export would save; say(text, ms): the page's toast; save(bytes, name): its own way to
//       save a file; follow: the Export button, whose on and off it takes (without one: Suite.canSend(true or false))
//   Suite.receive(open)                    opens what another tool sent here: open(File), the page's own way to open a file
//   Suite.forget()                         throws away what is waiting to be picked up (Clear everything calls it)
// Sending stays in this browser: the zip waits in the browser's own storage, which pages of one site share, and the other
// tool takes it from there. A page opened from disk shares none, so there the zip is saved, to be dropped on the next tool.
// The bar adds no keys and takes no mouse or touch from the view: plain links and one button, each with its own click.
// Plain script, no build step, works opened from disk.
(function suiteSource(root) {
  "use strict";
  const SITE = "https://khelevaster-ship-it.github.io/";
  const TOOLS = [
    { id: "meshshears", step: "cut", verb: "Cut", name: "MeshShears", url: SITE + "Meshshears/", live: true, what: "Cut a fused model into separate pieces" },
    { id: "meshtailor", step: "dress", verb: "Dress", name: "MeshTailor", url: SITE + "MeshTailor/", live: true, takes: true, what: "Dress a body with the pieces, on a game skeleton" },
    { id: "meshbarber", step: "hair", verb: "Hair", name: "MeshBarber", url: SITE + "MeshBarber/", live: true, optional: true, takes: true, what: "Give the figure hair" },
    { id: "meshgrip", step: "grip", verb: "Grip", name: "MeshGrip", url: SITE + "MeshGrip/", live: true, optional: true, takes: true, what: "Put a prop in a hand and close the fingers on it" },
    { id: "meshposes", step: "pose", verb: "Pose", name: "MeshPoses", url: SITE + "MeshPoses/", live: false, takes: true, what: "Put the whole body into a pose" },
  ];
  // takes: the tool opens a zip with pipeline.json and keeps what it does not know, so Send to may offer it
  const VERSION = 2;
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

  /* ---------- Send to: the open work, handed to the next tool's page ---------- */
  // where a tool's page is beside this one: the same folder on the same site; null when this page is not in its own folder
  // (from disk, or served alone), where pages can't hand each other a file
  function beside(t) {
    const L = root.location, folder = x => x.url.slice(SITE.length); if (!here || !/^https?:$/.test(L.protocol)) return null;
    const at = L.pathname.toLowerCase().lastIndexOf("/" + folder(here).toLowerCase()); return at < 0 ? null : L.origin + L.pathname.slice(0, at + 1) + folder(t);
  }
  const targets = () => TOOLS.slice(TOOLS.indexOf(here) + 1).filter(t => t.live && t.takes);
  function box() { return new Promise((res, rej) => { const q = root.indexedDB.open("mesh-suite", 1); q.onupgradeneeded = () => q.result.createObjectStore("sent"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); q.onblocked = () => rej(new Error("blocked")); }); }
  async function inBox(mode, fn) { const db = await box(); try { return await new Promise((res, rej) => { const t = db.transaction("sent", mode), q = fn(t.objectStore("sent")); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error || new Error("not kept")); }); } finally { db.close(); } }
  let send = null;
  function mountSend(o) {
    const list = targets(); if (!list.length) return null; const after = doc().getElementById("export") || doc().querySelector("#bar .barright .menuwrap");
    const wrap = el("div", "suite-send"), one = list.length === 1, b = el("button", "suite-sendbtn"); b.id = "sendTo"; b.type = "button"; b.disabled = true;
    send = { o, list, wrap, b, one, ready: null, busy: false }; wrap.append(b);
    if (!one) { const m = el("div", "suite-sendlist"); m.id = "sendList"; m.hidden = true; b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-controls", "sendList"); send.menu = m;
      for (const t of list) { const i = el("button", "suite-sendto"); i.type = "button"; i.dataset.to = t.id; i.append(el("b", "", t.name), el("span", "", t.what)); i.addEventListener("click", () => { menu(false); sendTo(t); }); m.append(i); }
      wrap.append(m); doc().addEventListener("click", e => { if (!wrap.contains(e.target)) menu(false); }); }
    b.addEventListener("click", () => { if (send.ready) go(); else if (one) sendTo(list[0]); else menu(send.menu.hidden); });
    after.after(wrap); label();
    if (o.follow) { const set = () => canSend(!o.follow.disabled); new root.MutationObserver(set).observe(o.follow, { attributes: true, attributeFilter: ["disabled"] }); set(); }
    return wrap;
  }
  function menu(on) { if (!send || !send.menu) return; send.menu.hidden = !on; send.b.setAttribute("aria-expanded", String(on)); }
  function label() {
    const r = send.ready, t = r ? r.t : send.one ? send.list[0] : null; send.b.textContent = ""; send.b.append(el("span", "suite-sendverb", r ? "Open" : "Send"), el("span", "suite-sendname", r ? t.name : t ? "to " + t.name : "to"));
    send.b.classList.toggle("ready", !!r); send.b.classList.toggle("many", !send.one && !r); send.b.title = r ? "Your work is waiting there" : t ? t.name + ": " + t.what + ". Your work goes along; nothing is uploaded" : "Go on in the next tool with this work. Nothing is uploaded"; send.b.disabled = send.busy || !(send.can || r);
  }
  function canSend(on) { if (!send) return; if (send.can === !!on) return; send.can = !!on; label(); }
  function go() { const r = send.ready; send.ready = null; label(); return root.open(r.url, "_blank"); }
  // "opened" the next tool, "ready" (the browser wants one more click before it opens a page), "saved" as a file, "failed"
  async function sendTo(t) {
    if (send.busy) return "busy"; send.busy = true; send.ready = null; label(); let out = "failed";
    try {
      const made = await send.o.make(t); if (!made) return out; let url = beside(t);
      if (url) { try { await inBox("readwrite", s => s.put({ name: made.name, bytes: made.bytes, from: here.id }, t.id)); } catch (e) { url = null; } }
      if (!url) { send.o.save(made.bytes, made.name); send.o.say("Saved " + made.name + ". Drop it on " + t.name + " to go on there.", 8000); out = "saved"; }
      else { send.ready = { t, url: url + "#from=" + here.id }; out = go() ? "opened" : "ready"; if (out === "ready") { send.ready = { t, url: url + "#from=" + here.id }; send.o.say("Your work is ready for " + t.name + ". Press Open " + t.name + ".", 8000); } else send.o.say("Sent to " + t.name + ", in its own tab. This work stays here too.", 5000); }
    } catch (e) { send.o.say("It could not be sent: " + ((e && e.message) || e), 7000); } finally { send.busy = false; label(); }
    return out;
  }
  // The page may load itself once more right after its first visit (coi-serviceworker.js), so what was sent is thrown away
  // only when it is open and that is over.
  async function receive(open) {
    const m = /^#from=(\w+)$/.exec(root.location.hash), from = m && TOOLS.find(t => t.id === m[1]); if (!from || !here) return null;
    let got = null; try { got = await inBox("readonly", s => s.get(here.id)); } catch (e) { /* no storage: nothing came */ }
    if (got) await open(new root.File([got.bytes], got.name), from);
    for (let i = 0; i < 20 && root.isSecureContext && !root.crossOriginIsolated && root.navigator.serviceWorker; i++) await new Promise(r => setTimeout(r, 250));
    root.history.replaceState(null, "", root.location.pathname + root.location.search); if (got) await inBox("readwrite", s => s.delete(here.id)).catch(() => {});
    return got && got.name;
  }
  function forget() { return inBox("readwrite", s => s.clear()).catch(() => {}); }

  const api = { VERSION, TOOLS, mount, setDone, next, done: () => [...done], mountSend, canSend, sendTo: id => sendTo(TOOLS.find(t => t.id === id)), receive, forget, targets };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.Suite = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
