/**
 * Irisan 38.8a/38.8b — Electron nyata: tiga rahasia rusak. Saat Works masih bisa menjawab hanya ada tanda di barisnya;
 * saat tidak bisa menjawab, satu banner di atas chat. Data terisolasi, tanpa kunci asli, `claude` disembunyikan dari PATH.
 * Tidak pernah menyimpan rahasia atau menekan "Start with a new key" (Credential Manager hanya dibaca).
 *
 * Penggunaan (bangun `apps/ui/dist` dulu):
 *   node apps/desktop/test/38-8-tanda-rahasia-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "tanda-rahasia"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-8-"));
const env = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost", DEMO_API_KEY: "demo-not-a-real-key" };
for (const name of Object.keys(env)) {
  if (/^(GEMINI|GOOGLE|GROQ|ANTHROPIC|TAVILY|BRAVE|TELEGRAM)_.*(KEY|TOKEN)$|^CLAUDE_CODE_OAUTH_TOKEN$|^ELECTRON_RUN_AS_NODE$/i.test(name)) delete env[name];
  if (/^path$/i.test(name)) env[name] = env[name].split(delimiter).filter((dir) => !["claude.exe", "claude.cmd", "claude.bat"].some((f) => existsSync(join(dir, f)))).join(delimiter);
}
const py = (body) =>
  execFileSync(python, ["-c", `import os, sys\nfrom pathlib import Path\nsys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})\nfrom store import db\nassert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()\n${body}`], { env, encoding: "utf8" });

// Tiga rahasia dengan ciphertext dari kunci lain, plus satu penyedia awan yang kuncinya dari env (tidak pernah dipanggil).
py(`
db.reset()
import provider_admin
from cryptography.fernet import Fernet
for pid, name, url, ref in (("demo", "Demo Cloud", "https://api.example.com/v1", "env:DEMO_API_KEY"), ("groq", "Groq", "https://api.groq.com/openai/v1", "secret:groq_api_key")):
    provider_admin.put_provider(pid, kind="openai_compat", name=name, base_url=url, api_key_ref=ref, enabled=True, daily_request_limit=None)
for name in ("groq_api_key", "tavily_api_key", "telegram_bot_token"):
    token = Fernet(Fernet.generate_key()).encrypt(b"x" * 40).decode()
    db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, '', ?, ?)", (name, token, db.now_iso(), db.now_iso()))
`);

const MARK = "Cannot be opened. Enter it again.";
let electron, page;
const report = { checks: {}, consoleErrors: [] };
let failed = 0;
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failed += 1;
  console.log(ok ? `  OK   ${name}` : `  FAIL ${name} — ${JSON.stringify(detail)}`);
};

const ev = (expr) => page.evaluate(expr);
async function waitFor(fn, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      // coba lagi
    }
    await sleep(150);
  }
  return null;
}
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(500);
};
const save = async (name) => {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 400 });
  await ev(`document.activeElement?.blur()`);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
const text = () => ev(`document.body.innerText`);
const count = (body, needle) => body.split(needle).length - 1;
const warningCards = () => ev(`[...document.querySelectorAll("[data-warning-card]")].map((e) => e.innerText.replace(/\\s+/g, " "))`);
const overflow = () => ev(`[...document.querySelectorAll("html, main, main *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => e.tagName + "." + e.className).slice(0, 5)`);
const background = () => ev(`getComputedStyle(document.body).backgroundColor`);
const api = () => ev(`fetch(window.works.apiBase + "/api/secrets", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json())`);
async function goto(hash, ready) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  const ok = await waitFor(() => ev(ready));
  await sleep(1200);
  return ok;
}
const hasText = (needle) => `document.body.innerText.includes(${JSON.stringify(needle)})`;

try {
  const port = await freePort();
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env: { ...env, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python }, stdio: "ignore" });
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await waitFor(() => ev(`!!window.works?.apiBase && !!window.works?.token`), 60_000);
  await size(1280, 800);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

  const status = await api();
  check("api: broken secrets, Works can still answer", status.master_key.state !== "ok" && status.can_answer === true && status.master_key.unreadable.length === 3, { state: status.master_key.state, can_answer: status.can_answer, unreadable: status.master_key.unreadable.map((u) => u.name) });
  report.masterKeyState = status.master_key.state;
  check("api: no secret values", !JSON.stringify(status).includes("demo-not-a-real-key"), null);

  const colors = {};
  for (const theme of ["dark", "light"]) {
    await setTheme(theme);
    await size(1280, 1500);
    check(`${theme}: models page shows marks`, await goto("#/settings?section=models", hasText(MARK)), null);
    const body = await text();
    check(`${theme}: models has two marks and no card`, count(body, MARK) === 2 && (await warningCards()).length === 0, { marks: count(body, MARK), cards: await warningCards() });
    await save(`${theme}-1280-settings-models`);
    colors[theme] = await background();
    check(`${theme}: remote shows Telegram mark`, await goto("#/settings?section=remote", `${hasText("Saved bot token")} && ${hasText(MARK)}`), null);
    check(`${theme}: remote has one mark and no card`, count(await text(), MARK) === 1 && (await warningCards()).length === 0, await warningCards());
    await size(1280, 800);
    await save(`${theme}-1280-settings-remote`);
    await goto("#/", `!!document.querySelector("textarea")`);
    await sleep(2000);
    check(`${theme}: chat has no banner while Works can answer`, (await warningCards()).length === 0, await warningCards());
    await save(`${theme}-1280-chat-can-answer`);
  }
  check("themes differ", colors.dark !== colors.light, colors);

  await setTheme("dark");
  for (const [width, height] of [[720, 800], [720, 600]]) {
    await size(width, height);
    for (const section of ["models", "remote"]) {
      await goto(`#/settings?section=${section}`, hasText(MARK));
      check(`${width}x${height} ${section}: no horizontal scroll`, (await overflow()).length === 0, await overflow());
    }
  }

  // Klik nyata: baris Groq membuka halaman penyedia; tandanya ada di baris kuncinya.
  await size(1280, 800);
  await goto("#/settings?section=models", hasText(MARK));
  await ev(`(() => { const row = [...document.querySelectorAll("button, [role=button]")].find((b) => b.innerText.includes("Groq") && b.innerText.includes(${JSON.stringify(MARK)})); row?.click(); })()`);
  check("provider page marks the key row", await waitFor(() => ev(`${hasText("Models from Groq")} && ${hasText(MARK)}`), 10_000), null);
  await sleep(800);
  await save("dark-1280-settings-groq");

  // Tidak ada yang bisa menjawab: matikan penyedia berkunci env.
  py(`db.execute("UPDATE providers SET enabled = 0 WHERE id = 'demo'")`);
  await ev(`window.__preReload = true`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(() => ev(`!window.__preReload && !!window.works?.token`), 30_000);
  for (const theme of ["dark", "light"]) {
    await setTheme(theme);
    await goto("#/", `document.querySelectorAll("[data-warning-card]").length > 0`);
    await sleep(1500);
    const cards = await warningCards();
    check(`${theme}: one secret banner, no setup banner`, cards.length === 1 && cards[0].includes("Review"), cards);
    await save(`${theme}-1280-chat-cannot-answer`);
  }
  await ev(`[...document.querySelectorAll("[data-warning-card] button")].find((b) => b.innerText.trim() === "Review")?.click()`);
  check("Review opens Models & keys", await waitFor(() => ev(`location.hash.includes("section=models")`), 10_000), await ev(`location.hash`));
} finally {
  if (electron) await killProcessTree(electron);
  writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
}
console.log(`console errors: ${report.consoleErrors.length}; failed checks: ${failed}; screenshots: ${outDir}`);
process.exit(failed ? 1 : 0);
