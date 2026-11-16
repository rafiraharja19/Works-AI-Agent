/**
 * Uji interaksi 6.6 (kartu Subagents di rail) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: subagen berjalan (kartu, langkah, log),
 * log bertambah, tombol stop memanggil API, subagen selesai pindah ke grup "N finished", klik baris Finished menyorot dan membuka kartu, dan klik anak baris "Started N subagents" di chat menyorot kartu yang sama (stream tiruan).
 * Data seed SEMENTARA (WORKS_DATA_DIR). Run "berjalan" disisipkan setelah backend menyala (start backend menandai run berjalan sebagai batal).
 * Catatan: run seed tidak punya thread nyata, jadi stop menerima 409 dari backend; yang diuji di sini adalah panggilan POST-nya.
 *
 *   node test/p6-6-subagen-interaksi.mjs   (butuh `npm run build` di apps/ui; P66_OUT = folder screenshot)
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
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");

const dataDir = mkdtempSync(join(tmpdir(), "works-p66-"));
execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
const dbEnv = { ...process.env, WORKS_DATA_DIR: dataDir };
execFileSync(python, ["-I", seedScript, "--data-dir", dataDir, "--demo"], { stdio: "pipe", env: dbEnv });
const agentPy = (code) => execFileSync(python, ["-I", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})\n${code}`], { encoding: "utf8", env: dbEnv }).trim().split("\n").pop();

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
const outDir = process.env.P66_OUT ?? join(here, "out", "shots");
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
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.send("Page.bringToFront").catch(() => {});
      writeFileSync(join(outDir, `p6-6-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await sleep(1000);
    }
  }
};
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + Math.min(12, r.width / 2), y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

const RAIL = `document.querySelector("[data-session-rail]")`;
const CARDS = `[...${RAIL}.querySelectorAll("[data-subagent-card]")]`;
const GROUP = `${RAIL}.querySelector("[data-subagent-group]")`;

async function openDemo() {
  const id = agentPy(`from store import db\nprint(db.rows("SELECT id FROM conversations WHERE title LIKE '%Subagen selesai%'")[0]["id"])`);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
}

async function suite(theme, width, first) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  agentPy(`import os; sys.argv = ["x", "--data-dir", ${JSON.stringify(dataDir)}]\nsys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent", "scripts", "manual"))})\nimport seed_ui_audit as s\nprint(s.seed_demo_running(__import__("pathlib").Path(${JSON.stringify(dataDir)})))`);
  await openDemo();
  await waitFor(() => ev(`${CARDS}.length >= 1`));
  await sleep(600);
  const info = await ev(`(() => { const c = ${CARDS}[0]; const head = c.querySelector("button"); const av = head.firstElementChild.getBoundingClientRect(); const stop = c.querySelector('button[aria-label^="Stop"]'); const log = c.querySelector("[data-subagent-log]"); return { n: ${CARDS}.length, status: c.dataset.status, head: head.getBoundingClientRect().height, av: av.width + "x" + av.height, stop: stop ? stop.getBoundingClientRect().width + "x" + stop.getBoundingClientRect().height : null, step: c.querySelector("[data-subagent-steps]")?.textContent, logLines: log.children.length, logMax: getComputedStyle(log).maxHeight, logBorder: getComputedStyle(log).borderLeftWidth, name: c.getAttribute("aria-label") }; })()`);
  console.log("  ukuran:", JSON.stringify(info));
  check("kartu berjalan (+ kartu waiting Penulis dari seed), header >= 40px, avatar 22x22, stop 22x22", info.n === 2 && info.status === "running" && info.head >= 40 && info.av === "22x22" && info.stop === "22x22", JSON.stringify(info));
  check("langkah 'Step N of M' dan log mono maks 150px garis kiri (1.5px dirender mengikuti piksel perangkat)", /^Step 1 of \d+$/.test(info.step ?? "") && info.logMax === "150px" && parseFloat(info.logBorder) >= 0.75 && info.logLines === 1, `${info.step} ${info.logMax} ${info.logBorder}`);
  check("grup Finished berisi run selesai bawaan seed", (await ev(`${GROUP}?.textContent`))?.includes("1 finished") === true, await ev(`${GROUP}?.textContent`));
  await shot(`${tag}-running`);

  {
    agentPy(`from store import db, subagents as s\nr = db.rows("SELECT id FROM subagent_runs WHERE status = 'running'")[0]["id"]\ns.add_event(r, {"id": "s2", "name": "read", "kind": "read", "summary": "Read changelog page", "status": "ok"})\ns.add_event(r, {"id": "s3", "name": "bash", "kind": "shell", "summary": "Extract release notes", "status": "running"})`);
    check("log bertambah tanpa muat ulang (polling)", !!(await waitFor(() => ev(`${CARDS}[0].querySelector("[data-subagent-log]").children.length === 3`), 8000)), String(await ev(`${CARDS}[0].querySelector("[data-subagent-log]").children.length`)));
    await shot(`${tag}-log-bertambah`);
    await ev(`(() => { window.__stopCalls = []; const f = window.fetch; window.fetch = (u, i) => { if (String(u).includes("/stop")) window.__stopCalls.push(String(u)); return f(u, i); }; })()`);
    await click(`${CARDS}[0].querySelector('button[aria-label^="Stop"]')`);
    check("tombol stop memanggil POST /api/subagents/runs/{id}/stop", !!(await waitFor(() => ev(`window.__stopCalls.length === 1 && window.__stopCalls[0].includes("/api/subagents/runs/")`), 4000)), String(await ev(`window.__stopCalls`)));
    agentPy(`from store import db, subagents as s\nr = db.rows("SELECT id FROM subagent_runs WHERE status = 'running'")[0]["id"]\ns.finish_run(r, "completed", "ok", tokens=900)`);
    check("selesai: kartu berjalan hilang (kartu waiting tetap), grup jadi '2 finished'", !!(await waitFor(() => ev(`${CARDS}.length === 1 && ${GROUP}?.textContent.includes("2 finished")`), 8000)), String(await ev(`${GROUP}?.textContent`)));
  }
  await click(`${GROUP}.querySelector("button")`);
  await sleep(300);
  check("grup terbuka: baris per run dengan status dan durasi", (await ev(`${GROUP}.querySelectorAll("[data-subagent-finished]").length`)) === 2);
  await shot(`${tag}-finished`);
  await click(`${GROUP}.querySelector("[data-subagent-finished]")`);
  await sleep(250);
  check("klik baris Finished: kartu muncul lagi dan tersorot (border accent)", await ev(`${CARDS}.length === 2 && ${CARDS}.some((c) => c.hasAttribute("data-active")) && getComputedStyle(${CARDS}.find((c) => c.hasAttribute("data-active"))).borderTopColor !== getComputedStyle(${GROUP}).borderTopColor`));
  await shot(`${tag}-sorot`);
  check("sorotan hilang sendiri (~1,2 dtk)", !!(await waitFor(() => ev(`!${CARDS}[0].hasAttribute("data-active")`), 3000)));
  await shot(`${tag}-selesai`);

  // chat -> rail: baris "Started N subagents" dari stream tiruan, run id = run nyata di DB
  const ids = agentPy(`from store import db
print(",".join(r["id"] for r in db.rows("SELECT id FROM subagent_runs ORDER BY created_at LIMIT 2")))`).split(",");
  await openDemo();
  await ev(`(() => {
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent.push(1);
      const enc = new TextEncoder();
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => controller.close();
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-p66" } }));
    };
  })()`);
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`));
  await click(`document.querySelector("[data-composer-input]")`);
  await page.send("Input.insertText", { text: "uji delegasi" });
  for (let attempt = 0; attempt < 5 && !(await ev(`window.__sent.length >= 1`)); attempt++) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: String.fromCharCode(13) });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await waitFor(() => ev(`window.__sent.length >= 1`), 4000);
  }
  await waitFor(() => ev(`typeof window.__push === "function"`));
  for (const [index, id] of ids.entries()) await ev(`window.__push(${JSON.stringify({ type: "subagent_activity", run_id: id, profile: index ? "Peneliti B" : "Peneliti", status: "completed", tokens: 900 })})`);
  await waitFor(() => ev(`!!document.querySelector("[data-activity-subagents] button")`), 8000);
  if (!(await waitFor(() => ev(`document.querySelectorAll("[data-activity-subagents] [data-subagent-row]").length`), 3000))) await click(`document.querySelector("[data-activity-subagents] button")`); // semua selesai -> bagian tertutup
  const rows = `[...document.querySelectorAll("[data-activity-subagents] [data-subagent-row] button")]`;
  check("chat: 'Started 2 subagents' dengan 2 anak baris", !!(await waitFor(() => ev(`/Started 2 subagents/.test(document.querySelector("[data-activity-subagents]")?.innerText ?? "") && ${rows}.length === 2`), 8000)), String(await ev(`document.querySelector("[data-activity-subagents]")?.innerText`)));
  await shot(`${tag}-chat-subagen`);
  await click(`${rows}[1]`);
  check("klik anak baris di chat: kartu subagen di rail muncul dan tersorot", !!(await waitFor(() => ev(`${CARDS}.some((c) => c.dataset.subagentCard === ${JSON.stringify(ids[1])} && c.hasAttribute("data-active"))`), 3000)), String(await ev(`${CARDS}.map((c) => c.dataset.subagentCard + (c.hasAttribute("data-active") ? "*" : "")).join()`)));
  check("awal kartu tersorot terlihat di viewport", await ev(`(() => { const c = ${CARDS}.find((x) => x.dataset.subagentCard === ${JSON.stringify(ids[1])}); const r = c?.getBoundingClientRect(); return !!r && r.top >= 0 && r.top < window.innerHeight - 40; })()`));
  await shot(`${tag}-chat-sorot`);
  check("sorotan dari chat hilang sendiri", !!(await waitFor(() => ev(`${CARDS}.every((c) => !c.hasAttribute("data-active"))`), 3000)));
  await ev(`window.__close()`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  let first = true;
  for (const theme of (process.env.P66_THEMES ?? "light,dark").split(",")) for (const width of [1280, 1712]) {
    await suite(theme, width, first);
    first = false;
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
