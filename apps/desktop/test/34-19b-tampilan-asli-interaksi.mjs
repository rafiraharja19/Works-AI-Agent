/**
 * Uji 34.19b di Electron nyata lewat CDP: tampilan asli Word, Excel, CSV, PowerPoint di tab berkas dan modal.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works. Berkas contoh uji 34.19a hanya disalin, tidak diubah.
 *
 *   node test/34-19b-tampilan-asli-interaksi.mjs     (butuh `npm run build -w @works/ui`; FP_OUT = folder tangkapan layar,
 *                                                     OFFICE_SAMPLES = folder berkas contoh)
 *   FP_MEASURE="besar.xlsx docx-word-4" node test/34-19b-tampilan-asli-interaksi.mjs   (ukur memori, satu berkas per aplikasi)
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { freemem, tmpdir } from "node:os";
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
if (!existsSync(samples)) throw new Error(`folder contoh tidak ada: ${samples} (isi OFFICE_SAMPLES)`);
const measure = (process.env.FP_MEASURE ?? "").split(/\s+/).filter(Boolean);
const freeMb = () => Math.round(freemem() / 1048576);

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-3419b-")));
const garden = join(temp, "Garden");
mkdirSync(garden);
const file = (name) => join(garden, name);
const take = (name, as = name) => (copyFileSync(join(samples, name), file(as)), file(as));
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

// Proxy pencatat: semua permintaan http(s)/ws keluar dari Chromium lewat sini (loopback dilewati). Tidak meneruskan apa pun.
const outbound = [];
const proxy = createServer((request, response) => (outbound.push(request.url), response.writeHead(502).end()));
proxy.on("connect", (request, socket) => (outbound.push(request.url), socket.destroy()));
await new Promise((done) => proxy.listen(0, "127.0.0.1", done));
const hook = join(temp, "hook.cjs");
writeFileSync(hook, `const { app, net } = require("electron");
app.commandLine.appendSwitch("proxy-server", "127.0.0.1:${proxy.address().port}");
app.on("render-process-gone", (_e, _w, details) => console.log("render-process-gone", details.reason, details.exitCode));
app.whenReady().then(() => setTimeout(() => net.fetch("http://canary.invalid/alive").catch(() => {}), 2000));
`);

/** Satu aplikasi Electron dengan data sementara sendiri. */
async function withApp(label, seedFiles, run) {
  const dataDir = join(temp, `data-${label}`);
  mkdirSync(dataDir);
  // Percakapan dengan lampiran (untuk modal) dan izin folder (untuk tab).
  const seed = `import sys, json, shutil, pathlib
sys.path.insert(0, sys.argv[1])
from store import audit, db
spec = json.loads(sys.stdin.read())
db.reset()
audit.add_folder(spec["garden"], "read")
cid = db.insert("conversations", {"title": "Office"})["id"]
target = db.files_dir() / "ai-generated" / cid
target.mkdir(parents=True, exist_ok=True)
arts = []
for path in spec["files"]:
    name = pathlib.Path(path).name
    shutil.copyfile(path, target / name)
    arts.append({"type": "file", "name": name, "storage_path": f"ai-generated/{cid}/{name}", "mime_type": "application/octet-stream", "size": (target / name).stat().st_size})
user = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Show files"})
reply = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Here are the files.", "parent_id": user["id"], "artifacts": arts})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (reply["id"], cid))
print(cid)`;
  const conversation = execFileSync(python, ["-I", "-c", seed, agentDir], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, input: JSON.stringify({ garden, files: seedFiles }), encoding: "utf8" })
    .trim()
    .split(/\r?\n/)
    .pop();
  const port = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = spawn(createRequire(import.meta.url)("electron"), ["-r", hook, desktopDir, "--enable-logging"], { env, stdio: ["ignore", "pipe", "pipe"] });
  // Pelanggaran CSP di worker tidak sampai ke halaman: dicari di log Chromium.
  const logged = [];
  for (const stream of [electron.stdout, electron.stderr]) createInterface({ input: stream }).on("line", (line) => (process.env.FP_LOG && console.log(`    [app] ${line.slice(0, 300)}`), /Content Security Policy|Refused to /i.test(line) && logged.push(line)));
  const exited = new Promise((done) => electron.once("exit", done));
  const stop = () => killProcessTree(electron);
  try {
    const page = await waitForPage(port, { timeout: 240_000 }); // mesin sibuk: backend lambat mulai
    const ev = (expression) => page.evaluate(expression);
    await waitFor(() => ev("!!window.works?.desktop?.files && !!window.works?.apiBase"), 60_000);
    const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await ev(`localStorage.setItem("works.setup.skipped", "1")`);
    await ev(`location.hash = ${JSON.stringify(`#/chat?c=${conversation}`)}`);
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
      }, 20_000);
      if (!box) throw new Error(`elemen tidak ada: ${selector.slice(0, 160)}`);
      await clickAt(box.x, box.y);
    };
    const openFile = async (path, before) => {
      await click(`document.querySelector('[data-pane-group] button[aria-label="New tab"]')`);
      await waitFor(() => ev("document.activeElement?.tagName === 'INPUT'"), 10_000);
      await page.send("Input.insertText", { text: path });
      const option = `[...document.querySelectorAll('[role="option"], [role="menuitem"], button')].find((e) => e.textContent.includes(${JSON.stringify(`Open file: ${path}`)}))`;
      await waitFor(() => ev(`!!(${option})`), 10_000);
      await before?.();
      await click(option);
    };
    return await run({ port, page, ev, size, click, openFile, pid: electron.pid, stop, logged });
  } finally {
    stop();
    await exited;
  }
}

// ---------------------------------------------------------------- ukur memori

/** Sampel memori pohon proses Electron (MB): jumlah private dan proses terbesar. */
function sampler(pid, onSample) {
  const script = `$root = ${pid}
while ($true) {
  $all = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -Property ProcessId,ParentProcessId,PrivatePageCount
  $ids = @{}; $ids[[int]$root] = 1
  do { $added = 0; foreach ($p in $all) { if ($ids.ContainsKey([int]$p.ParentProcessId) -and -not $ids.ContainsKey([int]$p.ProcessId)) { $ids[[int]$p.ProcessId] = 1; $added = 1 } } } while ($added)
  $total = 0; $max = 0
  foreach ($p in $all) { if ($ids.ContainsKey([int]$p.ProcessId)) { $total += $p.PrivatePageCount; if ($p.PrivatePageCount -gt $max) { $max = $p.PrivatePageCount } } }
  [Console]::Out.WriteLine("$([int]($total / 1MB)) $([int]($max / 1MB))")
  Start-Sleep -Milliseconds 100
}`;
  const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  createInterface({ input: child.stdout }).on("line", (line) => {
    const [total, max] = line.split(" ").map(Number);
    if (total) onSample({ total, max });
  });
  return () => child.kill();
}

/** Hasil akhir yang terlihat di tab; `null` selama masih memuat. */
const OUTCOME = `(() => {
  const pane = document.querySelector('[data-pane-group]');
  const text = pane.innerText;
  if (/too large to show/.test(text)) return "ditolak: terlalu besar";
  if (/more than 200 pages|too long to show/.test(text)) return "ditolak: dokumen terlalu panjang";
  if (/too big for the simple view/.test(text)) return "ditolak: terlalu besar untuk tampilan sederhana";
  if (/damaged|could not be previewed|can’t be shown/.test(text)) return "ditolak: rusak";
  if (pane.querySelector('button[aria-label="Zoom out"]:not([disabled])')) return "tampilan asli";
  if (/couldn't draw this document/.test(text) && !/Preparing Office preview/.test(text)) return "tampilan sederhana";
  return null;
})()`;

async function measureOne(spec) {
  if (freeMb() < 2048) return { spec, note: `dilewati: bebas ${freeMb()} MB` };
  if (existsSync(join(samples, spec))) take(spec);
  else execFileSync(python, ["-I", join(here, "34-18b-2-media-berkas.py"), garden, spec]);
  const name = readdirSync(garden).find((entry) => entry === spec || entry.startsWith(`${spec}.`));
  const row = { spec, fileMb: +(statSync(file(name)).size / 1048576).toFixed(2) };
  await withApp(spec, [], async ({ ev, openFile, pid, stop }) => {
    let base = null;
    let peak = null;
    let last = null;
    const stopSampler = sampler(pid, (sample) => {
      last = sample;
      if (peak) peak = { total: Math.max(peak.total, sample.total), max: Math.max(peak.max, sample.max) };
      if (freeMb() < 500) {
        row.note = "dihentikan: bebas di bawah 500 MB";
        stop();
      }
    });
    try {
      await sleep(6000);
      let started = 0;
      await openFile(file(name), async () => {
        await waitFor(() => last, 20_000);
        base = { ...last };
        peak = { ...last };
        started = Date.now();
      });
      row.outcome = await waitFor(() => ev(OUTCOME), 90_000);
      row.ms = Date.now() - started;
      await sleep(8000); // tata letak bertahap menyusul
      row.after = await ev(OUTCOME);
    } catch (error) {
      row.note ??= String(error.message).slice(0, 160);
    } finally {
      stopSampler();
      if (base && peak) Object.assign(row, { baseMb: base.total, peakMb: peak.total, peakProcessMb: peak.max });
    }
  });
  rmSync(file(name), { force: true });
  return row;
}

// ---------------------------------------------------------------- interaksi

async function interact() {
  const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-19b");
  mkdirSync(outDir, { recursive: true });
  const word = take("contoh.docx", "report.docx");
  const excel = take("contoh.xlsx", "sales.xlsx");
  const slides = take("contoh.pptx", "review.pptx");
  const semicolon = take("contoh.csv", "stock.csv");
  const codes = file("codes.csv");
  writeFileSync(codes, "code;name;price\n00127;Hose;1,5\n00128;Rake;2,5\n00129;Spade;12,0\n");
  const longWord = take("raksasa.docx", "long.docx"); // 474 halaman, di atas batas 200
  const bigExcel = take("besar.xlsx", "rows.xlsx");
  const badWord = take("rusak-xml.docx", "broken.docx");
  const badExcel = take("rusak-xml.xlsx", "broken.xlsx");
  const badSlides = take("rusak-xml.pptx", "broken.pptx");
  const cutWord = take("rusak-potong.docx", "cut.docx");
  const bombs = ["docx", "xlsx", "pptx"].map((ext) => take(`bom-xml.${ext}`, `bomb.${ext}`));
  const all = readdirSync(garden).map(file);
  const before = all.map(sha);

  await withApp("interact", [word, excel, semicolon, slides], async ({ page, ev, size, click, openFile, logged }) => {
    const PANE = `document.querySelector('[data-pane-group]')`;
    const DIALOG = `document.querySelector('[data-file-preview-dialog]')`;
    const button = (label, scope = PANE) => `${scope}?.querySelector('button[aria-label=${JSON.stringify(label)}]')`;
    const byText = (selector, text, scope = PANE) => `[...(${scope}?.querySelectorAll(${JSON.stringify(selector)}) ?? [])].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
    const has = (text, scope = PANE) => ev(`!!${scope}?.innerText.includes(${JSON.stringify(text)})`);
    const says = async (label, text, scope = PANE) => check(label, await waitFor(() => has(text, scope)), `tidak ada "${text}": ${await ev(`${scope}?.innerText.slice(-200)`)}`);
    const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    const theme = async (value) => {
      await ev(`(localStorage.setItem("works.theme", "${value}"), document.documentElement.dataset.theme = "${value}", window.works.desktop.setTheme("${value}"), true)`);
      await sleep(400);
    };
    /** Jumlah warna berbeda di area tampilan: kanvas kosong atau bidang polos nyaris satu warna. */
    const colors = async (scope) => {
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      return ev(`(async () => {
        const stage = ${scope}.querySelector('button[aria-label="Zoom in"]').closest('div.\\\\@container').firstElementChild.lastElementChild;
        const box = stage.getBoundingClientRect();
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob("${data}"), (c) => c.charCodeAt(0))]));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
        canvas.drawImage(bitmap, 0, 0);
        const pixels = canvas.getImageData(box.x, box.y, box.width, box.height).data;
        const seen = new Set();
        for (let i = 0; i < pixels.length; i += 16) seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
        return seen.size;
      })()`);
    };
    const drawn = async (label, scope = PANE) => {
      const ready = await waitFor(() => ev(`!!${button("Zoom out", scope)} && !${button("Zoom out", scope)}.disabled`), 60_000);
      check(`${label}: tampilan asli siap`, ready, await ev(`${scope}?.innerText.slice(0, 300)`));
      check(`${label}: tergambar`, ready && (await waitFor(async () => (await colors(scope)) > 8, 30_000)));
      await sleep(600);
    };
    const percent = (scope = PANE) => ev(`${button("Zoom in", scope)}.previousElementSibling.textContent`);
    const zooms = async (label, scope = PANE) => {
      const start = await percent(scope);
      await click(button("Zoom in", scope));
      check(`${label}: perbesar`, await waitFor(async () => parseInt(await percent(scope), 10) > parseInt(start, 10), 5_000), `${start} -> ${await percent(scope)}`);
      await click(button("Zoom out", scope));
      check(`${label}: perkecil`, await waitFor(async () => parseInt(await percent(scope), 10) <= parseInt(start, 10) + 1, 5_000), `${start} -> ${await percent(scope)}`);
    };
    /** Terang dan gelap di 1280 dan 720; tanpa gulir mendatar. */
    const shots = async (name, scope = PANE) => {
      for (const [mode, width, suffix] of [["light", 1280, "terang-1280"], ["dark", 1280, "gelap-1280"], ["light", 720, "terang-720"], ["dark", 720, "gelap-720"]]) {
        await size(width);
        await theme(mode);
        await sleep(1200); // kanvas digambar ulang
        check(`${name} ${suffix}: tanpa gulir mendatar`, await ev("document.scrollingElement.scrollWidth <= innerWidth"));
        const bar = await ev(`(() => { const e = ${button("Zoom in", scope)}; if (!e) return null; const r = e.getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && r.width > 0; })()`);
        if (bar !== null) check(`${name} ${suffix}: bilah bawah terlihat`, bar);
        await shot(`${name}-${suffix}`);
      }
      await size(1280);
      await theme("light");
    };
    // FP_ONLY="excel csv": hanya bagian itu.
    const only = (process.env.FP_ONLY ?? "").split(/\s+/).filter(Boolean);
    const section = async (name, work) => {
      if (only.length && !only.includes(name)) return;
      try {
        await work();
      } catch (error) {
        check(`${name}: skrip`, false, error.message);
        await shot(`gagal-${name}`);
      }
    };
    await theme("light");

    await section("word", async () => {
      await openFile(word);
      await drawn("Word");
      await says("Word: jumlah halaman", "3 pages");
      await zooms("Word");
      await shots("word");
    });
    await section("word-panjang", async () => {
      await openFile(longWord);
      const message = "This document is too long to show here. Open it in Word to read it.";
      check("Word panjang: ditolak dengan pesan jelas", await waitFor(() => has(message), 90_000), await ev(`${PANE}.innerText.slice(-200)`));
      await shot("word-panjang-terang-1280");
    });

    await section("excel", async () => {
      await openFile(excel);
      await drawn("Excel");
      const tab = (name) => byText('[role="tab"]', name, `${PANE}.querySelector('[role="tablist"][aria-label="Sheets"]')`);
      check("Excel: tab lembar", await ev(`!!${tab("Ringkasan")} && !!${tab("Data")}`));
      await shot("excel-grafik-terang-1280");
      await click(tab("Data"));
      check("Excel: pindah lembar", await waitFor(() => ev(`${tab("Data")}.getAttribute("aria-selected") === "true"`)));
      await sleep(800);
      await shot("excel-lembar-2-terang-1280");
      await click(tab("Ringkasan"));
      await zooms("Excel");
      await shots("excel");
    });
    await section("excel-besar", async () => {
      await openFile(bigExcel);
      await drawn("Excel 50 ribu baris");
      await shot("excel-50rb-terang-1280");
    });

    await section("csv", async () => {
      await openFile(codes);
      await drawn("CSV");
      await says("CSV: titik koma dikenali", "CSV · semicolon · UTF-8");
      await shots("csv");
      await click(`${button("Zoom in")}.closest('div.\\\\@container').firstElementChild.lastElementChild`); // fokus di tab, seperti pengguna
      for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "f", code: "KeyF", windowsVirtualKeyCode: 70, modifiers: 2 });
      check("CSV: Find in file memakai tabel teks dan 00127 tetap", await waitFor(() => ev(`[...${PANE}.querySelectorAll('table td')].some((td) => td.textContent === "00127")`), 10_000));
      await openFile(semicolon);
      await says("CSV contoh 34.19a: titik koma", "CSV · semicolon · UTF-8");
      await drawn("CSV contoh");
      await shot("csv-contoh-terang-1280");
    });

    await section("powerpoint", async () => {
      await openFile(slides);
      await drawn("PowerPoint");
      await says("PowerPoint: Slide 1 of 4", "Slide 1 of 4");
      check("PowerPoint: empat gambar kecil", (await ev(`${PANE}.querySelectorAll('nav[aria-label="Slides"] canvas').length`)) === 4);
      await click(button("Next slide"));
      await says("PowerPoint: maju", "Slide 2 of 4");
      await click(button("Previous slide"));
      await says("PowerPoint: mundur", "Slide 1 of 4");
      await click(`${PANE}.querySelector('nav[aria-label="Slides"] button[aria-label="Slide 4"]')`);
      await sleep(1500);
      await says("PowerPoint: lompat ke slide terakhir", "Slide 4 of 4");
      await shot("powerpoint-slide-4-terang-1280");
      await click(`${PANE}.querySelector('nav[aria-label="Slides"] button[aria-label="Slide 1"]')`);
      await zooms("PowerPoint");
      await shots("powerpoint");
    });

    await section("rusak", async () => {
      // XML rusak tidak bisa dibaca penampil mana pun untuk Word dan Excel: pesan galat, bukan layar kosong.
      for (const path of [badWord, badExcel]) {
        await openFile(path);
        await says(`${path.split("\\").pop()}: pesan galat`, "This file could not be previewed. It may be damaged");
      }
      await shot("rusak-pesan-terang-1280");
      await openFile(badSlides);
      await says("PowerPoint rusak: kembali ke tampilan sederhana", "Works couldn't draw this document as it looks in PowerPoint. This is a simple view.");
      await sleep(1500);
      await shot("rusak-powerpoint-terang-1280");
      await openFile(cutWord);
      await says("docx terpotong: ditolak dengan pesan", "damaged");
    });

    await section("bom", async () => {
      for (const path of bombs) {
        await openFile(path);
        await says(`${path.split("\\").pop()}: ditolak dengan pesan jelas`, "too large to show");
      }
      await shot("bom-terang-1280");
    });

    await section("modal", async () => {
      // Tab chat dengan lampiran; modal dibuka dari kartu berkas.
      await click(`[...document.querySelectorAll('[data-tab-id]')].find((e) => e.textContent.includes("Office"))`);
      await waitFor(() => ev(`document.querySelectorAll('[data-file-result]').length >= 4`));
      for (const [name, key, text] of [["report.docx", "word", "3 pages"], ["sales.xlsx", "excel", "Ringkasan"], ["stock.csv", "csv", "CSV · semicolon · UTF-8"], ["review.pptx", "powerpoint", "Slide 1 of 4"]]) {
        await click(`[...document.querySelectorAll('[data-file-result]')].find((e) => e.textContent.includes("${name}"))?.querySelector('button:last-of-type')`);
        await waitFor(() => ev(`!!${DIALOG}`), 8_000);
        await drawn(`modal ${key}`, DIALOG);
        await says(`modal ${key}: bilah bawah`, text, DIALOG);
        if (key === "word") {
          await click(byText("button", "Copy text", DIALOG));
          await says("modal word: Copy text", "Copied", DIALOG);
        }
        await shots(`modal-${key}`, DIALOG);
        for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        check(`modal ${key}: tutup dengan Escape`, await waitFor(() => ev(`!${DIALOG}`), 5_000));
      }
    });

    // Umpan: pelanggaran yang disengaja harus tertangkap, supaya angka 0 berarti.
    const violations = await ev("window.__csp");
    check("CSP: 0 pelanggaran", violations.length === 0 && logged.length === 0, [...violations, ...logged.slice(0, 3)].join(" | "));
    await ev(`fetch("https://canary.invalid/csp").catch(() => {})`);
    check("CSP: pencatat pelanggaran hidup", await waitFor(async () => (await ev("window.__csp.length")) > violations.length, 5_000));
  });

  const unexpected = outbound.filter((url) => !url.includes("canary.invalid"));
  check("jaringan: proxy pencatat hidup", outbound.some((url) => url.includes("canary.invalid")), outbound.join(" "));
  check("jaringan: 0 permintaan keluar", unexpected.length === 0, unexpected.join(" "));
  check("berkas asli tidak berubah (hash sama)", all.every((path, i) => sha(path) === before[i]));
}

try {
  if (measure.length) {
    for (const spec of measure) console.log(`UKUR ${JSON.stringify(await measureOne(spec))}`);
  } else {
    await interact();
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  proxy.close();
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((ok) => !ok).length;
  if (results.length) console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}
