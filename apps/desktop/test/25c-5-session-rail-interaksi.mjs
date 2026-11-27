/**
 * 25c.5 Session rail (T6: border 1 px --border-strong, Created by AI dari checkpoints existed=false,
 * Changes inline +/−, klik berkas -> modal tengah 25c.4): uji interaksi Electron nyata di light, dark, tasku-light,
 * ukuran 1280x800, 720x800, 720x600. Memakai WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25c-5-session-rail-interaksi.mjs docs/status/komparasi/bukti/fase-25c-5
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25c-5"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19255;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25c-5-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import audit, checkpoints, db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()

ws = Path(os.environ["WORKS_DATA_DIR"]) / "workspace"
ws.mkdir(parents=True, exist_ok=True)
audit.add_allowed_folder(str(ws), "readwrite") if hasattr(audit, "add_allowed_folder") else db.insert("allowed_folders", {"path": audit.normalize(str(ws)), "access": "readwrite"})

conv = db.insert("conversations", {"title": "Kalkulator Python"})
cid = conv["id"]

# Siapkan berkas lama README.md lalu snapshot sebelum diubah (existed=1)
readme = ws / "README.md"
readme.write_text("# Kalkulator\\nVersi lama.\\n", encoding="utf-8")
calc = ws / "kalkulator.py"
pdf = ws / "Kalkulator_Advance_Python.pdf"

checkpoints.snapshot([readme, calc, pdf], tool="write_file", conversation_id=cid, task_id="turn-1", channel="desktop")

# Tulis isi baru setelah snapshot
readme.write_text("# Kalkulator\\n\\nJalankan \`python kalkulator.py\`.\\nMendukung operasi dasar.\\n", encoding="utf-8")
calc.write_text("def tambah(a, b):\\n    return a + b\\n\\nif __name__ == '__main__':\\n    print(tambah(2, 3))\\n", encoding="utf-8")
pdf_bytes = (
    b"%PDF-1.4\\n"
    b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\\n"
    b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\\n"
    b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] >> endobj\\n"
    b"xref\\n0 4\\n0000000000 65535 f \\n0000000009 00000 n \\n0000000058 00000 n \\n0000000115 00000 n \\n"
    b"trailer << /Size 4 /Root 1 0 R >>\\nstartxref\\n185\\n%%EOF\\n"
)
pdf.write_bytes(pdf_bytes)

fdir = db.files_dir() / "ai-generated" / cid
fdir.mkdir(parents=True, exist_ok=True)
(fdir / "Kalkulator_Advance_Python.pdf").write_bytes(pdf_bytes)
(fdir / "kalkulator.py").write_text(calc.read_text(encoding="utf-8"), encoding="utf-8")

artifacts = [
    {"type": "file", "name": "Kalkulator_Advance_Python.pdf", "storage_path": f"ai-generated/{cid}/Kalkulator_Advance_Python.pdf", "mime_type": "application/pdf", "size": len(pdf_bytes)},
    {"type": "file", "name": "kalkulator.py", "storage_path": f"ai-generated/{cid}/kalkulator.py", "mime_type": "text/x-python", "size": calc.stat().st_size},
]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Buatkan kalkulator Python dan PDF dokumentasinya"})
asst = db.insert("messages", {
    "conversation_id": cid,
    "role": "assistant",
    "content": "Kalkulator Python dan dokumentasi PDF sudah dibuat di folder kerja.",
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

async function setWindowSize(width, height) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`window.innerWidth === ${width}`), 5000);
  await sleep(250);
}

async function setTheme(theme) {
  await ev(`(async () => {
    document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    localStorage.setItem('works.theme', ${JSON.stringify(theme)});
    await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
  })()`);
  await sleep(150);
  return ev(`({
    theme: document.documentElement.getAttribute('data-theme'),
    bg: getComputedStyle(document.body).backgroundColor,
    borderStrong: getComputedStyle(document.documentElement).getPropertyValue('--border-strong').trim(),
  })`);
}

async function railMetrics() {
  return ev(`(() => {
    const rail = document.querySelector('[data-session-rail]');
    if (!rail) return null;
    const cards = Array.from(rail.querySelectorAll('section[aria-label]')).map((sec) => {
      const cs = getComputedStyle(sec);
      return {
        label: sec.getAttribute('aria-label'),
        state: sec.getAttribute('data-state'),
        borderTopWidth: cs.borderTopWidth,
        borderTopColor: cs.borderTopColor,
        hasBorderRailClass: sec.className.includes('border-rail'),
      };
    });
    const hScroll = document.documentElement.scrollWidth > window.innerWidth;
    const changesCard = rail.querySelector('section[aria-label="Changes"]');
    const filesCard = rail.querySelector('section[aria-label="Files"]');
    return {
      cards,
      hScroll,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      changesText: changesCard ? changesCard.textContent : '',
      filesText: filesCard ? filesCard.textContent : '',
      hasViewChangesBtn: Boolean(changesCard && Array.from(changesCard.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === 'View changes')),
      hasUndoAllBtn: Boolean(changesCard && Array.from(changesCard.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === 'Undo all')),
    };
  })()`);
}

try {
  const target = await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 60000);
  if (!target) throw new Error("Target halaman app://works/ Electron tidak muncul");
  page = await connectPage(port);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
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
  await ev(`(() => {
    localStorage.setItem('works.setup.skipped', '1');
    localStorage.setItem('works.sessionRail', '1');
    location.hash = '#/chat?c=' + ${JSON.stringify(convId)};
  })()`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete"`), 15000);
  await setWindowSize(1280, 800);

  // Tunggu percakapan dan Session rail dengan kartu Changes & Files muncul
  const ready = await waitFor(
    () => ev(`Boolean(document.querySelector('[data-session-rail] section[aria-label="Changes"]') && document.querySelector('[data-session-rail] section[aria-label="Files"]'))`),
    25000,
  );
  check("rail_and_cards_visible", Boolean(ready));

  // Buka kartu Changes dan Files di rail
  await clickCenter(`document.querySelector('[data-session-rail] section[aria-label="Changes"] > div > button')`);
  await clickCenter(`document.querySelector('[data-session-rail] section[aria-label="Files"] > div > button')`);
  await waitFor(() => ev(`(() => {
    const c = document.querySelector('[data-session-rail] section[aria-label="Changes"]');
    const f = document.querySelector('[data-session-rail] section[aria-label="Files"]');
    return c?.getAttribute('data-state') === 'open' && f?.getAttribute('data-state') === 'open' && (c.textContent || '').includes('README.md') && (c.textContent || '').includes('+');
  })()`), 10000);
  await sleep(300);

  // 1. Cek tiga tema di 1280x800
  const EXPECTED_BORDER = {
    light: "rgba(60, 60, 67, 0.4)",
    dark: "rgba(84, 84, 88, 0.9)",
    "tasku-light": "rgba(26, 22, 16, 0.24)",
  };
  const themeBgs = {};
  for (const theme of ["light", "dark", "tasku-light"]) {
    const info = await setTheme(theme);
    themeBgs[theme] = info.bg;
    report.themes[theme] = info;
    const m = await railMetrics();
    report.geometry[`${theme}_1280`] = m;
    check(`theme_${theme}_applied`, info.theme === theme, info);
    check(
      `border_1px_${theme}_1280`,
      m.cards.length >= 2 && m.cards.every((c) => {
        const w = parseFloat(c.borderTopWidth);
        return w >= 0.75 && w <= 1.25 && c.borderTopColor === EXPECTED_BORDER[theme] && c.hasBorderRailClass;
      }),
      m.cards,
    );
    check(`hscroll_0_${theme}_1280`, !m.hScroll, { innerWidth: m.innerWidth, scrollWidth: m.scrollWidth });
    if (theme === "light") {
      check("files_created_by_ai_from_checkpoints", m.filesText.includes("Created by AI") && m.filesText.includes("kalkulator.py") && m.filesText.includes("Kalkulator_Advance_Python.pdf") && !m.filesText.includes("README.md"), m.filesText);
      check("changes_inline_rows_and_stats", m.changesText.includes("README.md") && m.changesText.includes("kalkulator.py") && m.changesText.includes("New") && /\+\d+/.test(m.changesText), m.changesText);
      check("changes_no_view_changes_button", !m.hasViewChangesBtn);
      check("changes_has_undo_all_button", m.hasUndoAllBtn);
    }
    await shot(`rail-${theme}-1280`);
  }
  check("themes_distinct_bg", new Set(Object.values(themeBgs)).size === 3, themeBgs);

  // 2. Uji klik berkas di Changes -> membuka modal tengah 25c.4 (bukan dialog File changes lama)
  await setTheme("light");
  await clickCenter(`Array.from(document.querySelectorAll('[data-session-rail] section[aria-label="Changes"] button')).find((b) => (b.textContent || '').includes('README.md'))`);
  const modalFromChanges = await waitFor(() => ev(`(() => {
    const dlg = document.querySelector('[data-file-preview-dialog]');
    if (!dlg) return null;
    const oldDlg = Array.from(document.querySelectorAll('[role="dialog"]')).find((d) => !d.hasAttribute('data-file-preview-dialog') && (d.textContent || '').includes('File changes'));
    return { title: dlg.textContent?.slice(0, 120), hasOldDialog: Boolean(oldDlg) };
  })()`), 8000);
  check("changes_click_opens_25c4_modal", Boolean(modalFromChanges && !modalFromChanges.hasOldDialog && modalFromChanges.title.includes("README.md")), modalFromChanges);
  await shot("modal-from-changes-light-1280");
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(() => ev(`!document.querySelector('[data-file-preview-dialog]')`), 5000);

  // 3. Uji klik berkas buatan AI di Files -> membuka modal tengah 25c.4 (PDF)
  await clickCenter(`Array.from(document.querySelectorAll('[data-session-rail] section[aria-label="Files"] button')).find((b) => (b.textContent || '').includes('Kalkulator_Advance_Python.pdf'))`);
  const modalFromFiles = await waitFor(() => ev(`(() => {
    const dlg = document.querySelector('[data-file-preview-dialog]');
    return dlg ? { title: dlg.textContent?.slice(0, 120) } : null;
  })()`), 8000);
  check("files_created_by_ai_click_opens_25c4_modal", Boolean(modalFromFiles && modalFromFiles.title.includes("Kalkulator_Advance_Python.pdf")), modalFromFiles);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(() => ev(`!document.querySelector('[data-file-preview-dialog]')`), 5000);

  // 4. Cek lebar 720 (720x800 tiga tema + 720x600 light)
  await setWindowSize(720, 800);
  // Di 720 rail overlay: pastikan terbuka
  const railOpen720 = await ev(`Boolean(document.querySelector('[data-session-rail]'))`);
  if (!railOpen720) {
    await clickCenter(`document.querySelector('[data-rail-toggle]')`);
    await waitFor(() => ev(`Boolean(document.querySelector('[data-session-rail] section[aria-label="Changes"]'))`), 5000);
  }
  await sleep(300);
  for (const theme of ["light", "dark", "tasku-light"]) {
    await setTheme(theme);
    const m = await railMetrics();
    report.geometry[`${theme}_720x800`] = m;
    check(
      `border_1px_${theme}_720x800`,
      m && m.cards.every((c) => {
        const w = parseFloat(c.borderTopWidth);
        return w >= 0.75 && w <= 1.25 && c.borderTopColor === EXPECTED_BORDER[theme] && c.hasBorderRailClass;
      }),
      m?.cards,
    );
    check(`hscroll_0_${theme}_720x800`, m && !m.hScroll, { innerWidth: m?.innerWidth, scrollWidth: m?.scrollWidth });
    await shot(`rail-${theme}-720`);
  }

  await setWindowSize(720, 600);
  await setTheme("light");
  const m600 = await railMetrics();
  report.geometry["light_720x600"] = m600;
  check("hscroll_0_light_720x600", m600 && !m600.hScroll, { innerWidth: m600?.innerWidth, scrollWidth: m600?.scrollWidth });

  report.consoleErrors = consoleErrors;
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  const total = Object.keys(report.checks).length;
  console.log(`\nRingkasan: ${total - failures.length}/${total} lulus`);
  if (failures.length > 0) {
    console.error("Gagal:\n" + failures.join("\n"));
    process.exitCode = 1;
  }
} finally {
  try {
    page?.close();
  } catch {
    // abaikan
  }
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // folder temp boleh dibersihkan nanti
  }
}
