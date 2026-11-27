/**
 * 25c.4 Pratinjau berkas di tengah (T5 + bingkai T4): uji interaksi Electron nyata, tema light / dark / tasku-light,
 * ukuran 1280x800, 720x800, 720x600. Memakai WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25c-4-pratinjau-tengah-interaksi.mjs docs/status/komparasi/bukti/fase-25c-4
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25c-4"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19254;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25c-4-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import base64, json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Laporan"})
cid = conv["id"]
fdir = db.files_dir() / "ai-generated" / cid
fdir.mkdir(parents=True, exist_ok=True)

# Minimal valid 2-page PDF
pdf_bytes = (
    b"%PDF-1.4\\n"
    b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\\n"
    b"2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj\\n"
    b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] >> endobj\\n"
    b"4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] >> endobj\\n"
    b"xref\\n0 5\\n0000000000 65535 f \\n0000000009 00000 n \\n0000000058 00000 n \\n0000000123 00000 n \\n0000000193 00000 n \\n"
    b"trailer << /Size 5 /Root 1 0 R >>\\nstartxref\\n263\\n%%EOF\\n"
)
(fdir / "Laporan_Q4.pdf").write_bytes(pdf_bytes)
md_text = "# Kalkulator\\n\\nJalankan \`python kalkulator.py\` untuk memulai."
(fdir / "README.md").write_text(md_text, encoding="utf-8")
# Valid 1x1 blue PNG
png_bytes = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
(fdir / "grafik.png").write_bytes(png_bytes)

artifacts = [
    {"type": "file", "name": "Laporan_Q4.pdf", "storage_path": f"ai-generated/{cid}/Laporan_Q4.pdf", "mime_type": "application/pdf", "size": len(pdf_bytes)},
    {"type": "file", "name": "README.md", "storage_path": f"ai-generated/{cid}/README.md", "mime_type": "text/markdown", "size": len(md_text.encode("utf-8"))},
    {"type": "file", "name": "grafik.png", "storage_path": f"ai-generated/{cid}/grafik.png", "mime_type": "image/png", "size": len(png_bytes)},
    {
        "type": "options-card",
        "title": "Approach Options",
        "options": [
            {"title": "Refactor bertahap", "description": "Risiko rendah · 3 hari", "bullets": ["Pecah per modul", "Tetap kompatibel"]},
            {"title": "Tulis ulang modul", "description": "Risiko tinggi · 8 hari", "bullets": ["Arsitektur bersih", "Butuh uji penuh"]},
            {"title": "Bungkus API lama", "description": "Risiko sedang · 5 hari", "bullets": ["Adapter tipis", "Cepat rilis"]},
        ],
    },
]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Ringkas laporan ini"})
asst = db.insert("messages", {
    "conversation_id": cid,
    "role": "assistant",
    "content": "Ringkasan ada di berkas terlampir.",
    "parent_id": u["id"],
    "artifacts": artifacts,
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
const report = { checks: {}, themes: {}, geometry: {} };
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

async function modalMetrics() {
  return ev(`(() => {
    const dlg = document.querySelector('[data-file-preview-dialog]');
    if (!dlg) return null;
    const r = dlg.getBoundingClientRect();
    const wcH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--window-controls-h')) || 48;
    const hScroll = document.documentElement.scrollWidth > window.innerWidth;
    const sheet = document.querySelector('[data-sheet]');
    const legacyText = (document.body.textContent || '').includes("This visual can't be shown.");
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      left: Math.round(r.left),
      right: Math.round(r.right),
      width: Math.round(r.width),
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      wcH,
      hScroll,
      hasLegacySheet: Boolean(sheet),
      legacyText,
      text: dlg.textContent?.slice(0, 240) ?? "",
    };
  })()`);
}

async function closeModal(viaEsc = false) {
  if (viaEsc) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  } else {
    await clickCenter(`document.querySelector('[data-file-preview-dialog] button[aria-label="Close"]')`);
  }
  return waitFor(() => ev(`!document.querySelector('[data-file-preview-dialog]')`), 5000);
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
  await waitFor(() => ev(`document.querySelectorAll('[data-file-result]').length >= 3`), 30000);

  const viewports = [
    { label: "1280", width: 1280, height: 800 },
    { label: "720", width: 720, height: 800 },
    { label: "720x600", width: 720, height: 600 },
  ];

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

    for (const vp of viewports) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(250);

      // 1. PDF modal dari kartu berkas Laporan_Q4.pdf
      const pdfClicked = await clickCenter(`[...document.querySelectorAll('[data-file-result]')].find((el) => el.textContent?.includes('Laporan_Q4.pdf'))?.querySelector('button:last-of-type')`);
      check(`${theme}/${vp.label}: klik Preview PDF`, pdfClicked);
      await waitFor(() => ev(`document.querySelector('[data-file-preview-dialog]')?.textContent?.includes('Page 1 / 2')`), 8000);
      await sleep(200);
      const pdfM = await modalMetrics();
      report.geometry[`${theme}-${vp.label}-pdf`] = pdfM;
      check(`${theme}/${vp.label}: PDF modal tengah di bawah 48px tanpa panel kanan`, pdfM && pdfM.top >= pdfM.wcH && pdfM.bottom <= pdfM.innerHeight && !pdfM.hScroll && !pdfM.hasLegacySheet && !pdfM.legacyText, pdfM);

      // Interaksi halaman PDF: klik Next page -> Page 2 / 2
      await clickCenter(`document.querySelector('[data-file-preview-dialog] button[aria-label="Next page"]')`);
      const page2 = await waitFor(() => ev(`document.querySelector('[data-file-preview-dialog]')?.textContent?.includes('Page 2 / 2')`), 3000);
      check(`${theme}/${vp.label}: PDF Next page -> Page 2 / 2`, Boolean(page2));

      if (vp.label === "1280" || vp.label === "720") {
        await shot(`${theme}-${vp.label}-pdf`);
      }
      check(`${theme}/${vp.label}: tutup PDF modal`, Boolean(await closeModal(vp.label !== "1280")));

      // Di 1280, uji juga Markdown, Image, dan Artifact (Approach Options dari rail Files)
      if (vp.label === "1280") {
        // 2. Markdown (Preview -> Source)
        const mdClicked = await clickCenter(`[...document.querySelectorAll('[data-file-result]')].find((el) => el.textContent?.includes('README.md'))?.querySelector('button:last-of-type')`);
        check(`${theme}/1280: klik Preview Markdown`, mdClicked);
        await waitFor(() => ev(`!!document.querySelector('[data-file-preview-dialog] [role="radio"]')`), 8000);
        await sleep(200);
        if (theme === "light") await shot(`${theme}-1280-md`);
        await clickCenter(`[...document.querySelectorAll('[data-file-preview-dialog] [role="radio"]')].find((el) => el.textContent?.trim() === 'Source')`);
        const srcActive = await waitFor(() => ev(`[...document.querySelectorAll('[data-file-preview-dialog] [role="radio"]')].find((el) => el.textContent?.trim() === 'Source')?.getAttribute('aria-checked') === 'true'`), 3000);
        check(`${theme}/1280: Markdown toggle Source`, Boolean(srcActive));
        check(`${theme}/1280: tutup Markdown modal`, Boolean(await closeModal(true)));

        // 3. Image (Zoom in 100% -> 125%)
        const imgClicked = await clickCenter(`[...document.querySelectorAll('[data-file-result]')].find((el) => el.textContent?.includes('grafik.png'))?.querySelector('button:last-of-type')`);
        check(`${theme}/1280: klik Preview Image`, imgClicked);
        await waitFor(() => ev(`document.querySelector('[data-file-preview-dialog]')?.textContent?.includes('100%')`), 8000);
        await sleep(200);
        await clickCenter(`document.querySelector('[data-file-preview-dialog] button[aria-label="Zoom in"]')`);
        const zoomed = await waitFor(() => ev(`document.querySelector('[data-file-preview-dialog]')?.textContent?.includes('125%')`), 3000);
        check(`${theme}/1280: Image Zoom in -> 125%`, Boolean(zoomed));
        if (theme === "light") await shot(`${theme}-1280-img`);
        check(`${theme}/1280: tutup Image modal`, Boolean(await closeModal(false)));

        // 4. Artifact (Approach Options dari Session rail Files)
        const railClosed = await ev(`document.querySelector('[data-rail-toggle]')?.getAttribute('aria-pressed') === 'false'`);
        if (railClosed) {
          await clickCenter(`document.querySelector('[data-rail-toggle]')`);
          await waitFor(() => ev(`document.querySelector('[data-session-rail]')?.getAttribute('data-state') === 'open'`), 5000);
          await sleep(300);
        }
        const filesClosed = await ev(`document.querySelector('section[aria-label="Files"]')?.getAttribute('data-state') === 'closed'`);
        if (filesClosed) {
          await clickCenter(`document.querySelector('section[aria-label="Files"] button[aria-expanded]')`);
          await waitFor(() => ev(`document.querySelector('section[aria-label="Files"]')?.getAttribute('data-state') === 'open'`), 5000);
          await sleep(300);
        }
        const artClicked = await clickCenter(`[...document.querySelectorAll('section[aria-label="Files"] button')].find((el) => el.textContent?.includes('Approach Options'))`);
        check(`${theme}/1280: klik Approach Options di rail Files`, artClicked);
        await waitFor(() => ev(`document.querySelector('[data-file-preview-dialog]')?.textContent?.includes('Refactor bertahap')`), 8000);
        await sleep(200);
        const artM = await modalMetrics();
        check(`${theme}/1280: Artifact dirender penuh tanpa 'This visual can't be shown.'`, artM && !artM.hasLegacySheet && !artM.legacyText && artM.text.includes("Refactor bertahap"), artM);
        if (theme === "light" || theme === "dark") await shot(`${theme}-1280-artifact`);
        check(`${theme}/1280: tutup Artifact modal`, Boolean(await closeModal(false)));
      }
    }
  }

  const bgs = new Set(Object.values(report.themes).map((t) => t.bg));
  check("tiga tema punya latar berbeda", bgs.size === 3, report.themes);
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25c-4.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan
  }
}

if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
