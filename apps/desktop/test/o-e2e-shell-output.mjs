/**
 * E2E O (O1+O2): `run_shell` sungguhan membuat laporan.docx -> baris checkpoint existed=0 -> kartu Output di Session rail.
 * Tanpa LLM nyata dan tanpa mengubah kode app: provider openai_compat menunjuk server palsu lokal (diatur lewat API biasa).
 * Data SEMENTARA (WORKS_DATA_DIR sementara, port acak). Electron nyata lewat CDP, terang dan gelap, lebar 1280, emulasi fokus.
 *
 *   node test/o-e2e-shell-output.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const outDir = process.env.O_E2E_SHOTS || join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

const dataDir = mkdtempSync(join(tmpdir(), "works-oe2e-"));
const workDir = mkdtempSync(join(tmpdir(), "works-oe2e-kerja-")).replace(/\\/g, "/");
writeFileSync(join(workDir, "lama.txt"), "sudah ada sebelum perintah");
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

// Provider palsu OpenAI-compatible: panggilan pertama = tool_call run_shell, setelah ada hasil alat = teks akhir.
const COMMAND = "Set-Content -Path laporan.docx -Value 'isi laporan palsu'";
const fakeLog = [];
const fake = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    let body = {};
    try { body = JSON.parse(raw); } catch { /* abaikan */ }
    const messages = body.messages ?? [];
    const hasTool = (body.tools ?? []).some((t) => t.function?.name === "run_shell");
    const afterTool = messages.some((m) => m.role === "tool");
    fakeLog.push({ url: req.url, hasTool, afterTool });
    const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "x", model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    if (hasTool && !afterTool) {
      res.write(chunk({ tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "run_shell", arguments: JSON.stringify({ cwd: workDir, command: COMMAND }) } }] }));
      res.write(chunk({}, "tool_calls"));
    } else {
      res.write(chunk({ content: "Selesai, laporan.docx dibuat." }));
      res.write(chunk({}, "stop"));
    }
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } })}\n\ndata: [DONE]\n\n`);
    res.end();
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const fakePort = fake.address().port;

const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch { /* ulangi */ }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `O-e2e-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
/** fetch ke backend dari halaman (token + base dari preload). */
const api = (path, method = "GET", body) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token${body ? ', "Content-Type": "application/json"' : ""} }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, json: j, text: t.slice(0, 400) }; })()`);

async function suite(theme, conversationId) {
  console.log(`\n== ${theme} · 1280 ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat?c=${conversationId}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && document.querySelector("[data-composer-input]")`));
  if (!(await ev(`!!document.querySelector("[data-session-rail]")`))) await click(`document.querySelector("[data-rail-toggle]")`);
  await waitFor(() => ev(`!!document.querySelector("[data-session-rail]")`), 5000);
  const sel = `[...document.querySelectorAll("[data-session-rail] section")].find((s) => s.getAttribute("aria-label") === "Output")`;
  const card = await waitFor(() => ev(`!!(${sel})`), 8000);
  check(`(b) kartu Output tampil [${theme}]`, Boolean(card));
  const text = await ev(`(${sel})?.innerText ?? ""`);
  check(`(b) kartu menampilkan laporan.docx [${theme}]`, text.includes("laporan.docx"), JSON.stringify(text));
  const titles = await ev(`[...document.querySelectorAll("[data-session-rail] section [title]")].map((e) => e.getAttribute("title"))`);
  check(`(b) tooltip jalur penuh [${theme}]`, titles.some((t) => /laporan\.docx$/.test(t) && t.replace(/\\/g, "/").startsWith(workDir)), JSON.stringify(titles));
  check(`(c) lama.txt tidak tampil [${theme}]`, !text.includes("lama.txt"));
  await shot(theme);
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);

  // Penyiapan lewat API biasa: provider palsu, model, rute peran, folder readwrite, aturan izinkan untuk perintah ini.
  const steps = [
    ["provider", await api("/api/providers/fakeo", "PUT", { kind: "openai_compat", name: "Fake O", base_url: `http://127.0.0.1:${fakePort}/v1`, enabled: true })],
    ["model", await api("/api/models/fakeo%2Fm1", "PUT", { provider_id: "fakeo", remote_name: "m1", capabilities: { tools: true, context_tokens: 100000, max_output_tokens: 4000 } })],
    ["peran", await api("/api/roles/agent_step", "PUT", { models: ["fakeo/m1"] })],
    ["folder", await api("/api/permissions/folders", "POST", { path: workDir, access: "readwrite" })],
    ["aturan", await api("/api/approval-rules", "POST", { action: "allow", tool: "run_shell", pattern: "Set-Content -Path laporan\\.docx.*" })],
  ];
  for (const [n, r] of steps) console.log(`  setup ${n}: ${r.status} ${r.status >= 300 ? r.text : ""}`);

  // Picu chat sungguhan: backend memanggil provider palsu -> run_shell -> checkpoint.
  const run = await ev(`(async () => { const fd = new FormData(); fd.append("message", "buat laporan.docx"); fd.append("model", "fakeo/m1"); const r = await fetch(window.works.apiBase + "/api/chat/stream", { method: "POST", headers: { Authorization: "Bearer " + window.works.token }, body: fd }); const t = await r.text(); return { status: r.status, len: t.length, tail: t.slice(-600), tool: /run_shell/.test(t), cid: (t.match(/"conversation_id"\\s*:\\s*"([^"]+)"/) || [])[1] || null }; })()`);
  console.log("  chat:", JSON.stringify({ ...run, tail: undefined }), "\n  tail:", run.tail.replace(/\n/g, " ").slice(-300));
  console.log("  fake log:", JSON.stringify(fakeLog));
  const convs = await api("/api/conversations?limit=100");
  const cid = run.cid || convs.json.conversations.sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")))[0]?.id;
  console.log("  conversation:", cid);

  const cps = await api(`/api/checkpoints?conversation_id=${cid}`);
  const files = (cps.json?.turns ?? []).flatMap((t) => t.files ?? []);
  console.log("  checkpoints:", JSON.stringify(files));
  const docx = files.filter((f) => /laporan\.docx$/.test(f.path));
  check("(a) /api/checkpoints memuat laporan.docx existed=false", docx.length >= 1 && docx.every((f) => f.existed === false), JSON.stringify(files));
  check("(a) tool=run_shell", docx.some((f) => f.tool === "run_shell"));
  check("(c) lama.txt tidak ada di checkpoint", !files.some((f) => /lama\.txt$/.test(f.path)));
  for (const theme of ["light", "dark"]) await suite(theme, cid);
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
  fake.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
