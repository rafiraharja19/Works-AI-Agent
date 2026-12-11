/**
 * Fase 32.3: tangkapan layar kartu Notifications (4 keadaan) di halaman remote, terang + gelap, 720/1280/1920.
 * Menyajikan apps/ui/dist lewat server HTTP kecil (API dipalsukan) dan membuka Electron tanpa preload Works, supaya UI memakai mode remote.
 * Jalankan: node apps/desktop/test/32-3-pwa-card-interaksi.mjs  (USET_OUT = folder keluaran)
 */
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const dist = join(desktopDir, "..", "ui", "dist");
const outDir = process.env.USET_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (path.startsWith("/api/")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(path === "/api/remote/push-public-key" ? '{"public_key":"AAAA"}' : "{}");
    return;
  }
  let file = join(dist, path === "/" ? "index.html" : path);
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) file = join(dist, "index.html");
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const debugPort = await freePort();
const env = { ...process.env, PWA_URL: `${base}/#/settings`, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [`--remote-debugging-port=${debugPort}`, join(here, "fixtures", "pwa-card-main.cjs")], { env, stdio: "ignore" });
let page;
try {
  await waitForPage(debugPort, { urlIncludes: base });
  page = await connectPage(debugPort, { urlIncludes: base });
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  const STATES = { off: "Turn on", on: "Turn off", blocked: "Check again", install: "Add Works to your Home Screen" };
  for (const theme of ["light", "dark"]) {
    for (const state of ["off", "on", "blocked", "install"]) {
      await page.evaluate(`localStorage.setItem("pwa-test-state", "${state}")`);
      await page.send("Page.navigate", { url: `${base}/#/settings` });
      await page.send("Page.reload");
      await sleep(1500);
      await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), document.documentElement.dataset.theme = ${JSON.stringify(theme)})`);
      for (const width of [720, 1280, 1920]) {
        await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
        await sleep(400);
        const text = await page.evaluate("document.body.innerText");
        const wanted = { off: "Turn on", on: "Turn off", blocked: "Check again", install: "Home Screen" }[state];
        check(`${theme} ${state} ${width}: kartu tampil`, text.includes("Notifications") && text.includes(wanted), wanted);
        const overflow = await page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth");
        check(`${theme} ${state} ${width}: tanpa scroll horizontal`, overflow === false);
        const shot = await page.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(outDir, `${theme}-kartu-${state}-${width}.png`), Buffer.from(shot.data, "base64"));
      }
    }
  }
  // Keyboard: Tab mencapai tombol Turn on dan Enter memanggil subscribe (dipalsukan) sampai kartu "On".
  await page.evaluate(`localStorage.setItem("pwa-test-state", "off")`);
  await page.send("Page.navigate", { url: `${base}/#/settings` });
  await page.send("Page.reload");
  await sleep(1500);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.evaluate(`Notification.requestPermission = async () => "granted"`);
  await page.evaluate(`[...document.querySelectorAll("button")].find((b) => b.textContent === "Turn on")?.focus()`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await page.send("Input.dispatchKeyEvent", { type: "char", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(800);
  const body = await page.evaluate("document.body.innerText");
  check("keyboard: Enter pada Turn on menyalakan notifikasi", body.includes("Turn off"), body.slice(body.indexOf("Notifications")).replace(/\s+/g, " ").slice(0, 300));
} finally {
  page?.close?.();
  killProcessTree(electron);
  server.close();
}
const failed = results.filter((r) => !r.ok);
writeFileSync(join(outDir, "hasil-kartu.txt"), results.map((r) => `${r.ok ? "OK   " : "GAGAL"} ${r.name}`).join("\n") + "\n");
console.log(`${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
