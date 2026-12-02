/**
 * Ukur elemen mockup HTML (docs/design/*.html) di Edge/Chrome headless lewat CDP, untuk dibandingkan dengan ukuran aplikasi.
 * Diff gambar utuh tidak dipakai karena isi teks mockup berbeda dari data uji; yang dibandingkan nilai piksel per properti.
 *   const m = await measureMockup({ file: "docs/design/mockup-komponen-chat.html", hash: "v=frame&mode=new&w=720&theme=dark&bare=1", expr: "...", shot: "out.png" });
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";

const BROWSERS = [
  process.env.WORKS_MOCKUP_BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Satu browser untuk banyak pengukuran; tutup dengan close(). */
export async function openMockupBrowser() {
  const exe = BROWSERS.find((p) => p && existsSync(p));
  if (!exe) throw new Error("Edge/Chrome tidak ditemukan; set WORKS_MOCKUP_BROWSER");
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), "works-mockup-"));
  const proc = spawn(exe, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "--force-device-scale-factor=1", "about:blank"], { stdio: "ignore" });
  const end = Date.now() + 30000;
  while (Date.now() < end && !(await listTargets(port).catch(() => [])).some((t) => t.type === "page")) await sleep(200);
  const page = await connectPage(port, { urlIncludes: "" });
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  return {
    /** Buka mockup di lebar `width`, jalankan `expr`, opsional simpan tangkapan layar `shot`. */
    async measure({ file, hash, expr, width = 1280, height = 900, shot }) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      const url = `${pathToFileURL(resolve(file)).href}#${hash}`;
      await page.send("Page.navigate", { url: "about:blank" });
      await page.send("Page.navigate", { url });
      const ready = Date.now() + 15000;
      while (Date.now() < ready && !(await page.evaluate("document.readyState === 'complete' && !!document.querySelector('#root > *')").catch(() => false))) await sleep(100);
      await page.evaluate("document.fonts.ready.then(() => true)");
      const value = await page.evaluate(expr);
      if (shot) {
        const { data } = await page.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(shot, Buffer.from(data, "base64"));
      }
      return value;
    },
    close() {
      killProcessTree(proc);
      setTimeout(() => rmSync(profile, { recursive: true, force: true }), 1000);
    },
  };
}

/** Bandingkan dua objek ukuran datar; angka boleh selisih `tol` px, string harus sama. Hasil: daftar selisih. */
export function diffMetrics(mockup, app, tol = 0.5) {
  const out = [];
  for (const key of Object.keys(mockup)) {
    const a = mockup[key];
    const b = app[key];
    const same = typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= tol : a === b;
    if (!same) out.push({ key, mockup: a, app: b });
  }
  return out;
}
