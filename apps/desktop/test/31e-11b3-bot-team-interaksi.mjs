/**
 * 31e.11b3: menu ⋯ per baris ingatan di halaman Bot dan Team, Electron nyata dengan data SEMENTARA.
 * Pin, Edit (semat bertahan), Forget/Delete, papan ketik, perubahan bersamaan; potret terang+gelap 1280 dan 720.
 * Butuh `npm run build -w @works/ui`.
 *   node test/31e-11b3-bot-team-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "31e-11b3-bot-team");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
mkdirSync(join(tmpdir(), "fase-31e-11b3"), { recursive: true });
const dataDir = mkdtempSync(join(tmpdir(), "fase-31e-11b3", "data-"));
const env = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost", WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const seed = (...args) => execFileSync(python, ["-I", join(here, "31e-11b3-bot-team-seed.py"), ...args], { env, stdio: "pipe" }).toString().trim();
const ids = JSON.parse(seed().split("\n").pop());
const port = 19000 + Math.floor(Math.random() * 900);
env.WORKS_DEBUG_PORT = String(port);
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (name, ok) => {
  report[name] = Boolean(ok);
  if (!ok) failures.push(name);
};
const shot = async (n) => {
  await sleep(400);
  writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
};
async function waitFor(fn, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function click(sel) {
  const c = await waitFor(() => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`), 8000);
  if (!c) throw new Error(`tidak ketemu: ${sel}`);
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(350);
}
const key = async (name, code) => {
  for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code });
  await sleep(250);
};
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const more = (text) => `document.querySelector('button[aria-label="More: ${text}"]')`;
const rowText = (text) => ev(`${more(text)}?.parentElement.parentElement.innerText ?? null`);
const item = (text) => byText("[role=menuitem]", text);
const label = (text) => ev(`document.activeElement?.getAttribute("aria-label") === ${JSON.stringify(text)}`);
const area = `document.querySelector("textarea[aria-label^='Edit: ']")`;
const bodyHas = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);
const RUN = "Run the tests before saying a fix is done.";
const RUN2 = "Run the unit tests before saying a fix is done.";
const PORT = "The staging build uses port 8137.";
const LOGO = "Old logo files live in assets/legacy.";
const FRI = "Releases go out on Fridays.";
const THU = "Releases go out on Thursdays.";
const SHOTS = "Screenshots belong in docs/design/screenshots.";
const API = "Ask before changing the public API.";
const PAGES = {
  bot: { hash: `#/settings?section=teams&team=${ids.team}&bot=${ids.bot}`, card: `[...document.querySelectorAll("section")].find((el) => el.querySelector("header")?.textContent.trim() === "Memory")`, pinned: RUN, other: PORT },
  team: { hash: `#/settings?section=teams&team=${ids.team}`, card: `document.getElementById("team-notes")`, pinned: FRI, other: SHOTS },
};

async function go(name) {
  const view = PAGES[name];
  await ev(`location.hash = ${JSON.stringify(view.hash)}`);
  await ev(`window.__lama = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__lama && !!(${view.card})?.querySelector('button[aria-label^="More: "]')`), 30000);
  await sleep(500);
  await ev(`(${view.card}).scrollIntoView({ block: "start" })`);
  await sleep(300);
}
const menu = async (text, choice) => {
  await click(more(text));
  await click(item(choice));
};
const type = async (text) => {
  await ev(`${area}.select()`);
  await page.send("Input.insertText", { text });
  await sleep(200);
};

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const background = {};
  const fits = async () => !(await ev(`[document.documentElement, ...document.querySelectorAll("main, main *")].some((el) => el.scrollWidth > el.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(el).overflowX))`));

  for (const theme of ["light", "dark"])
    for (const width of [1280, 720]) {
      await size(width);
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
      for (const name of ["bot", "team"]) {
        const view = PAGES[name];
        const tag = `${name}-${theme}-${width}`;
        await go(name);
        background[theme] = await ev(`getComputedStyle(document.body).backgroundColor`);
        check(`${tag} tema`, await ev(`(document.documentElement.getAttribute("data-theme") ?? (document.documentElement.classList.contains("dark") ? "dark" : "light")) === ${JSON.stringify(theme)}`));
        check(`${tag} tanpa gulir mendatar`, await fits());
        await shot(`list-${tag}`);
        await click(more(view.other));
        const items = await ev(`[...document.querySelectorAll("[role=menuitem]")].map((el) => el.textContent.trim()).join("|")`);
        check(`${tag} isi menu`, items === (name === "bot" ? "Pin|Edit…|Forget" : "Pin|Edit…|Delete…"));
        await shot(`menu-${tag}`);
        await key("Escape", 27);
        await menu(view.pinned, "Edit");
        check(`${tag} kotak ubah terfokus`, await waitFor(() => ev(`document.activeElement === ${area}`), 3000));
        await ev(`${area}.scrollIntoView({ block: "center" })`);
        await shot(`edit-${tag}`);
        await key("Escape", 27);
        check(`${tag} Escape membatalkan, tetap di halaman`, (await waitFor(() => label(`More: ${view.pinned}`), 3000)) && (await ev(`location.hash === ${JSON.stringify(view.hash)}`)));
      }
    }
  check("latar berubah antar tema", background.light !== background.dark);
  await size(720, 600);
  for (const name of ["bot", "team"]) {
    await go(name);
    check(`${name}-720x600 tanpa gulir mendatar`, await fits());
  }

  await size(1280);
  await ev(`localStorage.setItem("works.theme", "light")`);

  // Bot: semat dan ubah lewat papan ketik
  await go("bot");
  await ev(`${more(PORT)}.focus()`);
  await key("Enter", 13);
  check("menu dibuka keyboard", await waitFor(() => ev(`!!(${item("Pin")})`), 3000));
  await key("Enter", 13);
  check("Bot Pin (keyboard)", await waitFor(async () => /Pinned/.test(await rowText(PORT))));
  check("Bot fokus kembali sesudah Pin", await waitFor(() => label(`More: ${PORT}`), 3000));
  await menu(PORT, "Unpin");
  check("Bot Unpin", await waitFor(async () => !/Pinned/.test(await rowText(PORT))));
  await menu(RUN, "Edit");
  await type(RUN2);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  check("Bot Edit: semat bertahan", await waitFor(async () => /Pinned/.test(await rowText(RUN2))));
  check("Bot fokus ke baris baru", await waitFor(() => label(`More: ${RUN2}`), 3000));
  await shot("saved-bot-light-1280");
  await menu(PORT, "Forget");
  check("Bot Forget tanpa dialog", await waitFor(async () => !(await rowText(PORT)) && !(await ev(`!!document.querySelector("[role=alertdialog]")`))));
  check("Bot fokus ke baris berikut", await waitFor(() => label(`More: ${LOGO}`), 3000));

  // Perubahan bersamaan: Bot menulis selagi pemilik mengubah
  await menu(LOGO, "Edit");
  await type("Old logo files moved.");
  seed("change", ids.bot);
  await click(byText("button", "Save changes"));
  check("konflik: pesan jelas", await waitFor(() => bodyHas("changed somewhere else"), 8000));
  check("konflik: daftar dimuat ulang", await waitFor(() => bodyHas("The bot noted this just now."), 8000));
  check("konflik: draf tetap", await ev(`${area}?.value === "Old logo files moved."`));
  await ev(`${area}.scrollIntoView({ block: "center" })`);
  await shot("conflict-bot-light-1280");
  await click(byText("button", "Save changes"));
  check("konflik: simpan ulang berhasil", await waitFor(async () => Boolean(await rowText("Old logo files moved."))));

  // Tambah
  await click(`document.querySelector('input[aria-label="New memory"]')`);
  await page.send("Input.insertText", { text: "Deploys need two approvals." });
  await click(byText("button", "Add"));
  check("Bot Add", await waitFor(async () => Boolean(await rowText("Deploys need two approvals."))));
  await go("bot");
  check("Bot bertahan setelah muat ulang", /Pinned/.test((await rowText(RUN2)) ?? "") && !(await rowText(PORT)));

  // Team
  await go("team");
  await menu(SHOTS, "Pin");
  check("Team Pin", await waitFor(async () => /Pinned/.test(await rowText(SHOTS))));
  await menu(FRI, "Edit");
  await type(THU);
  await click(byText("button", "Save changes"));
  check("Team Edit: semat bertahan", await waitFor(async () => /Pinned/.test(await rowText(THU))));
  await shot("saved-team-light-1280");
  await menu(API, "Delete");
  check("Team Delete bertanya", await waitFor(() => ev(`!!document.querySelector("[role=alertdialog]")`), 5000));
  await shot("delete-team-light-1280");
  await key("Escape", 27);
  check("Team Cancel: catatan tetap, fokus ke ⋯", (await waitFor(() => label(`More: ${API}`), 3000)) && Boolean(await rowText(API)));
  await menu(API, "Delete");
  await click(byText("[role=alertdialog] button", "Delete"));
  check("Team Delete", await waitFor(async () => !(await rowText(API))));
  await go("team");
  check("Team bertahan setelah muat ulang", /Pinned/.test((await rowText(THU)) ?? "") && !(await rowText(API)));
} catch (error) {
  failures.push(`galat: ${error.message}`);
  if (page) await shot("galat").catch(() => {});
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify({ report, failures }, null, 2));
  console.log(JSON.stringify({ report, failures }, null, 2));
  try { electron.kill(); } catch { /* sudah mati */ }
  process.exitCode = failures.length ? 1 : 0;
}
