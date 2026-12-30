/**
 * Uji 38.3 di Electron nyata lewat CDP: bagian "Popular MCPs" di Catalog, terang dan gelap, 1920/1280/720.
 * Pemasang TIRUAN: pasang dan cek OSV dijawab di halaman (fetch dibungkus), tidak ada paket yang dipasang. Data SEMENTARA.
 *
 *   node test/38-3-popular-mcp-interaksi.mjs   (butuh `npm run build -w @works/ui` dan Python backend)
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: mkdtempSync(join(tmpdir(), "popular-mcp-")), WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

// GitHub = terpasang, Git = menunggu tinjauan, Context7 = cek menggantung, Fetch = gagal, sisanya belum terpasang.
const FAKE = `(() => {
  const real = window.fetch.bind(window);
  const json = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  window.__calls = [];
  window.fetch = async (input, init) => {
    const url = String(input?.url ?? input);
    const method = init?.method ?? input?.method ?? "GET";
    const install = url.match(/\\/api\\/catalog\\/recommended\\/([^/]+)\\/install/);
    if (install) {
      window.__calls.push("install " + install[1]);
      return install[1] === "ref-fetch" ? json({ detail: "The catalog source did not respond." }, 502) : json({ queued: [{ id: "fake-" + install[1] }] });
    }
    if (/\\/api\\/mcp\\/servers\\/[^/]+\\/advisory/.test(url)) { window.__calls.push("advisory"); return new Promise(() => {}); }
    if (/\\/approve/.test(url)) { window.__calls.push("approve"); return json({ detail: "blocked in test" }, 500); }
    const response = await real(input, init);
    if (method === "GET" && /\\/api\\/catalog\\/recommended(\\?|$)/.test(url)) {
      const body = await response.clone().json();
      for (const item of body.items ?? []) {
        if (item.id === "github") item.state = "approved";
        if (item.id === "ref-git") Object.assign(item, { state: "queued", catalog_id: "fake-ref-git" });
      }
      return json(body);
    }
    return response;
  };
})()`;

const outDir = join(repoRoot, "docs", "design", "screenshots", "fase-38-3-popular-mcp");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
async function waitFor(fn, timeout = 30_000) {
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
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const SECTION = `document.querySelector('section[aria-label="Popular MCPs"]')`;
async function click(label) {
  const rect = await ev(`(() => { const el = document.querySelector('[aria-label="${label}"]'); if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const cardText = (name) => ev(`${SECTION}?.querySelector('article[aria-label="${name}"]')?.innerText ?? ""`);

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await size(1280, 800);
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: FAKE });

  const backgrounds = [];
  for (const theme of ["light", "dark"]) {
    console.log(`\n== ${theme} ==`);
    await size(1280, 800);
    await ev(`(localStorage.setItem("works.theme", "${theme}"), window.works.desktop.setTheme("${theme}"))`);
    await ev(`location.hash = "#/skills-tools/catalog"`);
    await page.send("Page.reload");
    check(`tema ${theme} aktif`, Boolean(await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}"`), 10_000)));
    check("lima kartu", Boolean(await waitFor(() => ev(`${SECTION}?.querySelectorAll("article").length === 5`))));
    backgrounds.push(await ev(`getComputedStyle(document.body).backgroundColor`));
    check("terpasang", /Installed/.test(await cardText("GitHub")));
    check("menunggu tinjauan", /Review/.test(await cardText("Git")));
    check("belum terpasang", /Set up/.test(await cardText("Context7")));
    await sleep(300);
    await shot(`${theme}-1280-awal`);
    await click("Set up Context7");
    check("cek berjalan", Boolean(await waitFor(async () => /Checking/.test(await cardText("Context7")))));
    await click("Set up Fetch");
    check("gagal + Try again", Boolean(await waitFor(async () => /Try again/.test(await cardText("Fetch")))));
    check("tidak ada panggilan approve", !(await ev(`window.__calls.includes("approve")`)), await ev(`window.__calls.join(", ")`));
    for (const [width, height, columns] of [[1920, 1080, 3], [1280, 800, 3], [720, 800, 1], [720, 600, 1]]) {
      await size(width, height);
      await ev(`${SECTION}.scrollIntoView({ block: "start" })`);
      await sleep(400);
      const actual = await ev(`getComputedStyle(${SECTION}.querySelector("ul")).gridTemplateColumns.split(" ").length`);
      check(`${width}x${height}: ${columns} kolom`, actual === columns, String(actual));
      const overflow = await ev(`Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("main, ${"section[aria-label=\\'Popular MCPs\\']"}")].map((e) => e.scrollWidth - e.clientWidth))`);
      check(`${width}x${height}: tanpa gulir mendatar`, overflow <= 0, String(overflow));
      await shot(`${theme}-${width}x${height}`);
    }
    await size(1280, 800);
    await click("Search the catalog");
    await page.send("Input.insertText", { text: "git" });
    check("cari menyembunyikan bagian", Boolean(await waitFor(() => ev(`!${SECTION}`))));
  }
  check("latar terang dan gelap berbeda", backgrounds[0] !== backgrounds[1], backgrounds.join(" / "));
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} lulus`);
process.exit(failed ? 1 : 0);
