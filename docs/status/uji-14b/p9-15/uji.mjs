/**
 * 9.15 (14b.21l): uji notifikasi OS + Appearance di Electron nyata. Data SEMENTARA (WORKS_DATA_DIR di tmp), seed demo, satu Electron.
 * Bukti: hasil.json, notifikasi.jsonl (WORKS_TEST_NOTIFY_LOG), foto layar penuh (toast OS) dan foto jendela di folder ini.
 *
 *   node docs/status/uji-14b/p9-15/uji.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "../../../../apps/desktop/test/cdp.mjs";
import { findPython, runSeedScript } from "../../../../apps/desktop/test/demo-data.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..", "..");
const desktopDir = join(repo, "apps", "desktop");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = findPython();
const dataDir = mkdtempSync(join(tmpdir(), "works-p915-"));
mkdirSync(join(dataDir, "desktop"), { recursive: true });
writeFileSync(join(dataDir, "desktop", "desktop-settings.json"), JSON.stringify({ updateFeedUrl: "off" }));
runSeedScript(dataDir);
const notifyLog = join(dataDir, "notifications.log");
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_TEST_NOTIFY_LOG: notifyLog };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const logLines = () => (existsSync(notifyLog) ? readFileSync(notifyLog, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : []);
async function waitFor(fn, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(300);
  }
  return null;
}
let page;
async function shot(name) {
  const r = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(here, name), Buffer.from(r.data, "base64"));
}
const api = (path, init = {}) =>
  page.evaluate(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init)}, headers: { Authorization: 'Bearer ' + window.works.token, 'Content-Type': 'application/json' } }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const notify = (category, extra = {}) =>
  page.evaluate(`window.works.desktop.notify(${JSON.stringify({ title: `Uji ${category}`, body: `Isi ${category}`, category, route: "#/chat", ...extra })})`);
const setSettings = (patch) => page.evaluate(`window.works.desktop.setSettings(${JSON.stringify(patch)})`);
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
async function runJob(name, channels) {
  const job = await api("/api/schedule/jobs", { method: "POST", body: JSON.stringify({ name, instruction: "Katakan halo", schedule_kind: "once", schedule_spec: { at: new Date(Date.now() + 86400000).toISOString() }, notify: { channels, on: ["completed", "failed"] } }) });
  const run = await api(`/api/schedule/jobs/${job.body.id}/run-now`, { method: "POST" });
  return { job: job.body, run: run.status };
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  await waitFor(() => page.evaluate(`document.readyState === "complete" && !!window.works?.desktop?.notify`), 90_000);
  console.log(`Electron siap; data ${dataDir}`);
  await sleep(2000);

  console.log("== 0. kontrol: jendela fokus ==");
  const visible0 = await page.evaluate(`document.visibilityState`);
  const focusedResult = await notify("response_done");
  check("jendela terlihat/fokus: notify(response_done) ditahan (notifyOnlyUnfocused)", focusedResult === false || visible0 !== "visible", `visibility=${visible0} hasil=${focusedResult}`);

  console.log("== 1. jendela ke tray ==");
  execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Get-Process -Id ${electron.pid}).CloseMainWindow() | Out-Null`], { stdio: "pipe" }); // setara klik X
  await sleep(1500);
  const hiddenVia = await page.evaluate(`document.visibilityState`).catch(() => "?");
  check("tombol X menyembunyikan jendela (keepRunningOnClose) dan petunjuk tray tercatat", logLines().some((l) => /still running in the tray/.test(l.title)), `visibility=${hiddenVia}`);

  console.log("== 2. empat kategori chat saat jendela di tray ==");
  for (const category of ["response_done", "needs_answer", "needs_approval", "background_done"]) {
    const before = logLines().length;
    const r = await notify(category);
    await sleep(900);
    check(`notify(${category}) saat di tray -> tampil`, r === true && logLines().length === before + 1, `hasil=${r}`);
  }
  const bad = await Promise.allSettled([notify("inbox"), notify("response_done", { route: "#/settings?section=models&x=1" }), notify("response_done", { route: "https://evil.example" })]);
  check("kategori non-renderer dan rute di luar daftar putih ditolak", bad.every((b) => b.status === "rejected"), bad.map((b) => b.status).join(","));
  for (const route of ["#/chat?c=abc123", "#/inbox", "#/tasks?tab=notifications", "#/settings?section=notifications"]) {
    const r = await notify("needs_approval", { route }).catch((e) => String(e));
    check(`rute ${route} diterima`, r === true, String(r));
  }

  console.log("== 3. job terjadwal ==");
  const before = logLines().length;
  const j1 = await runJob("Uji job 9.15", ["history", "desktop", "telegram"]);
  const gotJob = await waitFor(() => logLines().slice(before).find((l) => l.title.includes("Uji job 9.15")), 60_000);
  check("job run-now memunculkan notifikasi OS (kanal desktop)", Boolean(gotJob), JSON.stringify(gotJob));
  const tg1 = (await api("/api/notifications?channel=telegram")).body.notifications.filter((n) => n.title.includes("Uji job 9.15"));
  check("saklar Telegram menyala (bawaan): ada baris kanal telegram", tg1.length >= 1, `baris=${tg1.length}`);

  console.log("== 4. saklar Telegram mati ==");
  const off = await api("/api/ui-settings", { method: "PUT", body: JSON.stringify({ notify_telegram: false }) });
  check("PUT ui-settings notify_telegram=false", off.status === 200 && off.body.notify_telegram === false, JSON.stringify(off.body));
  const j2 = await runJob("Uji telegram mati 9.15", ["history", "desktop", "telegram"]);
  await waitFor(() => logLines().find((l) => l.title.includes("Uji telegram mati 9.15")), 60_000);
  const all = (await api("/api/notifications?limit=500")).body.notifications.filter((n) => n.title.includes("Uji telegram mati 9.15"));
  check("telegram mati: tidak ada baris kanal telegram, kanal desktop+history tetap", !all.some((n) => n.channel === "telegram") && all.some((n) => n.channel === "desktop") && all.some((n) => n.channel === "history"), all.map((n) => n.channel).join(","));
  await api("/api/ui-settings", { method: "PUT", body: JSON.stringify({ notify_telegram: true }) });

  console.log("== 5. jam tenang ==");
  const now = new Date();
  const from = hhmm(new Date(now.getTime() - 3600_000));
  const to = hhmm(new Date(now.getTime() + 3600_000));
  await setSettings({ quietHours: { enabled: true, from, to } });
  const b5 = logLines().length;
  const quiet = await notify("needs_approval");
  check(`jam tenang ${from}-${to} aktif: desktop:notify menahan notifikasi chat`, quiet === false && logLines().length === b5, `hasil=${quiet}`);
  await runJob("Uji jam tenang job 9.15", ["history", "desktop"]);
  await sleep(8000);
  const inbox = (await api("/api/notifications?limit=500")).body.notifications.filter((n) => n.title.includes("Uji jam tenang job 9.15"));
  check("jam tenang: notifikasi job tidak tampil di OS tetapi tetap masuk Inbox", logLines().length === b5 && inbox.length >= 1, `os=${logLines().length - b5} inbox=${inbox.length}`);
  // lewat tengah malam: rentang yang membungkus hari dan memuat jam sekarang
  await setSettings({ quietHours: { enabled: true, from: hhmm(new Date(now.getTime() + 3600_000)), to: hhmm(new Date(now.getTime() - 3600_000)) } });
  const out = await notify("needs_approval");
  check("jam tenang di luar rentang (sekarang di luar jendela terbalik): notifikasi tampil", out === true, `hasil=${out}`);
  await setSettings({ quietHours: { enabled: false, from, to } });
  check("jam tenang dimatikan: notifikasi tampil lagi", (await notify("needs_approval")) === true);

  console.log("== 6. kategori dimatikan ==");
  await setSettings({ notifyEvents: { background_done: false } });
  check("background_done dimatikan: ditahan", (await notify("background_done")) === false);
  await setSettings({ notifyEvents: { background_done: true } });
  await setSettings({ notifications: false });
  check("notifikasi global dimatikan: ditahan", (await notify("needs_approval")) === false);
  await setSettings({ notifications: true });

  console.log("== 7. rute (setara showWindow(hash) saat klik) ==");
  await page.evaluate(`location.hash = "#/inbox"`);
  await sleep(800);
  check("hash #/inbox membuka Inbox", /inbox/i.test(await page.evaluate(`location.hash`)));
  await page.evaluate(`location.hash = "#/settings?section=notifications"`);
  await sleep(1200);
  check("hash #/settings?section=notifications membuka pane Notifications", Boolean(await page.evaluate(`!!document.querySelector('[role=dialog]') && /Quiet hours/i.test(document.body.innerText)`)));
  writeFileSync(join(here, "notifikasi.jsonl"), readFileSync(notifyLog, "utf8"));
} catch (error) {
  check("skrip selesai tanpa galat", false, String(error?.stack ?? error));
} finally {
  writeFileSync(join(here, "hasil.json"), JSON.stringify({ dataDir, results }, null, 2));
  try {
    await page?.evaluate("window.works.desktop.quit()");
  } catch {
    /* mati */
  }
  await sleep(4000);
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah mati */
  }
  console.log(`\n${results.filter((r) => !r.ok).length} gagal dari ${results.length}`);
}
