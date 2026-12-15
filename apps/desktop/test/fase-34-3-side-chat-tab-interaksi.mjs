/**
 * Uji Electron nyata untuk Fase 34.3 (side chat sebagai tab native):
 * tab side chat dari server (persisten setelah reload), kartu pertanyaan, kartu konfirmasi send_to_main (Send),
 * kartu "From side chat" di main, bubble antrean di atas composer, hapus tab saat menunggu tanpa dialog, split 2 pane.
 * Kartu pertanyaan dan antrean disimulasikan lewat override fetch (tidak ada model di uji ini); sisanya memakai backend asli.
 * Menangkap 6 PNG x (light, dark) ke docs/design/screenshots/fase-34-3-side-chat-tab/ (1280x800).
 *
 *   node apps/desktop/test/fase-34-3-side-chat-tab-interaksi.mjs [outDir]
 *
 * Isolasi: WORKS_DATA_DIR sementara, NO_PROXY=127.0.0.1,localhost, port bebas, hanya mematikan child Electron sendiri.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-3-side-chat-tab");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-3-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shot = async (name) => {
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
const api = (method, path, body) =>
  ev(`(async () => {
    const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, {
      method: ${JSON.stringify(method)},
      headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" },
      ${body === undefined ? "" : `body: JSON.stringify(${JSON.stringify(body)}),`}
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  })()`);

// Override fetch (hanya kartu pertanyaan dan antrean main); aktif lewat localStorage agar bertahan setelah reload.
const MOCK = `(() => {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    const flags = (() => { try { return JSON.parse(localStorage.getItem("__mock") || "{}"); } catch { return {}; } })();
    const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    if (flags.pending && /pending-question\\?side_chat_id=/.test(url)) {
      return json({ pending_question: { id: "pq-1", questions: [{ question: "Allow the side chat to write notes.md in the project folder?", options: [{ label: "Allow once" }, { label: "Deny" }] }] } });
    }
    if (flags.queue && /\\/side-queue$/.test(url) && (!init || !init.method || init.method === "GET")) {
      return json({ queue: [{ id: "q-1", side_chat_id: flags.queue.sideChatId, conversation_id: flags.queue.conversationId, title: "Plan check", content: "Use the smaller migration first, then the backfill.", files: ["notes.md"], files_more: 0, origin: "tool", status: "queued" }] });
    }
    return real(input, init);
  };
})()`;

function model({ convId, sideId, split }) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const main = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId };
  const side = { id: "tab-side", kind: "side-chat", title: "Plan check", isPinned: false, color: "green", status: "idle", conversationId: convId, sideChatId: sideId };
  return split
    ? {
        version: 1,
        root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
        groups: {
          g0: { id: "g0", tabs: [home, main], activeTabId: "tab-main", recentTabIds: ["tab-home", "tab-main"] },
          g1: { id: "g1", tabs: [side], activeTabId: "tab-side", recentTabIds: ["tab-side"] },
        },
        activeGroupId: "g1",
        preset: "2x1",
        filledGroupId: null,
      }
    : {
        version: 1,
        root: { type: "leaf", groupId: "g0" },
        groups: { g0: { id: "g0", tabs: [home, main, side], activeTabId: split === false ? "tab-main" : "tab-side", recentTabIds: ["tab-home", "tab-main", "tab-side"] } },
        activeGroupId: "g0",
        preset: "1",
        filledGroupId: null,
      };
}

async function open({ theme, layout, mock = {} }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("__mock", ${JSON.stringify(JSON.stringify(mock))}),
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(400);
}

const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;

async function rightClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "right", buttons: 2, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "right", buttons: 0, clickCount: 1 });
  await waitFor(() => has('[role="menu"][data-state="open"]'), 5_000);
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });

  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
    else if (method === "Runtime.consoleAPICalled" && params?.type === "error") {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      if (!/favicon|404|409|net::ERR|Failed to load resource/i.test(text)) runtimeErrors.push(text);
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await ev(MOCK); // halaman pertama (sebelum reload) juga memakai override

  // Seed: percakapan dengan jawaban asisten, side chat, dua usulan.
  const convs = (await api("GET", "/api/conversations?limit=20")).body;
  let convId = null;
  let anchor = null;
  for (const c of convs.conversations ?? convs.items ?? convs) {
    const rows = (await api("GET", `/api/conversations/${c.id}/messages`)).body?.messages ?? [];
    const a = [...rows].reverse().find((r) => r.role === "assistant" && String(r.content).trim());
    if (a) {
      convId = c.id;
      anchor = a.id;
      break;
    }
  }
  check("seed: percakapan dengan jawaban asisten", convId && anchor);
  const created = await api("POST", `/api/conversations/${convId}/side-chats`, { anchor_message_id: anchor, messages: [], title: "Plan check" });
  const sideId = created.body?.side_chat?.id;
  check("server membuat side chat", created.status === 201 && sideId, String(created.status));
  const mkProposal = async (title, content) => (await api("POST", `/api/conversations/${convId}/side-chats/${sideId}/proposals`, { title, content })).body?.proposal;
  const toSend = await mkProposal("Migration order", "Run the schema migration first, then the backfill job.\nKeep the old column until the backfill finishes.");
  const toShow = await mkProposal("Rollout plan", "Ship behind a flag, enable for the owner first, then everyone.");
  check("dua usulan manual dibuat", toSend?.id && toShow?.id);

  for (const theme of ["light", "dark"]) {
    // (a) tab side chat + kartu pertanyaan (menunggu)
    await open({ theme, layout: model({ convId, sideId }), mock: { pending: true } });
    check(`[${theme}] tab side chat memuat konten bersama`, await waitFor(() => has(`[data-side-chat-tab-pane="${sideId}"] [data-side-chat]`)));
    check(`[${theme}] kartu pertanyaan tampil di transkrip`, await waitFor(() => has("[data-side-chat-question]")));
    check(`[${theme}] latar ${theme}`, (await ev(`getComputedStyle(document.body).backgroundColor`)) === (theme === "dark" ? "rgb(10, 10, 10)" : "rgb(255, 255, 255)"));
    await shot(`a-tab-side-chat-izin-${theme}`);

    // (b) kartu konfirmasi send_to_main
    check(`[${theme}] kartu konfirmasi send_to_main tampil dengan penghitung`, await waitFor(() => has("[data-side-proposal]")));
    await ev(`document.querySelector("[data-side-proposal]")?.scrollIntoView({ block: "center" })`);
    await sleep(200);
    await shot(`b-konfirmasi-send-to-main-${theme}`);

    // (e) hapus tab saat menunggu: langsung terhapus, tanpa dialog (keputusan pemilik 2026-12-16)
    const scratch = (await api("POST", `/api/conversations/${convId}/side-chats`, { anchor_message_id: anchor, messages: [], title: "Scratch" })).body?.side_chat?.id;
    await open({ theme, layout: model({ convId, sideId: scratch }), mock: { pending: true } });
    check(`[${theme}] kartu menunggu tampil sebelum hapus`, await waitFor(() => has("[data-side-chat-question]")));
    await shot(`e-hapus-tab-menunggu-sebelum-${theme}`);
    await rightClick('[data-tab-id="tab-side"]');
    await click(`document.querySelector("[data-tab-ctx-close]")`);
    check(`[${theme}] tab hilang tanpa dialog konfirmasi`, await waitFor(() => ev(`!document.querySelector('[data-tab-id="tab-side"]') && !document.querySelector('[role="alertdialog"], [role="dialog"]')`), 5_000));
    await sleep(300);
    await shot(`e-hapus-tab-menunggu-sesudah-${theme}`);
    check(`[${theme}] server menghapus side chat yang menunggu`, await waitFor(async () => (await api("GET", `/api/conversations/${convId}/side-chats`)).body?.side_chats?.every((s) => s.id !== scratch), 10_000));

    // (f) split 2 pane
    await open({ theme, layout: model({ convId, sideId, split: true }), mock: { pending: true } });
    check(`[${theme}] side chat di split 2 pane`, await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane], [data-workspace-group]').length >= 2 && !!document.querySelector('[data-side-chat-tab-pane]')`)));
    await shot(`f-split-2-pane-${theme}`);

    // (d) bubble antrean di atas composer main
    await open({ theme, layout: model({ convId, sideId, split: false }), mock: { queue: { sideChatId: sideId, conversationId: convId } } });
    check(`[${theme}] bubble antrean dengan Edit dan Remove`, await waitFor(() => ev(`!!document.querySelector("[data-side-queue-item]") && !!${byText("[data-side-queue-item] button", "Edit")} && !!${byText("[data-side-queue-item] button", "Remove")}`)));
    await shot(`d-bubble-antrean-${theme}`);
  }

  // (c) Send -> kartu "From side chat" di main (backend asli; main tidak sibuk sehingga langsung terkirim)
  await open({ theme: "light", layout: model({ convId, sideId }), mock: {} });
  await waitFor(() => has("[data-side-proposal]"));
  await ev(`(() => { const s = [...document.querySelectorAll("[data-side-proposal]")].find((el) => el.textContent.includes("Migration order")); s && (window.__p = s); })()`);
  const sent = await click(`(window.__p || document.querySelector("[data-side-proposal]")).querySelectorAll("button")` + `.length && [...(window.__p || document.querySelector("[data-side-proposal]")).querySelectorAll("button")].find((b) => b.textContent.trim() === "Send")`);
  check("klik Send pada kartu konfirmasi", sent);
  const delivered = await waitFor(async () => (await api("GET", `/api/conversations/${convId}/messages`)).body?.messages?.some((m) => m.side_card), 15_000);
  check("server mengirim kartu ke main (messages.side_card)", delivered);
  for (const theme of ["light", "dark"]) {
    await open({ theme, layout: model({ convId, sideId, split: false }), mock: {} });
    const card = await waitFor(() => has("[data-from-side-chat]"), 15_000);
    check(`[${theme}] kartu "From side chat" tampil di transkrip main`, card);
    await ev(`document.querySelector("[data-from-side-chat]")?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    check(`[${theme}] tautan buka tab aktif`, await ev(`!!${byText("[data-from-side-chat] button, [data-from-side-chat] a", "Open tab")}`));
    await shot(`c-kartu-from-side-chat-${theme}`);
  }
  check("tab side chat bertahan setelah reload (persistensi layout + server)", await has('[data-tab-id="tab-side"]'));

  // Hapus nyata tanpa menunggu: tab ditutup dan server menghapus barisnya.
  await open({ theme: "light", layout: model({ convId, sideId }), mock: {} });
  await rightClick('[data-tab-id="tab-side"]');
  await click(`document.querySelector("[data-tab-ctx-close]")`);
  const gone = await waitFor(async () => (await api("GET", `/api/conversations/${convId}/side-chats`)).body?.side_chats?.every((s) => s.id !== sideId), 10_000);
  check("tutup tab tanpa kartu menunggu menghapus side chat di server", gone);

  check("tidak ada console.error atau pageerror tak terduga", runtimeErrors.length === 0, JSON.stringify(runtimeErrors));
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* file lock sementara di Windows */
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
