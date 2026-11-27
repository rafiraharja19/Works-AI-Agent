/**
 * 25c.8 Tooltip side chat di bawah (T9): uji interaksi Electron nyata, tema light / dark / tasku-light,
 * ukuran 1280x800, 720x800, 720x600. Memakai WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25c-8-tooltip-side-chat-interaksi.mjs docs/status/komparasi/bukti/fase-25c-8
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25c-8"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19258;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25c-8-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Seed satu percakapan dengan pesan user + assistant di WORKS_DATA_DIR terisolasi.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Tooltip Side Chat"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Halo"})
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Halo! Ada yang bisa dibantu hari ini?", "parent_id": u["id"]})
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

const mouse = (type, x, y, buttons = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    buttons,
    clickCount: 1,
  });

async function hoverButton(ariaLabel) {
  const pt = await ev(`(() => {
    const el = document.querySelector('[data-side-chat] button[aria-label=${JSON.stringify(ariaLabel)}]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!pt) return false;
  await mouse("mouseMoved", 10, 10, 0);
  await sleep(80);
  await mouse("mouseMoved", pt.x, pt.y, 0);
  return true;
}

async function measureTooltip(ariaLabel, settledOnly = false) {
  return ev(`(() => {
    const btn = document.querySelector('[data-side-chat] button[aria-label=${JSON.stringify(ariaLabel)}]');
    const tip = [...document.querySelectorAll('[role="tooltip"]')].find((el) => el.textContent?.trim() === ${JSON.stringify(ariaLabel)});
    const content = tip?.closest('[data-side]') ?? null;
    if (!btn || !content) return null;
    if (${settledOnly}) {
      const running = content.getAnimations?.().some((a) => a.playState === 'running');
      if (running) return null;
    }
    const br = btn.getBoundingClientRect();
    const tr = content.getBoundingClientRect();
    const wcH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--window-controls-h')) || 48;
    return {
      side: content.getAttribute('data-side'),
      btnTop: Math.round(br.top),
      btnBottom: Math.round(br.bottom),
      tipTop: Math.round(tr.top),
      tipBottom: Math.round(tr.bottom),
      tipLeft: Math.round(tr.left),
      tipRight: Math.round(tr.right),
      innerWidth: window.innerWidth,
      wcH,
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
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.body.innerText.includes("Halo! Ada yang bisa dibantu")`), 30000);

  // Buka panel Side Chat lewat shortcut nyata Ctrl+;
  await page.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: ";",
    code: "Semicolon",
    modifiers: 2, // Ctrl
    windowsVirtualKeyCode: 186,
  });
  await page.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: ";",
    code: "Semicolon",
    modifiers: 2,
    windowsVirtualKeyCode: 186,
  });
  const sideChatOpened = await waitFor(() => ev(`!!document.querySelector('[data-side-chat]')`), 10000);
  check("panel Side Chat terbuka via Ctrl+;", Boolean(sideChatOpened));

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

      // Uji semua tombol header side chat yang tampil pada viewport ini
      const labels = ["New side chat", "Expand", "Side Chat layout", "Close Side Chat panel"];
      for (const label of labels) {
        const present = await ev(`!!document.querySelector('[data-side-chat] button[aria-label=${JSON.stringify(label)}]')`);
        if (!present) continue;

        const hovered = await hoverButton(label);
        check(`${theme}/${vp.label}/${label}: hover tombol`, hovered);
        const metrics = await waitFor(() => measureTooltip(label, true), 3000);
        report.geometry[`${theme}-${vp.label}-${label}`] = metrics;

        check(
          `${theme}/${vp.label}/${label}: tooltip di bawah tombol & bebas strip 48px`,
          metrics &&
            metrics.side === "bottom" &&
            metrics.tipTop >= metrics.btnBottom &&
            metrics.tipTop >= metrics.wcH &&
            metrics.tipLeft >= 0 &&
            metrics.tipRight <= metrics.innerWidth &&
            !metrics.hScroll,
          metrics,
        );

        // Tangkap screenshot paritas mockup T9 saat hover "New side chat"
        if (label === "New side chat" && (vp.label !== "720x600" || theme === "light")) {
          await shot(`${theme}-${vp.label}`);
        }
      }

      // Pindahkan pointer keluar agar tooltip tertutup sebelum viewport/tema berikutnya
      await mouse("mouseMoved", 10, 10, 0);
      await sleep(100);
    }
  }

  const bgs = new Set(Object.values(report.themes).map((t) => t.bg));
  check("tiga tema punya latar berbeda", bgs.size === 3, report.themes);
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25c-8.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
