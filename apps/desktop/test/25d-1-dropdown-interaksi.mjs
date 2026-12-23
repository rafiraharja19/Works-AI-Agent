/**
 * 25d.1 Kartu dropdown seragam + ikon mode (D2, D3, D7):
 * uji interaksi Electron nyata dalam SATU sesi pada tema light, dark, dan tasku-light:
 * menu ⋯ percakapan, ⋯ code block, attach, mode, ⋯ baris Settings, dan Select.
 *   node apps/desktop/test/25d-1-dropdown-interaksi.mjs docs/status/komparasi/bukti/fase-25d-1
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25d-1"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19259;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = mkdtempSync(join(tmpdir(), "works-25d-1-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Kalkulator Python"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Buatkan kalkulator Python"})
lines = [
    'def hitung(a, b, op):',
    '    if op == "+": return a + b',
    '    if op == "-": return a - b',
    '    if op == "*": return a * b',
    '    if op == "/": return a / b if b else None',
    '    if op == "**": return a ** b',
    '    raise ValueError(f"Operator tidak dikenal: {op}")',
    '',
    'if __name__ == "__main__":',
    '    a = float(input("Angka pertama: "))',
    '    b = float(input("Angka kedua: "))',
    '    op = input("Operator (+ - * / **): ").strip()',
    '    print(hitung(a, b, op))',
]
body = 'Berikut kodenya:\\n\\n\`\`\`python title="kalkulator.py"\\n' + "\\n".join(lines) + '\\n\`\`\`'
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": body, "parent_id": u["id"]})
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
  await waitFor(() => ev(`!document.querySelector('[role="menu"], [role="listbox"]')`), 3000);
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

const measureMenu = async () => {
  await waitForStableBox(page, '[role="menu"]', { timeout: 5000, subtree: true, requireIdentityScale: true });
  return ev(`(() => {
    const menu = document.querySelector('[role="menu"]');
    if (!menu) return null;
    const ms = getComputedStyle(menu);
    const mr = menu.getBoundingClientRect();
    const item = menu.querySelector('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]');
    const is = item ? getComputedStyle(item) : null;
    const svg = item ? (item.querySelector("[data-mode-icon]") ?? item.querySelector(":scope > svg")) : null;
    const sr = svg ? svg.getBoundingClientRect() : null;
    const radios = [...menu.querySelectorAll('[role="menuitemradio"]')];
    const modeIcons = [...menu.querySelectorAll('[data-mode-icon]')].map((n) => n.getAttribute('data-mode-icon'));
    return {
      bg: ms.backgroundColor,
      padding: ms.padding,
      width: Math.round(mr.width),
      itemFontSize: is?.fontSize ?? null,
      itemPadding: is?.padding ?? null,
      itemRadius: is?.borderRadius ?? null,
      itemGap: is?.gap ?? null,
      svgSize: sr ? [Math.round(sr.width), Math.round(sr.height)] : null,
      radioCount: radios.length,
      checkedRadios: radios.filter((r) => r.getAttribute("aria-checked") === "true").length,
      modeIcons,
    };
  })()`);
};

const measureSelect = async () => {
  await waitForStableBox(page, '[role="listbox"]', { timeout: 5000, subtree: true, requireIdentityScale: true });
  return ev(`(() => {
    const list = document.querySelector('[role="listbox"]');
    if (!list) return null;
    const pop = list.closest('[data-radix-popper-content-wrapper]')?.firstElementChild;
    const ps = pop ? getComputedStyle(pop) : null;
    const opt = list.querySelector('[role="option"]');
    const os = opt ? getComputedStyle(opt) : null;
    return {
      bg: ps?.backgroundColor ?? null,
      padding: ps?.padding ?? null,
      optFontSize: os?.fontSize ?? null,
      optPadding: os?.padding ?? null,
      optRadius: os?.borderRadius ?? null,
      optCount: list.querySelectorAll('[role="option"]').length,
    };
  })()`);
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const codeChatHash = `#/chat?c=${convId}`;
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(codeChatHash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('button[aria-label="More options for this block"]')`), 30_000);

  for (const theme of ["light", "dark", "tasku-light"]) {
    console.log(`\n=== Tema: ${theme} ===`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), document.documentElement.dataset.theme = ${JSON.stringify(theme)}, window.works.desktop.setTheme(${JSON.stringify(theme)}), true)`);
    await sleep(400);

    const tInfo = await ev(`(() => {
      const s = getComputedStyle(document.documentElement);
      return {
        attr: document.documentElement.dataset.theme,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        pop: s.getPropertyValue("--pop").trim(),
        popHl: s.getPropertyValue("--pop-hl").trim(),
      };
    })()`);
    report.themes[theme] = tInfo;
    check(`${theme}: data-theme & body bg sesuai`, tInfo.attr === theme && tInfo.bodyBg === EXPECTED_BG[theme], tInfo);

    // Pastikan berada di percakapan seeded yang memuat code block
    await ev(`location.hash = ${JSON.stringify(codeChatHash)}`);
    await sleep(700);

    // 1. Menu ⋯ percakapan (Chat actions, wide 210px)
    const openedChat = await clickSelector('button[aria-label="Chat actions"]');
    const chatM = openedChat ? await waitFor(measureMenu, 5000) : null;
    report.menus[`${theme}-chat-menu`] = chatM;
    check(
      `${theme}: menu ⋯ percakapan (bg-pop, pad 3px, wide 210px, teks 12px, ikon 14px)`,
      Boolean(chatM && chatM.bg === EXPECTED_POP[theme] && chatM.padding === "3px" && chatM.width === 210 && chatM.itemFontSize === "12px" && chatM.itemRadius === "6px" && chatM.svgSize?.[0] === 14),
      chatM,
    );
    await shot(`25d-1-${theme}-chat-menu`);
    await pressEsc();

    // 2. Menu ⋯ code block
    const openedCode = await clickSelector('button[aria-label="More options for this block"]');
    const codeM = openedCode ? await waitFor(measureMenu, 5000) : null;
    report.menus[`${theme}-code-menu`] = codeM;
    check(
      `${theme}: menu ⋯ code block (bg-pop, pad 3px, teks 12px, ikon 14px)`,
      Boolean(codeM && codeM.bg === EXPECTED_POP[theme] && codeM.padding === "3px" && codeM.itemFontSize === "12px" && codeM.itemRadius === "6px" && codeM.svgSize?.[0] === 14),
      codeM,
    );
    await shot(`25d-1-${theme}-code-menu`);
    await pressEsc();

    // 3. Menu attach
    const openedAttach = await clickSelector('button[aria-label*="Attach"]');
    const attachM = openedAttach ? await waitFor(measureMenu, 5000) : null;
    report.menus[`${theme}-attach`] = attachM;
    check(
      `${theme}: menu attach (bg-pop, pad 3px, lebar >= 200px, teks 12px, ikon 14px)`,
      Boolean(attachM && attachM.bg === EXPECTED_POP[theme] && attachM.padding === "3px" && attachM.width >= 198 && attachM.width <= 220 && attachM.itemFontSize === "12px" && attachM.svgSize?.[0] === 14),
      attachM,
    );
    await shot(`25d-1-${theme}-attach`);
    await pressEsc();

    // 4. Menu mode
    const openedMode = await clickSelector("[data-mode-picker]");
    const modeM = openedMode ? await waitFor(measureMenu, 5000) : null;
    report.menus[`${theme}-mode`] = modeM;
    check(
      `${theme}: menu mode (bg-pop, lebar 236px, 3 ikon mode, 1 tercentang)`,
      Boolean(
        modeM &&
          modeM.bg === EXPECTED_POP[theme] &&
          modeM.padding === "3px" &&
          modeM.width === 236 &&
          modeM.itemFontSize === "12px" &&
          modeM.radioCount === 3 &&
          modeM.checkedRadios === 1 &&
          modeM.modeIcons.join(",") === "manual,plan,auto",
      ),
      modeM,
    );
    await shot(`25d-1-${theme}-mode`);
    await pressEsc();

    // 5. Menu ⋯ baris Settings (Subagents: selalu memiliki profil built-in dengan menu ⋯)
    await ev(`location.hash = "#/settings?section=subagents"`);
    await waitFor(() => ev(`!!document.querySelector('[data-settings-page] button[aria-haspopup="menu"]')`), 10_000);
    const openedRow = await clickSelector('[data-settings-page] button[aria-haspopup="menu"]');
    const rowM = openedRow ? await waitFor(measureMenu, 5000) : null;
    report.menus[`${theme}-settings-row`] = rowM;
    check(
      `${theme}: menu ⋯ baris Settings (bg-pop, pad 3px, teks 12px, radius 6px)`,
      Boolean(rowM && rowM.bg === EXPECTED_POP[theme] && rowM.padding === "3px" && rowM.itemFontSize === "12px" && rowM.itemRadius === "6px"),
      rowM,
    );
    await shot(`25d-1-${theme}-settings-row`);
    await pressEsc();

    // 6. Select (Settings > Appearance)
    await ev(`location.hash = "#/settings?section=appearance"`);
    await waitFor(() => ev(`!!document.querySelector('[data-settings-page] button[role="combobox"]')`), 10_000);
    const openedSelect = await clickSelector('[data-settings-page] button[role="combobox"]');
    const selM = openedSelect ? await waitFor(measureSelect, 5000) : null;
    report.menus[`${theme}-select`] = selM;
    check(
      `${theme}: Select (bg-pop, pad 3px, opsi 12px, radius 6px)`,
      Boolean(selM && selM.bg === EXPECTED_POP[theme] && selM.padding === "3px" && selM.optFontSize === "12px" && selM.optRadius === "6px" && selM.optCount > 0),
      selM,
    );
    await shot(`25d-1-${theme}-select`);
    await pressEsc();

    // Tutup Settings kembali ke chat untuk iterasi berikutnya
    await ev(`location.hash = "#/chat"`);
    await sleep(600);
  }

  // Cek lebar 720x800 dan 720x600 tanpa scroll horizontal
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
  killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika file masih terkunci sesaat
  }
  console.log(`\nTotal cek: ${Object.keys(report.checks).length}, gagal: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
