/**
 * Konfirmasi folder izin di Electron nyata: tambah, naik akses, batal, folder kerja, pindah worktree, dan panggilan langsung ke
 * backend dengan token lokal tanpa bukti. Dialog Windows dipalsukan lewat WORKS_TEST_FOLDER_CONFIRM (1 = Allow, 0 = Cancel),
 * diubah selagi berjalan lewat inspector proses utama. Folder demo dan data seed SEMENTARA.
 *
 *   node test/konfirmasi-folder-interaksi.mjs   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, listTargets, openClient, waitForPage } from "./cdp.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const root = mkdtempSync(join(tmpdir(), "works-konfirmasi-"));
const dataDir = join(root, "data");
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const allowed = join(root, "catatan");
mkdirSync(allowed);
const demo = join(root, "demo");
const wt = join(root, "demo-wt");
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();
execFileSync("git", ["init", "-b", "main", demo], { stdio: "pipe" });
writeFileSync(join(demo, "a.txt"), "satu\n");
git(demo, "add", "a.txt");
git(demo, "commit", "-m", "awal");
git(demo, "worktree", "add", "-b", "feat-wt", wt);

const port = await freePort();
const inspectPort = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_FOLDER_CONFIRM: "0" };
env.WORKS_UI_DIR ??= join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
delete env.WORKS_DISABLE_LOCAL_ACCESS;
const electron = spawn(createRequire(import.meta.url)("electron"), [`--inspect=${inspectPort}`, desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
let main;
async function waitFor(fn, timeout = 15_000) {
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
const mainEnv = (name, value) => main.evaluate(`process.env[${JSON.stringify(name)}] = ${JSON.stringify(value)}`);
const answer = (allow) => mainEnv("WORKS_TEST_FOLDER_CONFIRM", allow ? "1" : "0");
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const send = (method, path, body) => api(path, { method, body: JSON.stringify(body) });
const folders = async () => (await api("/api/permissions/folders")).body.folders;
const accessOf = async (path) => (await folders()).find((f) => basename(f.path).toLowerCase() === basename(path).toLowerCase())?.access ?? null;
const cancelled = async () => (await api("/api/audit?limit=500")).body.entries.filter((e) => e.summary === "konfirmasi folder dibatalkan").length;
/** Menunggu dialog (palsu) benar-benar dijawab Cancel, lalu memberi UI waktu menampilkan galat bila ada. */
async function afterCancel(before) {
  const reached = Boolean(await waitFor(async () => (await cancelled()) > before));
  await sleep(800);
  return reached;
}
const COOLDOWN = 5_500; // jeda sesudah Cancel di folder-confirm.mjs
const noError = () => ev(`![...document.querySelectorAll("[data-sonner-toast]")].some((t) => t.getAttribute("data-type") === "error") && !document.querySelector('main [role="alert"], [data-session-rail] [role="alert"]')`);
async function click(expr) {
  const rect = await waitFor(() => ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`), 8_000);
  if (!rect) throw new Error(`tidak ditemukan: ${expr}`);
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
}
const button = (text, scope = "document") => `[...${scope}.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled)`;

// Klik DOM untuk tombol pane Access: toast sukses menutupinya dari klik koordinat.
const press = async (expr) => {
  if (!(await waitFor(() => ev(`(() => { const el = ${expr}; el?.click(); return !!el; })()`), 8_000))) throw new Error(`tidak ditemukan: ${expr}`);
};
const formOpen = () => ev(`!!document.getElementById("allowed-folder-path")`);

async function submitFolder(path, access) {
  if (!(await formOpen())) await press(button("Add folder"));
  await click(`document.getElementById("allowed-folder-path")`);
  await ev(`document.getElementById("allowed-folder-path").select()`);
  await page.send("Input.insertText", { text: path });
  if (access) {
    const box = `document.querySelector('[role="combobox"][aria-label="Access"]')`;
    await ev(`${box}.click()`);
    await waitFor(() => ev(`!!document.querySelector('[role="option"]')`));
    await ev(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes(${JSON.stringify(access)})).click()`);
    check(`pilihan akses "${access}" terpasang`, Boolean(await waitFor(() => ev(`${box}.textContent.includes(${JSON.stringify(access)})`), 3_000)));
  }
  await press(button("Allow folder"));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  main = await openClient((await listTargets(inspectPort))[0].webSocketDebuggerUrl);
  page = await waitForPage(port);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  console.log("\n== panggilan langsung dengan token lokal ==");
  const [id] = (await api("/api/conversations?limit=1")).body.conversations.map((c) => c.id);
  const work = async () => (await api(`/api/conversations/${id}/work-folder`)).body?.work_folder?.toLowerCase() ?? "";
  const workBefore = await work();
  const forged = { nonce: "a".repeat(32), exp: Math.floor(Date.now() / 1000) + 60, mac: "0".repeat(64) };
  for (const [name, method, path, body] of [
    ["POST folder izin", "POST", "/api/permissions/folders", { path: allowed, access: "readwrite" }],
    ["PUT folder kerja", "PUT", `/api/conversations/${id}/work-folder`, { path: demo }],
  ]) {
    for (const [label, proof] of [["tanpa bukti", undefined], ["bukti palsu", forged]]) {
      const r = await send(method, path, { ...body, proof });
      check(`${name} ${label} ditolak`, r.status === 403 && r.body?.detail?.code === "folder_confirmation_required", `${r.status} ${r.body?.detail?.code}`);
    }
  }
  check("panggilan langsung tidak mengubah apa pun", (await accessOf(allowed)) === null && (await work()) === workBefore);
  check("renderer tidak memegang rahasia", await ev(`!JSON.stringify(window.works).toLowerCase().includes("secret")`));

  console.log("\n== folder izin (pane Access) ==");
  await ev(`location.hash = "#/settings?section=access"`);
  let seen = await cancelled();
  await submitFolder(allowed);
  check("batal tambah: dialog dijawab Cancel", await afterCancel(seen));
  check("batal tambah: folder tidak ditambahkan, formulir tetap terbuka, tanpa galat", (await accessOf(allowed)) === null && (await formOpen()) && (await noError()));
  await sleep(COOLDOWN);
  await answer(true);
  await press(button("Allow folder"));
  check("tambah: folder diizinkan read-only", Boolean(await waitFor(async () => (await accessOf(allowed)) === "read")));
  check("tambah: formulir tertutup", Boolean(await waitFor(async () => !(await formOpen()))));

  await answer(false);
  seen = await cancelled();
  await submitFolder(allowed, "Read and write");
  check("batal naik akses: dialog dijawab Cancel", await afterCancel(seen));
  check("batal naik akses: tetap read, tanpa galat", (await accessOf(allowed)) === "read" && (await noError()));
  await sleep(COOLDOWN);
  await answer(true);
  await press(button("Allow folder"));
  check("naik akses: menjadi readwrite", Boolean(await waitFor(async () => (await accessOf(allowed)) === "readwrite")));

  console.log("\n== folder kerja dan worktree ==");
  // Percakapan seed belum punya folder kerja (tombol Change… belum ada): pasang folder yang sudah readwrite, tanpa dialog.
  await answer(false);
  const covered = await ev(`window.works.desktop.grantFolder(${JSON.stringify({ kind: "work", path: allowed, conversationId: id })})`);
  check("folder kerja di dalam folder izin tidak memunculkan dialog", covered?.ok === true && (await work()).endsWith("\\catatan"), JSON.stringify(covered?.error ?? covered?.cancelled ?? ""));
  const workStart = await work();
  await ev(`(localStorage.setItem("works.sessionRail", "1"), location.hash = "#/chat?c=${id}")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector('[data-session-rail] section[aria-label="Environment"]')`), 30_000);
  await sleep(1_000);
  await ev(`document.querySelectorAll("[data-session-rail] section[aria-label] > div > button[aria-expanded=false]").forEach((b) => b.click())`);
  const card = `document.querySelector('[data-session-rail] section[aria-label="Environment"]')`;
  await mainEnv("WORKS_TEST_PICK_PATH", demo);
  await answer(false);
  seen = await cancelled();
  await click(button("Change…", card));
  check("batal folder kerja: dialog dijawab Cancel", await afterCancel(seen));
  check("batal folder kerja: tidak berubah, tanpa galat", (await work()) === workStart && (await noError()));
  await sleep(COOLDOWN);
  await answer(true);
  await click(button("Change…", card));
  check("folder kerja: berganti ke repo demo", Boolean(await waitFor(async () => (await work()).endsWith("\\demo"))), await work());

  const trigger = `${card}.querySelector('[aria-label="Branch and worktree"]')`;
  const wtItem = `[...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes("demo-wt"))`;
  const pickWorktree = async () => {
    await sleep(500);
    await click(trigger);
    await waitFor(() => ev(`!!${wtItem}`), 8_000);
    await sleep(500); // animasi buka selesai
    await click(wtItem);
  };
  await answer(false);
  seen = await cancelled();
  await pickWorktree();
  check("batal worktree: dialog dijawab Cancel", await afterCancel(seen));
  check("batal worktree: folder tidak berubah, tanpa galat", (await work()).endsWith("\\demo") && (await noError()));
  const noProof = await send("POST", `/api/conversations/${id}/git/worktree`, { path: wt });
  check("POST git/worktree tanpa bukti ditolak", noProof.status === 403 && noProof.body?.detail?.code === "folder_confirmation_required", `${noProof.status} ${noProof.body?.detail?.code}`);
  await sleep(COOLDOWN);
  await answer(true);
  await pickWorktree();
  check("worktree: folder kerja pindah", Boolean(await waitFor(async () => (await work()).endsWith("\\demo-wt"))), await work());
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  main?.close();
  page?.close();
  killProcessTree(electron);
  await sleep(1_500);
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const f of failed) console.log(`  GAGAL: ${f.name} ${f.detail}`);
process.exit(failed.length ? 1 : 0);
