/**
 * Uji Electron nyata 36.0f (pemilih kanal Recents, desain D "Garis bawah"): lebar sidebar 190/245/360,
 * terang/gelap/krem + satu kontras tinggi, tanpa teks/ikon terpotong, papan ketik, hover. Data seed SEMENTARA.
 *
 *   node apps/desktop/test/36-0f-pemilih-kanal-interaksi.mjs [outDir]   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-0f");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-0f-"));
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { env, stdio: "pipe" });
// Empat kanal berisi chat, supaya baris pemilih berisi All + 4 ikon (kasus tersempit).
execFileSync(python, ["-I", "-c", [
  "import sqlite3,sys",
  "c=sqlite3.connect(sys.argv[1]+'/works.db')",
  "ids=[r[0] for r in c.execute('select id from conversations order by id')]",
  "assert len(ids)>=4, len(ids)",
  "[c.execute('update conversations set origin_channel=?, pinned=0 where id=?',(['desktop','whatsapp','telegram','email'][n%4],i)) for n,i in enumerate(ids)]",
  "c.commit()",
].join("\n"), dataDir], { env, stdio: "pipe" });

const port = await freePort();
env.WORKS_DEBUG_PORT = String(port);
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: "ignore" });
let page;
let failed = 0;
const lines = [];
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  const line = `${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` - ${detail}` : ""}`;
  lines.push(line);
  console.log(line);
};
const ev = (expr) => page.evaluate(expr);
async function waitFor(fn, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}

const GROUP = `[role="radiogroup"][aria-label="Filter by channel"]`;
const probe = `(() => {
  const g = document.querySelector('${GROUP}');
  const box = g.getBoundingClientRect();
  const side = document.querySelector('[data-sidebar-recents]').getBoundingClientRect();
  const items = [...g.querySelectorAll('[role=radio]')].map((r) => {
    const b = r.getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(r);
    const c = (r.querySelector('svg') ?? range).getBoundingClientRect();
    const after = getComputedStyle(r, '::after');
    return {
      name: r.getAttribute('aria-label') ?? r.textContent, title: r.title, checked: r.getAttribute('aria-checked') === 'true',
      top: Math.round(b.top), color: getComputedStyle(r).color, bg: getComputedStyle(r).backgroundColor,
      line: after.backgroundColor, lineH: after.height,
      fits: c.width > 0 && c.left >= b.left - 0.5 && c.right <= b.right + 0.5 && c.top >= b.top - 0.5 && c.bottom <= b.bottom + 0.5 && b.left >= box.left - 0.5 && b.right <= box.right + 0.5,
      sizes: [Math.round(b.width), Math.round(c.width), Math.round(c.height)],
    };
  });
  return { items, side: Math.round(side.width), border: getComputedStyle(g).borderBottomWidth, groupBg: getComputedStyle(g).backgroundColor,
    theme: document.documentElement.dataset.theme, shellOverflow: g.scrollWidth > g.clientWidth };
})()`;
const CLEAR = "rgba(0, 0, 0, 0)";

async function mouse(type, x, y, extra = {}) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: "none", buttons: 0, ...extra });
}
async function clickRadio(name) {
  const p = await ev(`(() => { const r = [...document.querySelectorAll('${GROUP} [role=radio]')].find((x) => (x.getAttribute('aria-label') ?? x.textContent) === ${JSON.stringify(name)}); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  await mouse("mouseMoved", p.x, p.y);
  await mouse("mousePressed", p.x, p.y, { button: "left", buttons: 1, clickCount: 1 });
  await mouse("mouseReleased", p.x, p.y, { button: "left", clickCount: 1 });
  await mouse("mouseMoved", 900, 500); // lepaskan hover dan tooltip sebelum screenshot
  await sleep(250);
}
async function shot(name) {
  const right = await ev(`Math.ceil(document.querySelector('[data-sidebar-recents]').getBoundingClientRect().right)`);
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: right + 2, height: 800, scale: 1 } });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
}
async function open(theme, width, contrast) {
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.sidebarCollapsed", "0"), localStorage.setItem("works.sidebarRail", "0"),
    localStorage.setItem("works.sidebarWidth", "${width}"), localStorage.setItem("works.activeTeamId.v1", "umum"),
    localStorage.removeItem("works.channelCollapsed"), window.__old = true, location.hash = "#/chat")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && document.readyState === "complete" && !!document.querySelector('${GROUP}')`));
  if (contrast) await ev(`(document.documentElement.dataset.contrast = "more")`);
  await waitForStableBox(page, "[data-sidebar-recents]");
  await sleep(500);
}

try {
  await waitForPage(port);
  page = await connectPage(port);
  await page.send("Page.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`!!window.works?.desktop`));

  const matrix = [];
  for (const theme of ["light", "dark", "tasku-light"]) for (const width of [190, 245, 360]) matrix.push([theme, width, false]);
  matrix.push(["dark", 190, true]);
  const groupBgs = new Set();

  for (const [theme, width, contrast] of matrix) {
    const label = `${theme === "tasku-light" ? "krem" : theme === "dark" ? "gelap" : "terang"}${contrast ? "-kontras" : ""}-${width}`;
    await open(theme, width, contrast);
    for (const active of ["All", "WhatsApp"]) {
      await clickRadio(active);
      const s = await ev(probe);
      const names = s.items.map((i) => i.name).join();
      check(`${label} ${active}: urutan`, names === "All,Desktop,WhatsApp,Telegram,Email", names);
      check(`${label} ${active}: tema dan lebar terpasang`, s.theme === theme && Math.abs(s.side - width) <= 2, `${s.theme} ${s.side}`);
      check(`${label} ${active}: tidak terpotong, satu baris`, s.items.every((i) => i.fits) && !s.shellOverflow && new Set(s.items.map((i) => i.top)).size === 1, JSON.stringify(s.items.map((i) => i.sizes)));
      const on = s.items.filter((i) => i.checked);
      check(`${label} ${active}: garis 2px hanya di yang aktif`, on.length === 1 && on[0].name === active && on[0].line !== CLEAR && on[0].lineH === "2px" && s.items.filter((i) => !i.checked).every((i) => i.line === CLEAR && i.color !== on[0].color), JSON.stringify(on.map((i) => [i.line, i.lineH])));
      check(`${label} ${active}: tanpa latar, garis tipis di bawah baris`, s.groupBg === CLEAR && s.items.every((i) => i.bg === CLEAR) && parseFloat(s.border) > 0 && parseFloat(s.border) <= 1, s.border);
      check(`${label} ${active}: tooltip ikon`, s.items.slice(1).every((i) => i.title === i.name));
      await shot(`${label}-${active === "All" ? "all" : "whatsapp"}`);
    }
    groupBgs.add(await ev(`getComputedStyle(document.body).backgroundColor`));
  }
  check("latar berubah antar tema", groupBgs.size >= 3, [...groupBgs].join(" "));

  // Hover hanya menggelapkan ikon; panah kanan/kiri memindah pilihan.
  await open("light", 245, false);
  const before = await ev(probe);
  const p = await ev(`(() => { const b = document.querySelector('${GROUP} [role=radio][aria-label="Telegram"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  await mouse("mouseMoved", p.x, p.y);
  await sleep(300);
  const hovered = (await ev(probe)).items[3];
  check("hover: warna teks utama, tanpa latar dan tanpa garis", hovered.color === before.items[0].color && hovered.bg === CLEAR && hovered.line === CLEAR, JSON.stringify(hovered));
  await mouse("mouseMoved", 900, 500);
  await ev(`document.querySelector('${GROUP} [role=radio][aria-checked=true]').focus()`);
  for (const [key, code, vk, want] of [["ArrowRight", "ArrowRight", 39, "Desktop"], ["ArrowLeft", "ArrowLeft", 37, "All"]]) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk });
    await sleep(150);
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
    await sleep(200);
    const s = await ev(probe);
    check(`papan ketik ${key} memilih ${want}`, s.items.find((i) => i.checked)?.name === want);
  }
  check("tanpa cincin fokus", (await ev(`getComputedStyle(document.activeElement).outlineStyle`)) === "none");
} catch (error) {
  failed++;
  console.error(error);
} finally {
  writeFileSync(join(outDir, "hasil.txt"), `${lines.join("\n")}\n${failed ? "GAGAL" : "LULUS"}: ${failed} gagal\n`);
  page?.close?.();
  killProcessTree(electron);
  await sleep(1500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* berkas masih dikunci: biarkan di tmp */
  }
  process.exit(failed ? 1 : 0);
}
