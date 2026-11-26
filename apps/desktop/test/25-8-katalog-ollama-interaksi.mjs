/**
 * 25.8 UI katalog accordion dan progress bar: uji interaksi Electron nyata + Ollama nyata.
 * - Light & dark (verifikasi data-theme dan backgroundColor benar-benar berubah)
 * - Lebar 720, 1280, 1920 (0 horizontal scroll)
 * - Keadaan Ollama mati -> Start Ollama -> katalog aktif -> accordion spesifikasi -> Cloud group -> ConfirmDialog -> unduh model kecil (nomic-embed-text:v1.5) -> Sheet langkah 3 Ollama.
 * Data SEMENTARA (WORKS_DATA_DIR sementara), NO_PROXY=127.0.0.1,localhost. Tidak menyentuh %APPDATA%\Works.
 *   node apps/desktop/test/25-8-katalog-ollama-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25-8");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-258-"));
const port = 19000 + Math.floor(Math.random() * 900);
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const ollamaAlive = () =>
  new Promise((resolve) => {
    const s = connect({ host: "127.0.0.1", port: 11434, timeout: 500 }, () => (s.destroy(), resolve(true)));
    s.on("error", () => resolve(false));
    s.on("timeout", () => (s.destroy(), resolve(false)));
  });

const startedByTest = !(await ollamaAlive());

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

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = { checks: {}, widths: {}, themes: {} };
const failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = detail ?? ok;
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (n) =>
  writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

const mouse = (type, x, y, buttons = 1) =>
  page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) =>
  ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}

const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body ? JSON.stringify(JSON.stringify(body)) : "undefined"} }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);

async function setViewport(width, height) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(250);
}

async function setTheme(theme) {
  await ev(`window.works.desktop.setTheme(${JSON.stringify(theme)})`);
  await ev(`document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)})`);
  await sleep(300);
  return ev(`({ theme: document.documentElement.getAttribute("data-theme"), bg: getComputedStyle(document.body).backgroundColor })`);
}

try {
  const target = await waitFor(async () => {
    const list = await listTargets(port);
    return list.find((t) => t.type === "page" && t.url.includes("app://works"));
  }, 45000);
  if (!target) throw new Error("Halaman Electron tidak ditemukan");
  page = await connectPage(port);
  await page.send("Page.enable");
  await page.send("Runtime.enable");

  await waitFor(() => ev(`Boolean(window.works?.apiBase && window.works?.token)`), 20000);
  // Pastikan provider Ollama terdaftar di DB sementara agar kartu "Get Ollama models" tampil
  const addRes = await api("PUT", "/api/providers/ollama", {
    kind: "openai_compat",
    name: "Ollama",
    base_url: "http://localhost:11434/v1",
    api_key_ref: null,
    enabled: true,
    daily_request_limit: null,
  });
  check("seed-ollama-provider", addRes.status === 200, addRes.status);

  await ev(`location.hash = "#/settings?section=models"`);
  await waitFor(() => ev(`!!document.getElementById("ollama-catalog-card")`), 20000);
  await setViewport(1280, 800);

  // 1. Verifikasi tema terang dan gelap benar-benar berubah
  const lightInfo = await setTheme("light");
  const darkInfo = await setTheme("dark");
  report.themes = { light: lightInfo, dark: darkInfo };
  check("tema-terang-gelap-berubah", lightInfo.theme === "light" && darkInfo.theme === "dark" && lightInfo.bg !== darkInfo.bg, report.themes);

  // 2. Keadaan Ollama mati (bila memang belum berjalan) -> Start Ollama
  await setTheme("light");
  if (startedByTest) {
    const offWarn = await waitFor(() => ev(`document.getElementById("ollama-catalog-card")?.textContent.includes("Ollama is not running")`), 10000);
    check("ollama-mati-callout", Boolean(offWarn));
    const startBtnReady = await waitFor(
      () => ev(`[...document.getElementById("ollama-catalog-card").querySelectorAll("button")].some((b) => b.textContent.trim() === "Start Ollama")`),
      10000,
    );
    check("tombol-start-ollama-muncul", Boolean(startBtnReady));
    await ev(`document.getElementById("ollama-catalog-card")?.scrollIntoView({ block: "start" })`);
    await sleep(250);
    await shot("01-ollama-mati-light-1280");
    const clickedStart = await click(`[...document.getElementById("ollama-catalog-card").querySelectorAll("button")].find((b) => b.textContent.trim() === "Start Ollama")`);
    check("klik-start-ollama", clickedStart);
    const alive = await waitFor(() => ollamaAlive(), 25000);
    check("ollama-hidup-setelah-start", Boolean(alive));
    await waitFor(() => ev(`!document.getElementById("ollama-catalog-card")?.textContent.includes("Ollama is not running")`), 15000);
  }

  // 3. Accordion grup & spesifikasi model
  const cardSel = `document.getElementById("ollama-catalog-card")`;
  await ev(`${cardSel}?.scrollIntoView({ block: "start" })`);
  await sleep(250);
  const codingRow = await waitFor(() => ev(`[...${cardSel}.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.includes("qwen2.5-coder:7b")) ? true : false`), 10000);
  check("accordion-coding-tampil", Boolean(codingRow));
  await click(`[...${cardSel}.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.includes("qwen2.5-coder:7b"))`);
  const specVisible = await waitFor(() => ev(`${cardSel}.textContent.includes("Q4_K_M") && ${cardSel}.textContent.includes("Apache 2.0") && ${cardSel}.textContent.includes("About 8 GB RAM")`), 5000);
  check("accordion-spesifikasi-terbuka", Boolean(specVisible));
  await shot("02-accordion-spec-light-1280");

  // 4. Grup Cloud (KL-5)
  await click(`[...${cardSel}.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.trim().startsWith("Cloud"))`);
  const cloudVisible = await waitFor(() => ev(`${cardSel}.textContent.includes("sent to Ollama") && ${cardSel}.textContent.includes("gpt-oss:20b-cloud")`), 5000);
  check("cloud-callout-dan-lencana", Boolean(cloudVisible));
  await shot("03-cloud-group-light-1280");

  // 5. Uji multi-ukuran & tema gelap (720, 1280, 1920)
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (const [w, h] of [
      [720, 800],
      [1280, 800],
      [1920, 1080],
    ]) {
      await setViewport(w, h);
      await ev(`${cardSel}?.scrollIntoView({ block: "start" })`);
      await sleep(200);
      const hs = await hscroll();
      report.widths[`${theme}_${w}x${h}`] = { horizontalScroll: hs };
      check(`no-hscroll-${theme}-${w}`, !hs);
      if (theme === "dark" && w === 1280) await shot("04-katalog-dark-1280");
      if (theme === "light" && w === 720) await shot("05-katalog-light-720");
      if (theme === "dark" && w === 720) await shot("06-katalog-dark-720");
      if (theme === "light" && w === 1920) await shot("07-katalog-light-1920");
    }
  }

  // 6. ConfirmDialog + unduh model kecil nyata (nomic-embed-text:v1.5, 274 MB)
  await setTheme("light");
  await setViewport(1280, 800);
  await click(`[...${cardSel}.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.trim().startsWith("Embeddings"))`);
  const dlBtnExists = await waitFor(() => ev(`[...${cardSel}.querySelectorAll("button")].some((b) => b.getAttribute("aria-label") === "Download nomic-embed-text:v1.5")`), 5000);
  if (dlBtnExists) {
    await click(`[...${cardSel}.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Download nomic-embed-text:v1.5")`);
    const dlgOk = await waitFor(() => ev(`document.querySelector("[role=alertdialog]")?.textContent.includes("Download nomic-embed-text:v1.5?")`), 5000);
    check("confirm-dialog-unduh", Boolean(dlgOk));
    const cancelFocused = await ev(`document.activeElement?.textContent?.trim() === "Cancel"`);
    check("confirm-dialog-fokus-cancel", Boolean(cancelFocused));
    await shot("08-confirm-dialog-light-1280");
    await click(`[...document.querySelector("[role=alertdialog]").querySelectorAll("button")].find((b) => b.textContent.trim() === "Download")`);
    const barSeen = await waitFor(() => ev(`!!document.querySelector('[role="progressbar"]')`), 15000);
    check("progress-bar-tampil", Boolean(barSeen));
    await shot("09-downloading-light-1280");
    // Tunggu selesai atau batalkan bila jaringan lambat (> 90 dtk)
    const finished = await waitFor(
      () => ev(`${cardSel}.textContent.includes("Added to Models. Not used by any role yet.") || !document.querySelector('[role="progressbar"]')`),
      90000,
    );
    check("unduh-selesai-atau-tertangani", Boolean(finished));
    await shot("10-after-download-light-1280");
  } else {
    // Sudah terpasang di mesin: verifikasi lencana Installed & uji ConfirmDialog pada model belum terpasang lalu Cancel
    const alreadyInst = await ev(`${cardSel}.textContent.includes("nomic-embed-text:v1.5") && ${cardSel}.textContent.includes("Installed")`);
    check("model-kecil-sudah-terpasang", Boolean(alreadyInst));
    await click(`[...${cardSel}.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith("Download "))`);
    const dlgOk = await waitFor(() => ev(`!!document.querySelector("[role=alertdialog]")`), 5000);
    check("confirm-dialog-unduh", Boolean(dlgOk));
    await shot("08-confirm-dialog-light-1280");
    await click(`[...document.querySelector("[role=alertdialog]").querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancel")`);
  }

  // 7. Sheet Add provider langkah 3 (Ollama: "On this computer" + "Get more")
  await ev(`window.scrollTo(0, 0)`);
  await sleep(200);
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add provider")`);
  await waitFor(() => ev(`!!document.querySelector('[data-sheet=provider]')`), 5000);
  await click(`[...document.querySelector('[data-sheet=provider]').querySelectorAll("[role=radio]")].find((e) => e.textContent.trim().startsWith("Ollama"))`);
  await click(`[...document.querySelector('[data-sheet=provider]').querySelectorAll("button")].find((b) => b.textContent.trim() === "Continue")`);
  await waitFor(() => ev(`!!document.querySelector('#provider-address')`), 5000);
  await click(`[...document.querySelector('[data-sheet=provider]').querySelectorAll("button")].find((b) => b.textContent.trim() === "Continue")`);
  const sheetStep3 = await waitFor(() => ev(`document.querySelector('[data-sheet=provider]')?.textContent.includes("Get more")`), 15000);
  check("sheet-step3-get-more", Boolean(sheetStep3));
  await shot("11-sheet-step3-ollama-light-1280");
  await setTheme("dark");
  await shot("12-sheet-step3-ollama-dark-1280");

  writeFileSync(join(outDir, "hasil.json"), JSON.stringify({ ...report, failures }, null, 2));
  console.log(JSON.stringify({ passed: Object.keys(report.checks).length - failures.length, failed: failures.length, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  try {
    electron.kill();
  } catch {
    /* selesai */
  }
  if (startedByTest) {
    try {
      execFileSync("taskkill", ["/F", "/T", "/IM", "ollama.exe"], { stdio: "ignore" });
    } catch {
      /* tidak berjalan */
    }
  }
}
