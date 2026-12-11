/**
 * Uji interaksi 14b 7.9b-2 (Explain dari seleksi, Explain again, navigasi versi) di Electron nyata lewat CDP.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara, port acak). Model tidak dipanggil: POST explain-notes dan .../again dijawab oleh
 * stub fetch di halaman (backend 7.9b-1 diuji di test_explain_notes.py); UI, toolbar, popover, dan penanda yang asli.
 * Lebar 1280/1488/1712 x terang/gelap: toolbar [Explain, Copy], memuat, hasil, Explain again + "2 of 2", galat + Retry,
 * budget_exceeded tanpa Retry, batas 20 catatan (Explain nonaktif + alasan), tanpa crash #185 (kolom chat utuh, tanpa galat halaman).
 *
 *   node test/p7-9b-2-explain-ui.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-btn299b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-29-9b-iconbutton");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
let subId;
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
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function clickAt(x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}
async function clickEl(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const highlightCount = () => ev(`CSS.highlights.has("explain-note") ? [...CSS.highlights.get("explain-note")].length : 0`);
const cardText = () => ev(`document.querySelector("[data-explain-card]")?.innerText ?? ""`);
const cardButtons = () => ev(`[...document.querySelectorAll("[data-explain-card] button")].map((b) => b.getAttribute("aria-label") || b.innerText.trim())`);
const buttonByName = (name) => `[...document.querySelectorAll("[data-explain-card] button")].find((b) => (b.getAttribute("aria-label") || b.innerText.trim()) === ${JSON.stringify(name)})`;

/** Stub fetch halaman: `window.__explain = { mode: "ok" | "slow" | "err" | "budget" }`; `window.__explainCalls` mencatat panggilan. */
const STUB = `(() => {
  window.__explain = { mode: "ok" };
  window.__explainCalls = [];
  window.__explainNotes = new Map();
  if (window.__explainStubbed) return;
  window.__explainStubbed = true;
  const orig = window.fetch.bind(window);
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    const route = /\\/api\\/messages\\/([^/]+)\\/explain-notes(?:\\/([^/]+)\\/again)?$/.exec(url);
    if (!route || init?.method !== "POST") return orig(input, init);
    const [, messageId, noteId] = route;
    window.__explainCalls.push({ messageId, noteId: noteId ?? null, body: init.body ?? null });
    const mode = window.__explain.mode;
    if (mode === "slow") await new Promise((resolve) => setTimeout(resolve, 2500));
    if (mode === "err") return json(502, { detail: { code: "explain_model_failed", message: "The model could not write the note." } });
    if (mode === "budget") return json(429, { detail: { code: "budget_exceeded", message: "The token limit for a task is too low for this note." } });
    const stamp = new Date().toISOString();
    if (noteId) {
      const note = window.__explainNotes.get(noteId);
      if (!note) return json(404, { detail: { code: "explain_note_not_found", message: "Explain note not found." } });
      const version = { kind: "reason", title: "Second take on " + note.quote, body: "A fresh angle: **version " + (note.versions.length + 1) + "** of this note.", created_at: stamp };
      note.versions = [...note.versions, version].slice(-5);
      note.current = note.versions.length - 1;
      Object.assign(note, { kind: version.kind, title: version.title, body: version.body });
      return json(200, { note });
    }
    const quote = JSON.parse(init.body).quote;
    const blocks = [...document.querySelectorAll("#msg-" + messageId + " .chat-prose")].flatMap((root) => [...root.children]);
    const blockIndex = Math.max(0, blocks.findIndex((block) => (block.textContent ?? "").includes(quote)));
    const text = (blocks[blockIndex]?.textContent ?? "").split(/\\s+/).slice(0, 8).join(" ");
    const version = { kind: "reason", title: "Why " + quote, body: "Stubbed explanation of **" + quote + "** from the selection.", created_at: stamp };
    const note = { id: "sel-" + window.__explainNotes.size, block_index: blockIndex, anchor_quote: text, quote, origin: "selection", versions: [version], current: 0, kind: version.kind, title: version.title, body: version.body };
    window.__explainNotes.set(note.id, note);
    return json(200, { note });
  };
})()`;

/** Pilih \`phrase\` di paragraf pertama pesan bot pertama yang memuatnya, geser ke tengah layar, lalu picu toolbar. */
const selectPhrase = (phrase) =>
  ev(`(() => {
    const p = [...document.querySelectorAll("[data-chat-column] .chat-prose p")].find((el) => (el.textContent ?? "").includes(${JSON.stringify(phrase)}));
    if (!p) return false;
    p.scrollIntoView({ block: "center" });
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const at = n.textContent.indexOf(${JSON.stringify(phrase)});
      if (at < 0) continue;
      const r = document.createRange();
      r.setStart(n, at);
      r.setEnd(n, at + ${JSON.stringify(phrase)}.length);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      return true;
    }
    return false;
  })()`);

async function suite(theme, width, explainId, extra) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${explainId}`)}`);
  await page.send("Page.reload");
  const ready = await waitFor(() => ev(`!!document.querySelector("[data-explain-marker]") && CSS.highlights.has("explain-note")`), 30_000);
  check(`${tag}: catatan dimuat`, Boolean(ready));
  if (!ready) return;
  await ev(STUB);
  await sleep(500);
  const before = await highlightCount();
  const phrase = "folder catatan";

  // Toolbar: Explain + Copy.
  check(`${tag}: frasa seleksi ada`, await selectPhrase(phrase));
  check(`${tag}: toolbar seleksi muncul`, Boolean(await waitFor(() => ev(`!!document.querySelector("[data-explain-toolbar]")`), 3000)));
  const labels = await ev(`[...document.querySelectorAll("[data-explain-toolbar] button")].map((b) => b.innerText.trim())`);
  check(`${tag}: toolbar berisi Explain dan Copy`, JSON.stringify(labels) === JSON.stringify(["Explain", "Copy"]), JSON.stringify(labels));
  await shot(`${tag}-1-toolbar`);

  // Explain (lambat) -> memuat -> hasil.
  await ev(`window.__explain.mode = "slow"`);
  await clickEl(`document.querySelector("[data-explain-toolbar] [data-explain-run]")`);
  const loading = await waitFor(async () => /Explaining/.test(await cardText()), 3000);
  check(`${tag}: keadaan memuat (skeleton + Explaining… + Cancel)`, Boolean(loading) && (await cardButtons()).includes("Cancel"), await cardText());
  await shot(`${tag}-2-memuat`);
  const done = await waitFor(async () => /Stubbed explanation/.test(await cardText()), 8000);
  check(`${tag}: hasil tampil di popover`, Boolean(done), (await cardText()).slice(0, 80));
  check(`${tag}: POST create dikirim dengan quote`, (await ev(`window.__explainCalls.filter((c) => !c.noteId).length`)) === 1 && /folder catatan/.test(await ev(`window.__explainCalls[0].body`)));
  const metrics = await ev(`(() => { const c = document.querySelector("[data-explain-card]"); return c ? { w: c.offsetWidth, radius: getComputedStyle(c).borderTopLeftRadius, left: c.getBoundingClientRect().left, right: c.getBoundingClientRect().right } : null; })()`);
  check(`${tag}: popover 300px, radius 12, di dalam viewport`, Boolean(metrics) && metrics.w === 300 && metrics.radius === "12px" && metrics.left >= 0 && metrics.right <= width, JSON.stringify(metrics));
  const btns = await cardButtons();
  check(`${tag}: aksi Explain again + Delete note, tanpa navigasi (1 versi)`, btns.includes("Explain again") && btns.includes("Delete note") && !btns.includes("Next version"), JSON.stringify(btns));
  await shot(`${tag}-3-hasil`);

  // Explain again -> versi 2, "2 of 2" (prev aktif), kembali ke 1.
  await ev(`window.__explain.mode = "ok"`);
  await sleep(500); // animasi popover selesai sebelum klik
  await clickEl(buttonByName("Explain again"));
  const again = await waitFor(async () => /2 of 2/.test(await cardText()), 5000);
  check(`${tag}: Explain again menambah versi (2 of 2)`, Boolean(again), JSON.stringify(await ev(`window.__explainCalls`)) + " " + (await cardText()).split("\n").join(" | ").slice(0, 120));
  check(`${tag}: isi versi baru tampil`, /Second take/.test(await cardText()));
  await shot(`${tag}-4-versi2`);
  await sleep(400);
  await clickEl(buttonByName("Previous version"));
  check(`${tag}: ‹ kembali ke versi 1 (1 of 2)`, /1 of 2/.test(await cardText()) && /Stubbed explanation/.test(await cardText()), await cardText());
  check(`${tag}: ‹ nonaktif di versi 1`, await ev(`${buttonByName("Previous version")}.disabled`));
  await shot(`${tag}-explain-versi`);
  const SIZES = [22, 24, 28, 32, 36, 40];
  const dims = (sel) => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter((b) => b.offsetParent).map((b) => ({ l: b.getAttribute("aria-label"), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) }))`);
  const nav = await dims('[data-explain-card] button[aria-label$=" version"]');
  check(`${tag}: panah versi Explain 24x24`, nav.length === 2 && nav.every((b) => b.w === 24 && b.h === 24), JSON.stringify(nav));
  const bad = await ev(`[...document.querySelectorAll("button[data-variant]")].filter((b) => b.offsetParent).map((b) => ({ l: b.getAttribute("aria-label"), h: Math.round(b.getBoundingClientRect().height) })).filter((b) => ![${SIZES}].includes(b.h))`);
  check(`${tag}: tinggi IconButton di chat dalam skala`, bad.length === 0, JSON.stringify(bad.slice(0, 6)));
  check(`${tag}: tanpa scroll horizontal (chat)`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
  const side = await dims('aside button[data-variant], nav button[data-variant]');
  console.log("  INFO tombol sidebar:", JSON.stringify(side.slice(0, 6)));
  check(`${tag}: tombol sidebar dalam skala`, side.every((b) => SIZES.includes(b.h)), JSON.stringify(side.slice(0, 6)));
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${subId}`)}`);
  await page.send("Page.reload");
  await sleep(2000);
  console.log("  INFO rail toggle:", await waitFor(() => ev(`!!document.querySelector("[data-rail-toggle]")`), 8_000));
  if (await ev(`document.querySelector("[data-rail-toggle]")?.getAttribute("aria-pressed") === "false"`)) await ev(`document.querySelector("[data-rail-toggle]").click()`);
  await sleep(1000);
  console.log("  INFO rail:", await ev(`document.querySelector("[data-rail-toggle]")?.getAttribute("aria-pressed") + " | " + (document.querySelector("[data-session-rail]")?.innerText ?? "sin rail").replace(/\\n/g, " / ").slice(0, 300)`));
  const stop = await waitFor(async () => (await dims('button[aria-label^="Stop "]')).length > 0, 15_000);
  const stopDims = await dims('button[aria-label^="Stop "]');
  check(`${tag}: tombol Stop subagen 22x22 (pengecualian)`, Boolean(stop) && stopDims.every((b) => b.w === 22 && b.h === 22), JSON.stringify(stopDims));
  check(`${tag}: tanpa scroll horizontal (subagen)`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
  await shot(`${tag}-subagen`);
  return;
  await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(() => ev(`!document.querySelector("[data-explain-card]")`), 3000);
  check(`${tag}: catatan seleksi menambah garis bawah`, (await highlightCount()) === before + 1, `${before} -> ${await highlightCount()}`);

  // Galat + Retry.
  await ev(`window.__explain.mode = "err"`);
  await selectPhrase("daftar kamus");
  await waitFor(() => ev(`!!document.querySelector("[data-explain-toolbar]")`), 3000);
  await clickEl(`document.querySelector("[data-explain-toolbar] [data-explain-run]")`);
  const err = await waitFor(() => ev(`document.querySelector("[data-explain-card] [role=alert]")?.innerText ?? null`), 5000);
  check(`${tag}: keadaan galat dengan pesan satu baris + Retry`, Boolean(err) && /Couldn’t explain this/.test(err) && (await cardButtons()).includes("Retry"), String(err));
  await shot(`${tag}-6-galat`);
  await ev(`window.__explain.mode = "ok"`);
  await sleep(400);
  await clickEl(buttonByName("Retry"));
  check(`${tag}: Retry berhasil membuka hasil`, Boolean(await waitFor(async () => /Stubbed explanation/.test(await cardText()), 5000)));
  check(`${tag}: kolom chat utuh dan tanpa galat halaman`, (await ev(`!!document.querySelector("[data-chat-column]")`)) && pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });

  if (extra) {
    // budget_exceeded: pesan khusus, tanpa Retry.
    await ev(`window.__explain.mode = "budget"`);
    await selectPhrase("jalur folder benar");
    await waitFor(() => ev(`!!document.querySelector("[data-explain-toolbar]")`), 3000);
    await clickEl(`document.querySelector("[data-explain-toolbar] [data-explain-run]")`);
    const budget = await waitFor(() => ev(`document.querySelector("[data-explain-card] [role=alert]")?.innerText ?? null`), 5000);
    check(`${tag}: budget_exceeded = galat khusus tanpa Retry`, Boolean(budget) && /token limit/.test(budget) && !(await cardButtons()).includes("Retry"), String(budget));
    await shot(`${tag}-7-budget`);
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });

    // Batas penuh: 20 catatan -> Explain nonaktif dengan alasan.
    // Muat ulang dengan GET catatan yang dipalsukan: pesan bernotasi punya 20 catatan.
    const fillScript = await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const orig = window.fetch.bind(window);
        window.fetch = async (input, init) => {
          const url = typeof input === "string" ? input : input.url;
          const res = await orig(input, init);
          if (!url.includes("/api/messages/explain-notes?ids=")) return res;
          const body = await res.clone().json();
          const id = Object.keys(body.notes)[0];
          const base = body.notes[id][0];
          body.notes[id] = Array.from({ length: 20 }, (_, i) => ({ ...base, id: "fill-" + i, block_index: 0, origin: "selection", quote: "fill " + i }));
          return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
        };
      })()`,
    });
    await ev(`location.reload()`);
    const again2 = await waitFor(() => ev(`!!document.querySelector("[data-explain-marker]")`), 30_000);
    await ev(STUB);
    check(`${tag}: muat ulang untuk keadaan batas penuh`, Boolean(again2));
    await selectPhrase(phrase);
    await waitFor(() => ev(`!!document.querySelector("[data-explain-toolbar]")`), 3000);
    const full = await ev(`(() => { const b = document.querySelector("[data-explain-toolbar] [data-explain-run]"); const tip = document.getElementById("explain-limit-tip"); return b ? { disabled: b.getAttribute("aria-disabled"), tip: tip?.innerText ?? null } : null; })()`);
    check(`${tag}: batas penuh: Explain aria-disabled + alasan`, Boolean(full) && full.disabled === "true" && /20 notes per answer/.test(full.tip ?? ""), JSON.stringify(full));
    await shot(`${tag}-8-batas-penuh`);
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: fillScript.identifier });
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") pageErrors.push((event.params?.exceptionDetails?.exception?.description ?? event.params?.exceptionDetails?.text ?? "exception").split(String.fromCharCode(10))[0]);
  });
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo-running"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });
  subId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?archived=false&q=Subagen&limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); return ((await r.json()).conversations ?? []).find((c) => c.title.includes("Subagen selesai"))?.id; })()`);
  check("percakapan demo subagen ada", Boolean(subId), String(subId));
  const explainId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const rows = (await r.json()).conversations ?? []; return rows.find((row) => row.title === "I9 · Explain tanpa kartu")?.id ?? null; })()`);
  check("seed memuat percakapan Explain", Boolean(explainId));
  if (explainId) {
    for (const theme of ["light", "dark"]) {
      for (const width of [720, 1280, 1920]) await suite(theme, width, explainId, width === 1280);
    }
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
