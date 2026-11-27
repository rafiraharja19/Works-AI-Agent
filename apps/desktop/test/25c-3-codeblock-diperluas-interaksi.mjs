/**
 * 25c.3 Code block diperluas (T4): uji interaksi Electron nyata, tema light / dark / tasku-light,
 * ukuran 1280x800, 720x800, 720x600. Memakai WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25c-3-codeblock-diperluas-interaksi.mjs docs/status/komparasi/bukti/fase-25c-3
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25c-3"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19253;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25c-3-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Seed satu percakapan dengan code block Python 60 baris (paritas mockup T4) di WORKS_DATA_DIR terisolasi.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Kalkulator Python"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Buatkan kalkulator Python lengkap"})
lines = []
for i in range(60):
    if i == 0:
        lines.append("def hitung(a, b, op):")
    elif i % 6 == 1:
        lines.append(f'    if op == "{"+-*/%^"[i % 6]}":')
    elif i % 6 == 2:
        lines.append(f"        return a {'+-*/%'[i % 5]} b")
    else:
        lines.append(f"    # langkah {i}")
body = "Berikut kodenya:\\n\\n\`\`\`python title=\\"kalkulator.py\\"\\n" + "\\n".join(lines) + "\\n\`\`\`"
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": body, "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
print(conv["id"])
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
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('button[aria-label^="Expand:"]')`), 30000);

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

      // Buka modal code block lewat klik tombol Expand nyata
      const opened = await clickCenter(`document.querySelector('button[aria-label^="Expand:"]')`);
      check(`${theme}/${vp.label}: klik Expand`, opened);
      await waitFor(() => ev(`!!document.querySelector('[data-chat-code-dialog]')`), 5000);
      await sleep(250);

      const metrics = await ev(`(() => {
        const dlg = document.querySelector('[data-chat-code-dialog]');
        if (!dlg) return null;
        const r = dlg.getBoundingClientRect();
        const directBtns = [...dlg.children].filter((el) => el.tagName === 'BUTTON').length;
        const closeBtns = [...dlg.querySelectorAll('button[aria-label="Close"]')];
        const closeBtn = closeBtns[0] ?? null;
        const copyBtn = dlg.querySelector('button[aria-label="Copy code"]');
        const cr = closeBtn?.getBoundingClientRect() ?? null;
        const cpr = copyBtn?.getBoundingClientRect() ?? null;
        const closeColor = closeBtn ? getComputedStyle(closeBtn).color : null;
        const copyColor = copyBtn ? getComputedStyle(copyBtn).color : null;
        const wcH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--window-controls-h')) || 48;
        const hScroll = document.documentElement.scrollWidth > window.innerWidth;
        return {
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          height: Math.round(r.height),
          innerHeight: window.innerHeight,
          wcH,
          directBtns,
          closeCount: closeBtns.length,
          sameRowParent: !!closeBtn && !!copyBtn && closeBtn.parentElement === copyBtn.parentElement,
          yDelta: cr && cpr ? Math.abs(cr.top - cpr.top) : 999,
          hDelta: cr && cpr ? Math.abs(cr.height - cpr.height) : 999,
          sameColor: !!closeColor && closeColor === copyColor,
          hScroll,
        };
      })()`);

      report.geometry[`${theme}-${vp.label}`] = metrics;
      check(`${theme}/${vp.label}: tepi atas modal di bawah strip 48px`, metrics && metrics.top >= metrics.wcH, metrics);
      check(`${theme}/${vp.label}: modal muat di viewport tanpa scroll horizontal`, metrics && metrics.bottom <= metrics.innerHeight && !metrics.hScroll, metrics);
      check(`${theme}/${vp.label}: tanpa X Radix + X ToolbarButton sejajar & sewarna`, metrics && metrics.directBtns === 0 && metrics.closeCount === 1 && metrics.sameRowParent && metrics.yDelta <= 2 && metrics.hDelta <= 2 && metrics.sameColor, metrics);

      if (vp.label !== "720x600" || theme === "light") {
        await shot(`${theme}-${vp.label}`);
      }

      // Tutup lewat klik X ToolbarButton di 1280, atau Escape di 720
      if (vp.label === "1280") {
        await clickCenter(`document.querySelector('[data-chat-code-dialog] button[aria-label="Close"]')`);
      } else {
        await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      }
      const closed = await waitFor(() => ev(`!document.querySelector('[data-chat-code-dialog]')`), 5000);
      check(`${theme}/${vp.label}: modal tertutup`, Boolean(closed));
    }
  }

  // Pastikan warna latar tiga tema benar-benar berbeda
  const bgs = new Set(Object.values(report.themes).map((t) => t.bg));
  check("tiga tema punya latar berbeda", bgs.size === 3, report.themes);
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25c-3.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika masih terkunci sebentar
  }
}

if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
