/**
 * Fase 25d.5: bukti Electron Drive (Settings Google terhubung, menu Attach > Google Drive) di tiga tema.
 * Respons /api/google disimulasikan dengan nilai samaran; tidak ada kunci, token, atau ID klien di gambar.
 *
 *   node apps/desktop/test/25d-5-drive-interaksi.mjs [outDir]
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25d-5");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));

const dataDir = mkdtempSync(join(tmpdir(), "works-25d5-"));
const port = 19100 + Math.floor(Math.random() * 800);
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const report = { checks: {}, themes: {}, sizes: {}, screenshots: [] };
const failures = [];

const ev = (expr) => page.evaluate(expr);
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail: detail ?? ok };
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

async function shot(name) {
  const file = `${name}.png`;
  const data = (await page.send("Page.captureScreenshot", { format: "png" })).data;
  writeFileSync(join(outDir, file), Buffer.from(data, "base64"));
  report.screenshots.push(file);
}

async function waitFor(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* retry */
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

async function clickExpr(jsExpr) {
  const c = await ev(`(() => {
    const el = ${jsExpr};
    if (!el) return null;
    el.scrollIntoView?.({ block: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(300);
  return true;
}

async function setInput(id, value) {
  await ev(`(() => {
    const el = document.getElementById(${JSON.stringify(id)});
    if (!el) throw new Error("missing input " + ${JSON.stringify(id)});
    el.focus();
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    proto.set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await sleep(150);
}

async function setTheme(theme) {
  await ev(`(async () => {
    window.localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)});
  })()`);
  await sleep(350);
  const info = await ev(`({
    theme: document.documentElement.getAttribute("data-theme"),
    bg: getComputedStyle(document.body).backgroundColor,
    cardBg: (() => {
      const s = document.querySelector('[data-settings-page] section');
      return s ? getComputedStyle(s).backgroundColor : null;
    })(),
  })`);
  report.themes[theme] = info;
  return info;
}

async function setViewport(width, height) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const overflow = await ev(`(() => {
    const dlg = document.querySelector('[data-settings-page]');
    const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const dlgOverflow = dlg ? dlg.scrollWidth > dlg.clientWidth + 1 : false;
    return { width: window.innerWidth, height: window.innerHeight, docOverflow, dlgOverflow };
  })()`);
  report.sizes[`${width}x${height}`] = overflow;
  return overflow;
}

const byText = (sel, text) =>
  `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  await setViewport(1280, 800);

  await ev(`(() => {
    const orig = window.fetch.bind(window);
    const payload = {
      oauth_client: { configured: true, hint: "••••", used_by: ["Gmail", "Google Drive"] },
      gmail: { client_configured: true, connected: false, login_in_progress: false, address: null, error: null },
      drive: { configured: true, picker_key_configured: true, picker_key_hint: "••••", app_id: "••••", connected: true,
        login_in_progress: false, account_email: "you@gmail.com", save_folder: { id: "fld-1", name: "Works" }, error: null },
    };
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.endsWith("/api/google") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return orig(input, init);
    };
  })()`);

  const themes = ["light", "dark", "tasku-light"];
  for (const theme of themes) {
    await setTheme(theme);
    await ev(`location.hash = "#/settings?section=models&seg=google"`);
    const ok = await waitFor(() => ev(`document.body.innerText.includes("you@gmail.com") && document.body.innerText.includes("Sign out")`), 20000);
    check(`settings-connected-${theme}`, Boolean(ok), ok);
    const dump = await ev(`document.body.innerText`);
    check(`settings-no-secret-text-${theme}`, !/GOCSPX|AIza|googleusercontent/.test(dump), null);
    await shot(`settings-google-connected-${theme}-1280`);
  }

  await ev(`location.hash = "#/chat"`);
  for (const theme of themes) {
    await setTheme(theme);
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`);
    const opened = await waitFor(async () => {
      await clickExpr(`document.querySelector('button[aria-label*="Attach"]')`);
      return ev(`[...document.querySelectorAll('[role=menuitem]')].some((e) => e.textContent.includes("Google Drive"))`);
    }, 15000);
    check(`attach-drive-item-${theme}`, Boolean(opened), opened);
    await shot(`attach-google-drive-${theme}-1280`);
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(300);
  }

  const storageDump = await ev(`JSON.stringify(window.localStorage)`);
  check("localStorage-no-tokens", !/token|refresh|GOCSPX|AIza/i.test(storageDump.replace(/works\.connection/g, "")), { length: storageDump.length });

  writeFileSync(join(outDir, "report.json"), JSON.stringify({ ...report, failures }, null, 2));
  if (failures.length > 0) {
    console.error("FAILURES:", failures);
    process.exitCode = 1;
  } else {
    console.log("ALL CHECKS PASSED:", Object.keys(report.checks).length, "checks,", report.screenshots.length, "screenshots");
  }
} finally {
  try {
    page?.close?.();
  } catch {
    /* ignore */
  }
  try {
    if (process.platform === "win32" && electron.pid) {
      spawnSync("taskkill", ["/PID", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      electron.kill();
    }
  } catch {
    /* ignore */
  }
  await sleep(600);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  process.exit(failures.length > 0 ? 1 : 0);
}
