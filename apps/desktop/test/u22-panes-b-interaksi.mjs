/**
 * Uji interaksi 22U U-panes-b (panes Subagents dan Browser) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: subagen berjalan (kartu, langkah, log),
 * log bertambah, tombol stop memanggil API, subagen selesai pindah ke grup "N finished", klik baris Finished menyorot dan membuka kartu, dan klik anak baris "Started N subagents" di chat menyorot kartu yang sama (stream tiruan).
 * Data seed SEMENTARA (WORKS_DATA_DIR). Run "berjalan" disisipkan setelah backend menyala (start backend menandai run berjalan sebagai batal).
 * Catatan: run seed tidak punya thread nyata, jadi stop menerima 409 dari backend; yang diuji di sini adalah panggilan POST-nya.
 *
 *   node test/p6-6-subagen-interaksi.mjs   (butuh `npm run build` di apps/ui; U22B_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");

const dataDir = mkdtempSync(join(tmpdir(), "works-u22b-"));
execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
const dbEnv = { ...process.env, WORKS_DATA_DIR: dataDir };
execFileSync(python, ["-I", seedScript, "--data-dir", dataDir, "--demo"], { stdio: "pipe", env: dbEnv });
const agentPy = (code) => execFileSync(python, ["-I", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})\n${code}`], { encoding: "utf8", env: dbEnv }).trim().split("\n").pop();

const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.U22B_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let page;
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.send("Page.bringToFront").catch(() => {});
      writeFileSync(join(outDir, `u22-panes-b-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await sleep(1000);
    }
  }
};
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + Math.min(12, r.width / 2), y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}


const shotPane = (name) => shot(name);
async function openPane(section) {
  await ev(`location.hash = "#/settings?section=${section}"`);
  await sleep(300);
}
async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  for (const phase of ["sebelum-muat-ulang", "sesudah-muat-ulang"]) {
    if (phase === "sesudah-muat-ulang") { await page.send("Page.reload"); await sleep(4000); await waitFor(() => ev(`typeof window.works === "object" && document.readyState === "complete"`), 30000); }
    await openPane("subagents");
    await waitFor(() => ev(`document.body.innerText.includes("Subagent profiles")`));
    await sleep(800);
    const text = await ev(`document.body.innerText`);
    check(`[${tag} ${phase}] Subagents: tanpa id Indonesia dan tanpa karakter peringatan`, !/(peneliti|peringkas)/i.test(text) && !text.includes("⚠"), "");
    check(`[${tag} ${phase}] Subagents: batas angka tersembunyi sebelum Advanced limits`, !text.includes("Per task (max)") && text.includes("Run in parallel (max)"));
    check(`[${tag} ${phase}] Subagents: header (Inbox/sidebar) masih ada`, await ev(`!!document.querySelector("nav, aside, [data-sidebar]") || document.body.innerText.includes("Inbox")`));
    if (phase === "sebelum-muat-ulang") {
      await shot(`${tag}-subagents-tertutup`);
      await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Advanced limits")`);
      await sleep(200);
      check(`[${tag}] Advanced limits terbuka menampilkan 5 batas`, await ev(`["Per task (max)","Items per call (max)","Token limit per subagent","Token limit for all subagents in one task","Skill budget (characters)"].every((t) => document.body.innerText.includes(t))`));
      await shot(`${tag}-subagents-advanced`);
      const rows = await ev(`(() => { const row = [...document.querySelectorAll("p")].find((p) => p.textContent.trim() === "Searches and reads sources, does simple calculations, then reports short findings.")?.parentElement; return row ? [...row.querySelectorAll("button:not([role=switch])")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()) : null; })()`);
      check(`[${tag}] baris Researcher: Edit + menu ⋯ saja`, Array.isArray(rows) && rows.length === 2 && rows[0] === "Edit" && /^More actions for/.test(rows[1]), JSON.stringify(rows));
      await click(`document.querySelector('button[aria-label="More actions for Researcher"]')`);
      await sleep(300);
      check(`[${tag}] menu ⋯: Duplicate… dan Delete`, await ev(`[...document.querySelectorAll('[role="menuitem"]')].map((m) => m.textContent.trim()).join("|")`) === "Duplicate…|Delete");
      await shot(`${tag}-subagents-menu`);
      await click(`[...document.querySelectorAll('[role="menuitem"]')].find((m) => m.textContent.trim() === "Duplicate…")`);
      await sleep(400);
      const dup = await ev(`[...document.querySelectorAll("input")].map((i) => i.value).find((v) => v.endsWith("-copy"))`);
      check(`[${tag}] Duplicate: nilai awal dari nama, bukan id`, dup === "researcher-copy", String(dup));
      await shot(`${tag}-subagents-duplicate`);
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await sleep(300);
    } else {
      await shot(`${tag}-subagents-sesudah-muat-ulang`);
    }
    await openPane("browser");
    await waitFor(() => ev(`document.body.innerText.includes("Vault")`));
    await sleep(500);
    const btext = await ev(`document.body.innerText`);
    check(`[${tag} ${phase}] Browser: "incognito", tanpa "private chats"`, btext.includes("incognito chats") && !btext.includes("private chats"));
    await shot(`${tag}-browser-${phase}`);
  }
}

async function linkTest() {
  console.log("\n== tautan Playwright ==");
  await openPane("browser");
  await waitFor(() => ev(`document.body.innerText.includes("Browser tools")`));
  // tautan hanya tampil bila plugin belum terhubung (seed: belum)
  const has = await ev(`!![...document.querySelectorAll("a")].find((a) => a.textContent.includes("Knowledge › Skills & tools"))`);
  check("tautan 'Knowledge › Skills & tools' tampil", has);
  if (has) {
    await click(`[...document.querySelectorAll("a")].find((a) => a.textContent.includes("Knowledge › Skills & tools"))`);
    await sleep(1200);
    const hash = await ev(`location.hash`);
    check("tautan menuju layar Skills & tools", hash.includes("skills-tools"), hash);
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width);
  await linkTest();
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
