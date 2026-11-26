/**
 * 25.4 Katalog model (UI): Electron nyata, terang+gelap, 720/1280/1920.
 * Menguji kartu "Model catalog" (segar, auto-refresh, keadaan gagal memakai salinan terakhir, lencana Old)
 * dan pemilih "Price source" (Manual / models.dev / OpenRouter) pada detail baris model.
 * Data SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, tidak menyentuh %APPDATA%\Works.
 *   node test/25-4-model-catalog-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25-4");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-254-"));

// Siapkan cache katalog OpenRouter lokal sementara di WORKS_DATA_DIR agar pemilih 3 sumber bisa diuji tanpa jaringan.
const catalogDir = join(dataDir, "model_catalog");
mkdirSync(catalogDir, { recursive: true });
const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
writeFileSync(
  join(catalogDir, "openrouter.json"),
  JSON.stringify({
    meta: { schema_version: 1, source: "openrouter", source_url: "https://openrouter.ai/api/v1/models", fetched_at: nowIso, sha256: "test", count: 1, status: "ok" },
    models: { "openai/gpt-oss-120b": { in: 0.15, out: 0.6, ctx: 131072, max_out: 16384, tools: true } },
  }),
);
writeFileSync(
  join(catalogDir, "models_dev.json"),
  JSON.stringify({
    meta: { schema_version: 1, source: "models_dev", source_url: "https://models.dev/api.json", fetched_at: nowIso, sha256: "test", count: 2, status: "ok" },
    providers: {
      groq: { models: { "llama-3.3-70b-versatile": { in: 0.59, out: 0.79, ctx: 131072, max_out: 32768, tools: true } } },
      openrouter: { api: "https://openrouter.ai/api/v1", models: { "openai/gpt-oss-120b": { in: 0.2, out: 0.8, ctx: 131072, max_out: 16384, tools: true } } },
    },
  }),
);
writeFileSync(
  join(catalogDir, "state.json"),
  JSON.stringify({
    last_attempt_at: nowIso,
    last_error: null,
    sources: {
      models_dev: { last_status: "ok", last_error: null, last_attempt_at: nowIso },
      openrouter: { last_status: "ok", last_error: null, last_attempt_at: nowIso },
    },
  }),
);

const port = 19100 + Math.floor(Math.random() * 800);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", GROQ_API_KEY: "uji-sementara" };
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
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(350);
  return true;
}
const byStart = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }); return r.status; })()`);

async function go() {
  await ev(`location.hash = "#/settings?section=models"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector('[role=radiogroup][aria-label="Models and keys"]') && document.body.innerText.includes("Model catalog")`), 25000);
  await sleep(500);
}
const primaries = () => ev(`[...document.querySelectorAll("button")].filter((b) => b.getAttribute("data-variant") === "primary" && b.offsetParent).map((b) => b.textContent.trim())`);
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);

  // Siapkan provider Groq & OpenRouter serta dua model tanpa harga manual (agar memakai katalog)
  const prov = (id, name, base) => api("PUT", `/api/providers/${id}`, { kind: "openai_compat", name, base_url: base, api_key_ref: id === "groq" ? "env:GROQ_API_KEY" : "env:PATH", extra_key_refs: [], key_strategy: "round_robin", enabled: true, daily_request_limit: null });
  await prov("groq", "Groq", "https://api.groq.com/openai/v1");
  await prov("openrouter", "OpenRouter", "https://openrouter.ai/api/v1");
  await api("PUT", "/api/models/llama-3.3-70b-versatile", { provider_id: "groq", remote_name: "llama-3.3-70b-versatile", capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null });
  await api("PUT", "/api/models/openai/gpt-oss-120b", { provider_id: "openrouter", remote_name: "openai/gpt-oss-120b", capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null });

  const bgColors = {};
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = { __tag: tag });
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);
      await go();
      await ev(PAGE_HELPERS);

      const themeState = await ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
      r.themeState = themeState;
      bgColors[theme] = themeState.bg;
      check(r, "data-theme-cocok", themeState.theme === theme, themeState);
      const pr = await primaries();
      check(r, "primary-satu", pr.length === 1 && pr[0] === "Add provider", pr);
      check(r, "tanpa-hscroll", !(await hscroll()));

      const catalogText = await ev(`[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Model catalog")?.innerText ?? ""`);
      check(r, "kartu-katalog-segar", catalogText.includes("models.dev and OpenRouter") && catalogText.includes("OpenRouter prices are what OpenRouter charges"), catalogText);

      // Buka baris model OpenRouter dan cek pemilih Price source (Manual / models.dev / OpenRouter)
      await click(byStart("section li > button[aria-expanded]", "openai/gpt-oss-120b"));
      await waitFor(() => ev(`!!document.querySelector('[role=radiogroup][aria-label="Price source"]')`), 10000);
      const opts = await ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="Price source"] [role=radio]')].map((el) => el.textContent.trim())`);
      check(r, "opsi-price-source-openrouter", JSON.stringify(opts) === JSON.stringify(["Manual", "models.dev", "OpenRouter"]), opts);

      // Scroll agar kartu Model catalog dan detail baris terlihat di screenshot
      await ev(`[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Model catalog")?.scrollIntoView({ block: "end" })`);
      await sleep(250);
      await shot(`catalog-and-source-${tag}`);

      if (theme === "light" && width === 1280) {
        // Interaksi nyata: klik models.dev di pemilih Price source dan pastikan harga baris berubah dari $0.15 / $0.60 ke $0.20 / $0.80
        await click(`[...document.querySelectorAll('[role=radiogroup][aria-label="Price source"] [role=radio]')].find((e) => e.textContent.trim() === "models.dev")`);
        const switched = await waitFor(() => ev(`document.body.innerText.includes("$0.20 / $0.80")`), 10000);
        check(r, "ganti-sumber-ke-models-dev", Boolean(switched));

        // Toggle Refresh automatically lalu kembalikan lagi
        const swSel = `document.querySelector('button[role=switch][aria-label="Refresh automatically"]')`;
        const beforeSw = await ev(`${swSel}?.getAttribute("aria-checked")`);
        await click(swSel);
        const afterSw = await waitFor(() => ev(`${swSel}?.getAttribute("aria-checked") === "false"`), 10000);
        check(r, "toggle-auto-refresh-mati", beforeSw === "true" && Boolean(afterSw), { beforeSw, afterSw });
        await click(swSel);
        await waitFor(() => ev(`${swSel}?.getAttribute("aria-checked") === "true"`), 10000);

        // Simulasikan keadaan gagal + Old (> 30 hari) di state.json dan verifikasi UI menampilkan fallback + Old
        const oldIso = "2026-09-01T00:00:00Z";
        writeFileSync(
          join(catalogDir, "openrouter.json"),
          JSON.stringify({
            meta: { schema_version: 1, source: "openrouter", source_url: "https://openrouter.ai/api/v1/models", fetched_at: oldIso, sha256: "test", count: 1, status: "ok" },
            models: { "openai/gpt-oss-120b": { in: 0.15, out: 0.6, ctx: 131072, max_out: 16384, tools: true } },
          }),
        );
        writeFileSync(
          join(catalogDir, "models_dev.json"),
          JSON.stringify({
            meta: { schema_version: 1, source: "models_dev", source_url: "https://models.dev/api.json", fetched_at: oldIso, sha256: "test", count: 2, status: "ok" },
            providers: {
              groq: { models: { "llama-3.3-70b-versatile": { in: 0.59, out: 0.79, ctx: 131072, max_out: 32768, tools: true } } },
              openrouter: { api: "https://openrouter.ai/api/v1", models: { "openai/gpt-oss-120b": { in: 0.2, out: 0.8, ctx: 131072, max_out: 16384, tools: true } } },
            },
          }),
        );
        writeFileSync(
          join(catalogDir, "state.json"),
          JSON.stringify({
            last_attempt_at: nowIso,
            last_error: "not_reachable",
            sources: {
              models_dev: { last_status: "failed", last_error: "not_reachable", last_attempt_at: nowIso },
              openrouter: { last_status: "failed", last_error: "not_reachable", last_attempt_at: nowIso },
            },
          }),
        );
        await go();
        await ev(`[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Model catalog")?.scrollIntoView({ block: "end" })`);
        await sleep(250);
        const failText = await ev(`[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Model catalog")?.innerText ?? ""`);
        check(r, "keadaan-gagal-dan-old", failText.includes("Could not reach the catalog. Works keeps using the last copy from") && failText.includes("Old"), failText);
        await shot("catalog-failed-old-light-1280");

        // Pulihkan ke segar untuk iterasi lebar & tema berikutnya
        writeFileSync(
          join(catalogDir, "openrouter.json"),
          JSON.stringify({
            meta: { schema_version: 1, source: "openrouter", source_url: "https://openrouter.ai/api/v1/models", fetched_at: nowIso, sha256: "test", count: 1, status: "ok" },
            models: { "openai/gpt-oss-120b": { in: 0.15, out: 0.6, ctx: 131072, max_out: 16384, tools: true } },
          }),
        );
        writeFileSync(
          join(catalogDir, "models_dev.json"),
          JSON.stringify({
            meta: { schema_version: 1, source: "models_dev", source_url: "https://models.dev/api.json", fetched_at: nowIso, sha256: "test", count: 2, status: "ok" },
            providers: {
              groq: { models: { "llama-3.3-70b-versatile": { in: 0.59, out: 0.79, ctx: 131072, max_out: 32768, tools: true } } },
              openrouter: { api: "https://openrouter.ai/api/v1", models: { "openai/gpt-oss-120b": { in: 0.2, out: 0.8, ctx: 131072, max_out: 16384, tools: true } } },
            },
          }),
        );
        writeFileSync(
          join(catalogDir, "state.json"),
          JSON.stringify({
            last_attempt_at: nowIso,
            last_error: null,
            sources: {
              models_dev: { last_status: "ok", last_error: null, last_attempt_at: nowIso },
              openrouter: { last_status: "ok", last_error: null, last_attempt_at: nowIso },
            },
          }),
        );
      }
    }
  }
  if (bgColors.light === bgColors.dark) {
    failures.push(`warna latar light (${bgColors.light}) sama dengan dark (${bgColors.dark})`);
  }
  report.bgColors = bgColors;
} catch (e) {
  failures.push(`galat skrip: ${e?.stack ?? e}`);
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify({ failures, report }, null, 1));
  try { electron.kill(); } catch { /* sudah mati */ }
  console.log(failures.length ? `GAGAL (${failures.length})\n${failures.join("\n")}` : "semua pemeriksaan lulus");
  process.exit(failures.length ? 1 : 0);
}
