/**
 * fix-preview-kedip (irisan 1): uji interaksi Electron nyata pada 3 tema (light, dark, tasku-light).
 * Membuka modal pratinjau dokumen berisi blok diff panjang, menggulir konten, lalu membiarkannya terbuka >10 detik
 * (>2 siklus polling 4 detik) untuk memastikan 0 remount <pre data-code-view> dan posisi gulir tetap utuh.
 * Memakai WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/fix-preview-kedip-interaksi.mjs docs/status/komparasi/bukti/fix-preview-kedip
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fix-preview-kedip"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19260;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-fix-preview-kedip-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Uji Pratinjau Stabil"})
cid = conv["id"]

diff_lines = ["--- a/src/preview.ts", "+++ b/src/preview.ts", "@@ -1,80 +1,80 @@"]
for i in range(1, 81):
    diff_lines.append(f"-const oldValue{i} = {i};")
    diff_lines.append(f"+const newValue{i} = {i * 2};")

extra_sections = "\\n\\n".join(
    f"## Bagian {i}\\n\\nRingkasan verifikasi pratinjau dokumen bagian {i} untuk memastikan tinggi konten melampaui tinggi jendela modal."
    for i in range(1, 16)
)
doc_content = "# Perubahan Pratinjau\\n\\n\`src/preview.ts\`\\n\\n\`\`\`diff\\n" + "\\n".join(diff_lines) + "\\n\`\`\`\\n\\n" + extra_sections + "\\n"

artifacts = [
    {
        "type": "document",
        "title": "Patch Pratinjau",
        "content": doc_content,
    },
]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Tampilkan diff perubahan"})
asst = db.insert("messages", {
    "conversation_id": cid,
    "role": "assistant",
    "content": "Berikut ringkasan perubahan yang dapat dibuka di modal pratinjau.",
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
  await waitFor(() => ev(`(document.body.textContent || '').includes('Patch Pratinjau')`), 30000);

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

    // Pastikan rail & kartu Files terbuka, lalu buka modal pratinjau dokumen "Patch Pratinjau"
    const railClosed = await ev(`document.querySelector('[data-rail-toggle]')?.getAttribute('aria-pressed') === 'false'`);
    if (railClosed) {
      await clickCenter(`document.querySelector('[data-rail-toggle]')`);
      await waitFor(() => ev(`document.querySelector('[data-session-rail]')?.getAttribute('data-state') === 'open'`), 5000);
      await sleep(250);
    }
    const filesClosed = await ev(`document.querySelector('section[aria-label="Files"]')?.getAttribute('data-state') === 'closed'`);
    if (filesClosed) {
      await clickCenter(`document.querySelector('section[aria-label="Files"] button[aria-expanded]')`);
      await waitFor(() => ev(`document.querySelector('section[aria-label="Files"]')?.getAttribute('data-state') === 'open'`), 5000);
      await sleep(250);
    }
    const opened = await clickCenter(`
      [...document.querySelectorAll('section[aria-label="Files"] button')]
        .find((b) => b.textContent?.includes('Patch Pratinjau'))
    `);
    check(`${theme}: klik buka modal Patch Pratinjau`, opened);

    const hasPre = await waitFor(
      () => ev(`!!document.querySelector('[data-file-preview-dialog] pre[data-code-view]')`),
      10000,
    );
    check(`${theme}: <pre data-code-view> tampil di modal`, Boolean(hasPre));

    // Tunggu highlight Shiki awal selesai sebelum pasang pengamat
    await sleep(500);

    // Gulir kontainer modal dan pasang pengamat remount <pre data-code-view>
    const setupInfo = await ev(`(() => {
      const dlg = document.querySelector('[data-file-preview-dialog]');
      if (!dlg) return null;
      const pre = dlg.querySelector('pre[data-code-view]');
      const scroller =
        [...dlg.querySelectorAll('*')].find((d) => {
          const ov = getComputedStyle(d).overflowY;
          return (ov === 'auto' || ov === 'scroll') && d.scrollHeight > d.clientHeight + 20;
        }) || dlg;
      scroller.scrollTop = Math.min(240, Math.max(0, scroller.scrollHeight - scroller.clientHeight));
      const initialScrollTop = scroller.scrollTop;

      window.__kedipWatcher?.observer?.disconnect();
      const state = { preRef: pre, scroller, initialScrollTop, remounts: 0 };
      const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          for (const node of m.removedNodes) {
            if (node === state.preRef || (node.nodeType === 1 && node.contains(state.preRef))) {
              state.remounts += 1;
            }
          }
        }
      });
      observer.observe(dlg, { childList: true, subtree: true });
      state.observer = observer;
      window.__kedipWatcher = state;
      return {
        initialScrollTop,
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        hScroll: document.documentElement.scrollWidth > window.innerWidth,
      };
    })()`);
    check(`${theme}: kontainer modal dapat digulir`, Boolean(setupInfo && setupInfo.initialScrollTop > 0), setupInfo);

    // Biarkan terbuka >10 detik (>2 siklus polling 4 detik)
    await sleep(10500);

    const afterInfo = await ev(`(() => {
      const dlg = document.querySelector('[data-file-preview-dialog]');
      const st = window.__kedipWatcher;
      st?.observer?.disconnect();
      const currentPre = dlg?.querySelector('pre[data-code-view]') ?? null;
      return {
        samePreNode: Boolean(st && currentPre && currentPre === st.preRef),
        preConnected: Boolean(st?.preRef?.isConnected),
        remounts: st?.remounts ?? -1,
        initialScrollTop: st?.initialScrollTop ?? -1,
        finalScrollTop: st?.scroller?.scrollTop ?? -1,
        hScroll: document.documentElement.scrollWidth > window.innerWidth,
      };
    })()`);
    report.stability[theme] = afterInfo;
    check(
      `${theme}: >10 dtk tanpa remount <pre data-code-view> & gulir utuh`,
      Boolean(
        afterInfo &&
          afterInfo.samePreNode &&
          afterInfo.preConnected &&
          afterInfo.remounts === 0 &&
          afterInfo.finalScrollTop === afterInfo.initialScrollTop &&
          !afterInfo.hScroll,
      ),
      afterInfo,
    );

    await shot(`${theme}-1280-doc`);

    // Di tema light, cek juga ukuran 720x800 dan 720x600 (0 horizontal scroll)
    if (theme === "light") {
      for (const vp of [
        { label: "720x800", width: 720, height: 800 },
        { label: "720x600", width: 720, height: 600 },
      ]) {
        await page.send("Emulation.setDeviceMetricsOverride", {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await sleep(250);
        const vpCheck = await ev(`({
          hScroll: document.documentElement.scrollWidth > window.innerWidth,
          hasPre: !!document.querySelector('[data-file-preview-dialog] pre[data-code-view]'),
        })`);
        check(`${theme}/${vp.label}: tanpa horizontal scroll`, Boolean(vpCheck.hasPre && !vpCheck.hScroll), vpCheck);
        await shot(`${theme}-${vp.label}-doc`);
      }
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(200);
    }

    check(`${theme}: tutup modal`, Boolean(await closeModal()));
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
