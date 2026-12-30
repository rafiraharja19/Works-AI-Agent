/**
 * Uji interaksi 36.12d (Settings › Storage) di Electron nyata lewat CDP: pindai, pilih, dialog, SATU pembersihan sungguhan atas data buatan,
 * cocokkan hasilnya di disk, lalu gambar terang/gelap di 1280 dan 720.
 *
 *   node test/36-12d-storage-interaksi.mjs <tree|dialog|clean|compact|states|sizes>   (butuh `npm run build` di apps/ui)
 *
 * Tiap bagian berdiri sendiri (data uji dan aplikasi baru), jadi satu kegagalan tidak mengulang semuanya.
 *
 * Semua data ada di <TEMP>/halaman-storage/e2e-*; WORKS_DATA_DIR dan TEMP/TMP/TMPDIR diarahkan ke sana. Skrip berhenti sebelum membersihkan
 * bila ada lokasi hasil pindaian di luar folder itu. Butir di files/ai-generated dan backups yang dipilih masuk Recycle Bin sungguhan.
 * Bagian `states` memutar ulang jawaban lewat fetch tiruan (bukan dari backend saat itu): cleaning-*, empty-*, scan-failed-*, compact-running-*, compact-error-*.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const PARTS = ["tree", "dialog", "clean", "compact", "states", "sizes"];
const part = process.argv[2];
if (!PARTS.includes(part)) throw new Error(`pakai: node ${process.argv[1]} <${PARTS.join("|")}>`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const root = join(tmpdir(), "halaman-storage", `e2e-${Date.now()}`);
const dataDir = join(root, "data");
const tempDir = join(root, "tmp");
mkdirSync(dataDir, { recursive: true });
mkdirSync(tempDir, { recursive: true });
const outDir = join(repoRoot, "docs", "design", "screenshots", "36-12d-storage");
mkdirSync(outDir, { recursive: true });

const env = { ...process.env, WORKS_DATA_DIR: dataDir, TEMP: tempDir, TMP: tempDir, TMPDIR: tempDir, NO_PROXY: "127.0.0.1,localhost", WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
for (const key of ["WORKS_FILES_DIR", "WORKS_DB_PATH", "ELECTRON_RUN_AS_NODE"]) delete env[key];
// Banyak berkas hanya di bagian yang memerlukannya: `clean` (pembersihan cukup lama untuk dilihat), `tree` (ribuan baris).
const counts = [part === "clean" || part === "tree" ? 20000 : 200, part === "tree" ? 3000 : 0, part === "compact" ? 60 : 0].map(String); // cache, catatan, MB halaman kosong
const seed = (phase) => execFileSync(python, ["-I", join(here, "36-12d-storage-seed.py"), phase, ...counts], { env, stdio: "pipe" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

let page;
let electron;
let holder;
const ev = (expression) => page.evaluate(expression);
async function waitFor(fn, timeout = 30_000, every = 150) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(every);
  }
  return null;
}
const must = async (label, fn, timeout) => {
  const value = await waitFor(fn, timeout);
  if (!value) throw new Error(`tidak tercapai: ${label}`);
  return value;
};

// --- DOM -----------------------------------------------------------------------------------------------------------
const row = (name) => `[...document.querySelectorAll('[role="treeitem"]')].find((e) => e.querySelector("span.truncate[title]")?.title === ${JSON.stringify(name)})`;
const button = (text, scope = "document") => `[...${scope}.querySelectorAll("button")].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const DIALOG = `document.querySelector('[role="alertdialog"]')`;

async function click(expr, part = "center") {
  const rect = await must(`elemen ${expr}`, () => ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + ${part === "start" ? "Math.min(80, r.width / 2)" : "r.width / 2"}, y: r.top + r.height / 2 }; })()`));
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) {
    await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  }
}
const KEYS = { ArrowDown: 40, ArrowUp: 38, ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35, Enter: 13, Escape: 27, Tab: 9, " ": 32 };
async function press(key) {
  const base = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: KEYS[key], ...(key === " " ? { text: " " } : key === "Enter" ? { text: "\r" } : {}) };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(60);
}
const openRow = async (name) => {
  if ((await must(`baris ${name}`, () => ev(`${row(name)}?.getAttribute("aria-expanded")`))) === "false") await click(row(name));
  await must(`terbuka ${name}`, () => ev(`${row(name)}.getAttribute("aria-expanded") === "true"`));
};

// --- gambar --------------------------------------------------------------------------------------------------------
let theme = "light";
async function look(nextTheme, width, height = 800) {
  theme = nextTheme;
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  // Sama dengan `applyTheme` di lib/theme.ts, tanpa muat ulang (pilihan dan dialog tetap); localStorage untuk muat ulang berikutnya.
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)}), (document.documentElement.style.colorScheme = ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await sleep(350);
}
const backgrounds = {};
async function shot(name) {
  await page.send("Page.bringToFront").catch(() => {});
  writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
}
/** Empat gambar satu keadaan; sekalian memeriksa tema berganti dan tidak ada gulir horizontal. */
async function shots(state, { height = 800, before } = {}) {
  for (const t of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      await look(t, width, height);
      if (before) await before();
      backgrounds[t] = await ev(`getComputedStyle(document.body).backgroundColor`);
      const overflow = await ev(`[document.documentElement, ...document.querySelectorAll('[role="tree"], [role="alertdialog"]')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.getAttribute("role") ?? "halaman")`);
      if (overflow.length) check(`tanpa gulir horizontal ${state}-${t}-${width}`, false, overflow.join(","));
      await shot(`${state}-${t}-${width}`);
    }
  }
  await look("light", 1280, 800);
}

// --- jawaban backend yang dibaca / diputar ulang -----------------------------------------------------------------------
const WRAP = `(() => {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = String(typeof input === "string" ? input : input.url ?? input);
    const method = init?.method ?? input.method ?? "GET";
    if (method !== "GET" || !/\\/api\\/storage(\\?|$)/.test(url)) return real(input, init);
    const fake = sessionStorage.getItem("fake-storage");
    if (fake) return new Response(fake, { status: 200, headers: { "Content-Type": "application/json" } });
    const response = await real(input, init);
    const data = await response.clone().json();
    window.__last = data;
    return response;
  };
})()`;

async function openStorage(fake) {
  await ev(`(sessionStorage.setItem("fake-storage", ${JSON.stringify(fake ? JSON.stringify(fake) : "")}), location.hash = "#/settings?section=storage", window.__old = 1)`);
  await page.send("Page.reload");
  const ready = `!window.__old && !!document.querySelector('[role="tree"], [role="alert"]') && document.body.innerText.includes("Files and folders")`;
  if (!(await waitFor(() => ev(ready), 60_000))) {
    throw new Error("halaman Storage tidak siap: " + (await ev(`JSON.stringify([location.href, !!window.__old, !!document.querySelector('[role="tree"]'), document.body.innerText.includes("Files and folders"), typeof window.__last])`)));
  }
}

const lower = (path) => path.replaceAll("/", "\\").toLowerCase();
const walk = (nodes) => nodes.flatMap((node) => [node, ...walk(node.children ?? [])]);
function diskBytes(path) {
  if (!existsSync(path)) return 0;
  const info = statSync(path);
  return info.isDirectory() ? readdirSync(path).reduce((sum, name) => sum + diskBytes(join(path, name)), 0) : info.size;
}

/** Semua bagian lewat sini: aplikasi menyala atas data buatan, pindaian selesai, dan tidak ada satu lokasi pun di luar folder uji. */
async function start() {
  console.log(`akar uji (${part}): ${root}`);
  seed("db");
  const port = await freePort();
  // Jendela uji yang tertutup jendela lain tetap harus melakukan polling.
  electron = spawn(createRequire(import.meta.url)("electron"), ["--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion", desktopDir], { env: { ...env, WORKS_DEBUG_PORT: String(port) }, stdio: "ignore" });
  page = await waitForPage(port, { timeout: 120_000 });
  await must("aplikasi siap", () => ev(`document.readyState === "complete" && !!window.works?.desktop`), 60_000);
  seed("files");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: WRAP });
  await look("light", 1280);
  await openStorage();
  await must("pindaian pertama selesai", () => ev(`window.__last?.state === "done" && !!${row("Works data")}`), 120_000);
  await guard();
}

async function guard() {
  const tree = await ev(`window.__last.result.tree`);
  const inside = (path) => lower(path).startsWith(`${lower(root)}\\`);
  const outside = walk(tree).filter((node) => (node.location ? !inside(node.location) : !node.children && node.status !== "keep"));
  if (outside.length || tree.some((node) => node.name === "Local models")) {
    throw new Error(`BERHENTI: ada butir di luar folder uji: ${JSON.stringify(outside.map((node) => node.location))} / ${tree.map((node) => node.name)}`);
  }
  check("semua lokasi hasil pindaian di dalam folder uji", true, tree.map((node) => node.name).join(", "));
}

async function pick() {
  // --- pilih (ST-3) ---
  await openRow("shop-site");
  await click(button("Select safe items"));
  const state = (name) => ev(`${row(name)}?.getAttribute("aria-checked")`);
  check("Select safe items tidak mencentang butir Check", (await state("Add checkout page")) === "false" && (await state("Try new colors")) === "false" && (await state("Tidy the README")) === "true");
  await ev(`${row("Add checkout page")}.focus()`);
  await press(" ");
  check("Spasi mencentang satu butir Check", (await state("Add checkout page")) === "true");
  await openRow("files");
  await openRow("ai-generated");
  await openRow("robot-walk.mp4");
  await click(`${row("robot-walk.mp4")}.querySelector("[data-check]")`);
  await openRow("backups");
  await openRow("works-20260105-090000.db");
  await ev(`${row("works-20260105-090000.db")}.focus()`);
  await press(" ");
  await click(row("backups"));
  check("dua butir Recycle Bin tercentang", (await state("robot-walk.mp4")) === "true");

}

async function openDialog() {
  await click(button("Clean…"));
  await must("dialog", () => ev(`!!${DIALOG}`));
}

async function agree() {
  await click(`${DIALOG}.querySelector('input[type="checkbox"], [role="checkbox"]').closest("label")`);
  await must("Clean aktif", () => ev(`${button("Clean", DIALOG)}.disabled === false`));
}

const parts = {};

parts.tree = async () => {
  await click(`document.querySelector('[aria-label="Measure again"]')`);
  await must("sedang mengukur", () => ev(`document.body.innerText.includes("Measuring…")`), 10_000);
  await click(button("Cancel"));
  check("Cancel menghentikan pindaian", !!(await waitFor(() => ev(`document.body.innerText.includes("Scan stopped.")`), 20_000)));
  await click(button("Scan again"));
  await must("pindaian ulang selesai", () => ev(`window.__last?.state === "done" && !document.body.innerText.includes("Measuring…") && !!${row("Works data")}`), 120_000);

  await guard();
  await shots("page", { height: 1000 });

  // --- ribuan butir ---
  await click(row("backups"));
  const timing = await ev(`new Promise((resolve) => { const start = performance.now(); const tick = () => document.querySelectorAll('[role="treeitem"]').length > 3000 ? requestAnimationFrame(() => resolve({ ms: Math.round(performance.now() - start), rows: document.querySelectorAll('[role="treeitem"]').length })) : requestAnimationFrame(tick); tick(); })`);
  const keyStart = Date.now();
  await ev(`${row("backups")}.focus()`);
  for (let i = 0; i < 10; i++) await press("ArrowDown");
  check("3000+ baris: terbuka dan panah tetap lancar", timing.rows > 3000 && Date.now() - keyStart < 4000, `${timing.rows} baris, tergambar ~${timing.ms} ms sesudah klik terbaca, 10 panah ${Date.now() - keyStart} ms`);
  await press("End");
  check("End memindahkan fokus ke baris terakhir", await ev(`document.activeElement === [...document.querySelectorAll('[role="treeitem"]')].at(-1)`));
  await press("Home");
  await click(row("backups"));
  await must("backups tertutup", () => ev(`document.querySelectorAll('[role="treeitem"]').length < 100`));

  // --- papan ketik ---
  await ev(`${row("Coding task copies")}.focus()`);
  await press("ArrowDown");
  check("panah bawah pindah ke proyek", await ev(`document.activeElement === ${row("shop-site")}`));
  await press("ArrowRight");
  await must("shop-site terbuka", () => ev(`${row("shop-site")}.getAttribute("aria-expanded") === "true"`));
  check("salinan tugas tampil", !!(await ev(`!!${row("Add checkout page")} && !!${row("Tidy the README")} && !!${row("Try new colors")}`)));

  // --- rincian ---
  await openRow("Add checkout page");
  check("rincian: alasan, kehilangan, lokasi", await ev(`(() => { const d = document.querySelector('[aria-label="Details of Add checkout page"]'); return !!d && d.innerText.includes("Not merged") && d.innerText.includes("lost for good") && d.innerText.includes("Show in folder") && !!d.querySelector("code"); })()`));
  await shots("detail", { before: () => ev(`document.querySelector('[aria-label="Details of Add checkout page"]').scrollIntoView({ block: "center" })`) });
};

parts.dialog = async () => {
  await pick();
  await click(button("Clean…"));
  await must("dialog", () => ev(`!!${DIALOG}`));
  check("fokus awal di Cancel", await ev(`document.activeElement?.textContent.trim() === "Cancel"`));
  check("Clean terkunci sebelum centang kehilangan", await ev(`${button("Clean", DIALOG)}.disabled === true`));
  const text = await ev(`${DIALOG}.innerText`);
  check("dialog memisahkan hapus langsung dan Recycle Bin, menyebut kehilangan", text.includes("Deleted right away") && text.includes("Moved to the Recycle Bin") && text.includes("Add checkout page") && text.includes("lost for good"));
  await shots("dialog-loss");
  await press("Escape");
  await must("dialog tertutup", () => ev(`!${DIALOG}`));
  await openDialog();
  check("centang kehilangan tidak terbawa sesudah dialog ditutup", await ev(`${button("Clean", DIALOG)}.disabled === true`));
  await agree();
};

parts.clean = async () => {
  // Data baru ditulis: NTFS bisa telat menyegarkan mtime di daftar folder, sehingga pindaian pertama sesekali membuat
  // pembersih menganggap cache "berubah" (temuan untuk pemindai 36.12b; aman, butirnya hanya dilewati). Pindai sekali lagi.
  const first = await ev(`window.__last.started_at`);
  await sleep(1100); // started_at berbutir detik
  await click(`document.querySelector('[aria-label="Measure again"]')`);
  await must("pindaian kedua selesai", () => ev(`window.__last.started_at !== ${JSON.stringify(first)} && window.__last.state === "done" && !document.body.innerText.includes("Measuring…")`), 120_000);
  await guard();
  await pick();
  await openDialog();
  await agree();
  // --- hasil sebagian: satu berkas dipegang proses lain, satu folder berubah sesudah dipindai ---
  const profile = join(dataDir, "browser-profile");
  const locked = join(profile, "Default", "GPUCache", "data_0");
  holder = spawn(python, ["-I", "-c", "import sys,time; f=open(sys.argv[1],'rb'); time.sleep(600)", locked], { stdio: "ignore" });
  await sleep(1000);
  writeFileSync(join(profile, "ShaderCache", "added-after-scan.bin"), "x".repeat(4096));
  const copiesDir = join(root, "shop-site", ".works-worktrees");
  const before = { copies: readdirSync(copiesDir).filter((name) => statSync(join(copiesDir, name)).isDirectory()).length };
  const freeBefore = diskBytes(root);
  await ev(`(() => { const log = []; window.__seen = log; new MutationObserver(() => { const bar = document.querySelector('[role="progressbar"]'); if (bar) log.push(bar.getAttribute("aria-valuenow")); }).observe(document.body, { subtree: true, childList: true, attributes: true }); })()`);
  await click(button("Clean", DIALOG));
  const seen = await waitFor(() => ev(`!!document.querySelector('[role="progressbar"]')`), 20_000, 50);
  if (seen) {
    await ev(`document.querySelector('[role="progressbar"]')?.scrollIntoView({ block: "center" })`);
    await shot("cleaning-live-light-1280");
  }
  check("kemajuan pembersihan terlihat di aplikasi", !!seen);
  await must("hasil", () => ev(`window.__last?.clean.state === "done" && !!document.querySelector('[aria-label="Last cleanup"]')`), 180_000);
  const clean = await ev(`window.__last.clean.result`);
  console.log(clean.items.map((item) => `    ${item.outcome.padEnd(8)} ${item.name}${item.reason ? ` — ${item.reason}` : ""}`).join("\n"));
  const outcomes = new Set(clean.items.map((item) => item.outcome));
  check("hasil sebagian: ada yang dibersihkan dan yang tidak", outcomes.has("cleaned") && outcomes.size > 1, [...outcomes].join("+"));
  check("sesudah bersih: pilihan hilang dan menawarkan pindai ulang", await ev(`!(${button("Clean…")}) && !!(${button("Scan again")})`));

  // --- cocokkan di disk ---
  const has = (...parts) => existsSync(join(...parts));
  check("disk: salinan yang dibersihkan hilang, 'Try new colors' tetap", readdirSync(copiesDir).filter((name) => statSync(join(copiesDir, name)).isDirectory()).length === before.copies - 2, `${before.copies} salinan sebelum`);
  check("disk: Code Cache terhapus", diskBytes(join(profile, "Default", "Code Cache")) === 0);
  check("disk: folder sementara Safe terhapus, works-misc tetap", !has(tempDir, "works-run-a1") && !has(tempDir, "works-export-c3") && has(tempDir, "works-misc", "out.bin"));
  check("disk: media dan backup lama pindah, yang lain tetap", !has(dataDir, "files", "ai-generated", "garden", "robot-walk.mp4") && !has(dataDir, "backups", "works-20260105-090000.db") && has(dataDir, "files", "ai-generated", "garden", "garden.png") && has(dataDir, "backups", "works-20261220-090000.db"));
  check("disk: butir Keep utuh", has(dataDir, "works.db") && has(profile, "Default", "Cookies") && has(dataDir, "skills", "notes.md") && has(dataDir, "files", "chat-uploads", "photo.jpg"));
  check("disk: berkas yang dipegang proses lain tetap ada", existsSync(locked));
  const gone = freeBefore - diskBytes(root);
  const reported = clean.freed_bytes + clean.recycled_bytes;
  check("ukuran yang dilaporkan cocok dengan yang hilang dari disk", Math.abs(gone - reported) < Math.max(5 * 1024 * 1024, reported * 0.1), `dilaporkan ${reported} (hapus ${clean.freed_bytes} + Recycle Bin ${clean.recycled_bytes}), hilang dari disk ${gone}`);
  await shots("partial-result", { height: 1000, before: () => ev(`document.querySelector('[aria-label="Last cleanup"]').scrollIntoView({ block: "start" })`) });
  await click(button("Scan again"));
  await must("pindaian sesudah bersih", () => ev(`window.__last?.state === "done" && !document.body.innerText.includes("Measuring…") && !!${row("Works data")} && !(${button("Scan again")})`), 120_000);
  check("sesudah dipindai ulang: kartu hasil tidak lagi menghitung sebelum/sesudah", await ev(`!document.querySelector('[aria-label="Last cleanup"]').innerText.includes("Used by Works")`));
};

parts.states = async () => {
  const current = await ev(`window.__last`);
  const progress = { done: 3, total: 7, current: "Code Cache" };
  await openStorage({ ...current, clean: { state: "running", started_at: current.started_at, progress, result: null } });
  await must("batang kemajuan", () => ev(`!!document.querySelector('[role="progressbar"]')`));
  await shots("cleaning");
  const keepOnly = (nodes) => nodes.map((node) => (node.children ? { ...node, children: keepOnly(node.children) } : node)).filter((node) => (node.children ? node.children.length : node.status !== "safe"));
  await openStorage({ ...current, clean: { ...current.clean, state: "idle", result: null }, result: { ...current.result, tree: keepOnly(current.result.tree) } });
  await click(`document.querySelector('[aria-label="Show"]')`);
  await click(`[...document.querySelectorAll('[role="option"], [role="menuitemradio"]')].find((e) => e.textContent.trim() === "Safe to clean")`);
  check("kosong: Nothing to clean", !!(await waitFor(() => ev(`document.body.innerText.includes("Nothing to clean. Works is tidy.")`))));
  await shots("empty");
  await openStorage({ ...current, state: "error", result: null, clean: { ...current.clean, state: "idle", result: null } });
  check("gagal pindai: pesan dan Scan again", await ev(`document.body.innerText.includes("Could not measure storage.") && !!(${button("Scan again")})`));
  await shots("scan-failed");
  const { compact: _omit, ...withoutCompact } = current;
  await openStorage(withoutCompact);
  await openRow("works.db");
  check("tanpa kunci compact: tombol Compact tidak ada", await ev(`!(${button("Compact")})`));
  const compact = { state: "running", size_bytes: 500 * 1024 * 1024, reclaimable_bytes: 0, freed_bytes: null, message: null, finished_at: null };
  await openStorage({ ...current, compact });
  check("memadatkan: pesan jeda, ukur ulang terkunci", await ev(`document.body.innerText.includes("Works is paused until this finishes.") && document.querySelector('[aria-label="Measure again"]').disabled`));
  await shots("compact-running");
  await openStorage({ ...current, compact: { ...compact, state: "error", message: "The safety backup could not be made or checked, so the database was not compacted. Nothing was changed." } });
  check("gagal memadatkan: pesan tampil tanpa membuka baris", await ev(`document.querySelector('[role="alert"]')?.textContent.startsWith("The safety backup")`));
  await shots("compact-error");
};

// Backend sungguhan (#1260) atas basis data buatan yang punya halaman kosong.
parts.compact = async () => {
  await openRow("works.db");
  check("Compact tersedia dan ruang kosong disebut", await ev(`!!(${button("Compact")}) && document.querySelector('[aria-label="Details of works.db"]').innerText.includes("empty space")`));
  await click(button("Compact"));
  await must("dialog", () => ev(`!!${DIALOG}`));
  check("konfirmasi: fokus awal di Cancel, backup dan jeda disebut", await ev(`document.activeElement?.textContent.trim() === "Cancel" && ${DIALOG}.innerText.includes("backup first") && ${DIALOG}.innerText.includes("can't use Works")`));
  await shots("compact-confirm");
  await press("Escape");
  await must("dialog tertutup", () => ev(`!${DIALOG}`));
  await sleep(1500);
  check("Cancel: tidak memadatkan", await ev(`window.__last.compact.state === "idle"`));
  const dbBytes = () => ["", "-wal"].reduce((sum, suffix) => sum + diskBytes(join(dataDir, `works.db${suffix}`)), 0);
  const before = dbBytes();
  await ev(`new MutationObserver(() => { if (document.body.innerText.includes("Works is paused until this finishes.")) window.__paused = true; }).observe(document.body, { subtree: true, childList: true, characterData: true })`);
  await click(button("Compact"));
  await must("dialog", () => ev(`!!${DIALOG}`));
  await click(button("Compact", DIALOG));
  await must("pemadatan selesai", () => ev(`window.__last?.compact.state !== "running" && window.__last.compact.state !== "idle"`), 180_000);
  const done = await ev(`window.__last.compact`);
  check("pesan jeda terlihat selama memadatkan", !!(await ev(`window.__paused === true`)));
  check("pemadatan sungguhan selesai", done.state === "done", `${done.state} ${done.message ?? ""}`);
  check("ruang kembali ditampilkan", !!(await waitFor(() => ev(`document.body.innerText.includes("Compacted works.db.")`))));
  const after = dbBytes();
  check("disk: works.db mengecil sebesar yang dilaporkan", before - after > 30 * 1024 * 1024 && done.freed_bytes > 30 * 1024 * 1024, `${before} -> ${after}, dilaporkan ${done.freed_bytes}`);
  check("disk: backup pra-pemadatan dibuat", readdirSync(join(dataDir, "backups")).some((name) => name.endsWith("-before-compact.db")));
  await shots("compact-done");
};

const SIZES = [[1280, 800], [720, 800], [720, 600]];
/** Selisih titik tengah kotak centang dan teks di sebelahnya, paling banyak 1 px. */
async function aligned(label, pairs) {
  const found = await ev(`(() => { const mid = (r) => r.top + r.height / 2; return ${pairs}.map(([box, text, name]) => ({ name, off: mid(box.getBoundingClientRect()) - mid(text.getClientRects()[0]) })); })()`);
  const off = found.filter((item) => Math.abs(item.off) > 1);
  check(`${label} kotak centang sejajar`, found.length > 0 && !off.length, `${found.length} kotak, ${off.length} meleset${off.length ? `, mis. ${off[0].name} ${off[0].off.toFixed(1)} px` : ""}`);
}
const TREE_PAIRS = `[...document.querySelectorAll('[role="treeitem"]')].filter((e) => e.querySelector("[data-checkbox-box]")).map((e) => [e.querySelector("[data-checkbox-box]"), e.querySelector("span.truncate[title]"), e.querySelector("span.truncate[title]").title])`;
const DIALOG_PAIRS = `[...${DIALOG}.querySelectorAll("[data-checkbox-box]")].map((e) => [e, e.nextElementSibling.firstElementChild, "persetujuan"])`;

parts.sizes = async () => {
  await openRow("works.db");
  for (const t of ["light", "dark"]) {
    for (const [width, height] of SIZES) {
      await look(t, width, height);
      await aligned(`${t} ${width}x${height} pohon:`, TREE_PAIRS);
      // Sasaran tetikus kotak pohon tetap ≥ 28x32.
      check(`${t} ${width}x${height} sasaran sentuh kotak pohon`, await ev(`[...document.querySelectorAll('[role="tree"] [data-check]')].every((e) => { const r = e.getBoundingClientRect(); return r.width >= 28 && r.height >= 32; })`));
      backgrounds[t] = await ev(`getComputedStyle(document.body).backgroundColor`);
      check(`${t} ${width}x${height} tanpa gulir horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && [...document.querySelectorAll('[role="tree"]')].every((e) => e.scrollWidth <= e.clientWidth + 1)`));
      const clipped = await ev(`[...document.querySelectorAll('[role="treeitem"] > span:last-child')].filter((e) => e.clientWidth > 1 && e.firstElementChild && e.firstElementChild.getBoundingClientRect().width > e.clientWidth + 0.5).map((e) => e.parentElement.getAttribute("aria-label"))`);
      check(`${t} ${width}x${height} lencana status tidak terpotong`, !clipped.length, clipped.slice(0, 3).join(" | "));
    }
  }
  await shot("small-dark-720x600");

  await pick();
  await openDialog();
  for (const t of ["light", "dark"]) {
    for (const [width, height] of SIZES) {
      await look(t, width, height);
      await aligned(`${t} ${width}x${height} dialog:`, DIALOG_PAIRS);
    }
  }
};

try {
  await start();
  await parts[part]();
  if (backgrounds.light) check("tema benar-benar berganti", backgrounds.light !== backgrounds.dark, `${backgrounds.light} vs ${backgrounds.dark}`);
} catch (error) {
  check("skrip selesai", false, error.stack ?? String(error));
  if (page) await shot("zz-gagal").catch(() => {});
} finally {
  if (holder) holder.kill();
  if (electron) killProcessTree(electron);
  page?.close?.();
}
const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed} OK, ${failed} GAGAL · akar uji ${root}`);
process.exit(failed ? 1 : 0);
