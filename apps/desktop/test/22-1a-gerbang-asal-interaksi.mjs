/**
 * Uji interaksi 22.1-a (halaman Memory menampilkan alasan dari source_kind; Settings hanya menautkan ke sana) di Electron nyata lewat CDP, terang+gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <G1A_OUT>/22-1a-<tema>-<lebar>.png
 *
 *   node test/22-1a-gerbang-asal-interaksi.mjs   (butuh `npx vite build` di apps/ui; G1A_ELECTRON_FROM = package.json yang punya node_modules/electron)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-g1a-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const SEED = `
import sqlite3, json, sys
con = sqlite3.connect(sys.argv[1])
for kind, text in (("web", "Prefers invoices as PDF, sent on the 1st"), ("browser", "Works at the Bandung branch"), ("attachment", "Uses the blue project template"), ("outside_file", "Reports are due every Friday")):
    con.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, status) VALUES ('memory', 'success', ?, 'pending')", (json.dumps({"content": text, "kind": "preference", "importance": 4, "reason": "untrusted_source", "source_kind": kind}),))
con.commit()
`;
execFileSync(python, ["-I", "-c", SEED, join(dataDir, "works.db")], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electronFrom = process.env.G1A_ELECTRON_FROM ?? join(desktopDir, "package.json");
const electron = spawn(createRequire(electronFrom)("electron"), [desktopDir], { env, stdio: "ignore" });

const outDir = process.env.G1A_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (theme, w) => writeFileSync(join(outDir, `22-1a-${theme}-${w}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const REASONS = ["this chat read a web page", "this chat used the browser", "this chat looked at an attachment", "this chat read a file outside your work folder"];

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const modal = `document.querySelector("[data-settings-page]")`;
  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    await ev(`[...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")).click()`);
    check(`${theme}: Settings terbuka`, !!(await waitFor(() => ev(`!!${modal}`), 10_000)));
    await ev(`[...${modal}.querySelectorAll("nav a")].find((a) => a.textContent.trim().startsWith("Personal")).click()`);
    const link = `[...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Review 4 in Memory")`;
    check(`${theme}: Settings menautkan 4 usulan ke Memory`, !!(await waitFor(() => ev(`!!${link}`), 10_000)));
    check(`${theme}: usulan memori tidak tampil di Settings`, !(await ev(`${modal}.innerText.includes("Prefers invoices as PDF")`)));
    await ev(`${link}.click()`);
    check(`${theme}: tautan membuka Memory dengan fokus di usulan`, !!(await waitFor(() => ev(`location.hash === "#/memory?section=suggested" && (document.activeElement?.innerText ?? "").includes("Suggested memories")`), 10_000)));
    const text = await ev(`document.querySelector("main").innerText`);
    for (const reason of REASONS) check(`${theme}: alasan "${reason}"`, text.includes(`Not saved automatically: ${reason}. Check that it is really about you.`));
    for (const w of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      check(`${theme} ${w}: tanpa gulir horizontal`, !(await ev(`document.documentElement.scrollWidth > innerWidth`)));
      await shot(theme, w);
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
