/**
 * Uji interaksi Fase 31.11 B (proxy foto): foto web tampil di galeri TANPA Settings > Desktop > "Show images from the web" (CSP tetap
 * tanpa https:), dimuat lewat GET /api/web-images sebagai blob. Tanpa internet: cache disk web-images di-seed dengan PNG nyata
 * (URL tetap lolos registri lewat pesan tersimpan). Terang+gelap, 720/1280/1920. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/31-11-foto-proxy-interaksi.mjs   (butuh `npm run build` di apps/ui; USET_OUT = folder tangkapan layar)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-31-11-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const agentDir = join(repoRoot, "services", "agent");
const seedChat = `import json, sys; sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
db.reset()
conv = db.insert("conversations", {"title": "Foto pesawat B-52"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Coba kamu cari fotonya"})
imgs = [{"title": "B-52 " + str(i), "image_url": "https://images.example.test/b52-%d.jpg" % i, "thumbnail_url": "https://images.example.test/b52-%d.jpg" % i, "source_url": "https://images.example.test/b52-%d.jpg" % i, "source_domain": "images.example.test", "width": None, "height": None} for i in range(3)]
a = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "parent_id": u["id"], "content": "Berikut foto B-52 Stratofortress.\\n\\n[IMAGES]\\n\\nPesawat pengebom jarak jauh.", "images": json.dumps(imgs)})
import hashlib, struct, zlib
import web_images
def png(r, g, b, w=320, h=240):
    row = lambda y: b"\\x00" + b"".join(bytes(((r + x) % 256, (g + y) % 256, b)) for x in range(w))
    raw = b"".join(row(y) for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    return b"\\x89PNG\\r\\n\\x1a\\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
folder = web_images.cache_dir(); folder.mkdir(parents=True, exist_ok=True)
for i, im in enumerate(imgs):
    (folder / (web_images._key(im["image_url"]) + ".img")).write_bytes(png(40 + i * 70, 90, 200 - i * 60))
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], conv["id"]))
`;
execFileSync(python, ["-I", "-c", seedChat], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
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

  for (theme of ["light", "dark"]) {
    await ev(THEME_SET(theme));
    for (const width of [720, 1280, 1920]) {
      console.log(`\n== ${theme} ${width} ==`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await go("#/chat");
      // "#/chat" memulihkan percakapan terakhir secara asinkron: klik baris Recents berulang sampai galeri tampil.
      const loaded = await waitFor(() => ev(`(() => { const ok = [...document.querySelectorAll("main img")].filter((i) => i.alt.startsWith("B-52") && i.src.startsWith("blob:") && i.complete && i.naturalWidth > 0).length; if (ok >= 3) return true; [...document.querySelectorAll("a,button")].find((x) => x.textContent.trim() === "Foto pesawat B-52")?.click(); return false; })()`), 30_000);
      check(`3 foto tampil lewat blob (${theme} ${width})`, !!loaded, loaded ? "" : await ev(`document.body.innerText.slice(0, 160).split("\\n").join("/") + " IMG:" + document.querySelectorAll("img").length`));
      check(`tanpa petunjuk Images couldn't be loaded (${theme} ${width})`, await ev(`!document.querySelector("[data-image-blocked]")`));
      check(`tema ${theme} aktif (${width})`, String(await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));
      check(`tidak ada img dengan src https (${theme} ${width})`, await ev(`![...document.querySelectorAll("img")].some((i) => i.src.startsWith("https:"))`));
      check(`0 gulir horizontal (${theme} ${width})`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
      await rectOf(`document.querySelector("main img[src^=\\"blob:\\"]")`);
      await shot(`galeri-foto-${width}`);
    }
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  electron.kill();
  const bad = results.filter((r) => !r.ok);
  writeFileSync(join(outDir, "hasil.txt"), results.map((r) => `${r.ok ? "OK   " : "GAGAL"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`).join("\n") + `\n\n${results.length - bad.length}/${results.length} lulus\n`);
  console.log(`\n${results.length - bad.length}/${results.length} lulus`);
  process.exit(bad.length ? 1 : 0);
}
