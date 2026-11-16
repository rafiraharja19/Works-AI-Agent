/**
 * Uji interaksi 14b.17c di Electron nyata lewat CDP: kontrol Works di Knowledge (Memory, Skills) dan Tasks (Scheduled, Reminders)
 * menggantikan select/datetime-local/time/checkbox bawaan. Terang dan gelap, skala 100%, 125%, dan zoom 150%. Data seed SEMENTARA.
 *
 *   npm run test:adopsi-17c-interaksi   (butuh `npm run build` di apps/ui dan Python backend)
 *   FOTO_PREFIX=17c-sebelum SEBELUM=1   hanya memotret formulir (untuk membandingkan dengan build lama)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const BEFORE = process.env.SEBELUM === "1";
const prefix = process.env.FOTO_PREFIX ?? "17c";
const outDir = process.env.FOTO_DIR ?? join(repoRoot, "docs", "design", "foto-adopsi-kontrol");
mkdirSync(outDir, { recursive: true });

const dataDir = mkdtempSync(join(tmpdir(), "works-17c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
async function waitFor(fn, timeout = 15_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `${prefix}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, { code = keyName, vk = 0, text } = {}) {
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: keyName, code, windowsVirtualKeyCode: vk });
}
const KEYS = { ArrowDown: 40, ArrowUp: 38, Enter: 13, Escape: 27, Tab: 9, " ": 32 };
const press = (name) => key(name, { code: name === " " ? "Space" : name, vk: KEYS[name], text: name === "Enter" ? "\r" : name === " " ? " " : undefined });

async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
/** Klik asli di tengah elemen (ekspresi JS yang mengembalikan elemen). */
async function click(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  await sleep(250);
  return true;
}
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)} && el.offsetParent !== null)`;
const combo = (name) => `[...document.querySelectorAll('[role="combobox"]')].find((el) => el.getAttribute("aria-label") === ${JSON.stringify(name)})`;
const optionIn = (label) => `[...document.querySelectorAll('[role="listbox"] [role="option"]')].find((el) => el.textContent.trim().startsWith(${JSON.stringify(label)}))`;
const typeInto = async (expr, text) => {
  await click(expr);
  await ev(`(${expr}).select?.()`);
  await page.send("Input.insertText", { text });
};
const isSelectedLabel = (name) => ev(`(${combo(name)})?.textContent.trim()`);
const hasNativeControls = () => ev(`document.querySelectorAll('select, input[type="datetime-local"], input[type="time"]').length`);

/** Popover/daftar yang terbuka harus seluruhnya berada di dalam viewport (tidak terpotong). */
const popoverInside = () =>
  ev(`(() => { const el = document.querySelector('[role="listbox"], [data-radix-popper-content-wrapper]'); if (!el) return null; const r = (el.closest('[data-radix-popper-content-wrapper]') ?? el).getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; })()`);

async function openTab(route, label) {
  await ev(`location.hash = ${JSON.stringify(route)}`);
  await sleep(500);
  await waitFor(() => click(byText('button, [role="tab"], [role="radio"]', label)), 8000);
  await sleep(500);
}

async function selectByMouse(name, label) {
  await click(combo(name));
  const inside = await popoverInside();
  const ok = await click(optionIn(label));
  await sleep(150);
  return { ok, inside };
}
async function selectByKeyboard(name, steps) {
  await ev(`(${combo(name)}).focus()`);
  await press("ArrowDown"); // membuka daftar
  await sleep(200);
  for (let i = 0; i < steps; i++) await press("ArrowDown");
  await press("Enter");
  return Boolean(await waitFor(() => ev(`document.activeElement === (${combo(name)})`), 3000));
}

async function suite(theme, geometry) {
  const tag = `${theme}-${geometry.name}`;
  console.log(`\n== ${tag} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`(document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)}), document.documentElement.style.colorScheme = ${JSON.stringify(theme)})`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: geometry.width, height: geometry.height, deviceScaleFactor: geometry.dsf, mobile: false });
  await sleep(500);

  // --- Knowledge > Memory
  await openTab("#/knowledge", "Memory");
  await waitFor(() => ev(`document.body.innerText.includes("Search memories")`));
  if (!BEFORE) {
    check(`[${tag}] tema ${theme} aktif (data-theme)`, (await ev(`document.documentElement.getAttribute("data-theme")`)) === theme);
    check(`[${tag}] Memory: filter Type tampil sebagai combobox "All"`, (await isSelectedLabel("Type")) === "All");
    let r = await selectByMouse("Type", "Fact");
    check(`[${tag}] Memory: pilih Fact lewat mouse, daftar tidak terpotong`, r.ok && r.inside === true && (await isSelectedLabel("Type")) === "Fact", String(r.inside));
    r = await selectByMouse("Type", "All");
    check(`[${tag}] Memory: "All" (nilai kosong) bisa dipilih kembali`, r.ok && (await isSelectedLabel("Type")) === "All");
    const back = await selectByKeyboard("Type", 2);
    check(`[${tag}] Memory: keyboard (panah+Enter) memilih dan fokus kembali ke pemicu`, back && (await isSelectedLabel("Type")) !== "All", String(await isSelectedLabel("Type")));
    await selectByMouse("Type", "All");
    await click(combo("Type"));
    await press("Escape");
    await sleep(400);
    check(`[${tag}] Memory: Esc menutup daftar dan fokus kembali`, Boolean(await waitFor(() => ev(`!document.querySelector('[role="listbox"]') && document.activeElement === (${combo("Type")})`), 3000)), await ev(`document.activeElement.tagName + "|" + (document.activeElement.getAttribute("aria-label") ?? document.activeElement.className.slice(0,40)) + "|listbox=" + !!document.querySelector('[role="listbox"]')`));
  }
  await shot(`${tag}-memory`);

  // --- Knowledge > Skills (form Install)
  await openTab("#/skills-tools?tab=waiting", "Waiting"); // L4.4a/b: Skills pindah ke halaman Skills & tools; form Install di tab Waiting
  await waitFor(() => click(byText("button", "Install a skill")), 8000);
  await waitFor(() => ev(`!!(${combo("Source")})`), 5000);
  if (!BEFORE) {
    const r = await selectByMouse("Source", "Git repository URL");
    check(`[${tag}] Skills: Source memilih Git, label kolom berubah`, r.ok && r.inside === true && (await ev(`document.body.innerText.includes("Repository URL")`)), String(r.inside));
  }
  await shot(`${tag}-skills`);

  // --- Tasks > Reminders
  await openTab("#/tasks", "Reminders");
  await waitFor(() => ev(`document.body.innerText.includes("Add reminder")`));
  if (!BEFORE) {
    const title = `Uji 17c ${tag}`;
    await typeInto(`document.querySelector('input[maxlength="300"]')`, title);
    let r = await selectByMouse("Priority", "High");
    check(`[${tag}] Reminders: Priority High lewat mouse`, r.ok && (await isSelectedLabel("Priority")) === "High");
    r = await selectByMouse("Repeat", "Every week");
    check(`[${tag}] Reminders: Repeat Every week`, r.ok && (await isSelectedLabel("Repeat")) === "Every week");
    const kb = await selectByKeyboard("Priority", 1);
    check(`[${tag}] Reminders: keyboard memilih Priority dan fokus kembali`, kb);
    // kalender
    await click(`document.querySelector('button[aria-label="Choose date and time"]')`);
    { const pi = await popoverInside(); const dbg = await ev(`(() => { const el = document.querySelector('[data-radix-popper-content-wrapper]'); const r = el?.getBoundingClientRect(); return JSON.stringify({ r: r && [r.left, r.top, r.right, r.bottom], iw: innerWidth, ih: innerHeight }); })()`); check(`[${tag}] Reminders: popover kalender tidak terpotong`, pi === true, dbg); }
    await shot(`${tag}-reminders-kalender`);
    await click(`[...document.querySelectorAll('[role="dialog"] button, [data-radix-popper-content-wrapper] button')].find((b) => b.textContent.trim() === "20")`);
    await click(byText("button", "Done"));
    await sleep(400);
    await waitFor(() => ev(`/-20 /.test(document.querySelector('input[aria-label="Due (optional)"]').value)`), 3000);
    const due = await ev(`document.querySelector('input[aria-label="Due (optional)"]').value`);
    check(`[${tag}] Reminders: tanggal dipilih dari kalender tampil di kolom`, /^\d{4}-\d{2}-20 \d{2}:\d{2}$/.test(due), due);
    check(`[${tag}] Reminders: fokus kembali ke pemicu kalender setelah popover ditutup`, Boolean(await waitFor(() => ev(`document.activeElement === document.querySelector('button[aria-label="Choose date and time"]')`), 3000)));
    await click(byText("button", "Add reminder"));
    const added = await waitFor(() => ev(`document.body.innerText.includes(${JSON.stringify(title)})`), 8000);
    check(`[${tag}] Reminders: pengingat tersimpan`, Boolean(added));
    const box = `[...document.querySelectorAll('input[type="checkbox"]')].find((el) => (el.getAttribute("aria-label") ?? "").includes(${JSON.stringify(title)}))`;
    await shot(`${tag}-reminders`);
    await click(`(${box})?.closest("label")`);
    const done = await waitFor(() => ev(`(${box})?.checked === true`), 6000);
    check(`[${tag}] Reminders: Checkbox Works menandai selesai`, Boolean(done));
    await click(`(${box})?.closest("label")`);
    await waitFor(() => ev(`(${box})?.checked === false`), 6000);
  }

  // --- Tasks > Scheduled
  await openTab("#/tasks", "Scheduled");
  await waitFor(() => click(byText("button", "New scheduled task")), 8000);
  await waitFor(() => ev(`!!(${combo("Repeat")})`), 5000);
  if (!BEFORE) {
    const save = byText("button", "Create task");
    await typeInto(`document.querySelector('input[maxlength="120"]')`, `Job ${tag}`);
    await typeInto(`document.querySelector('textarea[maxlength="8000"]')`, "Ringkas catatan");
    let r = await selectByMouse("Repeat", "Once");
    check(`[${tag}] Scheduled: Repeat Once menampilkan kolom When`, r.ok && (await ev(`!!document.querySelector('input[aria-label="When"]')`)));
    check(`[${tag}] Scheduled: Create task nonaktif saat tanggal kosong`, await ev(`(${save}).disabled === true`));
    await click(`document.querySelector('button[aria-label="Choose date and time"]')`);
    check(`[${tag}] Scheduled: kalender tidak terpotong`, (await popoverInside()) === true);
    await click(`[...document.querySelectorAll('[data-radix-popper-content-wrapper] button')].find((b) => b.textContent.trim() === "21")`);
    await click(byText("button", "Done"));
    check(`[${tag}] Scheduled: Create task aktif setelah tanggal terisi`, await ev(`(${save}).disabled === false`));
    await selectByMouse("Repeat", "Every day");
    check(`[${tag}] Scheduled: Repeat Every day menampilkan TimeField`, await ev(`!!document.querySelector('input[aria-label="Time"]')`));
    await click(`document.querySelector('button[aria-label="Choose time"], input[aria-label="Time"] ~ div button, input[aria-label="Time"] ~ button')`);
    check(`[${tag}] Scheduled: popover jam tidak terpotong`, (await popoverInside()) !== false);
    await press("Escape");
    await selectByMouse("If the app was off at that time", "Skip it (only note it)");
    check(`[${tag}] Scheduled: catch-up Skip`, (await isSelectedLabel("If the app was off at that time")) === "Skip it (only note it)");
    await selectByMouse("How it works unattended", "Research and propose a plan (changes nothing)");
    await selectByMouse("Repeat", "Certain weekdays");
    await waitFor(() => ev(`document.body.innerText.includes("Days")`));
    await ev(`window.scrollTo(0, 0)`);
  }
  await shot(`${tag}-scheduled`);
  if (!BEFORE) check(`[${tag}] tidak ada select/datetime-local/time bawaan di layar ini`, (await hasNativeControls()) === 0, String(await hasNativeControls()));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const geometries = [
    { name: "100", width: 1280, height: 800, dsf: 1 },
    { name: "125", width: 1024, height: 640, dsf: 1.25 },
    { name: "zoom150", width: 853, height: 533, dsf: 1.5 },
  ];
  for (const theme of ["light", "dark"]) for (const geometry of geometries) if (!process.env.ONLY || process.env.ONLY === `${theme}-${geometry.name}`) await suite(theme, geometry);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
