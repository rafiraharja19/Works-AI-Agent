/**
 * 25d.2 Composer lipat dan buka (mockup D1):
 * uji interaksi Electron nyata dalam SATU sesi pada tema light, dark, dan tasku-light,
 * lebar 1280x800 dan 720x800 (serta cek 720x600 tanpa scroll horizontal),
 * semua keadaan D1 di main chat dan side chat.
 *   node apps/desktop/test/25d-2-composer-interaksi.mjs docs/status/komparasi/bukti/fase-25d-2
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25d-2"));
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

const dataDir = mkdtempSync(join(tmpdir(), "works-25d-2-"));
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

const EXPECTED_BG = {
  light: "rgb(255, 255, 255)",
  dark: "rgb(28, 28, 30)",
  "tasku-light": "rgb(243, 236, 220)",
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const chatHash = `#/chat?c=${convId}`;
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(chatHash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('.composer-shell:not([data-side-composer])')`), 30_000);
  await sleep(400);

  for (const theme of ["light", "dark", "tasku-light"]) {
    console.log(`\n=== Tema: ${theme} ===`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), document.documentElement.dataset.theme = ${JSON.stringify(theme)}, window.works.desktop.setTheme(${JSON.stringify(theme)}), true)`);
    await sleep(350);

    const tInfo = await ev(`({ attr: document.documentElement.dataset.theme, bodyBg: getComputedStyle(document.body).backgroundColor })`);
    report.themes[theme] = tInfo;
    check(`${theme}: data-theme & body bg sesuai`, tInfo.attr === theme && tInfo.bodyBg === EXPECTED_BG[theme], tInfo);

    // Pastikan idle di chat utama
    await clickPoint(400, 120);
    await sleep(250);
    const idle = await measureComposer(false);
    report.states[`${theme}-idle`] = idle;
    check(
      `${theme}: main idle lipat (42-46px, radius 16px, 1 baris kontrol)`,
      Boolean(idle && idle.state === "collapsed" && idle.height >= 42 && idle.height <= 46 && idle.radius === "16px" && idle.hasAttach && idle.hasMode && idle.hasModel && idle.hasSend),
      idle,
    );
    await shot(`25d-2-${theme}-1280-idle`);

    if (theme === "light") {
      // Uji lengkap semua keadaan D1 di tema light (1280)
      // 1. Fokus / klik buka
      await clickSelector(".composer-shell:not([data-side-composer]) [data-composer-strip-placeholder]");
      const focused = await measureComposer(false);
      report.states["light-focus"] = focused;
      check("light: klik strip membuka composer & fokus editor", Boolean(focused && focused.state === "open" && focused.height >= 78 && focused.editorFocused), focused);
      await shot("25d-2-light-1280-focus");

      // 2. Blur -> lipat lagi, lalu ketikan pertama saat lipat (tidak boleh hilang)
      await clickPoint(400, 120);
      await ev(`document.querySelector(".composer-shell:not([data-side-composer]) [data-composer-input]").focus()`);
      await sleep(220);
      await clickPoint(400, 120);
      const backIdle = await measureComposer(false);
      check("light: blur saat kosong melipat kembali", backIdle?.state === "collapsed", backIdle);

      // Klik lagi lalu ketik
      await clickSelector(".composer-shell:not([data-side-composer]) [data-composer-strip-placeholder]");
      await typeKeys("Tambahkan operasi pangkat");
      const typing = await measureComposer(false);
      report.states["light-typing"] = typing;
      check("light: mengetik mempertahankan keadaan terbuka & teks utuh", Boolean(typing && typing.state === "open" && typing.text === "Tambahkan operasi pangkat"), typing);
      await shot("25d-2-light-1280-typing");

      // 3. Draf + blur -> tetap besar
      await clickPoint(400, 120);
      const draft = await measureComposer(false);
      report.states["light-draft"] = draft;
      check("light: draf tetap besar saat blur", Boolean(draft && draft.state === "open" && draft.text === "Tambahkan operasi pangkat" && !draft.editorFocused), draft);
      await shot("25d-2-light-1280-draft");

      // 4. Kirim pesan -> lipat kembali & fokus tetap di editor
      await clickSelector(".composer-shell:not([data-side-composer]) [data-composer-input]");
      await pressEnter();
      const sent = await waitFor(async () => {
        const m = await measureComposerRaw(false);
        return m && m.state === "collapsed" && m.text === "" ? m : null;
      }, 6000);
      const sentSettled = await measureComposer(false);
      report.states["light-sent"] = sentSettled;
      check("light: setelah kirim lipat kembali (42-46px) & fokus tetap di editor", Boolean(sentSettled && sentSettled.state === "collapsed" && sentSettled.height >= 42 && sentSettled.height <= 46 && sentSettled.editorFocused), sentSettled);
      await shot("25d-2-light-1280-sent");

      // Hentikan bila masih streaming
      if (sentSettled?.hasStop) {
        await clickSelector('.composer-shell:not([data-side-composer]) button[aria-label="Stop answer"]');
        await sleep(300);
      }

      // 5. Drop berkas -> membuka dan tetap besar saat blur
      await clickPoint(400, 120);
      await ev(`(() => {
        const shell = document.querySelector(".composer-shell:not([data-side-composer])");
        const dt = new DataTransfer();
        dt.items.add(new File(["%PDF-1.4 demo"], "soal.pdf", { type: "application/pdf" }));
        shell.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
        return true;
      })()`);
      await sleep(350);
      await clickPoint(400, 120);
      const attach = await measureComposer(false);
      report.states["light-attach"] = attach;
      check("light: drop berkas membuka & lampiran tetap besar saat blur", Boolean(attach && attach.state === "open" && attach.attachments >= 1), attach);
      await shot("25d-2-light-1280-attach");

      // Bersihkan lampiran
      await clickSelector('.composer-shell:not([data-side-composer]) button[aria-label^="Remove attachment"]');
      await clickPoint(400, 120);

      // 6. Side chat (variant="side"): buka lewat Ctrl+;
      await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
      await waitFor(() => ev(`!!document.querySelector("[data-side-composer]")`), 6000);
      await sleep(350);

      const sideIdle = await measureComposer(true);
      report.states["light-side-idle"] = sideIdle;
      check(
        "light: side chat idle lipat (42-46px, radius 16px)",
        Boolean(sideIdle && sideIdle.state === "collapsed" && sideIdle.height >= 42 && sideIdle.height <= 46 && sideIdle.radius === "16px"),
        sideIdle,
      );
      await shot("25d-2-light-1280-side-idle");

      await clickSelector("[data-side-composer] [data-composer-strip-placeholder]");
      await typeKeys("Tanya samping");
      const sideOpen = await measureComposer(true);
      report.states["light-side-open"] = sideOpen;
      check("light: side chat terbuka saat klik & ketik", Boolean(sideOpen && sideOpen.state === "open" && sideOpen.text === "Tanya samping"), sideOpen);
      await shot("25d-2-light-1280-side-open");

      // Kosongkan draf side chat & tutup panel side chat agar 720px mengukur main chat bersih
      await ev(`(() => {
        const ed = document.querySelector("[data-side-composer] [data-composer-input]");
        if (ed) { ed.textContent = ""; ed.dispatchEvent(new Event("input", { bubbles: true })); }
        return true;
      })()`);
      await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
      await sleep(300);
      await clickPoint(400, 120);
    } else {
      // Di tema dark & tasku-light: ambil bukti terbuka juga
      await clickSelector(".composer-shell:not([data-side-composer]) [data-composer-strip-placeholder]");
      const openM = await measureComposer(false);
      report.states[`${theme}-open`] = openM;
      check(`${theme}: main klik membuka composer`, Boolean(openM && openM.state === "open" && openM.height >= 78), openM);
      await shot(`25d-2-${theme}-1280-open`);
      await clickPoint(400, 120);
    }
  }

  // Lebar 720x800 (tema light & dark) + 720x600 tanpa scroll horizontal
  await ev(`(localStorage.setItem("works.theme", "light"), document.documentElement.dataset.theme = "light", window.works.desktop.setTheme("light"), true)`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 720, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
  await clickPoint(300, 120);
  const w720Idle = await measureComposer(false);
  const overflow720 = await ev(`document.documentElement.scrollWidth > window.innerWidth`);
  check("720x800: main idle lipat & tanpa horizontal scroll", Boolean(w720Idle && w720Idle.state === "collapsed" && w720Idle.height >= 42 && w720Idle.height <= 46 && !overflow720), { w720Idle, overflow720 });
  await shot("25d-2-light-720-idle");

  await clickSelector(".composer-shell:not([data-side-composer]) [data-composer-strip-placeholder]");
  const w720Open = await measureComposer(false);
  check("720x800: main terbuka saat klik", Boolean(w720Open && w720Open.state === "open"), w720Open);
  await shot("25d-2-light-720-open");

  await page.send("Emulation.setDeviceMetricsOverride", { width: 720, height: 600, deviceScaleFactor: 1, mobile: false });
  await sleep(250);
  const overflow720x600 = await ev(`document.documentElement.scrollWidth > window.innerWidth`);
  check("720x600: tanpa horizontal scroll", !overflow720x600, { overflow720x600 });

  await page.send("Emulation.clearDeviceMetricsOverride");
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try {
    page?.close?.();
  } catch {
    // abaikan
  }
  killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan
  }
  console.log(`\nTotal cek: ${Object.keys(report.checks).length}, gagal: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
