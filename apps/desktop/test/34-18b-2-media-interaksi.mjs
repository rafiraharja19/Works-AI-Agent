/**
 * Uji 34.18b-2 di Electron nyata lewat CDP: tab berkas untuk gambar, PDF, Word, Excel, dan PowerPoint.
 * Data dan folder uji SEMENTARA, berkas uji dibuat sendiri; tidak menyentuh %APPDATA%\Works.
 *
 *   node test/34-18b-2-media-interaksi.mjs        (butuh `npm run build -w @works/ui`; FP_OUT = folder tangkapan layar)
 *   FP_MEASURE="png-5 pdf-5 xlsx-5" node test/34-18b-2-media-interaksi.mjs   (ukur memori dan beku, satu berkas per aplikasi)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { freemem, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { connectBrowser, freePort, listTargets, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const measure = (process.env.FP_MEASURE ?? "").split(/\s+/).filter(Boolean);
const MIN_FREE_MB = 700;
const freeMb = () => Math.round(freemem() / 1048576);

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fpm-ui-")));
const garden = join(temp, "Garden");
const outside = join(temp, "Backup");
for (const dir of [garden, outside]) mkdirSync(dir);
const generate = (dir, ...specs) => execFileSync(python, ["-I", join(here, "34-18b-2-media-berkas.py"), dir, ...specs], { stdio: ["ignore", "inherit", "inherit"] });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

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

/** Satu aplikasi Electron dengan data sementara sendiri; `run` mendapat halaman dan pembantunya. */
async function withApp(label, pick, run) {
  const dataDir = join(temp, `data-${label}`);
  mkdirSync(dataDir);
  const seed = `import sys; sys.path.insert(0, sys.argv[1])
from store import audit
audit.add_folder(sys.argv[2], "read")`;
  execFileSync(python, ["-I", "-c", seed, agentDir, garden], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });
  const port = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_TEST_PICK_PATH: pick, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: process.env.FP_LOG ? "inherit" : "ignore" });
  const exited = new Promise((done) => electron.once("exit", done));
  // hanya pohon proses yang dijalankan skrip ini
  const stop = () => {
    if (electron.exitCode !== null) return;
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(electron.pid), "/t", "/f"], { stdio: "ignore" });
      else electron.kill();
    } catch {
      /* taskkill gagal bila satu anak sudah mati lebih dulu; pohonnya tetap dimatikan */
    }
  };
  try {
    const page = await waitForPage(port);
    const ev = (expression) => page.evaluate(expression);
    await waitFor(() => ev("!!window.works?.desktop?.files && !!document.querySelector('button[aria-label=\"New tab\"]')"));

    const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const clickAt = async (x, y) => {
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    };
    const click = async (selector) => {
      // Posisi harus diam dulu: daftar "New tab" bergeser saat daftar shell selesai dimuat, dan klik bisa meleset.
      let last = "";
      const box = await waitFor(async () => {
        const now = await ev(`(() => { const e = ${selector}; if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
        const same = now && JSON.stringify(now) === last;
        last = JSON.stringify(now);
        if (!same) await sleep(200);
        return same ? now : null;
      }, 20_000);
      await clickAt(box.x, box.y);
    };
    const button = (name) => `document.querySelector('button[aria-label=${JSON.stringify(name).replaceAll("\\", "\\\\")}]')`;
    const byText = (selector, text) => `[...document.querySelectorAll('${selector}')].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
    const hasText = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);

    /** Buka lewat kotak "New tab": jalur diketik, lalu pilih "Open file". `before` jalan tepat sebelum klik. */
    const openFile = async (path, before) => {
      await click(`document.querySelector('[data-pane-group] button[aria-label="New tab"]')`);
      await waitFor(() => ev("document.activeElement?.tagName === 'INPUT'"), 10_000).catch(async (error) => {
        if (process.env.FP_FAIL) writeFileSync(join(process.env.FP_FAIL, "newtab.png"), Buffer.from((await page.send("Page.captureScreenshot")).data, "base64"));
        console.log(`  catatan fokus: ${await ev("document.activeElement?.outerHTML.slice(0, 160)")}`);
        throw error;
      });
      await page.send("Input.insertText", { text: path });
      const option = `[...document.querySelectorAll('[role="option"], [role="menuitem"], button')].find((e) => e.textContent.includes(${JSON.stringify(`Open file: ${path}`)}))`;
      await waitFor(() => ev(`!!(${option})`), 10_000);
      await before?.();
      await click(option);
    };

    return await run({ port, page, ev, size, click, clickAt, button, byText, hasText, openFile, pid: electron.pid, stop });
  } finally {
    stop();
    await exited;
  }
}

/** Ekspresi yang benar bila berkas sudah tampil (atau ditolak dengan pesan). */
const shown = (name) => {
  const extension = name.split(".").pop();
  const label = JSON.stringify(name);
  const ready = {
    png: `[...document.images].some((i) => i.alt === ${label} && i.complete && i.naturalWidth)`,
    pdf: `!!document.querySelector('iframe[title=' + ${JSON.stringify(label)} + ']')`,
    docx: `!!document.querySelector('iframe[title=' + ${JSON.stringify(label)} + ']')`,
    xlsx: `!!document.querySelector('[data-pane-group] table td')`,
    pptx: `[...document.querySelectorAll('article h3')].some((h) => h.textContent === 'Slide 1')`,
  }[extension];
  return `(${ready}) || /too large to show|could not be previewed|can’t be shown|damaged/.test(document.body.innerText)`;
};

/** Sampel memori pohon proses Electron (MB) lewat satu PowerShell yang hidup selama pengukuran. */
function sampler(pid, onSample) {
  const script = `$root = ${pid}
while ($true) {
  $all = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -Property ProcessId,ParentProcessId,PrivatePageCount,WorkingSetSize
  $ids = @{}; $ids[[int]$root] = 1
  do { $added = 0; foreach ($p in $all) { if ($ids.ContainsKey([int]$p.ParentProcessId) -and -not $ids.ContainsKey([int]$p.ProcessId)) { $ids[[int]$p.ProcessId] = 1; $added = 1 } } } while ($added)
  $private = 0; $working = 0
  foreach ($p in $all) { if ($ids.ContainsKey([int]$p.ProcessId)) { $private += $p.PrivatePageCount; $working += $p.WorkingSetSize } }
  [Console]::Out.WriteLine("$([int]($private / 1MB)) $([int]($working / 1MB))")
  Start-Sleep -Milliseconds 100
}`;
  const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  createInterface({ input: child.stdout }).on("line", (line) => {
    const [priv, working] = line.split(" ").map(Number);
    if (priv) onSample({ priv, working, free: freeMb() });
  });
  return () => child.kill();
}

async function measureOne(spec) {
  if (freeMb() < MIN_FREE_MB) return { spec, note: `dilewati: bebas ${freeMb()} MB` };
  generate(garden, spec);
  const name = readdirSync(garden).find((file) => file.startsWith(`${spec}.`));
  const path = join(garden, name);
  const row = { spec, fileMb: +(statSync(path).size / 1048576).toFixed(1) };
  try {
    await withApp(spec, path, async ({ port, page, ev, openFile, pid, stop }) => {
      const browser = await connectBrowser(port);
      let base = null;
      let peak = null;
      let last = null;
      let minFree = Infinity;
      let aborted = false;
      const stopSampler = sampler(pid, (sample) => {
        last = sample;
        minFree = Math.min(minFree, sample.free);
        if (peak) peak = { priv: Math.max(peak.priv, sample.priv), working: Math.max(peak.working, sample.working) };
        if (sample.free < MIN_FREE_MB && !aborted) {
          aborted = true;
          stop();
        }
      });
      let pinging = false;
      let mainGap = 0;
      try {
        await sleep(6000); // aplikasi tenang
        await openFile(path, async () => {
          await waitFor(() => last, 20_000);
          base = { ...last };
          peak = { ...last };
          await ev(`(window.__gap = 0, window.__start = 0, (() => { let at = performance.now(); const tick = () => { const now = performance.now(); window.__gap = Math.max(window.__gap, now - at); at = now; setTimeout(tick, 16); }; tick(); })(), addEventListener("pointerdown", () => (window.__start = performance.now()), { once: true, capture: true }), new MutationObserver((_, o) => { if (${shown(name)}) { o.disconnect(); window.__done = performance.now(); } }).observe(document.body, { subtree: true, childList: true }), true)`);
          pinging = true;
          void (async () => {
            while (pinging) {
              const at = Date.now();
              await browser.send("Browser.getVersion").catch(() => (pinging = false));
              mainGap = Math.max(mainGap, Date.now() - at);
              await sleep(30);
            }
          })();
        });
        row.showMs = await waitFor(() => ev("window.__done && Math.round(window.__done - window.__start)"), 180_000);
        await sleep(6000); // tata letak iframe dan penampil PDF menyusul
        row.freezeMs = Math.round(await ev("window.__gap"));
        row.mainMs = mainGap;
        row.message = await ev(`(document.body.innerText.match(/This file is too large to show|could not be previewed|This file can’t be shown here|This file is damaged/) ?? [""])[0]`);
        if (process.env.FP_FAIL) writeFileSync(join(process.env.FP_FAIL, `${spec}.png`), Buffer.from((await page.send("Page.captureScreenshot")).data, "base64"));
      } catch (error) {
        row.note = aborted ? `dihentikan: bebas di bawah ${MIN_FREE_MB} MB` : String(error.message).slice(0, 120);
        if (process.env.FP_FAIL && !aborted) writeFileSync(join(process.env.FP_FAIL, `${spec}.png`), Buffer.from((await page.send("Page.captureScreenshot")).data, "base64"));
      } finally {
        pinging = false;
        stopSampler();
        browser.close();
        if (base && peak) {
          row.addPrivateMb = peak.priv - base.priv;
          row.addWorkingMb = peak.working - base.working;
        }
        row.minFreeMb = minFree;
      }
    });
  } finally {
    rmSync(path, { force: true });
  }
  return row;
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
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((r) => !r.ok).length;
  if (results.length) console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}

async function interact() {
  const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-18b-2");
  mkdirSync(outDir, { recursive: true });
  generate(garden, "contoh", "docx-teks-3");
  const file = (name) => join(garden, name);
  const signature = Buffer.from("89504e470d0a1a0a", "hex");
  writeFileSync(file("broken.png"), Buffer.concat([signature, Buffer.from("not an image")]));
  writeFileSync(file("broken.pdf"), "%PDF-1.7\nnot a document");
  writeFileSync(file("cut.docx"), readFileSync(file("plan.docx")).subarray(0, 900));
  execFileSync(python, ["-I", "-c", "import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1],'w')\nz.writestr('xl/workbook.xml','<not-a-workbook')\nz.close()", file("broken.xlsx")]);
  writeFileSync(file("huge.png"), signature);
  truncateSync(file("huge.png"), 51 * 1048576);
  const old = join(outside, "old-plan.png");
  writeFileSync(old, readFileSync(file("garden.png")));

  await withApp("interact", old, async ({ port, page, ev, size, click, clickAt, button, byText, hasText, openFile }) => {
    const events = [];
    // Iframe PDF memuat blob-nya sendiri (blob:, about:blank); yang dicari hanya dialog dan permintaan keluar.
    page.on((event) => {
      if (/javascriptDialogOpening/.test(event.method)) events.push(`dialog ${event.params.message}`);
      if (/frame(Requested|Started)Navigati/.test(event.method) && /^(https?|file):/.test(event.params.url)) events.push(`navigasi ${event.params.url}`);
    });
    const theme = async (value) => {
      await ev(`(localStorage.setItem("works.theme", "${value}"), document.documentElement.dataset.theme = "${value}", window.works.desktop.setTheme("${value}"), true)`);
      await sleep(400);
    };
    const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    const noScroll = async (label) => {
      const wide = await ev(`(() => { const out = []; if (document.scrollingElement.scrollWidth > innerWidth) out.push("halaman"); const head = ${button("More actions")}?.parentElement; if (head && head.scrollWidth > head.clientWidth) out.push("kepala berkas"); return out; })()`);
      check(`${label}: tanpa gulir mendatar`, wide.length === 0, wide.join(", "));
    };
    /** Terang 1280, gelap 1280, terang 720, dan cek 720x600. */
    const shots = async (name) => {
      for (const [mode, width, height, suffix] of [["light", 1280, 800, "terang-1280"], ["dark", 1280, 800, "gelap-1280"], ["light", 720, 800, "terang-720"], ["light", 720, 600, null]]) {
        await size(width, height);
        await theme(mode);
        await sleep(900); // penampil PDF menata ulang halamannya
        await noScroll(`${name} ${width}x${height} ${mode}`);
        if (suffix) await shot(`${name}-${suffix}`);
      }
      await size(1280, 800);
      await theme("light");
    };
    const rect = (selector) => ev(`(() => { const e = ${selector}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom, inner: innerHeight }; })()`);
    const fills = async (label, selector) => {
      const box = await rect(selector);
      check(`${label}: mengisi tinggi tab`, box && box.inner - box.bottom <= 2 && box.height > box.inner * 0.75, JSON.stringify(box));
    };
    const shows = (name, ready) => waitFor(() => ev(ready), 30_000).then(() => check(`${name} tampil`, true), async () => (await shot("gagal"), check(`${name} tampil`, false)));
    const says = async (label, text) => check(label, await waitFor(() => hasText(text), 20_000).catch(() => false), text);

    await size(1280, 800);
    await theme("light");

    // Gambar: bilah zoom.
    const img = `document.querySelector('img[alt="garden.png"]')`;
    await openFile(file("garden.png"));
    await shows("gambar", `!!${img}?.naturalWidth`);
    await says("gambar: ukuran piksel di bilah", "1600 × 1000");
    const label = () => ev(`${button("Zoom in")}.previousElementSibling.textContent`);
    check("gambar: mulai Fit dan muat di tab", (await label()) === "Fit" && (await ev(`${img}.clientWidth`)) < 1600, `${await label()} ${await ev(`${img}.clientWidth`)}`);
    const bar = await rect(`${button("Zoom in")}.parentElement`);
    check("bilah zoom menempel di bawah", bar && bar.inner - bar.bottom <= 1, JSON.stringify(bar));
    await shots("gambar");
    await click(button("Actual size"));
    check("ukuran asli 100%", (await label()) === "100%" && (await ev(`${img}.clientWidth`)) === 1600, `${await label()} ${await ev(`${img}.clientWidth`)}`);
    await shot("gambar-100-terang-1280");
    await click(button("Zoom in"));
    check("perbesar ke 125%", (await label()) === "125%" && (await ev(`${img}.clientWidth`)) === 2000, await label());
    await click(button("Zoom out"));
    await click(button("Zoom out"));
    check("perkecil ke 75%", (await label()) === "75%", await label());
    await click(button("Fit to window"));
    check("kembali Fit", (await label()) === "Fit", await label());

    // Muat ulang otomatis lalu dihapus.
    await sleep(700);
    execFileSync(python, ["-I", "-c", "import sys\nfrom PIL import Image\nImage.new('RGB',(900,600),(40,90,160)).save(sys.argv[1])", file("garden.png")]);
    await says("gambar: muat ulang otomatis", "900 × 600");
    await sleep(700);
    rmSync(file("garden.png"));
    await says("gambar dihapus: keterangan", "deleted from disk");
    check("gambar dihapus: versi terakhir tetap", await ev(`${img}?.naturalWidth === 900`));
    await shot("dihapus-terang-1280");

    // PDF: JavaScript tidak jalan, tautan tidak memindahkan jendela.
    const pdf = `document.querySelector('iframe[title="plan.pdf"]')`;
    events.length = 0;
    await openFile(file("plan.pdf"));
    await shows("PDF", `!!${pdf}`);
    await sleep(8000);
    check("PDF: JavaScript dan tautan tidak bereaksi sendiri", events.length === 0, events.join(" | "));
    await fills("PDF", pdf);
    await shots("pdf");
    await size(1280, 1400); // tautan ada di bawah halaman pertama
    await sleep(2500);
    const box = await rect(pdf);
    const findLinks = async () => {
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    return ev(`(async () => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob("${data}"), (c) => c.charCodeAt(0))]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      canvas.drawImage(bitmap, 0, 0);
      const box = ${JSON.stringify(box)};
      const pixels = canvas.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const lines = [];
      for (let y = Math.ceil(box.y) + 60; y < box.bottom; y += 1) {
        const xs = [];
        for (let x = Math.ceil(box.x) + 310; x < box.x + box.width; x += 1) { // lewati gambar kecil di bilah samping
          const i = (y * bitmap.width + x) * 4;
          if (pixels[i] < 70 && pixels[i + 1] < 70 && pixels[i + 2] > 150) xs.push(x);
        }
        if (!xs.length) continue;
        const last = lines.at(-1);
        if (last && y - last.bottom <= 4) Object.assign(last, { bottom: y, left: Math.min(last.left, xs[0]), right: Math.max(last.right, xs.at(-1)) });
        else lines.push({ top: y, bottom: y, left: xs[0], right: xs.at(-1) });
      }
      return lines.filter((l) => l.right - l.left > 40).map((l) => ({ x: (l.left + l.right) / 2, y: (l.top + l.bottom) / 2 }));
    })()`);
    };
    const links = await waitFor(async () => {
      const found = await findLinks();
      return found.length >= 2 && found;
    }, 20_000).catch(() => []);
    check("PDF: dua tautan terlihat", links.length >= 2, JSON.stringify(links));
    const targets = (await listTargets(port)).filter((t) => t.type === "page").length;
    for (const [index, what] of [[0, "web"], [1, "berkas lokal"]]) {
      if (!links[index]) continue;
      events.length = 0;
      await clickAt(links[index].x, links[index].y);
      await sleep(4000);
      // Tautan web sampai ke jendela utama (bukti klik kena) lalu dibatalkan `will-navigate`; tautan file: ditahan penampil PDF sendiri.
      if (index === 0) check("PDF: klik tautan web meminta navigasi", events.some((e) => e.includes("planting-guide")), events.join(" | "));
      else console.log(`  catatan tautan ${what}: ${events.join(" | ") || "tidak ada permintaan navigasi"}`);
      check(`PDF: klik tautan ${what} tidak memindahkan jendela`, (await ev(`location.href.startsWith("app://works/") && !!${pdf}`)) && (await listTargets(port)).filter((t) => t.type === "page").length === targets);
    }

    await size(1280, 800);

    // Word.
    const word = `document.querySelector('iframe[title="plan.docx"]')`;
    await openFile(file("plan.docx"));
    await shows("Word", `!!${word}`);
    await sleep(800);
    await fills("Word", word);
    await shots("word");
    // Klik tautan di dokumen: isi pratinjau harus tetap ada. Iframe sandbox punya proses dan target CDP sendiri.
    const inFrame = async (expression) => {
      const target = (await listTargets(port)).find((t) => t.type === "iframe");
      if (!target) return null;
      const socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((ok, fail) => (socket.addEventListener("open", ok), socket.addEventListener("error", fail)));
      const reply = new Promise((ok) => socket.addEventListener("message", (m) => ok(JSON.parse(m.data))));
      socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
      const { result } = await reply;
      socket.close();
      return result?.result?.value;
    };
    const link = await inFrame(`(() => { const a = [...document.links, ...document.querySelectorAll("a")].find((e) => e.textContent === "Open the planting guide"); if (!a) return null; const r = a.getBoundingClientRect(); return { href: a.getAttribute("href"), x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    check("Word: tautan ada di pratinjau, tanpa href", !!link && link.href === null, JSON.stringify(link));
    if (link) {
      const area = await rect(word);
      await clickAt(area.x + link.x, area.y + link.y);
      await sleep(2500);
      const text = await inFrame(`document.body.innerText`);
      check("Word: klik tautan tidak mengosongkan pratinjau", !!text?.includes("Four raised beds"), String(text).slice(0, 80));
      await shot("word-sesudah-klik-tautan");
    }

    // Excel: tab lembar, diingat setelah muat ulang.
    const sheetTab = (name) => byText('[role="tablist"][aria-label="Sheets"] [role="tab"]', name);
    const firstCell = () => ev(`document.querySelector('[data-pane-group] table tbody td')?.textContent`);
    await openFile(file("harvest.xlsx"));
    await shows("Excel", `!!${sheetTab("Seeds")}`);
    check("Excel: lembar pertama", (await firstCell()) === "Harvest 1", await firstCell());
    await click(sheetTab("Seeds"));
    check("Excel: pindah lembar", (await firstCell()) === "Seeds 1", await firstCell());
    const tabs = await rect(`document.querySelector('[role="tablist"][aria-label="Sheets"]')`);
    check("Excel: tab lembar terlihat di layar", tabs && tabs.bottom <= tabs.inner && tabs.height > 0, JSON.stringify(tabs));
    await click(button("Reload from disk"));
    await sleep(1500);
    check("Excel: lembar diingat setelah muat ulang", (await firstCell()) === "Seeds 1", await firstCell());
    await shots("excel");

    // PowerPoint.
    await openFile(file("season.pptx"));
    await shows("PowerPoint", `[...document.querySelectorAll('article h3')].some((h) => h.textContent === 'Slide 8')`);
    await shots("powerpoint");

    // Rusak dan terlalu besar. Tombol "Open with default app" tidak diklik: itu membuka aplikasi milik komputer ini.
    const hasButton = (text) => ev(`!!${byText("button", text)}`);
    await openFile(file("broken.png"));
    await says("PNG rusak", "This file is damaged");
    await shot("galat-gambar-rusak");
    await openFile(file("cut.docx"));
    await says("docx terpotong", "It is damaged, or its content does not match the .docx extension.");
    await openFile(file("broken.xlsx"));
    await says("xlsx rusak", "This file could not be previewed. It may be damaged or password protected.");
    await shot("galat-excel-rusak");
    await openFile(file("broken.pdf"));
    await shows("PDF rusak (pesan penampil)", `!!document.querySelector('iframe[title="broken.pdf"]')`);
    await sleep(3000);
    await shot("galat-pdf-rusak");
    await openFile(file("huge.png"));
    await says("gambar 51 MB", "Works shows files up to 50 MB.");
    await openFile(file("docx-teks-3.docx"));
    await says("docx penuh teks", "It has too much content to show here.");
    check("penolakan menawarkan aplikasi bawaan", await hasButton("Open with default app"));
    await shot("galat-terlalu-besar");

    // Di luar folder: pilih lewat dialog, lalu cabut.
    await openFile(old);
    await says("di luar folder", "This file is outside your folders");
    await click(byText("button", "Choose file…"));
    await shows("berkas pilihan", `!!document.querySelector('img[alt="old-plan.png"]')?.naturalWidth`);
    await click(button("More actions"));
    await waitFor(() => ev(`!!${byText('[role="menuitem"]', "Stop showing this file")}`), 10_000);
    await shot("menu-cabut-terang-1280");
    await click(byText('[role="menuitem"]', "Stop showing this file"));
    await says("cabut izin: isi hilang", "This file is outside your folders");
    check("cabut izin: gambar tidak tampil", await ev(`!document.querySelector('img[alt="old-plan.png"]')`));
  });
}
