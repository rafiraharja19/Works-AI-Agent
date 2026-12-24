/**
 * Uji 34.18c di Electron nyata lewat CDP: tab sementara, tautan berkas di chat (Utama, Bot, side chat), penolakan, Changes, tata letak lama.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works. `shell.*` diganti pencatat, jadi tidak ada yang dibuka sungguhan.
 *
 *   node test/34-18c-tab-sementara-interaksi.mjs      (butuh `npm run build -w @works/ui`; FP_OUT = folder tangkapan layar, FP_ONLY = nama butir dipisah koma)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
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

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fp18c-")));
const dataDir = join(temp, "data");
const garden = join(temp, "Garden");
const orchard = join(temp, "Orchard");
const kitchen = join(temp, "Kitchen");
const outside = join(temp, "Backup");
for (const dir of [dataDir, garden, orchard, kitchen, outside, join(garden, "src")]) mkdirSync(dir);
const outDir = process.env.FP_OUT ?? join(tmpdir(), "works-fp18c-shots");
mkdirSync(outDir, { recursive: true });

const put = (path, text) => (writeFileSync(path, text), path);
const schedule = join(garden, "src", "schedule.ts");
const scheduleText = `export type Bed = { id: number; crop: string; days: number };\n\n${Array.from({ length: 80 }, (_, i) => `export const bed${i + 1}: Bed = { id: ${i + 1}, crop: "Lettuce", days: ${20 + i} };`).join("\n")}\n`;
put(schedule, scheduleText);
const notes = put(join(garden, "notes.md"), "# Garden notes\n\nGARDEN-NOTES: water the raised beds in the morning.\n");
put(join(orchard, "notes.md"), "# Orchard notes\n\nORCHARD-NOTES: prune the apple trees in July.\n");
put(join(kitchen, "notes.md"), "# Kitchen notes\n\nKITCHEN-NOTES: soak the beans overnight.\n");
const created = ["plan.md", "crops.md", "beds.md", "gone.md"].map((name) => put(join(garden, name), `# ${name}\n\nContent of ${name}.\n`));
const gone = created[3];
const env_ = put(join(garden, ".env"), "TOKEN=SECRET-VALUE-ENV\n");
put(join(garden, "server.pem"), "SECRET-VALUE-PEM\n");
const oldPlan = put(join(outside, "old-plan.md"), "# Old plan\n\nSECRET-VALUE-OUTSIDE\n");

const answer = [
  "The watering plan is ready. Open any file:",
  "",
  "- [schedule at line 60](src/schedule.ts:60)",
  `- [schedule by Windows path](<${schedule}:40>)`,
  "- The bed list starts at `src/schedule.ts:20`.",
  "- [garden notes](notes.md)",
  "- [env file](server.pem)",
  `- [old plan](<${oldPlan}>)`,
  "- [missing notes](missing.md)",
  "",
  "Not file links: [script link](javascript:alert(1)), [data link](data:text/html,hi), [share one](<\\\\\\\\server\\\\share\\\\a.txt>), [share two](//server/a.txt), [share three](file://server/a.txt), `\\\\server\\share\\a.txt`, `//server/a.txt`, `file://server/a.txt`.",
].join("\n");

const seed = `import sys, json, pathlib
sys.path.insert(0, sys.argv[1])
from store import audit, db, checkpoints, chat_data, bots, bot_teams
import side_chat
spec = json.loads(sys.stdin.read())
db.reset()
for folder in spec["folders"]:
    audit.add_folder(folder, "readwrite")
team_id = bot_teams.get_default_team()["id"]
bot = bots.create_bot(team_id, "cook", "Cook")
def conversation(title, folder, content, **extra):
    conv = db.insert("conversations", {"title": title, **extra})
    chat_data.set_work_folder(conv["id"], folder)
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Show me the files."})
    reply = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": content, "parent_id": user["id"]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (reply["id"], conv["id"]))
    return conv["id"], reply["id"]
a, anchor = conversation("Garden", spec["folders"][0], spec["answer"])
b, _ = conversation("Orchard", spec["folders"][1], "Orchard reply without files.")
c, _ = conversation("Kitchen", spec["folders"][2], "See the [kitchen notes](notes.md).", bot_id=bot["id"])
side = side_chat.create_tab(a, anchor, [{"role": "user", "content": "Where are the notes?"}, {"role": "assistant", "content": "Here are the [side notes](notes.md)."}], "Plan check")
checkpoints.record_created(spec["created"], tool="write_file", conversation_id=a, task_id="task-1")
checkpoints.snapshot([spec["schedule"]], tool="edit_file", conversation_id=a, task_id="task-1")
text = pathlib.Path(spec["schedule"]).read_text(encoding="utf-8")
pathlib.Path(spec["schedule"]).write_text(text.replace("days: 20 }", "days: 21 }"), encoding="utf-8", newline="")
print(json.dumps({"a": a, "b": b, "c": c, "bot": bot["id"], "side": side["id"]}))`;
const ids = JSON.parse(
  execFileSync(python, ["-I", "-c", seed, agentDir], {
    env: { ...process.env, WORKS_DATA_DIR: dataDir },
    input: JSON.stringify({ folders: [garden, orchard, kitchen], answer, created: [...created, env_], schedule }),
    encoding: "utf8",
  })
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
  const fileTabs = () =>
    ev(`[...document.querySelectorAll('[data-tab-id][data-tab-kind="file-preview"]')].map((e) => { const t = e.querySelector("span.truncate"); return { id: e.getAttribute("data-tab-id"), title: t?.textContent ?? "", italic: !!t?.classList.contains("italic"), struck: !!t?.classList.contains("line-through") }; })`);
  const tabTitled = (title) => `[...document.querySelectorAll('[data-tab-id][data-tab-kind="file-preview"]')].find((e) => e.querySelector("span.truncate")?.textContent === ${JSON.stringify(title)})`;

  const tab = (id, kind, title, extra) => ({ id, kind, title, isPinned: false, color: "blue", status: "idle", ...extra });
  const chatA = tab("t-a", "chat", "Garden", { conversationId: ids.a });
  const chatB = tab("t-b", "chat", "Orchard", { conversationId: ids.b });
  const single = (tabs) => ({ version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs, activeTabId: tabs[0].id, recentTabIds: [tabs[0].id] } }, activeGroupId: "g0", preset: "1", filledGroupId: null });
  const split = (left, right) => ({
    version: 1,
    root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
    groups: { g0: { id: "g0", tabs: [left], activeTabId: left.id, recentTabIds: [left.id] }, g1: { id: "g1", tabs: [right], activeTabId: right.id, recentTabIds: [right.id] } },
    activeGroupId: "g0",
    preset: "2x1",
    filledGroupId: null,
  });

  async function open(layout, { theme = "light", width = 1280, rail = "1", conversation = ids.a } = {}) {
    await size(width);
    // Ditanam sebelum skrip aplikasi jalan: menulis dari halaman lama ditimpa lagi oleh penyimpanan tata letaknya sendiri.
    const store = { "works.setup.skipped": "1", "works.theme": theme, "works.sidebarCollapsed": "0", "works.railOpen": "0", "works.workspaceLayout.v1:umum": JSON.stringify(layout) };
    const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem(k, v); location.hash = "#/chat?c=${conversation}";` });
    await ev(`(window.works.desktop.setTheme("${theme}"), window.__reloading = true)`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__reloading && !!document.querySelector('[data-workspace-tab-bar]') && !!document.querySelector('[data-tab-id]')`), 30_000);
    await sleep(500);
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    // Session rail dibuka lewat tombolnya, seperti pengguna.
    if (rail === "1" && (await ev(`document.querySelector("[data-rail-toggle]")?.getAttribute("aria-pressed") === "false"`))) await mouse(q("[data-rail-toggle]"));
  }

  const backToChat = async () => {
    await mouse(q('[data-tab-id="t-a"]'));
    await waitFor(() => ev(`!!${byText("button", "garden notes")}`));
  };
  async function ensureCard(label) {
    await waitFor(() => ev(`!!${q(`section[aria-label="${label}"]`)}`));
    if (await ev(`${q(`section[aria-label="${label}"]`)}?.getAttribute("data-state") === "closed"`)) {
      await mouse(q(`section[aria-label="${label}"] button[aria-expanded]`));
      await sleep(300);
    }
  }
  const cardRow = (label, name) => `[...document.querySelectorAll('section[aria-label="${label}"] button')].find((e) => e.textContent.includes(${JSON.stringify(name)}))`;
  const openFromCard = async (label, name) => {
    await backToChat();
    await ensureCard(label);
    await mouse(cardRow(label, name));
    await waitFor(async () => (await fileTabs()).some((t) => t.title === name));
  };
  const highlighted = (line) =>
    ev(`(() => { const e = document.querySelector('[data-line="${line}"][data-line-highlight="true"]'); if (!e) return false; const r = e.getBoundingClientRect(); let box = e.parentElement; while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement; const s = box?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight }; return box && box.scrollTop >= 0 && r.top >= s.top && r.bottom <= Math.min(s.bottom, innerHeight) ? (box.scrollTop > 0 || "atas") : false; })()`);

  const noSecret = async () => !(await hasText("SECRET-VALUE"));
  const viewOptions = async () => {
    const combo = q('[role="combobox"][aria-label="View"]');
    if (!(await ev(`!!${combo}`))) return [];
    await mouse(combo);
    await waitFor(() => ev(`!!document.querySelector('[role="option"]')`), 5_000);
    const options = await ev(`[...document.querySelectorAll('[role="option"]')].map((e) => e.textContent.trim())`);
    for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await waitFor(() => ev(`!document.querySelector('[role="listbox"]')`), 5_000);
    return options;
  };

  /** Jalankan satu butir; galat satu butir tidak menghentikan butir lain. */
  const section = async (name, work) => {
    if (process.env.FP_ONLY && !process.env.FP_ONLY.split(",").includes(name)) return;
    try {
      await work();
    } catch (error) {
      check(`${name}: skrip`, false, error.message);
    }
  };

  if (!process.env.FP_SHOTS_ONLY) {
    await section("kartu Files", async () => {
      await open(single([chatA]));
      for (const name of ["plan.md", "crops.md", "beds.md"]) await openFromCard("Files", name);
      let tabs = await fileTabs();
      check("Files: tiga klik berturut-turut memakai satu tab", tabs.length === 1 && tabs[0].title === "beds.md", JSON.stringify(tabs));
      check("Files: tab sementara bernama miring", tabs[0]?.italic, JSON.stringify(tabs));
      await mouse(tabTitled("beds.md"), { clicks: 2 });
      check("klik dua kali menahan tab (tidak miring)", await waitFor(async () => (await fileTabs()).every((t) => !t.italic)));
      await openFromCard("Files", "plan.md");
      tabs = await fileTabs();
      check("tab yang ditahan tetap ada di samping tab sementara", tabs.length === 2 && tabs.some((t) => t.title === "beds.md" && !t.italic) && tabs.some((t) => t.title === "plan.md" && t.italic), JSON.stringify(tabs));
    });

    await section("tautan", async () => {
      await open(single([chatA]), { rail: "0" });
      for (const [label, expression, line] of [
        ["tautan markdown", byText("button", "schedule at line 60"), 60],
        ["jalur Windows", byText("button", "schedule by Windows path"), 40],
        ["jalur backtick", byText("button", "src/schedule.ts:20"), 20],
      ]) {
        await backToChat();
        await mouse(expression);
        check(`${label}: membuka tab`, await waitFor(async () => (await fileTabs()).some((t) => t.title === "schedule.ts" && t.italic)));
        const seen = await waitFor(() => highlighted(line), 8_000);
        check(`${label}: baris ${line} disorot dan terlihat`, seen, String(seen));
        if (line > 30) check(`${label}: tampilan menggulir ke baris ${line}`, seen === true, String(seen));
      }
    });

    await section("penolakan", async () => {
      await open(single([chatA]));
      await openFromCard("Files", ".env");
      check(".env: ditolak", await waitText("This file may contain secrets"));
      check(".env: isi tidak tampil", await noSecret());
      for (const [label, link, notice] of [
        ["kunci .pem", "env file", "This file may contain secrets"],
        ["di luar folder kerja", "old plan", "This file is outside your folders"],
        ["berkas tidak ada", "missing notes", "File not found"],
      ]) {
        await backToChat();
        await mouse(byText("button", link));
        check(`${label}: penolakan tampil`, await waitText(notice));
        check(`${label}: tidak ada isi bocor`, await noSecret());
      }
    });

    await section("tautan berbahaya", async () => {
      await open(single([chatA]), { rail: "0" });
      await backToChat();
      const before = { log: readFileSync(hookLog, "utf8").length, network: network.length, navigations: navigations.length };
      const labels = ["script link", "data link", "share one", "share two", "share three", "\\\\server\\share\\a.txt", "//server/a.txt", "file://server/a.txt"];
      const shape = await ev(`(${JSON.stringify(labels)}).map((label) => { const all = [...document.querySelectorAll("[data-pane-group] *")].filter((e) => e.textContent.trim() === label); const e = all.at(-1); if (!e) return { label, found: false }; const hit = e.closest("button, a"); return { label, found: true, button: hit?.tagName === "BUTTON", href: hit?.getAttribute("href") ?? null }; })`);
      check("semua label berbahaya ada di jawaban", shape.every((s) => s.found), JSON.stringify(shape.filter((s) => !s.found)));
      check("tidak satu pun menjadi tombol berkas atau href berbahaya", shape.every((s) => !s.button && !s.href), JSON.stringify(shape.filter((s) => s.button || s.href)));
      for (const label of labels) await mouse(`[...document.querySelectorAll("[data-pane-group] *")].filter((e) => e.textContent.trim() === ${JSON.stringify(label)}).at(-1)`);
      await sleep(800);
      check("klik: tidak ada tab berkas terbuka", (await fileTabs()).length === 0);
      check("klik: tidak ada navigasi atau jendela baru", navigations.length === before.navigations && (await ev(`location.href.startsWith("app://works/") && !!${byText("button", "garden notes")}`)), JSON.stringify(navigations.slice(before.navigations)));
      const log = readFileSync(hookLog, "utf8").slice(before.log);
      check("klik: tidak ada openPath/openExternal", !/^shell\./m.test(log), log);
      check("klik: tidak ada jalur UNC yang sampai ke proses utama", !/server/i.test(log), log);
      const external = network.slice(before.network).filter((url) => !/^(app:|http:\/\/127\.0\.0\.1|data:image|blob:)/.test(url));
      check("klik: tidak ada permintaan jaringan keluar", external.length === 0, external.join(" "));
      // Kontrol positif: pencatat memang menangkap ipc, shell, dan jaringan.
      await ev(`window.works.desktop.openFile(${JSON.stringify(notes)}, ${JSON.stringify(ids.a)}).catch(() => "failed")`);
      check("kontrol: pencatat menangkap ipc dan shell.openPath", await waitFor(() => /^shell\.openPath .*notes\.md/m.test(readFileSync(hookLog, "utf8"))) && /^ipc /m.test(readFileSync(hookLog, "utf8")));
      check("kontrol: pencatat jaringan menangkap permintaan API", network.some((url) => url.startsWith("http://127.0.0.1")));
    });

    for (const [label, right, link, expected] of [
      ["side chat", tab("t-side", "side-chat", "Plan check", { conversationId: ids.a, sideChatId: ids.side }), "side notes", "GARDEN-NOTES"],
      ["chat Bot", tab("t-bot", "chat", "Cook", { conversationId: ids.c, botId: ids.bot }), "kitchen notes", "KITCHEN-NOTES"],
    ]) {
      await section(label, async () => {
        await open(split(chatB, right), { conversation: ids.b, rail: "0" });
        check(`${label}: tautan tampil di pane kedua sementara percakapan lain aktif`, await waitFor(() => ev(`!!${byText("button", link)}`)) && (await waitText("Orchard reply")));
        // Pane diaktifkan dulu: SetupBanner (tanpa penyedia) muncul di pane aktif dan menggeser isi di tengah klik.
        await mouse(q(`[data-tab-id="${right.id}"]`));
        await sleep(400);
        await mouse(byText("button", link));
        const shown = await waitFor(async () => (await hasText(expected)) || (await hasText("ORCHARD-NOTES")) || (await hasText("File not found")));
        check(`${label}: membuka berkas dari folder percakapannya sendiri`, shown && (await hasText(expected)) && !(await hasText("ORCHARD-NOTES")));
      });
    }

    await section("Changes", async () => {
      await open(single([chatA]));
      await backToChat();
      await ensureCard("Changes");
      // Roll back di kartu rail bernama "Undo all"; konfirmasinya "Roll back this turn?".
      await mouse(cardRow("Changes", "Undo all"));
      check("Roll back tersedia di kartu Changes", await waitText("Roll back this turn?"));
      for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      // Tunggu dialog benar-benar lepas: selama animasi tutup, klik ke halaman masih tertahan.
      await waitFor(() => ev(`!document.querySelector('[role="alertdialog"], [role="dialog"]') && getComputedStyle(document.body).pointerEvents !== "none"`));
      await openFromCard("Changes", "schedule.ts");
      const view = () => ev(`${q('[role="combobox"][aria-label="View"]')}?.textContent.trim()`);
      check("Changes: berkas yang diubah membuka tampilan Changes", await waitFor(async () => (await view()) === "Changes by Works"), JSON.stringify({ view: await view(), tabs: await fileTabs(), dialog: await hasText("Roll back this turn?") }));
      await backToChat();
      check("Changes: Roll back masih tercapai sesudah tab dibuka", await waitFor(() => ev(`${cardRow("Changes", "Undo all")}?.disabled === false`), 5_000));
      await backToChat();
      await mouse(byText("button", "garden notes"));
      await waitText("GARDEN-NOTES");
      const options = await viewOptions();
      check("Changes: tidak ditawarkan untuk berkas yang tidak diubah", options.length > 0 && !options.includes("Changes by Works"), JSON.stringify(options));
      // Berkas yang sama dibuka dari percakapan lain: percakapan itu tidak mengubahnya.
      await open(single([tab("t-x", "file-preview", "schedule.ts", { filePath: schedule, conversationId: ids.b })]), { conversation: ids.b, rail: "0" });
      await waitFor(() => ev(`!!document.querySelector('pre[aria-label="schedule.ts"]')`));
      await sleep(500);
      const other = await viewOptions();
      check("Changes: tidak tampil di percakapan yang tidak mengubah berkas itu", !other.includes("Changes by Works"), JSON.stringify(other));
    });

    await section("tata letak lama", async () => {
      await open(single([tab("t-old", "file-preview", "notes.md", { filePath: notes, conversationId: ids.a })]), { rail: "0" });
      await mouse(q('[data-tab-id="t-old"]'));
      check("tata letak tanpa isPreview tetap terbuka", await waitText("GARDEN-NOTES"));
      const tabs = await fileTabs();
      check("tab lama dianggap tab tetap (tidak miring)", tabs.length === 1 && !tabs[0].italic, JSON.stringify(tabs));
    });
  }

  const shot = async (name) => {
    await sleep(500); // transisi tema dan gulir
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  };
  for (const theme of ["dark", "light"]) {
    await section(`gambar ${theme}`, async () => {
      writeFileSync(gone, "# gone.md\n\nThis file is deleted while its tab is open.\n");
      await open(single([chatA]), { theme });
      await ensureCard("Files");
      await shot(`${theme}-1-chat`);
      await mouse(cardRow("Files", "beds.md"));
      await waitText("Content of beds.md");
      await mouse(tabTitled("beds.md"), { clicks: 2 });
      await openFromCard("Files", "plan.md");
      await mouse(tabTitled("plan.md"));
      await waitText("Content of plan.md");
      await shot(`${theme}-2-tab`);
      await backToChat();
      await mouse(byText("button", "schedule at line 60"));
      await waitFor(() => highlighted(60));
      await shot(`${theme}-3-baris`);
      await openFromCard("Changes", "schedule.ts");
      await waitFor(async () => (await ev(`${q('[role="combobox"][aria-label="View"]')}?.textContent.trim()`)) === "Changes by Works");
      await shot(`${theme}-4-changes`);
      await openFromCard("Files", "gone.md");
      await waitText("This file is deleted while");
      await sleep(900); // pemantau sudah punya stat awal
      rmSync(gone);
      check(`${theme}: berkas terhapus bernama dicoret`, await waitFor(async () => (await fileTabs()).some((t) => t.title === "gone.md" && t.struck) && (await hasText("deleted from disk"))));
      await shot(`${theme}-5-terhapus`);
      await openFromCard("Files", ".env");
      await waitText("This file may contain secrets");
      await shot(`${theme}-6-env`);
      await open(single([chatA]), { theme, width: 720, rail: "0" });
      await mouse(byText("button", "schedule at line 60"));
      await waitFor(() => highlighted(60));
      await shot(`${theme}-7-sempit`);
      check(`${theme}: 720 px tanpa gulir mendatar`, await ev("document.scrollingElement.scrollWidth <= innerWidth"));
    });
  }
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
