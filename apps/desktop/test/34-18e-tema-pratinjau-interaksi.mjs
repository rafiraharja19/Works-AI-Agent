/**
 * Uji 34.18e di Electron nyata lewat CDP: pilihan "Preview theme" pada tab berkas. Warna diperiksa dari gaya terhitung.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\\Works.
 *
 *   node test/34-18e-tema-pratinjau-interaksi.mjs      (butuh `npm run build -w @works/ui`; FP_OUT = folder tangkapan layar)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fp18e-")));
const dataDir = join(temp, "data");
const garden = join(temp, "Garden");
for (const dir of [dataDir, garden]) mkdirSync(dir);
const outDir = process.env.FP_OUT ?? join(tmpdir(), "works-fp18e-shots");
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
const bed = put(join(garden, "bed.png"), png(320, 128));
const code = put(join(garden, "schedule.ts"), `// Planting schedule\nexport interface Bed { crop: string; days: number }\nexport const beds: Bed[] = [\n${Array.from({ length: 14 }, (_, i) => `  { crop: "Lettuce ${i + 1}", days: ${20 + i} },`).join("\n")}\n];\nexport const total = beds.reduce((sum, bed) => sum + bed.days, 0);\n`);
const guide = put(join(garden, "guide.md"), [
  "---", "title: Garden guide", "owner: Allotment team", "---", "",
  "# Garden guide", "", "Water the beds in the **morning**. See [soil notes](soil.md) and `water --bed all`.", "",
  "> Do not water in full sun.", "",
  "## Watering", "", "| Bed | Crop | Days |", "| --- | --- | ---: |", "| A | Lettuce | 21 |", "| B | Carrot | 70 |", "",
  "```ts", "export const note = \"water the raised beds slowly\";", "```", "",
  "```mermaid", "flowchart LR; Sow --> Water --> Harvest", "```", "",
  "## Harvest", "", "Pick beans in July.", "",
].join("\n"));
const table = put(join(garden, "harvest.csv"), `bed,crop,kg\n${Array.from({ length: 12 }, (_, i) => `${i + 1},Lettuce,${(i + 2) / 2}`).join("\n")}\n`);
const word = join(garden, "plan.docx");
execFileSync(python, ["-I", "-c", `
import sys
from docx import Document
d = Document()
d.add_heading("Garden plan", 1)
d.add_paragraph("Water the raised beds in the morning. Check the soil before you water again.")
d.add_heading("Beds", 2)
t = d.add_table(rows=3, cols=3)
t.style = "Table Grid"
for r, row in enumerate([("Bed", "Crop", "Days"), ("A", "Lettuce", "21"), ("B", "Carrot", "70")]):
    for c, value in enumerate(row):
        t.cell(r, c).text = value
d.save(sys.argv[1])
`, word]);
const changed = put(join(garden, "rota.ts"), `// Watering rota\nexport const rota = [\n  { day: "Monday", minutes: 20 },\n  { day: "Wednesday", minutes: 20 },\n  { day: "Friday", minutes: 15 },\n];\n`);

const seed = `import sys, json, pathlib
sys.path.insert(0, sys.argv[1])
from store import audit, db, checkpoints, chat_data
spec = json.loads(sys.stdin.read())
db.reset()
audit.add_folder(spec["garden"], "readwrite")
conv = db.insert("conversations", {"title": "Garden"})
chat_data.set_work_folder(conv["id"], spec["garden"])
user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Update the rota."})
reply = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "The rota is updated.", "parent_id": user["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (reply["id"], conv["id"]))
checkpoints.snapshot([spec["changed"]], tool="edit_file", conversation_id=conv["id"], task_id="task-1")
path = pathlib.Path(spec["changed"])
path.write_text(path.read_text(encoding="utf-8").replace("minutes: 15", "minutes: 25"), encoding="utf-8", newline="")
print(json.dumps({"a": conv["id"]}))`;
const ids = JSON.parse(
  execFileSync(python, ["-I", "-c", seed, agentDir], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, input: JSON.stringify({ garden, changed }), encoding: "utf8" })
    .trim()
    .split(/\r?\n/)
    .pop(),
);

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
  page.on(({ method, params }) => {
    if (method === "Network.requestWillBeSent") network.push(params.request.url);
  });
  const ev = (expression) => page.evaluate(expression);
  await waitFor(() => ev("!!window.works?.apiBase && !!window.works?.desktop?.files"), 60_000);

  const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const mouse = async (expression, { clicks = 1 } = {}) => {
    const measure = () => ev(`(() => { const e = ${expression}; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getClientRects()[0]; return r?.width ? { x: r.x + Math.min(r.width / 2, 40), y: r.y + r.height / 2 } : null; })()`);
    // Menu masih bergeser selama animasi buka: klik baru sesudah posisinya diam.
    let last;
    const box = await waitFor(async () => {
      const now = await measure();
      const still = now && JSON.stringify(now) === last;
      last = JSON.stringify(now);
      return still && now;
    });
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

  async function open(layout, { theme = "dark", width = 1280, height = 800, preview } = {}) {
    await size(width, height);
    // preview: undefined = biarkan (uji ingatan), null = hapus, "light"/"dark" = isi.
    const store = { "works.setup.skipped": "1", "works.theme": theme, "works.sidebarCollapsed": "0", "works.railOpen": "0", "works.fileFrontMatter": "1", "works.workspaceLayout.v1:umum": JSON.stringify(layout), ...(preview === undefined ? {} : { "works.filePreviewTheme": preview }) };
    const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `for (const [k, v] of Object.entries(${JSON.stringify(store)})) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); location.hash = "#/chat?c=${ids.a}";` });
    await ev(`(window.works.desktop.setTheme("${theme}"), window.__reloading = true)`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__reloading && !!document.querySelector('[data-workspace-tab-bar]') && !!document.querySelector('[data-tab-id]')`), 30_000);
    await sleep(700);
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    await mouse(q('[data-tab-id="t-file"]'));
    await sleep(600);
  }

  const SCOPE = `document.querySelector('[data-pane-group] [data-theme]')`;
  const MORE = q('button[aria-label="More actions"]');
  const bg = (expression) => ev(`(() => { for (let e = ${expression}; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") return c; } return null; })()`);
  // Terang 0..1 dari warna CSS apa pun (rgb, oklab, color-mix): digambar ke kanvas 1 px.
  const lightness = (color) => ev(`(() => { const c = document.createElement("canvas").getContext("2d"); c.canvas.width = c.canvas.height = 1; c.fillStyle = ${JSON.stringify(color ?? "")}; c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; })()`);
  const tone = async (expression) => ((await lightness(await bg(expression))) > 0.6 ? "terang" : "gelap");
  const bar = () => tone(MORE);
  const view = async (label) => {
    await mouse(q('[role="combobox"][aria-label="View"]'));
    await mouse(byText('[role="option"]', label));
    await waitFor(() => ev(`!document.querySelector('[role="listbox"]')`), 5_000);
    await sleep(500);
  };
  const openThemeMenu = async () => {
    await mouse(MORE);
    await mouse(byText('[role="menuitem"]', "Preview theme"));
    await waitFor(() => ev(`document.querySelectorAll('[role="menuitemradio"]').length === 3`), 5_000);
    await sleep(400);
  };
  const checked = () => ev(`[...document.querySelectorAll('[role="menuitemradio"][aria-checked="true"]')].map((e) => e.textContent.trim()).join()`);
  const choose = async (label) => {
    await openThemeMenu();
    await mouse(byText('[role="menuitemradio"]', label));
    await waitFor(() => ev(`!document.querySelector('[role="menu"]')`), 5_000);
    await sleep(600);
  };
  const stored = () => ev(`localStorage.getItem("works.filePreviewTheme")`);
  const shot = async (name) => {
    await sleep(900);
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  };
  const section = async (name, work) => {
    try {
      await work();
    } catch (error) {
      check(`${name}: skrip`, false, error.message);
      await shot(`debug-${name.replace(/ /g, "-")}`);
    }
  };
  const ready = {
    code: () => waitFor(() => ev(`!!document.querySelector('[data-pane-group] [data-line="1"]')`)),
    md: () => waitFor(() => ev(`!!document.querySelector('[data-pane-group] [data-chat-md] h1') && !!document.querySelector('[data-pane-group] [data-chat-block="diagram"] g.node')`), 30_000),
    csv: () => waitFor(() => ev(`!!document.querySelector('[data-pane-group] table td')`)),
    word: () => waitFor(() => ev(`!!document.querySelector('iframe[title="plan.docx"]')`), 30_000),
  };
  const nodeFill = () => ev(`(() => { const e = document.querySelector('[data-pane-group] [data-chat-block="diagram"] g.node rect'); return e ? getComputedStyle(e).fill : null; })()`);
  const wordStyle = () => ev(`document.querySelector('iframe[title="plan.docx"]')?.srcdoc.match(/color-scheme:(\\w+).*?html,body\{margin:0;background:([^;]+);color:([^;]+);/s)?.slice(1).join(" ") ?? ""`);
  const contentText = `document.querySelector('[data-pane-group] [data-line="1"], [data-pane-group] table td, [data-pane-group] [data-chat-md] p')`;

  await section("menu", async () => {
    await open(single([file(code)]), { preview: null });
    await ready.code();
    check("bawaan: tidak ada wadah bertema", !(await ev(`!!${SCOPE}`)));
    check("bawaan: isi mengikuti Works gelap", (await tone(contentText)) === "gelap");
    await openThemeMenu();
    check("menu: tiga pilihan, Same as Works tercentang", (await checked()) === "Same as Works", await checked());
    check("menu: submenu utuh di dalam jendela dan tidak terpotong", await ev(`[...document.querySelectorAll('[role="menuitemradio"]')].every((e) => { const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.right <= innerWidth && r.bottom <= innerHeight && e.contains(top); })`));
    await shot("menu");
    // Tutup dulu lalu pilih lewat choose(): submenu kadang tertutup sesudah tangkapan layar.
    for (let i = 0; i < 2; i += 1) for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await waitFor(() => ev(`!document.querySelector('[role="menu"]')`), 5_000);
    await choose("Light");
    check("Light: wadah mendapat data-theme=light", await waitFor(() => ev(`${SCOPE}?.dataset.theme === "light"`), 5_000));
    check("Light: pilihan tersimpan", (await stored()) === "light", await stored());
    await sleep(600);
    check("Light: latar kode terang", (await tone(contentText)) === "terang", await bg(contentText));
    check("Light: bar tab berkas tetap gelap", (await bar()) === "gelap");
    check("Light: root tetap gelap", await ev(`document.documentElement.dataset.theme === "dark"`));
    await shot("gelap-kode");
  });

  await section("markdown", async () => {
    await open(single([file(guide)]));
    await ready.md();
    check("ingatan: berkas lain sesudah muat ulang tetap terang", await ev(`${SCOPE}?.dataset.theme === "light"`));
    check("Markdown: latar terang", (await tone(contentText)) === "terang");
    const text = await ev(`getComputedStyle(${contentText}).color`);
    check("Markdown: teks gelap", (await lightness(text)) < 0.35, text);
    check("Markdown: front matter terang", (await tone(q("[data-front-matter]"))) === "terang");
    check("Markdown: diagram Mermaid memakai warna terang", await waitFor(async () => (await lightness(await nodeFill())) > 0.6, 15_000), await nodeFill());
    check("dark: tidak bocor ke wadah terang", await ev(`(() => { const probe = (parent) => { const e = parent.appendChild(document.createElement("div")); e.className = "dark:bg-card"; const c = getComputedStyle(e).backgroundColor; e.remove(); return c; }; return probe(${SCOPE}) === "rgba(0, 0, 0, 0)" && probe(document.body) !== "rgba(0, 0, 0, 0)"; })()`));
    await shot("gelap-markdown");
    await mouse(q('button[aria-label="Outline"]'));
    check("Outline ikut terang", (await tone(q('nav[aria-label="Outline"]'))) === "terang");
    await ev(`document.querySelector('[data-pane-group] [data-chat-md] h1').click()`);
    await mouse(q('[data-pane-group] [data-chat-md] h1'));
    for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "f", code: "KeyF", windowsVirtualKeyCode: 70, modifiers: 2 });
    check("kotak cari ikut terang", await waitFor(async () => (await tone(q('[role="search"]'))) === "terang", 5_000));
    // Kontras tinggi: atribut pilihan dan setelan OS sama-sama mengisi token wadah.
    const muted = () => ev(`getComputedStyle(${SCOPE}).getPropertyValue("--muted").trim()`);
    const normal = await muted();
    await ev(`document.documentElement.dataset.contrast = "more"`);
    check("kontras tinggi (pilihan) berlaku di wadah", (await muted()) === "#3a3a3c", `${normal} -> ${await muted()}`);
    await ev(`delete document.documentElement.dataset.contrast`);
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-contrast", value: "more" }] });
    check("kontras tinggi (OS) berlaku di wadah", (await muted()) === "#3a3a3c", await muted());
    await page.send("Emulation.setEmulatedMedia", { features: [] });
  });

  await section("word", async () => {
    await open(single([file(word)]));
    await ready.word();
    check("Word: dokumen di iframe terang", /^light #fff(fff)? #0a0a0a/.test(await wordStyle()), await wordStyle());
    await shot("gelap-word");
    await choose("Same as Works");
    check("Word: Same as Works kembali gelap", await waitFor(async () => (await wordStyle()).startsWith("dark #0a0a0a"), 5_000), await wordStyle());
    check("Same as Works: wadah dan simpanan hilang", !(await ev(`!!${SCOPE}`)) && (await stored()) === null);
    await choose("Light");
  });

  await section("tabel", async () => {
    await open(single([file(table)]));
    await ready.csv();
    check("CSV: tabel terang", (await tone(contentText)) === "terang");
    await shot("gelap-tabel");
  });

  await section("changes", async () => {
    await open(single([file(changed)]));
    await ready.code();
    await view("Changes by Works");
    await waitFor(() => hasText("minutes: 15"));
    const removed = `[...document.querySelectorAll('[data-pane-group] [data-line]')].find((e) => e.textContent.includes("minutes: 15"))`;
    check("Changes: diff terang", (await tone(removed)) === "terang", await bg(removed));
    await shot("gelap-changes");
  });

  await section("gambar", async () => {
    await open(single([file(bed)]));
    await waitFor(() => ev(`!!document.querySelector('[data-pane-group] img[src^="blob:"]')`));
    check("gambar: latar sekitar terang", (await tone(`document.querySelector('[data-pane-group] img[src^="blob:"]').parentElement`)) === "terang");
    check("gambar: bar zoom tetap gelap", (await tone(q('button[aria-label="Zoom in"]'))) === "gelap");
  });

  await section("dua tab", async () => {
    const other = tab("t-other", "file-preview", "guide.md", { filePath: guide, conversationId: ids.a });
    await open(split(file(code), other));
    await ready.code();
    const themes = () => ev(`[...document.querySelectorAll('[data-pane-group] [data-theme]')].filter((e) => !e.closest('[data-chat-block]')).map((e) => e.dataset.theme).join()`);
    check("split: dua tab berkas sama-sama terang", await waitFor(async () => (await themes()) === "light,light", 10_000), await themes());
    await choose("Dark");
    check("split: ganti di satu tab, keduanya ikut", (await themes()) === "dark,dark", await themes());
  });

  await section("tasku-light", async () => {
    await open(single([file(code)]), { theme: "tasku-light", preview: null });
    await ready.code();
    const scopeBg = () => ev(`getComputedStyle(${SCOPE}).getPropertyValue("--bg").trim()`);
    check("tasku-light: Same as Works tidak berubah", !(await ev(`!!${SCOPE}`)));
    await choose("Light");
    check("tasku-light: Light memakai token light", /^#fff(fff)?$/.test(await scopeBg()), await scopeBg());
  });

  for (const width of [720]) {
    for (const height of [800, 600]) {
      await section(`${width}x${height}`, async () => {
        await open(single([file(guide)]), { width, height, preview: "light" });
        await ready.md();
        check(`${width}x${height}: tanpa gulir mendatar`, await ev("document.scrollingElement.scrollWidth <= innerWidth"));
        await openThemeMenu();
        check(`${width}x${height}: submenu terlihat utuh`, (await checked()) !== "" && await ev(`[...document.querySelectorAll('[role="menuitemradio"]')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })`));
        await shot(`menu-${width}x${height}`);
      });
    }
  }

  await section("terang isi gelap", async () => {
    await open(single([file(code)]), { theme: "light", preview: null });
    await ready.code();
    await choose("Dark");
    check("Works terang, isi gelap: kode", (await tone(contentText)) === "gelap" && (await bar()) === "terang");
    await shot("terang-kode");
    await open(single([file(guide)]), { theme: "light" });
    await ready.md();
    const text = await ev(`getComputedStyle(${contentText}).color`);
    check("Works terang, isi gelap: Markdown", (await tone(contentText)) === "gelap" && (await lightness(text)) > 0.6, text);
    check("Works terang, isi gelap: diagram Mermaid gelap", await waitFor(async () => (await lightness(await nodeFill())) < 0.35, 15_000), await nodeFill());
    check("dark: aktif di wadah gelap pada root terang", await ev(`(() => { const e = ${SCOPE}.appendChild(document.createElement("div")); e.className = "dark:bg-card"; const c = getComputedStyle(e).backgroundColor; e.remove(); return c !== "rgba(0, 0, 0, 0)"; })()`));
    await shot("terang-markdown");
  });
} catch (error) {
  check("skrip selesai tanpa galat", false, error.message);
} finally {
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
