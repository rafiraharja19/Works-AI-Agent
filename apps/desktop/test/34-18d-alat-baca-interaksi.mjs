/**
 * Uji 34.18d di Electron nyata lewat CDP: cari di berkas, Outline, tautan dan gambar relatif, front matter, Word wrap, dan cakupan Ctrl+F.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\\Works. `shell.*` diganti pencatat.
 *
 *   node test/34-18d-alat-baca-interaksi.mjs      (butuh `npm run build -w @works/ui`; FP_OUT = folder tangkapan layar, FP_ONLY = nama butir dipisah koma)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { crc32, deflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fp18d-")));
const dataDir = join(temp, "data");
const garden = join(temp, "Garden");
const docs = join(garden, "docs");
const orchard = join(temp, "Orchard");
const outside = join(temp, "Backup");
for (const dir of [dataDir, garden, docs, join(docs, "img"), orchard, outside]) mkdirSync(dir);
const outDir = process.env.FP_OUT ?? join(tmpdir(), "works-fp18d-shots");
mkdirSync(outDir, { recursive: true });
const put = (path, text) => (writeFileSync(path, text), path);

function png(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rows.set((x >> 5) % 2 === (y >> 5) % 2 ? [76, 140, 74] : [150, 190, 110], y * (width * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
put(join(docs, "img", "bed.png"), png(320, 128));
put(join(garden, "up.png"), png(64, 64));
put(join(docs, "plan.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="90"><rect width="320" height="90" fill="#8a6d4b"/><text x="20" y="52" fill="white" font-size="22">Bed plan</text></svg>`);
const filler = Array.from({ length: 30 }, (_, i) => `Watering note ${i + 1}: check the soil before you water.`).join("\n\n");
const guide = put(
  join(docs, "guide.md"),
  [
    "---", "title: Garden guide", "owner: Allotment team", "---", "",
    "# Garden guide", "", "Water the beds in the morning. Water again only in a heatwave.", "",
    "[soil notes](soil.md) · [garden readme](../README.md) · [orchard notes](../../Orchard/orchard.md) · [old backup](../../Backup/old-plan.md)", "",
    "![Bed layout](img/bed.png)", "", "![Bed plan](plan.svg)", "",
    "![Above](../up.png)", "", "![Net](https://example.com/net.png)", "", "![Share](//server/share/a.png)", "", "![Share two](<\\\\server\\share\\b.png>)", "",
    "## Watering", "", filler, "", "```sh", `water --bed all ${"--slowly ".repeat(30)}`, "```", "", "### Summer", "", "Water twice.", "", "## Harvest", "", "Pick beans in July.", "",
  ].join("\n"),
);
put(join(docs, "soil.md"), "# Soil\n\nSOIL-NOTES: add compost.\n");
put(join(garden, "README.md"), "# Readme\n\nREADME-NOTES: allotment rules.\n");
put(join(orchard, "orchard.md"), "# Orchard\n\nORCHARD-NOTES: prune in July.\n");
put(join(outside, "old-plan.md"), "# Secret\n\nSECRET-VALUE-OUTSIDE\n");
const big = (line) => {
  let text = "";
  for (let i = 1; text.length < 195_000; i += 1) text += `${line(i)}\n`;
  return `${text}${line("LASTMARK")}\n`;
};
const bigTs = put(join(garden, "big.ts"), big((i) => `export const bed_${i} = { crop: "Lettuce", note: "water" };`));
const bigMd = put(join(garden, "big.md"), big((i) => `Row ${i}: water the lettuce bed.\n`));
const bigCsv = put(join(garden, "big.csv"), `bed,crop,note\n${big((i) => `${i},Lettuce,water daily`)}`);
const wide = put(join(docs, "wide.ts"), `// Planting schedule\nexport const note = "${"water the raised beds slowly ".repeat(12)}";\n${Array.from({ length: 20 }, (_, i) => `export const bed${i + 1} = { crop: "Lettuce", days: ${20 + i} };`).join("\n")}\n`);

const seed = `import sys, json
sys.path.insert(0, sys.argv[1])
from store import audit, db, chat_data
spec = json.loads(sys.stdin.read())
db.reset()
for folder in spec["folders"]:
    audit.add_folder(folder, "readwrite")
conv = db.insert("conversations", {"title": "Garden"})
chat_data.set_work_folder(conv["id"], spec["folders"][0])
user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Show me the guide."})
reply = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "The garden guide is ready.", "parent_id": user["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (reply["id"], conv["id"]))
print(json.dumps({"a": conv["id"]}))`;
const ids = JSON.parse(
  execFileSync(python, ["-I", "-c", seed, agentDir], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, input: JSON.stringify({ folders: [garden, orchard] }), encoding: "utf8" })
    .trim()
    .split(/\r?\n/)
    .pop(),
);
const server = createServer((_, response) => response.end("<!doctype html><title>Local page</title><p>Local page</p>"));
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const webUrl = `http://127.0.0.1:${server.address().port}/`;

const hookLog = join(temp, "main.log");
writeFileSync(hookLog, "");
const hook = put(
  join(temp, "hook.cjs"),
  `const { shell, ipcMain } = require("electron");
const { appendFileSync } = require("node:fs");
const log = (line) => appendFileSync(${JSON.stringify(hookLog)}, line + "\\n");
for (const name of ["openPath", "openExternal", "showItemInFolder"]) shell[name] = (target) => (log("shell." + name + " " + target), Promise.resolve(name === "openPath" ? "" : undefined));
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, fn) => handle(channel, (event, ...args) => (log("ipc " + channel + " " + JSON.stringify(args).slice(0, 600)), fn(event, ...args)));
`,
);

const results = [];
const check = (name, ok, detail = "") => {
  results.push(Boolean(ok));
  console.log(`${ok ? "LULUS" : "GAGAL"} ${name}${!ok && detail ? ` — ${String(detail).slice(0, 300)}` : ""}`);
};
async function waitFor(fn, timeout = 15_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(100);
  }
  return false;
}

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), ["-r", hook, desktopDir], { env, stdio: process.env.FP_LOG ? "inherit" : "ignore" });

try {
  const page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Network.enable");
  const network = [];
  const navigations = [];
  page.on(({ method, params }) => {
    if (method === "Network.requestWillBeSent") network.push(params.request.url);
    if (method === "Page.frameRequestedNavigation" || method === "Page.windowOpen") navigations.push(params.url);
  });
  const ev = (expression) => page.evaluate(expression);
  await waitFor(() => ev("!!window.works?.apiBase && !!window.works?.desktop?.files"), 60_000);

  const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const mouse = async (expression, { clicks = 1 } = {}) => {
    const box = await waitFor(() => ev(`(() => { const e = ${expression}; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getClientRects()[0]; return r?.width ? { x: r.x + Math.min(r.width / 2, 40), y: r.y + r.height / 2 } : null; })()`));
    if (!box) throw new Error(`elemen tidak ada: ${expression.slice(0, 160)}`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...box });
    for (let clickCount = 1; clickCount <= clicks; clickCount += 1) {
      for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...box, button: "left", clickCount });
    }
  };
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
  const hasText = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const waitText = (text) => waitFor(() => hasText(text));
  const tab = (id, kind, title, extra) => ({ id, kind, title, isPinned: false, color: "blue", status: "idle", ...extra });
  const chat = tab("t-a", "chat", "Garden", { conversationId: ids.a });
  const file = (path) => tab("t-file", "file-preview", path.split(/[\\/]/).pop(), { filePath: path, conversationId: ids.a });
  const single = (tabs) => ({ version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs, activeTabId: tabs[0].id, recentTabIds: [tabs[0].id] } }, activeGroupId: "g0", preset: "1", filledGroupId: null });
  const split = (left, right) => ({
    version: 1,
    root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
    groups: { g0: { id: "g0", tabs: [left], activeTabId: left.id, recentTabIds: [left.id] }, g1: { id: "g1", tabs: [right], activeTabId: right.id, recentTabIds: [right.id] } },
    activeGroupId: "g0",
    preset: "2x1",
    filledGroupId: null,
  });

  async function open(layout, { theme = "light", width = 1280, wrap = false, frontMatter = false } = {}) {
    await size(width);
    const store = { "works.setup.skipped": "1", "works.theme": theme, "works.sidebarCollapsed": "0", "works.railOpen": "0", "works.fileWrap": wrap ? "1" : "0", "works.fileFrontMatter": frontMatter ? "1" : "0", "works.workspaceLayout.v1:umum": JSON.stringify(layout) };
    const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem(k, v); location.hash = "#/chat?c=${ids.a}";` });
    await ev(`(window.works.desktop.setTheme("${theme}"), window.__reloading = true)`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__reloading && !!document.querySelector('[data-workspace-tab-bar]') && !!document.querySelector('[data-tab-id]')`), 30_000);
    await sleep(700);
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    // Rute `?c=` mengaktifkan tab chat; tab berkas diklik seperti pengguna.
    if (JSON.stringify(layout).includes('"t-file"')) {
      await mouse(q('[data-tab-id="t-file"]'));
      await sleep(600);
    }
  }

  const KEYS = { f: ["KeyF", 70], v: ["KeyV", 86], Enter: ["Enter", 13], Escape: ["Escape", 27] };
  const press = async (key, modifiers = 0) => {
    const [code, windowsVirtualKeyCode] = KEYS[key];
    for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode, modifiers });
  };
  const CTRL = 2;
  const SHIFT = 8;
  const fileFind = `document.querySelector('[role="search"] input[aria-label="Find in file"]')`;
  const content = `document.querySelector('[role="search"], [data-front-matter], [data-chat-md], pre, table')`;
  const focusFile = () => mouse(`document.querySelector('[data-pane-group] [data-line="1"], [data-pane-group] [data-chat-md] p, [data-pane-group] table td')`);
  const found = () => ev(`(() => { const s = ${fileFind}?.closest('[role="search"]'); return { count: s?.querySelector('[aria-live]')?.textContent ?? "", all: CSS.highlights.get("file-find")?.size ?? 0, active: CSS.highlights.get("file-find-active")?.size ?? 0 }; })()`);
  const find = async (query) => {
    await press("f", CTRL);
    await waitFor(() => ev(`!!${fileFind}`), 5_000);
    await ev(`${fileFind}.select()`);
    const started = Date.now();
    await page.send("Input.insertText", { text: query });
    await waitFor(async () => /of|No results/.test((await found()).count), 15_000);
    return { ...(await found()), ms: Date.now() - started };
  };
  const view = async (label) => {
    await mouse(q('[role="combobox"][aria-label="View"]'));
    await waitFor(() => ev(`!!document.querySelector('[role="option"]')`), 5_000);
    await mouse(byText('[role="option"]', label));
    await waitFor(() => ev(`!document.querySelector('[role="listbox"]') && ${q('[role="combobox"][aria-label="View"]')}.textContent.trim() === ${JSON.stringify(label)}`), 5_000);
    await sleep(500);
  };
  const toggleMenu = async (label) => {
    await mouse(q('button[aria-label="More actions"]'));
    await mouse(byText('[role="menuitemcheckbox"]', label));
    await waitFor(() => ev(`!document.querySelector('[role="menu"]')`), 5_000);
    await sleep(300);
  };
  const wideScroll = () => ev(`(() => { const pre = document.querySelector('[data-pane-group] pre'); if (!pre) return null; for (let e = pre.querySelector("code") ?? pre; e; e = e.parentElement) { if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true; if (e.matches("[data-pane-group]")) break; } return false; })()`);
  const images = () => ev(`[...document.querySelectorAll("[data-chat-md] img")].map((i) => ({ alt: i.alt, scheme: i.src.split(":")[0], width: i.naturalWidth }))`);

  const shot = async (name) => {
    await sleep(700);
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  };
  const section = async (name, work) => {
    if (process.env.FP_ONLY && !process.env.FP_ONLY.split(",").includes(name)) return;
    try {
      await work();
    } catch (error) {
      check(`${name}: skrip`, false, error.message);
      if (process.env.FP_DEBUG) await shot(`debug-${name.replace(/ /g, "-")}`);
    }
  };

  if (!process.env.FP_SHOTS_ONLY) {
    for (const [name, path, mode, ready] of [
      ["cari Source", bigTs, "Source", "bed_1 ="],
      ["cari Preview", bigMd, "Preview", "Row 1:"],
      ["cari Table", bigCsv, "Table", "Lettuce"],
    ]) {
      await section(name, async () => {
        await open(single([file(path)]));
        await waitText(ready);
        if ((await ev(`${q('[role="combobox"][aria-label="View"]')}?.textContent.trim() ?? ""`)) !== mode && mode !== "Source") await view(mode);
        await focusFile();
        const many = await find("lettuce");
        check(`${name}: hasil disorot (semua dan aktif)`, many.all > 1 && many.active === 1 && /^1 of \d+/.test(many.count), JSON.stringify(many));
        check(`${name}: berkas ~195 ribu karakter, hasil keluar di bawah 3 detik`, many.ms < 3000, `${many.ms} ms`);
        const tick = Date.now();
        await press("Enter");
        check(`${name}: Enter ke hasil berikut`, await waitFor(async () => (await found()).count.startsWith("2 of"), 5_000), (await found()).count);
        await press("Enter", SHIFT);
        check(`${name}: Shift+Enter kembali`, await waitFor(async () => (await found()).count.startsWith("1 of"), 5_000), (await found()).count);
        check(`${name}: jendela tetap tanggap`, Date.now() - tick < 3000, `${Date.now() - tick} ms`);
        if (mode !== "Table") {
          const last = await find("LASTMARK");
          check(`${name}: kata di akhir berkas ditemukan`, last.count.startsWith("1 of"), JSON.stringify(last));
        }
        await press("Escape");
        check(`${name}: Esc menutup dan menghapus sorot`, await waitFor(async () => !(await ev(`!!${fileFind}`)) && (await found()).all === 0, 5_000));
      });
    }

    await section("outline", async () => {
      for (const width of [1280, 720]) {
        await open(single([file(guide)]), { width });
        await waitText("Pick beans");
        await mouse(q('button[aria-label="Outline"]'));
        const nav = q('nav[aria-label="Outline"]');
        check(`${width}: Outline memuat judul h1 sampai h3`, await waitFor(() => ev(`${nav}?.querySelectorAll("li").length === 4`), 5_000));
        await mouse(`[...${nav}.querySelectorAll("button")].find((b) => b.textContent === "Harvest")`);
        check(`${width}: klik judul menggulir ke judul itu`, await waitFor(() => ev(`(() => { const h = [...document.querySelectorAll("[data-chat-md] h2")].find((e) => e.textContent === "Harvest"); const r = h.getBoundingClientRect(); let box = h.parentElement; while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement; const s = box.getBoundingClientRect(); return box.scrollTop > 0 && r.top >= s.top - 2 && r.bottom <= Math.min(s.bottom, innerHeight) + 2; })()`), 5_000));
        check(`${width}: tanpa gulir mendatar halaman`, await ev("document.scrollingElement.scrollWidth <= innerWidth"));
        if (width === 720) check("720: Outline mengambang di atas isi", await ev(`getComputedStyle(${nav}).position === "absolute"`));
      }
    });

    await section("tautan", async () => {
      for (const [label, expected] of [
        ["soil notes", "SOIL-NOTES"],
        ["garden readme", "README-NOTES"],
        ["orchard notes", "ORCHARD-NOTES"],
        ["old backup", "This file is outside your folders"],
      ]) {
        await open(single([file(guide)]));
        await waitText("Pick beans");
        await mouse(byText("button", label));
        if (process.env.FP_DEBUG && label === "old backup") { await sleep(3000); await shot("debug-backup"); }
        check(`${label}: ${label === "old backup" ? "ditolak karena di luar folder izin" : "terbuka"}`, await waitText(expected));
        check(`${label}: isi di luar folder izin tidak bocor`, !(await hasText("SECRET-VALUE")));
      }
    });

    await section("gambar", async () => {
      const before = { log: readFileSync(hookLog, "utf8").length, network: network.length };
      await open(single([file(guide)]));
      await waitText("Pick beans");
      await waitFor(async () => (await images()).filter((i) => i.width > 0).length === 2, 10_000);
      await sleep(1000);
      const shown = await images();
      check("gambar relatif PNG dan SVG tampil", shown.length === 2 && shown.every((i) => i.scheme === "blob" && i.width > 0), JSON.stringify(shown));
      for (const alt of ["Above", "Net", "Share", "Share two"]) check(`gambar "${alt}" tidak dimuat`, await hasText(`[Image not shown: ${alt}]`));
      const external = network.slice(before.network).filter((url) => !/^(app:|http:\/\/127\.0\.0\.1|data:|blob:)/.test(url));
      check("tidak ada permintaan jaringan untuk gambar internet atau UNC", external.length === 0, external.join(" "));
      const log = readFileSync(hookLog, "utf8").slice(before.log);
      check("tidak ada jalur UNC atau luar folder dokumen yang dibaca", !/server|up\.png|net\.png/i.test(log), log);
      check("kontrol: pencatat menangkap pembacaan gambar dan permintaan API", /bed\.png/.test(log) && network.some((url) => url.startsWith("http://127.0.0.1")));
    });

    await section("front matter", async () => {
      await open(single([file(guide)]));
      await waitText("Pick beans");
      check("front matter tersembunyi secara bawaan", !(await hasText("Allotment team")));
      await toggleMenu("Front matter");
      check("front matter tampil sesudah dicentang", await waitFor(() => ev(`document.querySelector("[data-front-matter]")?.textContent.includes("Allotment team")`), 5_000));
      await focusFile();
      await press("v", CTRL | SHIFT);
      check("Ctrl+Shift+V pindah ke Source", await waitFor(() => ev(`${q('[role="combobox"][aria-label="View"]')}?.textContent.trim() === "Source"`), 5_000));
      await press("v", CTRL | SHIFT);
      check("Ctrl+Shift+V kembali ke Preview", await waitFor(() => ev(`${q('[role="combobox"][aria-label="View"]')}?.textContent.trim() === "Preview"`), 5_000));
    });

    await section("word wrap", async () => {
      for (const width of [1280, 720]) {
        await open(single([file(wide)]), { width });
        await waitText("Planting schedule");
        check(`${width}: Word wrap mati secara bawaan, baris panjang bergulir`, await wideScroll());
        await toggleMenu("Word wrap");
        check(`${width}: Word wrap menyala, tanpa gulir mendatar`, await waitFor(async () => (await wideScroll()) === false, 5_000));
        check(`${width}: halaman tanpa gulir mendatar`, await ev("document.scrollingElement.scrollWidth <= innerWidth"));
      }
    });

    for (const [name, other, focus] of [
      ["chat", chat, `document.querySelector('[data-composer-input]')`],
      ["terminal", tab("t-term", "terminal", "Command prompt", { shellId: "cmd", dormant: false }), `document.querySelector('.xterm-helper-textarea')`],
      ["browser", tab("t-web", "browser", "Local page", { url: webUrl, dormant: false }), `document.querySelector('input[aria-label="Address"]')`],
    ]) {
      await section(`Ctrl+F ${name}`, async () => {
        await open(split(file(guide), other));
        await waitText("Pick beans");
        // Terminal dan browser dipulihkan dalam keadaan tidur.
        const wake = { terminal: "Start Command prompt", browser: "Click to load" }[name];
        if (wake) await mouse(byText("button", wake));
        await waitFor(() => ev(`!!${focus}`), 20_000);
        await sleep(1500);
        await ev(`${focus}.focus()`);
        check(`Ctrl+F ${name}: fokus ada di ${name}`, await ev(`document.activeElement === ${focus}`));
        await press("f", CTRL);
        await sleep(700);
        check(`Ctrl+F di ${name}: tidak membuka cari di berkas`, !(await ev(`!!${fileFind}`)));
        if (name === "browser") check("Ctrl+F di browser: cari halaman milik browser terbuka", await ev(`!!document.querySelector("[data-browser-find]")`));
        // Kontrol positif: di tab berkas pintasan yang sama bekerja.
        await mouse(`document.querySelector('[data-pane-group] [data-chat-md] h1')`);
        await press("f", CTRL);
        check(`Ctrl+F ${name}: kontrol, di tab berkas bekerja`, await waitFor(() => ev(`!!${fileFind}`), 5_000));
      });
    }
  }

  for (const theme of ["dark", "light"]) {
    await section(`gambar ${theme}`, async () => {
      await open(single([file(guide)]), { theme });
      await waitText("Pick beans");
      await waitFor(async () => (await images()).filter((i) => i.width > 0).length === 2, 10_000);
      await shot(`${theme}-1-gambar`);
      await focusFile();
      await find("water");
      await shot(`${theme}-2-cari`);
      await press("Escape");
      await mouse(q('button[aria-label="Outline"]'));
      await shot(`${theme}-3-outline`);
      await open(single([file(guide)]), { theme, width: 720 });
      await waitText("Pick beans");
      // Outline diingat per tab selama sesi; sesudah muat ulang mulai tertutup.
      await mouse(q('button[aria-label="Outline"]'));
      await shot(`${theme}-4-outline720`);
      await open(single([file(guide)]), { theme, frontMatter: true });
      await waitFor(() => ev(`!!document.querySelector("[data-front-matter]")`));
      await waitFor(async () => (await images()).filter((i) => i.width > 0).length === 2, 10_000);
      await shot(`${theme}-5-frontmatter`);
      await open(single([file(wide)]), { theme });
      await waitText("Planting schedule");
      await shot(`${theme}-6-wrapmati`);
      await open(single([file(wide)]), { theme, wrap: true });
      await waitText("Planting schedule");
      await shot(`${theme}-7-wrapmenyala`);
    });
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.message);
} finally {
  server.close();
  killProcessTree(electron);
  await sleep(1500);
  const bad = results.filter((ok) => !ok).length;
  console.log(`${results.length - bad}/${results.length} lulus`);
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    console.log(`folder sementara tersisa: ${temp}`);
  }
  process.exit(bad ? 1 : 0);
}
