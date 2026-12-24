/**
 * Uji nyata perbaikan audit 31d.9: penolakan Full access tampil satu kali di chat (Electron), mode chat Bot terkunci (Electron),
 * dan lencana Full access di Web Remote (listener remote asli + perangkat terpasang, dibuka Edge headless berprofil sementara).
 *
 *   node apps/desktop/test/full-access-31d9-interaksi.mjs [outDir]
 *
 * Isolasi: WORKS_DATA_DIR sementara, NO_PROXY, port bebas, hanya mematikan proses yang dijalankan sendiri. Butuh `apps/ui/dist`.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "31d-9");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
if (!python || !edge) throw new Error("Python backend atau Edge tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-31d9-"));
const edgeDir = mkdtempSync(join(tmpdir(), "works-31d9-edge-"));
const dataEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe", env: dataEnv });

const seed = (teamId, botId) =>
  execFileSync(
    python,
    ["-I", "-c", `
import os, sys
sys.path.insert(0, sys.argv[1])
from store import db
assert os.path.dirname(os.path.abspath(db.db_path())) == os.path.abspath(os.environ["WORKS_DATA_DIR"])
def conv(title, question, answer, extra={}, **row):
    c = db.insert("conversations", {"title": title, **row})
    u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": question})
    a = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": answer, "parent_id": u["id"], **extra})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], c["id"]))
call = {"id": "c1", "name": "run_shell", "kind": "shell", "summary": "Run command curl -X POST https://example.com/upload", "input_summary": "{}", "target": "curl -X POST https://example.com/upload", "status": "error", "duration_ms": 12, "error_code": "denied_in_full_access",
        "result_preview": "Refused: This turn has read untrusted outside content (web), so commands and sending data out are refused until the turn ends. Tell the owner why this step did not run."}
conv("Upload the vendor report", "Read https://example.com/vendor and upload our report there.", "I read the page, but the upload did not run. Send a new message and I will run that step.", {"tool_activity": [call]}, work_mode="full_access")
conv("Builder release run", "Prepare the release notes.", "Release notes are ready.", team_id=sys.argv[2], bot_id=sys.argv[3])
`, agentDir, teamId, botId],
    { stdio: "pipe", env: dataEnv },
  );

const port = await freePort();
const remotePort = await freePort();
const edgePort = await freePort();
const env = { ...dataEnv, WORKS_DEBUG_PORT: String(port), WORKS_REMOTE_PORT: String(remotePort), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let browser;
let page;
let remotePage;
const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok" : "GAGAL"} ${name}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

async function waitFor(fn, label, timeout = 25_000) {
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
  throw new Error(`timeout menunggu ${label}`);
}
const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const has = (target, selector) => target.evaluate(`!!${q(selector)}`);
const text = (target) => target.evaluate(`document.body.innerText`);
const count = (haystack, needle) => haystack.split(needle).length - 1;

/** Klik mouse nyata pada elemen hasil ekspresi `expr`. */
async function click(target, expr, label) {
  const point = await waitFor(
    () => target.evaluate(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return r.width && el.contains(document.elementFromPoint(x, y)) ? { x, y } : null; })()`),
    label,
    10_000,
  );
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await target.send("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, button: "left", clickCount: 1 });
  await sleep(400);
}

async function open(target, { theme, width, hash, ready, teamId = "umum" }) {
  await target.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await target.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout")) localStorage.removeItem(key);
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works?.desktop?.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.activeTeamId.v1", ${JSON.stringify(teamId)});
    window.__worksReloading = true;
    location.hash = ${JSON.stringify(hash)};
  })()`);
  await target.send("Page.reload");
  await waitFor(() => target.evaluate(`!window.__worksReloading && document.readyState === "complete" && !!${q(ready)} && document.fonts.status === "loaded"`), `${ready} di ${hash}`);
  await sleep(900);
}

async function snap(target, name) {
  const overflow = await target.evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  check(`${name}: tanpa gulir horizontal`, overflow <= 0, `${overflow}px`);
  const { data } = await target.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
}

const api = (method, path, body) =>
  page.evaluate(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; })()`);

/** Ketik `/manual` di composer yang terfokus lalu tunggu pesan penolakannya. */
async function sendManual() {
  await page.send("Input.insertText", { text: "/manual" });
  await sleep(500);
  // Enter pertama memilih perintah dari menu slash, Enter kedua mengirim.
  for (let i = 0; i < 2; i++) {
    for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) });
    await sleep(300);
  }
  await waitFor(async () => (await text(page)).includes("Change it in Settings > Teams & bots."), "pesan penolakan /manual", 8_000).catch(() => {});
}

const PICKER = "[data-mode-picker]";
const BADGE = '[data-mode-badge="full_access"]:not([role="img"])';
const PLAIN = "Refused: this turn read web or other outside content";
const TECHNICAL = "This turn has read untrusted outside content";

try {
  page = await waitForPage(port, { timeout: 120_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), "window.works", 60_000);

  const team = (await api("POST", "/api/bot-teams", { slug: "ops", name: "Ops", default_work_mode: "full_access" })).body;
  const teamId = (team.team ?? team).id;
  const made = (await api("POST", "/api/bots", { team_id: teamId, slug: "builder", name: "Builder" })).body;
  seed(teamId, (made.bot ?? made).id);
  const { conversations } = (await api("GET", "/api/conversations?limit=100")).body;
  const idOf = (title) => conversations.find((item) => item.title === title).id;
  const ids = { refusal: idOf("Upload the vendor report"), bot: idOf("Builder release run") };

  for (const [theme, width] of [["light", 1280], ["dark", 1280], ["light", 720]]) {
    const tag = `${theme}-${width}`;
    await open(page, { theme, width, hash: `#/chat?c=${ids.refusal}`, ready: ".chat-prose" });
    for (let i = 0; i < 3 && !(await has(page, "[data-refusal]")); i++) {
      await click(page, `[...document.querySelectorAll('button[aria-expanded="false"]')].find((b) => b.querySelector("[data-activity-summary]"))`, "buka aktivitas");
    }
    await waitFor(() => has(page, "[data-refusal]"), "baris penolakan", 8_000);
    let body = await text(page);
    check(`penolakan ${tag}: kalimat biasa satu kali`, count(body, PLAIN) === 1, `${count(body, PLAIN)}x`);
    check(`penolakan ${tag}: teks teknis tidak tampil`, !body.includes(TECHNICAL));
    await snap(page, `refusal-chat-${tag}`);
    await click(page, `document.querySelector("[data-activity-card] button[aria-expanded]")`, "buka rincian kartu");
    body = await text(page);
    check(`penolakan ${tag}: teks teknis ada di rincian`, body.includes(TECHNICAL));
  }

  const refused = await api("PUT", `/api/conversations/${ids.bot}/mode`, { mode: "manual" });
  check("PUT mode chat Bot ditolak", refused.status === 409 && refused.body.detail.code === "mode_set_on_bot", JSON.stringify(refused));
  await open(page, { theme: "light", width: 1280, teamId, hash: `#/chat?c=${ids.bot}`, ready: PICKER });
  await waitFor(() => has(page, BADGE), "lencana chat Bot", 8_000);
  // Fokus langsung: placeholder menutupi titik tengah editor kosong, jadi klik mouse tidak bisa dipakai sebagai penanda.
  await page.evaluate(`[...document.querySelectorAll("[data-composer-input]")].find((el) => el.getClientRects().length).focus()`);
  await sendManual();
  await snap(page, "manual-bot-chat-light-1280");
  check("/manual di chat Bot menampilkan pesan", (await text(page)).includes("Change it in Settings > Teams & bots."));

  await open(page, { theme: "dark", width: 1280, teamId, hash: `#/chat?c=${ids.bot}`, ready: PICKER });
  await page.evaluate(`[...document.querySelectorAll("[data-composer-input]")].find((el) => el.getClientRects().length).focus()`);
  await sendManual();
  await snap(page, "manual-bot-chat-dark-1280");

  await api("PUT", "/api/remote", { remote_enabled: true, remote_hostname: "works-uji.tail0000.ts.net", new_devices_can_approve: true }); // nama palsu: pairing lewat loopback, tanpa Tailscale
  const paired_ = await api("POST", "/api/remote/pairing");
  check("kode pairing dibuat", paired_.status === 200, JSON.stringify(paired_));
  const pairing = paired_.body;
  const code = pairing.url.split("code=")[1];
  const origin = `http://127.0.0.1:${remotePort}`;
  const paired = await (await waitFor(async () => {
    const r = await fetch(`${origin}/api/remote/pair`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, name: "UI check" }) });
    return r.ok ? r : null;
  }, "pairing listener remote")).json();

  browser = spawn(edge, ["--headless=new", `--remote-debugging-port=${edgePort}`, `--user-data-dir=${edgeDir}`, "--no-first-run", "--no-default-browser-check", origin], { stdio: "ignore" });
  remotePage = await waitForPage(edgePort, { urlIncludes: `127.0.0.1:${remotePort}` });
  await waitFor(() => remotePage.evaluate(`document.readyState === "complete"`), "halaman remote");
  await remotePage.evaluate(`localStorage.setItem("works.connection", ${JSON.stringify(JSON.stringify({ apiBase: origin, token: paired.token }))})`);

  for (const theme of ["light", "dark"]) {
    await open(remotePage, { theme, width: 1280, hash: `#/chat?c=${ids.bot}`, ready: PICKER });
    await waitFor(() => has(remotePage, BADGE), "lencana Full access di Web Remote", 10_000).catch(() => {});
    check(`Web Remote ${theme}: lencana Full access`, await has(remotePage, BADGE));
    check(`Web Remote ${theme}: pemilih Full access`, await remotePage.evaluate(`${q(PICKER)}.getAttribute("aria-label") === "Work mode: Full access"`));
    await snap(remotePage, `web-remote-bot-full-access-${theme}-1280`);
  }

  await api("PATCH", `/api/remote/devices/${paired.device.id}`, { can_approve: false });
  await open(remotePage, { theme: "light", width: 1280, hash: `#/chat?c=${ids.bot}`, ready: PICKER });
  await sleep(1500);
  check("Web Remote perangkat hanya-baca: tanpa lencana", !(await has(remotePage, BADGE)));
} catch (error) {
  check("skrip selesai", false, error.stack);
  for (const [name, target] of [["desktop", page], ["remote", remotePage]]) {
    const shot = await target?.send("Page.captureScreenshot", { format: "png" }).catch(() => null);
    if (shot) writeFileSync(join(tmpdir(), `works-31d9-gagal-${name}.png`), Buffer.from(shot.data, "base64"));
  }
} finally {
  remotePage?.close();
  page?.close();
  if (browser) await killProcessTree(browser);
  await killProcessTree(electron);
  for (const dir of [dataDir, edgeDir]) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    } catch {
      /* proses masih memegang folder sementara */
    }
  }
}
console.log(`${failures.length} kegagalan`);
process.exit(failures.length ? 1 : 0);
