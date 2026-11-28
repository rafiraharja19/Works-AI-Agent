/**
 * 25d.3 Logo provider di menu model (D4):
 * uji interaksi Electron nyata dalam SATU sesi pada tema light, dark, dan tasku-light:
 * grup provider, SVG lokal, cadangan huruf awal untuk provider tanpa SVG, gulir maks. 300 px,
 * dan tombol Manage models tetap terlihat.
 *   node apps/desktop/test/25d-3-logo-provider-interaksi.mjs docs/status/komparasi/bukti/fase-25d-3
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25d-3"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19263;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = mkdtempSync(join(tmpdir(), "works-25d-3-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
import provider_router

db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()

# Provider dikenal (SVG lokal)
provider_router.upsert_provider("openai", "openai_compat", "OpenAI", base_url="https://api.openai.com/v1")
provider_router.upsert_model("gpt-5.2", "openai", "gpt-5.2")
provider_router.upsert_model("gpt-5-mini", "openai", "gpt-5-mini")

provider_router.upsert_provider("anthropic", "anthropic", "Anthropic", base_url="https://api.anthropic.com")
provider_router.upsert_model("claude-opus-5-5", "anthropic", "claude-opus-5-5")
provider_router.upsert_model("claude-sonnet-5-5", "anthropic", "claude-sonnet-5-5")

provider_router.upsert_provider("ollama", "openai_compat", "Ollama", base_url="http://localhost:11434/v1")
provider_router.upsert_model("qwen3:8b", "ollama", "qwen3:8b")
provider_router.upsert_model("llama3.2:3b", "ollama", "llama3.2:3b")

provider_router.upsert_provider("openrouter", "openai_compat", "OpenRouter", base_url="https://openrouter.ai/api/v1")
provider_router.upsert_model("deepseek/deepseek-v3.2", "openrouter", "deepseek/deepseek-v3.2")

provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://api.groq.com/openai/v1")
provider_router.upsert_model("llama-3.3-70b-versatile", "groq", "llama-3.3-70b-versatile")

# Provider tanpa SVG lokal (uji cadangan huruf awal di kotak berwarna)
provider_router.upsert_provider("acme-proxy", "openai_compat", "Acme Proxy", base_url="https://acme.example/v1")
provider_router.upsert_model("acme-chat-1", "acme-proxy", "acme-chat-1")

conv = db.insert("conversations", {"title": "Model Picker 25d.3"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Halo Works"})
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Halo! Siap membantu.", "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ?, model_override = ? WHERE id = ?", (asst["id"], "gpt-5.2", conv["id"]))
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
const report = { themes: {}, menus: {}, checks: {}, consoleErrors: [] };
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
      // ulangi sampai siap
    }
    await sleep(150);
  }
  return null;
}

const pressEsc = async () => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(180);
};

const clickSelector = async (sel) => {
  const pos = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "nearest" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  if (!pos || pos.w === 0 || pos.h === 0) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await sleep(250);
  return true;
};

const EXPECTED_POP = {
  light: "rgb(242, 242, 247)",
  dark: "rgb(17, 17, 19)",
  "tasku-light": "rgb(233, 223, 200)",
};
const EXPECTED_BG = {
  light: "rgb(255, 255, 255)",
  dark: "rgb(28, 28, 30)",
  "tasku-light": "rgb(243, 236, 220)",
};

const measureModelMenu = async () =>
  ev(`(() => {
    const menu = document.querySelector('[role="menu"]');
    if (!menu) return null;
    const ms = getComputedStyle(menu);
    const list = menu.querySelector('[data-model-picker-list]');
    const lr = list ? list.getBoundingClientRect() : null;
    const groups = [...menu.querySelectorAll('[data-provider-group]')].map((g) => g.getAttribute('data-provider-group'));
    const svgLogos = [...menu.querySelectorAll('[data-provider-logo-kind="svg"]')];
    const firstSvg = svgLogos[0]?.querySelector('svg');
    const firstSvgRect = firstSvg ? firstSvg.getBoundingClientRect() : null;
    const fallbackEl = menu.querySelector('[data-provider-logo="acme-proxy"][data-provider-logo-kind="fallback"]');
    const fallbackRect = fallbackEl ? fallbackEl.getBoundingClientRect() : null;
    const fallbackBg = fallbackEl ? getComputedStyle(fallbackEl).backgroundColor : null;
    const manage = [...menu.querySelectorAll('[role="menuitem"]')].find((el) => (el.textContent || "").includes("Manage models"));
    const manageRect = manage ? manage.getBoundingClientRect() : null;
    const gptItem = [...menu.querySelectorAll('[role="menuitem"]')].find((el) => (el.textContent || "").trim() === "gpt-5.2");
    return {
      bg: ms.backgroundColor,
      padding: ms.padding,
      groups,
      svgLogoCount: svgLogos.length,
      svgSize: firstSvgRect ? [Math.round(firstSvgRect.width), Math.round(firstSvgRect.height)] : null,
      fallbackText: fallbackEl?.textContent?.trim() ?? null,
      fallbackHasSvg: Boolean(fallbackEl?.querySelector('svg')),
      fallbackSize: fallbackRect ? [Math.round(fallbackRect.width), Math.round(fallbackRect.height)] : null,
      fallbackBg,
      listHeight: lr ? Math.round(lr.height) : null,
      listScrollHeight: list ? list.scrollHeight : null,
      listClientHeight: list ? list.clientHeight : null,
      listScrollable: Boolean(list && list.scrollHeight > list.clientHeight),
      manageOutsideList: Boolean(manage && list && !list.contains(manage)),
      manageVisible: Boolean(manageRect && manageRect.height > 0 && lr && manageRect.top >= lr.bottom - 1),
      gptRowClean: Boolean(gptItem && gptItem.textContent?.trim() === "gpt-5.2"),
    };
  })()`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const chatHash = `#/chat?c=${convId}`;
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(chatHash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('[data-model-picker]')`), 30_000);

  for (const theme of ["light", "dark", "tasku-light"]) {
    console.log(`\n=== Tema: ${theme} ===`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), document.documentElement.dataset.theme = ${JSON.stringify(theme)}, window.works.desktop.setTheme(${JSON.stringify(theme)}), true)`);
    await sleep(400);

    const tInfo = await ev(`(() => ({
      attr: document.documentElement.dataset.theme,
      bodyBg: getComputedStyle(document.body).backgroundColor,
    }))()`);
    report.themes[theme] = tInfo;
    check(`${theme}: data-theme & body bg sesuai`, tInfo.attr === theme && tInfo.bodyBg === EXPECTED_BG[theme], tInfo);

    const opened = await clickSelector("[data-model-picker]");
    const m = opened ? await waitFor(measureModelMenu, 5000) : null;
    report.menus[theme] = m;

    check(
      `${theme}: kartu dropdown (--pop, pad 3px) & grup provider`,
      Boolean(m && m.bg === EXPECTED_POP[theme] && m.padding === "3px" && m.groups.includes("openai") && m.groups.includes("anthropic") && m.groups.includes("acme-proxy") && m.gptRowClean),
      m,
    );
    check(
      `${theme}: logo SVG lokal (16x16) & cadangan huruf awal 'A' untuk provider tanpa SVG`,
      Boolean(m && m.svgLogoCount >= 6 && m.svgSize?.[0] === 16 && m.svgSize?.[1] === 16 && m.fallbackText === "A" && !m.fallbackHasSvg && m.fallbackSize?.[0] === 16 && m.fallbackBg && m.fallbackBg !== "rgba(0, 0, 0, 0)"),
      m ? { svgLogoCount: m.svgLogoCount, svgSize: m.svgSize, fallbackText: m.fallbackText, fallbackSize: m.fallbackSize, fallbackBg: m.fallbackBg } : null,
    );
    check(
      `${theme}: daftar maks. 300px lalu gulir & Manage models tetap terlihat`,
      Boolean(m && m.listHeight !== null && m.listHeight <= 300 && m.listScrollable && m.manageOutsideList && m.manageVisible),
      m ? { listHeight: m.listHeight, listScrollHeight: m.listScrollHeight, listClientHeight: m.listClientHeight, manageOutsideList: m.manageOutsideList, manageVisible: m.manageVisible } : null,
    );

    await shot(`25d-3-${theme}-model-menu`);

    // Gulir daftar ke paling bawah agar acme-proxy (cadangan huruf awal) terlihat sambil Manage models tetap di bawah
    await ev(`(() => {
      const list = document.querySelector('[data-model-picker-list]');
      if (list) list.scrollTop = list.scrollHeight;
      return list ? list.scrollTop : 0;
    })()`);
    await sleep(180);
    await shot(`25d-3-${theme}-model-menu-scrolled`);

    if (theme === "light") {
      // Uji interaksi nyata: pilih model dari provider tanpa SVG, verifikasi label tombol berubah
      const picked = await ev(`(() => {
        const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => (el.textContent || "").includes("acme-chat-1"));
        if (!item) return null;
        item.scrollIntoView({ block: "center" });
        const r = item.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      if (picked) {
        await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: picked.x, y: picked.y, button: "left", clickCount: 1 });
        await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: picked.x, y: picked.y, button: "left", clickCount: 1 });
        const switched = await waitFor(() => ev(`document.querySelector('[data-model-picker]')?.getAttribute('aria-label') === 'Model: acme-chat-1'`), 6000);
        check("light: memilih acme-chat-1 memperbarui model percakapan", Boolean(switched));
      } else {
        check("light: memilih acme-chat-1 memperbarui model percakapan", false, "item acme-chat-1 tidak ditemukan");
      }
    } else {
      await pressEsc();
    }
  }

  for (const [w, h] of [[720, 800], [720, 600]]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const overflow = await ev(`document.documentElement.scrollWidth > window.innerWidth`);
    check(`viewport ${w}x${h}: tanpa horizontal scroll`, !overflow, { overflow });
  }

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
  electron.kill();
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika file masih terkunci sesaat
  }
  console.log(`\nTotal cek: ${Object.keys(report.checks).length}, gagal: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
