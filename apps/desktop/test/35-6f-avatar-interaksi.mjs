/**
 * Fase 35.6f — Uji Electron nyata & screenshot untuk foto profil Bot (templat, unggah + potong, foto bergerak, penolakan, muat ulang).
 * Berkas uji dibuat dengan ffmpeg (hanya alat uji, bukan dependensi aplikasi).
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6f-avatar-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6f-avatar"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19280;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-6f-"));
execFileSync(
  python,
  [
    "-c",
    `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
print("seeded")
`,
  ],
  {
    env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
    encoding: "utf8",
  },
);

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
const report = { checks: {}, consoleErrors: [] };
const failures = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "FAIL "} ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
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
      // retry
    }
    await sleep(150);
  }
  return null;
}

const clickSelector = async (sel) => {
  const pos = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: "nearest" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  if (!pos || pos.w === 0 || pos.h === 0) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await sleep(250);
  return true;
};

const setInputValue = async (sel, value) => {
  const ok = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return false;
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  await sleep(150);
  return ok;
};

const setTheme = async (theme) => {
  await ev(`(() => {
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    if (window.works?.desktop?.setTheme) window.works.desktop.setTheme(${JSON.stringify(theme)});
    return document.documentElement.dataset.theme;
  })()`);
  await sleep(300);
};

// Berkas uji
const fixtures = join(dataDir, "fixtures");
mkdirSync(fixtures);
const file = (name) => join(fixtures, name);
const ffmpeg = (...args) => execFileSync(process.env.FFMPEG ?? "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const clip = ["-f", "lavfi", "-i", "testsrc=size=256x256:rate=10:duration=2"];
ffmpeg("-f", "lavfi", "-i", "testsrc=size=900x600:rate=1:duration=1", "-frames:v", "1", file("still.png"));
ffmpeg(...clip, file("moving.gif"));
ffmpeg(...clip, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", file("moving.mp4"));
ffmpeg(...clip, "-f", "lavfi", "-i", "sine=duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file("sound.mp4"));
writeFileSync(file("vector.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>');

const exists = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const see = async (sel, timeout = 8000) => Boolean(await waitFor(() => exists(sel), timeout));
const gone = async (sel) => Boolean(await waitFor(async () => !(await exists(sel)), 8000));
const overflow = () => ev(`(() => {
  const wide = (el) => el.scrollWidth > el.clientWidth + 1;
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  return wide(document.documentElement) || dialogs.some(wide);
})()`);
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
};
const pickFile = async (path) => {
  const { result } = await page.send("Runtime.evaluate", { expression: `document.querySelector('[data-avatar-picker] [data-file-pick-input]')` });
  await page.send("DOM.setFileInputFiles", { files: [path], objectId: result.objectId });
  await sleep(200);
};
const clickText = async (scope, text) => {
  await ev(`(() => {
    document.querySelectorAll('[data-test-target]').forEach((el) => el.removeAttribute('data-test-target'));
    Array.from(document.querySelectorAll(${JSON.stringify(scope)} + " button")).find((el) => el.textContent?.trim() === ${JSON.stringify(text)} && !el.disabled)?.setAttribute("data-test-target", "");
  })()`);
  return clickSelector("[data-test-target]");
};
const openPicker = async () => {
  await clickSelector("[data-choose-photo]");
  return see("[data-avatar-picker]");
};
const PREVIEW = "[data-create-bot-modal] [data-avatar-preview]";

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  await ev(`window.__preReload = true; localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); location.hash = "#/chat";`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
  await sleep(400);
  await setTheme("light");

  await clickSelector('[data-team-new-bot="umum"]');
  check("CreateBotModal opens", await see("[data-create-bot-modal]"));
  await setInputValue('[data-create-bot-modal] input[placeholder="Narrator"]', "Narrator");

  // Galeri
  check("picker opens", await openPicker());
  check("30 templates", (await ev(`document.querySelectorAll('[data-avatar-template]').length`)) === 30);
  await clickSelector('[data-avatar-template="bot-avatar-02-blue"]');
  check("gallery light 1280 no overflow", !(await overflow()));
  await shot("gallery-light-1280");
  await setTheme("dark");
  check("gallery dark 1280 no overflow", !(await overflow()));
  await shot("gallery-dark-1280");
  await setTheme("light");
  await viewport(720, 800);
  check("gallery light 720x800 no overflow", !(await overflow()));
  await shot("gallery-light-720");
  await viewport(720, 600);
  const reachable = await ev(`(() => {
    const dialog = document.querySelector('[data-avatar-picker]');
    const r = dialog.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight;
  })()`);
  check("gallery 720x600 fits the window, no overflow", reachable && !(await overflow()));
  await viewport(1280, 800);
  await clickText("[data-avatar-picker]", "Use photo");
  check("template shows in the preview", (await gone("[data-avatar-picker]")) && (await see(`${PREVIEW} img`)));

  // Kembali ke inisial
  await openPicker();
  await clickText("[data-avatar-picker]", "Use initials");
  check("Use initials removes the photo", (await gone("[data-avatar-picker]")) && !(await exists(`${PREVIEW} img`)));

  // Unggah + potong
  await openPicker();
  await pickFile(file("still.png"));
  check("crop step opens for a still photo", await see("[data-avatar-picker] canvas"));
  await ev(`document.querySelector('[data-avatar-picker] canvas').focus()`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  check("crop light 1280 no overflow", !(await overflow()));
  await shot("crop-light-1280");
  await clickText("[data-avatar-picker]", "Save");
  check("cropped photo shows in the preview", (await gone("[data-avatar-picker]")) && (await see(`${PREVIEW} img[src^="blob:"]`)));
  const still = await ev(`(async () => {
    const img = document.querySelector(${JSON.stringify(`${PREVIEW} img`)});
    await img.decode();
    return { w: img.naturalWidth, h: img.naturalHeight };
  })()`).catch((error) => String(error));
  check("saved photo is 512x512", still?.w === 512 && still?.h === 512, still);

  // Penolakan
  await setTheme("dark");
  await openPicker();
  const errorText = () => ev(`document.querySelector('[data-avatar-error]')?.textContent ?? ""`);
  await pickFile(file("sound.mp4"));
  check("video with sound is refused by the server", Boolean(await waitFor(async () => (await errorText()).includes("sound track"), 8000)), await errorText());
  await pickFile(file("vector.svg"));
  check("SVG is refused", Boolean(await waitFor(async () => (await errorText()).includes("could not be read"), 8000)), await errorText());
  check("upload error dark 1280 no overflow", !(await overflow()));
  await shot("upload-error-dark-1280");

  // Foto bergerak
  await pickFile(file("moving.gif"));
  check("GIF uploads", await see("[data-avatar-picker] [data-avatar-uploaded] img"));
  await pickFile(file("moving.mp4"));
  check("MP4 uploads", await see("[data-avatar-picker] [data-avatar-uploaded] video"));
  await clickText("[data-avatar-picker]", "Use photo");
  check("moving photo shows in the preview", (await gone("[data-avatar-picker]")) && (await see(`${PREVIEW} video`)));
  await setTheme("light");

  await clickSelector('[data-create-bot-modal] button[type="submit"]');
  // Sejak 35.6e (#1065) Bot non-boss membuka chat setup, bukan layar pertama.
  const setupOpen = () => ev(`Array.from(document.querySelectorAll("button")).some((b) => b.textContent.trim() === "Skip setup")`);
  check("bot created", (await gone("[data-create-bot-modal]")) && Boolean(await waitFor(setupOpen)));
  check("sidebar shows the moving photo", await see('[data-team-bots="umum"] video'));

  // Bertahan setelah muat ulang
  await ev(`window.__preReload = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
  check("photo survives a reload", await see('[data-team-bots="umum"] video', 15_000));

  // Reduce motion: poster diam
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await ev(`window.__preReload = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
  check("Reduce motion shows the poster", (await see('[data-team-bots="umum"] img[src^="blob:"]', 15_000)) && !(await exists('[data-team-bots="umum"] video')));

  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
  await page.send("Emulation.clearDeviceMetricsOverride");
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
