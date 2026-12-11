/**
 * Uji interaksi Fase 32.1 (izin per perangkat) di Electron nyata lewat CDP: baris perangkat (lencana View only, Switch Can approve, menu ⋯ Revoke dengan ConfirmDialog), sakelar perangkat baru, lencana status kanal dan Advanced; terang+gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
 *
 *   node test/32-1-izin-perangkat-interaksi.mjs   (butuh `npm run build` di apps/ui; USET_OUT = folder tangkapan layar)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-32-1-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const agentDir = join(repoRoot, "services", "agent");
const seedRemote = `import sys; sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db, remote
db.reset()
remote.update_settings({"remote_hostname": "laptop.tailnet-abc.ts.net", "remote_enabled": True})
a = remote.redeem_device(remote.create_pairing("device")["code"], "Pixel 8")
b = remote.redeem_device(remote.create_pairing("device")["code"], "iPad")
remote.set_can_approve(b["id"], False)
`;
execFileSync(python, ["-I", "-c", seedRemote], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.USET_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
let theme = "light";
const shot = async (name) => writeFileSync(join(outDir, `${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function clickAt(x, y) {
  await mouse("mouseMoved", x, y, 0);
  await mouse("mousePressed", x, y);
  await mouse("mouseReleased", x, y, 0);
}
const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1200);
  await waitFor(() => ev(`document.readyState === "complete" && document.body.innerText.length > 20`));
};
/** Kotak elemen pertama yang cocok dengan ekspresi (mengembalikan elemen). */
const rectOf = (pick) => ev(`(() => { const el = (${pick}); if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })()`);
/** Area klik efektif: dari tengah, geser ke atas/bawah/kiri/kanan sampai elemenFromPoint bukan lagi elemen itu atau turunannya. */
const hitExtent = (pick) => ev(`(() => {
  const el = (${pick}); if (!el) return null;
  el.scrollIntoView({ block: "center" });
  const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
  const probe = (dx, dy) => { let n = 0; while (n < 40 && hit(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
  const up = probe(0, -1), down = probe(0, 1);
  return { h: up + down + 1, up, down };
})()`);

const THEME_SET = (t) => `(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}))`;


try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  const text = (t) => `[...document.querySelectorAll("button,[role=menuitem],[role=switch]")].find((b) => b.textContent.trim() === ${JSON.stringify(t)} || b.getAttribute("aria-label") === ${JSON.stringify(t)})`;

  for (theme of ["light", "dark"]) {
    await ev(THEME_SET(theme));
    for (const width of [720, 1280, 1920]) {
      console.log(`\n== ${theme} ${width} ==`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await go("#/settings?section=remote");
      await waitFor(() => ev(`/Paired devices/.test(document.body.innerText) && /iPad/.test(document.body.innerText)`));
      const dt = await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`);
      check(`tema ${theme} aktif (${width})`, String(dt).includes(theme), String(dt));
      check(`iPad berlencana View only, Pixel 8 tidak (${theme} ${width})`, await ev(`document.body.innerText.split("View only").length === 2`));
      check(`switch Can approve: Pixel 8 nyala, iPad mati (${theme} ${width})`, await ev(`(${text("Can approve, Pixel 8")}).getAttribute("aria-checked") === "true" && (${text("Can approve, iPad")}).getAttribute("aria-checked") === "false"`));
      check(`tanpa tombol Revoke langsung di baris (${theme} ${width})`, await ev(`![...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Revoke")`));
      check(`rincian teknis tersembunyi sebelum Advanced (${theme} ${width})`, await ev(`!/Listener/.test(document.body.innerText)`));
      check(`0 gulir horizontal (${theme} ${width})`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
      await rectOf(text("Can approve, Pixel 8"));
      await shot(`remote-perangkat-${width}`);

      const adv = await rectOf(`[...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Advanced").pop()`);
      await clickAt(adv.x, adv.y);
      check(`Advanced membuka Listener dan perintah serve (${theme} ${width})`, !!(await waitFor(() => ev(`/Listener/.test(document.body.innerText) && /tailscale serve/.test(document.body.innerText)`))));
      const copy = await rectOf(text("Copy"));
      await clickAt(copy.x, copy.y);
      check(`Copy berubah jadi Copied (${theme} ${width})`, !!(await waitFor(() => ev(`!!(${text("Copied")})`), 4000)));
      await shot(`remote-advanced-${width}`);

      const more = await rectOf(text("More actions for iPad"));
      await clickAt(more.x, more.y);
      const item = await waitFor(() => rectOf(`[...document.querySelectorAll("[role=menuitem]")].find((b) => /^Revoke/.test(b.textContent.trim()))`));
      check(`menu ⋯ berisi Revoke… (${theme} ${width})`, !!item);
      await shot(`remote-menu-${width}`);
      await clickAt(item.x, item.y);
      const dialog = await waitFor(() => ev(`!!document.querySelector("[role=alertdialog]")`));
      check(`ConfirmDialog tampil, fokus bawaan Cancel (${theme} ${width})`, !!dialog && (await ev(`document.activeElement?.textContent.trim() === "Cancel"`)));
      await shot(`remote-revoke-dialog-${width}`);
      const cancel = await rectOf(text("Cancel"));
      await clickAt(cancel.x, cancel.y);
      check(`Cancel menutup dialog, iPad tetap ada (${theme} ${width})`, await waitFor(() => ev(`!document.querySelector("[role=alertdialog]") && /iPad/.test(document.body.innerText)`)));
    }
  }
  // Interaksi yang mengubah data: sekali saja (terang 1280).
  theme = "light";
  await ev(THEME_SET("light"));
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await go("#/settings?section=remote");
  await waitFor(() => ev(`/iPad/.test(document.body.innerText)`));
  const sw = await rectOf(text("Can approve, iPad"));
  await clickAt(sw.x, sw.y);
  check("menyalakan Can approve untuk iPad menghapus lencana View only", !!(await waitFor(() => ev(`!/View only/.test(document.body.innerText)`))));
  const more = await rectOf(text("More actions for iPad"));
  await clickAt(more.x, more.y);
  const item = await waitFor(() => rectOf(`[...document.querySelectorAll("[role=menuitem]")].find((b) => /^Revoke/.test(b.textContent.trim()))`));
  await clickAt(item.x, item.y);
  await waitFor(() => ev(`!!document.querySelector("[role=alertdialog]")`));
  const confirm = await rectOf(`[...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent.trim() === "Revoke")`);
  await clickAt(confirm.x, confirm.y);
  check("konfirmasi Revoke mencabut iPad", !!(await waitFor(() => ev(`!/iPad/.test(document.body.innerText)`))));
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  electron.kill();
  const bad = results.filter((r) => !r.ok);
  writeFileSync(join(outDir, "hasil.txt"), results.map((r) => `${r.ok ? "OK   " : "GAGAL"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`).join("\n") + `\n\n${results.length - bad.length}/${results.length} lulus\n`);
  console.log(`\n${results.length - bad.length}/${results.length} lulus`);
  process.exit(bad.length ? 1 : 0);
}
