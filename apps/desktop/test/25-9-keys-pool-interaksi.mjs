/**
 * 25.9 UI daftar kunci pool + sheet Import keys (D1): uji interaksi Electron nyata, terang + gelap, 720/1280/1920.
 * Memakai WORKS_DATA_DIR terisolasi dan kunci uji palsu (bukan kunci asli); tidak pernah menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25-9-keys-pool-interaksi.mjs docs/status/komparasi/bukti/fase-25-9
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25-9"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19259;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25-9-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });
const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, themes: {} };
const failures = [];
const consoleErrors = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi sampai siap
    }
    await sleep(150);
  }
  return null;
}

const mouse = (type, x, y, buttons = 1) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    buttons,
    clickCount: 1,
  });

const center = (sel) =>
  ev(`(() => {
    const el = ${sel};
    if (!el) return null;
    el.scrollIntoView?.({ block: "nearest" });
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

async function click(sel) {
  const c = await waitFor(() => center(sel), 10000);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}

const fakeKey = (n) => `AIzaFakeTestKeyForWorksUiOnly000000${String(n).padStart(4, "0")}`;

async function setTextarea(sel, text) {
  await ev(`(() => {
    const el = ${sel};
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(el, ${JSON.stringify(text)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  await sleep(200);
}

const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);

async function openKeysSegment(theme, width, height = 800) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)};`);
  await ev(`location.hash = "#/settings?section=models&seg=keys"`);
  await page.send("Page.reload");
  await waitFor(
    () =>
      ev(`document.readyState === "complete" && document.documentElement.dataset.theme === ${JSON.stringify(theme)} && !![...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("Google Gemini"))`),
    25000,
  );
  await sleep(400);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on?.((data) => {
    if (data?.method === "Runtime.exceptionThrown") {
      consoleErrors.push(data?.params?.exceptionDetails?.text ?? "exception");
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);

  // 1. Buka segmen API keys (light 1280x800)
  await openKeysSegment("light", 1280, 800);
  const lightTheme = await ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
  report.themes.light = lightTheme;
  check("tema-terang", lightTheme.theme === "light", lightTheme);

  // 2. Buka daftar kunci Google Gemini
  const geminiToggleSel = `[...document.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.trim().startsWith("Google Gemini"))`;
  await click(geminiToggleSel);
  const regionReady = await waitFor(() => ev(`!!document.querySelector('[role="region"][aria-label="Keys for Google Gemini"]')`), 8000);
  check("daftar-terbuka", Boolean(regionReady));

  const importDialogSel = `[...document.querySelectorAll('[role="dialog"]')].find((d) => !!d.querySelector('textarea[aria-label="Keys, one per line"]'))`;

  // 3. Buka sheet Import keys, tempel 10 kunci palsu + 1 duplikat + 1 baris rusak
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Import keys")`);
  const dialogOpen = await waitFor(() => ev(`!!(${importDialogSel})`), 8000);
  check("sheet-impor-terbuka", Boolean(dialogOpen));

  const batch10 = [...Array.from({ length: 10 }, (_, i) => fakeKey(i + 1)), fakeKey(1), "notes from my email"].join("\n");
  await setTextarea(`(${importDialogSel})?.querySelector('textarea[aria-label="Keys, one per line"]')`, batch10);
  const previewText = await ev(`(${importDialogSel})?.innerText ?? ""`);
  check(
    "pratinjau-langsung",
    previewText.includes("10 keys found") && previewText.includes("1 duplicate skipped") && previewText.includes("1 line is not a key"),
    previewText,
  );
  await shot("import-preview-light-1280");

  // 4. Klik Import 10 keys -> daftar terbarui tanpa terminal, 8 baris + Show all
  await click(`[...(${importDialogSel})?.querySelectorAll("button") ?? []].find((b) => b.textContent.trim() === "Import 10 keys")`);
  const closedAfterImport = await waitFor(() => ev(`!(${importDialogSel})`), 10000);
  check("impor-selesai-tutup-sheet", Boolean(closedAfterImport));

  const paginationOk = await waitFor(
    () =>
      ev(`(() => {
        const reg = document.querySelector('[role="region"][aria-label="Keys for Google Gemini"]');
        if (!reg) return false;
        const rows = reg.querySelectorAll("ul > li").length;
        const btn = [...reg.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("Show all"));
        return rows === 8 && Boolean(btn);
      })()`),
    10000,
  );
  check("paginasi-8-baris-dan-show-all", Boolean(paginationOk));

  // Pastikan nilai kunci mentah tidak bocor ke DOM
  const bodyAfterImport = await ev(`document.body.innerText`);
  const leaked = Array.from({ length: 10 }, (_, i) => fakeKey(i + 1)).some((k) => bodyAfterImport.includes(k));
  check("tanpa-bocor-nilai-kunci", !leaked);
  const hasHint = bodyAfterImport.includes("…0001");
  check("hint-last4-tampil", hasHint);
  const hasMetrics = bodyAfterImport.includes("0 calls") && bodyAfterImport.includes("0 tokens");
  check("metrik-tampil", hasMetrics);

  await shot("list-8-rows-light-1280");

  // 5. Klik Show all -> tampil semua baris (>= 10)
  await click(`[...document.querySelectorAll('[role="region"][aria-label="Keys for Google Gemini"] button')].find((b) => b.textContent.trim().startsWith("Show all"))`);
  const allRowsCount = await ev(`document.querySelectorAll('[role="region"][aria-label="Keys for Google Gemini"] ul > li').length`);
  check("show-all-buka-semua", allRowsCount >= 10, allRowsCount);
  await shot("list-all-light-1280");

  // 6. Uji batas > 50 di sheet Import keys
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Import keys")`);
  await waitFor(() => ev(`!!(${importDialogSel})`), 8000);
  const batchOver = Array.from({ length: 45 }, (_, i) => fakeKey(100 + i)).join("\n");
  await setTextarea(`(${importDialogSel})?.querySelector('textarea[aria-label="Keys, one per line"]')`, batchOver);
  const overState = await ev(`(() => {
    const dlg = ${importDialogSel};
    if (!dlg) return { text: "", disabled: false };
    const btn = [...dlg.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("Import "));
    return { text: dlg.innerText, disabled: Boolean(btn?.disabled) };
  })()`);
  check("batas-50-ditolak", overState.disabled && overState.text.includes("The limit is 50 keys per provider"), overState);
  await shot("import-over-limit-light-1280");

  // Tutup dengan Escape
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  const closedByEsc = await waitFor(() => ev(`!(${importDialogSel})`), 5000);
  check("esc-tutup-sheet", Boolean(closedByEsc));

  // 7. Hapus satu kunci lewat menu ⋯ -> Remove… -> ConfirmDialog
  await click(`document.querySelector('button[aria-label="More actions for key …0001"]')`);
  await click(`[...document.querySelectorAll('[role="menuitem"]')].find((m) => m.textContent.trim() === "Remove…")`);
  const confirmOpen = await waitFor(() => ev(`!!document.querySelector('[role="alertdialog"]')`), 8000);
  check("konfirmasi-hapus-terbuka", Boolean(confirmOpen));
  await click(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === "Remove")`);
  const afterRemoveCount = await waitFor(
    () =>
      ev(`(() => {
        const n = document.querySelectorAll('[role="region"][aria-label="Keys for Google Gemini"] ul > li').length;
        return n < ${allRowsCount} ? n : null;
      })()`),
    10000,
  );
  check("hapus-kunci-berhasil", Boolean(afterRemoveCount), { before: allRowsCount, after: afterRemoveCount });

  // 8. Verifikasi multi-tema (light & dark) dan multi-ukuran (720, 1280, 1920)
  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [[720, 800], [1280, 800], [1920, 900]]) {
      await openKeysSegment(theme, width, height);
      await click(geminiToggleSel);
      await waitFor(() => ev(`!!document.querySelector('[role="region"][aria-label="Keys for Google Gemini"]')`), 8000);
      const tInfo = await ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth })`);
      if (theme === "dark" && width === 1280) report.themes.dark = tInfo;
      check(`layout-${theme}-${width}`, tInfo.theme === theme && !tInfo.hscroll, tInfo);
      await shot(`keys-${theme}-${width}`);
    }
  }

  check("tema-berbeda-latar", report.themes.light?.bg && report.themes.dark?.bg && report.themes.light.bg !== report.themes.dark.bg, report.themes);
  check("tanpa-galat-konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  report.failures = failures;
  report.passed = failures.length === 0;
  writeFileSync(join(outDir, "hasil-25-9.json"), JSON.stringify(report, null, 2));
  try {
    electron.kill();
  } catch {
    // sudah mati
  }
  await sleep(600);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // Windows bisa menahan lock sementara
  }
}

if (failures.length > 0) {
  console.error("FAILED:", failures);
  process.exit(1);
}
console.log("ALL CHECKS PASSED:", Object.keys(report.checks).length);
