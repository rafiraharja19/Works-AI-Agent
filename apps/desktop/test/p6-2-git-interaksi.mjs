/**
 * Uji interaksi 6.2 (baris Git kartu Environment) di Electron nyata lewat CDP, terang dan gelap, 1024, 1100, 1280 dan 1712 (P62_WIDTHS).
 * Repo demo SEMENTARA (dua branch + satu worktree + keadaan kotor) dan data seed SEMENTARA (WORKS_DATA_DIR); repo Works tidak disentuh.
 *
 *   node test/p6-2-git-interaksi.mjs   (butuh `npm run build` di apps/ui; P62_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p62-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

// repo demo: main + feat-b, worktree tambahan (feat-wt), remote GitHub palsu (hanya untuk nama repo)
const demo = join(mkdtempSync(join(tmpdir(), "works-p62-repo-")), "demo");
const wt = `${demo}-wt`;
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();
execFileSync("git", ["init", "-b", "main", demo], { stdio: "pipe" });
writeFileSync(join(demo, "a.txt"), "satu\n");
git(demo, "add", "a.txt");
git(demo, "commit", "-m", "awal");
git(demo, "branch", "feat-b");
git(demo, "worktree", "add", "-b", "feat-wt", wt);
git(demo, "remote", "add", "origin", "https://github.com/demo/works-demo.git");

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
const outDir = process.env.P62_OUT ?? join(here, "out", "shots");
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
  // captureScreenshot kadang menggantung bila jendela tidak di depan: bawa ke depan lalu ulangi
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const data = (await page.send("Page.captureScreenshot", { format: "png", fromSurface: attempt < 2 })).data;
      return writeFileSync(join(outDir, `p6-2-${name}.png`), Buffer.from(data, "base64"));
    } catch (error) {
      if (attempt === 3) throw error;
      await page.send("Page.bringToFront").catch(() => {});
      await sleep(1000);
    }
  }
};
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const key = async (k, code, vk) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
};
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  await waitFor(() => ev(`!!document.querySelector("[data-session-rail] section[aria-label]")`), 15_000);
  await ev(`document.querySelectorAll("[data-session-rail] section[aria-label] > div > button[aria-expanded=false]").forEach((b) => b.click())`); // 11.1i: kartu rail tertutup bawaan (hanya Sources terbuka)
  await sleep(600);
};
const card = `document.querySelector('[data-session-rail] section[aria-label="Environment"]')`;
const trigger = `${card}.querySelector('[aria-label="Branch and worktree"]')`;
const item = (text) => `[...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes(${JSON.stringify(text)}))`;
const openMenu = async (text) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(500);
    if (!(await ev(`!!document.querySelector('[role="menu"]')`))) await click(trigger);
    if (await waitFor(() => ev(`!!${item(text)}`), 2500)) {
      await sleep(500); // animasi buka selesai
      return true;
    }
  }
  return false;
};
const branchNow = () => git(demo, "branch", "--show-current");
const wtName = wt.split(/[/\\]/).pop();

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const [id] = (await api("/api/conversations?limit=100")).body.conversations.map((c) => c.id);
  git(demo, "checkout", "-q", "-f", "main");
  await api(`/api/conversations/${id}/work-folder`, { method: "PUT", body: JSON.stringify({ path: demo }) });
  await openChat(id);
  check("baris Git tampil dengan cabang main", Boolean(await waitFor(() => ev(`${trigger}?.innerText.includes("main")`))));
  check("Connect GitHub tampil (server belum terpasang)", Boolean(await waitFor(() => ev(`[...${card}.querySelectorAll("button")].some((b) => b.textContent.trim() === "Connect GitHub")`), 8000)));
  await shot(`${tag}-1-baris`);

  // popover lewat keyboard: Enter membuka, panah, Esc menutup dan fokus kembali
  await ev(`${trigger}.focus()`);
  await key("Enter", "Enter", 13);
  check("Enter membuka popover (Branches + Worktrees)", Boolean(await waitFor(() => ev(`document.querySelector('[role="menu"]')?.innerText.includes("Branches") && document.querySelector('[role="menu"]').innerText.includes("Worktrees")`), 5000)));
  await sleep(300);
  check("popover di dalam jendela (tidak terpotong)", await ev(`(() => { const r = document.querySelector('[role="menu"]')?.getBoundingClientRect(); return !!r && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight && r.width > 0; })()`), JSON.stringify(await ev(`(() => { const r = document.querySelector('[role="menu"]')?.getBoundingClientRect(); return r && { l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; })()`)));
  await shot(`${tag}-2-popover`);
  await key("ArrowDown", "ArrowDown", 40);
  check("panah memindahkan fokus ke item menu", await ev(`document.activeElement?.getAttribute("role") === "menuitem"`));
  await key("Escape", "Escape", 27);
  check("Esc menutup dan fokus kembali ke pemicu", Boolean(await waitFor(() => ev(`!document.querySelector('[role="menu"]') && document.activeElement === ${trigger}`), 5000)));

  // keadaan kotor -> galat
  writeFileSync(join(demo, "a.txt"), "satu\nkotor\n");
  await openMenu("feat-b");
  await click(item("feat-b"));
  const err = await waitFor(() => ev(`document.querySelector('[role="menu"] [role="alert"]')?.innerText`), 8000);
  check("kotor: galat uncommitted changes di popover", /uncommitted changes/.test(err ?? ""), err ?? "");
  check("kotor: galat 12px warna danger", await ev(`(() => { const e = document.querySelector('[role="menu"] [role="alert"]'); const s = e && getComputedStyle(e); return !!s && s.fontSize === "12px" && s.color !== getComputedStyle(document.body).color; })()`));
  check("kotor: popover tetap terbuka, branch tetap main", (await ev(`!!document.querySelector('[role="menu"]')`)) && branchNow() === "main");
  await shot(`${tag}-3-galat-kotor`);
  await key("Escape", "Escape", 27);
  check("kotor: Esc menutup popover galat", Boolean(await waitFor(() => ev(`!document.querySelector('[role="menu"]')`), 3000)));
  git(demo, "checkout", "-q", "--", "a.txt");

  // bersih -> berhasil
  const opened = await openMenu("feat-b");
  console.log("  (menu terbuka:", Boolean(opened), "git status:", JSON.stringify(git(demo, "status", "--short")), ")");
  await click(item("feat-b"));
  check("bersih: ganti ke feat-b berhasil (git)", Boolean(await waitFor(() => branchNow() === "feat-b", 8000)), `${branchNow()} menu=${await ev(`!!document.querySelector('[role="menu"]')`)} alert=${await ev(`document.querySelector('[role="alert"]')?.innerText`)}`);
  check("bersih: baris menampilkan feat-b", Boolean(await waitFor(() => ev(`${trigger}?.innerText.includes("feat-b")`), 8000)));
  await shot(`${tag}-4-ganti-branch`);

  // pilih worktree -> folder berubah
  await openMenu(wtName);
  await click(item(wtName));
  const changed = await waitFor(async () => (await api(`/api/conversations/${id}/work-folder`)).body?.work_folder?.toLowerCase().endsWith("demo-wt"), 8000);
  check("pilih worktree -> PUT work-folder", Boolean(changed));
  check("kartu: pill worktree + cabang feat-wt + folder baru", Boolean(await waitFor(() => ev(`${card}.innerText.includes("worktree") && ${card}.innerText.includes("feat-wt") && ${card}.innerText.includes("demo-wt")`), 8000)));
  await shot(`${tag}-5-worktree`);

  // Connect GitHub -> Catalog, item github tergulir ke tampilan dan tersorot
  await api(`/api/conversations/${id}/work-folder`, { method: "PUT", body: JSON.stringify({ path: demo }) });
  await openChat(id);
  await waitFor(() => ev(`[...${card}.querySelectorAll("button")].some((b) => b.textContent.trim() === "Connect GitHub")`), 8000);
  await click(`[...${card}.querySelectorAll("button")].find((b) => b.textContent.trim() === "Connect GitHub")`);
  check("Connect GitHub membuka Catalog (Skills & tools, L4.4a) dengan item=github", Boolean(await waitFor(() => ev(`location.hash.includes("/skills-tools") && location.hash.includes("tab=catalog") && location.hash.includes("item=github")`), 8000)), await ev(`location.hash`));
  // sorot hanya 1,2 dtk: baca atribut, posisi, dan garis sekaligus dalam satu evaluasi
  const hl = await waitFor(() => ev(`(() => { const el = document.querySelector('[data-catalog-item="github"][data-active]'); if (!el) return null; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.outlineColor === "rgba(0, 0, 0, 0)" ? null : { inView: r.top >= 0 && r.bottom <= window.innerHeight + 1, bottom: r.bottom, outline: s.outlineStyle, color: s.outlineColor, padL: parseFloat(getComputedStyle(el.firstElementChild).paddingLeft) /* L4.8: padding ada di baris dalam */, box: [Math.round(r.left), Math.round(r.top + window.scrollY), Math.round(r.width), Math.round(r.height)].join() }; })()`), 6000); // transisi warna 150ms: tunggu sampai garis tidak lagi transparan
  check("item GitHub tersorot (data-active)", Boolean(hl));
  check("item GitHub terlihat di viewport", hl?.inView === true, JSON.stringify(hl));
  check("sorot item GitHub: garis aksen", hl?.outline === "solid" && hl.color !== "rgba(0, 0, 0, 0)", JSON.stringify(hl));
  check("sorot: jarak dalam >= 8px antara garis dan teks", (hl?.padL ?? 0) >= 8, JSON.stringify(hl));
  await shot(`${tag}-6-connect-github`);
  check("sorot hilang sendiri", Boolean(await waitFor(() => ev(`!document.querySelector('[data-catalog-item="github"]')?.hasAttribute("data-active")`), 4000)));
  const after = await ev(`(() => { const r = document.querySelector('[data-catalog-item="github"]').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + window.scrollY), Math.round(r.width), Math.round(r.height)].join(); })()`);
  check("tata letak tidak bergeser saat sorot hilang", after === hl?.box, `${hl?.box} -> ${after}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.P62_THEMES ?? "light,dark").split(",")) for (const width of (process.env.P62_WIDTHS ?? "1024,1100,1280,1712").split(",").map(Number)) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const f of failed) console.log(`  GAGAL: ${f.name} ${f.detail}`);
process.exit(failed.length ? 1 : 0);
