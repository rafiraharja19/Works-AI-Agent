/**
 * Uji 34.19e di Electron nyata lewat CDP: edit CSV di tab, simpan per baris, bentrok, tutup tab, Quit, dan berkas besar.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works.
 *
 *   node test/34-19e-edit-csv-interaksi.mjs   (butuh `npm run build` di apps/ui)
 *   FP_OUT = folder tangkapan layar.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-19e");
mkdirSync(outDir, { recursive: true });

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-3419e-")));
const garden = join(temp, "Garden");
const dataDir = join(temp, "data");
for (const dir of [garden, dataDir]) mkdirSync(dir);
const utf8bom = (text) => Buffer.from(`\ufeff${text}`, "utf8");
const seeds = join(garden, "seeds.csv");
const western = join(garden, "western.csv");
const wide = join(garden, "wide.csv");
const big = join(garden, "big.csv");
const huge = join(garden, "huge.csv");
const rows = [
  "code;name;note;formula;ratio;big",
  '00127;Lettuce;"green; crisp";=A1;1/2;12345678901234567890',
  '00342;"Basil ""Genovese""";"two\r\nlines";  spaced  ;007;3',
  "00511;Tomato",
  "00648;Chive;x;y;z;4",
];
const original = utf8bom(rows.join("\r\n"));
writeFileSync(seeds, original);
writeFileSync(western, Buffer.from("name;price\r\nCaf\xe9;\x80 3\r\n", "latin1"));
writeFileSync(wide, Buffer.from("\ufeffa\tb\r\nc\td\r\n", "utf16le"));
const bigText = Array.from({ length: 140_000 }, (_, i) => `${i},00${i},name ${i},"a, b"`).join("\n");
writeFileSync(big, bigText);
writeFileSync(huge, bigText.repeat(2));
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const same = (path, expected) => readFileSync(path).equals(expected);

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
  const cell = (name) => `document.querySelector('[data-cell="${name}"]')`;
  const textOf = (name) => ev(`${cell(name)}?.textContent`);
  const press = async (name, modifiers = 0) => {
    const codes = { Enter: 13, Escape: 27, Delete: 46, Tab: 9, End: 35, Home: 36, ArrowDown: 40, ArrowRight: 39, s: 83, w: 87, z: 90, y: 89 };
    const code = name.length === 1 ? `Key${name.toUpperCase()}` : name;
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: name, code, windowsVirtualKeyCode: codes[name], modifiers });
    if (name === "Enter") await page.send("Input.dispatchKeyEvent", { type: "char", key: name, code, text: "\r", modifiers });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: codes[name], modifiers });
  };
  // Huruf sungguhan: keydown membawa teks, seperti papan ketik.
  const typeChar = async (char) => {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: char, text: char });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: char });
  };
  const insert = (text) => page.send("Input.insertText", { text });
  const edit = async () => {
    await click(button("Edit"));
    return waitFor(() => ev(`!!document.querySelector('[role="grid"] [role="gridcell"]')`), 60_000);
  };
  /** Ganti isi sel: klik, ketik huruf pertama, sisanya, Enter. */
  const retype = async (name, text) => {
    await click(cell(name));
    await typeChar(text[0]);
    if (text.length > 1) await insert(text.slice(1));
    await press("Enter");
  };

  await theme("light");
  await openFile(seeds);
  check("tab CSV punya tombol Edit", await waitFor(() => ev(`!!(${button("Edit")})`), 60_000));
  check("editor belum ada sebelum Edit", await ev(`!document.querySelector('[role="grid"][tabindex="0"] [data-cell]')`));
  check("mode edit memuat tabel", await edit());
  check("sel tampil apa adanya", (await textOf("A2")) === "00127" && (await textOf("D2")) === "=A1" && (await textOf("B3")) === 'Basil "Genovese"' && (await textOf("C3")) === "two↵lines" && (await textOf("D3")) === "  spaced  ");
  check("bilah bawah menyebut pemisah dan encoding", await has("CSV · semicolon · UTF-8"));
  check("tanpa ketikan: belum ada perubahan", (await unsaved()) === 0 && !(await ev(`!!(${button("Save")})`)));

  await click(cell("C3"));
  await press("Enter");
  await press("Enter");
  check("membuka lalu menutup sel tidak dianggap perubahan", (await unsaved()) === 0);

  await retype("B2", "Romaine");
  check("mengetik di sel mengubah isinya", (await textOf("B2")) === "Romaine" && (await waitFor(async () => (await unsaved()) === 1, 10_000)));
  await press("z", 2);
  check("Ctrl+Z mengembalikan", await waitFor(async () => (await textOf("B2")) === "Lettuce", 5_000));
  await press("y", 2);
  check("Ctrl+Y mengulang", await waitFor(async () => (await textOf("B2")) === "Romaine", 5_000));
  check("belum ada penulisan ke disk (tanpa autosave)", same(seeds, original));

  await openFile(western);
  await waitFor(() => has("western.csv"));
  await click(tabButton("seeds.csv"));
  check("suntingan bertahan sesudah pindah tab", await waitFor(async () => (await textOf("B2")) === "Romaine", 10_000));
  await click(cell("B2"));
  await shots("edit");

  await click(cell("B2"));
  await press("s", 2);
  const expected = utf8bom(rows.join("\r\n").replace("Lettuce", "Romaine"));
  check("Ctrl+S hanya mengubah sel itu, byte lain sama persis", await waitFor(() => same(seeds, expected), 30_000), readFileSync(seeds).toString("utf8"));
  check("sesudah simpan: tidak ada tanda belum disimpan", await waitFor(async () => (await unsaved()) === 0, 10_000));

  // Ketikan sesudah simpan, lalu tutup tab.
  await retype("A4", "99");
  check("ketikan sesudah simpan tercatat", await waitFor(async () => (await unsaved()) === 1, 10_000));
  await press("w", 2);
  check("Ctrl+W dengan perubahan memunculkan dialog", await waitFor(() => has("Save changes to seeds.csv?"), 10_000));
  await shots("tutup-tab");
  await click(button("Cancel"));
  check("Cancel: tab dan perubahan tetap", (await unsaved()) === 1 && (await textOf("A4")) === "99");
  check("Quit dengan perubahan bisa dibatalkan", (await ev("window.works.desktop.quit()")) === false && (await unsaved()) === 1);

  // Berubah di aplikasi lain saat ada suntingan.
  const outside = utf8bom("code;name\r\n1;outside\r\n");
  writeFileSync(seeds, outside);
  check("berubah di luar: berhenti dan menawarkan pilihan", await waitFor(() => has("changed on disk"), 30_000));
  check("suntingan masih ada saat bentrok", (await textOf("A4")) === "99" && same(seeds, outside));
  await shots("bentrok");
  await click(button("Overwrite"));
  check("Overwrite menyimpan suntingan", await waitFor(async () => (await unsaved()) === 0 && same(seeds, utf8bom(rows.join("\r\n").replace("Lettuce", "Romaine").replace("00511", "99"))), 30_000));
  writeFileSync(seeds, outside);
  check("berubah di luar saat bersih: tabel menampilkan isi baru", await waitFor(async () => (await textOf("B2")) === "outside", 60_000));
  check("muat ulang bersih: tanpa spanduk dan tanpa tanda belum disimpan", !(await has("changed on disk")) && (await unsaved()) === 0 && same(seeds, outside));
  await click(button("Done"));
  check("Done kembali ke mode baca", await waitFor(() => ev(`!!(${button("Edit")}) && !document.querySelector('[data-cell]')`), 10_000));

  // Windows-1252: karakter di luar encoding tidak disimpan diam-diam.
  await click(tabButton("western.csv"));
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  const westernBefore = sha(western);
  await edit();
  check("Windows-1252 dikenali", (await has("CSV · semicolon · Windows-1252")) && (await textOf("B2")) === "€ 3");
  await retype("A2", "→");
  await click(button("Save"));
  check("karakter di luar encoding: ditolak dengan pilihan Save a copy", await waitFor(async () => (await has("text encoding")) && (await ev(`!!(${button("Save a copy")})`)), 30_000));
  check("berkas tidak berubah", sha(western) === westernBefore && (await unsaved()) === 1);
  await shots("encoding");
  await retype("A2", "Th\u00e9");
  await click(button("Save"));
  check("karakter yang muat disimpan dalam Windows-1252", await waitFor(() => same(western, Buffer.from("name;price\r\nTh\xe9;\x80 3\r\n", "latin1")), 30_000));

  // UTF-16.
  await openFile(wide);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  await edit();
  check("UTF-16 dan tab dikenali", await has("CSV · tab · UTF-16 LE"));
  await retype("B2", "D");
  await press("s", 2);
  check("UTF-16 disimpan sebagai UTF-16", await waitFor(() => same(wide, Buffer.from("\ufeffa\tb\r\nc\tD\r\n", "utf16le")), 30_000), readFileSync(wide).toString("hex"));

  // Berkas besar.
  await openFile(big);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  let started = Date.now();
  check("berkas besar di bawah 5 MB bisa diedit", await edit());
  const opened = Date.now() - started;
  await click(cell("A1"));
  started = Date.now();
  await press("End", 2);
  check("Ctrl+End sampai baris terakhir", await waitFor(async () => (await textOf("D140000")) === "a, b", 30_000));
  const jumped = Date.now() - started;
  started = Date.now();
  await retype("D140000", "z");
  check("mengetik di baris terakhir", await waitFor(async () => (await textOf("D140000")) === "z", 30_000));
  const typed = Date.now() - started;
  started = Date.now();
  await press("s", 2);
  check("simpan berkas besar tepat", await waitFor(() => same(big, Buffer.from(bigText.replace(/"a, b"$/, '"z"'))), 30_000));
  console.log(`  berkas ${(bigText.length / 1024 / 1024).toFixed(1)} MiB: buka ${opened} ms, Ctrl+End ${jumped} ms, ketik ${typed} ms, simpan ${Date.now() - started} ms`);
  check("berkas besar tetap lancar", opened < 15_000 && jumped < 3_000 && typed < 5_000, `${opened}/${jumped}/${typed}`);
  check("hanya baris terlihat yang digambar", (await ev(`document.querySelectorAll('[role="grid"] [role="row"]').length`)) < 120);

  await openFile(huge);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  const hugeBefore = sha(huge);
  await click(button("Edit"));
  check("di atas 5 MB: hanya baca dengan alasan", await waitFor(() => has("CSV files over 5 MB are read-only"), 30_000));
  await shots("terlalu-besar");
  check("berkas di atas 5 MB tidak berubah", sha(huge) === hugeBefore);

  const violations = await ev("window.__csp");
  check("CSP: 0 pelanggaran", violations.length === 0 && logged.length === 0, [...violations, ...logged.slice(0, 3)].join(" | "));

  // "Quit without saving" sungguhan: aplikasi kedua, data sementara yang sama.
  page.close();
  killProcessTree(electron);
  await exited;
  launch("0");
  page = await waitForPage(port, { timeout: 240_000 });
  await waitFor(() => ev("!!window.works?.desktop?.files && !!window.works?.apiBase"), 60_000);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await ev(`(localStorage.setItem("works.setup.skipped", "1"), location.hash = "#/chat")`);
  await size(1280);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('button[aria-label="New tab"]')`), 60_000);
  await openFile(seeds);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  await edit();
  await retype("A1", "jangan");
  check("sebelum Quit: ada perubahan belum disimpan", await waitFor(async () => (await unsaved()) === 1, 10_000));
  const beforeQuit = sha(seeds);
  await ev("void setTimeout(() => window.works.desktop.quit(), 0)");
  const code = await Promise.race([exited, sleep(60_000).then(() => "masih jalan")]);
  check("Quit without saving: aplikasi keluar", code === 0, code);
  check("Quit without saving: berkas di disk tidak berubah", sha(seeds) === beforeQuit);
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
