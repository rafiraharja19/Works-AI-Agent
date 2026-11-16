/**
 * Uji interaksi kontrol Works di pane Settings (14b.17b) di Electron nyata lewat CDP: terang+gelap, skala 100/125% dan zoom 150%.
 * Memakai data seed SEMENTARA. Membuka tiap pane, memotret (foto sebelum/sesudah), menguji Select/Combobox (mouse, keyboard, fokus kembali,
 * popover tidak terpotong) dan Switch (klik mouse, Space). Tidak menyimpan apa pun ke backend.
 *
 *   node test/kontrol-17b-interaksi.mjs [--prefix after|before] [--desktop <dir>] [--out <dir>]
 * `--desktop` memakai apps/desktop dari checkout lain (mis. main untuk foto "sebelum"); pemeriksaan kontrol baru hanya berlaku bila prefix = after.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(arg("desktop", join(here, "..")));
const repoRoot = join(here, "..", "..", "..");
const prefix = arg("prefix", "after");
const after = prefix === "after";
const outDir = resolve(arg("out", join(repoRoot, "docs", "design", "foto-adopsi-kontrol")));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-17b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(join(desktopDir, "package.json"))("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (e) => page.evaluate(e);
async function waitFor(fn, timeout = 15_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}
const shot = async (name) => writeFileSync(join(outDir, `17b-${prefix}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(k, { code = k, vk = 0, text } = {}) {
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
}
const keys = {
  down: () => key("ArrowDown", { code: "ArrowDown", vk: 40 }),
  enter: () => key("Enter", { code: "Enter", vk: 13 }),
  esc: () => key("Escape", { code: "Escape", vk: 27 }),
  space: () => key(" ", { code: "Space", vk: 32, text: " " }),
};
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function click(expr) {
  const r = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView?.({ block: "center" }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  if (!r) return false;
  await mouse("mouseMoved", r.x, r.y, 0);
  await mouse("mousePressed", r.x, r.y);
  await mouse("mouseReleased", r.x, r.y, 0);
  await sleep(250);
  return true;
}
const byName = (role, name) =>
  `[...document.querySelectorAll('[role="${role}"]')].find((e) => { const lb = e.getAttribute("aria-labelledby"); const n = e.getAttribute("aria-label") || (lb && document.getElementById(lb)?.textContent) || e.textContent; return n.trim() === ${JSON.stringify(name)}; })`;
const btn = (text) => `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`;

async function openPane(id) {
  await ev(`location.hash = "#/settings?section=${id}"`);
  await sleep(1200);
}

/** Pemicu `Select`/`Combobox` bernama `name`: buka dengan mouse, cek tidak terpotong, panah+Enter memilih, fokus kembali; lalu Esc. */
async function exerciseSelect(label, name, { searchable = false } = {}) {
  const trigger = byName("combobox", name);
  if (!(await waitFor(() => ev(`!!(${trigger})`), 6000))) return check(`${label}: combobox "${name}" ada`, false);
  const before = await ev(`(${trigger}).textContent.trim()`);
  await click(trigger);
  const open = await waitFor(() => ev(`!!document.querySelector('[role="listbox"]')`), 3000);
  const geo = await ev(`(() => { const r = document.querySelector('[role="listbox"]')?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: innerWidth, h: innerHeight, opts: document.querySelectorAll('[role="option"]').length } : null; })()`);
  check(`${label}: "${name}" terbuka dengan mouse, ${geo?.opts ?? 0} opsi, popover di dalam jendela`, Boolean(open && geo && geo.top >= 0 && geo.left >= 0 && geo.bottom <= geo.h + 1 && geo.right <= geo.w + 1), JSON.stringify(geo));
  await sleep(150);
  if (geo && geo.opts === 0) {
    check(`${label}: "${name}" tanpa opsi menampilkan "No matches"${searchable ? " dan kolom cari" : ""}`, await ev(`/No matches/.test(document.querySelector('[role="listbox"]').textContent)`));
    await keys.esc();
    await sleep(350);
    return;
  }
  await keys.down();
  await sleep(80);
  await keys.enter();
  const closed = Boolean(await waitFor(() => ev(`!document.querySelector('[role="listbox"]')`), 3000)); // animasi keluar popover
  await sleep(150);
  const focusBack = await ev(`document.activeElement === (${trigger})`);
  const after1 = await ev(`(${trigger}).textContent.trim()`);
  const dbg = JSON.stringify({ closed, focus: await ev(`document.activeElement?.tagName + "|" + (document.activeElement?.getAttribute("role") || "") + "|" + (document.activeElement?.getAttribute("aria-label") || "")`) });
  check(`${label}: "${name}" panah+Enter memilih ("${before}" -> "${after1}"), menutup, fokus kembali ke pemicu`, closed && focusBack, dbg);
  await keys.down(); // ArrowDown pada pemicu membuka daftar
  const reopened = Boolean(await waitFor(() => ev(`!!document.querySelector('[role="listbox"]')`), 3000));
  await keys.esc();
  await waitFor(() => ev(`!document.querySelector('[role="listbox"]')`), 3000);
  await sleep(150);
  check(`${label}: "${name}" panah bawah membuka, Esc menutup dan fokus kembali`, reopened && (await ev(`!document.querySelector('[role="listbox"]') && document.activeElement === (${trigger})`)));
  if (searchable) {
    await click(trigger);
    await sleep(200);
    check(`${label}: "${name}" punya kolom cari`, await ev(`!!document.querySelector('input[aria-label="Filter options"]')`));
    await keys.esc();
    await sleep(300);
  }
}

/** Switch bernama `name`: klik mouse mengubah aria-checked, Space mengubahnya kembali. */
async function exerciseSwitch(label, name) {
  const sw = byName("switch", name);
  if (!(await waitFor(() => ev(`!!(${sw})`), 6000))) return check(`${label}: switch "${name}" ada`, false);
  const v0 = await ev(`(${sw}).getAttribute("aria-checked")`);
  const disabled = await ev(`(${sw}).disabled`);
  if (disabled) return check(`${label}: switch "${name}" ada (nonaktif oleh keadaan)`, true);
  await click(sw);
  const v1 = (await waitFor(() => ev(`(${sw}).getAttribute("aria-checked") !== ${JSON.stringify(v0)} ? (${sw}).getAttribute("aria-checked") : ""`), 5000)) ?? v0; // sakelar berbasis server tidak optimistis
  await ev(`(${sw}).focus()`);
  await keys.space();
  const v2 = (await waitFor(() => ev(`(${sw}).getAttribute("aria-checked") !== ${JSON.stringify(v1)} ? (${sw}).getAttribute("aria-checked") : ""`), 5000)) ?? v1;
  check(`${label}: switch "${name}" mouse ${v0}->${v1}, Space ->${v2}`, v0 !== v1 && v2 === v0);
}

async function pane(theme, zoom) {
  const tag = `${theme}/${zoom}`;
  const S = (n) => shot(`${theme}-${zoom}-${n}`);
  console.log(`\n== ${tag} ==`);
  await openPane("models");
  await S("models");
  await click(btn("Add provider"));
  await sleep(500);
  if (after) {
    await exerciseSelect(`${tag} models`, "Type");
    await exerciseSelect(`${tag} models`, "Key order");
    await exerciseSwitch(`${tag} models`, "Enabled");
    await click(byName("combobox", "Type"));
    await sleep(400);
    await S("models-type-open");
    check(`${tag} models: opsi Gemini nonaktif dengan alasan di tooltip`, await ev(`(() => { const o = [...document.querySelectorAll('[role=option]')].find((x) => /Gemini/.test(x.textContent)); return !!o && o.getAttribute("aria-disabled") === "true" && /built-in/.test(o.title); })()`));
    await keys.esc();
    await sleep(300);
    await click(btn("Fallbacks")); // L3.11: editor urutan model ada di balik tombol Fallbacks tiap baris Roles (baris pertama = agent_step)
    await sleep(400);
    if (await ev(`!!(${byName("combobox", "Add a model to agent_step")})`)) await exerciseSelect(`${tag} models`, "Add a model to agent_step", { searchable: true });
    else check(`${tag} models: combobox "Add a model to agent_step" ada`, false);
  } else {
    await S("models-form");
  }

  await openPane("access");
  await S("access");
  if (after) {
    await click(btn("Add folder")); // Select "Access" hanya ada di formulir tambah folder
    await sleep(400);
    await exerciseSelect(`${tag} access`, "Access");
    const opened = await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Register server")`);
    await sleep(500);
    if (opened) {
      await exerciseSelect(`${tag} access`, "Trust");
      await exerciseSelect(`${tag} access`, "Transport");
      await exerciseSelect(`${tag} access`, "Transport");
      await exerciseSwitch(`${tag} access`, "This server needs me to sign in (OAuth)");
      await S("access-form");
    } else check(`${tag} access: tombol tambah server MCP`, false);
  }

  await openPane("subagents");
  await S("subagents");
  if (after) {
    await exerciseSelect(`${tag} subagents`, "Default profile");
    await exerciseSwitch(`${tag} subagents`, "Allow the agent to use subagents");
    check(`${tag} subagents: tombol Import profiles… dengan input berkas tersembunyi`, await ev(`!!(${btn("Import profiles…")}) && !!document.querySelector("[data-file-pick-input]")`));
    await click(btn("New profile"));
    await sleep(500);
    await exerciseSelect(`${tag} subagents`, "Model", { searchable: true });
    await S("subagents-form");
  }

  // L4.4a: section=plugins dialihkan ke Skills & tools; Select "Source" diuji di adopsi-17c-interaksi (tab Skills).

  await ev(`localStorage.setItem("works.developerMode", "1")`); // pane Developer hanya tampil saat Developer mode nyala (routes/settings.tsx)
  await page.send("Page.reload");
  await sleep(3000);
  await openPane("developer");
  await S("developer");
  if (after) {
    await exerciseSelect(`${tag} developer`, "Assistant");
    await exerciseSwitch(`${tag} developer`, "Turn on the MCP server");
    await exerciseSwitch(`${tag} developer`, "Allow the assistant to run code");
  }

  await openPane("automations"); // 8.2e: kartu Tool hooks pindah dari Approvals & safety ke Automations
  await S("automations");
  if (after) await exerciseSwitch(`${tag} automations`, "Run tool hooks");

  await openPane("remote");
  await S("remote");
  if (after) check(`${tag} remote: switch Allow remote access ada`, await ev(`!!(${byName("switch", "Allow remote access")})`));
}

const VIEWPORTS = Object.fromEntries(Object.entries({ 100: [1280, 800, 1], 125: [1024, 640, 1.25], 150: [853, 533, 1.5] }).filter(([k]) => (process.env.ZOOMS ?? "100,125,150").split(",").includes(k)));
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); // jendela lain (sesi paralel) boleh mencuri fokus OS
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.THEMES ?? "light,dark").split(",")) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await page.send("Page.reload");
    await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && document.readyState === "complete"`), 60_000);
    await sleep(1500);
    check(`tema ${theme} aktif (data-theme)`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)} || document.documentElement.classList.contains(${JSON.stringify(theme)})`), await ev(`document.documentElement.className + "|" + document.documentElement.dataset.theme`));
    for (const [zoom, [w, h, dsf]] of Object.entries(VIEWPORTS)) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dsf, mobile: false });
      await sleep(400);
      await pane(theme, zoom);
    }
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const f of failed) console.log(`  GAGAL: ${f.name}`);
process.exit(failed.length ? 1 : 0);
