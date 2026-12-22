// Send to (suite.js; Chromium): the open work goes to the next tool's page through the browser's own storage, and is there
// though that page loads itself once more; where pages can't share (from disk, or storage refused) the zip is saved and the
// tool to drop it on is named; a browser that won't open a page by itself gets a button for it; a tool that can't take it is
// not offered.   node test/send_page_checks.js   BREAK=<name>: each must fail.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http"), { chromium } = require("playwright");
const DIR = path.join(__dirname, ".."), B = process.env.BREAK || "";
const BREAKS = {
  sendlost: ["if (got) await open(new root.File([got.bytes], got.name), from);", "if (got) await inBox(\"readwrite\", s => s.delete(here.id)); if (got) await open(new root.File([got.bytes], got.name), from);"],   // thrown away before the page has settled
  sendstays: ["if (got) await inBox(\"readwrite\", s => s.delete(here.id)).catch(() => {});", ""],   // left lying in the browser
  sendanyone: ["t.live && t.takes", "t.live"],                                              // a tool that can't open it is offered
  senddisk: ["if (!here || !/^https?:$/.test(L.protocol)) return null;", ""],               // from disk it opens a page that gets nothing
  sendrefused: ["catch (e) { url = null; }", "catch (e) { }"],                             // storage refused, and nothing said
  sendblocked: ["if (out === \"ready\") {", "if (false) {"],                               // the page did not open, and nothing said
  sendalways: ["send.b.disabled = send.busy || !(send.can || r);", "send.b.disabled = false;"],   // there with nothing to send
};
module.exports = { BREAKS }; if (require.main !== module) return;
let pass = 0, fails = 0; function check(name, ok, info) { if (ok) pass++; else fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); }
// a page with the bar and an Export button, as each tool has them; ?settle: it loads itself once more a moment after its first visit
const PAGE = tool => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="suite.css"><header id="bar"><div class="brand"></div><div class="barright"><button id="export" disabled>Export</button></div></header><script src="suite.js"></script><script>
if (localStorage.settle && !sessionStorage.once) { sessionStorage.once = 1; setTimeout(() => location.reload(), 150); }
window.said = []; window.saved = []; window.got = null; Suite.mount({ tool: "${tool}" });
Suite.mountSend({ make: async t => ({ name: "work.zip", bytes: new Uint8Array(300000).fill(7) }), say: s => said.push(s), save: (b, n) => saved.push([n, b.length]), follow: document.getElementById("export") });
Suite.receive(async (f, from) => { await new Promise(r => setTimeout(r, localStorage.settle && sessionStorage.once === "1" ? 60 : 0)); const b = new Uint8Array(await f.arrayBuffer()); window.got = [f.name, b.length, b[299999], from.id]; });
</script>`;
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "send-")); let suite = fs.readFileSync(path.join(DIR, "suite.js"), "utf8"); if (B) { const br = BREAKS[B]; if (!br || !suite.includes(br[0])) throw new Error("BREAK " + B + " no longer matches"); suite = suite.replace(br[0], () => br[1]); }
  const S = require("../suite.js"), folder = t => t.url.split("/").slice(-2)[0]; for (const t of S.TOOLS) { const d = path.join(tmp, folder(t)); fs.mkdirSync(d); fs.writeFileSync(path.join(d, "index.html"), PAGE(t.id)); fs.writeFileSync(path.join(d, "suite.js"), suite); for (const f of ["style.css", "suite.css"]) fs.copyFileSync(path.join(DIR, f), path.join(d, f)); }
  const server = http.createServer((q, a) => fs.readFile(path.join(tmp, q.url.split(/[?#]/)[0].replace(/\/$/, "/index.html")), (e, b) => { a.writeHead(e ? 404 : 200, { "content-type": /css$/.test(q.url) ? "text/css" : /js$/.test(q.url) ? "text/javascript" : "text/html" }); a.end(e ? "" : b); })); await new Promise(r => server.listen(0, r)); const site = "http://localhost:" + server.address().port + "/";
  const browser = await chromium.launch();
  try {
    const me = S.TOOLS[1], open = async (ctx, url) => { const p = await ctx.newPage(); await p.goto(url); return p; }, on = p => p.evaluate(() => { document.getElementById("export").disabled = false; }), press = async (p, to) => { await p.click("#sendTo"); if (await p.isVisible("#sendList").catch(() => false)) await p.click(`[data-to="${to}"]`); };
    { const ctx = await browser.newContext(), p = await open(ctx, site + folder(me) + "/");
      check("there is nothing to send until there is something to export", await p.isDisabled("#sendTo")); await on(p); await p.waitForTimeout(50); check("... and then there is", await p.isEnabled("#sendTo"));
      const offered = await p.evaluate(() => Suite.targets().map(t => t.id)), right = S.TOOLS.slice(2).filter(t => t.live && t.takes).map(t => t.id); check("only the later tools that are public and can open the work are offered", offered.join() === right.join() && right.length > 0, offered.join());
      await p.evaluate(() => { localStorage.settle = 1; }); const to = "meshgrip", ev = ctx.waitForEvent("page"); await press(p, to); const q = await ev; await q.waitForTimeout(1500); await q.waitForFunction(() => window.got, null, { timeout: 5000 }).catch(() => {});
      const got = await q.evaluate(() => window.got); check("the next tool opens with the work in it, whole, though its page loaded itself once more", !!got && got.join() === "work.zip,300000,7," + me.id, String(got));
      await q.waitForFunction(() => !location.hash, null, { timeout: 9000 }).catch(() => {}); await q.waitForTimeout(200);
      check("once it is open it is not kept waiting any longer, and a reload doesn't open it again", await q.evaluate(() => !location.hash) && await q.evaluate(() => new Promise(r => { const k = indexedDB.open("mesh-suite", 1); k.onsuccess = () => { const a = k.result.transaction("sent").objectStore("sent").getAllKeys(); a.onsuccess = () => r(a.result.length); }; })) === 0);
      check("the work it left is told where it went, and stays", /Sent to MeshGrip/.test((await p.evaluate(() => window.said)).join())); await ctx.close(); }
    { const ctx = await browser.newContext(), p = await open(ctx, site + folder(me) + "/"); await on(p); await p.evaluate(() => { window.open = () => null; }); await press(p, "meshgrip"); await p.waitForTimeout(400);
      const b = (await p.textContent("#sendTo")).replace(/\s+/g, " "), said = (await p.evaluate(() => window.said)).join(" "); check("a browser that opens no page by itself: the button becomes Open MeshGrip, and says so", /Open ?MeshGrip/.test(b) && /Press Open MeshGrip/.test(said), b + " | " + said);
      await p.evaluate(() => { delete window.open; window.open = Window.prototype.open || window.open; }); await ctx.close(); }
    { const ctx = await browser.newContext(); await ctx.addInitScript(() => { Object.defineProperty(window, "indexedDB", { value: { open() { throw new Error("refused"); } } }); }); const p = await open(ctx, site + folder(me) + "/"); await on(p); await press(p, "meshgrip"); await p.waitForTimeout(400);
      const r = await p.evaluate(() => [window.saved.join(), window.said.join(" ")]); check("a browser that keeps nothing: the zip is saved and the tool to drop it on is named", r[0] === "work.zip,300000" && /Drop it on MeshGrip/.test(r[1]) && ctx.pages().length === 1, r.join(" | ")); await ctx.close(); }
    { const ctx = await browser.newContext(), p = await open(ctx, "file://" + path.join(tmp, folder(me), "index.html")); await on(p); await press(p, "meshgrip"); await p.waitForTimeout(400);
      const r = await p.evaluate(() => [window.saved.join(), window.said.join(" ")]); check("opened from disk: the zip is saved and the tool to drop it on is named", r[0] === "work.zip,300000" && /Drop it on MeshGrip/.test(r[1]) && ctx.pages().length === 1, r.join(" | ")); await ctx.close(); }
  } finally { await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(pass + " pass, " + fails + " fail"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
