/**
 * Uji 34.19 "Previous versions" di Electron nyata lewat CDP: simpan dua kali, pulihkan, periksa hash (.docx dan .csv).
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\\Works.
 *
 *   node test/34-19-versi-lama-interaksi.mjs   (butuh `npm run build` di apps/ui)
 *   OFFICE_SAMPLES = folder berisi contoh.docx; FP_OUT = folder tangkapan layar.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const samples = process.env.OFFICE_SAMPLES ?? "D:\\Works-AI-Agent\\_tmp-uji-office-34-19a\\samples";
const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-19-versi-lama");
mkdirSync(outDir, { recursive: true });

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-3419v-")));
const garden = join(temp, "Garden");
const dataDir = join(temp, "data");
for (const dir of [garden, dataDir]) mkdirSync(dir);
const plan = join(garden, "Plan.docx");
const seeds = join(garden, "seeds.csv");
copyFileSync(join(samples, "contoh.docx"), plan);
writeFileSync(seeds, "code,name\r\n00127,Lettuce\r\n00511,Basil\r\n");
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

const results = [];
const check = (name, ok, detail = "") => {
  results.push(Boolean(ok));
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${!ok && detail ? ` — ${String(detail).slice(0, 300)}` : ""}`);
};
async function waitFor(fn, timeout = 30_000) {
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
  return false;
}

const seed = `import sys; sys.path.insert(0, sys.argv[1])
from store import audit, db
db.reset()
audit.add_folder(sys.argv[2], "readwrite")`;
execFileSync(python, ["-I", "-c", seed, agentDir, garden], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });

const port = await freePort();
const baseEnv = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_FILE_EDIT_CONFIRM: "0", };
delete baseEnv.ELECTRON_RUN_AS_NODE;
const logged = [];
let electron, exited;
// `unsavedResponse`: jawaban dialog Quit (0 = "Quit without saving", 1 = "Cancel").
function launch(unsavedResponse) {
  const env = { ...baseEnv, WORKS_TEST_UNSAVED_RESPONSE: unsavedResponse };
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--enable-logging"], { env, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [electron.stdout, electron.stderr]) createInterface({ input: stream }).on("line", (line) => (process.env.FP_LOG && console.log(`    [app] ${line.slice(0, 300)}`), /Content Security Policy|Refused to /i.test(line) && logged.push(line)));
  exited = new Promise((done) => electron.once("exit", done));
}
launch("1");

try {
  let page = await waitForPage(port, { timeout: 240_000 }); // mesin sibuk: backend lambat mulai
  const ev = (expression) => page.evaluate(expression);
  const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev("!!window.works?.desktop?.files && !!window.works?.apiBase"), 60_000);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI));` });
  await size(1280);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!window.__csp && !!document.querySelector('button[aria-label="New tab"]')`), 60_000);

  const clickAt = async (x, y) => {
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  };
  const click = async (selector) => {
    // Posisi harus diam dulu: daftar dan menu masih bergeser saat dimuat.
    let last = "";
    const box = await waitFor(async () => {
      const now = await ev(`(() => { const e = ${selector}; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
      const same = now && JSON.stringify(now) === last;
      last = JSON.stringify(now);
      if (!same) await sleep(200);
      return same ? now : null;
    });
    if (!box) throw new Error(`elemen tidak ada: ${selector.slice(0, 160)}`);
    await clickAt(box.x, box.y);
  };
  const key = async (name, code, keyCode, modifiers = 0) => {
    for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code, windowsVirtualKeyCode: keyCode, modifiers });
  };
  const button = (label) => `[...document.querySelectorAll("button")].find((b) => !b.disabled && b.textContent.trim() === ${JSON.stringify(label)})`;
  const has = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const unsaved = () => ev("window.__worksUnsaved?.() ?? 0");
  const tabButton = (name) => `[...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.includes(${JSON.stringify(name)}))`;
  const openFile = async (path) => {
    await click(`document.querySelector('[data-pane-group] button[aria-label="New tab"]')`);
    await waitFor(() => ev("document.activeElement?.tagName === 'INPUT'"), 10_000);
    await page.send("Input.insertText", { text: path });
    const option = `[...document.querySelectorAll('[role="option"], [role="menuitem"], button')].find((e) => e.textContent.includes(${JSON.stringify(`Open file: ${path}`)}))`;
    await click(option);
  };
  const theme = (value) => ev(`(localStorage.setItem("works.theme", "${value}"), document.documentElement.dataset.theme = "${value}", window.works.desktop.setTheme("${value}"), true)`);
  const shots = async (name) => {
    for (const [mode, width, suffix] of [["light", 1280, "terang-1280"], ["dark", 1280, "gelap-1280"], ["light", 720, "terang-720"], ["dark", 720, "gelap-720"]]) {
      await size(width);
      await theme(mode);
      await sleep(1200);
      check(`${name} ${suffix}: tanpa gulir mendatar`, await ev("document.scrollingElement.scrollWidth <= innerWidth"));
      const shot = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(outDir, `${name}-${suffix}.png`), Buffer.from(shot.data, "base64"));
    }
    await size(1280);
    await theme("light");
  };

  const menu = async () => {
    await click(`document.querySelector('[data-pane-group] button[aria-label="More actions"]')`);
    await waitFor(() => ev(`!!(${item})`), 10_000);
  };
  const item = `[...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent.startsWith("Previous versions"))`;
  const ROWS = `[...document.querySelectorAll('[role="dialog"] button[aria-label^="Restore version from"]')]`;
  const open = async () => {
    await menu();
    await click(item);
    await waitFor(() => ev(`!!document.querySelector('[role="dialog"]') && !document.body.innerText.includes("Loading versions")`), 30_000);
  };
  const confirmButton = `[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === "Restore")`;
  const restore = async (index) => {
    await click(`${ROWS}[${index}]`);
    await waitFor(() => has("Restore this version of"), 10_000);
    await click(confirmButton);
  };
  const closed = () => waitFor(() => ev(`!document.querySelector('[role="dialog"], [role="alertdialog"]')`), 30_000);
  const escape = async () => {
    await key("Escape", "Escape", 27);
    await closed();
  };
  const save = async (before, path) => {
    await key("s", "KeyS", 83, 2);
    return (await waitFor(() => sha(path) !== before, 30_000)) && (await waitFor(async () => (await unsaved()) === 0, 10_000));
  };

  await theme("light");
  // --- .docx ---
  const EDITOR_TEXT = `[...document.querySelectorAll(".docx-editor .docx-page span")].find((s) => s.textContent.trim().length > 5)`;
  await openFile(plan);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  await open();
  check("docx: keadaan kosong", await has("No previous versions yet"));
  await shots("docx-kosong");
  await escape();

  const first = sha(plan);
  await click(button("Edit"));
  await waitFor(() => ev(`!!(${EDITOR_TEXT})`), 60_000);
  await sleep(1500);
  const type = async (text) => {
    await click(EDITOR_TEXT);
    await sleep(300);
    await page.send("Input.insertText", { text });
    await waitFor(async () => (await unsaved()) === 1, 10_000);
  };
  await type("SATU ");
  check("docx: simpan pertama", await save(first, plan));
  const second = sha(plan);
  await type("DUA ");
  check("docx: simpan kedua", await save(second, plan));
  const third = sha(plan);

  await menu();
  await shots("docx-menu");
  await escape();
  await open();
  check("docx: dua versi di daftar", (await ev(`${ROWS}.length`)) === 2);
  await shots("docx-daftar");
  await click(`${ROWS}[0]`);
  await waitFor(() => has("Restore this version of Plan.docx?"), 10_000);
  check("docx: tombol bawaan konfirmasi adalah Cancel", (await ev("document.activeElement?.textContent.trim()")) === "Cancel");
  await shots("docx-konfirmasi");
  await click(button("Cancel"));
  check("docx: Cancel tidak mengubah berkas", sha(plan) === third);
  await restore(0);
  check("docx: Restore mengembalikan isi simpan pertama (hash)", await waitFor(() => sha(plan) === second, 30_000));
  await closed();
  const EDITOR_HAS = (text) => `((all) => all.length === 1 && getComputedStyle(all[0]).visibility === "visible" && all[0].textContent.includes("SATU") && all[0].textContent.includes("DUA") === ${text})([...document.querySelectorAll(".docx-editor")])`;
  check("docx: editor memuat isi yang dipulihkan", await waitFor(() => ev(EDITOR_HAS(false)), 60_000));
  check("docx: tanpa spanduk atau tanda belum disimpan", !(await has("changed on disk")) && (await unsaved()) === 0);
  await open();
  await restore(0);
  check("docx: Restore bisa diurungkan (hash)", await waitFor(() => sha(plan) === third, 30_000));
  await closed();
  await waitFor(() => ev(EDITOR_HAS(true)), 60_000);

  // Dengan suntingan belum disimpan.
  await type("TIGA ");
  await open();
  await click(`${ROWS}[0]`);
  check("docx: suntingan belum disimpan memunculkan dialog Save", await waitFor(() => has("Save changes to Plan.docx?"), 10_000));
  await click(button("Cancel"));
  check("docx: Cancel menjaga suntingan dan berkas", (await waitFor(() => ev(`!!(${ROWS}[0])`), 10_000)) && (await unsaved()) === 1 && sha(plan) === third);
  await click(`${ROWS}[0]`);
  await click(button("Don't save"));
  await waitFor(() => has("Restore this version of Plan.docx?"), 30_000);
  await click(confirmButton);
  check("docx: Don't save lalu Restore", await waitFor(async () => sha(plan) !== third && (await unsaved()) === 0, 30_000));
  await closed();

  // --- .csv ---
  await openFile(seeds);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  const original = sha(seeds);
  const put = (text) => writeFileSync(seeds, text);
  const cell = `document.querySelector('[data-cell="B2"]')`;
  const typeCell = async (char) => {
    await click(cell);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: char, text: char });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: char });
    await click(`document.querySelector('[data-cell="A3"]')`);
    await waitFor(async () => (await unsaved()) === 1, 10_000);
  };
  await click(button("Edit"));
  await waitFor(() => ev(`!!${cell}`), 60_000);
  await typeCell("x");
  check("csv: simpan pertama", await save(original, seeds));
  const one = sha(seeds);
  await typeCell("y");
  check("csv: simpan kedua", await save(one, seeds));
  const two = sha(seeds);
  await menu();
  await shots("csv-menu");
  await escape();
  await open();
  check("csv: dua versi di daftar", (await ev(`${ROWS}.length`)) === 2);
  await shots("csv-daftar");
  await restore(1);
  check("csv: versi tertua = isi asli (hash)", await waitFor(() => sha(seeds) === original, 30_000));
  await closed();
  check("csv: tabel memuat isi yang dipulihkan", await waitFor(async () => (await ev(`${cell}?.textContent.trim()`)) === "Lettuce", 30_000), await ev(`${cell}?.textContent`));
  await open();
  await restore(0);
  check("csv: Restore bisa diurungkan (hash)", await waitFor(() => sha(seeds) === two, 30_000));
  await closed();

  // Berubah di luar sesudah daftar dibuka.
  await click(button("Done"));
  await open();
  put("code,name\r\n1,Outside\r\n");
  const outside = sha(seeds);
  await restore(0);
  check("csv: berubah di luar, tidak ditimpa dan diberi tahu", await waitFor(() => has("changed on disk, so nothing was restored"), 30_000) && sha(seeds) === outside);
  await shots("csv-bentrok");
  await escape();

  // Hanya-baca.
  chmodSync(seeds, 0o444);
  await open();
  await restore(0);
  check("csv: berkas hanya-baca ditolak dan tidak berubah", await waitFor(() => has("may be marked read-only"), 30_000) && sha(seeds) === outside);
  await shots("csv-hanya-baca");
  await escape();
  chmodSync(seeds, 0o666);

  const violations = await ev("window.__csp");
  check("CSP: 0 pelanggaran", violations.length === 0 && logged.length === 0, [...violations, ...logged.slice(0, 3)].join(" | "));
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  // hanya pohon proses yang dijalankan skrip ini
  killProcessTree(electron);
  await exited;
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((ok) => !ok).length;
  console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}
