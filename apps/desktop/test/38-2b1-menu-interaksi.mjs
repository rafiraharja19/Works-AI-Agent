/**
 * 38.2b1 bukti Electron: menu `/` berikon dan chip skill. Keyboard sungguhan (CDP), backend asli + model tiruan,
 * skill dan plugin buatan di folder data sementara; light + dark di 1280x800, 720x800, 720x600.
 *   node apps/desktop/test/38-2b1-menu-interaksi.mjs [folder-screenshot] [folder-frame-gif]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "menu-berikon");
const framesDir = process.argv[3];
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2b1-"));

const sent = [];
const mockLlm = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url ?? "").includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "qwen-local-382b", object: "model" }] }));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  let body = {};
  try {
    body = JSON.parse(raw);
  } catch {
    body = {};
  }
  const content = "Done. The summary is ready.";
  sent.push(raw);
  const model = body.model || "qwen-local-382b";
  if (!body.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: "c1", object: "chat.completion", model, choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 4 } }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.write(`data: ${JSON.stringify({ id: "c1", object: "chat.completion.chunk", model, choices: [{ index: 0, delta: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 4 } })}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
});
await new Promise((resolve) => mockLlm.listen(0, "127.0.0.1", resolve));

execFileSync(
  python,
  ["-c", `
import json, pathlib, sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
import provider_router, plugin_store, skills_store
db.reset()
db.execute("UPDATE providers SET enabled = 0")
provider_router.upsert_provider("ollama", "openai_compat", "Ollama", "http://127.0.0.1:${mockLlm.address().port}/v1", None, True)
provider_router.upsert_model("qwen-local-382b", "ollama", "qwen-local-382b", {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, ["qwen-local-382b"])
seed = pathlib.Path(${JSON.stringify(join(dataDir, "seed"))})
for name, description in (("pdf-reports", "Build a formatted PDF report from notes"), ("meeting-notes", "Turn a transcript into decisions and actions"), ("release-checklist", "Check a release before shipping it")):
    folder = seed / name
    folder.mkdir(parents=True)
    (folder / "SKILL.md").write_text(f"---\\nname: {name}\\ndescription: {description}\\n---\\nMARKER-{name}\\n", encoding="utf-8")
    skills_store.stage(folder, source="folder")
    skills_store.approve(name)
plugin = seed / "team"
(plugin / ".claude-plugin").mkdir(parents=True)
(plugin / "commands").mkdir()
(plugin / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "team", "version": "1.0.0", "description": "Team helpers"}), encoding="utf-8")
(plugin / "commands" / "standup.md").write_text("---\\ndescription: Summarize yesterday's work\\n---\\nSummarize $ARGUMENTS\\n", encoding="utf-8")
plugin_store.stage(plugin, source="folder")
plugin_store.approve("team")
db.close()
`],
  { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" } },
);

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail && !ok ? ` — ${detail}` : ""}`);
};

const shot = async (name) => {
  await sleep(350); // transisi composer 180 ms
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 25_000) {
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

const EDITOR = ".composer-shell [data-composer-input]";
const LIST = '[role="listbox"][aria-label="Type / for quick commands"]';
const chatTab = { id: "t0", kind: "chat", title: "t0", isPinned: false, color: null, status: "idle", providerId: "anthropic" };
const LAYOUT = { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [chatTab], activeTabId: "t0", recentTabIds: ["t0"] } }, activeGroupId: "g0", preset: "1", filledGroupId: null };

async function openNewChat({ theme, width, height }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`(() => {
    window.__worksReloading = true;
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(width < 900 ? "1" : "0")});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(LAYOUT))});
    location.hash = "#/chat";
    location.reload();
  })()`);
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(EDITOR)})`));
  await waitForStableBox(page, ".composer-shell");
}

const key = async (name, code, modifiers = 0) => {
  const event = { key: name, code: name, windowsVirtualKeyCode: code, modifiers };
  if (name === "Enter") {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...event, text: "\r", unmodifiedText: "\r" });
  } else await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await sleep(200);
};
async function typeKeys(text, onKey) {
  for (const char of text) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: char, text: char, unmodifiedText: char });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: char });
    await sleep(40);
    if (onKey) await onKey();
  }
  await sleep(250);
}
const ENTER = () => key("Enter", 13);
const TAB = () => key("Tab", 9);
const ESC = () => key("Escape", 27);
const DOWN = () => key("ArrowDown", 40);
const UP = () => key("ArrowUp", 38);
const LEFT = () => key("ArrowLeft", 37);
const BACKSPACE = () => key("Backspace", 8);
const DELETE = () => key("Delete", 46);
const UNDO = () => key("z", 90, 2);

async function clearComposer() {
  await ev(`(() => { const e = document.querySelector(${JSON.stringify(EDITOR)}); e.focus(); getSelection().selectAllChildren(e); })()`);
  await BACKSPACE();
}

const state = () => ev(`(() => {
  const editor = document.querySelector(${JSON.stringify(EDITOR)});
  const read = (node) => node.nodeType === 3 ? node.data : node.dataset?.composerChip ?? (node.tagName === "BR" ? "" : [...node.childNodes].map(read).join(""));
  const list = document.querySelector(${JSON.stringify(LIST)});
  const panel = list?.parentElement;
  const rect = panel?.getBoundingClientRect();
  const options = list ? [...list.querySelectorAll('[role="option"]')] : [];
  // Bagian panel yang benar-benar terlihat: tidak terpotong layar atau leluhur ber-overflow.
  let clipTop = 0;
  for (let e = panel?.parentElement; e; e = e.parentElement) if (getComputedStyle(e).overflowY !== "visible") clipTop = Math.max(clipTop, e.getBoundingClientRect().top);
  const hit = rect ? document.elementFromPoint(rect.left + 20, rect.top + 4) : null;
  return {
    value: read(editor),
    chips: [...editor.querySelectorAll("[data-composer-chip]")].map((c) => c.textContent),
    chipHeights: [...editor.querySelectorAll("[data-composer-chip]")].map((c) => Math.round(c.getBoundingClientRect().height)),
    menu: !!list,
    groups: list ? [...list.querySelectorAll('[role="group"]')].map((g) => g.firstElementChild.textContent) : [],
    names: options.map((o) => o.querySelector("b")?.textContent),
    disabled: options.filter((o) => o.getAttribute("aria-disabled") === "true").map((o) => o.querySelector("b")?.textContent + " / " + o.lastElementChild.textContent),
    selected: options.find((o) => o.getAttribute("aria-selected") === "true")?.querySelector("b")?.textContent ?? null,
    rowHeight: options[0] ? Math.round(options[0].getBoundingClientRect().height) : null,
    icons: options.filter((o) => o.querySelector("svg")).length,
    listHeight: list ? Math.round(list.getBoundingClientRect().height) : null,
    scrollable: list ? list.scrollHeight > list.clientHeight : false,
    panel: rect && { top: Math.round(rect.top), bottom: Math.round(rect.bottom), left: Math.round(rect.left), right: Math.round(rect.right), clipTop: Math.round(clipTop), topHit: Boolean(panel && hit && panel.contains(hit)) },
    empty: panel?.querySelector('[role="status"]')?.textContent ?? null,
    fonts: options[0] ? [...options[0].querySelectorAll(":scope > b, :scope > b + span")].map((e) => getComputedStyle(e).fontSize) : [],
    iconWidth: options[0]?.querySelector("svg") ? Math.round(options[0].querySelector("svg").getBoundingClientRect().width) : null,
    shell: (() => { const r = document.querySelector(".composer-shell")?.getBoundingClientRect(); return r && { left: r.left, width: r.width }; })(),
    box: rect && { left: rect.left, width: rect.width },
    // Baris project di bawah composer (hanya New chat) dan pil saran di bawahnya.
    strip: !!document.querySelector("[data-composer-strip]"),
    pills: (() => { const e = document.querySelector("[data-landing-chips]"); if (!e) return null; const r = e.getBoundingClientRect(); return { hidden: getComputedStyle(e).visibility === "hidden", cut: !!rect && r.top < rect.bottom && r.bottom > rect.top }; })(),
    // Alasan redup harus utuh: satu baris, tidak terpotong, tidak keluar baris.
    cutReasons: options.filter((o) => o.getAttribute("aria-disabled") === "true").filter((o) => { const e = o.lastElementChild; const r = e.getBoundingClientRect(); return e.scrollWidth > e.clientWidth || r.right > o.getBoundingClientRect().right + 0.5 || r.height > 20; }).length,
    aligns: list ? [...list.querySelectorAll('[role="group"] > [role="presentation"]')].map((e) => getComputedStyle(e).textAlign) : [],
    inner: { w: innerWidth, h: innerHeight },
    theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth - innerWidth,
    text: document.body.innerText,
  };
})()`);

const api = (path, init) => ev(`(async () => {
  const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } });
  return { status: r.status, body: await r.json().catch(() => null) };
})()`);

// Lebar menu = lebar composer, paling banyak 640 px kecuali ada baris project di bawah composer; rata kiri (selisih 1 px = garis tepi composer).
const slim = (s) => s.box && s.shell && Math.abs(s.box.width - (s.strip ? s.shell.width : Math.min(640, s.shell.width))) <= 2 && Math.abs(s.box.left - s.shell.left) <= 1;
// Pil saran tidak boleh tersisa separuh di sekitar kartu: tersembunyi, atau sama sekali tidak bersinggungan.
const pillsClean = (s) => !s.pills || s.pills.hidden || !s.pills.cut;
const menuFits = (s) => s.panel && s.panel.top >= s.panel.clipTop && s.panel.left >= 0 && s.panel.right <= s.inner.w && s.panel.bottom <= s.inner.h && s.panel.topHit && s.overflow <= 0;

async function openMenuShots(tag, where) {
  await clearComposer();
  await typeKeys("/");
  await waitFor(async () => (await state()).groups.includes("Skills")); // daftar skill baru diambil saat `/` pertama
  let s = await state();
  check(`${tag} ${where}: menu terbuka berkelompok`, s.menu && s.groups.includes("Commands") && s.groups.includes("Works") && s.groups.includes("Skills") && s.groups.includes("Plugins"), JSON.stringify(s.groups));
  const row = s.inner.w < 768 ? 40 : 30; // layar sempit: target sentuh 40 px (styles.css)
  check(`${tag} ${where}: baris ${row} px berikon, daftar paling tinggi 264 px dan bergulir`, s.rowHeight === row && s.icons === s.names.length && s.listHeight <= 264 && s.scrollable, JSON.stringify([s.rowHeight, s.icons, s.names.length, s.listHeight, s.scrollable]));
  check(`${tag} ${where}: nama 13 px, deskripsi 12 px, ikon 14 px`, s.fonts.join() === "13px,12px" && s.iconWidth === 14, JSON.stringify([s.fonts, s.iconWidth]));
  check(`${tag} ${where}: baris project hanya di New chat`, s.strip === (where === "new"), JSON.stringify(s.strip));
  check(`${tag} ${where}: ${s.strip ? "selebar composer (ada baris project)" : "lebar maks 640 px"}, rata kiri`, slim(s), JSON.stringify([s.box, s.shell]));
  check(`${tag} ${where}: pil saran tidak terpotong`, pillsClean(s), JSON.stringify(s.pills));
  console.log(`      menu ${JSON.stringify(s.box)} composer ${JSON.stringify(s.shell)}`);
  check(`${tag} ${where}: judul kelompok rata kiri`, s.aligns.length > 0 && s.aligns.every((a) => a === "left" || a === "start"), JSON.stringify(s.aligns));
  check(`${tag} ${where}: menu utuh di layar`, menuFits(s), JSON.stringify({ panel: s.panel, inner: s.inner, overflow: s.overflow }));
  await shot(`${tag}-${where}-1-menu`);

  await typeKeys("rep");
  s = await state();
  check(`${tag} ${where}: pencarian tanpa judul kelompok`, s.groups.length === 0 && s.names.includes("pdf-reports") && menuFits(s), JSON.stringify([s.names, s.panel]));
  check(`${tag} ${where}: kartu pendek, pil saran tidak terpotong`, pillsClean(s), JSON.stringify([s.pills, s.panel]));
  await shot(`${tag}-${where}-2-cari`);

  await typeKeys("zzz");
  s = await state();
  check(`${tag} ${where}: hasil kosong`, s.empty === "No command matches" && s.names.length === 0, JSON.stringify([s.empty, s.names]));
  await shot(`${tag}-${where}-3-kosong`);
  await ESC();
  s = await state();
  check(`${tag} ${where}: Esc menutup, teks tetap`, !s.menu && s.value === "/repzzz", JSON.stringify([s.menu, s.value]));
  check(`${tag} ${where}: menu tertutup, pil saran tampil lagi`, !s.pills || !s.pills.hidden, JSON.stringify(s.pills));
}

async function chips(tag, where) {
  await clearComposer();
  await typeKeys("Use /pdf");
  let s = await state();
  check(`${tag} ${where}: di tengah kalimat hanya skill`, s.menu && s.names.length === 1 && s.names[0] === "pdf-reports", JSON.stringify(s.names));
  await ENTER();
  await typeKeys("on the notes, then /meet");
  await TAB();
  await typeKeys("please");
  s = await state();
  check(`${tag} ${where}: dua chip skill di dalam kalimat, menu tertutup`, s.chips.length === 2 && !s.menu && s.value === "Use /pdf-reports on the notes, then /meeting-notes please", JSON.stringify([s.value, s.chips, s.menu]));
  check(`${tag} ${where}: tinggi chip 20 px`, s.chipHeights.every((h) => h === 20), JSON.stringify(s.chipHeights));
  await shot(`${tag}-${where}-4-dua-chip`);
}

async function dimmed(tag, where) {
  await clearComposer();
  await typeKeys("/learn ");
  let s = await state();
  check(`${tag} ${where}: menu tertutup setelah perintah menjadi chip`, !s.menu && s.chips.length === 1, JSON.stringify([s.menu, s.chips]));
  await typeKeys("/");
  s = await state();
  check(`${tag} ${where}: skill redup dengan alasannya`, s.menu && s.disabled.length === 4 && s.disabled.includes("learn / Already added") && s.disabled.filter((row) => row.includes("Not available with /learn")).length === 3 && menuFits(s), JSON.stringify([s.disabled, s.panel]));
  check(`${tag} ${where}: alasan redup utuh`, s.cutReasons === 0, JSON.stringify([s.cutReasons, s.box]));
  await shot(`${tag}-${where}-5-redup`);
  // 38.2b2: perintah lain ikut tampil (menggantikan /learn), jadi saring sampai hanya baris redup.
  await typeKeys("pd");
  await ENTER();
  s = await state();
  check(`${tag} ${where}: Enter pada baris redup tidak melakukan apa-apa`, s.chips.length === 1 && s.menu && s.value === "/learn /pd", JSON.stringify([s.value, s.chips, s.menu]));
  await clearComposer();
}

/** Jendela tinggi: di New chat menu membuka ke atas, lebarnya tetap selebar composer dan pil saran tetap tampil. */
async function tall(tag) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });
  await waitForStableBox(page, ".composer-shell");
  await clearComposer();
  await typeKeys("/");
  const s = await state();
  const side = await ev(`document.querySelector("[data-slash-menu]")?.dataset.side`);
  check(`${tag} tinggi: menu membuka ke atas, selebar composer`, side === "top" && s.strip && slim(s) && menuFits(s), JSON.stringify([side, s.box, s.shell, s.panel]));
  check(`${tag} tinggi: pil saran tetap tampil`, s.pills && !s.pills.hidden && !s.pills.cut, JSON.stringify(s.pills));
  await shot(`${tag}-tinggi-1100-atas`);
  await clearComposer();
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitForStableBox(page, ".composer-shell");
}

/** Composer lebih sempit dari 640 px: menu selebar composer, alasan redup tetap utuh. */
async function narrow(tag) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 560, height: 700, deviceScaleFactor: 1, mobile: false });
  await waitForStableBox(page, ".composer-shell");
  await clearComposer();
  await typeKeys("/learn ");
  await typeKeys("/");
  const s = await state();
  check(`${tag} 560: menu selebar composer sempit`, slim(s) && s.shell.width < 640, JSON.stringify([s.box, s.shell]));
  check(`${tag} 560: alasan redup utuh`, s.disabled.length === 4 && s.cutReasons === 0, JSON.stringify([s.disabled, s.cutReasons]));
  await shot(`${tag}-sempit-560-redup`);
  await clearComposer();
}

async function keyboard(tag) {
  await clearComposer();
  await typeKeys("/");
  let s = await state();
  const first = s.selected;
  await DOWN();
  s = await state();
  check(`${tag} ↓ memindah pilihan`, s.selected === s.names[1], JSON.stringify([first, s.selected]));
  await UP();
  await UP();
  s = await state();
  check(`${tag} ↑ dari baris pertama ke baris terakhir`, s.selected === s.names.at(-1), JSON.stringify([s.selected, s.names.at(-1)]));
  await clearComposer();
  await typeKeys("see https://example.com/");
  s = await state();
  check(`${tag} URL tidak membuka menu`, !s.menu, s.value);
  await clearComposer();
  await typeKeys("open src/");
  s = await state();
  check(`${tag} path tidak membuka menu`, !s.menu, s.value);
  await clearComposer();
  await typeKeys("/goal ");
  s = await state();
  check(`${tag} /goal + spasi: menu tertutup`, !s.menu && s.chips.length === 1, JSON.stringify([s.menu, s.chips]));
  await typeKeys("ship it /rel");
  await ENTER();
  s = await state();
  check(`${tag} skill setelah chip perintah`, s.chips.length === 2 && s.value === "/goal ship it /release-checklist ", JSON.stringify([s.value, s.chips]));
  // Caret sesudah chip (spasinya bagian chip): satu panah melompati chip, satu Delete menghapusnya.
  await LEFT();
  await DELETE();
  s = await state();
  check(`${tag} satu panah melompati chip, satu Delete menghapusnya`, s.chips.length === 1, JSON.stringify([s.value, s.chips]));
  await UNDO();
  s = await state();
  check(`${tag} urungkan mengembalikannya`, s.chips.length === 2, JSON.stringify([s.value, s.chips]));
  await clearComposer();
  await typeKeys("Use /pdf");
  await ENTER();
  await typeKeys("/pdf");
  s = await state();
  check(`${tag} skill yang sama redup "Already added"`, s.disabled.some((row) => row.includes("Already added")), JSON.stringify(s.disabled));
  await clearComposer();
}

/** Kirim sungguhan: isi skill sampai ke model; skill yang dimatikan ditolak dan draf kembali. */
async function sending(tag) {
  await clearComposer();
  await typeKeys("Use /pdf");
  await ENTER();
  await typeKeys("on the notes");
  const before = sent.length;
  await ENTER();
  await waitFor(() => ev(`document.body.innerText.includes("The summary is ready")`), 30_000);
  await waitForStableBox(page, ".composer-shell");
  const request = sent.slice(before).find((raw) => raw.includes("MARKER-pdf-reports"));
  check(`${tag} isi skill sampai ke model`, request, `permintaan: ${sent.length - before}`);
  check(`${tag} teks ke model tanpa sintaks chip`, request && request.includes("Use pdf-reports on the notes") && !request.includes("Use /pdf-reports"), request?.slice(-600));

  await ev(`document.querySelector(${JSON.stringify(EDITOR)}).focus()`);
  await typeKeys("Goal check /goal");
  let s = await state();
  check(`${tag} di tengah pesan /goal tidak ditawarkan`, !s.names.includes("goal"), JSON.stringify(s.names));
  await clearComposer();
  await typeKeys("/goal tidy the notes /meet");
  await ENTER();
  await ENTER();
  const goal = await waitFor(async () => {
    const listed = (await api("/api/conversations?limit=10")).body;
    const conv = (listed.conversations ?? listed.items ?? listed)[0].id;
    const found = (await api(`/api/conversations/${conv}/goal`)).body?.goal;
    return found ? { found, conv } : null;
  }, 15_000);
  check(`${tag} /goal tersimpan dengan teks tanpa sintaks chip`, goal?.found.text === "tidy the notes meeting-notes", JSON.stringify(goal?.found));
  if (goal) await api(`/api/conversations/${goal.conv}/goal`, { method: "DELETE" });
  await waitFor(() => ev(`!document.querySelector('[aria-label="Stop"]')`), 20_000);
  await sleep(1500);

  await clearComposer();
  await typeKeys("Check /rel");
  await ENTER();
  await typeKeys("now");
  await api("/api/skills/release-checklist/enabled", { method: "POST", body: JSON.stringify({ enabled: false }) });
  const count = sent.length;
  await ENTER();
  await sleep(1500);
  s = await state();
  check(`${tag} skill ditolak: draf kembali`, s.value === "Check /release-checklist now", JSON.stringify([s.value, s.chips]));
  check(`${tag} skill ditolak: galat tampil, model tidak dipanggil`, /release-checklist/i.test(s.text) && /(turned off|disabled|off)/i.test(s.text) && !sent.slice(count).some((raw) => raw.includes("Check release-checklist now")), s.text.slice(-400));
  await shot(`${tag}-6-ditolak`);
  await api("/api/skills/release-checklist/enabled", { method: "POST", body: JSON.stringify({ enabled: true }) });
  await clearComposer();
}

async function recordGif() {
  mkdirSync(framesDir, { recursive: true });
  await clearComposer();
  await waitForStableBox(page, ".composer-shell");
  const rect = await ev(`(() => { const r = document.querySelector(".composer-shell").getBoundingClientRect(); const y = Math.max(0, r.top - 150); return { x: r.left - 8, y, width: r.width + 16, height: innerHeight - y, scale: 1 }; })()`);
  let n = 0;
  const frame = async () => {
    await sleep(120);
    const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: rect });
    writeFileSync(join(framesDir, `${String(n++).padStart(3, "0")}.png`), Buffer.from(data, "base64"));
  };
  await frame();
  await typeKeys("Use /pdf", frame);
  await ENTER(); await frame();
  await typeKeys("then /", frame);
  await DOWN(); await frame();
  await ENTER(); await frame();
  await typeKeys("please", frame);
  await BACKSPACE(); await frame();
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const backgrounds = {};

  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [[1280, 800], [720, 800], [720, 600]]) {
      const tag = `${theme}-${width}x${height}`;
      console.log(`\n=== ${tag} ===`);
      await openNewChat({ theme, width, height });
      let s = await state();
      backgrounds[theme] = s.bg;
      check(`${tag} tema terpasang`, s.theme === theme, s.theme);
      await openMenuShots(tag, "new");
      await chips(tag, "new");
      await dimmed(tag, "new");
      if (width === 1280) await tall(tag);
      if (width === 1280) await keyboard(tag);
      if (width === 1280 && theme === "light" && framesDir) await recordGif();

      // Chat lama: satu giliran dulu, lalu menu dan chip di composer percakapan.
      await clearComposer();
      await typeKeys("List the files");
      await ENTER();
      await waitFor(() => ev(`!!document.querySelector("[data-workspace-tab-bar]") && document.body.innerText.includes("The summary is ready")`), 30_000);
      await waitForStableBox(page, ".composer-shell");
      await ev(`document.querySelector(${JSON.stringify(EDITOR)}).focus()`);
      await openMenuShots(tag, "chat");
      await chips(tag, "chat");
      await dimmed(tag, "chat");
      if (width === 1280) await sending(tag);
      if (height === 600) await narrow(tag);
    }
  }
  check("latar terang dan gelap berbeda", backgrounds.light && backgrounds.light !== backgrounds.dark, JSON.stringify(backgrounds));
  console.log(JSON.stringify(backgrounds));
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  mockLlm.close();
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  await sleep(1500);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\nTotal cek: ${results.length}, gagal: ${bad}`);
  process.exit(bad ? 1 : 0);
}
