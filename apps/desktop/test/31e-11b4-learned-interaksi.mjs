/**
 * 31e.11b4: baris "Learned" muncul sendiri di chat yang terbuka, Electron nyata, model palsu, data SEMENTARA. Belajar per sesi asli dipicu dengan
 * membuka chat lain lewat API (active-path). Potret terang+gelap 1280 dan 720. Butuh `npm run build -w @works/ui`.
 *   node test/31e-11b4-learned-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "31e-11b4-learned");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));

const add = (content) => ({ content, kind: "preference", operation: "add", target: null });
const fake = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    const prompt = JSON.stringify(body.messages ?? []);
    const memories = prompt.includes("Actually, keep my exam")
      ? [add("Keep exam week answers short."), add("Use metric units during exam week.")]
      : prompt.includes("Actually, I prefer metric")
        ? [add("I prefer metric units in all lab reports.")]
        : prompt.includes("Actually, I now use pnpm")
          ? [{ content: "I now use pnpm, not npm, for every new project.", kind: "preference", operation: "update", target: /(m\d+): I use npm/.exec(prompt)?.[1] ?? null }]
          : [];
    const content = JSON.stringify({ memories, skill: null });
    const usage = { prompt_tokens: 5, completion_tokens: 5 };
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage }));
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: "stop" }], usage })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));

const dataDir = mkdtempSync(join(tmpdir(), "works-31e-11b4-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost", WORKS_PYTHON: python, WORKS_DEBUG_PORT: String(port) };
delete env.ELECTRON_RUN_AS_NODE;
execFileSync(python, ["-I", join(here, "31e-11b4-learned-seed.py"), dataDir, `http://127.0.0.1:${fake.address().port}/v1`], { env, stdio: "pipe" });
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (name, ok) => {
  report[name] = Boolean(ok);
  if (!ok) failures.push(name);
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
    await sleep(200);
  }
  return null;
}
const rows = () => ev(`[...document.querySelectorAll("[data-learning-row]")].map((el) => el.textContent.trim())`);
const button = (text) => `[...document.querySelectorAll("button, a")].find((el) => el.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const scroller = `(() => { let el = document.querySelector("[data-learning-rows], article, [data-message-id]") ?? document.querySelector("main"); const all = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight - e.clientHeight > 100 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.innerText.includes("Explain step")); return all.sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; })()`;
const openChat = async (title) => {
  await ev(`${button(title)}.click()`);
  await waitFor(() => ev(`document.body.innerText.includes(${JSON.stringify(title)})`));
  await sleep(1500);
};
async function shots(name) {
  for (const width of [1280, 720]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    for (const theme of ["light", "dark"]) {
      await ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}`);
      await sleep(700);
      await ev(`(() => { const s = ${scroller}; if (s) s.scrollTop = s.scrollHeight; })()`);
      await sleep(400);
      check(`${name} ${theme}-${width} tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
      writeFileSync(join(outDir, `${name}-${theme}-${width}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    }
  }
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`document.documentElement.dataset.theme = "light"`);
}
// Pemicu asli belajar per sesi: chat lain dibuka = chat yang ditinggalkan ditinjau.
const flushOthers = () =>
  ev(`(async () => { const h = { Authorization: "Bearer " + window.works.token }; const list = await (await fetch(window.works.apiBase + "/api/conversations", { headers: h })).json(); const other = (list.conversations ?? list).find((c) => c.title === "Lab report units"); return (await fetch(window.works.apiBase + "/api/conversations/" + other.id + "/active-path", { headers: h })).status; })()`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!(${button("Set up the new project")})`), 90000);

  // Updated: chat terbuka, pengguna sedang membaca di atas, lalu belajar selesai.
  await openChat("Set up the new project");
  check("belum ada baris sebelum belajar", (await rows()).length === 0);
  await ev(`window.__tanda = 1`);
  await ev(`${scroller}.scrollTop = 0`);
  await sleep(800);
  execFileSync(python, ["-I", join(here, "31e-11b4-learned-seed.py"), dataDir, "--late"], { env, stdio: "pipe" });
  check("antrean belum memunculkan baris", (await rows()).length === 0);
  await flushOthers(); // dibuka "Lab report units" lewat API: meninjau chat ini selagi terbuka
  check("baris muncul tanpa muat ulang", await waitFor(async () => (await rows()).length === 1));
  check("teks Updated", (await rows())[0]?.startsWith("Updated: I now use pnpm, not npm, for every new project."));
  check("gulungan tidak pindah", (await ev(`${scroller}.scrollTop`)) === 0);
  check("halaman tidak dimuat ulang", await ev(`window.__tanda === 1`));
  check("tanpa toast", await ev(`!document.querySelector("[data-sonner-toast]")`));
  await shots("updated");

  await ev(`${button("Undo")}.click()`);
  check("After Undo", await waitFor(async () => (await rows())[0] === "Restored: I use npm for every project."));
  await sleep(6000); // dua putaran polling
  check("Restored bertahan melewati polling", (await rows())[0] === "Restored: I use npm for every project.");
  await shots("after-undo");

  // Chat lain tidak menerima baris chat ini.
  await openChat("Lab report units");
  check("Remembered", await waitFor(async () => (await rows())[0]?.startsWith("Remembered: I prefer metric units")));
  check("satu baris, bukan milik chat lain", (await rows()).length === 1);
  await shots("remembered");
  await openChat("Plan the exam week");
  check("Several", await waitFor(async () => (await rows())[0] === "Learned 2 thingsReview"));
  await shots("several");

  await ev(`window.__lama = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__lama && !!(${button("Set up the new project")})`), 60000);
  await openChat("Lab report units");
  await sleep(6000);
  check("muat ulang tidak dobel", (await rows()).length === 1);

  // Undo diingat server: sesudah muat ulang tetap Restored, tanpa tombol Undo.
  await openChat("Set up the new project");
  await sleep(6000);
  check("Restored sesudah muat ulang", (await rows())[0] === "Restored: I use npm for every project.");
  check("tanpa tombol Undo sesudah muat ulang", await ev(`!document.querySelector("[data-learning-rows] button")`));
  await shots("after-reload");
} catch (error) {
  failures.push(`galat: ${error.message}`);
  if (page) writeFileSync(join(outDir, "galat.png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify({ report, failures }, null, 2));
  console.log(JSON.stringify({ report, failures }, null, 2));
  try { electron.kill(); } catch { /* sudah mati */ }
  fake.close();
  process.exitCode = failures.length ? 1 : 0;
  setTimeout(() => process.exit(), 3000).unref(); // soket CDP bisa menahan proses
}
