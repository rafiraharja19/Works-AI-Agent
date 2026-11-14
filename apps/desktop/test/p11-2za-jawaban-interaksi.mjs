/**
 * Uji 11.2za: kartu izin "Run code" tanpa penyedia/kunci -> Allow once -> teks sebab `provider_unconfigured`, tanpa ulang otomatis.
 * Mencatat jumlah POST /api/chat/ask-user-response (harus 1) dan foto terang + gelap. Data seed SEMENTARA (WORKS_DATA_DIR); tanpa kunci API.
 *
 *   P112ZA_OUT=<folder foto> node test/p11-2za-jawaban-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112za-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.P112ZA_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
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
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const EXPECT = "Works isn't connected to an AI provider. Finish setup in Settings, then Retry.";

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.reload())`);
    await sleep(2500);
    await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
    const opened = await waitFor(() => ev(`(() => { const el = [...document.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent.trim() === "I9 · repro crash"); if (!el) return false; el.click(); return true; })()`), 30_000);
    check(`${theme}: percakapan kartu dibuka`, !!opened);
    const card = await waitFor(() => ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Allow once"))`), 20_000);
    check(`${theme}: kartu Run code ada`, !!card);
    await ev(`(() => { window.__n = 0; const f = window.fetch; window.fetch = (...a) => { if (String(a[0]).includes("ask-user-response") && (a[1]?.method ?? "GET") === "POST") window.__n++; return f(...a); }; })()`);
    await shot(`${theme}-1-sebelum-klik`);
    await ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Allow once")).click()`);
    const seen = await waitFor(() => ev(`[...document.querySelectorAll("[role=alert]")].some((a) => a.textContent.includes(${JSON.stringify(EXPECT)}))`), 20_000);
    check(`${theme}: teks provider_unconfigured muncul`, !!seen);
    await sleep(500);
    await shot(`${theme}-2-teks-sebab`);
    await sleep(11_000); // jendela lebih lama dari 3 x 3 s: bila masih mengulang, hitungan naik
    const n = await ev("window.__n");
    check(`${theme}: tepat 1 request (tanpa ulang otomatis)`, n === 1, `request=${n}`);
    const retry = await ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Retry")`);
    check(`${theme}: tombol Retry ada`, retry === true);
    const text = await ev(`[...document.querySelectorAll("[role=alert]")].map((a) => a.textContent).join(" | ")`);
    console.log(`  teks: ${text}`);
    await shot(`${theme}-3-setelah-11s`);
  }
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  try {
    await page?.evaluate("window.works.desktop.quit()");
  } catch {
    /* halaman mati */
  }
  await Promise.race([new Promise((r) => electron.once("exit", r)), sleep(15_000)]);
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah mati */
  }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
