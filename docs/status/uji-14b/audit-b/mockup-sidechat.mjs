/**
 * Render bagian mockup "Side chat bertab" (iframe srcdoc di docs/design/mockup-14b.html) di Chromium Electron yang sama,
 * lebar 1280, untuk gambar berdampingan 14b-10c. Memakai Electron bawaan harness dengan WORKS_DATA_DIR sementara.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connectPage, listTargets } from "../../../../apps/desktop/test/cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = readFileSync(join(repoRoot, "docs", "design", "mockup-14b.html"), "utf8");
const m = html.match(/<iframe name="side-chat"[^>]*srcdoc="([^"]*)"/);
if (!m) throw new Error("iframe side-chat tidak ditemukan");
const doc = m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const dir = mkdtempSync(join(tmpdir(), "works-mockup-"));
const file = join(dir, "side-chat.html");
writeFileSync(file, doc);
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dir, WORKS_DEBUG_PORT: String(port) };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [join(repoRoot, "apps", "desktop")], { env, stdio: "ignore" });
try {
  for (let i = 0; i < 300; i++) { try { if ((await listTargets(port)).some((t) => t.type === "page")) break; } catch {} await sleep(300); }
  const page = await connectPage(port, { urlIncludes: "" });
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const scheme of ["light", "dark"]) {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    await page.send("Page.navigate", { url: pathToFileURL(file).href });
    await sleep(2500);
    await page.evaluate(`document.getElementById("openSide")?.click()`);
    await sleep(800);
    const png = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(here, "..", "14b-10c", `mockup-${scheme}.png`), Buffer.from(png.data, "base64"));
  }
  console.log("selesai");
} catch (e) {
  console.log("galat", e.message);
} finally {
  electron.kill();
  process.exit(0);
}
