/**
 * Uji interaksi composer (14b.10a-R) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata).
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   npm run test:composer-interaksi   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-composer-"));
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
const outDir = process.env.COMPOSER_SHOT_DIR || join(here, "out", "shots");
let width = 1280;
mkdirSync(outDir, { recursive: true });
let page;

async function waitFor(fn, timeout = 20_000) {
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
const shot = async (name) => writeFileSync(join(outDir, `composer-${width}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

/** Tombol sungguhan lewat Input (melewati menu aplikasi Electron seperti pengguna). */
async function key(keyName, { ctrl = false, shift = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const ctrlSemicolon = () => key(";", { ctrl: true, code: "Semicolon", vk: 186 });
const ctrlW = () => key("w", { ctrl: true, code: "KeyW", vk: 87 });
const enter = () => key("Enter", { code: "Enter", vk: 13, text: "\r" });

async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}
async function drag(selectorExpr, dx, dy) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", rect.x + (dx * i) / 8, rect.y + (dy * i) / 8);
  await mouse("mouseReleased", rect.x + dx, rect.y + dy, 0);
  return true;
}


const editorBox = `document.querySelector("[data-composer-input]")`;
async function type(text) {
  await page.send("Input.insertText", { text });
}
async function installFetchMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream") || window.__realStream) return realFetch(input, init);
      window.__sent.push([...init.body.entries()].filter(([, v]) => typeof v === "string"));
      const enc = new TextEncoder();
      const body = new ReadableStream({ start(c) { c.enqueue(enc.encode("data: " + JSON.stringify({ type: "done", message: "ok" }) + String.fromCharCode(10, 10))); c.close(); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  })()`);
}
const attach = (name, mime, bytes) =>
  ev(`(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(${JSON.stringify(bytes)})], ${JSON.stringify(name)}, { type: ${JSON.stringify(mime)} }));
    document.querySelector("[data-chat-composer]").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  })()`);
const PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5, 254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

async function openMenuAndPick(triggerLabel, itemPattern) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await click(`[...document.querySelectorAll("[data-composer-controls] button")].find((b) => /${triggerLabel}/.test(b.getAttribute("aria-label") || ""))`);
    // Tunggu menu selesai dianimasikan (posisi stabil) sebelum mengklik item.
    let last = "";
    for (let i = 0; i < 20; i++) {
      await sleep(120);
      const now = await ev(`JSON.stringify(document.querySelector("[role=menu]")?.getBoundingClientRect() ?? null)`);
      if (now !== "null" && now === last) break;
      last = now;
    }
    // Pointer di atas item mencuri fokus keyboard (Radix fokus saat hover): singkirkan dulu.
    await mouse("mouseMoved", 4, 4, 0);
    // Navigasi keyboard (deterministik): ArrowDown sampai item fokus cocok, lalu Enter.
    let picked = false;
    for (let i = 0; i < 10 && !picked; i++) {
      await key("ArrowDown", { code: "ArrowDown", vk: 40 });
      await sleep(60);
      picked = await ev(`/${itemPattern}/.test(document.activeElement?.textContent || "") && document.activeElement?.getAttribute("role")?.startsWith("menuitem")`);
    }
    if (picked) await key("Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    // Menu tertutup dengan animasi keluar: tunggu sampai benar-benar hilang dari DOM.
    for (let i = 0; i < 20 && (await ev(`!!document.querySelector("[role=menu]")`)); i++) await sleep(100);
    await sleep(200);
    if (!(await ev(`!!document.querySelector("[role=menu]")`))) return picked;
    await key("Escape", { code: "Escape", vk: 27 });
    await sleep(300);
  }
  return false;
}
const clearEditor = async () => {
  await key("a", { ctrl: true, code: "KeyA", vk: 65 });
  await key("Backspace", { code: "Backspace", vk: 8 });
};

async function openPage(hash) {
  if (hash === "landing") {
    await ev(`location.hash = "#/chat"`);
  } else {
    const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Audit · ASCII diagram")?.id; })()`);
    await ev(`location.hash = "#/chat?c=${id}"`);
  }
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-controls]") && document.readyState === "complete"`));
  await sleep(900);
  if (hash === "landing") {
    for (let attempt = 0; attempt < 3; attempt++) {
      await key("n", { ctrl: true, code: "KeyN", vk: 78 });
      if (await waitFor(() => ev(`!document.querySelector("[data-question-card]") && !!document.querySelector("[data-composer-controls]") && document.querySelectorAll("[data-message-actions], [data-user-message]").length === 0`), 4000)) break;
    }
    await sleep(600);
  }
}

/** Memuat ulang halaman chat. Stream chat diganti stub lebih dulu (giliran lanjutan goal tidak boleh menyentuh penyedia AI). */
async function reloadChat() {
  await ev(`location.reload()`);
  await waitFor(() => ev(`document.querySelector("[data-composer-controls]") && document.readyState === "complete"`));
  await sleep(900);
}
const STUB_STREAM = `(() => { const real = window.fetch.bind(window); window.fetch = (input, init) => { const url = typeof input === "string" ? input : input.url; if (!url.endsWith("/api/chat/stream")) return real(input, init); const enc = new TextEncoder(); return Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode("data: " + JSON.stringify({ type: "done", message: "ok" }) + String.fromCharCode(10, 10))); c.close(); } }), { status: 200, headers: { "Content-Type": "text/event-stream" } })); }; })()`;

async function suite(theme, where, hash) {
  console.log(`\n== ${theme} · ${where} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await openPage(hash);
  await installFetchMock();

  const layout = await ev(`(() => {
    const controls = document.querySelector("[data-composer-controls]");
    const editor = document.querySelector("[data-composer-input]");
    const label = (el) => el.getAttribute("aria-label") || el.textContent.trim();
    return {
      editorAbove: editor.getBoundingClientRect().bottom <= controls.getBoundingClientRect().top + 1,
      controls: [...controls.querySelectorAll("button")].map(label),
      oldBar: !!document.querySelector("section[aria-label='Work mode']"),
      disclaimer: /mistakes/i.test(document.body.innerText),
    };
  })()`);
  check("area tulis di atas baris kontrol; tidak ada bar mode lama", layout.editorAbove && !layout.oldBar, JSON.stringify(layout));
  const labels = layout.controls.join("|");
  // 7.6 (mockup .cmp): urutan + · Mode · spacer · Model · Mic · Send; pill 28px bulat; Send 32px bulat; radius 20; placeholder.
  const geo = await ev(`(() => {
    const shell = document.querySelector(".composer-shell");
    const by = (re) => [...document.querySelectorAll("[data-composer-controls] button")].find((b) => re.test(b.getAttribute("aria-label") || ""));
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, h: Math.round(r.height), w: Math.round(r.width), r: parseFloat(getComputedStyle(el).borderTopLeftRadius) }; };
    const attach = by(/Attach|Add/i), mode = by(/Work mode:/), model = by(/Model:/), mic = by(/Voice input/), send = by(/^Send$|^Stop/);
    return { shellRadius: parseFloat(getComputedStyle(shell).borderTopLeftRadius), shellBorder: getComputedStyle(shell).borderTopWidth,
      xs: [attach, mode, model, mic, send].map((el) => (el ? Math.round(el.getBoundingClientRect().left) : null)),
      mode: mode && box(mode), model: model && box(model), send: send && box(send),
      ph: document.querySelector("[data-composer-input]")?.getAttribute("data-placeholder") };
  })()`);
  const sortedX = geo.xs.every((x, i, a) => x !== null && (i === 0 || x > a[i - 1]));
  check("urutan bar: + · Mode · Model · Mic · Send", sortedX || (hash === "landing" && geo.xs.slice(1).every((x) => x !== null)), JSON.stringify(geo.xs));
  check("composer radius 20 dan hairline", geo.shellRadius === 20 && parseFloat(geo.shellBorder) <= 1, `${geo.shellRadius} ${geo.shellBorder}`);
  check("pill Mode dan Model 28px bulat; Send 32px bulat", geo.mode?.h === 28 && geo.mode.r >= 14 && geo.model?.h === 28 && geo.model.r >= 14 && geo.send?.h === 32 && geo.send.w === 32 && geo.send.r >= 16, JSON.stringify({ m: geo.mode, d: geo.model, s: geo.send }));
  check("placeholder Reply to Works… (chat; halaman awal punya contoh sendiri)", hash === "landing" || /^Reply to Works/.test(geo.ph || ""), String(geo.ph));
  check("baris kontrol memuat suara, model, mode, kirim; tanpa kalimat peringatan", /Voice input/.test(labels) && /Model:/.test(labels) && /Work mode:/.test(labels) && /Send/.test(labels) && !layout.disclaimer, labels);
  await shot(`${theme}-${where}-1-kosong`);

  if (hash === "chat") {
    // 7.6b (mockup .goal/.prog): tanpa goal tidak ada bilah; dengan goal satu baris 12px selebar composer, bar 60×3, chevron membuka detail.
    check("tanpa goal: tidak ada bilah goal", await ev(`!document.querySelector("[data-goal-bar]")`));
    const goalApi = (method, body) => ev(`(async () => { const id = new URLSearchParams(location.hash.split("?")[1]).get("c"); const r = await fetch(window.works.apiBase + "/api/conversations/" + id + "/goal", { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(body ? JSON.stringify(body) : null)} }); return r.status; })()`);
    const stub = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: STUB_STREAM });
    await goalApi("PUT", { text: "semua test ekspor hijau" });
    await reloadChat();
    const bar = await waitFor(() => ev(`(() => { const b = document.querySelector("[data-goal-bar]"); if (!b) return null; const line = b.lastElementChild; const prog = b.querySelector("[data-goal-prog]"); const cs = getComputedStyle(line); const pr = prog.getBoundingClientRect(); const shell = document.querySelector(".composer-shell").getBoundingClientRect(); const br = b.getBoundingClientRect(); return { text: line.textContent, fs: cs.fontSize, gap: cs.columnGap, pad: cs.paddingLeft, pw: Math.round(pr.width), ph: Math.round(pr.height), left: Math.round(br.left - shell.left), w: Math.round(br.width - shell.width), above: br.bottom <= shell.top, chevron: !!b.querySelector("button[aria-expanded=false]"), fill: getComputedStyle(prog.firstElementChild).backgroundColor }; })()`), 10_000);
    check("dengan goal: bilah satu baris 12px, bar 60×3, selebar composer, di atas composer", Boolean(bar) && bar.fs === "12px" && bar.gap === "8px" && bar.pad === "10px" && bar.pw === 60 && bar.ph === 3 && bar.left === 0 && bar.w === 0 && bar.above && /^Goal: semua test ekspor hijau.*steps$/.test(bar.text), JSON.stringify(bar));
    await shot(`${theme}-${where}-1b-goal`);
    await click(`document.querySelector("[data-goal-bar] button[aria-expanded]")`);
    check("chevron membuka detail goal", Boolean(await waitFor(() => ev(`!!document.querySelector("[data-goal-detail]")`), 3000)));
    await shot(`${theme}-${where}-1c-goal-detail`);
    await goalApi("DELETE");
    await reloadChat();
    check("goal dihapus: bilah hilang", await ev(`!document.querySelector("[data-goal-bar]")`));
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: stub.identifier });
    await installFetchMock();
  }

  if (hash === "landing") check("halaman awal: composer langsung fokus", Boolean(await waitFor(() => ev(`document.activeElement === ${editorBox}`), 4000)));
  await click(editorBox);
  await type("halo");
  check("ikon Enter tidak ada saat ada teks", await ev(`!document.querySelector("[data-composer-enter-hint]")`));
  check("Send aktif dan suara tetap ada", await ev(`(() => { const send = [...document.querySelectorAll("[data-composer-controls] button")].find((b) => b.getAttribute("aria-label") === "Send"); return !send.disabled && !!document.querySelector('[data-composer-controls] [aria-label="Voice input"]'); })()`));
  await clearEditor();

  for (let i = 0; i < 14; i++) {
    await type(`baris ${i}`);
    await key("Enter", { shift: true, code: "Enter", vk: 13, text: "\r" });
  }
  const grown = await ev(`(() => { const e = ${editorBox}; const r = e.getBoundingClientRect(); return { h: Math.round(r.height), scroll: e.scrollHeight > e.clientHeight + 1 }; })()`);
  check("area tulis berhenti tumbuh di batas dan menggulir di dalam", grown.h <= 202 && grown.scroll, JSON.stringify(grown));
  await shot(`${theme}-${where}-2-panjang`);
  await clearEditor();

  await attach("foto.png", "image/png", PNG);
  await attach("laporan.pdf", "application/pdf", [37, 80, 68, 70]);
  await sleep(700);
  const kinds = await ev(`[...document.querySelectorAll("[data-attachment-kind]")].map((el) => el.getAttribute("data-attachment-kind"))`);
  check("gambar = foto, PDF = ikon ekstensi", kinds.includes("image") && kinds.includes("icon"), JSON.stringify(kinds));
  const boxes = await ev(`[...document.querySelectorAll("[data-attachment-kind]")].map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })`);
  check("semua tile lampiran persegi dan berukuran sama", boxes.length === 2 && boxes.every(([w, h]) => w === h && w === boxes[0][0]), JSON.stringify(boxes));
  await shot(`${theme}-${where}-3-lampiran`);
  await click(`document.querySelector('[data-attachment-kind="image"] button')`);
  await sleep(300);
  const after = await ev(`[...document.querySelectorAll("[data-attachment-kind]")].map((el) => el.getAttribute("data-attachment-kind"))`);
  check("X pada thumbnail hanya membuang gambar itu", after.length === 1 && after[0] === "icon", JSON.stringify(after));
  await click(`document.querySelector('[data-attachment-kind="icon"] button')`);
  await sleep(300);

  await ev(`localStorage.removeItem("works.auto-mode-warned")`);
  // L6.4: peringatan Auto kini tersimpan di server (auto_mode_warning_ack), bukan localStorage: setel ulang lewat UI settings (data seed sementara).
  await ev(`fetch(window.works.apiBase + "/api/ui-settings", { method: "PUT", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: JSON.stringify({ auto_mode_warning_ack: false }) }).then((r) => r.status)`);
  await openMenuAndPick("Work mode:", "^Auto");
  await sleep(500);
  check("Auto meminta konfirmasi dahulu", await ev(`!!document.querySelector("[role=alertdialog], [role=dialog]")`));
  await click(`[...document.querySelectorAll("[role=alertdialog] button, [role=dialog] button")].find((b) => /cancel/i.test(b.textContent))`);
  await sleep(400);
  await openMenuAndPick("Work mode:", "^Auto");
  await sleep(500);
  await click(`[...document.querySelectorAll("[role=alertdialog] button, [role=dialog] button")].find((b) => /turn on auto/i.test(b.textContent))`);
  const autoOk = await waitFor(() => ev(`!![...document.querySelectorAll("[data-composer-controls] button")].find((b) => b.getAttribute("aria-label") === "Work mode: Auto")`), 6000);
  const modeColor = (label) => ev(`(() => { const b = [...document.querySelectorAll("[data-composer-controls] button")].find((x) => x.getAttribute("aria-label") === "Work mode: ${label}"); return b ? getComputedStyle(b).color : null; })()`);
  const editorColor = await ev(`getComputedStyle(${editorBox}).color`);
  // Warna bertransisi 150 ms setelah kelas berganti: tunggu sampai berbeda dari warna teks biasa.
  const autoColor = (await waitFor(async () => ((await modeColor("Auto")) !== editorColor ? modeColor("Auto") : null), 3000)) ?? (await modeColor("Auto"));
  check("memilih Auto: label dan warna peringatan", Boolean(autoOk) && autoColor !== editorColor, String(autoColor));
  await shot(`${theme}-${where}-5-auto`);
  await openMenuAndPick("Work mode:", "^Plan");
  const planOk = await waitFor(() => ev(`!![...document.querySelectorAll("[data-composer-controls] button")].find((b) => b.getAttribute("aria-label") === "Work mode: Plan")`), 6000);
  check("memilih Plan mengganti label di tombol", Boolean(planOk), planOk ? "" : await ev(`JSON.stringify({ toasts: [...document.querySelectorAll("[data-sonner-toast]")].map((e) => e.innerText), label: [...document.querySelectorAll("[data-composer-controls] button")].map((b) => b.getAttribute("aria-label")).filter((l) => /Work mode/.test(l || "")), menu: !!document.querySelector("[role=menu]") })`));
  const planColor = (await waitFor(async () => ((await modeColor("Plan")) !== editorColor ? modeColor("Plan") : null), 3000)) ?? (await modeColor("Plan"));
  check("mode Plan memakai warna aksen, berbeda dari Auto", Boolean(planColor) && planColor !== autoColor, `${planColor} vs ${autoColor}`);
  await shot(`${theme}-${where}-4-plan`);
  await openMenuAndPick("Work mode:", "^Manual");
  await sleep(500);

  await click(editorBox);
  await type("pesan uji");
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await sleep(1500);
  check("Enter mengirim pesan", (await ev(`window.__sent.length`)) >= 1, await ev(`JSON.stringify({ sent: window.__sent.length, text: ${editorBox}.innerText, active: document.activeElement.tagName + "." + String(document.activeElement.className).slice(0, 40), menu: !!document.querySelector("[role=menu]"), dialog: !!document.querySelector("[role=dialog],[role=alertdialog]"), toasts: [...document.querySelectorAll("[data-sonner-toast]")].map((e) => e.innerText) })`));
  check("fokus tetap di area tulis setelah kirim", await ev(`document.activeElement === ${editorBox}`));
}

async function landingModel() {
  console.log("\n== model pilihan di halaman awal (backend sungguhan) ==");
  await openPage("landing");
  await installFetchMock();
  await ev(`window.__realStream = true`);
  const picked = await openMenuAndPick("Model:", "gemini");
  await sleep(600);
  const label = await ev(`[...document.querySelectorAll("[data-composer-controls] button")].map((b) => b.getAttribute("aria-label")).find((l) => /^Model:/.test(l))`);
  check("pilihan model di halaman awal tampil di tombol", Boolean(picked) && Boolean(label) && label !== "Model: Auto", String(label));
  await click(editorBox);
  await type("uji model awal");
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await sleep(3000);
  const result = await ev(`(async () => {
    const h = { Authorization: "Bearer " + window.works.token };
    const list = await (await fetch(window.works.apiBase + "/api/conversations?limit=5", { headers: h })).json();
    const newest = list.conversations[0];
    const model = await (await fetch(window.works.apiBase + "/api/conversations/" + newest.id + "/model", { headers: h })).json();
    return { id: newest.id, model: model.model };
  })()`);
  check("percakapan baru memakai model yang dipilih di halaman awal", Boolean(result.model) && `Model: ${result.model}` === label, JSON.stringify(result));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); // jendela lain boleh mencuri fokus OS (N14b-50)
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (width of [1280, 1712]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    for (const theme of ["dark", "light"]) {
      await suite(theme, "awal", "landing");
      await suite(theme, "chat", "chat");
    }
  }
  await landingModel();
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
