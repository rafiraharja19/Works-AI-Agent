/**
 * 38.2b2 bukti Electron: gabungan mode + model + tugas + skill, urutan kirim, dan kegagalan tiap langkah. Keyboard
 * sungguhan (CDP), backend asli + model tiruan, data di folder sementara. "Server menolak" ditiru dengan CDP `Fetch`.
 *   node apps/desktop/test/38-2b2-gabungan-interaksi.mjs <urutan|gagal|tampilan|gif> [folder-screenshot|folder-frame]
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
const part = process.argv[2];
if (!["urutan", "gagal", "tampilan", "gif"].includes(part)) throw new Error("bagian: urutan | gagal | tampilan | gif");
const outDir = process.argv[3] ?? join(repoRoot, "docs", "design", "screenshots", "gabungan-perintah");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2b2-"));
const MODELS = ["qwen-local-382b2", "qwen-strong-382b2"];
const STRONG = MODELS[1];

const mockLlm = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url ?? "").includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: MODELS.map((id) => ({ id, object: "model" })) }));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body = {};
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    body = {};
  }
  const content = "Done. The summary is ready.";
  const model = body.model || MODELS[0];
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
for model in ${JSON.stringify(MODELS)}:
    provider_router.upsert_model(model, "ollama", model, {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, [${JSON.stringify(MODELS[0])}])
seed = pathlib.Path(${JSON.stringify(join(dataDir, "seed"))})
for name, description in (("pdf-reports", "Build a formatted PDF report from notes"), ("meeting-notes", "Turn a transcript into decisions and actions")):
    folder = seed / name
    folder.mkdir(parents=True)
    (folder / "SKILL.md").write_text(f"---\\nname: {name}\\ndescription: {description}\\n---\\nMARKER-{name}\\n", encoding="utf-8")
    skills_store.stage(folder, source="folder")
    skills_store.approve(name)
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

/** Badan JSON, atau kolom multipart (stream chat). */
function readBody(raw) {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    const fields = {};
    for (const [, name, value] of raw.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n--/g)) fields[name] = value;
    return fields;
  }
}

// Setiap permintaan yang mengubah data dicatat; `rejects` membuat "server" menolak yang cocok dengan 500.
let requests = [];
let rejects = [];
async function intercept() {
  page.on(({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    const path = new URL(request.url).pathname;
    const verb = request.method;
    if (!["GET", "OPTIONS", "HEAD"].includes(verb)) {
      let body = {};
      body = readBody(request.postData ?? "");
      requests.push({ verb, path, body });
    }
    const reject = rejects.some((rule) => rule.verb === verb && rule.path.test(path));
    void (reject
      ? page.send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 500,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }],
          body: Buffer.from(JSON.stringify({ detail: "Rejected by the test server." })).toString("base64"),
        })
      : page.send("Fetch.continueRequest", { requestId })
    ).catch(() => {});
  });
  await page.send("Fetch.enable", { patterns: [{ urlPattern: "*/api/*" }] });
}
/** Ringkasan permintaan kirim, berurutan. Hal lain (audit UI, penanda baca) diabaikan. */
const sendOrder = () =>
  requests
    .map(({ verb, path, body }) => {
      if (/\/api\/work-mode\/settings$/.test(path)) return `${verb} work-mode ${body.mode}`;
      if (/\/conversations\/[^/]+\/mode$/.test(path)) return `${verb} mode ${body.mode}`;
      if (/\/conversations\/[^/]+\/model$/.test(path)) return `${verb} model ${body.model}`;
      if (/\/conversations\/[^/]+\/goal$/.test(path)) return `${verb} goal ${body.text ?? ""}`.trim();
      if (/\/api\/chat\/stream$/.test(path)) return `${verb} stream`;
      return null;
    })
    .filter(Boolean);

const EDITOR = ".composer-shell [data-composer-input]";
const LIST = '[role="listbox"]:is([aria-label="Type / for quick commands"], [aria-label="Choose a model"])';
const tab = (conversationId) => ({ id: "t0", kind: "chat", title: "t0", isPinned: false, color: null, status: "idle", providerId: "anthropic", ...(conversationId && { conversationId }) });
const layout = (conversationId) => ({ version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [tab(conversationId)], activeTabId: "t0", recentTabIds: ["t0"] } }, activeGroupId: "g0", preset: "1", filledGroupId: null });

async function openChat({ theme = "light", width = 1280, height = 800, conversation } = {}) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`(() => {
    window.__worksReloading = true;
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(width < 900 ? "1" : "0")});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.auto-mode-warned", "1");
    localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout(conversation)))});
    location.hash = "#/chat";
    location.reload();
  })()`);
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(EDITOR)})`));
  await waitForStableBox(page, ".composer-shell");
  if (conversation) await waitFor(() => ev(`document.body.innerText.includes("The summary is ready")`));
  await ev(`document.querySelector(${JSON.stringify(EDITOR)}).focus()`);
}

const key = async (name, code, modifiers = 0) => {
  const event = { key: name, code: name, windowsVirtualKeyCode: code, modifiers };
  if (name === "Enter") await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...event, text: "\r", unmodifiedText: "\r" });
  else await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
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
const ESC = () => key("Escape", 27);
const BACKSPACE = () => key("Backspace", 8);

async function clearComposer() {
  await ev(`(() => { const e = document.querySelector(${JSON.stringify(EDITOR)}); e.focus(); getSelection().selectAllChildren(e); })()`);
  await BACKSPACE();
}
const paste = async (text) => {
  await ev(`(() => { const data = new DataTransfer(); data.setData("text/plain", ${JSON.stringify(text)});
    document.querySelector(${JSON.stringify(EDITOR)}).dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); })()`);
  await sleep(300);
};

const state = () => ev(`(() => {
  const editor = document.querySelector(${JSON.stringify(EDITOR)});
  const read = (node) => node.nodeType === 3 ? node.data : node.dataset?.composerChip ?? (node.tagName === "BR" ? "" : [...node.childNodes].map(read).join(""));
  const list = document.querySelector(${JSON.stringify(LIST)});
  const panel = list?.parentElement?.getBoundingClientRect();
  const options = list ? [...list.querySelectorAll('[role="option"]')] : [];
  const chips = [...editor.querySelectorAll("[data-composer-chip]")];
  const last = chips.at(-1);
  const after = last && getComputedStyle(last, "::after");
  const box = editor.getBoundingClientRect();
  const hint = after && after.content !== "none" && after.content !== '""' ? after.content.slice(1, -1) : null;
  // Kotak petunjuk argumen (pseudo-element) diperkirakan dari huruf yang sama, untuk memastikan tidak keluar kolom.
  let hintRight = null;
  if (hint) { const c = document.createElement("canvas").getContext("2d"); c.font = after.fontWeight + " " + after.fontSize + " " + after.fontFamily; hintRight = last.getBoundingClientRect().right + 10 + c.measureText(hint).width; }
  return {
    value: read(editor),
    chips: chips.map((c) => c.textContent),
    chipRows: new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top))).size,
    chipsInside: chips.every((c) => { const r = c.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5; }),
    hint, hintFits: hintRight === null || hintRight <= box.right + 0.5,
    sendDisabled: document.querySelector('.composer-shell button[aria-label="Send"]')?.disabled ?? null,
    menu: !!list, label: list?.getAttribute("aria-label"),
    groups: list ? [...list.querySelectorAll('[role="group"]')].map((g) => g.firstElementChild.textContent) : [],
    names: options.map((o) => o.querySelector("b")?.textContent),
    rows: options.map((o) => ({ name: o.querySelector("b")?.textContent, note: o.lastElementChild.textContent, disabled: o.getAttribute("aria-disabled") === "true", logo: !!o.querySelector("[data-provider-logo]"),
      cut: o.lastElementChild.scrollWidth > o.lastElementChild.clientWidth || o.lastElementChild.getBoundingClientRect().right > o.getBoundingClientRect().right + 0.5 })),
    panel: panel && { top: panel.top, bottom: panel.bottom, left: panel.left, right: panel.right },
    inner: { w: innerWidth, h: innerHeight },
    theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth - innerWidth,
    toasts: [...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.innerText.replace(/\\s+/g, " ").trim()),
    text: document.body.innerText,
  };
})()`);

const api = (path, init) => ev(`(async () => {
  const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } });
  return { status: r.status, body: await r.json().catch(() => null) };
})()`);
const goalOf = async (id) => (await api(`/api/conversations/${id}/goal`)).body?.goal ?? null;
const modeOf = async (id) => (await api(`/api/conversations/${id}/mode`)).body?.mode;
const modelOf = async (id) => (await api(`/api/conversations/${id}/model`)).body?.model ?? null;
/** Setelan chat lama kembali ke titik awal supaya tiap kasus benar-benar mengirim PUT. */
async function resetConversation(id) {
  await api(`/api/conversations/${id}/mode`, { method: "PUT", body: JSON.stringify({ mode: "manual" }) });
  await api(`/api/conversations/${id}/model`, { method: "PUT", body: JSON.stringify({ model: null }) });
  await api(`/api/conversations/${id}/goal`, { method: "DELETE" });
}

/** Satu giliran di New chat, lalu id percakapannya. */
async function newConversation() {
  await openChat();
  await typeKeys("List the files");
  await ENTER();
  await waitFor(() => ev(`document.body.innerText.includes("The summary is ready")`), 40_000);
  const listed = (await api("/api/conversations?limit=10")).body;
  return (listed.conversations ?? listed.items ?? listed)[0].id;
}

/** Ketik `/plan /model <kuat>` lewat menu. */
async function settingsChips(mode = "plan") {
  await typeKeys(`/${mode} `);
  await typeKeys("/model ");
  await waitFor(async () => (await state()).label === "Choose a model");
  await typeKeys("strong");
  await ENTER();
}
async function skill(name) {
  await typeKeys(`/${name}`);
  await waitFor(async () => (await state()).names.includes("pdf-reports") || (await state()).names.includes("meeting-notes"));
  await ENTER();
}
async function send(wait = 1800) {
  requests = [];
  await ENTER();
  await sleep(wait);
  return sendOrder();
}
const idle = () => waitFor(() => ev(`!document.querySelector('.composer-shell [aria-label="Stop"]')`), 30_000);

async function urutan() {
  const conv = await newConversation();

  // Gabungan penuh: mode + model + goal + skill, semua lewat papan ketik.
  await openChat({ conversation: conv });
  await resetConversation(conv);
  await settingsChips();
  await typeKeys("/goal ");
  await typeKeys("ship the report ");
  await skill("pdf-re");
  let s = await state();
  check("gabungan penuh: empat chip", s.chips.length === 4, JSON.stringify([s.chips, s.value]));
  await shot("1-gabungan-penuh-chip");
  let order = await send(2500);
  // Sesudah goal tersimpan, penggerak goal memulai gilirannya sendiri (POST stream).
  check("gabungan penuh: urutan PUT mode, PUT model, PUT goal", JSON.stringify(order.slice(0, 3)) === JSON.stringify([`PUT mode plan`, `PUT model ${STRONG}`, "PUT goal ship the report pdf-reports"]) && order.slice(3).every((o) => o === "POST stream"), JSON.stringify(order));
  const goalRequest = requests.find((r) => /\/goal$/.test(r.path));
  check("gabungan penuh: skill terkirim lewat `skills`", JSON.stringify(goalRequest?.body.skills) === '["pdf-reports"]', JSON.stringify(goalRequest?.body));
  s = await state();
  check("gabungan penuh: kolom kosong sesudahnya", s.value === "" && s.chips.length === 0, s.value);
  check("gabungan penuh: tersimpan di server", (await modeOf(conv)) === "plan" && (await modelOf(conv)) === STRONG && (await goalOf(conv))?.text === "ship the report pdf-reports", JSON.stringify([await modeOf(conv), await modelOf(conv), await goalOf(conv)]));

  // /goal clear tetap berlaku.
  await idle();
  await clearComposer();
  await typeKeys("/goal clear");
  order = await send();
  check("/goal clear: DELETE goal, tanpa pesan", JSON.stringify(order) === JSON.stringify(["DELETE goal"]) && !(await goalOf(conv)), JSON.stringify(order));

  // Mode + model + pesan biasa + skill.
  await resetConversation(conv);
  await openChat({ conversation: conv });
  await settingsChips("auto");
  await typeKeys("summarize ");
  await skill("meet");
  order = await send(2500);
  check("pesan: urutan PUT mode, PUT model, POST stream", JSON.stringify(order) === JSON.stringify([`PUT mode auto`, `PUT model ${STRONG}`, "POST stream"]), JSON.stringify(order));
  const stream = requests.find((r) => /stream$/.test(r.path));
  check("pesan: teks tanpa sintaks chip, skill terpisah", stream?.body.message === "summarize meeting-notes" && stream?.body.skills === "meeting-notes", JSON.stringify(stream?.body));
  await idle();

  // Hanya setelan tanpa teks.
  await resetConversation(conv);
  await openChat({ conversation: conv });
  await typeKeys("/plan ");
  order = await send();
  check("hanya mode: PUT mode saja, tidak ada pesan", JSON.stringify(order) === '["PUT mode plan"]', JSON.stringify(order));
  await resetConversation(conv);
  await openChat({ conversation: conv });
  await settingsChips("auto");
  order = await send();
  check("hanya mode + model: dua PUT, tidak ada pesan", JSON.stringify(order) === JSON.stringify(["PUT mode auto", `PUT model ${STRONG}`]), JSON.stringify(order));

  // Tempel: setelan yang akan diterapkan harus tampil sebagai chip; tidak ada yang terkirim sendiri.
  await resetConversation(conv);
  await openChat({ conversation: conv });
  requests = [];
  await paste(`/auto /model ${STRONG}`);
  s = await state();
  check("tempel `/auto /model`: dua chip, belum ada yang terkirim", s.chips.length === 2 && sendOrder().length === 0 && s.sendDisabled === false, JSON.stringify([s.value, s.chips, sendOrder()]));
  await shot("1-tempel-setelan");
  await clearComposer();
  requests = [];
  await paste("Please explain /auto and /model to me");
  s = await state();
  check("tempel di tengah kalimat: teks biasa", s.chips.length === 0, JSON.stringify(s.chips));
  order = await send(2500);
  check("tempel di tengah kalimat: hanya pesan, mode dan model tidak berubah", JSON.stringify(order) === '["POST stream"]' && (await modeOf(conv)) === "manual" && (await modelOf(conv)) === null, JSON.stringify(order));
  await idle();

  // New chat: mode disimpan lalu pesan membawa model.
  await openChat();
  await settingsChips();
  await typeKeys("hello");
  order = await send(2500);
  const first = requests.find((r) => /stream$/.test(r.path));
  check("New chat: PUT work-mode lalu POST stream dengan model", JSON.stringify(order) === '["PUT work-mode plan","POST stream"]' && first?.body.model === STRONG, JSON.stringify([order, first?.body.model]));
  await idle();
  await api("/api/work-mode/settings", { method: "PUT", body: JSON.stringify({ mode: "manual" }) });
}

async function gagal() {
  const conv = await newConversation();
  const full = async (conversation = conv) => {
    rejects = [];
    await resetConversation(conversation);
    await openChat({ conversation });
    await settingsChips();
    await typeKeys("/goal ");
    await typeKeys("ship the report ");
    await skill("pdf-re");
    return state();
  };
  const restored = async (before) => {
    const s = await state();
    return { ok: s.value === before.value && JSON.stringify(s.chips) === JSON.stringify(before.chips), detail: JSON.stringify([before.value, s.value, s.chips]), s };
  };
  const cases = [
    { name: "mode gagal", rule: { verb: "PUT", path: /\/mode$/ }, order: ["PUT mode plan"], applied: null, server: ["manual", null, false] },
    { name: "model gagal", rule: { verb: "PUT", path: /\/model$/ }, order: ["PUT mode plan", `PUT model ${STRONG}`], applied: "Already applied: Plan mode. Your message was not sent.", server: ["plan", null, false] },
    { name: "goal gagal", rule: { verb: "PUT", path: /\/goal$/ }, order: ["PUT mode plan", `PUT model ${STRONG}`, "PUT goal ship the report pdf-reports"], applied: `Already applied: Plan mode, model ${STRONG}. Your message was not sent.`, server: ["plan", STRONG, false] },
  ];
  for (const item of cases) {
    const before = await full();
    rejects = [item.rule];
    const order = await send(900); // toast hidup 4 dtk; screenshot pertama bisa lambat
    rejects = [];
    const back = await restored(before);
    check(`${item.name}: berhenti di langkah itu`, JSON.stringify(order) === JSON.stringify(item.order), JSON.stringify(order));
    check(`${item.name}: isi kolom dan chip kembali`, back.ok, back.detail);
    check(`${item.name}: toast ${item.applied ? "menyebut yang sudah diterapkan" : "galat"}`, back.s.toasts.length === 1 && (item.applied ? back.s.toasts.some((t) => t.includes(item.applied)) : !back.s.toasts.some((t) => t.includes("Already applied"))), JSON.stringify(back.s.toasts));
    const server = [await modeOf(conv), await modelOf(conv), Boolean(await goalOf(conv))];
    check(`${item.name}: keadaan server`, JSON.stringify(server) === JSON.stringify(item.server), JSON.stringify(server));
    await shot(`2-${item.name.replace(" ", "-")}`);
  }

  // Pesan ditolak server sungguhan: skill dimatikan di antara memilih dan mengirim.
  await resetConversation(conv);
  await openChat({ conversation: conv });
  await settingsChips();
  await typeKeys("check ");
  await skill("meet");
  await typeKeys("now");
  const before = await state();
  await api("/api/skills/meeting-notes/enabled", { method: "POST", body: JSON.stringify({ enabled: false }) });
  let order = await send(2500);
  let back = await restored(before);
  check("pesan ditolak: mode, model, lalu stream", JSON.stringify(order) === JSON.stringify(["PUT mode plan", `PUT model ${STRONG}`, "POST stream"]), JSON.stringify(order));
  // Skill yang baru dimatikan masih chip atau sudah teks, tergantung daftar skill sudah dimuat ulang; isinya sama.
  check("pesan ditolak: isi kolom dan chip setelan kembali", back.s.value === before.value && JSON.stringify(back.s.chips.slice(0, 2)) === JSON.stringify(before.chips.slice(0, 2)), back.detail);
  check("pesan ditolak: satu toast menyebut yang sudah diterapkan", back.s.toasts.length === 1 && back.s.toasts.some((t) => /meeting-notes/.test(t) && t.includes(`Already applied: Plan mode, model ${STRONG}`)), JSON.stringify(back.s.toasts));
  await shot("2-pesan-ditolak");
  await api("/api/skills/meeting-notes/enabled", { method: "POST", body: JSON.stringify({ enabled: true }) });

  // New chat: mode tidak tersimpan = pesan tidak dikirim.
  await openChat();
  await typeKeys("/plan ");
  await typeKeys("review the notes");
  const draft = await state();
  rejects = [{ verb: "PUT", path: /\/work-mode\/settings$/ }];
  order = await send(2500);
  rejects = [];
  back = await restored(draft);
  check("New chat, mode gagal: tidak ada pesan", JSON.stringify(order) === '["PUT work-mode plan"]', JSON.stringify(order));
  check("New chat, mode gagal: isi kolom kembali", back.ok, back.detail);
  check("New chat, mode gagal: satu toast", back.s.toasts.length === 1 && back.s.toasts.some((t) => t.includes("Could not change the mode. Your message was not sent.")), JSON.stringify(back.s.toasts));
  await shot("2-newchat-mode-gagal");

  // New chat: model tidak dikenal dan /goal tanpa percakapan.
  await openChat();
  await typeKeys("/plan ");
  await typeKeys("/model nope ");
  await ESC();
  await typeKeys("hello");
  const unknown = await state();
  order = await send();
  back = await restored(unknown);
  check("New chat, model tidak dikenal: tidak ada pesan, kolom kembali", order.length === 0 && back.ok && back.s.toasts.length === 1 && back.s.toasts.some((t) => t.includes("That model is not available.")), JSON.stringify([order, back.detail, back.s.toasts]));
  await openChat();
  await settingsChips();
  await typeKeys("/goal ");
  await typeKeys("ship it");
  const goalDraft = await state();
  order = await send();
  back = await restored(goalDraft);
  check("New chat, /goal: diminta kirim pesan dulu, kolom kembali", order.length === 0 && back.ok && back.s.toasts.length === 1 && back.s.toasts.some((t) => t.includes("Send a first message, then set the goal. Already applied: Plan mode")), JSON.stringify([order, back.detail, back.s.toasts]));
  await shot("2-newchat-goal");
}

const fits = (s) => !s.panel || (s.panel.top >= 0 && s.panel.left >= 0 && s.panel.right <= s.inner.w && s.panel.bottom <= s.inner.h && s.overflow <= 0);

async function views(tag, where) {
  await clearComposer();
  await settingsChips();
  await typeKeys("/goal ");
  let s = await state();
  check(`${tag} ${where}: Send nonaktif dan petunjuk argumen`, s.sendDisabled === true && s.hint === "What should be finished?" && s.hintFits, JSON.stringify([s.sendDisabled, s.hint, s.hintFits, s.value]));
  await shot(`${tag}-${where}-1-send-nonaktif`);
  await typeKeys("ship the report ");
  await skill("pdf-re");
  s = await state();
  check(`${tag} ${where}: empat chip utuh di kolom, Send aktif, petunjuk hilang`, s.chips.length === 4 && s.chipsInside && s.sendDisabled === false && !s.hint && s.overflow <= 0, JSON.stringify([s.chips, s.chipsInside, s.sendDisabled, s.hint, s.overflow]));
  await shot(`${tag}-${where}-2-gabungan`);

  await clearComposer();
  await typeKeys("/plan ");
  await typeKeys("/goal ");
  await typeKeys("/");
  await waitFor(async () => (await state()).groups.includes("Skills"));
  s = await state();
  const row = (name) => s.rows.find((r) => r.name === name);
  check(`${tag} ${where}: catatan "Replaces"`, row("manual")?.note === "Replaces plan" && row("learn")?.note === "Replaces goal" && !row("manual").disabled && !row("learn").disabled, JSON.stringify(s.rows));
  check(`${tag} ${where}: baris redup beralasan`, row("bg")?.disabled && row("bg").note.startsWith("Not available with /"), JSON.stringify(row("bg")));
  check(`${tag} ${where}: catatan tidak terpotong, menu utuh`, s.rows.every((r) => !(r.disabled || /^Replaces/.test(r.note)) || !r.cut) && fits(s), JSON.stringify([s.rows.filter((r) => r.cut), s.panel, s.inner]));
  check(`${tag} ${where}: perintah yang sudah jadi chip redup "Already added"`, ["plan", "goal"].every((n) => row(n)?.disabled && row(n).note === "Already added"), JSON.stringify([row("plan"), row("goal")]));
  await shot(`${tag}-${where}-3-replaces`);
  await typeKeys("lea");
  s = await state();
  check(`${tag} ${where}: cari, catatan tetap utuh`, s.rows.some((r) => r.note === "Replaces goal" && !r.cut), JSON.stringify(s.rows));
  await shot(`${tag}-${where}-3b-replaces-cari`);
  await clearComposer();
  await typeKeys("/plan ");
  await typeKeys("/bg");
  s = await state();
  check(`${tag} ${where}: /bg redup dengan mode`, s.rows.some((r) => r.name === "bg" && r.disabled && r.note === "Not available with /plan" && !r.cut), JSON.stringify(s.rows));
  await shot(`${tag}-${where}-4-redup`);

  await clearComposer();
  await typeKeys("/model ");
  await waitFor(async () => (await state()).label === "Choose a model");
  s = await state();
  check(`${tag} ${where}: daftar model di menu yang sama, Auto pertama, berlogo`, s.menu && s.names[0] === "Auto" && MODELS.every((m) => s.names.includes(m)) && s.rows.slice(1).every((r) => r.logo) && fits(s), JSON.stringify([s.names, s.rows, s.panel]));
  await shot(`${tag}-${where}-5-model`);
  await ESC();
  await clearComposer();
}

async function tampilan() {
  const conv = await newConversation();
  const backgrounds = {};
  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [[1280, 800], [720, 600]]) {
      const tag = `${theme}-${width}x${height}`;
      console.log(`\n=== ${tag} ===`);
      for (const [where, conversation] of [["new", undefined], ["chat", conv]]) {
        await openChat({ theme, width, height, conversation });
        const s = await state();
        backgrounds[theme] = s.bg;
        check(`${tag} ${where}: tema terpasang`, s.theme === theme, s.theme);
        await views(tag, where);
      }
      // Galat: satu pesan yang menyebut langkah yang sudah diterapkan.
      await resetConversation(conv);
      await openChat({ theme, width, height, conversation: conv });
      await settingsChips();
      await typeKeys("/goal ");
      await typeKeys("ship the report");
      rejects = [{ verb: "PUT", path: /\/goal$/ }];
      await send();
      rejects = [];
      const s = await state();
      check(`${tag}: pesan galat tampil, layar tidak meluber`, s.toasts.length === 1 && s.toasts[0].includes("Already applied") && s.overflow <= 0, JSON.stringify([s.toasts, s.overflow]));
      await shot(`${tag}-6-galat`);
      await clearComposer();
    }
  }
  check("latar terang dan gelap berbeda", backgrounds.light && backgrounds.light !== backgrounds.dark, JSON.stringify(backgrounds));
  console.log(JSON.stringify(backgrounds));
}

async function gif() {
  const conv = await newConversation();
  await resetConversation(conv);
  await openChat({ theme: "dark", conversation: conv });
  const rect = await ev(`(() => { const r = document.querySelector(".composer-shell").getBoundingClientRect(); const y = Math.max(0, r.top - 330); return { x: Math.floor(r.left - 8), y, width: 2 * Math.floor((innerWidth - Math.floor(r.left - 8)) / 2), height: 2 * Math.floor((innerHeight - y) / 2), scale: 1 }; })()`);
  let n = 0;
  const frame = async () => {
    await sleep(120);
    const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: rect });
    writeFileSync(join(outDir, `${String(n++).padStart(3, "0")}.png`), Buffer.from(data, "base64"));
  };
  const hold = async () => { for (let i = 0; i < 5; i++) await frame(); };
  await frame();
  await typeKeys("/plan ", frame);
  await typeKeys("/model ", frame);
  await hold();
  await typeKeys("strong", frame);
  await ENTER(); await frame();
  await typeKeys("/goal ", frame);
  await hold();
  await typeKeys("ship the report ", frame);
  await typeKeys("/pdf", frame);
  await hold();
  await ENTER(); await hold();
  await typeKeys("/", frame);
  await hold();
  await ESC(); await BACKSPACE(); await frame();
  rejects = [{ verb: "PUT", path: /\/goal$/ }];
  await ENTER();
  for (let i = 0; i < 10; i++) await frame();
  console.log(`${n} frame`);
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await intercept();
  await { urutan, gagal, tampilan, gif }[part]();
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error?.stack ?? error));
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
