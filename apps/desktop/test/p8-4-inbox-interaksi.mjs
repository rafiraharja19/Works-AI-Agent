/**
 * Uji interaksi 8.4 (keputusan langsung di Inbox) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR): kartu izin dari seed_ui_audit.py + seed_p9_9a.py.
 *
 *   node test/p8-4-inbox-interaksi.mjs   (butuh `npm run build` di apps/ui; P84_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p84-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(manual, "seed_p9_9a.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P84_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `p8-4-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.text() }; })()`);
const inboxItems = async () => JSON.parse((await api("/api/inbox")).body).items;
const goInbox = async () => {
  await ev(`location.hash = "#/inbox"`);
  await page.send("Page.reload");
  await sleep(900);
};
const buttonsOf = (id) => ev(`[...document.querySelectorAll('[data-inbox-item="${id}"] button')].map((b) => b.textContent.trim())`);
// Tombol keputusan = opsi kartu menurut urutan (seed lama berlabel Indonesia; kartu nyata Allow once / Allow for this chat / Deny).
const clickIn = (id, index) => ev(`(() => { const b = [...document.querySelectorAll('[data-inbox-item="${id}"] [role=group] button')].at(${index}); b?.click(); return !!b; })()`);
const finalizeInDb = (conv, pendingId) => execFileSync(python, ["-I", "-c", `
import os, sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
m = db.insert("messages", {"conversation_id": ${JSON.stringify(conv)}, "role": "assistant", "content": "ok"})
db.execute("INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, response) VALUES (?, 'a', ?, ?, '{}')", (${JSON.stringify(pendingId)}, ${JSON.stringify(conv)}, m["id"]))
db.execute("DELETE FROM pending_tool_calls WHERE id = ?", (${JSON.stringify(pendingId)},))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);

  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const width of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await goInbox();
      await waitFor(() => ev(`!!document.querySelector("[data-inbox-item]")`));
      await sleep(400);
      await shot(`inbox-${theme}-${width}`);
      check(`tanpa scroll horizontal ${theme} ${width}`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    }
  }

  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await goInbox();
  const items = await inboxItems();
  const decisions = items.filter((i) => i.decision);
  check("item izin membawa data keputusan", decisions.length >= 2, `${decisions.length} item`);
  const [a, b] = decisions;
  check("tombol izin = opsi kartu (3 tombol)", (await buttonsOf(a.id)).length >= 3, JSON.stringify(await buttonsOf(a.id)));

  // Inbox -> chat: Allow once dari Inbox, kartu hilang di chat asal.
  await clickIn(a.id, 0);
  const done = await waitFor(() => ev(`!!document.querySelector('[data-inbox-item="${a.id}"][data-done]')`));
  check("Inbox: item menjadi Done (redup, label Done)", !!done);
  check("Inbox: Done redup + tanpa tombol", await ev(`(() => { const r = document.querySelector('[data-inbox-item="${a.id}"]'); return getComputedStyle(r).opacity === "0.45" && !r.querySelector("button") && r.textContent.includes("Done"); })()`));
  await ev(`document.querySelector('[data-inbox-item="${a.id}"]').scrollIntoView({ block: "center" })`);
  await shot("inbox-done-dark");
  await sleep(2500);
  const after = await inboxItems();
  // Model offline (kunci tiruan): resume gagal dan kartu kembali menunggu; Inbox tetap jujur menunggu. Dicatat, bukan dihitung gagal.
  console.log("  INFO backend setelah Allow once:", JSON.stringify(after.filter((i) => i.id === a.id).map((i) => ({ done: i.done, actionable: i.actionable }))));
  await ev(`location.hash = "#/chat?c=${a.link.conversation}"`);
  await page.send("Page.reload");
  await sleep(1500);
  check("chat asal terbuka tanpa galat render", await ev(`!document.body.innerText.includes("could not be shown") && document.body.innerText.length > 50`));
  await shot("chat-after-inbox-allow");

  // Deny dari Inbox.
  await goInbox();
  await clickIn(b.id, -1);
  check("Inbox: Deny -> Done", !!(await waitFor(() => ev(`!!document.querySelector('[data-inbox-item="${b.id}"][data-done]')`))));

  // Chat -> Inbox: jawaban lewat endpoint yang sama dengan kartu chat diterima (model offline: kartu kembali menunggu, jadi tidak diklaim Done).
  const rest = (await inboxItems()).filter((i) => i.decision && i.actionable);
  check("kartu sisa untuk uji arah chat -> Inbox", rest.length > 0, `${rest.length}`);
  if (rest.length) {
    const c = rest[0];
    const r = await api("/api/chat/ask-user-response", { method: "POST", body: JSON.stringify({ pending_id: c.decision.pending_id, answers: [{ question: c.decision.question, selected: [c.decision.options.at(-1).id] }] }) });
    check("chat: jawaban lewat endpoint kartu diterima", r.status === 200, `status ${r.status}`);
    // Selesai di sisi backend (struk finalisasi) = keadaan setelah keputusan di chat berhasil; DB sementara, bukan DB nyata.
    await api("/api/chat/stop-all", { method: "POST" }).catch(() => {});
    await sleep(1500);
    finalizeInDb(c.link.conversation, c.decision.pending_id);
    await goInbox();
    await waitFor(() => ev(`!!document.querySelector("[data-inbox-item]")`));
    const row = await ev(`(() => { const r = document.querySelector('[data-inbox-item="${c.id}"]'); return r ? { done: r.hasAttribute("data-done"), buttons: r.querySelectorAll("button").length, opacity: getComputedStyle(r).opacity } : null; })()`);
    check("Inbox: keputusan di chat -> Done redup tanpa tombol", !!row && row.done && row.buttons === 0 && row.opacity === "0.45", JSON.stringify(row));
    await ev(`document.querySelector('[data-inbox-item="${c.id}"]').scrollIntoView({ block: "center" })`);
    await shot("inbox-done-from-chat-dark");
  }
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} GAGAL dari ${results.length}` : `\nSemua ${results.length} pemeriksaan OK`);
process.exit(failed.length ? 1 : 0);
