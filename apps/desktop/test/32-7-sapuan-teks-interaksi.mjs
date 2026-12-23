/**
 * Fase 32.7: tangkapan layar layar utama + pane Settings, terang+gelap, 1280 (Settings juga 720/1920), tanpa teks terpotong / scroll horizontal.
 * Electron nyata, data SEMENTARA (WORKS_DATA_DIR sementara), port debug acak. Tidak menyentuh %APPDATA%\Works.
 *   node test/32-7-sapuan-teks-interaksi.mjs <direktori-keluaran> <awalan: before|after|layar>
 * awalan "layar" = Chat, Inbox, Tasks, Knowledge, Skills & tools, Settings Remote; "before"/"after" = pane Settings untuk perbandingan font.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "32-7");
const prefix = process.argv[3] ?? "after";
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-327-"));
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const failures = [];
const lines = [];
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
// Teks terpotong: elemen berteks dengan overflow tersembunyi yang isinya lebih lebar dari kotaknya dan tanpa ellipsis yang disengaja (truncate).
const CLIPPED = `(() => [...document.querySelectorAll("body *")].filter((e) => { const s = getComputedStyle(e); return e.children.length === 0 && e.textContent.trim() && e.offsetParent && e.clientWidth > 8 && !e.closest(".sr-only, [class*=sr-only], [class*=skip]") && !e.closest("label") && s.textOverflow !== "ellipsis" && (s.overflowX === "hidden" || s.overflowX === "clip") && e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent.trim().slice(0, 40)).slice(0, 8))()`;
const px = (sel) => `(() => { const e = ${sel}; return e ? Math.round(parseFloat(getComputedStyle(e).fontSize) * 100) / 100 : null; })()`;
const SIZES = `({ modal: ${px('document.querySelector("[data-settings-page] h2")')}, pane: ${px('document.querySelector("[data-pane-blurb]")?.previousElementSibling')}, blurb: ${px('document.querySelector("[data-pane-blurb]")')}, grup: ${px('document.querySelector("[data-settings-page] section h2")')}, search: ${px('document.querySelector("[data-settings-page] input")')}, navItem: ${px('document.querySelector("nav[aria-label=\\"Settings panes\\"] a")')}, navGroup: ${px('document.querySelector("nav[aria-label=\\"Settings panes\\"] li.uppercase")')}, navW: ${px('document.querySelector("nav[aria-label=\\"Settings panes\\"]")?.querySelector("a")?.parentElement')}, navBox: (() => { const n = document.querySelector("nav[aria-label=\\"Settings panes\\"]"); const a = n?.querySelector("a"); return n && a ? [Math.round(n.getBoundingClientRect().width), Math.round(a.getBoundingClientRect().height)] : null; })() })`;
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
async function visit(hash, name, theme, width, ready) {
  await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
  await ev(`localStorage.setItem("works.appearance", JSON.stringify({ settingsSize: "fullscreen" }))`);
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && ${ready}`), 25000);
  await sleep(900);
  const tag = `${prefix}-${name}-${theme}-${width}`;
  const sizes = await ev(SIZES);
  const h = await hscroll();
  const c = await ev(CLIPPED);
  lines.push(`${h || c.length ? "GAGAL" : "OK   "} ${tag} hscroll=${h} terpotong=${JSON.stringify(c)} ukuran=${JSON.stringify(sizes)}`);
  if (h || c.length) failures.push(tag);
  await shot(tag);
}

const SETTINGS = { models: "Models & keys", remote: "Remote", approvals: "Approvals & safety", notifications: "Notifications", chat: "Choose how Works answers", appearance: "Appearance" };
const SCREENS = { chat: "#/chat", inbox: "#/inbox", tasks: "#/tasks?tab=scheduled", knowledge: "#/knowledge?tab=memory", skills: "#/skills-tools" };
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  for (const theme of ["light", "dark"]) {
    for (const width of prefix === "layar" ? [1280] : [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      if (prefix === "layar") {
        for (const [name, hash] of Object.entries(SCREENS)) await visit(hash, name, theme, width, "!!document.querySelector('main, [role=main], aside')");
        await visit("#/settings?section=remote", "settings-remote", theme, width, "document.body.innerText.includes('Remote')");
      } else {
        for (const [id, label] of Object.entries(SETTINGS)) await visit(`#/settings?section=${id}`, `settings-${id}`, theme, width, `document.body.innerText.includes(${JSON.stringify(label)})`);
      }
    }
  }
  if (prefix !== "layar") {
    // Sidebar dengan 20+ baris pada jendela rendah (1280 x 480) harus bisa digulir sampai baris terakhir.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 480, deviceScaleFactor: 1, mobile: false });
    await visit("#/settings?section=models", "rendah", "light", 1280, "document.body.innerText.includes('Models')");
    const nav = await ev(`(() => { const n = document.querySelector("[data-settings-pane-scroll]") ?? document.querySelector("nav[aria-label=\\"Settings panes\\"]"); const cs = getComputedStyle(n); return { w: n.scrollWidth > n.clientWidth ? "h" : "ok", overflowY: cs.overflowY, scrolls: n.scrollHeight > n.clientHeight }; })()`);
    lines.push(`${nav.overflowY === "auto" ? "OK   " : "GAGAL"} sidebar-rendah ${JSON.stringify(nav)}`);
    if (nav.overflowY !== "auto") failures.push("sidebar-rendah");
  }
} finally {
  page?.close?.();
  try {
    spawn("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah berhenti */
  }
}
writeFileSync(join(outDir, `hasil-${prefix}.txt`), lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(failures.length ? `GAGAL ${failures.length}` : "semua lulus");
process.exit(failures.length ? 1 : 0);
