/**
 * Uji ujung-ke-ujung perilaku jendela dan shortcut di Electron sungguhan (14.4-a/c/d): ukuran dan posisi jendela dipulihkan setelah
 * aplikasi dimatikan paksa dan dinyalakan lagi TANPA bergeser atau tumbuh pada restart berikutnya (regresi: di Windows dengan skala DPI
 * pecahan jendela dulu tumbuh ±6 px setiap restart), serta Ctrl+, dan Ctrl+N dari papan ketik membuka Settings dan Chat.
 *
 * Hanya Windows (jendela digeser lewat Win32 SetWindowPos). Prasyarat sama dengan e2e.mjs (UI sudah dibangun, Python backend, Electron).
 * Satuan: semua ukuran dibandingkan dalam piksel fisik, sama dengan yang dilaporkan halaman (window.outerWidth) dan yang disimpan Electron.
 * Jalankan: `npm run test:e2e:window` di apps/desktop.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const electronPath = createRequire(import.meta.url)("electron");
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

if (process.platform !== "win32") {
  console.log("Dilewati: uji ini hanya untuk Windows.");
  process.exit(0);
}
if (!existsSync(join(repoRoot, "apps", "ui", "dist", "index.html"))) {
  console.error("UI belum dibangun: jalankan `npm run build` di apps/ui.");
  process.exit(2);
}

const dataDir = mkdtempSync(join(tmpdir(), "works-e2e-window-"));
const debugPort = 21000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(debugPort) };
delete env.ELECTRON_RUN_AS_NODE;
if (!env.WORKS_PYTHON) {
  const found = [join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((candidate) => existsSync(candidate));
  if (found) env.WORKS_PYTHON = found;
}

const kill = (child) => {
  try {
    execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    // sudah mati
  }
};

async function waitFor(check, { timeout = 90_000, label = "kondisi" } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // coba lagi
    }
    await sleep(400);
  }
  throw new Error(`timeout menunggu ${label}`);
}

/** Ukuran dan posisi jendela dari sisi halaman (Electron tidak menyediakan domain CDP Browser.getWindowForTarget). */
const windowBounds = (page) => page.evaluate("({ left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight, dpr: window.devicePixelRatio })");

async function openApp() {
  const child = spawn(electronPath, [desktopDir], { env, stdio: "ignore", windowsHide: false });
  await waitFor(async () => (await listTargets(debugPort)).some((item) => item.type === "page" && item.url.startsWith("app://works/")), { label: "halaman app://works" });
  const page = await connectPage(debugPort);
  await page.send("Runtime.enable");
  await waitFor(async () => (await page.evaluate("document.visibilityState === 'visible'")) && (await windowBounds(page)).width > 0, { timeout: 30_000, label: "jendela tampil" });
  await sleep(1500); // tampil penuh dan penyimpanan awal selesai
  return { child, page };
}

/** Menggeser dan mengubah ukuran jendela utama seperti pengguna (Win32 SetWindowPos). */
function setWindowPos(pid, { left, top, width, height }) {
  const script = `
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(System.IntPtr h, System.IntPtr after, int x, int y, int cx, int cy, uint flags);'
$h = (Get-Process -Id ${pid}).MainWindowHandle
if ($h -eq 0) { throw "jendela utama belum ada" }
[W.U]::SetWindowPos($h, [System.IntPtr]::Zero, ${left}, ${top}, ${width}, ${height}, 0x0044) | Out-Null`;
  execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { stdio: "ignore" });
}

function readSavedWindow() {
  const find = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (name === "desktop-state.json") return full;
      if (statSync(full).isDirectory()) {
        const nested = find(full);
        if (nested) return nested;
      }
    }
    return null;
  };
  const file = find(dataDir);
  return file ? (JSON.parse(readFileSync(file, "utf8")).window ?? null) : null;
}

async function pressCtrl(page, key, code, keyCode) {
  for (const type of ["rawKeyDown", "keyUp"]) {
    await page.send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: keyCode, modifiers: 2 });
  }
}

let failed = false;
async function step(name, action) {
  try {
    await action();
    console.log(`  ok   ${name}`);
  } catch (error) {
    failed = true;
    console.log(`  FAIL ${name}\n       ${String(error?.message ?? error).split("\n")[0]}`);
  }
}

const TARGET = { left: 140, top: 60, width: 1200, height: 700 }; // muat di area kerja layar kecil (laptop 1536x864 pada skala 125%)
const near = (actual, expected, tolerance = 14) => Math.abs(actual - expected) <= tolerance;
const running = [];
const launched = async () => {
  const app = await openApp();
  running.push(app);
  return app;
};

try {
  const first = await launched();

  await step("ukuran dan posisi yang dipilih pengguna tersimpan di desktop-state.json", async () => {
    await waitFor(async () => {
      setWindowPos(first.child.pid, TARGET);
      await sleep(600);
      return near((await windowBounds(first.page)).width, TARGET.width, 6);
    }, { timeout: 15_000, label: "jendela berubah ukuran" });
    await waitFor(() => {
      const saved = readSavedWindow();
      return saved && near(saved.width, TARGET.width) && near(saved.height, TARGET.height) ? saved : null;
    }, { timeout: 10_000, label: "desktop-state.json memuat ukuran jendela" });
  });

  await step("Ctrl+, dari papan ketik membuka Settings dan Ctrl+N membuka Chat", async () => {
    await first.page.evaluate("location.hash = '#/inbox'");
    await sleep(500);
    await pressCtrl(first.page, ",", "Comma", 188);
    await waitFor(() => first.page.evaluate("location.hash.startsWith('#/settings')"), { timeout: 5_000, label: "hash #/settings" });
    await pressCtrl(first.page, "n", "KeyN", 78);
    await waitFor(() => first.page.evaluate("location.hash.startsWith('#/chat')"), { timeout: 5_000, label: "hash #/chat" });
  });

  const saved = readSavedWindow();
  first.page.close();
  kill(first.child);
  await sleep(2000);

  const observed = [];
  for (let round = 1; round <= 3; round += 1) {
    const app = await launched();
    observed.push(await windowBounds(app.page));
    app.page.close();
    kill(app.child);
    await sleep(2000);
  }

  await step("jendela dibuka lagi pada ukuran dan posisi yang dipilih pengguna", async () => {
    const [b] = observed;
    assert.ok(near(b.width, TARGET.width), `lebar ${b.width}, diharapkan sekitar ${TARGET.width}`);
    assert.ok(near(b.height, TARGET.height), `tinggi ${b.height}, diharapkan sekitar ${TARGET.height}`);
    assert.ok(near(b.left, TARGET.left), `kiri ${b.left}, diharapkan sekitar ${TARGET.left}`);
    assert.ok(near(b.top, TARGET.top), `atas ${b.top}, diharapkan sekitar ${TARGET.top}`);
  });

  await step("jendela tidak tumbuh atau bergeser pada tiga kali restart berturut-turut", async () => {
    const [a, , c] = observed;
    for (const key of ["left", "top", "width", "height"]) assert.ok(Math.abs(c[key] - a[key]) <= 2, `${key} berubah ${a[key]} -> ${c[key]} setelah 3 restart`);
    const after = readSavedWindow();
    assert.ok(after && saved && ["x", "y", "width", "height"].every((key) => Math.abs(after[key] - saved[key]) <= 2), `keadaan tersimpan bergeser ${JSON.stringify(saved)} -> ${JSON.stringify(after)}`);
  });
} finally {
  for (const app of running) {
    try {
      app.page.close();
    } catch {
      // sudah tertutup
    }
    kill(app.child);
  }
  await sleep(1500);
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    // folder sementara masih terkunci; hasil uji tidak berubah
  }
}
process.exit(failed ? 1 : 0);
