/**
 * T6: pemilih nilai menjadi menu. Electron nyata, terang+gelap, 1280 dan 720 px; menu tertutup dan terbuka,
 * pilih lewat papan ketik dan mouse, nilai bertahan setelah muat ulang. Data SEMENTARA, port debug acak.
 *   node test/t6-menu-nilai-interaksi.mjs <direktori-keluaran>   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(here, "out", "t6"));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-t6-"));

const MODEL = {
  variables: [
    { id: "p", symbol: "P", label: "P", value: 10000000, unit: null, units: [] },
    { id: "r", symbol: "r", label: "r", value: 0.06, unit: null, units: [] },
    { id: "a", symbol: "A", label: "A", value: null, unit: null, units: [] },
  ],
  equations: [{ id: "e1", target: "a", expr: "p * (1 + r)", latex: "@{a} = @{p}(1 + @{r})" }],
};
const seed = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
def conv(title, content, artifacts=None, **extra):
    cid = db.insert("conversations", {"title": title, **extra})["id"]
    u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": title})
    a = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": content, "parent_id": u["id"], **({"artifacts": artifacts} if artifacts else {})})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], cid))
    return cid, u["id"]
out = {}
out["calc"] = conv("Compound interest", "Compound interest:\\n\\n\`\`\`calc\\n" + os.environ["SEED_MODEL"] + "\\n\`\`\`\\n\\n[[calc:e1]]")[0]
cid = db.insert("conversations", {"title": "Report"})["id"]
fdir = db.files_dir() / "ai-generated" / cid
fdir.mkdir(parents=True, exist_ok=True)
(fdir / "README.md").write_text("# Calculator\\n\\nRun \`python calc.py\` to start.", encoding="utf-8")
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Summarize"})
a = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "See the file.", "parent_id": u["id"], "artifacts": [{"type": "file", "name": "README.md", "storage_path": f"ai-generated/{cid}/README.md", "mime_type": "text/markdown", "size": 50}]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], cid))
out["file"] = cid
op = {"id": "op-create", "kind": "create", "resource": "personal_reminder", "summary": "Buy a birthday gift for Rina", "payload": {"title": "Buy a birthday gift for Rina", "category": "pekerjaan", "due_at": "2027-11-19T10:00:00"}}
out["action"] = conv("Reminders", "Here is the change.", [{"type": "action", "operations": [op]}])[0]
cid, uid = conv("Two versions", "First answer: keep it short.")
db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Second answer: a longer explanation with more detail.", "parent_id": uid})
out["branch"] = cid
conv("From Telegram", "Hi.", origin_channel="telegram")
print(json.dumps(out))
`;
const ids = JSON.parse(
  execFileSync(python, ["-c", seed], { env: { ...process.env, WORKS_DATA_DIR: dataDir, SEED_MODEL: JSON.stringify(MODEL), NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop(),
);

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = { consoleErrors: [], shots: {}, info: [] };
const failures = [];
const check = (name, ok, detail) => {
  console.log(`  ${ok ? "OK  " : "FAIL"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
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
const has = (expr) => waitFor(() => ev(`!!(${expr})`), 15000);
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
async function click(expr) {
  const c = await waitFor(() => ev(`(() => { const el = ${expr}; if (!el || el.disabled) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`), 10000);
  if (!c) throw new Error(`tidak ditemukan: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  await sleep(350);
}
const KEY = { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38 };
async function press(key) {
  const base = { key, code: key, windowsVirtualKeyCode: KEY[key], ...(key === "Enter" ? { text: "\r" } : {}) };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(300);
}
const viewport = async (width) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
};
async function open(hash, ready) {
  await ev(`location.hash = ${JSON.stringify(hash)}; window.__old = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && document.readyState === "complete"`));
  if (!(await has(ready))) throw new Error(`halaman tidak siap: ${hash}`);
  await sleep(700);
}
const combo = (label) => q(`[role="combobox"][aria-label="${label}"]`);
const value = (label) => ev(`${combo(label)}?.textContent.trim()`);

/** Potongan untuk lembar gambar: kartu/dialog pembungkus elemen, digabung dengan menu yang terbuka. */
async function shot(name, anchor) {
  await sleep(300);
  const rect = await ev(`(() => {
    const el = ${anchor};
    if (!el) return null;
    const box = el.closest('.pane-card, [role=dialog], [data-chat-block]') ?? el.parentElement.parentElement;
    const rs = [box, document.querySelector('[role=listbox]')?.parentElement?.parentElement].filter(Boolean).map((e) => e.getBoundingClientRect());
    const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 12), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 12);
    return { x, y, w: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 12) - x, h: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 12) - y };
  })()`);
  check(`${name}: tanpa gulir datar`, await ev(`document.documentElement.scrollWidth <= innerWidth + 1`));
  report.shots[name] = rect;
  writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
}

/** Gambar tertutup, buka menu, periksa potongan, gambar terbuka, tutup. */
async function pair(name, label) {
  if (!(await has(combo(label)))) throw new Error(`menu tidak ada: ${label}`);
  await ev(`${combo(label)}.scrollIntoView({ block: "center" })`);
  await shot(`${name}-tutup`, combo(label));
  await click(combo(label));
  await has(q("[role=listbox]"));
  const m = await ev(`(() => {
    const list = document.querySelector('[role=listbox]');
    const r = list.parentElement.parentElement.getBoundingClientRect();
    const cut = [...list.querySelectorAll('[role=option] span')].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent);
    const t = ${combo(label)};
    const card = t.closest('.pane-card');
    return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, cut, triggerCut: t.firstElementChild.scrollWidth > t.firstElementChild.clientWidth + 1, right: card ? Math.round(card.getBoundingClientRect().right - t.getBoundingClientRect().right) : null };
  })()`);
  check(`${name}: menu utuh`, m.inside, m);
  check(`${name}: label utuh`, !m.cut.length && !m.triggerCut, m);
  if (m.right !== null) report.info.push(`${name}: jarak kanan pemicu ke tepi kartu ${m.right}`);
  await shot(`${name}-buka`, combo(label));
  await press("Escape");
}

/** Pilih opsi lain lewat papan ketik atau mouse; kembalikan label yang dipilih. */
async function pick(label, via) {
  const before = await value(label);
  if (via === "keyboard") {
    await ev(`${combo(label)}.focus()`);
    await press("Enter");
    await has(q("[role=listbox]"));
    const last = await ev(`(() => { const o = [...document.querySelectorAll('[role=option]')]; return o.at(-1).getAttribute('aria-selected') === 'true'; })()`);
    await press(last ? "ArrowUp" : "ArrowDown");
    await press("Enter");
  } else {
    await click(combo(label));
    await has(q("[role=listbox]"));
    await click(`[...document.querySelectorAll('[role=option]')].find((o) => o.getAttribute('aria-selected') !== 'true' && o.getAttribute('aria-disabled') !== 'true')`);
  }
  await sleep(600);
  const after = await value(label);
  check(`pilih ${label} lewat ${via}: ${before} → ${after}`, Boolean(after) && after !== before, { before, after });
  return after;
}

const settings = (section) => `#/settings?section=${section}`;
const PLACES = [
  ["appearance", settings("appearance"), "Theme"],
  ["appearance-ukuran", settings("appearance"), "Card size"],
  ["chat", settings("chat"), "Tool activity"],
  ["approvals", settings("approvals"), "Rule action"],
  ["browser", settings("browser"), "Open links in"],
  ["external-agents", settings("external-agents"), "Coding rules"],
  ["usage", settings("usage"), "Period"],
  ["access", settings("access"), "Filter servers by status"],
];
const MCP = { servers: ["filesystem", "github", "sentry"].map((id) => ({ id, transport: "http", command: null, args: [], cwd: null, url: "https://example.test/mcp", env_refs: {}, trust: "ask", status: id === "sentry" ? "pending" : "approved", auth: "none", oauth: null, reapproval: 0, runtime: id === "sentry" ? null : { connected: true, tools: [] } })) };

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => { const real = window.fetch.bind(window); window.fetch = (input, init) => { const url = typeof input === "string" ? input : input.url; if (url.includes("/api/mcp/servers") && (!init?.method || init.method === "GET")) return Promise.resolve(new Response(${JSON.stringify(JSON.stringify(MCP))}, { headers: { "Content-Type": "application/json" } })); return real(input, init); }; })()`,
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum")`);
  console.log("app siap");
  const api = (path, body) => ev(`(async () => (await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: "PUT", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(JSON.stringify(body))} })).status)()`);
  if (!(await waitFor(async () => (await api("/api/providers/groq", { kind: "openai_compat", name: "Groq", base_url: "https://api.groq.com/openai/v1", api_key_ref: "env:PATH", extra_key_refs: [], key_strategy: "round_robin", enabled: true, daily_request_limit: null })) < 300, 120_000))) throw new Error("backend tidak siap");
  if (!(await waitFor(async () => (await api("/api/models/llama-3.3-70b-versatile", { provider_id: "groq", remote_name: "llama-3.3-70b-versatile", capabilities: {}, input_usd_per_mtok: 0.59, output_usd_per_mtok: 0.79 })) < 300, 120_000))) throw new Error("backend tidak siap");

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      console.log(`\n== ${tag}`);
      await viewport(width);
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);
      const step = async (name, fn) => {
        try {
          await fn();
        } catch (error) {
          check(`${name}-${tag}`, false, String(error));
        }
        await press("Escape");
      };

      for (const [name, hash, label] of PLACES)
        await step(name, async () => {
          if (name === "approvals") {
            await open(hash, byText("button", "Add rule"));
            await click(byText("button", "Add rule"));
          } else await open(hash, combo(label));
          await pair(`${name}-${tag}`, label);
        });
      await step("models", async () => {
        const row = `[...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes("llama-3.3"))`;
        await open(`${settings("models")}&provider=groq`, row);
        await click(row);
        await pair(`models-${tag}`, "Price source");
      });
      await step("artifact", async () => {
        await open(`#/chat?c=${ids.action}`, byText('[data-chat-block="action"] button', "Edit"));
        await click(byText('[data-chat-block="action"] button', "Edit"));
        await pair(`artifact-${tag}`, "Category");
      });
      await step("compare", async () => {
        await open(`#/chat?c=${ids.branch}`, byText("button", "Compare versions"));
        await click(byText("button", "Compare versions"));
        await has(q('[role=dialog] section[aria-label="Right version"]'));
        const shown = await ev(`[...document.querySelectorAll('[role=dialog] section')].filter((s) => s.getBoundingClientRect().height).length`);
        check(`compare-${tag}: dua versi tampil, tanpa tab`, shown === 2 && (await ev(`!document.querySelector('[role=dialog] [role=tab]')`)), shown);
        await shot(`compare-${tag}-tutup`, q('[role=dialog] section[aria-label="Left version"]'));
        if (width === 720) {
          // Di bawah 640 px kedua versi bersusun.
          await viewport(600);
          const top = await ev(`[...document.querySelectorAll('[role=dialog] section')].map((s) => Math.round(s.getBoundingClientRect().top))`);
          check(`compare-${theme}-600: bersusun`, top[1] > top[0], top);
          await shot(`compare-${theme}-600-tutup`, q('[role=dialog] section[aria-label="Left version"]'));
          await viewport(width);
        }
      });
      await step("markdown", async () => {
        const preview = `document.querySelector('[data-file-result] button:last-of-type')`;
        await open(`#/chat?c=${ids.file}`, preview);
        await click(preview);
        await pair(`markdown-${tag}`, "Markdown view");
      });
      await step("kalkulator", async () => {
        await open(`#/chat?c=${ids.calc}`, byText("button", "Compare scenarios"));
        await click(byText("button", "Compare scenarios"));
        await pair(`kalkulator-${tag}`, "Scenarios");
      });
      await step("gaya", async () => {
        await open(`#/chat?c=${ids.calc}`, q("[data-style-chip]"));
        await click(q("[data-style-chip]"));
        await has(combo("Answer style"));
        await shot(`gaya-${tag}-tutup`, combo("Answer style"));
        await click(combo("Answer style"));
        await shot(`gaya-${tag}-buka`, combo("Answer style"));
        await press("Escape");
      });
      if (width === 1280)
        await step("kanal", async () => {
          const bar = q('[role=radiogroup][aria-label="Filter by channel"]');
          await open("#/chat", bar);
          const rect = await ev(`(() => { const r = ${bar}.getBoundingClientRect(); return { x: Math.max(0, r.left - 12), y: Math.max(0, r.top - 40), w: r.width + 24, h: r.height + 120 }; })()`);
          report.shots[`kanal-${tag}-tutup`] = rect;
          writeFileSync(join(outDir, `kanal-${tag}-tutup.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
        });
    }
  }

  console.log("\n== pilih dan simpan");
  await viewport(1280);
  for (const [hash, label, via] of [
    [settings("appearance"), "Card size", "keyboard"],
    [settings("appearance"), "Motion", "mouse"],
    [settings("chat"), "Tool activity", "keyboard"],
    [settings("chat"), "Answer length", "mouse"],
    [settings("browser"), "Open links in", "mouse"],
    [settings("external-agents"), "Coding rules", "keyboard"],
  ]) {
    try {
      await open(hash, combo(label));
      const chosen = await pick(label, via);
      await open(hash, combo(label));
      const kept = await waitFor(async () => (await value(label)) === chosen, 8000);
      check(`${label}: tersimpan setelah muat ulang`, Boolean(kept), { chosen, now: await value(label) });
    } catch (error) {
      check(`pilih ${label}`, false, String(error));
      await press("Escape");
    }
  }
  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("skrip jalan tanpa galat", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch { /* sudah tutup */ }
  killProcessTree(electron);
  await sleep(1000);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ }
  console.log(`\nfailed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
