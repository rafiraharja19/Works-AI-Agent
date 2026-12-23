/**
 * Uji interaksi 8.2b (pane Models & keys) di Electron nyata lewat CDP: tambah provider, ganti kunci (Edit), toggle chip Vision, ganti role Chat,
 * terang+gelap, 1280 dan 1712. Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P82B_OUT>/p8-2b-<P82B_TAG>-<tema>-<lebar>-<keadaan>.png
 *
 *   node test/p8-2b-models-keys-interaksi.mjs   (butuh `npm run build` di apps/ui; P82B_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p82b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P82B_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P82B_TAG ?? "sesudah";
const outDir = process.env.P82B_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (theme, width, name) => writeFileSync(join(outDir, `p8-2b-${tag}-${theme}-${width}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }); return r.status === 204 ? null : r.json(); })()`);
const modal = `document.querySelector("[data-settings-page]")`;
const click = (selectorExpr) => ev(`(() => { const el = ${selectorExpr}; if (!el) return false; el.click(); return true; })()`);
const byText = (tagName, text, scope = modal) => `[...${scope}.querySelectorAll(${JSON.stringify(tagName)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const typeInto = (labelExpr, value) =>
  ev(`(() => { const el = ${labelExpr}; if (!el) return false; const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
const input = (placeholder) => `${modal}.querySelector('input[placeholder=${JSON.stringify(placeholder)}]')`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  // Data uji: satu model terdaftar di provider bawaan agar chip dan pemilih role punya isi.
  await api("PUT", "/api/models/test-alpha", { provider_id: "gemini", remote_name: null, capabilities: { max_output_tokens: 2048 }, input_usd_per_mtok: null, output_usd_per_mtok: null });
  await api("PUT", "/api/models/test-beta", { provider_id: "gemini", remote_name: null, capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null });
  await api("PUT", "/api/roles/agent_step", { models: ["test-alpha"] });

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 1712]) {
      console.log(`\n== ${theme} ${width} ==`);
      await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.developerMode", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/settings?section=models")`);
      await page.send("Page.reload");
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await waitFor(() => ev(`!!${modal}?.textContent.includes("Providers")`), 30_000);
      await sleep(900);
      const head = await ev(`[...${modal}.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Providers")?.parentElement.textContent.trim()`);
      check(`${theme} ${width}: kartu Providers dengan hitungan connected`, /Providers\s*·\s*\d+ connected/.test(head ?? ""), head ?? "");
      check(`${theme} ${width}: kartu Roles ada baris Chat dan gabungan`, !!(await ev(`!!(${byText("span", "Chat")}) && !!(${byText("span", "Fast tasks, titles and risk check")})`)));
      check(`${theme} ${width}: tanpa JSON kapabilitas`, !(await ev(`${modal}.textContent.includes("Capabilities (JSON)")`)));
      await shot(theme, width, "awal");

      // Chip Vision: toggle dan tersimpan di backend.
      const chip = `${modal}.querySelector("[role=group][aria-label=Capabilities] [role=switch]")`; // L3.3: Vision = Switch di baris kapabilitas
      const before = await ev(`${chip}?.getAttribute("aria-checked")`);
      await click(chip);
      await waitFor(() => ev(`${chip}?.getAttribute("aria-checked") !== ${JSON.stringify(before)}`), 8_000);
      const models = (await api("GET", "/api/models")).models;
      const alpha = models.find((m) => m.model_id === "test-alpha");
      check(`${theme} ${width}: chip Vision tersimpan, batas output tetap`, alpha?.capabilities.vision === (before !== "true") && alpha?.capabilities.max_output_tokens === 2048, JSON.stringify(alpha?.capabilities));
      await click(chip);
      await sleep(500);
      await shot(theme, width, "chip");

      // Role Chat: pilih model lain jadi yang pertama.
      await click(`${modal}.querySelector('[role=combobox][aria-label="Chat model"]')`);
      await sleep(300);
      await click(`[...document.querySelectorAll("[role=listbox] [role=option]")].find((o) => o.textContent.includes("test-beta"))`);
      await sleep(800);
      const roles = (await api("GET", "/api/roles")).roles;
      check(`${theme} ${width}: role Chat memilih test-beta di depan, test-alpha jadi cadangan`, roles.agent_step?.[0] === "test-beta" && roles.agent_step?.includes("test-alpha"), JSON.stringify(roles.agent_step));
      await shot(theme, width, "role");
      await api("PUT", "/api/roles/agent_step", { models: ["test-alpha"] });

      if (width === 1280 && theme === "light") {
        // Tambah provider lewat form.
        await click(byText("button", "Add provider"));
        await waitFor(() => ev(`!!${input("groq")}`), 5_000);
        await typeInto(input("groq"), "uji");
        await typeInto(input("Groq"), "Uji");
        await typeInto(input("https://api.groq.com/openai/v1"), "https://api.uji.test/v1");
        await typeInto(input("env:GROQ_API_KEY"), "env:UJI_KEY");
        await shot(theme, width, "tambah-provider");
        await click(byText("button", "Add provider", `${modal}.querySelector("form")`));
        const added = await waitFor(async () => (await api("GET", "/api/providers")).providers.find((p) => p.id === "uji"), 8_000);
        check("tambah provider lewat form tersimpan", !!added && added.api_key_ref === "env:UJI_KEY", JSON.stringify(added?.api_key_ref));
        // Ganti kunci lewat Edit.
        await sleep(600);
        await click(`${byText("span", "Uji")}.closest("li").querySelector("button")`);
        await waitFor(() => ev(`!!${input("env:GROQ_API_KEY")}`), 5_000);
        await typeInto(input("env:GROQ_API_KEY"), "env:UJI_KEY_BARU");
        await click(byText("button", "Save changes"));
        const changed = await waitFor(async () => (await api("GET", "/api/providers")).providers.find((p) => p.id === "uji" && p.api_key_ref === "env:UJI_KEY_BARU"), 8_000);
        check("ganti kunci lewat Edit tersimpan", !!changed);
        await sleep(500);
        await shot(theme, width, "ganti-kunci");
        await api("DELETE", "/api/providers/uji");
      }
    }
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
