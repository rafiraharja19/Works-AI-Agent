/**
 * 25.2 (audit M1): server lokal yang dinyalakan tombol "Start Ollama" tetap hidup sesudah Quit Works. Electron nyata + Ollama NYATA.
 *   1. Ollama berhenti -> sheet Add provider -> probe gagal -> klik "Start Ollama" -> langkah 3 (server hidup).
 *   2. Quit Works (`window.works.desktop.quit()` = menu Quit; backend dimatikan `taskkill /PID <backend> /T /F`).
 *   3. Backend Works tidak menjawab lagi, Electron keluar, tetapi 127.0.0.1:11434 masih menjawab dan ollama.exe serve masih berjalan.
 * Data SEMENTARA (WORKS_DATA_DIR sementara), port debug acak. Tidak menyentuh %APPDATA%\Works. Ollama yang dinyalakan tes ini dimatikan di akhir.
 *   node test/25-2-quit-server-bertahan.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "25-2-quit");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-252q-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const answers = async (url) => {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
};
const ollamaServe = () => {
  try {
    const out = execFileSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_Process -Filter \"Name='ollama.exe'\" | Select-Object -ExpandProperty CommandLine) -join \"`n\""], { encoding: "utf8" });
    return out.split("\n").map((l) => l.trim()).filter((l) => /\bserve\b/.test(l));
  } catch {
    return [];
  }
};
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
const stopOllama = () => {
  try {
    execFileSync("taskkill", ["/F", "/T", "/IM", "ollama.exe"], { stdio: "ignore" });
  } catch {
    /* tidak berjalan */
  }
};

if ((await answers("http://127.0.0.1:11434/")) || ollamaServe().length) {
  console.error("Ollama sudah berjalan sebelum tes: hentikan dulu agar tes tidak mematikan proses milik pemilik.");
  process.exit(2);
}

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let electronExit = null;
electron.once("exit", (code) => (electronExit = code ?? "signal"));
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (name, ok, detail) => {
  report[name] = detail ?? ok;
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function click(sel) {
  const at = await ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!at) throw new Error(`tidak ada elemen: ${sel}`);
  await mouse("mouseMoved", at.x, at.y, 0);
  await mouse("mousePressed", at.x, at.y);
  await mouse("mouseReleased", at.x, at.y, 0);
  await sleep(150);
}
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const dlg = `document.querySelector('[data-sheet=provider]')`;
const dlgBtn = (label) => `[...(${dlg} ?? document).querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  const apiBase = await ev(`window.works.apiBase`);
  check("backend-menjawab-sebelum-quit", await answers(`${apiBase}/health`));

  await ev(`location.hash = "#/settings?section=models"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!(${byText("button", "Add provider")})`), 30000);
  await click(byText("button", "Add provider"));
  await waitFor(() => ev(`!!${dlg}?.querySelector("[role=radio]")`));
  await click(`[...${dlg}.querySelectorAll("[role=radio]")].find((e) => e.textContent.trim().startsWith("Ollama"))`);
  await click(dlgBtn("Continue"));
  await waitFor(() => ev(`!!${dlg}?.querySelector("#provider-address")`));
  if (await ev(`!!${dlgBtn("Continue")}`)) await click(dlgBtn("Continue")); // bila sudah "Checking…", pemeriksaan jalan sendiri
  check("sheet-galat-nothing-answering", !!(await waitFor(() => ev(`${dlg}?.textContent.includes("Nothing is answering")`), 20000)));
  await waitFor(() => ev(`!!${dlgBtn("Start Ollama")}`), 10000); // tombol muncul sesudah teks galat
  await click(dlgBtn("Start Ollama"));
  check("sheet-langkah3-setelah-start", !!(await waitFor(() => ev(`${dlg}?.querySelector("header")?.textContent.includes("Step 3 of 3")`), 60000)));
  check("ollama-hidup-sebelum-quit", await answers("http://127.0.0.1:11434/"));
  const before = ollamaServe();
  check("tepat-satu-ollama-serve-sebelum-quit", before.length === 1, before.length); // hanya jumlah: path pasang pemilik tidak masuk repo

  // Quit Works persis seperti menu Quit: will-quit -> backend.stop() -> taskkill /PID <backend> /T /F
  ev(`window.works.desktop.quit()`).catch(() => {}); // halaman hilang saat Electron keluar
  const exited = await waitFor(() => electronExit !== null, 30000);
  check("electron-keluar", !!exited, electronExit);
  check("backend-works-mati-sesudah-quit", !(await answers(`${apiBase}/health`)));
  await sleep(3000);
  check("ollama-masih-menjawab-sesudah-quit", await answers("http://127.0.0.1:11434/"));
  const after = ollamaServe();
  check("ollama-serve-masih-berjalan-sesudah-quit", after.length === 1, after.length);
} catch (e) {
  failures.push(`galat skrip: ${e?.stack ?? e}`);
  failures.push(`isi sheet: ${await ev(`${dlg}?.textContent?.slice(0, 400) ?? document.body.textContent.slice(0, 300)`).catch(() => "?")}`);
} finally {
  writeFileSync(join(outDir, "hasil-25-2-quit.json"), JSON.stringify({ failures, report }, null, 2));
  if (electronExit === null) electron.kill();
  stopOllama();
  console.log(failures.length ? `GAGAL (${failures.length}):\n${failures.join("\n")}` : "SEMUA LULUS");
  process.exit(failures.length ? 1 : 0);
}
