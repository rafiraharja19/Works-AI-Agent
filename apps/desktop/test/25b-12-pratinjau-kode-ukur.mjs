/**
 * 25b.12 Pratinjau kode + aktivitas ringkas: ukur piksel app (Electron nyata) vs mockup (tab cpv dan actc), terang+gelap, 720 dan 1280.
 * Aktivitas ringkas hanya tampil saat giliran berjalan, jadi diukur dari DOM berkelas persis komponen, dipasang di halaman app (CSS bundel asli).
 *   node apps/desktop/test/25b-12-pratinjau-kode-ukur.mjs <direktori-keluaran> <folder-data-berisi-seed>   (butuh npm run build -w @works/ui)
 */
import { spawn } from "node:child_process";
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
const dataDir = resolve(process.argv[3]);
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = process.env.WORKS_PYTHON ?? "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe";
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const mockup = await openMockupBrowser();
const mockFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const report = {};

const HELP = `const n=(v)=>Math.round(parseFloat(v)*10)/10; const S=(e)=>getComputedStyle(e);`;
const CPV = `
  const bs=S(bar), cs=S(cap), btn=bar.querySelector("button"), bt=btn?S(btn):null;
  return { barH:n(bar.getBoundingClientRect().height), barPadL:n(bs.paddingLeft), barPadR:n(bs.paddingRight), barGap:n(bs.columnGap), barFont:n(bs.fontSize), barWeight:bs.fontWeight, barColor:bs.color,
    capFont:n(cs.fontSize), capColor:cs.color, capPadL:n(cs.paddingLeft), capPadT:n(cs.paddingTop), capPadB:n(cs.paddingBottom), capOpacity:cs.opacity,
    btnH:btn?n(btn.getBoundingClientRect().height):0, btnFont:bt?n(bt.fontSize):0, btnRadius:bt?n(bt.borderTopLeftRadius):0, btnColor:bt?bt.color:"" };`;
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
  await page.send("Runtime.enable"); await page.send("Page.enable");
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
    report[tag] = { cpv: { mockup: mk, app, diffs: diffMetrics(mk, app) }, actc: { mockup: ma, app: appAct, diffs: diffMetrics(ma, appAct) } };
  }
} catch (e) { report.error = String(e.stack).slice(0, 600); }
finally {
  writeFileSync(join(outDir, "ukur.json"), JSON.stringify(report, null, 1));
  for (const [k, v] of Object.entries(report)) console.log(k, v.cpv ? `cpv ${JSON.stringify(v.cpv.diffs)} actc ${JSON.stringify(v.actc.diffs)}` : v);
  mockup.close(); killProcessTree(electron); process.exit(0);
}
