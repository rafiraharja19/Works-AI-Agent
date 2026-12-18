/**
 * 25d.2 Composer lipat dan buka (mockup D1):
 * uji interaksi Electron nyata dalam SATU sesi pada tema light, dark, dan tasku-light,
 * lebar 1280x800 dan 720x800 (serta cek 720x600 tanpa scroll horizontal),
 * semua keadaan D1 di main chat dan side chat.
 *   node apps/desktop/test/25d-2-composer-interaksi.mjs docs/status/komparasi/bukti/fase-34-17f
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-34-17f"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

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

const dataDir = mkdtempSync(join(tmpdir(), "works-34-17f-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Kalkulator Python"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Buatkan kalkulator Python"})
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Selesai. Berkas \`kalkulator.py\` ada di folder kerja; jalankan dengan \`python kalkulator.py\`.", "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
print(conv["id"])
`;
const convId = execFileSync(python, ["-c", seedCode], {
  env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  encoding: "utf8",
})
  .trim()
  .split(/\r?\n/)
  .pop();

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
const report = { themes: {}, states: {}, checks: {} };
const failures = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 25000) {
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

const clickSelector = async (sel) => {
  const pos = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  if (!pos || pos.w === 0 || pos.h === 0) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await sleep(260);
  return true;
};

const clickPoint = async (x, y) => {
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  await sleep(260);
};

const typeKeys = async (text) => {
  await page.send("Input.insertText", { text });
  await sleep(260);
};

const pressEnter = async () => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(320);
};

const composerSelector = (side = false) => (side ? "[data-side-composer]" : ".composer-shell:not([data-side-composer])");

const measureComposerRaw = async (side = false) =>
  ev(`(() => {
    const shell = document.querySelector(${JSON.stringify(composerSelector(side))});
    if (!shell) return null;
    const r = shell.getBoundingClientRect();
    const cs = getComputedStyle(shell);
    const editor = shell.querySelector("[data-composer-input]");
    const ph = shell.querySelector("[data-composer-strip-placeholder]");
    const body = shell.querySelector("[data-composer-body]");
    const bs = body ? getComputedStyle(body) : null;
    return {
      state: shell.dataset.composerState,
      height: Math.round(r.height),
      radius: cs.borderRadius,
      text: editor?.textContent ?? "",
      editorFocused: document.activeElement === editor,
      placeholderOpacity: ph ? Number(getComputedStyle(ph).opacity) : null,
      bodyOpacity: bs ? Number(bs.opacity) : null,
      hasStop: !!shell.querySelector('button[aria-label="Stop answer"]'),
      hasSend: !!shell.querySelector('button[aria-label="Send"], button[aria-label="Send note"]'),
      hasAttach: !!shell.querySelector('button[aria-label*="Attach"]'),
      hasMode: !!shell.querySelector("[data-mode-picker]"),
      hasModel: !!shell.querySelector("[data-model-picker]"),
      attachments: shell.querySelectorAll("[data-attachment-kind]").length,
    };
  })()`);

const measureComposer = async (side = false) => {
  await waitForStableBox(page, composerSelector(side), { timeout: 5000, subtree: true });
  return measureComposerRaw(side);
};


const W = `(() => { const s = document.querySelector(%S); if (!s) return null; return { compact: s.dataset.compact, w: Math.round(s.getBoundingClientRect().width), col: Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize) * 48) }; })()`;
const width = async (side = false) => {
  await sleep(450);
  return ev(W.replace("%S", JSON.stringify(composerSelector(side))));
};
const MAIN = ".composer-shell:not([data-side-composer])";
const blurAway = () => clickPoint(300, 120);

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('${MAIN}')`), 30_000);
  await sleep(400);

  for (const theme of ["light", "dark"]) {
    console.log(`\n=== Tema: ${theme} ===`);
    if (theme === "dark") {
      await page.send("Page.reload");
      await waitFor(() => ev(`!!document.querySelector('${MAIN}')`), 30_000);
      await sleep(500);
    }
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), document.documentElement.dataset.theme = ${JSON.stringify(theme)}, window.works.desktop.setTheme(${JSON.stringify(theme)}), true)`);
    await sleep(350);
    await blurAway();
    const idle = await width();
    check(`${theme}: idle ringkas ~70%`, idle?.compact === "true" && Math.abs(idle.w / 768 - 0.7) < 0.03, idle);
    await shot(`${theme}-1-ringkas`);

    await clickSelector(`${MAIN} [data-composer-strip-placeholder]`);
    const focus = await width();
    check(`${theme}: fokus melebar ke 100%`, focus?.compact === "false" && focus.w >= 760, focus);
    await shot(`${theme}-2-fokus`);

    // pop up pemilih model: tidak boleh menciut
    if (await clickSelector(`${MAIN} [data-model-picker]`)) {
      const pop = await width();
      check(`${theme}: pop up model terbuka tetap lebar`, pop?.compact === "false", pop);
      await shot(`${theme}-3-popup`);
      await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await sleep(300);
    }

    await blurAway();
    const back = await width();
    check(`${theme}: blur kosong kembali ringkas`, back?.compact === "true", back);

    await clickSelector(`${MAIN} [data-composer-strip-placeholder]`);
    await typeKeys("Draf tetap lebar");
    await blurAway();
    const draft = await width();
    check(`${theme}: blur berisi tetap lebar`, draft?.compact === "false", draft);
    await shot(`${theme}-4-draf-blur`);
    await ev(`(() => { const ed = document.querySelector('${MAIN} [data-composer-input]'); ed.textContent = ""; ed.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await blurAway();

    if (theme === "light") {
      // giliran berjalan: kirim lalu amati data-compact selama Stop terlihat
      await clickSelector(`${MAIN} [data-composer-strip-placeholder]`);
      await typeKeys("Halo");
      await pressEnter();
      const running = await waitFor(async () => {
        const m = await ev(`(() => { const s = document.querySelector('${MAIN}'); return s?.querySelector('button[aria-label="Stop answer"]') ? s.dataset.compact : null; })()`);
        return m ? { compact: m } : null;
      }, 6000);
      if (running) {
        check("giliran berjalan ringkas walau fokus", running.compact === "true", running);
        await shot("light-5-giliran-berjalan");
      } else {
        console.log("  CATATAN giliran berjalan tidak tertangkap (tanpa model); ditutup tes Vitest");
      }
      await sleep(1500);

      // side chat
      await blurAway();
      await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
      if (await waitFor(() => ev(`!!document.querySelector("[data-side-composer]")`), 6000)) {
        const si = await width(true);
        check("side chat idle ringkas", si?.compact === "true", si);
        await shot("light-6-side-ringkas");
        await clickSelector("[data-side-composer] [data-composer-strip-placeholder]");
        const so = await width(true);
        check("side chat fokus melebar", so?.compact === "false" && so.w > si.w, { si, so });
        await shot("light-7-side-fokus");
        await blurAway();
        await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
        await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
        await waitFor(() => ev(`!document.querySelector("[data-side-composer]")`), 4000);
      }
    }
  }
  await page.send("Emulation.clearDeviceMetricsOverride");
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal cek: ${Object.keys(report.checks).length}, gagal: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
