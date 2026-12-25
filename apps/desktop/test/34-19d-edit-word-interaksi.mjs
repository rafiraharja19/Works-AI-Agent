/**
 * Uji 34.19d di Electron nyata lewat CDP: edit Word di tab, simpan aman, bentrok, tutup tab, dan bukti simpan ulang.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works. Contoh dibuat sendiri (34.19a).
 *
 *   node test/34-19d-edit-word-interaksi.mjs   (butuh `npm run build` di apps/ui)
 *   OFFICE_SAMPLES = folder berisi contoh.docx (komentar, revisi, grafik) dan ttd.docx; FP_OUT = folder tangkapan layar.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-19d");
mkdirSync(outDir, { recursive: true });

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-3419d-")));
const garden = join(temp, "Garden");
const dataDir = join(temp, "data");
for (const dir of [garden, dataDir]) mkdirSync(dir);
const plan = join(garden, "Plan.docx");
const signed = join(garden, "Signed.docx");
const broken = join(garden, "Broken.docx");
const original = join(temp, "original.docx");
copyFileSync(join(samples, "contoh.docx"), plan);
copyFileSync(join(samples, "contoh.docx"), original);
copyFileSync(join(samples, "ttd.docx"), signed);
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

const seed = `import sys, zipfile; sys.path.insert(0, sys.argv[1])
from store import audit, db
db.reset()
audit.add_folder(sys.argv[2], "readwrite")
with zipfile.ZipFile(sys.argv[3], "w") as z: z.writestr("word/document.xml", "bukan xml")`;
execFileSync(python, ["-I", "-c", seed, agentDir, garden, broken], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });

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
  const EDITOR_TEXT = `[...document.querySelectorAll(".docx-editor .docx-page span")].find((s) => s.textContent.trim().length > 5)`;
  const edit = async () => {
    await click(button("Edit"));
    return waitFor(() => ev(`!!(${EDITOR_TEXT})`), 60_000);
  };
  const type = async (text) => {
    await click(EDITOR_TEXT);
    await sleep(300);
    await page.send("Input.insertText", { text });
  };

  await theme("light");
  await openFile(plan);
  check("tab Word punya tombol Edit", await waitFor(() => ev(`!!(${button("Edit")})`), 60_000));
  check("editor belum dimuat sebelum Edit", await ev(`!document.querySelector(".docx-editor")`));
  const before = sha(plan);
  check("mode edit memuat editor", await edit());
  check("pemberitahuan isi yang tidak tampil", await has("show while editing. Saving keeps them."), await ev("document.body.innerText.slice(0, 600)"));
  await sleep(1500);
  check("tanpa ketikan: belum ada perubahan", (await unsaved()) === 0 && !(await ev(`!!(${button("Save")})`)));

  await type("WORKS-34-19D ");
  check("sesudah mengetik: ada perubahan belum disimpan", await waitFor(async () => (await unsaved()) === 1 && (await ev(`!!document.querySelector("[data-unsaved]")`)), 10_000));
  check("belum ada penulisan ke disk (tanpa autosave)", sha(plan) === before);
  await openFile(signed);
  await waitFor(() => has("Signed.docx"));
  await click(tabButton("Plan.docx"));
  check("suntingan bertahan sesudah pindah tab", await waitFor(() => has("WORKS-34-19D"), 10_000));
  await shots("edit");

  await click(EDITOR_TEXT);
  await key("s", "KeyS", 83, 2);
  check("Ctrl+S menulis berkas", await waitFor(() => sha(plan) !== before, 30_000));
  check("sesudah simpan: tidak ada tanda belum disimpan", await waitFor(async () => (await unsaved()) === 0, 10_000));
  copyFileSync(plan, join(temp, "saved.docx"));

  // Tutup tab dengan perubahan.
  await type("LAGI ");
  const typedAgain = await waitFor(async () => (await unsaved()) === 1, 10_000);
  const state = `JSON.stringify({ focus: document.activeElement?.className, typed: document.querySelector(".docx-editor")?.textContent.includes("LAGI") ?? "tanpa editor", saving: document.body.innerText.includes("Saving") })`;
  check("ketikan sesudah simpan tercatat", typedAgain, typedAgain ? "" : await ev(state));
  const afterSave = sha(plan);
  await key("w", "KeyW", 87, 2);
  check("Ctrl+W dengan perubahan memunculkan dialog", await waitFor(() => has("Save changes to Plan.docx?"), 10_000));
  await shots("tutup-tab");
  await click(button("Cancel"));
  check("Cancel: tab dan perubahan tetap", (await unsaved()) === 1 && (await ev(`!!(${tabButton("Plan.docx")})`)));

  // Keluar aplikasi dengan perubahan: proses utama bertanya, dijawab Cancel.
  check("Quit dengan perubahan bisa dibatalkan", (await ev("window.works.desktop.quit()")) === false && (await unsaved()) === 1);

  // Berubah di aplikasi lain saat ada suntingan.
  copyFileSync(original, plan);
  check("berubah di luar: berhenti dan menawarkan pilihan", await waitFor(() => has("changed on disk"), 30_000));
  await shots("bentrok");
  await click(button("Overwrite"));
  check("Overwrite menyimpan suntingan", await waitFor(async () => (await unsaved()) === 0 && sha(plan) !== sha(original) && sha(plan) !== afterSave, 30_000));
  // Berubah di aplikasi lain tanpa suntingan: editor memuat isi baru (lapisan barunya tak terlihat sampai siap).
  const external = join(temp, "external.docx");
  const rewrite = `import sys, zipfile, re
a = zipfile.ZipFile(sys.argv[1])
with zipfile.ZipFile(sys.argv[2], "w", zipfile.ZIP_DEFLATED) as b:
    for item in a.infolist():
        data = a.read(item)
        if item.filename == "word/document.xml": data = re.sub(rb"(<w:t(?: [^>]*)?>)", rb"\\1EXTERNAL-34-19D ", data, count=1)
        b.writestr(item, data)`;
  execFileSync(python, ["-I", "-c", rewrite, original, external]);
  copyFileSync(external, plan);
  const EDITORS = `[...document.querySelectorAll(".docx-editor")]`;
  const reloaded = await waitFor(() => ev(`((all) => all.length === 1 && getComputedStyle(all[0]).visibility === "visible" && all[0].textContent.includes("EXTERNAL-34-19D"))(${EDITORS})`), 60_000);
  check("berubah di luar saat bersih: editor menampilkan isi baru", reloaded, reloaded ? "" : await ev(`JSON.stringify(${EDITORS}.map((e) => [getComputedStyle(e).visibility, e.textContent.includes("EXTERNAL-34-19D")]))`));
  check("muat ulang bersih: tanpa spanduk dan tanpa tanda belum disimpan", !(await has("changed on disk")) && (await unsaved()) === 0 && sha(plan) === sha(external));
  await click(button("Done"));
  check("Done kembali ke mode baca", await waitFor(() => ev(`!!(${button("Edit")}) && !document.querySelector(".docx-editor")`), 10_000));

  await click(tabButton("Signed.docx"));
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  const signedBefore = sha(signed);
  await click(button("Edit"));
  check("berkas bertanda tangan tetap hanya baca, dengan alasan", await waitFor(() => has("can only be viewed"), 30_000));
  await shots("hanya-baca");
  check("berkas bertanda tangan tidak berubah", sha(signed) === signedBefore);

  await openFile(broken);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  await click(button("Edit"));
  check("berkas rusak: editor ditutup dan diberi tahu", await waitFor(() => has("couldn’t open this file"), 60_000), await ev("document.body.innerText.slice(0, 600)"));

  const violations = await ev("window.__csp");
  check("CSP: 0 pelanggaran", violations.length === 0 && logged.length === 0, [...violations, ...logged.slice(0, 3)].join(" | "));

  // Bukti simpan ulang: bagian yang tidak disentuh tetap ada.
  const compare = `import sys, zipfile, re
from xml.etree import ElementTree
a, b = (zipfile.ZipFile(p) for p in sys.argv[1:3])
names = lambda z: set(z.namelist())
missing = sorted(names(a) - names(b))
keep = [n for n in names(a) & names(b) if n.startswith(("word/charts/", "word/media/", "word/embeddings/"))]
# Editor menulis ulang deklarasi dan prefix XML (§9.1): XML dibandingkan isinya, bagian biner per byte.
def content(z, n):
    if not n.endswith((".xml", ".rels")): return z.read(n)
    return [(e.tag, sorted(e.attrib.items()), (e.text or "").strip()) for e in ElementTree.fromstring(z.read(n)).iter()]
changed = sorted(n for n in keep if content(a, n) != content(b, n))
def count(z, part, tag):
    return len(re.findall("<w:%s[ />]" % tag, z.read(part).decode())) if part in z.namelist() else 0
counts = {t: (count(a, p, t), count(b, p, t)) for p, t in [("word/comments.xml", "comment"), ("word/document.xml", "ins"), ("word/document.xml", "del"), ("word/document.xml", "tbl"), ("word/document.xml", "drawing"), ("word/document.xml", "p")]}
text = lambda z: "".join(re.findall("<w:t(?: [^>]*)?>([^<]*)</w:t>", z.read("word/document.xml").decode()))
print("bagian hilang:", missing)
print("grafik/media diperiksa:", len(keep), "berubah:", changed)
print("jumlah (asli, sesudah simpan):", counts)
print("teks asli utuh:", text(a) == text(b).replace("WORKS-34-19D ", ""))
sys.exit(1 if missing or changed or any(x != y for x, y in counts.values()) or text(a) != text(b).replace("WORKS-34-19D ", "") else 0)`;
  try {
    console.log(execFileSync(python, ["-I", "-c", compare, original, join(temp, "saved.docx")], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } }));
    check("simpan ulang: isi yang tidak disentuh tetap ada", true);
  } catch (error) {
    console.log(error.stdout);
    check("simpan ulang: isi yang tidak disentuh tetap ada", false);
  }

  // Word membukanya tanpa perbaikan (instans sendiri, peringatan dan makro mati).
  const word = `$ErrorActionPreference = "Stop"
try { $w = New-Object -ComObject Word.Application } catch { "TIDAK-ADA-WORD"; exit 0 }
try {
  $w.Visible = $false; $w.DisplayAlerts = 0; $w.AutomationSecurity = 3
  $m = [Type]::Missing
  foreach ($path in $env:WORD_FILES.Split("|")) {
    $d = $w.Documents.Open($path, $false, $true, $false, $m, $m, $m, $m, $m, $m, $m, $false, $false)
    "$(Split-Path $path -Leaf): paragraf=$($d.Paragraphs.Count) komentar=$($d.Comments.Count) revisi=$($d.Revisions.Count) tabel=$($d.Tables.Count) objek=$($d.InlineShapes.Count + $d.Shapes.Count)"
    $d.Close([ref]0)
  }
} catch { "GALAT: $_" } finally { $w.Quit([ref]0) }`;
  try {
    const said = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", word], { encoding: "utf8", timeout: 120_000, env: { ...process.env, WORD_FILES: `${original}|${join(temp, "saved.docx")}` } }).trim();
    console.log(said);
    if (said === "TIDAK-ADA-WORD") console.log("  DILEWATI Word tidak terpasang: pembukaan di Word belum diperiksa");
    else {
      const [a, b] = said.split(/\r?\n/).map((line) => line.replace(/^[^:]+: /, ""));
      check("Word membuka hasil simpan tanpa perbaikan, jumlah isi sama", a && a === b, said);
    }
  } catch (error) {
    check("Word membuka hasil simpan tanpa perbaikan", false, error.message);
  }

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
  await openFile(plan);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  await edit();
  await sleep(1500);
  await type("JANGAN-DISIMPAN ");
  check("sebelum Quit: ada perubahan belum disimpan", await waitFor(async () => (await unsaved()) === 1, 10_000));
  const beforeQuit = sha(plan);
  await ev("void setTimeout(() => window.works.desktop.quit(), 0)");
  const code = await Promise.race([exited, sleep(60_000).then(() => "masih jalan")]);
  check("Quit without saving: aplikasi keluar", code === 0, code);
  check("Quit without saving: berkas di disk tidak berubah", sha(plan) === beforeQuit);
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
