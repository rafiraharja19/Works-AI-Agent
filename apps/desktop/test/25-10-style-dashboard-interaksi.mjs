/**
 * Uji interaksi nyata 25.10 (Dashboard gaya di atas composer) di Electron lewat CDP:
 * - Tema light dan dark (verifikasi data-theme dan warna latar berubah)
 * - Lebar 720, 1280, 1920 (0 horizontal scroll)
 * - Bersama banner batas belanja 22.6-d
 * - Klik chip -> buka kartu melayang -> ubah Terse & Full -> cek statistik nyata + Terse "No estimate yet" + Coding rules "Estimated"
 * - Esc menutup kartu
 * - Cek sinkronisasi ke Settings > Chat (Answer length = Terse, toggle "Show style dashboard" menyembunyikan chip)
 *
 * Data seed SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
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
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-25-10-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

// Seed tambahan di DB sementara: (1) batas belanja bulanan $0.01 agar banner 22.6-d tampil bersama chip gaya,
// (2) baris usage_calls + usage_call_style (level_known=1) untuk Terse, Coding off, dan Coding full agar statistik nyata tampil.
const seedExtra = `
import datetime, os, sqlite3, sys
data_dir = sys.argv[1]
db_path = os.path.join(data_dir, "works.db")
con = sqlite3.connect(db_path)
cur = con.cursor()
now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
today = now[:10]
row = cur.execute("SELECT id FROM conversations ORDER BY updated_at DESC LIMIT 1").fetchone()
conv_id = row[0] if row else "conv-seed"
cur.execute("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('max_usd_per_month', '0.01', ?)", (now,))
cur.execute("UPDATE provider_models SET output_usd_per_mtok = 2.50, input_usd_per_mtok = 0.30 WHERE model_id = 'gemini-2.5-flash'")
if cur.rowcount == 0:
    cur.execute("INSERT OR IGNORE INTO provider_models (model_id, provider_id, remote_name, input_usd_per_mtok, output_usd_per_mtok) VALUES ('gemini-2.5-flash', 'gemini', 'gemini-2.5-flash', 0.30, 2.50)")
calls = [
    (today, conv_id, 1, 1, 'gemini', 'gemini-2.5-flash', 'works', 400, 120, 0.05, 'terse', 'off', 0, 0, 1),
    (today, conv_id, 2, 1, 'gemini', 'gemini-2.5-flash', 'works', 500, 140, 0.05, 'terse', 'off', 0, 0, 1),
    (today, conv_id, 3, 1, 'gemini', 'gemini-2.5-flash', 'works', 800, 1500, 0.08, 'standard', 'off', 0, 1, 1),
    (today, conv_id, 4, 1, 'gemini', 'gemini-2.5-flash', 'works', 800, 420, 0.06, 'standard', 'full', 0, 1, 1),
]
for day, cid, turn_no, call_no, pid, mid, eng, inp, out_tok, cost, rlen, crules, skip, applied, known in calls:
    cur.execute(
        "INSERT INTO usage_calls (day, conversation_id, turn_no, call_no, provider_id, model_id, engine, input_tokens, output_tokens, cost_usd, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (day, cid, turn_no, call_no, pid, mid, eng, inp, out_tok, cost, now),
    )
    uid = cur.lastrowid
    cur.execute(
        "INSERT INTO usage_call_style (usage_call_id, response_length, coding_rules, high_risk_skipped, rules_applied, level_known) VALUES (?, ?, ?, ?, ?, ?)",
        (uid, rlen, crules, skip, applied, known),
    )
con.commit()
con.close()
print(conv_id)
`;
const convId = execFileSync(python, ["-c", seedExtra, dataDir], {
  env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  encoding: "utf8",
}).trim().split(/\r?\n/).pop();

const port = 19100 + Math.floor(Math.random() * 800);
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.STYLE_OUT ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25-10");
mkdirSync(outDir, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

let page;
let theme = "light";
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
const shot = async (name) =>
  writeFileSync(join(outDir, `${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

const mouse = (type, x, y, buttons = 1) =>
  page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function clickAt(x, y) {
  await mouse("mouseMoved", x, y, 0);
  await mouse("mousePressed", x, y);
  await mouse("mouseReleased", x, y, 0);
}
const rectOf = (pick) =>
  ev(`(() => { const el = (${pick}); if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`);

const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await waitFor(() => ev(`document.readyState === "complete"`));
  await sleep(700);
};

const THEME_SET = (t) => `(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}))`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);

  const bgByTheme = {};
  for (theme of ["light", "dark"]) {
    await ev(THEME_SET(theme));
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && document.documentElement.dataset.theme === ${JSON.stringify(theme)}`), 10_000);
    await sleep(400);
    bgByTheme[theme] = await ev(`getComputedStyle(document.body).backgroundColor`);
    check(`tema ${theme} aktif pada data-theme`, (await ev(`document.documentElement.dataset.theme`)) === theme, bgByTheme[theme]);

    for (const width of [720, 1280, 1920]) {
      console.log(`\n== ${theme} ${width} ==`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await go(`#/chat?c=${encodeURIComponent(convId)}`);

      const chipReady = await waitFor(() => ev(`!!document.querySelector('[data-style-chip]')`), 15_000);
      check(`chip dashboard gaya tampil (${theme} ${width})`, !!chipReady);

      const bannerPresent = await waitFor(() => ev(`!!document.querySelector('[data-notice="budget"]')`), 10_000);
      check(`banner 22.6-d muat bersama chip (${theme} ${width})`, !!bannerPresent);

      const noHScroll = await ev(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
      check(`0 horizontal scroll sebelum buka (${theme} ${width})`, !!noHScroll);

      // Klik chip untuk membuka popover
      const chipRect = await rectOf(`document.querySelector('[data-style-chip]')`);
      await clickAt(chipRect.x, chipRect.y);
      const popOpen = await waitFor(() => ev(`!!document.querySelector('[role="dialog"][aria-label="Style dashboard"]')`), 5000);
      check(`klik chip membuka kartu melayang (${theme} ${width})`, !!popOpen);

      const popRect = await rectOf(`document.querySelector('[role="dialog"][aria-label="Style dashboard"]')`);
      check(`kartu melayang muat di viewport (${theme} ${width})`, !!popRect && popRect.left >= 0 && popRect.right <= width + 1 && popRect.w <= 382, JSON.stringify(popRect));

      if (width === 1280 || width === 720) {
        await shot(`style-open-${width}`);
      }

      // Pada light 1280: uji interaksi penuh (ubah Terse + Full, verifikasi No estimate yet & Estimated, Esc, sinkron ke Settings, sembunyikan)
      if (theme === "light" && width === 1280) {
        const terseBtn = await rectOf(`[...document.querySelectorAll('[role="dialog"][aria-label="Style dashboard"] [role="radio"]')].find((e) => e.textContent.trim() === "Terse")`);
        await clickAt(terseBtn.x, terseBtn.y);
        await waitFor(() => ev(`document.querySelector('[data-style-chip]')?.textContent?.includes("Terse")`), 5000);
        check("klik Terse di kartu mengubah label chip", true);

        const fullBtn = await rectOf(`[...document.querySelectorAll('[role="dialog"][aria-label="Style dashboard"] [role="radio"]')].find((e) => e.textContent.trim() === "Full")`);
        await clickAt(fullBtn.x, fullBtn.y);
        await waitFor(() => ev(`document.querySelector('[data-style-chip]')?.textContent?.includes("Rules full")`), 5000);
        check("klik Full di kartu mengubah label chip", true);

        const statsCheck = await waitFor(
          () =>
            ev(`(() => {
              const d = document.querySelector('[role="dialog"][aria-label="Style dashboard"]');
              if (!d) return null;
              const t = d.innerText;
              if (!t.includes("Estimated")) return null;
              return { hasNoEst: t.includes("No estimate yet"), hasEst: t.includes("Estimated"), hasTokens: t.includes("tokens per turn") };
            })()`),
          8000,
        );
        check(
          "Terse tampil No estimate yet (jujur) dan Coding rules tampil Estimated",
          !!statsCheck && statsCheck.hasNoEst && statsCheck.hasEst && statsCheck.hasTokens,
          JSON.stringify(statsCheck),
        );
        await shot("style-active-1280");

        // Tekan Esc untuk menutup kartu
        await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        const closed = await waitFor(() => ev(`!document.querySelector('[role="dialog"][aria-label="Style dashboard"]')`), 5000);
        check("Esc menutup kartu melayang", !!closed);

        // Buka Settings > Chat dan verifikasi satu sumber kebenaran + toggle Show style dashboard
        await go("#/settings?section=chat");
        const settingsTerse = await waitFor(
          () => ev(`[...document.querySelectorAll('[aria-label="Answer length"] [role="radio"]')].find((e) => e.textContent.trim() === "Terse")?.getAttribute("aria-checked") === "true"`),
          8000,
        );
        check("Settings > Chat menampilkan Answer length = Terse (satu sumber kebenaran)", !!settingsTerse);
        await shot("settings-chat-1280");

        const swRect = await rectOf(`document.querySelector('[role="switch"][aria-label="Show style dashboard"]')`);
        await clickAt(swRect.x, swRect.y);
        const swOff = await waitFor(() => ev(`document.querySelector('[role="switch"][aria-label="Show style dashboard"]')?.getAttribute("aria-checked") === "false"`), 5000);
        check("matikan Show style dashboard di Settings", !!swOff);

        await go(`#/chat?c=${encodeURIComponent(convId)}`);
        await sleep(600);
        const chipHidden = await ev(`!document.querySelector('[data-style-chip]')`);
        check("menyembunyikan dashboard menghilangkan chip di chat", !!chipHidden);

        // Nyalakan kembali untuk tema dark
        await go("#/settings?section=chat");
        const swRect2 = await waitFor(() => rectOf(`document.querySelector('[role="switch"][aria-label="Show style dashboard"]')`), 5000);
        await clickAt(swRect2.x, swRect2.y);
        await waitFor(() => ev(`document.querySelector('[role="switch"][aria-label="Show style dashboard"]')?.getAttribute("aria-checked") === "true"`), 5000);
      } else {
        // Tutup kartu melayang dengan Esc
        await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await waitFor(() => ev(`!document.querySelector('[role="dialog"][aria-label="Style dashboard"]')`), 5000);
      }
    }
  }
  check("warna latar light dan dark benar-benar berbeda", bgByTheme.light !== bgByTheme.dark, JSON.stringify(bgByTheme));
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  electron.kill();
  const bad = results.filter((r) => !r.ok);
  writeFileSync(
    join(outDir, "hasil.txt"),
    results.map((r) => `${r.ok ? "OK   " : "GAGAL"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`).join("\n") +
      `\n\n${results.length - bad.length}/${results.length} lulus\n`,
  );
  console.log(`\n${results.length - bad.length}/${results.length} lulus`);
  process.exit(bad.length ? 1 : 0);
}
