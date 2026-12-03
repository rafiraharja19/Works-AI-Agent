/**
 * 25b.12 Pratinjau kode + aktivitas ringkas: ukur piksel app (Electron nyata) vs mockup (tab cpv dan actc), terang+gelap, 720 dan 1280.
 * 25b.21: dialog "Open" (isolasi, Esc, fokus kembali). Data disemai sendiri di .tmp-works-data.
 * Aktivitas ringkas hanya tampil saat giliran berjalan, jadi diukur dari DOM berkelas persis komponen, dipasang di halaman app (CSS bundel asli).
 *   node apps/desktop/test/25b-12-pratinjau-kode-ukur.mjs <direktori-keluaran>   (butuh npm run build -w @works/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";
import { diffMetrics, openMockupBrowser } from "./mockup-ukur.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2]);
const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-12-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = process.env.WORKS_PYTHON ?? "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe";
// Dokumen pratinjau sendiri mencoba jaringan dan mengakses induk, lalu melaporkan hasilnya.
const probe = `<!doctype html><html><head><title>p</title></head><body style="margin:0;font:16px sans-serif"><h1>Hello preview</h1><button>Click</button><script>(async()=>{const r={origin:self.origin};try{await fetch("https://example.com/");r.net="allowed"}catch{r.net="blocked"}try{r.parent=parent.document.title;}catch{r.parent="denied"}parent.postMessage({probe:r},"*")})()</script></body></html>`;
const content = "```html\n" + probe + "\n```";
execFileSync(python, ["-c", `
import sys, os
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
db.reset()
cid = db.insert("conversations", {"title": "Audit · Code preview"})["id"]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Buat halaman"})
a = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": os.environ["SEED"], "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], cid))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir, SEED: content, PYTHONUTF8: "1" } });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const mockup = await openMockupBrowser();
const mockFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const report = {};
const failures = [];
const check = (name, ok, detail) => { console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`); if (!ok) failures.push(name); return { name, ok: Boolean(ok), detail }; };

const HELP = `const n=(v)=>Math.round(parseFloat(v)*10)/10; const S=(e)=>getComputedStyle(e);`;
const CPV = `
  const bs=S(bar), cs=S(cap), btn=bar.querySelector("button"), bt=btn?S(btn):null;
  return { barH:n(bar.getBoundingClientRect().height), barPadL:n(bs.paddingLeft), barPadR:n(bs.paddingRight), barGap:n(bs.columnGap), barFont:n(bs.fontSize), barWeight:bs.fontWeight, barColor:bs.color,
    capFont:n(cs.fontSize), capColor:cs.color, capPadL:n(cs.paddingLeft), capPadT:n(cs.paddingTop), capPadB:n(cs.paddingBottom), capOpacity:cs.opacity,
    btnH:btn?n(btn.getBoundingClientRect().height):0, btnFont:bt?n(bt.fontSize):0, btnRadius:bt?n(bt.borderTopLeftRadius):0, btnColor:bt?bt.color:"",
    ...(()=>{const all=[...bar.querySelectorAll("button")], i=all.findIndex((b)=>/Open/.test(b.textContent)); if(i<1) return {openMissing:true}; const o=all[i], os=S(o), r=o.getBoundingClientRect(); return {openH:n(r.height), openPadL:n(os.paddingLeft), openFont:n(os.fontSize), openWeight:os.fontWeight, openColor:os.color, openGap:n(r.left-all[i-1].getBoundingClientRect().right)};})() };`;
const CPV_MOCK = `(()=>{${HELP} const root=document.querySelector(".cpv"); const bar=root.querySelector(".pbar"), cap=root.querySelector(".cap"); ${CPV}})()`;
const CPV_APP = `(()=>{${HELP} const sec=document.querySelector("[data-code-preview]"); const bar=sec.children[0], cap=sec.querySelector("p"); ${CPV}})()`;

// Baris aktivitas: head (flex), ikon, kode mono, chevron. rowOf = elemen flex baris.
const ACT = `
  const row=rowOf(li), rs=S(row), cd=li.querySelector(codeSel), chev=chevOf(li);
  return { rowH:n(row.getBoundingClientRect().height), rowGap:n(rs.columnGap), rowFont:n(rs.fontSize), rowColor:rs.color,
    codeFont:n(S(cd).fontSize), codeColor:S(cd).color, codeMono:/mono|Consolas|Menlo|Courier/i.test(S(cd).fontFamily), chevW:chev?n(chev.getBoundingClientRect().width):0 };`;
const ACT_MOCK = `(()=>{${HELP} const li=[...document.querySelectorAll(".acl > li")].find((l)=>l.querySelector(".chev")&&l.querySelector("code"))||document.querySelector(".acl > li"); const rowOf=(l)=>l; const codeSel="code"; const chevOf=(l)=>l.querySelector(".chev"); ${ACT}})()`;
const ACT_APP = `(()=>{${HELP}
  const head="flex min-h-[26px] min-w-0 items-center gap-2 rounded-md py-0.5 text-left activity-text text-muted-foreground";
  const code="font-mono text-footnote text-foreground";
  const host=document.createElement("div");
  host.innerHTML='<ul><li><div class="'+head+'"><svg class="icon-sm shrink-0"></svg><span class="'+code+'">$ npm run typecheck</span><svg class="icon-sm shrink-0 chev"></svg></div></li></ul>';
  document.body.appendChild(host);
  const li=host.querySelector("li"); const rowOf=(l)=>l.firstElementChild; const codeSel="span.font-mono"; const chevOf=(l)=>l.querySelector(".chev");
  const r=(()=>{${ACT}})(); host.remove(); return r; })()`;

const waitFor = async (fn, t = 60000) => { const end = Date.now() + t; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* retry */ } await sleep(200); } return null; };

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")));
  const page = await connectPage(port);
  await page.send("Runtime.enable"); await page.send("Page.enable"); await page.send("Log.enable");
  const blocked = [];
  page.on((evt) => { const t = evt.method === "Log.entryAdded" ? evt.params.entry.text : ""; if (/Content Security Policy/i.test(t) && /inline script/i.test(t)) blocked.push(t.slice(0, 220)); });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  const ev = (e) => page.evaluate(e);
  await waitFor(() => ev(`typeof window.works==="object"&&!!window.works.apiBase`));
  const id = await ev(`(async()=>{const r=await fetch(window.works.apiBase+"/api/conversations?limit=100",{headers:{Authorization:"Bearer "+window.works.token}});const b=await r.json();return b.conversations.find(c=>c.title==="Audit · Code preview")?.id})()`);
  for (const theme of ["light", "dark"]) for (const width of [720, 1280]) {
    const tag = `${theme}-${width}`;
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); location.hash=${JSON.stringify("#/chat?c=" + id)}`);
    await page.send("Page.reload");
    if (!(await waitFor(() => ev(`!!document.querySelector("[data-code-preview-button]")`), 20000))) {
      writeFileSync(join(outDir, `gagal-${tag}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
      throw new Error(`tombol Preview tidak muncul (${tag}): ${await ev(`location.hash+" | "+document.body.innerText.slice(0,200)`)}`);
    }
    const opened = await waitFor(async () => {
      if (await ev(`!!document.querySelector("[data-code-preview]")`)) return true;
      await ev(`document.querySelector("[data-code-preview-button]")?.click()`); await sleep(500);
      return ev(`!!document.querySelector("[data-code-preview]")`);
    }, 20000);
    if (!opened) throw new Error(`panel Preview tidak terbuka (${tag})`);
    await sleep(600);
    const app = await ev(CPV_APP), appAct = await ev(ACT_APP);
    writeFileSync(join(outDir, `app-${tag}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    const mk = await mockup.measure({ file: mockFile, hash: `v=cpv&mode=new&w=${width}&theme=${theme}&bare=1`, expr: CPV_MOCK, width, shot: join(outDir, `mockup-cpv-${tag}.png`) });
    const ma = await mockup.measure({ file: mockFile, hash: `v=actc&mode=new&w=${width}&theme=${theme}&bare=1`, expr: ACT_MOCK, width, shot: join(outDir, `mockup-actc-${tag}.png`) });
    const checks = [];
    const OPEN = `document.querySelector('[data-code-preview] button[aria-label="Open"]')`;
    const DLG = `document.querySelector('[role="dialog"]')`;
    const mouse = (type, x, y) => page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    const clickAt = async (expr) => { const [x, y] = await ev(`(()=>{const e=${expr}; e.scrollIntoView({block:"center"}); const r=e.getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]})()`); await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); await sleep(500); };
    const esc = async () => { for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(500); };
    const back = () => ev(`!${DLG} && document.activeElement === ${OPEN}`);
    await ev(`window.__probe=[]; addEventListener("message",(e)=>{ if(e.data&&e.data.probe) window.__probe.push(e.data.probe) })`);
    blocked.length = 0;
    await clickAt(OPEN);
    const d = await ev(`(()=>{const g=${DLG}; if(!g) return null; const f=g.querySelector("iframe"), r=g.getBoundingClientRect(); return { sandbox:f?.getAttribute("sandbox"), csp:!!f?.srcdoc.includes("default-src 'none'"), w:Math.round(r.width), h:Math.round(r.height), fits:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight, focusIn:g.contains(document.activeElement) }})()`);
    checks.push(check(`${tag}: dialog Open — sandbox allow-scripts saja, CSP, muat di layar, fokus di dialog`, d && d.sandbox === "allow-scripts" && d.csp && d.fits && d.focusIn && d.w >= width * 0.8 - 8, d));
    await sleep(1500);
    // Dicatat apa adanya: CSP dokumen app diwarisi iframe srcdoc, jadi skrip pratinjau tidak jalan (sudah begitu di main).
    const probed = await ev(`window.__probe[0] ?? null`);
    checks.push(check(`${tag}: isolasi — bila skrip jalan: origin opak, jaringan diblokir, induk tak terbaca`, !probed || (probed.origin === "null" && probed.net === "blocked" && probed.parent === "denied"), { probe: probed, cspMemblokirSkripInline: blocked[0] ?? null }));
    writeFileSync(join(outDir, `app-${tag}-dialog.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    await esc();
    checks.push(check(`${tag}: Esc menutup, fokus kembali ke Open`, await back()));
    // Keterbatasan yang dicatat: dari dalam iframe, Esc tidak sampai ke app; tombol X menutup.
    await clickAt(OPEN);
    await clickAt(`${DLG}.querySelector("iframe")`);
    const inside = await ev(`document.activeElement?.tagName`);
    await esc();
    const escInside = await ev(`!${DLG}`);
    console.log(`  INFO  ${tag}: Esc saat fokus di dalam pratinjau menutup dialog: ${escInside}`);
    // Tab dari dalam pratinjau harus kembali ke dialog; sesudah itu Esc bekerja lagi.
    let tabbedOut = false;
    for (let i = 0; i < 4 && !tabbedOut; i++) {
      for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      await sleep(250);
      tabbedOut = await ev(`!!${DLG} && ${DLG}.contains(document.activeElement) && document.activeElement.tagName !== "IFRAME"`);
    }
    if (tabbedOut) await esc();
    checks.push(check(`${tag}: Tab keluar dari pratinjau, lalu Esc menutup, fokus kembali`, tabbedOut && (await back()), { tabbedOut }));
    if (await ev(`!!${DLG}`)) await clickAt(`[...${DLG}.querySelectorAll("button")].find((b)=>b.textContent.trim()==="Close")`);
    checks.push(check(`${tag}: setelah fokus di dalam pratinjau, dialog tertutup, fokus kembali`, inside === "IFRAME" && (await back()), { inside, escInside }));
    report[tag] = { checks, cpv: { mockup: mk, app, diffs: diffMetrics(mk, app) }, actc: { mockup: ma, app: appAct, diffs: diffMetrics(ma, appAct) } };
  }
} catch (e) { report.error = String(e.stack).slice(0, 600); }
finally {
  writeFileSync(join(outDir, "ukur.json"), JSON.stringify(report, null, 1));
  for (const [k, v] of Object.entries(report)) console.log(k, v.cpv ? `cpv ${JSON.stringify(v.cpv.diffs)} actc ${JSON.stringify(v.actc.diffs)}` : v);
  mockup.close(); killProcessTree(electron); process.exit(report.error || failures.length ? 1 : 0);
}
