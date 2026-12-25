/**
 * Fase 36.11a — Uji Electron nyata sidebar dari daftar item: tampilan bawaan sama piksel demi piksel dengan UI lama, dan tombol More.
 * Data contoh di WORKS_DATA_DIR sementara; database asli tidak disentuh.
 *
 * Penggunaan: node apps/desktop/test/36-11a-sidebar-dasar-interaksi.mjs <distLama> [outDir] [lembarBanding.png]
 * <distLama> = hasil `vite build` dari app-sidebar.tsx sebelum 36.11a; UI baru diambil dari apps/ui/dist.
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const beforeDist = process.argv[2] && resolve(process.argv[2]);
const afterDist = join(repoRoot, "apps", "ui", "dist");
if (!beforeDist || !existsSync(join(beforeDist, "index.html"))) throw new Error("argumen 1 wajib: folder dist UI lama");
const outDir = resolve(process.argv[3] ?? join(repoRoot, "docs", "design", "screenshots", "36-11a-dasar-sidebar"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(agentDir, ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-11a-"));
const rawDir = mkdtempSync(join(tmpdir(), "works-36-11a-shot-"));
const serveDir = mkdtempSync(join(tmpdir(), "works-36-11a-ui-"));
const serve = (dist) => {
  rmSync(serveDir, { recursive: true, force: true });
  cpSync(dist, serveDir, { recursive: true });
};
serve(beforeDist);

const pyEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
const port = await freePort();
const env = { ...pyEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: serveDir };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "  ok " : "GAGAL"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
};

const ev = async (expression) => {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};

async function waitFor(expr, label, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      if (await ev(expr)) return true;
    } catch {
      // halaman sedang dimuat ulang
    }
    await sleep(150);
  }
  check(`menunggu ${label}`, false);
  return false;
}

/** Elemen pertama yang tampak; `text` menyaring menurut isi teks. */
const find = (sel, text) =>
  `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width${text ? ` && e.textContent.includes(${JSON.stringify(text)})` : ""})`;

async function click(sel, text) {
  const pos = await ev(`(() => { const el = ${find(sel, text)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pos) return false;
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(350);
  return true;
}

async function press(key, code, text) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
  await sleep(350);
}

const parkMouse = () => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 300 });
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

/** PNG satu elemen (skala 1) atau seluruh jendela. */
async function shot(path, sel) {
  const params = { format: "png" };
  if (sel) {
    const box = await ev(`(() => { const el = ${find(sel)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()`);
    if (!box) return check(`potongan ${path}: elemen ada`, false, sel);
    params.clip = { ...box, scale: 1 };
  }
  const { data } = await page.send("Page.captureScreenshot", params);
  writeFileSync(path, Buffer.from(data, "base64"));
}

const noOverflow = async (label) => check(`${label}: tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));

const DEFAULT_ORDER = ["new", "search", "inbox", "memory", "skills", "tasks", "teams", "recents"];
const stored = (vis, order = DEFAULT_ORDER) => JSON.stringify({ version: 1, order, vis });

async function reload({ theme, rail = "0", layout = null }) {
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout") || key.startsWith("works.sidebar")) localStorage.removeItem(key);
    localStorage.setItem("works.setup.skipped", "1");
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(rail)});
    localStorage.setItem("works.activeTeamId.v1", "umum");
    const layout = ${JSON.stringify(layout)};
    if (layout !== null) localStorage.setItem("works.sidebarLayout", layout);
    window.__reloading = true;
    location.hash = "#/chat";
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(`!window.__reloading && document.readyState === "complete" && !!document.querySelector("#app-sidebar nav")`, "aplikasi termuat");
  await waitFor(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`, `tema ${theme}`, 5_000);
  await waitFor(`!!document.querySelector('#app-sidebar [aria-label$=" waiting"]')`, "angka Inbox", 15_000);
  await waitFor(`!!document.querySelector("#app-sidebar [data-team-list]") || (localStorage.getItem("works.sidebarLayout") ?? "").includes('"teams":"hide"')`, "daftar Team", 15_000);
  await sleep(1500);
  await parkMouse();
}

const openNav = async () => {
  await click(`button[aria-label="Open navigation"]`);
  await waitFor(`!!${find('[role="dialog"][aria-label="Main navigation"]')}`, "navigasi sempit", 5_000);
  await sleep(1200);
  await parkMouse();
};

const NAV = '[role="dialog"][aria-label="Main navigation"]';
const MORE = 'button[aria-label^="More, "]';
const THEMES = [["light", "terang"], ["dark", "gelap"]];
/** Keadaan bawaan yang harus sama dengan UI lama. */
const DEFAULTS = [
  { name: "1280", width: 1280, height: 800 },
  { name: "1280-rail", width: 1280, height: 800, rail: "1" },
  { name: "720", width: 720, height: 800, overlay: true },
  { name: "720x600", width: 720, height: 600, overlay: true },
];

async function captureDefaults(phase) {
  for (const [theme, suffix] of THEMES) {
    for (const { name, width, height, rail, overlay } of DEFAULTS) {
      console.log(`langkah: ${phase} ${name} ${suffix}`);
      await size(width, height);
      await reload({ theme, rail });
      if (overlay) await openNav();
      await noOverflow(`${phase} ${name} ${suffix}`);
      await shot(join(rawDir, `${phase}-${name}-${suffix}.png`), overlay ? NAV : "#app-sidebar");
      if (phase === "sesudah" && name !== "720x600") await shot(join(outDir, `bawaan-${name}-${suffix}.png`));
    }
  }
}

/** Jumlah piksel berbeda (Pillow); -1 = ukuran berbeda. */
const diffPixels = (a, b) =>
  Number(
    execFileSync(
      python,
      ["-I", "-c", "import sys\nfrom PIL import Image, ImageChops\na, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])\nprint(-1 if a.size != b.size else sum(1 for p in ImageChops.difference(a, b).getdata() if p != (0, 0, 0)))", a, b],
      { encoding: "utf8" },
    ).trim(),
  );

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 240_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await waitFor(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`, "backend", 60_000);
  console.log("langkah: halaman tersambung");
  await size(1280, 800);

  const ids = await ev(`(async () => {
    const post = async (path, body) => {
      const r = await fetch(window.works.apiBase + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) throw new Error(path + " " + r.status + " " + JSON.stringify(data));
      return data;
    };
    const out = {};
    let order = 1;
    for (const [slug, name, color, botSlug, botName] of [["coding", "Coding", "#0066d6", "backend", "Backend"], ["research", "Research", "#0e7490", "collector", "Collector"]]) {
      const { team } = await post("/api/bot-teams", { slug, name, description: name + " work", color_from: color, color_to: color, pinned: true, sidebar_order: order++, default_work_mode: "manual" });
      const { bot } = await post("/api/bots", { team_id: team.id, slug: botSlug, name: botName, role_tag: botSlug, color_from: color, color_to: color });
      out[slug] = { team: team.id, bot: bot.id };
    }
    return out;
  })()`);

  console.log("langkah: Team dibuat");
  const seed = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
ids = json.loads(${JSON.stringify(JSON.stringify(ids))})

def conv(title, state, team="umum", bot=None):
    row = {"title": title, "team_id": team, "unread": 1 if state == "unread" else 0,
           "ai_status": "awaiting_input" if state == "approval" else "idle", "ai_status_at": db.now_iso()}
    if bot:
        row["bot_id"] = bot
    c = db.insert("conversations", row)
    m = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": title})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
    if state == "approval":
        card = {"kind": "approval", "question": title + "?", "header": "Step", "multiSelect": False, "tool": "run_command", "target": "pytest",
                "options": [{"label": "Allow", "description": "Run it"}, {"label": "Deny", "description": "Skip it"}]}
        save_pending_tool_call(c["id"], "ask_user_question", {"tool_name": "ask_user_question", "contents": [], "model": "gemini-3.1-flash-lite", "tree_parent_id": m["id"], "tree_expected_leaf_id": m["id"]}, questions=[card])

for title, state in [("Grocery list", "idle"), ("Weekly summary", "unread"), ("Apply the file changes", "approval")]:
    conv(title, state)
conv("Run the gateway tests", "approval", ids["coding"]["team"], ids["coding"]["bot"])
`;
  execFileSync(python, ["-c", seed], { env: pyEnv, encoding: "utf8" });

  console.log("langkah: data contoh siap");
  // 1. Tampilan bawaan: UI lama, lalu UI baru dengan data yang sama.
  const script = () => ev(`document.querySelector("script[type=module]").src`);
  await captureDefaults("sebelum");
  const oldScript = await script();
  serve(afterDist);
  await captureDefaults("sesudah");
  check("UI baru benar-benar termuat (bundel berbeda)", (await script()) !== oldScript);
  for (const [, suffix] of THEMES) {
    for (const { name } of DEFAULTS) {
      const different = diffPixels(join(rawDir, `sebelum-${name}-${suffix}.png`), join(rawDir, `sesudah-${name}-${suffix}.png`));
      check(`bawaan ${name} ${suffix}: sama piksel demi piksel`, different === 0, { different });
    }
  }

  // 2. Item disembunyikan, izin menunggu, data rusak.
  const HIDDEN = { search: "hide", memory: "hide", tasks: "hide", teams: "hide" };
  const moreLabel = () => ev(`${find(MORE)}?.getAttribute("aria-label") ?? null`);
  const menuItems = () => ev(`[...document.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent)`);
  const onTop = () => ev(`(() => { const el = ${find('[role="menuitem"]')}; const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()`);
  const navText = () => ev(`document.querySelector("#app-sidebar").textContent`);

  for (const [theme, suffix] of THEMES) {
    await size(1280, 800);
    await reload({ theme, layout: stored(HIDDEN) });
    const label = await moreLabel();
    check(`${suffix}: More menyebut jumlah tersembunyi dan yang menunggu`, /^More, 4 hidden, \d+ waiting$/.test(label ?? ""), label);
    check(`${suffix}: baris tersembunyi tidak digambar`, !/Search|Memory|Tasks|Teams/.test(await navText()), await navText());
    check(`${suffix}: Inbox dengan izin menunggu tetap tampil`, await ev(`!!${find('#app-sidebar a [aria-label$=" waiting"]')}`));
    await click(MORE);
    await waitFor(`!!${find('[role="menuitem"]')}`, "menu More", 5_000);
    const items = await menuItems();
    check(`${suffix}: menu berisi item tersembunyi berurutan`, items.length === 4 && ["Search", "Memory", "Tasks", "Teams"].every((name, i) => items[i].startsWith(name)), items);
    check(`${suffix}: menu di lapisan atas dan di dalam jendela`, await onTop());
    await shot(join(outDir, `more-1280-${suffix}.png`));
    await shot(join(rawDir, `more-${suffix}.png`));
    await click('[role="menuitem"]', "Tasks");
    check(`${suffix}: Tasks dari More membuka halaman`, await waitFor(`location.hash.startsWith("#/tasks")`, "halaman Tasks", 5_000));

    await ev(`${find(MORE)}.focus()`);
    await press("Enter", 13, "\r");
    check(`${suffix}: More terbuka lewat keyboard`, (await menuItems()).length === 4);
    await press("Escape", 27);
    check(`${suffix}: Escape menutup menu dan fokus kembali ke More`, (await menuItems()).length === 0 && (await ev(`document.activeElement?.getAttribute("aria-label")?.startsWith("More, ")`)));

    await click(MORE);
    await click('[role="menuitem"]', "Search");
    check(`${suffix}: Search dari More membuka dialog dengan fokus di dalamnya`, await waitFor(`!!document.activeElement?.closest('[role="dialog"]') && document.activeElement.tagName === "INPUT"`, "dialog Search", 5_000));
    await press("Escape", 27);

    await click(MORE);
    await click('[role="menuitem"]', "Teams");
    check(`${suffix}: Teams tampil lagi dari More`, await waitFor(`!!document.querySelector('#app-sidebar [data-sidebar-section="teams"]')`, "bagian Teams", 5_000));
    check(`${suffix}: pilihan Teams tersimpan`, (await ev(`JSON.parse(localStorage.getItem("works.sidebarLayout")).vis.teams ?? null`)) === null);

    await reload({ theme, layout: stored({ inbox: "count" }) });
    check(`${suffix}: Inbox "only when waiting" tampil saat ada izin`, await ev(`!!${find('#app-sidebar a[href*="inbox"]')}`));
    check(`${suffix}: tanpa More bila tidak ada yang tersembunyi`, (await moreLabel()) === null);

    await reload({ theme, rail: "1", layout: stored({ tasks: "hide", teams: "hide", recents: "hide" }) });
    check(`${suffix}: rail memakai More`, /^More, 3 hidden, \d+ waiting$/.test((await moreLabel()) ?? ""), await moreLabel());
    const bottom = await ev(`innerHeight - ${find('#app-sidebar a[href*="settings"]')}.getBoundingClientRect().bottom`);
    check(`${suffix}: Settings tetap di dasar rail`, bottom >= 0 && bottom < 80, { bottom });
    await click(MORE);
    check(`${suffix}: menu rail di lapisan atas`, await onTop());
    await shot(join(outDir, `more-rail-${suffix}.png`));
    await press("Escape", 27);

    for (const height of [800, 600]) {
      await size(720, height);
      await reload({ theme, layout: stored(HIDDEN) });
      await openNav();
      await click(MORE);
      check(`${suffix} 720x${height}: menu di atas navigasi sempit`, await onTop());
      await noOverflow(`${suffix} 720x${height} More`);
      if (height === 800) await shot(join(outDir, `more-720-${suffix}.png`));
      await press("Escape", 27);
      check(`${suffix} 720x${height}: Escape menutup menu saja`, (await menuItems()).length === 0 && (await ev(`!!${find(NAV)}`)));
    }

    await size(1280, 800);
    await reload({ theme, layout: "{{{ rusak" });
    await shot(join(rawDir, `rusak-${suffix}.png`), "#app-sidebar");
    const different = diffPixels(join(rawDir, `sesudah-1280-${suffix}.png`), join(rawDir, `rusak-${suffix}.png`));
    check(`${suffix}: data rusak kembali ke bawaan`, different === 0, { different });
    await reload({ theme, layout: stored({}, ["tasks", "new", "recents", "inbox", "teams", "search", "memory", "skills"]) });
    await shot(join(outDir, `urutan-lain-${suffix}.png`), "#app-sidebar");
  }
  check("tanpa galat konsol", consoleErrors.length === 0, consoleErrors.slice(0, 5));

  // 3. Lembar banding sebelum | sesudah.
  if (process.argv[4]) {
    const sheet = `
import sys
from PIL import Image, ImageDraw, ImageFont
raw, out = sys.argv[1:3]
try:
    font = ImageFont.truetype("segoeui.ttf", 15)
except OSError:
    font = ImageFont.load_default()
def open_(name):
    return Image.open(raw + "/" + name + ".png").convert("RGB")
def row(cells):
    images = [(label, open_(name)) for label, name in cells]
    widths = [max(img.width, int(font.getlength(label))) for label, img in images]
    strip = Image.new("RGB", (sum(widths) + 16 * (len(images) + 1), max(img.height for _, img in images) + 40), (128, 128, 128))
    draw, x = ImageDraw.Draw(strip), 16
    for (label, img), width in zip(images, widths):
        draw.text((x, 8), label, fill=(0, 0, 0), font=font)
        strip.paste(img, (x, 32))
        x += width + 16
    return strip
def pair(size, theme):
    return [("Sebelum " + size + " " + theme, "sebelum-" + size + "-" + theme), ("Sesudah", "sesudah-" + size + "-" + theme)]
themes = ["terang", "gelap"]
rows = [row([c for t in themes for c in pair("1280", t)]), row([c for t in themes for c in pair("720", t)]), row([c for t in themes for c in pair("1280-rail", t)])]
width = max(r.width for r in rows)
canvas = Image.new("RGB", (width, sum(r.height for r in rows)), (128, 128, 128))
y = 0
for r in rows:
    canvas.paste(r, (0, y))
    y += r.height
more = [Image.open(raw + "/more-" + t + ".png").convert("RGB").crop((0, 380, 520, 800)) for t in themes]
final = Image.new("RGB", (max(canvas.width, 16 + sum(m.width + 16 for m in more)), canvas.height + more[0].height + 40), (128, 128, 128))
final.paste(canvas, (0, 0))
draw = ImageDraw.Draw(final)
draw.text((16, canvas.height + 8), "Baru: tombol More saat ada item yang disembunyikan (terang, gelap)", fill=(0, 0, 0), font=font)
for i, m in enumerate(more):
    final.paste(m, (16 + i * (m.width + 16), canvas.height + 32))
if final.width > 1600:
    final = final.resize((1600, round(final.height * 1600 / final.width)), Image.LANCZOS)
titled = Image.new("RGB", (final.width, final.height + 36), (128, 128, 128))
titled.paste(final, (0, 36))
ImageDraw.Draw(titled).text((16, 8), "36.11a: sidebar bawaan sebelum dan sesudah daftar item", fill=(0, 0, 0), font=font)
titled.save(out, optimize=True)
final = titled
print(final.size)
`;
    const out = resolve(process.argv[4]);
    mkdirSync(dirname(out), { recursive: true });
    console.log(`lembar banding: ${out} ${execFileSync(python, ["-I", "-c", sheet, rawDir, out], { encoding: "utf8" }).trim()}`);
  }
} catch (error) {
  check("skrip selesai", false, String(error?.stack ?? error));
  const log = join(dataDir, "desktop", "logs", "backend.log");
  if (failures.length && existsSync(log)) console.log(readFileSync(log, "utf8").split("\n").filter((l) => !l.includes('"GET ')).slice(-25).join("\n"));
} finally {
  page?.close?.();
  killProcessTree(electron);
  await sleep(1500);
  for (const dir of [dataDir, rawDir, serveDir]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows bisa masih memegang berkas database; folder sementara dibiarkan.
    }
  }
  console.log(failures.length ? `GAGAL: ${failures.length}` : "LULUS", `— screenshot: ${outDir}`);
  process.exit(failures.length ? 1 : 0);
}
