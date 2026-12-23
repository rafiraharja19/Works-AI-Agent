/**
 * Fase 25d.5a: Uji interaksi nyata Electron untuk Settings › Models & keys › Google (mockup D8).
 * Menguji: tautan dari Remote › Email, semua keadaan D8 (empty, client, error, ready, connected),
 * 3 tema (light, dark, tasku-light), multi-ukuran (1280x800, 720x800, 720x600), zero horizontal scroll,
 * dan jaminan tidak ada kunci/token di localStorage.
 *
 *   node apps/desktop/test/25d-5a-google-settings-interaksi.mjs [outDir]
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25d-5a");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));

const dataDir = mkdtempSync(join(tmpdir(), "works-25d5a-"));
const port = 19100 + Math.floor(Math.random() * 800);
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const FAKE_CLIENT_ID = "123456789012-testclient.apps.googleusercontent.com";
const FAKE_CLIENT_SECRET = "GOCSPX-fake-electron-secret-9988";
const FAKE_BAD_KEY = "AIzaSyWrongShortKey";
const FAKE_PICKER_KEY = "AIzaSyFakePickerKey0123456789abcdefk3Qw";
const FAKE_APP_ID = "123456789012";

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
  await setTheme("light");

  // 1. Remote > Email: verifikasi form client diganti tautan ke Models & keys > Google
  await ev(`location.hash = "#/settings?section=remote"`);
  await waitFor(() => ev(`document.body.innerText.includes("Set up in Models & keys › Google")`), 20000);
  const emailHasSecretInput = await ev(`!!document.getElementById("email-client-secret")`);
  check("email-client-form-replaced-with-link", !emailHasSecretInput, { emailHasSecretInput });
  await clickExpr(byText("a", "Set up in Models & keys › Google"));
  const landedGoogle = await waitFor(
    () => ev(`location.hash.includes("section=models") && location.hash.includes("seg=google") && document.body.innerText.includes("Google sign-in")`),
    15000,
  );
  check("email-link-navigates-to-google-segment", Boolean(landedGoogle), await ev(`location.hash`));

  // 2. Keadaan D8: empty (light / dark / tasku-light + 720x800)
  const segLabels = await ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="Models and keys"] [role=radio]')].map((e) => e.textContent.trim())`);
  check("four-segments-present", JSON.stringify(segLabels) === JSON.stringify(["Providers & models", "Roles", "API keys", "Google"]), segLabels);
  const primariesEmpty = await ev(`[...document.querySelectorAll('[data-settings-page] button')].filter((b) => b.getAttribute("data-variant") === "primary" && b.offsetParent).length`);
  check("zero-primary-in-google-segment", primariesEmpty === 0, primariesEmpty);
  const hasCallout = await ev(`document.body.innerText.includes("Save the Google sign-in client first.")`);
  check("empty-state-callout", hasCallout, hasCallout);
  await shot("d8-empty-light-1280");

  await setTheme("dark");
  await shot("d8-empty-dark-1280");

  await setTheme("tasku-light");
  await shot("d8-empty-tasku-light-1280");

  // Verifikasi tiga tema benar-benar berbeda warnanya
  check(
    "three-themes-distinct-bg",
    report.themes.light.bg !== report.themes.dark.bg &&
      report.themes.light.bg !== report.themes["tasku-light"].bg &&
      report.themes.dark.bg !== report.themes["tasku-light"].bg,
    report.themes,
  );

  await setTheme("light");
  const ov720 = await setViewport(720, 800);
  check("no-hscroll-720x800", !ov720.docOverflow && !ov720.dlgOverflow, ov720);
  await shot("d8-empty-light-720");

  await setViewport(1280, 800);

  // 3. Keadaan D8: client (simpan OAuth client via UI -> backend terenkripsi)
  await setInput("google-client-id", FAKE_CLIENT_ID);
  await setInput("google-client-secret", FAKE_CLIENT_SECRET);
  await clickExpr(byText("button", "Save client"));
  const clientSaved = await waitFor(() => ev(`document.body.innerText.includes("1234…apps.googleusercontent.com")`), 15000);
  check("oauth-client-saved-masked", Boolean(clientSaved), clientSaved);
  await shot("d8-client-light-1280");

  // 4. Keadaan D8: error (Kunci ditolak -> pesan galat di field + ! di Checklist)
  await setInput("google-picker-api-key", FAKE_BAD_KEY);
  await setInput("google-drive-app-id", FAKE_APP_ID);
  await clickExpr(byText("button", "Save"));
  const keyRejected = await waitFor(
    () => ev(`document.body.innerText.includes("Google rejected this key. Check that the Picker API is enabled for it.")`),
    15000,
  );
  const invalidAttr = await ev(`document.getElementById("google-picker-api-key")?.getAttribute("aria-invalid")`);
  check("rejected-key-inline-error", Boolean(keyRejected) && invalidAttr === "true", { keyRejected, invalidAttr });
  await shot("d8-error-light-1280");
  await setTheme("dark");
  await shot("d8-error-dark-1280");
  await setTheme("light");

  // 5. Keadaan D8: ready (Siap, belum masuk + ubah folder simpan)
  await setInput("google-picker-api-key", FAKE_PICKER_KEY);
  await setInput("google-drive-app-id", FAKE_APP_ID);
  await clickExpr(byText("button", "Save"));
  const driveReady = await waitFor(() => ev(`document.body.innerText.includes("AIza…k3Qw · stored encrypted")`), 15000);
  check("drive-ready-masked-hint", Boolean(driveReady), driveReady);

  // Ubah Save destination ke "Works › Exports"
  await clickExpr(byText("button", "Change…"));
  await setInput("google-folder-name", "Works › Exports");
  await clickExpr(byText("button", "Save destination"));
  const folderSaved = await waitFor(() => ev(`document.body.innerText.includes("Works › Exports")`), 15000);
  check("drive-folder-saved", Boolean(folderSaved), folderSaved);

  await shot("d8-ready-light-1280");
  await setTheme("dark");
  await shot("d8-ready-dark-1280");
  await setTheme("tasku-light");
  await shot("d8-ready-tasku-light-1280");

  await setTheme("light");
  const ov720x600 = await setViewport(720, 600);
  check("no-hscroll-720x600", !ov720x600.docOverflow && !ov720x600.dlgOverflow, ov720x600);
  await shot("d8-ready-light-720x600");
  await setViewport(1280, 800);

  // 6. Verifikasi Search settings menemukan kartu Google
  await setInput("settings-search-probe", "").catch(() => {});
  const searchWorked = await ev(`(async () => {
    const box = document.querySelector('input[aria-label="Search settings"]');
    if (!box) return false;
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    proto.set.call(box, "Google Drive");
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  const foundInSearch = await waitFor(() => ev(`document.getElementById("settings-results")?.innerText.includes("Google Drive")`), 10000);
  check("search-settings-finds-google-drive", Boolean(searchWorked && foundInSearch), { searchWorked, foundInSearch });
  // Kosongkan search
  await ev(`(() => {
    const box = document.querySelector('input[aria-label="Search settings"]');
    if (!box) return;
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    proto.set.call(box, "");
    box.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await sleep(200);

  // 7. Keadaan D8: connected (simulasi respons /api/google connected untuk bukti visual 3 tema, lalu pulihkan fetch)
  await ev(`(() => {
    const orig = window.fetch.bind(window);
    window.__origFetch25d5a = orig;
    const connectedPayload = {
      oauth_client: { configured: true, hint: "1234…apps.googleusercontent.com", used_by: ["Gmail", "Google Drive"] },
      gmail: { client_configured: true, connected: true, login_in_progress: false, address: "you@gmail.com", error: null },
      drive: {
        configured: true,
        picker_key_configured: true,
        picker_key_hint: "AIza…k3Qw",
        app_id: "123456789012",
        connected: true,
        login_in_progress: false,
        account_email: "you@gmail.com",
        save_folder: { id: "fld-1", name: "Works › Exports" },
        error: null,
      },
    };
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.endsWith("/api/google") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(connectedPayload), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/api/google/drive/folder") && init?.method === "PUT") {
        return new Response(JSON.stringify(connectedPayload), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return orig(input, init);
    };
  })()`);
  // Picu invalidasi TanStack Query lewat tombol Save destination agar GET /api/google dipanggil ulang segera
  await clickExpr(byText("button", "Change…"));
  await clickExpr(byText("button", "Save destination"));
  const connectedShown = await waitFor(() => ev(`document.body.innerText.includes("you@gmail.com · signed in for this session") && document.body.innerText.includes("Sign out")`), 15000);
  check("connected-state-shown", Boolean(connectedShown), connectedShown);

  await setTheme("light");
  await shot("d8-connected-light-1280");
  await setTheme("dark");
  await shot("d8-connected-dark-1280");
  await setTheme("tasku-light");
  await shot("d8-connected-tasku-light-1280");

  // Pulihkan fetch dan uji hapus Drive keys + hapus client terhadap backend nyata
  await ev(`if (window.__origFetch25d5a) { window.fetch = window.__origFetch25d5a; delete window.__origFetch25d5a; }`);
  await clickExpr(byText("button", "Change…"));
  await clickExpr(byText("button", "Save destination"));
  await waitFor(() => ev(`document.body.innerText.includes("Remove Drive keys")`), 15000);
  await clickExpr(byText("button", "Remove Drive keys"));
  await waitFor(() => ev(`!!document.querySelector('[role=alertdialog]')`), 10000);
  await clickExpr(`[...document.querySelectorAll('[role=alertdialog] button')].find((b) => b.textContent.trim() === "Remove")`);
  const driveRemoved = await waitFor(() => ev(`!!document.getElementById("google-picker-api-key")`), 15000);
  check("remove-drive-keys-keeps-client", Boolean(driveRemoved) && await ev(`document.body.innerText.includes("1234…apps.googleusercontent.com")`), driveRemoved);

  // Verifikasi localStorage bersih dari kunci/rahasia apa pun
  const storageDump = await ev(`JSON.stringify(window.localStorage)`);
  const storageClean =
    !storageDump.includes(FAKE_CLIENT_SECRET) &&
    !storageDump.includes(FAKE_PICKER_KEY) &&
    !storageDump.includes(FAKE_BAD_KEY) &&
    !storageDump.includes(FAKE_CLIENT_ID);
  check("localStorage-has-no-google-secrets", storageClean, { length: storageDump.length });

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
