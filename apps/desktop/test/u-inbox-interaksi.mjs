/**
 * Uji interaksi 8.4 (keputusan langsung di Inbox) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR): kartu izin dari seed_ui_audit.py + seed_p9_9a.py.
 *
 *   node test/u-inbox-inbox-interaksi.mjs   (butuh `npm run build` di apps/ui; UINBOX_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-uinbox-"));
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
const outDir = process.env.UINBOX_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `u-inbox-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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

  check("backend menjawab /api/inbox", !!(await waitFor(async () => (await api("/api/inbox")).status === 200, 120_000)));
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await goInbox();
      await waitFor(() => ev(`!!document.querySelector("[data-inbox-item]")`), 60_000);
      await sleep(1200);
      await shot(`inbox-${theme}-${width}`);
      check(`tanpa scroll horizontal ${theme} ${width}`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
      check(`tanpa anak kalimat lama ${theme} ${width}`, await ev(`!/one place for every|merged from/.test(document.body.innerText)`));
      if (width >= 1280) check(`isi maks 768 px ${theme} ${width}`, await ev(`(document.querySelector("[data-inbox-item]")?.closest("ul")?.getBoundingClientRect().width ?? 0) <= 768`));
    }
  }

  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", "dark"), window.works.desktop.setTheme("dark"))`);
  await goInbox();
  await waitFor(() => ev(`!!document.querySelector("[data-inbox-item]")`), 60_000);
  await sleep(1500);
  const items = await inboxItems();
  const plain = items.filter((i) => i.kind === "question" && i.actionable && !i.decision);
  console.log("  INFO pertanyaan biasa di seed:", plain.length);
  const pq = [];
  for (const i of plain) {
    const r = JSON.parse((await api(`/api/conversations/${i.link.conversation}/pending-question`)).body);
    const q = r.pending_question?.questions;
    if (q?.length === 1 && !q[0].multiSelect && !q[0].rank && !q[0].input_type && q[0].options?.length) pq.push({ item: i, q: q[0] });
  }
  check("ada pertanyaan berpilihan di seed", pq.length > 0, String(pq.length));
  if (pq.length) {
    const { item, q } = pq[0];
    const names = await buttonsOf(item.id);
    check("pertanyaan berpilihan: tombol opsi tampil di Inbox", q.options.every((o) => names.includes(o.label)), JSON.stringify(names));
    await ev(`document.querySelector('[data-inbox-item="${item.id}"]').scrollIntoView({ block: "center" })`);
    await shot("pertanyaan-dark");
    const clicked = await ev(`(() => { const b = [...document.querySelectorAll('[data-inbox-item="${item.id}"] [role=group] button')].find((x) => x.textContent.trim() === ${JSON.stringify(q.options[0].label)}); b?.click(); return !!b; })()`);
    check("klik opsi pertama", clicked);
    await sleep(2500);
    console.log("  INFO setelah jawab:", JSON.stringify((await inboxItems()).filter((x) => x.id === item.id).map((x) => ({ done: x.done, actionable: x.actionable }))));
  }
  const decisions = (await inboxItems()).filter((i) => i.decision && i.actionable);
  if (decisions.length) {
    await goInbox();
    await clickIn(decisions[0].id, -1);
    check("Deny -> Done", !!(await waitFor(() => ev(`!!document.querySelector('[data-inbox-item="${decisions[0].id}"][data-done]')`))));
    check("Done tanpa opasitas, tanpa tombol", await ev(`(() => { const r = document.querySelector('[data-inbox-item="${decisions[0].id}"]'); return getComputedStyle(r).opacity === "1" && !r.querySelector("[role=group] button"); })()`));
    await ev(`document.querySelector('[data-inbox-item="${decisions[0].id}"]').scrollIntoView({ block: "center" })`);
    await shot("done-dark");
    await page.send("Page.reload");
    await sleep(1500);
    check("setelah muat ulang: tanpa galat render", await ev(`!document.body.innerText.includes("could not be shown")`));
    await ev(`(localStorage.setItem("works.theme", "light"), window.works.desktop.setTheme("light"))`);
    await sleep(500);
    await ev(`document.querySelector('[data-inbox-item="${decisions[0].id}"]')?.scrollIntoView({ block: "center" })`);
    await shot("done-light");
  }
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} GAGAL dari ${results.length}` : `\nSemua ${results.length} pemeriksaan OK`);
process.exit(failed.length ? 1 : 0);
