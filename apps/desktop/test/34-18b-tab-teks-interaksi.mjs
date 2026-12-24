/**
 * Uji 34.18b-1 di Electron nyata lewat CDP: tab berkas untuk kode, teks, Markdown, CSV, dan keadaan galatnya.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works.
 *
 *   node test/34-18b-tab-teks-interaksi.mjs        (butuh `npm run build -w @works/ui`; FP_OUT = folder tangkapan layar)
 *   FP_MEASURE=1 node test/34-18b-tab-teks-interaksi.mjs   (hanya ukur waktu gambar berkas besar)
 */
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const measureOnly = process.env.FP_MEASURE === "1";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fp-")));
const dataDir = join(temp, "data");
const garden = join(temp, "Garden");
const outside = join(temp, "Backup");
for (const dir of [dataDir, garden, outside, join(garden, "src"), join(garden, "data")]) mkdirSync(dir);
const readme = join(garden, "README.md");
writeFileSync(
  readme,
  "# Raised bed plan\n\nFour raised beds, planted from March to June. The watering days come from `src/schedule.ts`.\n\n## Beds\n\n| Bed | Crop | Days |\n| --- | --- | --- |\n| 1 | Lettuce | 40 |\n| 2 | Radish | 28 |\n\n- Water in the morning.\n- See [the harvest log](data/harvest.csv).\n",
);
const schedule = join(garden, "src", "schedule.ts");
writeFileSync(
  schedule,
  `export type Bed = { id: number; crop: string; days: number };\n\n${Array.from({ length: 80 }, (_, i) => `export const bed${i + 1}: Bed = { id: ${i + 1}, crop: "Lettuce", days: ${20 + i} };`).join("\n")}\n`,
);
const harvest = join(garden, "data", "harvest.csv");
writeFileSync(harvest, "date,bed,crop,weight_kg\n2026-04-18,1,Lettuce,1.2\n2026-04-25,1,Lettuce,1.6\n2026-04-27,2,Radish,0.9\n2026-05-30,3,Peas,2.4\n2026-06-06,3,Peas,3.1\n");
const secret = join(garden, ".env");
writeFileSync(secret, "TOKEN=not-a-real-token\n");
const binary = join(garden, "pump.bin");
writeFileSync(binary, Buffer.from([1, 0, 2, 3]));
const missing = join(garden, "old-notes.md");
const old = join(outside, "old-plan.md");
writeFileSync(old, "# Old plan\n\nOne bed.\n");
const line = `const value = "${"x".repeat(60)}"; // row\n`;
const big = [200_000, 1_000_000, 5_000_000].map((size) => {
  const path = join(garden, `big-${size}.ts`);
  writeFileSync(path, line.repeat(Math.ceil(size / line.length)).slice(0, size));
  return { size, path };
});

const seed = `import sys; sys.path.insert(0, sys.argv[1])
from store import audit
audit.add_folder(sys.argv[2], "read")`;
execFileSync(python, ["-I", "-c", seed, agentDir, garden], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-18b");
mkdirSync(outDir, { recursive: true });

async function waitFor(fn, timeout = 90_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(100);
  }
  throw new Error(`waktu tunggu habis: ${String(fn).slice(0, 200)}`);
}

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_TEST_PICK_PATH: old, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: process.env.FP_LOG ? "inherit" : "ignore" });
const exited = new Promise((done) => electron.once("exit", done));

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")));
  const page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  const ev = (expression) => page.evaluate(expression);
  await waitFor(() => ev("!!window.works?.desktop?.files && !!document.querySelector('button[aria-label=\"New tab\"]')"));

  const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const click = async (selector) => {
    const box = await waitFor(() => ev(`(() => { const e = ${selector}; if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`), 20_000);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...box, button: "left", clickCount: 1 });
  };
  const button = (label) => `document.querySelector('button[aria-label=${JSON.stringify(label).replaceAll("\\", "\\\\")}]')`;
  const byText = (selector, text) => `[...document.querySelectorAll('${selector}')].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
  const hasText = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const tabName = (path) => path.split("\\").pop();

  /** Buka lewat kotak "New tab": jalur diketik, lalu pilih "Open file". */
  const openFile = async (path, ready) => {
    await click(`document.querySelector('[data-pane-group] button[aria-label="New tab"]')`);
    await waitFor(() => ev("document.activeElement?.tagName === 'INPUT'"), 10_000);
    await page.send("Input.insertText", { text: path });
    const option = `[...document.querySelectorAll('[role="option"], [role="menuitem"], button')].find((e) => e.textContent.includes(${JSON.stringify(`Open file: ${path}`)}))`;
    await waitFor(() => ev(`!!(${option})`), 10_000);
    await ev(`(window.__start = 0, window.__done = 0, addEventListener("pointerdown", () => (window.__start = performance.now()), { once: true, capture: true }), new MutationObserver((_, o) => { if (${ready}) { o.disconnect(); requestAnimationFrame(() => requestAnimationFrame(() => (window.__done = performance.now()))); } }).observe(document.body, { subtree: true, childList: true }), true)`);
    await click(option);
  };

  const theme = async (value) => {
    await ev(`(localStorage.setItem("works.theme", "${value}"), document.documentElement.dataset.theme = "${value}", window.works.desktop.setTheme("${value}"), true)`);
    await waitFor(() => ev(`getComputedStyle(document.body).backgroundColor !== "" && document.documentElement.dataset.theme === "${value}"`));
  };
  const backgrounds = {};
  const noScroll = async (label) => {
    const overflow = await ev(`(() => { const out = []; if (document.scrollingElement.scrollWidth > innerWidth) out.push("halaman"); const head = ${button("More actions")}?.parentElement; if (head && head.scrollWidth > head.clientWidth) out.push("kepala berkas"); return out; })()`);
    check(`${label}: tanpa gulir mendatar`, overflow.length === 0, overflow.join(", "));
  };
  const shot = async (name) => {
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  };
  /** Terang 1280, gelap 1280, terang 720, dan cek 720x600. */
  const shots = async (name) => {
    for (const [mode, width, height, suffix] of [["light", 1280, 800, "terang-1280"], ["dark", 1280, 800, "gelap-1280"], ["light", 720, 800, "terang-720"], ["light", 720, 600, null]]) {
      await size(width, height);
      await theme(mode);
      backgrounds[mode] = await ev(`getComputedStyle(${button("More actions")}.closest(".bg-background")).backgroundColor`);
      await ev("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
      await sleep(250); // transisi warna tema
      await noScroll(`${name} ${width}x${height} ${mode}`);
      if (suffix) await shot(`${name}-${suffix}`);
    }
    await size(1280, 800);
    await theme("light");
  };

  await size(1280, 800);
  await theme("light");

  if (measureOnly) {
    for (const { size: chars, path } of big) {
      const name = tabName(path);
      await openFile(path, `document.querySelector('pre[aria-label="${name}"]')`);
      const ms = await waitFor(() => ev("window.__done && Math.round(window.__done - window.__start)"), 180_000);
      const rendered = await ev(`document.querySelector('pre[aria-label="${name}"]').textContent.length`);
      console.log(`  UKUR ${chars} karakter: ${ms} ms, ${rendered} karakter di DOM`);
      check(`berkas ${chars} karakter tampil`, ms > 0);
    }
  } else {
    await openFile(readme, "document.querySelector('article')");
    await waitFor(() => ev("!!document.querySelector('article h1')"));
    const viewMenu = `document.querySelector('[role="combobox"][aria-label="View"]')`;
    const viewValue = () => ev(`${viewMenu}?.textContent.trim()`);
    const press = async (key, keyCode) => {
      for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: keyCode, ...(key === "Enter" && type === "keyDown" ? { text: "\r" } : {}) });
    };
    check("Markdown membuka Preview", (await viewValue()) === "Preview", await viewValue());
    await shots("markdown");
    check("terang dan gelap berbeda latar", backgrounds.light !== backgrounds.dark, `${backgrounds.light} / ${backgrounds.dark}`);

    await click(`document.querySelector('article a')`);
    check("tautan relatif tidak memindahkan jendela", await ev("location.href.startsWith('app://works/') && !!document.querySelector('article h1')"));
    await click(viewMenu);
    await waitFor(() => ev(`!!${byText('[role="option"]', "Source")}`), 10_000);
    await shot("menu-tampilan-terang-1280");
    await click(byText('[role="option"]', "Source"));
    check("Source menampilkan teks mentah", await waitFor(() => ev(`document.querySelector('pre[aria-label="README.md"]')?.textContent.includes("# Raised bed plan")`), 10_000));
    await waitFor(() => ev(`!document.querySelector('[role="listbox"]') && document.activeElement === ${viewMenu}`), 10_000);
    await press("ArrowDown", 40); // membuka daftar, sorotan di nilai sekarang
    await waitFor(() => ev(`document.activeElement?.getAttribute("role") === "listbox"`), 10_000);
    await press("ArrowDown", 40);
    await press("Enter", 13);
    check("keyboard memilih Preview", await waitFor(async () => !!(await ev("!!document.querySelector('article h1')")) && (await viewValue()) === "Preview", 10_000));
    await click(button(`Copy path ${readme}`));
    check("klik path menyalin", await waitFor(() => hasText("Path copied"), 5_000));
    await click(button("More actions"));
    await waitFor(() => ev(`!!${byText('[role="menuitem"]', "Show in File Explorer")}`), 10_000);
    await shot("menu-terang-1280");
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await waitFor(() => ev(`!document.querySelector('[role="menu"]')`), 10_000);

    await openFile(schedule, `document.querySelector('pre[aria-label="schedule.ts"]')`);
    await waitFor(() => ev(`!!document.querySelector('pre[aria-label="schedule.ts"]')`));
    await shots("kode");
    const scroller = `${button("More actions")}.closest(".bg-background").lastElementChild`;
    await ev(`(${scroller}.scrollTop = 600, ${scroller}.dispatchEvent(new Event("scroll")), true)`);
    await sleep(700); // pemantau sudah punya stat awal
    appendFileSync(schedule, "// appended by the test\n");
    check("muat ulang otomatis saat berkas berubah", await waitFor(() => ev(`document.querySelector('pre[aria-label="schedule.ts"]').textContent.includes("appended by the test")`), 10_000));
    check("posisi gulir dipertahankan saat muat ulang", (await ev(`${scroller}.scrollTop`)) === 600, String(await ev(`${scroller}.scrollTop`)));

    await openFile(harvest, "document.querySelector('[data-table-preview]')");
    await waitFor(() => ev("!!document.querySelector('[data-table-preview] th')"));
    check("CSV membuka Table", (await ev(`document.querySelector('[role="combobox"][aria-label="View"]')?.textContent.trim()`)) === "Table");
    await shots("csv");
    // Kembali ke tab kode: isi dan posisi gulir masih ada.
    const tabButton = (name) => `[...document.querySelectorAll('[role="tab"]')].find((e) => e.textContent.includes(${JSON.stringify(name)}))`;
    await click(tabButton("schedule.ts"));
    check("kembali ke tab: posisi gulir dipulihkan", await waitFor(async () => (await ev(`${scroller}.scrollTop`)) === 600, 10_000).catch(() => false), String(await ev(`${scroller}.scrollTop`)));

    await openFile(missing, "true");
    check("berkas tidak ada", await waitFor(() => hasText("File not found"), 20_000));
    await shots("galat-tidak-ada");
    writeFileSync(missing, "# Notes are back\n");
    await click(byText("button", "Try again"));
    check("Try again membaca berkas yang muncul lagi", await waitFor(() => hasText("Notes are back"), 10_000));
    await sleep(700);
    rmSync(missing);
    check("dihapus: isi terakhir tetap + keterangan", await waitFor(async () => (await hasText("deleted from disk")) && (await hasText("Notes are back")), 10_000));
    await shots("galat-dihapus");

    await openFile(secret, "true");
    check("berkas rahasia ditolak", await waitFor(() => hasText("This file may contain secrets"), 20_000));
    check("isi rahasia tidak tampil", !(await hasText("not-a-real-token")));
    await shots("galat-rahasia");

    await openFile(binary, "true");
    check("biner", await waitFor(() => hasText("This file can’t be shown here"), 20_000));

    await openFile(old, "true");
    check("di luar folder", await waitFor(() => hasText("This file is outside your folders"), 20_000));
    await shots("galat-di-luar");
    await click(byText("button", "Choose file…"));
    check("pilih lewat dialog lalu terbaca", await waitFor(() => hasText("One bed."), 10_000));
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  // hanya pohon proses yang dijalankan skrip ini
  if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(electron.pid), "/t", "/f"], { stdio: "ignore" });
  else electron.kill();
  await exited;
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}
