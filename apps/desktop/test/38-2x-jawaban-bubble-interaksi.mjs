/**
 * Uji Electron nyata 38.2x (mode jawaban dalam bubble): data SEMENTARA + model palsu lokal. Semua kondisi mockup (Plain/Bubble, terang/gelap),
 * lebar 1280/720, side chat, Settings, aliran dengan tabel (bingkai untuk GIF), bukti mode Plain tidak berubah, dan waktu gambar chat 200 pesan.
 *
 *   node apps/desktop/test/38-2x-jawaban-bubble-interaksi.mjs <frameDir>     (butuh `npm run build` di apps/ui; PARTS=static,settings,side,live,extra,perf,seam,fitur,diagram)
 *   SCALE=1.25 memaksa skala layar (bagian seam); DESKTOP_DIR=<checkout lain>/apps/desktop menjalankan build checkout itu (bagian diagram di main).
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = process.env.DESKTOP_DIR ?? join(here, "..");
const SCALE = Number(process.env.SCALE ?? 0); // 0 = skala layar asli, tanpa paksaan
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const outDir = join(repoRoot, "docs", "design", "screenshots", "jawaban-bubble");
const frameDir = process.argv[2] ?? mkdtempSync(join(tmpdir(), "works-38-2x-frames-"));
mkdirSync(outDir, { recursive: true });
mkdirSync(frameDir, { recursive: true });
const PARTS = (process.env.PARTS ?? "static,settings,side,live,extra,perf,seam,fitur,diagram").split(",");

// --- model palsu: kata kunci di pesan pengguna terakhir memilih perilaku -------------------------------------------------------------------------
const TABLE = "| Plan | Price | Seats |\n|---|---|---|\n| Starter | 5 | 1 |\n| Team | 20 | 10 |";
const STREAM = "Here is the plan I would take, with the reasons written out so you can check them one by one.\n\n" + TABLE + "\n\nThe team plan fits. A small helper for the total:\n\n```python\ndef total(prices):\n    return sum(prices)\n```\n\nThat is all.";
const workDir = mkdtempSync(join(tmpdir(), "works-38-2x-kerja-"));
const fake = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const body = raw ? JSON.parse(raw) : {};
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    const last = JSON.stringify([...(body.messages ?? [])].reverse().find((m) => m.role === "user")?.content ?? "");
    const hasTool = (body.messages ?? []).some((m) => m.role === "tool");
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, message: { role: "assistant", content: "Live test" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 5 } }));
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (delta, finish = null) => res.write("data: " + JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta, finish_reason: finish }], ...(finish ? { usage: { prompt_tokens: 5, completion_tokens: 5 } } : {}) }) + "\n\n");
    const done = (finish = "stop") => {
      send({}, finish);
      res.end("data: [DONE]\n\n");
    };
    send({ role: "assistant" });
    if (/PERMIT/.test(last) && body.tools?.length && !hasTool) {
      send({ content: "I will check the network first." });
      send({ tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "run_shell", arguments: JSON.stringify({ command: "ping -n 2 127.0.0.1", cwd: workDir }) } }] });
      return done("tool_calls");
    }
    if (/FAIL/.test(last)) {
      send({ content: "I started to answer and then " });
      send({ content: "the connection" });
      await sleep(1500);
      return res.destroy();
    }
    if (/STREAM/.test(last)) {
      await sleep(2500);
      for (let i = 0; i < STREAM.length; i += 9) {
        send({ content: STREAM.slice(i, i + 9) });
        await sleep(220);
      }
      return done();
    }
    send({ content: "Done." });
    done();
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const fakeUrl = "http://127.0.0.1:" + fake.address().port + "/v1";

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2x-"));
const seed = JSON.parse(execFileSync(python, ["-I", join(here, "38-2x-seed.py"), dataDir, fakeUrl, workDir], { encoding: "utf8" }).trim().split("\n").pop());
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, ...(SCALE ? [`--force-device-scale-factor=${SCALE}`] : [])], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log("  " + (ok ? "OK   " : "GAGAL") + " " + name + (detail ? " — " + detail : ""));
};
let page;
async function waitFor(fn, timeout = 20_000, step = 150) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(step);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: SCALE ? 0 : 1, mobile: false });
const png = async (clip) => Buffer.from((await page.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data, "base64");
/** Kolom chat saja (tanpa sidebar), supaya gambar kecil dan terbaca. */
const chatClip = () => ev("(() => { const r = (document.querySelector('[data-chat-column]') ?? document.querySelector('main') ?? document.body).getBoundingClientRect(); return { x: r.left, y: 0, width: r.width, height: innerHeight }; })()");
const shot = async (name, dir = outDir, clip) => writeFileSync(join(dir, name + ".png"), await png(clip));
async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(expr) {
  const rect = await ev("(() => { const el = " + expr + "; if (!el) return null; el.scrollIntoView?.({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
  if (!rect) return false;
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
  return true;
}
const api = (method, path, body) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body ? JSON.stringify(JSON.stringify(body)) : "undefined"} }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);

async function setup(theme, answers, extra = "") {
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.appearance", ${JSON.stringify(JSON.stringify({ answers }))}), ${extra} window.__reloading = true, location.hash = "#/chat")`);
  await page.send("Page.reload");
  await waitFor(() => ev("!window.__reloading && !!document.querySelector('[data-composer-input]')"), 30_000);
  await sleep(500);
}
async function openChat(entry) {
  await ev("location.hash = '#/chat'");
  await sleep(200);
  await ev(`location.hash = "#/chat?c=${entry.id}"`);
  await waitFor(() => ev(`!!document.querySelector('[id="msg-${entry.anchor}"]')`), 20_000);
  await sleep(900);
  await ev("(document.activeElement?.blur?.(), null)");
}
const themeState = () => ev("({ theme: document.documentElement.dataset.theme ?? '(dark)', answers: document.documentElement.dataset.answers ?? '', bg: getComputedStyle(document.body).backgroundColor })");

/** Geometri potongan: teks berlatar dan tidak melebihi kolom; tabel/kode/kartu selebar kolom; tanpa gelembung kosong. */
const geometry = () => ev(`(() => {
  const out = { pieces: 0, outside: 0, bad: [] };
  for (const prose of document.querySelectorAll('[data-bot-bubble]:not([role="alert"]) > .chat-prose, [data-side-chat-answer] > .chat-prose')) {
    const width = prose.getBoundingClientRect().width;
    for (const kid of prose.children) {
      const box = kid.getBoundingClientRect();
      if (!box.height) continue;
      const free = kid.matches('div:not([data-chat-section]), figure, [data-media]');
      const style = getComputedStyle(kid);
      const painted = style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.backgroundImage !== "none";
      const name = kid.tagName + " w=" + Math.round(box.width) + "/" + Math.round(width);
      if (free) { out.outside += 1; if (Math.abs(box.width - width) > 1) out.bad.push("outside not full " + name); }
      else { out.pieces += 1; if (!painted) out.bad.push("no bubble " + name); if (box.width > width + 1) out.bad.push("overflow " + name); if (kid.tagName !== "HR" && !kid.textContent.trim() && !kid.querySelector("img,input")) out.bad.push("empty bubble " + name); }
    }
  }
  const scrollers = [...document.querySelectorAll("*")].filter((n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollWidth > n.clientWidth + 1 && n.querySelector(".chat-prose"));
  out.hscroll = document.documentElement.scrollWidth > innerWidth + 1 || scrollers.length > 0;
  out.who = scrollers.map((n) => n.tagName + "." + String(n.className).slice(0, 60) + " " + n.scrollWidth + ">" + n.clientWidth);
  return out;
})()`);

/** Kontras tiap teks (>=4,5) dan ikon (>=3) di dalam bubble pengguna, warna dihitung lewat kanvas. */
const userContrast = () => ev(`(() => {
  const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const paint = (colors) => { ctx.clearRect(0, 0, 1, 1); for (const c of colors) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const rows = [];
  for (const bubble of document.querySelectorAll("[data-user-bubble]")) {
    for (const node of [bubble, ...bubble.querySelectorAll("*")]) {
      const isIcon = node.tagName === "svg";
      const hasText = [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
      if (!isIcon && !hasText) continue;
      const chain = [];
      for (let n = node; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor);
      const bg = paint(chain);
      const value = ratio(paint([...chain, getComputedStyle(node).color]), bg);
      rows.push({ tag: node.tagName, ratio: Math.round(value * 100) / 100, ok: value >= (isIcon ? 3 : 4.5), bg: "rgb(" + bg + ")" });
    }
  }
  return rows;
})()`);

const STATIC = ["short", "long", "table", "code", "media", "mixed", "user", "bot"];
async function staticPart() {
  for (const theme of ["light", "dark"]) {
    let bg = null;
    for (const answers of ["plain", "bubble"]) {
      await size(1280, 800);
      await setup(theme, answers);
      const state = await themeState();
      bg = state.bg;
      check(`[${theme} ${answers}] atribut tema dan setelan terpasang`, state.theme === (theme === "dark" ? "(dark)" : theme) || state.theme === theme, JSON.stringify(state));
      for (const name of STATIC) {
        await size(1280, 800);
        await openChat(seed[name]);
        const height = await ev("Math.min(2600, innerHeight + Math.max(0, ...[...document.querySelectorAll('*')].filter((n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.querySelector('[id^=msg-]')).map((n) => n.scrollHeight - n.clientHeight)))");
        await size(1280, height);
        await sleep(600);
        const geo = await geometry();
        if (answers === "bubble") check(`[${theme} bubble] ${name}: potongan benar, tanpa gelembung kosong, tanpa scroll mendatar`, geo.bad.length === 0 && geo.pieces > 0 && !geo.hscroll, JSON.stringify(geo));
        else check(`[${theme} plain] ${name}: tanpa scroll mendatar`, !geo.hscroll, JSON.stringify(geo.who));
        if (name === "user") {
          const rows = await userContrast();
          check(`[${theme} ${answers}] kontras isi bubble pengguna`, rows.length > 0 && rows.every((r) => r.ok), JSON.stringify(rows));
        }
        await shot(`${name}-${answers}-${theme}-1280`, outDir, await chatClip());
      }
      // Salin dan pilih teks lintas potongan
      await size(1280, 800);
      await openChat(seed.table);
      await ev("(window.__copied = null, navigator.clipboard.writeText = async (t) => { window.__copied = t; })");
      await click("[...document.querySelectorAll('[id=\"msg-" + seed.table.anchor + "\"] button, [data-chat-column] button')].filter((b) => /^copy( answer| message)?$/i.test(b.getAttribute('aria-label') || b.title || b.textContent.trim())).pop()");
      await sleep(300);
      const copied = await ev("window.__copied");
      check(`[${theme} ${answers}] Salin jawaban utuh`, !!copied && copied.includes("Here are the three plans.") && copied.includes("The team plan fits best.") && copied.includes("| Starter |"), JSON.stringify(copied?.slice(0, 80)));
      const selected = await ev(`(() => { const p = document.querySelector('[data-bot-bubble] > .chat-prose'); const s = getSelection(); s.removeAllRanges(); s.selectAllChildren(p); const t = s.toString(); s.removeAllRanges(); return t; })()`);
      check(`[${theme} ${answers}] pilih teks lintas potongan`, /three plans/.test(selected) && /Starter/.test(selected) && /fits best/.test(selected));
      if (answers === "bubble") {
        for (const [width, height] of [[720, 800], [720, 600]]) {
          await size(width, height);
          await openChat(seed.mixed);
          const geo = await geometry();
          check(`[${theme} bubble] mixed ${width}x${height}: tanpa scroll mendatar, potongan benar`, !geo.hscroll && geo.bad.length === 0, JSON.stringify(geo));
          await shot(`mixed-bubble-${theme}-${width}x${height}`);
        }
      }
    }
    console.log("    latar " + theme + ": " + bg);
  }
  // Mode Plain: dengan dan tanpa aturan CSS baru harus sama persis (terang); di gelap hanya bubble pengguna yang berbeda.
  for (const theme of ["light", "dark"]) {
    for (const name of ["mixed", "user"]) {
      await size(1280, 1700);
      await setup(theme, "plain");
      await openChat(seed[name]);
      await sleep(1200);
      const clip = await chatClip();
      await shot(`bukti-${name}-${theme}-dengan`, frameDir, clip);
      const removed = await ev(`(() => { let n = 0; const walk = (owner) => { for (let i = owner.cssRules.length - 1; i >= 0; i--) { const rule = owner.cssRules[i]; const s = rule.selectorText ?? ""; if (s.includes("data-answers") || (s.includes("data-user-bubble") && s.includes("data-contrast"))) { owner.deleteRule(i); n++; } else if (rule.cssRules) walk(rule); } }; for (const sheet of document.styleSheets) walk(sheet); return n; })()`);
      await sleep(500);
      await shot(`bukti-${name}-${theme}-tanpa`, frameDir, clip);
      console.log(`    bukti plain ${name} ${theme}: ${removed} aturan dilepas`);
    }
  }
}

async function settingsPart() {
  for (const theme of ["light", "dark"]) {
    await size(1280, 800);
    await setup(theme, "plain");
    await ev("location.hash = '#/settings?section=appearance'");
    const trigger = "document.querySelector('[aria-label=Answers]')";
    const found = await waitFor(() => ev("!!(" + trigger + ")"), 15_000);
    check(`[${theme}] baris Answers ada di Appearance`, !!found);
    await ev("document.querySelector('[data-answers-example]')?.scrollIntoView({ block: 'center' })");
    await sleep(400);
    await shot(`settings-plain-${theme}`);
    await sleep(1200);
    await click(trigger);
    await waitFor(() => ev("!!document.querySelector('[role=option]')"), 5_000);
    await sleep(500);
    await click("[...document.querySelectorAll('[role=option]')].find((o) => o.textContent.trim() === 'Bubble')");
    const applied = await waitFor(() => ev("document.documentElement.dataset.answers === 'bubble'"), 5_000);
    check(`[${theme}] pilih Bubble: berlaku langsung dan tersimpan`, !!applied && (await ev("JSON.parse(localStorage.getItem('works.appearance')).answers")) === "bubble");
    await ev("document.querySelector('[data-answers-example]')?.scrollIntoView({ block: 'center' })");
    await sleep(500);
    const geo = await geometry();
    check(`[${theme}] contoh di Settings ikut menjadi bubble`, geo.pieces >= 2 && geo.bad.length === 0, JSON.stringify(geo));
    const inset = await ev(`(() => { const ex = document.querySelector('[data-answers-example]'); const card = ex.closest('.pane-card') ?? ex.parentElement; const c = card.getBoundingClientRect(); const e = ex.getBoundingClientRect(); const row = card.querySelector('.card-row').getBoundingClientRect(); return { contoh: [Math.round(e.left - c.left), Math.round(c.right - e.right)], baris: [Math.round(row.left - c.left), Math.round(c.right - row.right)] }; })()`);
    check(`[${theme}] contoh bubble menjorok sama dengan baris kartu`, inset.contoh.join() === inset.baris.join() && inset.contoh[0] > 0, JSON.stringify(inset));
    await shot(`settings-bubble-${theme}`);
  }
  const search = "document.querySelector('input[type=search], input[placeholder*=Search i]')";
  if (await click(search)) {
    await page.send("Input.insertText", { text: "answers" });
    await sleep(600);
    check("pencarian Settings menemukan Answers", await ev("[...document.querySelectorAll('a, button, [role=option], li')].some((n) => /^Answers/.test(n.textContent.trim()))"));
    await shot("settings-cari-dark");
  } else check("kotak cari Settings ditemukan", false);
}

function layout(convId, sideId) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const main = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId };
  const side = { id: "tab-side", kind: "side-chat", title: "Plan check", isPinned: false, color: "green", status: "idle", conversationId: convId, sideChatId: sideId };
  return {
    version: 1,
    root: { type: "split", direction: "horizontal", ratios: [0.62, 0.38], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
    groups: { g0: { id: "g0", tabs: [home, main], activeTabId: "tab-main", recentTabIds: ["tab-home", "tab-main"] }, g1: { id: "g1", tabs: [side], activeTabId: "tab-side", recentTabIds: ["tab-side"] } },
    activeGroupId: "g1",
    preset: "2x1",
    filledGroupId: null,
  };
}
async function sidePart() {
  const created = await api("POST", `/api/conversations/${seed.short.id}/side-chats`, { anchor_message_id: seed.short.anchor, title: "Plan check", messages: [{ role: "user", content: "Check `npm test` for me" }, { role: "assistant", content: "Here is the result.\n\n" + TABLE + "\n\nRun it again with:\n\n```sh\nnpm test\n```" }] });
  check("side chat dibuat", created.status === 201, String(created.status));
  const sideId = created.body?.side_chat?.id;
  for (const theme of ["light", "dark"]) {
    for (const answers of ["plain", "bubble"]) {
      await size(1280, 800);
      await setup(theme, answers, `Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k)), localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout(seed.short.id, sideId)))}),`);
      const shown = await waitFor(() => ev("!!document.querySelector('[data-side-chat] [data-side-chat-answer]')"), 20_000);
      await sleep(900);
      const width = await ev("Math.round(document.querySelector('[data-side-chat-answer]')?.closest('[data-side-chat-tab-pane]')?.getBoundingClientRect().width ?? 0)");
      check(`[${theme} ${answers}] side chat tampil (${width}px)`, !!shown && width > 0);
      if (answers === "bubble") {
        const geo = await geometry();
        check(`[${theme} bubble] side chat: potongan benar, tanpa scroll mendatar`, geo.bad.length === 0 && !geo.hscroll, JSON.stringify(geo));
      }
      const rows = await userContrast();
      check(`[${theme} ${answers}] side chat: kontras bubble pengguna`, rows.every((r) => r.ok), JSON.stringify(rows.filter((r) => !r.ok)));
      await shot(`side-chat-${answers}-${theme}`);
    }
  }
  await ev('(Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k)), 0)');
}

async function ask(prompt) {
  await key("n", { ctrl: true, code: "KeyN", vk: 78 });
  await waitFor(() => ev("!document.querySelector('[data-chat-column] [id^=msg-]')"), 8_000);
  await click("document.querySelector('[data-composer-input]')");
  await page.send("Input.insertText", { text: prompt });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
}
const firstPiece = () => ev("(() => { const prose = document.querySelector('[data-bot-bubble] > .chat-prose'); const p = prose?.firstElementChild; if (!p) return null; const r = p.getBoundingClientRect(); const box = prose.getBoundingClientRect(); return { x: Math.round(r.left - box.left), y: Math.round(r.top - box.top), w: Math.round(r.width), h: Math.round(r.height), blocks: prose.children.length, table: !!prose.querySelector('table'), waiting: !!document.querySelector('[data-thinking]') }; })()");
async function livePart() {
  const buttons = (re) => "[...document.querySelectorAll('button')].find((b) => " + re + ".test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')))";
  for (const [theme, answers] of [["dark", "bubble"], ["light", "bubble"], ["dark", "plain"]]) {
    await size(1280, 800);
    await setup(theme, answers, `Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k)),`);
    await ask("STREAM the plan");
    const thinking = await waitFor(() => ev("!!document.querySelector('[data-thinking]')"), 10_000, 100);
    if (thinking) await shot(`menunggu-${answers}-${theme}`, outDir, await chatClip());
    const samples = [];
    const film = theme === "dark" && answers === "bubble";
    let frame = 0;
    const clip = await chatClip();
    const end = Date.now() + 60_000;
    let tableSeen = false;
    while (Date.now() < end) {
      const s = await firstPiece();
      if (s) samples.push(s);
      if (film) await shot(`frame-${String(frame++).padStart(3, "0")}`, frameDir, clip);
      if (s?.table && !tableSeen) {
        tableSeen = true;
        await sleep(600);
        await shot(`mengalir-${answers}-${theme}`, outDir, clip);
      }
      if (await ev("/That is all\\./.test(document.querySelector('[data-chat-column]')?.innerText ?? '')")) break;
      await sleep(250);
    }
    await sleep(1500);
    samples.push(await firstPiece());
    if (film) await shot(`frame-${String(frame++).padStart(3, "0")}`, frameDir, clip);
    // Sesudah potongan pertama selesai (ada blok berikutnya): posisi dan lebar tetap; tinggi hanya boleh bertambah sekali (padding bawah saat bubble ditutup oleh tabel), tidak bolak-balik.
    const settled = samples.filter((s) => s && s.blocks > 1);
    const same = (k) => new Set(settled.map((s) => s[k])).size <= 1;
    check(`[${theme} ${answers}] aliran dengan tabel: potongan pertama tidak melompat (x, y, tinggi)`, tableSeen && settled.length > 3 && same("x") && same("y") && same("w") && settled.every((v, i) => !i || v.h >= settled[i - 1].h), JSON.stringify({ urutanTinggi: settled.map((s) => s.h + (s.table ? "t" : "")).join(" "), n: settled.length, x: [...new Set(settled.map((s) => s.x))], y: [...new Set(settled.map((s) => s.y))], h: [...new Set(settled.map((s) => s.h))], w: [...new Set(settled.map((s) => s.w))] }));
    if (answers === "bubble") {
      const geo = await geometry();
      check(`[${theme} bubble] sesudah selesai: potongan benar`, geo.bad.length === 0 && geo.pieces >= 3, JSON.stringify(geo));
    }

    await ask("PERMIT ping the host");
    // Tombol opsi terbaca "1 Allow" / "3 Deny" (angka pintasan di depan label).
    const allow = buttons("/^\\s*(\\d+\\s*)?allow\\s*$/i");
    const approve = await waitFor(() => ev("!!(" + allow + ")"), 30_000);
    await sleep(800);
    check(`[${theme} ${answers}] kartu izin tampil`, !!approve);
    await shot(`izin-${answers}-${theme}`, outDir, await chatClip());
    await click(buttons("/^\\s*(\\d+\\s*)?deny\\s*$/i"));
    check(`[${theme} ${answers}] Deny menutup kartu izin`, !!(await waitFor(() => ev("!(" + allow + ")"), 10_000)));
    await sleep(2000);

    await ask("FAIL in the middle");
    const failed = await waitFor(() => ev("!!document.querySelector('[data-chat-column] [role=alert], [data-run-status=failed]') || /try again|retry/i.test(document.querySelector('[data-chat-column]')?.innerText ?? '')"), 90_000, 500);
    await sleep(1500);
    check(`[${theme} ${answers}] gagal di tengah tampil`, !!failed);
    await shot(`gagal-${answers}-${theme}`, outDir, await chatClip());
  }
}

/** Fitur yang menumpang pada DOM jawaban, dalam mode Bubble: penanda penjelasan, Contents, catatan kaki, baca nyaring, sunting pesan. */
async function extraPart() {
  const byText = (text) => `[...document.querySelectorAll('[data-chat-column] button, [data-chat-column] a')].find((n) => n.textContent.trim().startsWith(${JSON.stringify(text)}))`;
  const inView = (selector, text) => ev(`[...document.querySelectorAll(${JSON.stringify(selector)})].some((n) => { const r = n.getBoundingClientRect(); return n.textContent.includes(${JSON.stringify(text)}) && r.top >= 0 && r.bottom <= innerHeight; })`);
  for (const theme of ["light", "dark"]) {
    await size(1280, 800);
    await setup(theme, "bubble", `Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k)),`);

    await openChat(seed.code);
    check(`[${theme}] frasa berpenjelasan tetap disorot di dalam bubble`, !!(await waitFor(() => ev("!!CSS.highlights.get('explain-note')?.size && !!document.querySelector('[data-explain-marker]')"), 10_000)));
    await ev("document.querySelector('[data-explain-marker]')?.click()");
    check(`[${theme}] penanda penjelasan membuka kartunya`, !!(await waitFor(() => ev("!!document.querySelector('[data-explain-card]')"), 5_000)));
    await sleep(500);
    await shot(`penjelasan-bubble-${theme}`, outDir, await chatClip());
    await key("Escape", { vk: 27 });

    await openChat(seed.mixed);
    await ev(`${byText("Contents")}?.scrollIntoView({ block: "start" })`);
    await click(byText("Contents"));
    await sleep(500);
    await click(byText("Steps"));
    await sleep(1200);
    check(`[${theme}] Contents melompat ke judul di dalam bubble`, await inView("[data-bot-bubble] h2", "Steps"));
    await ev(`document.querySelector('[data-bot-bubble] sup a')?.scrollIntoView({ block: "center" })`);
    await sleep(500);
    await click("document.querySelector('[data-bot-bubble] sup a')");
    await sleep(1200);
    check(`[${theme}] catatan kaki melompat ke isinya`, await inView("[data-bot-bubble] li", "A footnote"));
    check(`[${theme}] tombol Read aloud ada di bawah jawaban, di luar bubble`, await ev(`[...document.querySelectorAll('[data-chat-column] button[aria-label="Read answer aloud"]')].some((b) => !b.closest('.chat-prose'))`), await ev(`JSON.stringify([...document.querySelectorAll('button[aria-label="Read answer aloud"]')].map((b) => [!!b.closest('[data-chat-column]'), !!b.closest('[data-bot-bubble]'), !!b.closest('.chat-prose')]))`));

    await openChat(seed.short); // seed.user berlampiran: sunting dinonaktifkan
    await click(`document.querySelector('[data-chat-column] button[aria-label="Edit message"]')`);
    const editing = await waitFor(() => ev(`!!document.querySelector('textarea[aria-label="Edited message text"]')`), 5_000);
    await sleep(500);
    check(`[${theme}] mode sunting pesan di luar bubble pengguna (warna tidak ikut berubah)`, !!editing && (await ev(`!document.querySelector('textarea[aria-label="Edited message text"]').closest('[data-user-bubble]')`)));
    await shot(`sunting-bubble-${theme}`, outDir, await chatClip());
    await click(byText("Cancel"));
  }
}

/** Piksel nyata: kolom di ruang samping tiap deretan potongan harus satu warna (tanpa garis celah di sambungan). Selisih 1/255 = pembulatan komposit, tidak terlihat. */
async function seams() {
  const data = (await png()).toString("base64");
  return ev(`(async () => {
    const image = new Image(); image.src = "data:image/png;base64,${data}"; await image.decode();
    const ratio = image.width / innerWidth;
    const ctx = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const out = { runs: 0, pixels: 0, seams: [] };
    const free = 'div:not([data-chat-section]), figure, [data-media]';
    for (const prose of document.querySelectorAll('[data-bot-bubble] > .chat-prose')) {
      const view = prose.closest('[data-chat-column]')?.querySelector('[class*=overflow-y]');
      const runs = [[]];
      for (const kid of prose.children) { if (kid.matches(free)) runs.push([]); else if (kid.getBoundingClientRect().height) runs.at(-1).push(kid.getBoundingClientRect()); }
      for (const run of runs.filter((r) => r.length > 1)) {
        out.runs += 1;
        const top = Math.max(run[0].top + 20, 150), bottom = Math.min(run.at(-1).bottom - 20, innerHeight - 200);
        if (bottom <= top + 2) continue;
        for (const cssX of [run[0].left + 6, run[0].right - 6]) {
          const x = Math.round(cssX * ratio), y = Math.ceil(top * ratio), h = Math.floor(bottom * ratio) - y;
          const px = ctx.getImageData(x, y, 1, h).data;
          const want = String([px[0], px[1], px[2]]);
          for (let i = 0; i < h; i++) { out.pixels += 1; const got = String([px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]); if (got.split(',').some((v, c) => Math.abs(v - want.split(',')[c]) > 1)) out.seams.push({ y: y + i, got, want }); }
        }
      }
    }
    out.count = out.seams.length; out.seams = out.seams.slice(0, 4); out.dpr = devicePixelRatio;
    return out;
  })()`);
}
async function seamPart() {
  for (const theme of ["light", "dark"]) {
    await size(1280, 800);
    await setup(theme, "bubble");
    for (const [name, height] of [["mixed", 2400], ["long", 2000], ["mixed", 800], ["long", 800]]) {
      await size(1280, height);
      await openChat(seed[name]);
      const offsets = height === 800 ? [0, 101.3, 233.7, 402.5] : [0];
      const found = [];
      for (const offset of offsets) {
        await ev(`[...document.querySelectorAll('*')].filter((n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.querySelector('[id^=msg-]')).forEach((n) => { n.scrollTop = ${offset}; })`);
        await sleep(500);
        found.push(await seams());
      }
      const total = found.reduce((sum, f) => sum + f.count, 0);
      check(`[skala ${SCALE || "asli"} ${theme}] ${name} ${height}px${height === 800 ? " digulir" : ""}: tanpa garis celah`, total === 0 && found.some((f) => f.pixels > 100), JSON.stringify(found));
      if (name === "mixed" && height === 2400) {
        await shot(`seam-${theme}`, frameDir);
        // Kontrol: tanpa tumpukan, pemeriksa yang sama harus melihat garisnya (hanya dicatat, tidak semua skala memunculkannya).
        await ev(`document.head.insertAdjacentHTML('beforeend', '<style id="tanpa-tumpuk">[data-bot-bubble] > .chat-prose > * { box-shadow: none !important }</style>')`);
        await sleep(400);
        console.log("    kontrol tanpa box-shadow: " + JSON.stringify(await seams()));
        await ev("document.getElementById('tanpa-tumpuk').remove()");
      }
    }
  }
}

const label = (name) => `document.querySelector('[data-chat-column] button[aria-label="${name}"]')`;
const byLabel = (re) => `[...document.querySelectorAll('button, [role=menuitem]')].filter((b) => ${re}.test((b.getAttribute('aria-label') || b.textContent || '').trim())).pop()`;
/** Butir 4: fitur yang menumpang pada pesan, mode Bubble, tema gelap (bubble pengguna #d4d4d4) dan terang. */
async function fiturPart() {
  const exported = {};
  for (const [theme, answers] of [["dark", "bubble"], ["light", "bubble"], ["dark", "plain"]]) {
    await size(1280, 800);
    await setup(theme, answers, `Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k)),`);
    const tag = `[${theme} ${answers}]`;
    await openChat(seed.long);

    // Cari: chat desktop tanpa UI Ctrl+F; window.find memakai mesin cari teks Chromium yang sama.
    const find = await ev(`(() => { getSelection().removeAllRanges(); const out = {}; for (const [name, q] of [["pengguna", "how does step 5 work"], ["jawaban", "reads the input and checks it"]]) { getSelection().removeAllRanges(); out[name] = window.find(q, false, true, true) && getSelection().toString(); } return out; })()`);
    check(`${tag} cari teks menemukan isi bubble pengguna dan jawaban`, !!find.pengguna && !!find.jawaban, JSON.stringify(find));
    await ev("(getSelection().removeAllRanges(), window.find('how does step 5 work', false, true, true))");
    await sleep(300);
    const mark = await ev(`(() => { const b = getSelection().anchorNode?.parentElement?.closest('[data-user-bubble]'); if (!b) return null; const s = getComputedStyle(b, '::selection'); return { bg: s.backgroundColor, fg: s.color }; })()`);
    if (theme === "dark") check(`${tag} sorotan pada bubble #d4d4d4 terbaca (putih di atas gelap)`, mark?.bg === "rgb(23, 23, 23)" && mark?.fg === "rgb(255, 255, 255)", JSON.stringify(mark));
    await shot(`cari-${answers}-${theme}`, outDir, await chatClip());
    await ev("getSelection().removeAllRanges()");

    // Penanda pesan 38.2h.
    const lines = await ev("document.querySelectorAll('[aria-label^=\"Message \"][aria-label*=\" of \"]').length");
    check(`${tag} penanda pesan tampil`, lines >= 5, String(lines));
    await click("document.querySelector('[aria-label^=\"Message 1 of\"]')");
    const jumped = await waitFor(() => ev("(() => { const n = [...document.querySelectorAll('[data-user-bubble]')].find((b) => b.textContent.includes('Question 1:')); if (!n) return false; const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()"), 8_000);
    check(`${tag} klik penanda melompat ke pesannya`, !!jumped);
    await sleep(150);
    await shot(`penanda-${answers}-${theme}`, outDir, await chatClip());
    const rows = await userContrast();
    check(`${tag} kontras bubble pengguna saat disorot lompatan`, rows.every((r) => r.ok), JSON.stringify(rows.filter((r) => !r.ok)));

    // Pin as chapter.
    await openChat(seed.table);
    const before = await geometry();
    await click(label("Pin as chapter"));
    const pinned = await waitFor(() => ev("!!(" + label("Unpin chapter") + ")"), 8_000);
    await sleep(700);
    const after = await geometry();
    check(`${tag} Pin as chapter terpasang, bubble tidak berubah`, !!pinned && after.bad.length === before.bad.length && after.pieces === before.pieces, JSON.stringify({ before, after }));
    await shot(`pin-${answers}-${theme}`, outDir, await chatClip());

    // Ekspor (Markdown): isi berkas dibandingkan antar mode.
    await ev("(window.__blobs = [], window.Blob = class extends (window.__Blob ??= window.Blob) { constructor(p, o) { super(p, o); window.__blobs.push(p.join('')); } }, 0)");
    await click(byLabel("/^Chat actions$/"));
    let dbg = "";
    const item = await waitFor(() => ev("!!(" + byLabel("/^Export/") + ")"), 4_000);
    if (item) {
      await ev(byLabel("/^Export/") + ".click()");
      dbg = JSON.stringify({ open: !!(await waitFor(() => ev("!!document.querySelector('[role=dialog] [role=radio]')"), 5_000)), menu: await ev("[...document.querySelectorAll('[role=menuitem]')].map((x) => x.textContent)") });
      // Klik DOM, bukan koordinat: dialog masih beranimasi, klik mouse kadang meleset.
      const md = "document.querySelector('[role=dialog] [role=radio][aria-label=Markdown]')";
      await ev(md + ".click()");
      await waitFor(() => ev(md + "?.getAttribute('aria-checked') === 'true'"), 5_000);
      await ev("[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Download').click()");
      await waitFor(() => ev("(window.__blobs ?? []).length > 0"), 15_000);
      dbg += await ev("JSON.stringify({ n: window.__blobs.map((t) => t.slice(0, 200)), dlg: document.querySelector('[role=dialog]')?.textContent.slice(0, 200) ?? null, toast: [...document.querySelectorAll('[data-sonner-toast]')].map((x) => x.textContent) })");
    }
    const file = await ev("(window.__blobs ?? []).find((t) => t.includes('Here are the three plans.')) ?? null");
    // Waktu ekspor di kepala berkas boleh berbeda antar putaran.
    exported[`${theme} ${answers}`] = file?.replace(/\d{4}-\d\d-\d\d[^\n]*|\d{1,2}:\d\d[^\n]*/g, "") ?? null;
    check(`${tag} ekspor Markdown berisi jawaban utuh`, !!file && file.includes("The team plan fits best.") && file.includes("| Starter |"), JSON.stringify({ item: !!item, file: file?.slice(0, 120), dbg }));
    await key("Escape", { vk: 27 });
    await sleep(400);
    await click(label("Unpin chapter"));
    await waitFor(() => ev("!!(" + label("Pin as chapter") + ")"), 8_000);

    // Baca nyaring.
    await ev("(window.__tts = [], window.__fetch ??= window.fetch, window.fetch = async (u, o) => { const r = await window.__fetch(u, o); if (String(u).includes('tts')) window.__tts.push({ u: String(u), body: o?.body, status: r.status }); return r; }, 0)");
    await click(label("Read answer aloud"));
    const tts = await waitFor(() => ev("window.__tts[0] ?? null"), 20_000);
    await sleep(1200);
    const state = await ev(`({ pause: !!document.querySelector('button[aria-label="Pause audio"]'), toast: document.querySelector('[data-sonner-toast]')?.textContent ?? '' })`);
    check(`${tag} baca nyaring mengirim teks jawaban`, !!tts && String(tts.body).includes("three plans"), JSON.stringify({ status: tts?.status, ...state }));
    if (state.pause) await click(label("Pause audio"));
  }
  const values = Object.values(exported);
  check("ekspor sama persis di mode Bubble dan Plain", values.every(Boolean) && new Set(values).size === 1, JSON.stringify(values.map((v) => v?.length)));
}

/** Diagram mermaid di percakapan "mixed": ukuran SVG terhadap bingkainya, mode Plain dan Bubble. */
async function diagramPart() {
  for (const answers of ["plain", "bubble"]) {
    await size(1280, 2200);
    await setup("dark", answers);
    await openChat(seed.mixed);
    await sleep(4000);
    const probe = await ev(`(() => { const svg = [...document.querySelectorAll('[data-chat-column] svg')].find((n) => /flowchart|mermaid/.test((n.id || '') + (n.getAttribute('aria-roledescription') || '') + n.getAttribute('class'))); if (!svg) { const f = document.querySelector('[data-chat-column] iframe'); return { svg: null, iframe: !!f, teks: document.querySelector('[data-chat-column]').innerText.match(/Diagram[\s\S]{0,120}/)?.[0] }; } const r = svg.getBoundingClientRect(); let box = svg.parentElement; while (box && !/(auto|scroll|hidden)/.test(getComputedStyle(box).overflow)) box = box.parentElement; const b = box?.getBoundingClientRect(); return { svg: [r.left, r.top, r.width, r.height].map(Math.round), bingkai: b && [b.left, b.top, b.width, b.height].map(Math.round), scroll: box && [box.scrollWidth, box.scrollHeight, box.scrollLeft, box.scrollTop], simpul: svg.querySelectorAll('g.node').length, gambar: [...svg.querySelectorAll('g.node')].slice(0, 2).map((g) => { const b = g.getBoundingClientRect(); const s = getComputedStyle(g); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height), s.opacity, s.visibility]; }) }; })()`);
    console.log(`    diagram ${answers}: ${JSON.stringify(probe)}`);
    await shot(`diagram-${answers}`, frameDir, await chatClip());
  }
}

async function perfPart() {
  await size(1280, 800);
  for (const answers of ["plain", "bubble", "plain", "bubble"]) {
    await setup("dark", answers, `Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k)),`);
    const times = [];
    for (let i = 0; i < 6; i++) {
      await openChat(seed.short);
      times.push(await ev(`new Promise((done) => { const t0 = performance.now(); location.hash = "#/chat?c=${seed.perf.id}"; const tick = () => { if (document.querySelector('[id="msg-${seed.perf.anchor}"]')) requestAnimationFrame(() => requestAnimationFrame(() => done(Math.round(performance.now() - t0)))); else requestAnimationFrame(tick); }; tick(); })`));
    }
    await sleep(1500);
    const relayout = await ev(`(async () => { const col = document.querySelector('[data-chat-column]'); const out = []; for (let i = 0; i < 10; i++) { const t0 = performance.now(); col.style.maxWidth = i % 2 ? "" : "600px"; void document.body.offsetHeight; document.querySelector('[id="msg-${seed.perf.anchor}"]')?.getBoundingClientRect(); out.push(performance.now() - t0); await new Promise(requestAnimationFrame); } col.style.maxWidth = ""; return out.sort((a, b) => a - b)[5].toFixed(1); })()`);
    const mounted = await ev("document.querySelectorAll('[id^=msg-]').length");
    const sorted = times.slice(1).sort((a, b) => a - b);
    console.log(`    perf ${answers}: buka chat 200 pesan median ${sorted[2]} ms (${times.join(", ")}), tata letak ulang median ${relayout} ms, pesan terpasang ${mounted}`);
  }
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60_000);
  const parts = { static: staticPart, settings: settingsPart, side: sidePart, live: livePart, extra: extraPart, perf: perfPart, seam: seamPart, fitur: fiturPart, diagram: diagramPart };
  for (const part of PARTS) {
    console.log("\n== " + part + " ==");
    try {
      await parts[part]();
    } catch (error) {
      check(`bagian ${part} berjalan tanpa galat`, false, error.stack?.split("\n").slice(0, 3).join(" | "));
    }
  }
} finally {
  electron.kill();
  fake.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} OK; bingkai: ${frameDir}`);
  process.exit(failed.length ? 1 : 0);
}
