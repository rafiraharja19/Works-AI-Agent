/**
 * Uji interaksi Fase 31.4b (Settings > Desktop, kartu Dependencies) di Electron nyata lewat CDP.
 * Endpoint /api/external-agents/* dan /api/prompt-rules/* dipalsukan DI HALAMAN (fetch dibungkus lewat
 * Page.addScriptToEvaluateOnNewDocument); backend asli tetap berjalan untuk sisanya, data sementara.
 * Terang/gelap x 720/1280/1920; screenshot ke docs/design/screenshots/fase-31-4b-settings-desktop/.
 *
 *   node test/31-4b-settings-desktop-deps-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-deps314b-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
print("ok")
`;
execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-31-4b-settings-desktop");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
let page;

/** Dipasang di setiap dokumen baru: backend palsu untuk endpoint baru, window.open dicatat (jangan membuka browser sungguhan). */
const MOCK = `(() => {
  const M = (window.__mock = { hold: false, release: null, updateMode: "ok", previewMode: "long", applyMode: "ok", versionsFail: false, opens: [], copied: [], calls: [] });
  const realFetch = window.fetch.bind(window);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const err = (status, code, message) => json({ detail: { code, message } }, status);
  const agent = (agent, name, installed, latest, status, extra) => ({ agent, name, installed, latest, needs_update: status === "update_available", can_update: false, update_command: null, download_url: null, status, error: null, ...extra });
  M.agents = [
    agent("claude", "Claude Code", "2.1.336", "2.1.337", "update_available", { can_update: true }),
    agent("codex", "Codex", "0.45.0", "0.46.0", "update_available", { update_command: "npm install -g @openai/codex@latest" }),
    agent("ollama", "Ollama", "0.12.5", "0.12.6", "update_available", { download_url: "https://ollama.com/download" }),
    agent("lmstudio", "LM Studio", "0.3.28", null, "check_unavailable", { download_url: "https://lmstudio.ai/download" }),
  ];
  const rule = (rule, installed, latest, status, source) => ({ rule, installed_sha: installed, latest_sha: latest, needs_update: status === "update_available", status, error: null, source });
  M.rules = [rule("ponytail", "3f9a1c0d2e4b", "8b21e7a4c9d0", "update_available", "bundled"), rule("caveman", "c70de5a19b36", "d41e0b77a2c5", "update_available", "override")];
  const diff = (pairs) => {
    const rows = ["@@ -40,3 +40,3 @@", " Prefer the smallest change that fully solves the task.", " Read the code the change touches before writing anything."];
    for (let i = 1; i <= pairs; i++) rows.push("-Old rule number " + i + ": never add a dependency for a few lines.", "+New rule number " + i + ": never add a dependency for a few lines; say why <b>if</b> one is unavoidable & keep it <img src=x onerror=alert(1)>.");
    return rows;
  };
  M.sha = (hash) => hash;
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    const path = url.pathname;
    const method = (init?.method || "GET").toUpperCase();
    if (!/^\\/api\\/(external-agents\\/(versions|update-all|[a-z]+\\/update)|prompt-rules\\/)/.test(path)) return realFetch(input, init);
    M.calls.push(method + " " + path + (init?.body ? " " + init.body : ""));
    const wait = async () => { if (M.hold) await new Promise((resolve) => (M.release = resolve)); };
    if (path === "/api/external-agents/versions") return M.versionsFail ? err(502, "upstream_unavailable", "The release feed did not answer.") : json({ agents: M.agents });
    if (path === "/api/prompt-rules/versions") return json({ rules: M.rules });
    if (method === "POST" && path === "/api/external-agents/update-all") {
      await wait();
      return json({ updated: 1, failed: 0, results: [{ agent: "claude", ok: true, from_version: "2.1.336", to_version: "2.1.337", error: null, skipped: null }, { agent: "codex", ok: false, skipped: "cannot_update" }, { agent: "ollama", ok: false, skipped: "cannot_update" }] });
    }
    if (method === "POST" && /\\/external-agents\\/claude\\/update$/.test(path)) {
      await wait();
      if (M.updateMode === "fail") return json({ agent: "claude", ok: false, from_version: "2.1.336", to_version: null, error: "update_failed", output: "npm ERR! code EACCES\\nnpm ERR! permission denied, rename 'C:/Program Files/claude'" });
      if (M.updateMode === "busy") return err(409, "busy", "An update is already running.");
      return json({ agent: "claude", ok: true, from_version: "2.1.336", to_version: "2.1.337", error: null, output: "" });
    }
    const name = (/prompt-rules\\/([a-z]+)\\//.exec(path) || [])[1];
    const entry = M.rules.find((r) => r.rule === name);
    if (method === "GET" && /\\/preview$/.test(path)) {
      const base = { ...entry, size_old: 4210, size_new: 4388, changes: [], truncated: false, preview_hash: "a".repeat(64) };
      if (M.previewMode === "truncated") return json({ ...base, lines_changed: 1200, diff: diff(250), truncated: true });
      if (M.previewMode === "short") return json({ ...base, lines_changed: 4, diff: diff(2) });
      return json({ ...base, lines_changed: 46, diff: diff(23) });
    }
    if (method === "POST" && /\\/update$/.test(path)) {
      await wait();
      if (M.applyMode === "409") { M.applyMode = "ok"; return err(409, "preview_changed", "The upstream text changed since the preview; review it again."); }
      Object.assign(entry, { installed_sha: entry.latest_sha, needs_update: false, status: "up_to_date", source: "override" });
      return json({ rule: name, ok: true, from_sha: "3f9a1c0d2e4b", to_sha: entry.latest_sha, error: null });
    }
    if (method === "POST" && /\\/reset$/.test(path)) {
      await wait();
      Object.assign(entry, { source: "bundled" });
      return json({ rule: name, ok: true, from_sha: entry.installed_sha, to_sha: "c70de5a19b36", error: null });
    }
    return err(404, "not_found", "Not mocked.");
  };
  window.open = (url, target, features) => { M.opens.push({ url: String(url), target, features }); return null; };
  const clip = { writeText: async (text) => { M.copied.push(text); } };
  Object.defineProperty(navigator, "clipboard", { value: clip, configurable: true });
})();`;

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
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}
const inRow = (id, label) => `[...document.querySelectorAll('[data-dependency="${id}"] button')].find((b) => b.innerText.trim() === ${JSON.stringify(label)})`;
const button = (label) => `[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === ${JSON.stringify(label)})`;
const rowText = (id) => ev(`document.querySelector('[data-dependency="${id}"]')?.innerText ?? ""`);
const isDisabled = (expr) => ev(`(${expr})?.disabled === true`);
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const view = (width) => page.send("Emulation.setDeviceMetricsOverride", { width, height: 1500, deviceScaleFactor: 1, mobile: false });
const card = `[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Dependencies")`;
const focusCard = () => ev(`${card}?.scrollIntoView({ block: "start" })`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await view(width);
  await ev(`location.hash = "#/settings?section=desktop"`);
  await ev(`window.__old = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && document.readyState === "complete"`), 30_000);
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  const ready = await waitFor(() => ev(`document.querySelectorAll('[data-dependency]').length === 6 && document.querySelectorAll('[data-dependency] [data-provider-logo]').length >= 6`), 60_000);
  check(`${tag}: kartu Dependencies tampil`, !!ready);
  await sleep(400);
  check(`${tag}: tema ${theme}`, (await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  const logos = await ev(`[...document.querySelectorAll('[data-dependency] [data-provider-logo]')].map((el) => ({ id: el.dataset.providerLogo, w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))`);
  check(`${tag}: logo 16 px untuk claude, codex, ollama, lmstudio, ponytail, caveman`, ["claude", "codex", "ollama", "lmstudio", "ponytail", "caveman"].every((id) => logos.some((l) => l.id === id && l.w === 16 && l.h === 16)), JSON.stringify(logos.map((l) => l.id)));
  check(`${tag}: Update all aktif (claude can_update + needs_update)`, !(await isDisabled(button("Update all"))));
  check(`${tag}: Codex = Copy command, Ollama/LM Studio = Open download page, hanya claude punya Update`, (await ev(`!!(${inRow("codex", "Copy command")}) && !(${inRow("codex", "Update")}) && !!(${inRow("ollama", "Open download page")}) && !!(${inRow("lmstudio", "Open download page")}) && !(${inRow("ollama", "Update")})`)));
  check(`${tag}: LM Studio check_unavailable jujur`, /can.t tell|Latest version unknown|No official release feed/i.test(await rowText("lmstudio")), (await rowText("lmstudio")).slice(0, 120));
  await focusCard();
  await sleep(300);
  await shot(`${tag}-01-updates`);

  // Update claude: progres indeterminate, tombol lain nonaktif
  await ev(`__mock.hold = true`);
  await clickEl(inRow("claude", "Update"));
  const bar = await waitFor(() => ev(`(() => { const b = document.querySelector('[data-dependency="claude"] [role="progressbar"]'); return b ? { now: b.hasAttribute("aria-valuenow"), label: b.getAttribute("aria-label") } : null; })()`), 8000);
  check(`${tag}: bar progres indeterminate (tanpa aria-valuenow) + label`, !!bar && bar.now === false && /Claude Code/.test(bar.label ?? ""), JSON.stringify(bar));
  await waitFor(async () => /0:0[1-9]|0:1\d/.test(await rowText("claude")), 5000);
  check(`${tag}: waktu berjalan tampil`, /0:0[1-9]|0:1\d/.test(await rowText("claude")), (await rowText("claude")).replace(/\s+/g, " ").slice(0, 160));
  check(`${tag}: tombol lain nonaktif saat update`, (await isDisabled(button("Check again"))) && (await isDisabled(button("Update all"))) && (await isDisabled(inRow("codex", "Copy command"))) && (await isDisabled(inRow("ponytail", "Preview"))));
  check(`${tag}: tanpa dialog konfirmasi`, await ev(`![...document.querySelectorAll('[role="alertdialog"], [role="dialog"]')].some((d) => !d.querySelector("[data-dependency]"))`), await ev(`[...document.querySelectorAll('[role="alertdialog"], [role="dialog"]')].filter((d) => !d.querySelector("[data-dependency]")).map((d) => d.outerHTML.slice(0, 200)).join("|")`));
  await focusCard();
  await shot(`${tag}-02-updating`);
  await ev(`__mock.hold = false; __mock.release?.()`);
  await waitFor(async () => /Updated Claude Code 2\.1\.336 → 2\.1\.337/.test(await rowText("claude")), 8000);
  check(`${tag}: update sukses inline`, /Updated Claude Code 2\.1\.336 → 2\.1\.337/.test(await rowText("claude")));
  await shot(`${tag}-02b-update-success`);
  check(`${tag}: body kirim confirm:true`, await ev(`__mock.calls.some((c) => c.startsWith("POST /api/external-agents/claude/update") && c.includes('"confirm":true'))`));

  // Update gagal -> Retry
  await ev(`__mock.updateMode = "fail"`);
  await clickEl(inRow("claude", "Update"));
  await waitFor(async () => /Update failed/.test(await rowText("claude")), 8000);
  check(`${tag}: update gagal + output + Retry`, /Update failed/.test(await rowText("claude")) && /EACCES/.test(await rowText("claude")) && !!(await ev(inRow("claude", "Retry") + " !== undefined && !!(" + inRow("claude", "Retry") + ")")));
  await shot(`${tag}-03-update-failed`);
  await ev(`__mock.updateMode = "busy"`);
  await clickEl(inRow("claude", "Retry"));
  await waitFor(async () => /Another update is running/.test(await rowText("claude")), 8000);
  check(`${tag}: 409 busy ditangani`, /Another update is running/.test(await rowText("claude")));

  // Update all: progres + ringkasan inline, tanpa dialog
  await ev(`__mock.updateMode = "ok"; __mock.hold = true`);
  await clickEl(button("Update all"));
  await waitFor(() => ev(`/Update all in progress/.test(document.body.innerText)`), 5000);
  await focusCard();
  await shot(`${tag}-04a-update-all-running`);
  await ev(`__mock.hold = false; __mock.release?.()`);
  await waitFor(() => ev(`/Update all finished: 1 updated/.test(document.body.innerText)`), 8000);
  check(`${tag}: Update all ringkasan inline`, await ev(`/Update all finished: 1 updated/.test(document.body.innerText)`));
  await focusCard();
  await shot(`${tag}-04b-update-all-done`);

  // Copy + buka halaman unduhan lewat window.open https saja
  await clickEl(inRow("codex", "Copy command"));
  await waitFor(() => ev(`__mock.copied.length > 0`), 3000);
  check(`${tag}: Copy command menyalin update_command`, await ev(`__mock.copied[0] === "npm install -g @openai/codex@latest"`));
  await sleep(200);
  await shot(`${tag}-04-copied`);
  await clickEl(inRow("ollama", "Open download page"));
  await waitFor(() => ev(`__mock.opens.length > 0`), 3000);
  check(`${tag}: Open download page -> window.open https, noopener`, await ev(`__mock.opens[0]?.url === "https://ollama.com/download" && /noopener/.test(__mock.opens[0].features ?? "")`), await ev(`JSON.stringify(__mock.opens)`));

  // Pratinjau diff panjang: Apply nonaktif sampai digulir sampai akhir
  await clickEl(inRow("ponytail", "Preview"));
  await waitFor(() => ev(`!!document.querySelector('[data-dependency="ponytail"] [role="region"]')`), 8000);
  check(`${tag}: Apply nonaktif sebelum diff dibaca`, await isDisabled(inRow("ponytail", "Apply update")));
  check(`${tag}: diff dirender sebagai teks (tanpa elemen dari isi)`, await ev(`(() => { const r = document.querySelector('[data-dependency="ponytail"] [role="region"]'); return !!r && r.textContent.includes("<img src=x") && !r.querySelector("img, b"); })()`));
  check(`${tag}: gutter + tanda +/-`, await ev(`(() => { const t = document.querySelector('[data-dependency="ponytail"] [role="region"]').textContent; return t.includes("+") && (t.includes("-") || t.includes("−")); })()`));
  await focusCard();
  await ev(`document.querySelector('[data-dependency="ponytail"]').scrollIntoView({ block: "start" })`);
  await shot(`${tag}-05-preview-unread`);
  await ev(`(() => { const r = document.querySelector('[data-dependency="ponytail"] [role="region"]'); r.scrollTop = r.scrollHeight; })()`);
  await waitFor(async () => !(await isDisabled(inRow("ponytail", "Apply update"))), 3000);
  check(`${tag}: Apply aktif setelah digulir sampai akhir`, !(await isDisabled(inRow("ponytail", "Apply update"))));
  await shot(`${tag}-06-preview-read`);

  // 409 preview_changed -> pratinjau ulang
  await ev(`__mock.applyMode = "409"`);
  await clickEl(inRow("ponytail", "Apply update"));
  await waitFor(async () => /out of date/i.test(await rowText("ponytail")), 8000);
  check(`${tag}: 409 preview_changed minta pratinjau ulang`, /out of date/i.test(await rowText("ponytail")));
  await shot(`${tag}-07-preview-changed`);
  await clickEl(inRow("ponytail", "Preview again"));
  await waitFor(() => ev(`!!document.querySelector('[data-dependency="ponytail"] [role="region"]')`), 8000);
  await ev(`__mock.hold = true; (() => { const r = document.querySelector('[data-dependency="ponytail"] [role="region"]'); r.scrollTop = r.scrollHeight; })()`);
  await waitFor(async () => !(await isDisabled(inRow("ponytail", "Apply update"))), 3000);
  await clickEl(inRow("ponytail", "Apply update"));
  const applying = await waitFor(() => ev(`!!document.querySelector('[data-dependency="ponytail"] [role="progressbar"]')`), 8000);
  check(`${tag}: Apply update -> bar indeterminate`, !!applying);
  await shot(`${tag}-08-applying`);
  await ev(`__mock.hold = false; __mock.release?.()`);
  await waitFor(async () => /rules updated/i.test(await rowText("ponytail")), 8000);
  check(`${tag}: apply sukses inline + preview_hash terkirim`, /rules updated/i.test(await rowText("ponytail")) && (await ev(`__mock.calls.some((c) => c.includes("/prompt-rules/ponytail/update") && c.includes('"preview_hash":"${"a".repeat(64)}"') && c.includes('"confirm":true'))`)));
  await shot(`${tag}-09-applied`);

  // Diff terpotong -> Apply nonaktif + galat jelas; lalu Reset langsung
  await ev(`__mock.previewMode = "truncated"`);
  await clickEl(inRow("caveman", "Preview"));
  await waitFor(async () => /too large/i.test(await rowText("caveman")), 8000);
  check(`${tag}: diff terpotong -> galat jelas + Apply nonaktif`, /too large/i.test(await rowText("caveman")) && (await isDisabled(inRow("caveman", "Apply update"))));
  await ev(`document.querySelector('[data-dependency="caveman"]').scrollIntoView({ block: "start" })`);
  await shot(`${tag}-10-truncated`);
  await ev(`__mock.hold = true`);
  await clickEl(inRow("caveman", "Reset to built-in"));
  check(`${tag}: Reset tanpa dialog`, await waitFor(() => ev(`![...document.querySelectorAll('[role="alertdialog"], [role="dialog"]')].some((d) => !d.querySelector("[data-dependency]")) && !!document.querySelector('[data-dependency="caveman"] [role="progressbar"]')`), 5000));
  await ev(`__mock.hold = false; __mock.release?.()`);
  await waitFor(async () => /reset to built-in/i.test(await rowText("caveman")), 8000);
  check(`${tag}: reset sukses inline`, /Caveman reset to built-in/i.test(await rowText("caveman")));
  await shot(`${tag}-11-reset`);

  // Galat jaringan/backend pada cek versi -> Retry
  await ev(`__mock.versionsFail = true`);
  await clickEl(button("Check again"));
  await waitFor(() => ev(`!!${button("Retry")}`), 8000);
  check(`${tag}: cek versi gagal -> pesan + Retry`, await ev(`!!(${button("Retry")})`));
  await focusCard();
  await shot(`${tag}-12-check-failed`);
  await ev(`__mock.versionsFail = false`);
  await clickEl(button("Retry"));
  await waitFor(() => ev(`!!document.querySelector('[data-dependency="claude"]')`), 8000);
  check(`${tag}: Retry memulihkan daftar`, await ev(`!!document.querySelector('[data-dependency="claude"]')`));
  check(`${tag}: tanpa scroll horizontal (akhir)`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") pageErrors.push(event.params?.exceptionDetails?.exception?.description ?? event.params?.exceptionDetails?.text ?? "exception");
    if (event.method === "Runtime.consoleAPICalled" && event.params?.type === "error") pageErrors.push(`console.error: ${(event.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ")}`);
    if (event.method === "Log.entryAdded" && event.params?.entry?.level === "error") pageErrors.push(`log: ${event.params.entry.text} ${event.params.entry.url ?? ""}`);
  });
  for (const theme of ["light", "dark"]) for (const width of [1280, 720, 1920]) await suite(theme, width);

  // prefers-reduced-motion: bar statis
  await setTheme("light");
  await view(1280);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await ev(`location.hash = "#/settings?section=desktop"`);
  await ev(`window.__old = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && document.readyState === "complete"`), 30_000);
  await waitFor(() => ev(`document.querySelectorAll('[data-dependency]').length === 6`), 60_000);
  await ev(`__mock.hold = true`);
  await clickEl(inRow("claude", "Update"));
  await waitFor(() => ev(`!!document.querySelector('[data-dependency="claude"] [role="progressbar"]')`), 8000);
  check("reduced-motion: bar tanpa animasi", await ev(`(() => { const i = document.querySelector('[data-dependency="claude"] [role="progressbar"] i'); return !!i && getComputedStyle(i).animationName === "none"; })()`));
  await ev(`__mock.hold = false; __mock.release?.()`);
  check("konsol 0 galat", pageErrors.length === 0, pageErrors.slice(0, 4).join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
