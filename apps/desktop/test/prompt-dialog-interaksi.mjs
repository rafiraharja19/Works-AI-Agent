/**
 * Uji interaksi `PromptDialog` (14b.17f, asal T6-7) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA (bukan DB nyata).
 * Tiga pemakaian: "Duplicate profile" (Settings > Subagents), "Rename conversation" dan "Set a goal" (menu ⋯ di toolbar chat).
 * Efek diperiksa lewat backend sungguhan (daftar profil, judul percakapan, goal), bukan lewat tiruan.
 *
 *   npm run test:prompt-dialog-interaksi   (butuh `npm run build` di apps/ui dan Python backend)
 *   Tangkapan layar: docs/design/foto-adopsi-kontrol/prompt-dialog-<dialog>-<tema>.png (WORKS_SHOT_DIR mengganti folder)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-prompt-dialog-"));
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
const shotDir = process.env.WORKS_SHOT_DIR || join(repoRoot, "docs", "design", "foto-adopsi-kontrol");
mkdirSync(shotDir, { recursive: true });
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
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(shotDir, `prompt-dialog-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const enter = () => key("Enter", { code: "Enter", vk: 13, text: "\r" });
const escape = () => key("Escape", { code: "Escape", vk: 27 });
const arrowDown = () => key("ArrowDown", { code: "ArrowDown", vk: 40 });
const typeText = (text) => page.send("Input.insertText", { text });
const clearField = async () => {
  await key("a", { ctrl: true, code: "KeyA", vk: 65 });
  await key("Backspace", { code: "Backspace", vk: 8 });
};

async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
/** Klik sungguhan di koordinat tengah elemen; `false` bila elemen tidak ada atau titiknya tertutup elemen lain. */
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (el === top || el.contains(top)) }; })()`);
  if (!rect || !rect.hit) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}

const api = (path, init) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } }); return r.ok ? await r.json() : { error: r.status }; })()`);

// Dialog Settings (8.1) juga role=dialog dan selalu terbuka saat uji Duplicate profile: PromptDialog = dialog tanpa <nav>.
const PD = '[...document.querySelectorAll("[role=dialog]")].find((d) => !d.querySelector("nav"))';
const dialogState = () => ev(`(() => { const d = ${PD}; return JSON.stringify({ state: d?.getAttribute("data-state"), vis: document.visibilityState, focus: document.hasFocus(), anim: d ? d.getAnimations().map((a) => a.playState).join(",") : "" }); })()`);
const dialogOpen = () => ev(`!!(${PD})`);
const dialogGone = () => waitFor(async () => !(await dialogOpen()), 4000);
const focusInfo = () =>
  ev(`(() => { const a = document.activeElement; const d = ${PD}; return { tag: a?.tagName, inDialog: !!d && d.contains(a), label: a?.getAttribute("aria-label") || (a?.textContent || "").trim().slice(0, 30), value: a?.value }; })()`);

async function loadRoute(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works?.apiBase`));
  await sleep(1200);
}

/** Satu siklus lengkap untuk satu dialog. `open()` membuka dialog dan mengembalikan true; `trigger` = ekspresi pemicu yang harus mendapat fokus kembali. */
async function exercise(theme, name, { open, trigger, initial, value, observe, same }) {
  console.log(`\n-- ${name} (${theme}) --`);
  const before = await observe();
  const opened = await open();
  check(`${name}: dialog terbuka dengan role="dialog"`, opened && (await waitFor(dialogOpen, 4000)) === true);
  if (!(await dialogOpen())) return;
  await sleep(450); // animasi masuk selesai
  let f = await focusInfo();
  check(`${name}: fokus awal di kolom teks`, f.inDialog && f.tag === "INPUT", JSON.stringify(f));
  check(`${name}: nilai awal sesuai`, f.value === (typeof initial === "function" ? await initial() : initial), JSON.stringify(f.value));
  const ring = await ev(`(() => { const s = getComputedStyle(document.activeElement); return { outline: s.outlineStyle + " " + s.outlineWidth, shadow: s.boxShadow }; })()`);
  check(`${name}: kolom teks memakai cincin fokus :focus-visible (works-design.md Lampiran A A6, keputusan L1 mencabut O3)`, ring.outline.startsWith("solid") && !ring.outline.endsWith(" 0px"), JSON.stringify(ring));
  await shot(`${name === "Duplicate profile" ? "duplicate" : name === "Rename conversation" ? "rename" : "goal"}-${theme}`);

  // Esc: batal tanpa efek, fokus kembali ke pemicu.
  await escape();
  check(`${name}: Esc menutup dialog`, (await dialogGone()) === true, await dialogState());
  await sleep(300);
  check(`${name}: Esc tanpa efek di backend`, same(before, await observe()), "");
  f = await focusInfo();
  check(`${name}: fokus kembali ke pemicu setelah Esc`, await ev(`document.activeElement === (${trigger})`), JSON.stringify(f));

  // Kolom kosong tidak dikirim: Enter tidak menutup dan tidak ada efek; tombol kirim nonaktif.
  await open();
  await waitFor(dialogOpen, 4000);
  await sleep(450);
  await clearField();
  await sleep(150);
  const submitDisabled = await ev(`(() => { const b = (${PD})?.querySelector("button[type=submit]"); return !!b && b.disabled; })()`);
  check(`${name}: tombol kirim nonaktif saat kolom kosong`, submitDisabled);
  await enter();
  await sleep(600);
  check(`${name}: Enter pada kolom kosong tidak mengirim (dialog tetap, backend tetap)`, (await dialogOpen()) && same(before, await observe()));
  // Spasi saja juga dianggap kosong.
  await typeText("   ");
  await enter();
  await sleep(400);
  check(`${name}: kolom berisi spasi saja tidak dikirim`, (await dialogOpen()) && same(before, await observe()));
  await clearField();

  // Tombol Cancel (klik sungguhan) juga membatalkan.
  const cancelled = await click(`[...((${PD})?.querySelectorAll("button") ?? [])].find((b) => /^cancel$/i.test(b.textContent.trim()))`);
  check(`${name}: tombol Cancel bisa diklik (titik klik tidak tertutup)`, cancelled);
  check(`${name}: Cancel menutup dialog`, (await dialogGone()) === true, await dialogState());
  await sleep(300);
  check(`${name}: fokus kembali ke pemicu setelah Cancel`, await ev(`document.activeElement === (${trigger})`), JSON.stringify(await focusInfo()));

  // Enter mengirim nilai.
  await open();
  await waitFor(dialogOpen, 4000);
  await sleep(450);
  await clearField();
  await typeText(value);
  await enter();
  check(`${name}: Enter menutup dialog`, (await dialogGone()) === true, await dialogState());
  const effect = await waitFor(async () => !same(before, await observe()), 6000);
  check(`${name}: Enter mengirim nilai ke backend`, Boolean(effect), JSON.stringify(await observe()));
  await sleep(500);
  check(`${name}: fokus tidak hilang ke body setelah kirim`, await ev(`document.activeElement !== document.body`), JSON.stringify(await focusInfo()));
}

let seedConvId; // judulnya diganti oleh dialog Rename, jadi id dicatat pada putaran pertama
async function suite(theme) {
  console.log(`\n== ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

  // --- Duplicate profile ---
  await loadRoute("#/settings?section=subagents");
  const profiles = async () => {
    const body = await api("/api/subagents/profiles");
    const list = Array.isArray(body) ? body : (body.profiles ?? []);
    return list.map((p) => p.id);
  };
  const ids = await profiles();
  const sourceId = ids.find((id) => !id.endsWith("-copy")) ?? ids[0];
  check("Subagents: ada profil untuk diduplikat", Boolean(sourceId), JSON.stringify(ids));
  if (sourceId) {
    const copyId = `${sourceId}-${theme}-x`;
    const row = `[...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Duplicate").map((b) => b.parentElement.parentElement).find((el) => el.textContent.includes(${JSON.stringify(sourceId)}))` // kartu profil kini div (bukan li)
    const trigger = `[...(${row}).querySelectorAll("button")].find((b) => b.textContent.trim() === "Duplicate")`;
    await exercise(theme, "Duplicate profile", {
      open: () => click(`[...(${row}).querySelectorAll("button")].find((b) => b.textContent.trim() === "Duplicate")`),
      trigger,
      initial: `${sourceId}-copy`,
      value: copyId,
      observe: async () => (await profiles()).filter((id) => id.endsWith("-copy") || id === copyId).sort().join(","),
      same: (a, b) => a === b,
    });
    check("Duplicate profile: salinan ber-ID yang diketik tampil di daftar", (await profiles()).includes(copyId), copyId);
  }

  // --- Rename / Set goal ---
  await loadRoute("#/chat");
  seedConvId ??= await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Audit · ASCII diagram")?.id; })()`);
  const convId = seedConvId;
  check("percakapan seed ditemukan", Boolean(convId));
  if (!convId) return;
  await loadRoute(`#/chat?c=${convId}`);
  const menuTrigger = `[...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Chat actions")`;

  /** Buka menu ⋯ dan pilih item. Pemicu dibuka dengan klik koordinat nyata; bila gagal, dengan keyboard (fokus + Enter). Jalur yang dipakai dicatat. */
  let openedBy = "";
  async function openFromMenu(itemPattern) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!(await ev(`!!document.querySelector("[role=menu]")`))) {
        const clicked = await click(menuTrigger);
        let menu = clicked && (await waitFor(() => ev(`!!document.querySelector("[role=menu]")`), 2500));
        openedBy = menu ? "klik mouse" : "keyboard";
        if (!menu) {
          await ev(`(${menuTrigger}).focus()`);
          await enter();
          menu = await waitFor(() => ev(`!!document.querySelector("[role=menu]")`), 2500);
        }
        if (!menu) continue;
      }
      // Tunggu posisi menu stabil, singkirkan pointer (Radix memfokus item di bawah pointer), lalu navigasi panah.
      let last = "";
      for (let i = 0; i < 20; i++) {
        await sleep(100);
        const now = await ev(`JSON.stringify(document.querySelector("[role=menu]")?.getBoundingClientRect() ?? null)`);
        if (now !== "null" && now === last) break;
        last = now;
      }
      await mouse("mouseMoved", 4, 4, 0);
      let picked = false;
      for (let i = 0; i < 12 && !picked; i++) {
        await arrowDown();
        await sleep(60);
        picked = await ev(`/${itemPattern}/.test(document.activeElement?.textContent || "") && (document.activeElement?.getAttribute("role") || "").startsWith("menuitem")`);
      }
      if (picked) {
        await enter();
        return true;
      }
      await escape();
      await sleep(300);
    }
    return false;
  }

  const title = () => ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.id === ${JSON.stringify(convId)})?.title; })()`);
  await exercise(theme, "Rename conversation", {
    open: () => openFromMenu("^Rename"),
    trigger: menuTrigger,
    initial: title,
    value: `Diganti ${theme}`,
    observe: title,
    same: (a, b) => a === b,
  });
  check("menu ⋯ dibuka lewat", Boolean(openedBy), openedBy);

  const goal = async () => JSON.stringify(await api(`/api/conversations/${convId}/goal`));
  await exercise(theme, "Set a goal", {
    open: () => openFromMenu("^Set goal"),
    trigger: menuTrigger,
    initial: "",
    value: `Tujuan uji ${theme}`,
    observe: goal,
    same: (a, b) => a === b,
  });
  check("Set a goal: goal tersimpan memuat teks yang diketik", (await goal()).includes(`Tujuan uji ${theme}`), await goal());
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.bringToFront");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["dark", "light"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
