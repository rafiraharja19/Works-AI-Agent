/**
 * 22.2-r Models & keys ringkas: Electron nyata, terang+gelap, 720/1280/1920, keadaan bawaan dan keadaan mockup.
 * Data SEMENTARA (WORKS_DATA_DIR sementara; provider dan model diisi lewat API backend sementara itu), port debug acak, fokus diemulasi.
 * Tidak menyentuh rahasia (Credential Manager) maupun %APPDATA%\Works: kunci "tersambung" memakai env:PATH.
 *   node test/22-2r-models-keys-interaksi.mjs <direktori-keluaran>
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { PAGE_HELPERS } from "./ui-sweep-scenarios.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "22-2r");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-222r-"));
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, GROQ_API_KEY: "uji-sementara" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (r, name, ok, detail) => {
  r[name] = detail ?? ok;
  if (!ok) failures.push(`${r.__tag} ${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}
async function type(sel, text) {
  await click(sel);
  await page.send("Input.insertText", { text });
  await sleep(250);
}
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const byStart = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const radio = (label) => `[...document.querySelectorAll('[role=radiogroup][aria-label="Models and keys"] [role=radio]')].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`;
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }); return r.status; })()`);
const apiGet = (path) => ev(`(async () => (await fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } })).json())()`);

// Model: [id, provider, usd/M masuk, usd/M keluar] (sama dengan mockup)
const MDL = [
  ["gemini-2.5-flash", "gemini", 0.3, 2.5], ["llama-3.3-70b-versatile", "groq", 0.59, 0.79], ["qwen2.5-coder:14b", "ollama", 0, 0], ["gemini-2.5-flash-lite", "gemini", 0.1, 0.4], ["gemini-2.5-pro", "gemini", 1.25, 10],
  ["llama-3.1-8b-instant", "groq", 0.05, 0.08], ["qwen-qwq-32b", "groq", 0.29, 0.39], ["whisper-large-v3", "groq", null, null], ["nvidia/nemotron-3.5-lightning:free", "openrouter", 0, 0], ["openai/gpt-oss-120b", "openrouter", 0.15, 0.6],
  ["anthropic/claude-sonnet-5", "openrouter", 3, 15], ["deepseek/deepseek-chat-v3.1", "openrouter", 0.27, 1.1], ["meta-llama/llama-3.3-70b-instruct", "openrouter", 0.13, 0.38], ["google/gemini-2.5-flash", "openrouter", 0.3, 2.5], ["qwen/qwen3-coder", "openrouter", 0.22, 0.95],
  ["mistralai/mistral-medium-3", "openrouter", 0.4, 2], ["x-ai/grok-4-fast", "openrouter", 0.2, 0.5], ["moonshotai/kimi-k2", "openrouter", 0.57, 2.3], ["z-ai/glm-4.6", "openrouter", null, null], ["openai/gpt-5-mini", "openrouter", 0.25, 2],
  ["llama3.2:3b", "ollama", 0, 0], ["nomic-embed-text", "ollama", 0, 0], ["gemma3:12b", "ollama", 0, 0], ["qwen3:8b", "ollama", 0, 0], ["phi4:14b", "ollama", 0, 0],
];
const ROLES = { agent_step: ["gemini-2.5-flash", "llama-3.3-70b-versatile"], light: ["gemini-2.5-flash-lite"], vision: ["openai/gpt-oss-120b"], subagent: ["llama-3.3-70b-versatile"] };
async function setModels(n) {
  const have = (await apiGet("/api/models")).models.map((m) => m.model_id);
  for (const id of have) await api("DELETE", `/api/models/${encodeURIComponent(id).replace(/%2F/g, "/")}`);
  for (const [id, provider_id, i, o] of MDL.slice(0, n)) await api("PUT", `/api/models/${id}`, { provider_id, remote_name: id, capabilities: {}, input_usd_per_mtok: i, output_usd_per_mtok: o });
  // Menghapus model ikut mencabutnya dari peran: pasang ulang peran yang modelnya ada.
  const present = new Set(MDL.slice(0, n).map((m) => m[0]));
  for (const [role, ids] of Object.entries(ROLES)) await api("PUT", `/api/roles/${role}`, { models: ids.filter((id) => present.has(id)) });
}
async function go(seg) {
  await ev(`location.hash = "#/settings?section=models"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector('[role=radiogroup][aria-label="Models and keys"]')`), 20000);
  await sleep(700);
  if (seg && seg !== "Providers & models") await click(radio(seg));
  await sleep(500);
}
const root = `document.querySelector('[role=radiogroup][aria-label="Models and keys"]').parentElement`;
const primaries = () => ev(`[...document.querySelectorAll("button")].filter((b) => b.getAttribute("data-variant") === "primary" && b.offsetParent).map((b) => b.textContent.trim())`);
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const contentHeight = () => ev(`Math.round(${root}.getBoundingClientRect().height)`);
const providerRowButtons = () => ev(`[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Providers")?.querySelectorAll(":scope > ul > li") ? [...[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Providers").querySelectorAll(":scope > ul > li")].map((li) => li.querySelectorAll("button").length) : []`);
const openForms = () => ev(`document.querySelectorAll("section form").length`);
const groupStates = () => ev(`[...document.querySelectorAll('section [role=group][aria-label]')].map((g) => g.getAttribute("aria-label") + ":" + g.querySelector("button")?.getAttribute("aria-expanded"))`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  // provider dan peran (sekali; data sementara)
  const prov = (id, name, base) => api("PUT", `/api/providers/${id}`, { kind: "openai_compat", name, base_url: base, api_key_ref: id === "ollama" ? null : id === "groq" ? "env:GROQ_API_KEY" : "env:PATH", extra_key_refs: [], key_strategy: "round_robin", enabled: true, daily_request_limit: null });
  await prov("groq", "Groq", "https://api.groq.com/openai/v1");
  await prov("openrouter", "OpenRouter", "https://openrouter.ai/api/v1");
  await prov("ollama", "Ollama", "http://localhost:11434/v1");
  await setModels(25);
  report.providers = (await apiGet("/api/providers")).providers.map((p) => `${p.id}:${p.has_key}`);

  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = { __tag: tag });
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);

      // ---- keadaan bawaan segmen Providers & models: 3, 10, 25 model ----
      for (const n of [3, 10, 25]) {
        await setModels(n);
        await go();
        await ev(PAGE_HELPERS);
        r[`height${n}`] = await contentHeight();
        if (width === 720) check(r, `tinggi-${n}<=1150`, r[`height${n}`] <= (n === 3 ? 1150 : 1150), r[`height${n}`]);
        const pr = await primaries();
        check(r, `primary-satu-${n}`, pr.length === 1 && pr[0] === "Add provider", pr);
        const rb = await providerRowButtons();
        check(r, `baris-provider<=2-tombol-${n}`, rb.length > 0 && rb.every((c) => c <= 2), rb);
        check(r, `tanpa-form-terbuka-${n}`, (await openForms()) === 0);
        check(r, `tanpa-hscroll-${n}`, !(await hscroll()));
        r[`groups${n}`] = await groupStates();
        await shot(`pm-${n}-${tag}`);
      }

      // ---- 25 model: grup dibuka, baris terbuka, Show all, cari, cari kosong ----
      await click(byStart("section [role=group] > button", "Groq"));
      await shot(`pm-25-grup-terbuka-${tag}`);
      await click(byStart("section [role=group] > button", "OpenRouter"));
      await click(byStart("section button", "Show all"));
      r.showAllRows = await ev(`document.querySelectorAll('section [role=group][aria-label="OpenRouter"] li').length`);
      check(r, "show-all-openrouter-12", r.showAllRows === 12, r.showAllRows);
      await shot(`pm-25-show-all-${tag}`);
      await click(byStart("section li > button[aria-expanded]", "llama-3.3-70b-versatile"));
      r.openRows = await ev(`document.querySelectorAll('section li > button[aria-expanded="true"]').length`);
      await click(byStart("section li > button[aria-expanded]", "gemini-2.5-flash-lite"));
      r.openRowsAfterSecond = await ev(`document.querySelectorAll('section li > button[aria-expanded="true"]').length`);
      check(r, "accordion-satu-terbuka", r.openRowsAfterSecond === 1, r.openRowsAfterSecond);
      await shot(`pm-25-baris-terbuka-${tag}`);
      await go();
      await type(`document.querySelector('input[aria-label="Search models"]')`, "llama");
      r.searchCount = await ev(`document.querySelector('input[aria-label="Search models"]').parentElement.textContent`);
      r.searchGroups = await groupStates();
      await shot(`pm-25-cari-${tag}`);
      await ev(`(() => { const i = document.querySelector('input[aria-label="Search models"]'); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; s.call(i, "zzzz"); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      await sleep(300);
      await shot(`cari-kosong-${tag}`);

      // ---- Add model (form baru di atas daftar) dan menu baris provider ----
      await go();
      await click(byText("button", "Add model"));
      r.addModelForm = await ev(`!!document.querySelector('[role=group][aria-label="New model"]')`);
      check(r, "add-model-form", r.addModelForm);
      await shot(`add-model-${tag}`);
      await go();
      await click(`document.querySelector('button[aria-label="More actions for Groq"]')`);
      r.providerMenu = await ev(`[...document.querySelectorAll('[role=menuitem]')].map((m) => m.textContent.trim())`);
      await shot(`menu-provider-${tag}`);
      await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await click(byText("button", "Edit"));
      r.editFormOpen = await openForms();
      await shot(`edit-provider-${tag}`);

      // ---- kosong ----
      await setModels(0);
      await go();
      r.emptyText = await ev(`document.body.innerText.includes("No models yet. Add a provider to get its models, or add one by hand.")`);
      check(r, "kosong-teks", r.emptyText);
      r.searchDisabled = await ev(`document.querySelector('input[aria-label="Search models"]').disabled`);
      check(r, "kosong-cari-mati", r.searchDisabled);
      await shot(`kosong-${tag}`);
      await setModels(25);

      // ---- Roles ----
      await go("Roles");
      r.rolesHeadings = await ev(`[...document.querySelectorAll("section h2")].map((h) => h.textContent)`);
      check(r, "roles-satu-kartu", JSON.stringify(r.rolesHeadings) === JSON.stringify(["Roles"]), r.rolesHeadings);
      check(r, "roles-tanpa-primary", (await primaries()).length === 0);
      check(r, "roles-tanpa-hscroll", !(await hscroll()));
      await click(byText("button", "Fallbacks"));
      await shot(`roles-${tag}`);

      // ---- API keys ----
      await go("API keys");
      r.keysGroups = await ev(`[...document.querySelectorAll('section [role=group][aria-label]')].map((g) => g.getAttribute("aria-label"))`);
      check(r, "keys-kelompok", JSON.stringify(r.keysGroups) === JSON.stringify(["AI models", "Web search", "Coding agents"]), r.keysGroups);
      r.keysText = await ev(`document.body.innerText`);
      check(r, "keys-tanpa-telegram", !/telegram/i.test(r.keysText));
      check(r, "keys-tanpa-primary", (await primaries()).length === 0);
      check(r, "keys-form-tertutup", (await openForms()) === 0);
      check(r, "keys-tanpa-hscroll", !(await hscroll()));
      delete r.keysText;
      await shot(`keys-${tag}`);
      await click(byText("button", "Advanced"));
      r.advancedForm = await ev(`!!document.querySelector('form[aria-label="Add another key"]')`);
      check(r, "keys-advanced-terbuka", r.advancedForm);
      await shot(`keys-advanced-${tag}`);

      // ---- ?section=keys lama ----
      if (width === 1280) {
        await ev(`location.hash = "#/settings?section=keys"`);
        await sleep(900);
        r.legacyKeys = await ev(`document.querySelector('[role=radiogroup][aria-label="Models and keys"] [role=radio][aria-checked=true]')?.textContent`);
        check(r, "section=keys-membuka-API-keys", r.legacyKeys === "API keys", r.legacyKeys);
      }
    }
  }
} catch (e) {
  failures.push(`galat skrip: ${e?.stack ?? e}`);
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify({ failures, report }, null, 1));
  try { electron.kill(); } catch { /* sudah mati */ }
  console.log(failures.length ? `GAGAL (${failures.length})\n${failures.join("\n")}` : "semua pemeriksaan lulus");
  process.exit(failures.length ? 1 : 0);
}
