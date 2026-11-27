/**
 * fix-preview-checkpoint (irisan 3, UI): uji interaksi Electron nyata (1 sesi) pada 3 tema (light, dark, tasku-light)
 * dan ukuran 1280x800 & 720x800.
 * Memverifikasi:
 * 1) Klik PDF hasil run_shell dari chip chat -> FilePreviewModal (iframe PDF, Page N / M, Download, Open, tanpa Diff/Request revision).
 * 2) Klik PDF hasil run_shell tanpa FileArtifact (match === null, A1) dari rail Files & rail Changes -> FilePreviewModal via
 *    GET /api/checkpoints/{id}/content (iframe PDF, Page N / M, Download, Open, tanpa Diff/Request revision, stabil >10 detik).
 * 3) Klik berkas teks dari rail Changes (B1) -> DiffPreviewModal khusus (ChatDiffView, hunk terbalik @@ -0,0 +1,N @@, Copy & Open,
 *    tanpa Download dokumen / Request revision).
 * Memakai WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/fix-preview-checkpoint-interaksi.mjs docs/status/komparasi/bukti/fix-preview-checkpoint
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fix-preview-checkpoint"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19261;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-fix-preview-checkpoint-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import os, sys, uuid
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import audit, db, checkpoints

db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()

work_dir = Path(os.environ["WORKS_DATA_DIR"]) / "work"
work_dir.mkdir(parents=True, exist_ok=True)
audit.add_folder(str(work_dir), "readwrite")

def make_pdf(target: Path, title: str):
    try:
        from reportlab.pdfgen import canvas
        c = canvas.Canvas(str(target))
        c.drawString(72, 720, f"{title} - Halaman 1")
        c.showPage()
        c.drawString(72, 720, f"{title} - Halaman 2")
        c.showPage()
        c.save()
    except Exception:
        # Minimal valid 2-page PDF without NUL bytes
        raw = (
            "%PDF-1.4\\n"
            "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\\n"
            "2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj\\n"
            "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\\n"
            "4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\\n"
            "%%EOF\\n"
        )
        target.write_bytes(raw.encode("ascii"))

conv = db.insert("conversations", {"title": "Uji Checkpoint Preview"})
cid = conv["id"]

# 1. PDF dengan FileArtifact (muncul di chip chat + rail Files/Changes)
pdf_chip = work_dir / "Kalkulator_Advance_Python.pdf"
make_pdf(pdf_chip, "Kalkulator Advance Python")
ai_dir = Path(os.environ["WORKS_DATA_DIR"]) / "files" / "ai-generated" / cid
ai_dir.mkdir(parents=True, exist_ok=True)
stored_name = f"{uuid.uuid4().hex}.pdf"
(ai_dir / stored_name).write_bytes(pdf_chip.read_bytes())
storage_path = f"ai-generated/{cid}/{stored_name}"

# 2. PDF checkpoint-only tanpa FileArtifact (match === null, jalur A1)
pdf_cp = work_dir / "Laporan_Checkpoint_Only.pdf"
make_pdf(pdf_cp, "Laporan Checkpoint Only")

# 3. Berkas teks untuk jalur diff khusus (B1)
py_file = work_dir / "kalkulator.py"
py_file.write_text("def add(a: int, b: int) -> int:\\n    return a + b\\n\\nprint(add(2, 3))\\n", encoding="utf-8")

task_id = f"task-{uuid.uuid4().hex[:8]}"
checkpoints.record_created([str(pdf_chip), str(pdf_cp)], tool="run_shell", conversation_id=cid, task_id=task_id)
checkpoints.record_created([str(py_file)], tool="write_file", conversation_id=cid, task_id=task_id)

u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Buat PDF kalkulator dan skrip Python"})
asst = db.insert("messages", {
    "conversation_id": cid,
    "role": "assistant",
    "content": "Berkas PDF dan skrip kalkulator sudah dibuat.",
    "parent_id": u["id"],
    "artifacts": [
        {
            "type": "file",
            "name": "Kalkulator_Advance_Python.pdf",
            "mime_type": "application/pdf",
            "size": pdf_chip.stat().st_size,
            "storage_path": storage_path,
        }
    ],
})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], cid))
print(cid)
`;

const convId = execFileSync(python, ["-c", seedCode], {
  env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  encoding: "utf8",
}).trim().split(/\r?\n/).pop();

const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, themes: {}, stability: {} };
const failures = [];
const consoleErrors = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi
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

async function clickCenter(sel) {
  const pt = await ev(`(() => {
    const el = ${sel};
    if (!el) return null;
    el.scrollIntoView?.({ block: "center" });
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!pt) return false;
  await mouse("mouseMoved", pt.x, pt.y, 0);
  await mouse("mousePressed", pt.x, pt.y);
  await mouse("mouseReleased", pt.x, pt.y, 0);
  return true;
}

async function closeModal() {
  await clickCenter(`document.querySelector('[data-file-preview-dialog] button[aria-label="Close"]')`);
  return waitFor(() => ev(`!document.querySelector('[data-file-preview-dialog]')`), 5000);
}

async function ensureRailAndCard(cardLabel) {
  const railClosed = await ev(`document.querySelector('[data-rail-toggle]')?.getAttribute('aria-pressed') === 'false'`);
  if (railClosed) {
    await clickCenter(`document.querySelector('[data-rail-toggle]')`);
    await waitFor(() => ev(`document.querySelector('[data-session-rail]')?.getAttribute('data-state') === 'open'`), 5000);
    await sleep(250);
  }
  const cardClosed = await ev(`document.querySelector('section[aria-label="${cardLabel}"]')?.getAttribute('data-state') === 'closed'`);
  if (cardClosed) {
    await clickCenter(`document.querySelector('section[aria-label="${cardLabel}"] button[aria-expanded]')`);
    await waitFor(() => ev(`document.querySelector('section[aria-label="${cardLabel}"]')?.getAttribute('data-state') === 'open'`), 5000);
    await sleep(250);
  }
}

async function inspectPdfModal() {
  return ev(`(() => {
    const dlg = document.querySelector('[data-file-preview-dialog]');
    if (!dlg) return null;
    const iframe = dlg.querySelector('iframe');
    const text = dlg.textContent || '';
    const buttons = [...dlg.querySelectorAll('button')].map((b) => (b.textContent || b.getAttribute('aria-label') || '').trim());
    return {
      hasIframe: Boolean(iframe),
      iframeSrc: iframe?.getAttribute('src') || '',
      hasPageIndicator: /Page\\s+\\d+\\s*\\/\\s*\\d+/.test(text),
      hasDownload: buttons.some((b) => b === 'Download'),
      hasOpen: buttons.some((b) => b === 'Open'),
      hasDiff: /\\bDiff\\b/.test(text),
      hasRequestRevision: buttons.some((b) => /Request revision/i.test(b)),
      hScroll: document.documentElement.scrollWidth > window.innerWidth,
    };
  })()`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 60000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      consoleErrors.push(evt.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "error");
    }
    if (evt.method === "Runtime.exceptionThrown") {
      consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exception");
    }
  });

  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`localStorage.setItem("works.railOpen", "1")`);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  await waitFor(
    () =>
      ev(
        `[...document.querySelectorAll('[data-file-result]')].some((el) => (el.textContent || '').includes('Kalkulator_Advance_Python.pdf'))`,
      ),
    30000,
  );

  await page.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(300);

  for (const theme of ["light", "dark", "tasku-light"]) {
    await ev(`(async () => {
      localStorage.setItem("works.theme", ${JSON.stringify(theme)});
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    })()`);
    await sleep(300);
    const themeInfo = await ev(`({
      theme: document.documentElement.dataset.theme,
      bg: getComputedStyle(document.body).backgroundColor,
    })`);
    report.themes[theme] = themeInfo;
    check(`tema ${theme} aktif`, themeInfo.theme === theme, themeInfo);

    // 1. Klik PDF dari chip chat (Kalkulator_Advance_Python.pdf, [data-file-result])
    const clickedChip = await clickCenter(`
      (() => {
        const card = [...document.querySelectorAll('[data-file-result]')]
          .find((el) => (el.textContent || '').includes('Kalkulator_Advance_Python.pdf'));
        if (!card) return null;
        return [...card.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Preview') || card;
      })()
    `);
    check(`${theme}: klik PDF chip chat`, clickedChip);
    const chipReady = await waitFor(
      () => ev(`!!document.querySelector('[data-file-preview-dialog] iframe')`),
      10000,
    );
    const chipInfo = chipReady ? await inspectPdfModal() : null;
    check(
      `${theme}: PDF chip tampil iframe + Page N/M + Download + Open tanpa Diff/Request revision`,
      Boolean(
        chipInfo &&
          chipInfo.hasIframe &&
          chipInfo.hasPageIndicator &&
          chipInfo.hasDownload &&
          chipInfo.hasOpen &&
          !chipInfo.hasDiff &&
          !chipInfo.hasRequestRevision &&
          !chipInfo.hScroll,
      ),
      chipInfo,
    );
    if (theme === "light") await shot("light-1280-pdf-chip");
    check(`${theme}: tutup modal chip`, Boolean(await closeModal()));

    // 2. Klik PDF tanpa FileArtifact (match === null, A1) dari rail Files
    await ensureRailAndCard("Files");
    const clickedFilesPdf = await clickCenter(`
      [...document.querySelectorAll('section[aria-label="Files"] button')]
        .find((b) => (b.textContent || '').includes('Laporan_Checkpoint_Only.pdf'))
    `);
    check(`${theme}: klik PDF checkpoint-only dari rail Files`, clickedFilesPdf);
    const filesPdfReady = await waitFor(
      () => ev(`!!document.querySelector('[data-file-preview-dialog] iframe')`),
      10000,
    );
    const filesPdfInfo = filesPdfReady ? await inspectPdfModal() : null;
    check(
      `${theme}: PDF rail Files (A1) tampil iframe + Page N/M + Download + Open tanpa Diff/Request revision`,
      Boolean(
        filesPdfInfo &&
          filesPdfInfo.hasIframe &&
          filesPdfInfo.hasPageIndicator &&
          filesPdfInfo.hasDownload &&
          filesPdfInfo.hasOpen &&
          !filesPdfInfo.hasDiff &&
          !filesPdfInfo.hasRequestRevision &&
          !filesPdfInfo.hScroll,
      ),
      filesPdfInfo,
    );

    // Uji stabilitas >10 detik (>2 siklus poll 4 detik) pada tema light
    if (theme === "light") {
      await ev(`(() => {
        const dlg = document.querySelector('[data-file-preview-dialog]');
        const iframe = dlg?.querySelector('iframe');
        window.__pdfWatcher?.observer?.disconnect();
        const st = { iframeRef: iframe, remounts: 0 };
        const obs = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.removedNodes) {
              if (n === st.iframeRef || (n.nodeType === 1 && n.contains(st.iframeRef))) {
                st.remounts += 1;
              }
            }
          }
        });
        obs.observe(dlg, { childList: true, subtree: true });
        st.observer = obs;
        window.__pdfWatcher = st;
      })()`);
      await sleep(10500);
      const stable = await ev(`(() => {
        const st = window.__pdfWatcher;
        st?.observer?.disconnect();
        const cur = document.querySelector('[data-file-preview-dialog] iframe');
        return {
          sameIframeNode: Boolean(st && cur && cur === st.iframeRef),
          iframeConnected: Boolean(st?.iframeRef?.isConnected),
          remounts: st?.remounts ?? -1,
        };
      })()`);
      report.stability.pdf = stable;
      check(
        "light: PDF modal stabil >10 detik tanpa kedipan/remount iframe",
        Boolean(stable && stable.sameIframeNode && stable.iframeConnected && stable.remounts === 0),
        stable,
      );
    }

    await shot(`${theme}-1280-pdf-rail`);

    if (theme === "light") {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 720,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(250);
      const vp720 = await inspectPdfModal();
      check("light/720x800: PDF modal tanpa horizontal scroll", Boolean(vp720 && vp720.hasIframe && !vp720.hScroll), vp720);
      await shot("light-720x800-pdf-rail");
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(200);
    }
    check(`${theme}: tutup modal PDF rail Files`, Boolean(await closeModal()));

    // 3. Klik PDF tanpa FileArtifact dari rail Changes (A1) & berkas teks dari rail Changes (B1)
    await ensureRailAndCard("Changes");
    if (theme === "light") {
      const clickedChangesPdf = await clickCenter(`
        [...document.querySelectorAll('section[aria-label="Changes"] button')]
          .find((b) => (b.textContent || '').includes('Laporan_Checkpoint_Only.pdf'))
      `);
      check("light: klik PDF checkpoint-only dari rail Changes", clickedChangesPdf);
      const changesPdfReady = await waitFor(
        () => ev(`!!document.querySelector('[data-file-preview-dialog] iframe')`),
        10000,
      );
      const changesPdfInfo = changesPdfReady ? await inspectPdfModal() : null;
      check(
        "light: PDF rail Changes (A1) tampil iframe + Page N/M + Download + Open tanpa Diff/Request revision",
        Boolean(
          changesPdfInfo &&
            changesPdfInfo.hasIframe &&
            changesPdfInfo.hasPageIndicator &&
            changesPdfInfo.hasDownload &&
            changesPdfInfo.hasOpen &&
            !changesPdfInfo.hasDiff &&
            !changesPdfInfo.hasRequestRevision,
        ),
        changesPdfInfo,
      );
      check("light: tutup modal PDF rail Changes", Boolean(await closeModal()));
    }

    // 4. Klik berkas teks kalkulator.py dari rail Changes -> DiffPreviewModal (B1)
    const clickedText = await clickCenter(`
      [...document.querySelectorAll('section[aria-label="Changes"] button')]
        .find((b) => (b.textContent || '').includes('kalkulator.py'))
    `);
    check(`${theme}: klik kalkulator.py dari rail Changes`, clickedText);
    const diffReady = await waitFor(
      () => ev(`!!document.querySelector('[data-file-preview-dialog] [role="group"][aria-label="Proposed changes"]')`),
      10000,
    );
    const diffInfo = diffReady
      ? await ev(`(() => {
          const dlg = document.querySelector('[data-file-preview-dialog]');
          const text = dlg?.textContent || '';
          const buttons = [...(dlg?.querySelectorAll('button') || [])].map((b) => (b.textContent || b.getAttribute('aria-label') || '').trim());
          return {
            hasDiffView: !!dlg?.querySelector('[role="group"][aria-label="Proposed changes"]'),
            hasAddedCode: text.includes('1+def add(a: int, b: int) -> int:'),
            hasCopy: buttons.includes('Copy'),
            hasOpen: buttons.includes('Open'),
            hasDownload: buttons.includes('Download'),
            hasExport: buttons.includes('Export'),
            hasRequestRevision: buttons.some((b) => /Request revision/i.test(b)),
            hScroll: document.documentElement.scrollWidth > window.innerWidth,
          };
        })()`)
      : null;
    check(
      `${theme}: diff teks tampil di DiffPreviewModal (B1) dengan hunk terbalik & tanpa toolbar dokumen`,
      Boolean(
        diffInfo &&
          diffInfo.hasDiffView &&
          diffInfo.hasAddedCode &&
          diffInfo.hasCopy &&
          diffInfo.hasOpen &&
          !diffInfo.hasDownload &&
          !diffInfo.hasExport &&
          !diffInfo.hasRequestRevision &&
          !diffInfo.hScroll,
      ),
      diffInfo,
    );
    await shot(`${theme}-1280-text-diff`);
    if (theme === "light") {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 720,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(250);
      const vpDiff = await ev(`({
        hasDiffView: !!document.querySelector('[data-file-preview-dialog] [role="group"][aria-label="Proposed changes"]'),
        hScroll: document.documentElement.scrollWidth > window.innerWidth,
      })`);
      check("light/720x800: diff modal tanpa horizontal scroll", Boolean(vpDiff.hasDiffView && !vpDiff.hScroll), vpDiff);
      await shot("light-720x800-text-diff");
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(200);
    }
    check(`${theme}: tutup modal diff`, Boolean(await closeModal()));
  }

  check("0 console/page error", consoleErrors.length === 0, consoleErrors);
} finally {
  report.consoleErrors = consoleErrors;
  report.failures = failures;
  writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika masih terkunci sesaat
  }
}

if (failures.length > 0) {
  console.error(`\nGAGAL (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nSEMUA PEMERIKSAAN LULUS.");
