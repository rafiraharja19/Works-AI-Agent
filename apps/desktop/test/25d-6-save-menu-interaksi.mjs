/**
 * 25d.6 SaveMenu: bukti Electron nyata di tiga tema (light, dark, tasku-light), 1280x800.
 * Respons Google disimulasikan dengan nilai samaran (tanpa kunci, token, ID klien). WORKS_DATA_DIR terisolasi.
 *   node apps/desktop/test/25d-6-save-menu-interaksi.mjs [outDir]
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25d-6"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const freePort = () =>
  new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19253;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25d-6-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Kalkulator Python"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Buatkan fungsi hitung"})
lines = ["def hitung(a, b, op):", '    if op == "+":', "        return a + b", '    if op == "-":', "        return a - b", "    return None"]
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
const report = { checks: {}, themes: {}, screenshots: [] };
const failures = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail: detail ?? null };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  report.screenshots.push(`${name}.png`);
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
  page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });

async function clickCenter(expr) {
  const pt = await ev(`(() => {
    const el = ${expr};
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
  await sleep(300);
  return true;
}

const pressEscape = async () => {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
};

const byText = (sel, text) =>
  `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;

// Respons Google disimulasikan; semua nilai samaran.
const MOCK = `(() => {
  const orig = window.fetch.bind(window);
  const payload = {
    oauth_client: { configured: true, hint: "••••", used_by: ["Gmail", "Google Drive"] },
    gmail: { client_configured: true, connected: false, login_in_progress: false, address: null, error: null },
    drive: { configured: true, picker_key_configured: true, picker_key_hint: "••••", app_id: "••••", connected: true,
      login_in_progress: false, account_email: "you@gmail.com", save_folder: { id: "fld-1", name: "Works reports" }, error: null },
  };
  const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.endsWith("/api/google") && method === "GET") return json(payload);
    if (url.includes("/api/google/drive/files?") && method === "POST") {
      return json({ id: "file-1", name: "kalkulator.py", web_view_link: "https://example.invalid/file-1" });
    }
    return orig(input, init);
  };
})();`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('button[aria-label="More options for this block"]')`), 40000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  for (const theme of ["light", "dark", "tasku-light"]) {
    await ev(`(async () => {
      localStorage.setItem("works.theme", ${JSON.stringify(theme)});
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    })()`);
    await sleep(400);
    report.themes[theme] = await ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
    check(`${theme}: tema aktif`, report.themes[theme].theme === theme);

    // 1) Menu ⋮ blok kode
    await waitFor(() => ev(`!document.querySelector('[data-sonner-toast]')`), 9000); // toast kedaluwarsa sendiri; jangan hapus node React
    await pressEscape();
    await waitFor(() => ev(`!document.querySelector('[role=menu]')`), 5000);
    const kebab = await waitFor(async () => {
      if (!(await ev(`!!document.querySelector('[role=menu]')`))) {
        await clickCenter(`document.querySelector('button[aria-label="More options for this block"]')`);
        await sleep(300);
      }
      return ev(`[...document.querySelectorAll('[role=menuitem]')].some((e) => e.textContent.includes("Save to Google Drive"))`);
    }, 12000);
    check(`${theme}: menu ⋮ memuat Save to Google Drive`, kebab);
    const sub = await ev(`document.body.innerText.includes("Works reports") && document.body.innerText.includes("Change destination folder")`);
    check(`${theme}: subteks folder dan Change destination folder tampil`, sub);
    await shot(`save-menu-kebab-${theme}-1280`);
    await pressEscape();

    // 2) Buka menu ⋮ lagi dan simpan ke Drive
    await clickCenter(`document.querySelector('button[aria-label="More options for this block"]')`);
    await waitFor(() => ev(`[...document.querySelectorAll('[role=menuitem]')].some((e) => e.textContent.includes("Save to Google Drive"))`), 8000);

    // 3) Simpan ke Drive: toast dengan Open
    await clickCenter(byText("[role=menuitem]", "Save to Google Drive"));
    const toast = await waitFor(
      () => ev(`[...document.querySelectorAll('[data-sonner-toast]')].some((e) => e.textContent.includes("Saved to Google Drive › Works reports: kalkulator.py") && e.textContent.includes("Open"))`),
      10000,
    );
    check(`${theme}: toast sukses dengan aksi Open`, toast);
    await shot(`save-menu-toast-${theme}-1280`);
    await pressEscape();
    await waitFor(() => ev(`!document.querySelector('[data-sonner-toast]')`), 9000); // toast kedaluwarsa sendiri; jangan hapus node React
    await pressEscape();
  }

  const dump = await ev(`document.body.innerText + JSON.stringify(window.localStorage)`);
  check("tanpa kunci atau token di UI maupun localStorage", !/GOCSPX|AIza|googleusercontent|refresh_token|access_token/.test(dump));

  writeFileSync(join(outDir, "report.json"), JSON.stringify({ ...report, failures }, null, 2));
  if (failures.length > 0) {
    console.error("FAILURES:", failures);
    process.exitCode = 1;
  } else {
    console.log("ALL CHECKS PASSED:", Object.keys(report.checks).length, "checks,", report.screenshots.length, "screenshots");
  }
} finally {
  try {
    if (electron.pid) spawnSync("taskkill", ["/PID", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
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
