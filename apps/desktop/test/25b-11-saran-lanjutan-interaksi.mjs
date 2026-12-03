/**
 * 25b.11 Saran lanjutan: uji interaksi Electron nyata + kecocokan piksel dengan mockup tab "sugg", tema light / dark, lebar 1280 dan 720.
 * WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25b-11-saran-lanjutan-interaksi.mjs docs/status/komparasi/bukti/fase-25b-11   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { diffMetrics, openMockupBrowser } from "./mockup-ukur.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-11"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19254;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-11-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan dengan saran lanjutan (artefak "suggestions" dipulihkan jadi m.suggestions). Data palsu.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Laporan kuartal"})
cid = conv["id"]
artifacts = [{"type": "suggestions", "items": [{"label": "Summarize this into 5 bullet points", "action": "summarize"}, {"label": "Turn it into a table", "action": "table"}, {"label": "Write a short email to the team", "action": "email"}]}]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Analisis berkas ini"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Berkas sudah dianalisis.", "parent_id": u["id"], "artifacts": artifacts})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], cid))
print(cid)
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, mockup: {} };
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi
    }
    await sleep(150);
  }
  return null;
}

const DLG = `document.querySelector('[role="dialog"][aria-label="Suggestions"]')`;
const METRICS = `(d, head, title, row1, row2, kbd, foot, hint, skip, close) => {
  const cs = (el) => getComputedStyle(el);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const h = (el) => n(el.getBoundingClientRect().height);
  return {
    bg: cs(d).backgroundColor, borderW: n(cs(d).borderTopWidth), borderColor: cs(d).borderTopColor, radius: n(cs(d).borderTopLeftRadius),
    headPadT: n(cs(head).paddingTop), headPadL: n(cs(head).paddingLeft), headPadR: n(cs(head).paddingRight), headGap: n(cs(head).columnGap),
    titleSize: n(cs(title).fontSize), titleWeight: cs(title).fontWeight, titleColor: cs(title).color,
    closeW: n(close.getBoundingClientRect().width),
    rowPadT: n(cs(row1).paddingTop), rowPadL: n(cs(row1).paddingLeft), rowGap: n(cs(row1).columnGap), rowSize: n(cs(row1).fontSize), rowColor: cs(row1).color,
    rowH: h(row1), rowBorderW: n(cs(row1).borderTopWidth), rowBorderColor: cs(row1).borderTopColor, row1Bg: cs(row1).backgroundColor, row2Bg: cs(row2).backgroundColor,
    kbdW: n(kbd.getBoundingClientRect().width), kbdH: h(kbd), kbdRadius: n(cs(kbd).borderTopLeftRadius), kbdBg: cs(kbd).backgroundColor, kbdSize: n(cs(kbd).fontSize),
    footPadT: n(cs(foot).paddingTop), footPadL: n(cs(foot).paddingLeft), footBorderW: n(cs(foot).borderTopWidth), hintSize: n(cs(hint).fontSize), hintColor: cs(hint).color,
    skipH: h(skip), skipSize: n(cs(skip).fontSize),
  };
}`;
const OWN = `(row, inp, send) => {
  const cs = (el) => getComputedStyle(el);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const r = (el) => n(el.getBoundingClientRect().height);
  return { rowH: r(row), inpH: r(inp), inpSize: n(cs(inp).fontSize), inpRadius: n(cs(inp).borderTopLeftRadius), inpBorderW: n(cs(inp).borderTopWidth), sendH: r(send), sendBg: cs(send).backgroundColor, sendColor: cs(send).color, sendSize: n(cs(send).fontSize) };
}`;
const MOCKUP_N = `(() => { const d = document.querySelector('#root .sugg'); const rows = d.querySelectorAll('.opt');
  return (${METRICS})(d, d.querySelector('header'), d.querySelector('header span:nth-child(2)'), rows[0], rows[1], rows[0].querySelector('kbd'), d.querySelector('footer'), d.querySelector('footer .hint'), d.querySelector('footer .btn'), d.querySelector('header .ibtn')); })()`;
const APP_N = `(() => { const d = ${DLG}; const rows = d.querySelectorAll('ul > li > button');
  const foot = d.lastElementChild;
  return (${METRICS})(d, d.firstElementChild, d.querySelector('p'), rows[0], rows[1], rows[0].querySelector('kbd'), foot, foot.querySelector('small'), foot.querySelector('button'), d.querySelector('button[aria-label="Close suggestions"]')); })()`;
const MOCKUP_OWN = `(() => { const d = document.querySelector('#root .sugg'); const row = d.querySelectorAll('.opt')[3];
  return (${OWN})(row, row.querySelector('input'), row.querySelector('.btn')); })()`;
const APP_OWN = `(() => { const f = ${DLG}.querySelector('form');
  return (${OWN})(f, f.querySelector('input'), f.querySelector('button[type="submit"]')); })()`;

// Di bawah 768 target sentuh 40px sengaja dipertahankan app (A15): selisih akibatnya dicatat sebagai info, bukan gagal.
const isTouch = (width, app, d) =>
  width < 768 && d.app > d.mockup &&
  ((["closeW", "rowH", "skipH", "sendH"].includes(d.key) && d.app === 40) ||
    // Baris "Something else" = tombol Send 40px + padding 18px + garis.
    (d.key === "rowH" && app.sendH === 40 && Math.abs(d.app - 58.8) <= 0.5));

const mockupBrowser = await openMockupBrowser();
const mockFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 150000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") consoleErrors.push(evt.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "error");
    if (evt.method === "Runtime.exceptionThrown") consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exception");
  });
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  // Saran lanjutan hanya datang lewat stream langsung (tidak dipulihkan dari DB): palsukan respons /api/chat/stream.
  const produce = async () => {
    if (!(await waitFor(() => ev(`!!document.querySelector('[aria-label="Reply to Works…"]')`), 20000))) {
      await shot("debug-sin-composer");
      throw new Error("composer tidak ditemukan: " + (await ev(`location.href + " | " + document.body.innerText.slice(0, 300)`)));
    }
    await sleep(1500);
    await ev(`(() => {
      const real = window.fetch.bind(window);
      const frames = [
        { type: "token", text: "Berkas sudah dianalisis." },
        { type: "artifacts", artifacts: [{ type: "suggestions", items: [{ label: "Summarize this into 5 bullet points", action: "summarize" }, { label: "Turn it into a table", action: "table" }, { label: "Write a short email to the team", action: "email" }] }] },
        { type: "done", conversation_id: ${JSON.stringify(convId)}, message_id: null, model: "fake", route: null, sources: null, web_sources: null, images: null, message: "Berkas sudah dianalisis." },
      ];
      window.__urls = [];
      window.fetch = (url, init) => {
        window.__urls.push(String(url).split("/api/")[1] ?? String(url));
        if (String(url).endsWith("/api/chat/stream")) {
          const body = frames.map((f, i) => "id: " + (i + 1) + "\\ndata: " + JSON.stringify(f) + "\\n\\n").join("");
          window.__sent = true;
          return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
        }
        // Sesudah done aplikasi memuat ulang riwayat dari DB (tanpa saran); tahan agar popover tetap tampil untuk diukur.
        if (window.__sent && ["active-path", "/messages"].some((k) => String(url).split("?")[0].endsWith(k))) return new Promise(() => {});
        return real(url, init);
      };
    })()`);
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    const EDITOR = `document.querySelector('[aria-label="Reply to Works…"]')`;
    for (let k = 0; k < 20 && !(await ev(`${EDITOR}?.textContent.length > 0`)); k += 1) {
      await ev(`${EDITOR}?.focus()`);
      await page.send("Input.insertText", { text: "Analisis berkas ini" });
      await sleep(400);
    }
    await ev(`document.querySelector('button[aria-label="Send"]')?.click()`);
    const ok = await waitFor(() => ev(`!!${DLG}`), 15000);
    if (!ok) {
      await shot("debug-sin-popover");
      console.log("DEBUG:", await ev(`JSON.stringify({ tail: document.body.innerText.replace(/\s+/g, " ").slice(-700), urls: (window.__urls ?? []).slice(-8) })`));
    }
    return ok;
  };
  const ready = await produce();
  check("popover saran tampil", ready);

  for (const theme of ["light", "dark"]) {
    await ev(`(async () => {
      localStorage.setItem("works.theme", ${JSON.stringify(theme)});
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    })()`);
    for (const vp of [{ label: "1280", width: 1280 }, { label: "720", width: 720 }]) {
      const tag = `${theme}/${vp.label}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      await ev(`${DLG}?.scrollIntoView({ block: "center" })`);
      await sleep(150);
      await shot(`${theme}-${vp.label}`);
      const mk = await mockupBrowser.measure({ file: mockFile, hash: `v=sugg&mode=new&w=${vp.label}&theme=${theme}&bare=1`, width: vp.width, expr: MOCKUP_N, shot: join(outDir, `mockup-${theme}-${vp.label}.png`) });
      const app = await ev(APP_N);
      const diffs = diffMetrics(mk, app);
      const diffsInfo = diffs.filter((d) => isTouch(vp.width, app, d));
      const diffsFail = diffs.filter((d) => !diffsInfo.includes(d));
      report.mockup[`${tag}-terbuka`] = { mockup: mk, app, diffs: diffsFail, info: diffsInfo };
      check(`${tag}: keadaan terbuka cocok dengan mockup tab sugg`, diffsFail.length === 0, { gagal: diffsFail, info: diffsInfo });

      // Keadaan "Something else"
      await ev(`[...${DLG}.querySelectorAll('button')].find((b) => b.textContent.includes("Something else"))?.click()`);
      await waitFor(() => ev(`!!${DLG}.querySelector('form input')`), 5000);
      await ev(`(() => { const i = ${DLG}.querySelector('form input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "Translate it into Indonesian"); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      await sleep(150);
      await shot(`${theme}-${vp.label}-own`);
      const mko = await mockupBrowser.measure({ file: mockFile, hash: `v=sugg&mode=new&w=${vp.label}&theme=${theme}&st=own&bare=1`, width: vp.width, expr: MOCKUP_OWN, shot: join(outDir, `mockup-${theme}-${vp.label}-own.png`) });
      const appo = await ev(APP_OWN);
      const diffo = diffMetrics(mko, appo);
      const diffoInfo = diffo.filter((d) => isTouch(vp.width, appo, d));
      const diffoFail = diffo.filter((d) => !diffoInfo.includes(d));
      report.mockup[`${tag}-own`] = { mockup: mko, app: appo, diffs: diffoFail, info: diffoInfo };
      check(`${tag}: keadaan Something else cocok dengan mockup`, diffoFail.length === 0, { gagal: diffoFail, info: diffoInfo });
      await page.send("Page.reload");
      await sleep(1500);
      await produce();
    }
  }

  // Interaksi nyata: ArrowDown memindahkan fokus + sorotan.
  await page.send("Page.reload");
  await sleep(1500);
  await produce();
  await ev(`${DLG}.focus()`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  const focusedText = await ev(`document.activeElement?.textContent ?? ""`);
  check("ArrowDown memindahkan fokus ke baris ke-2", focusedText.includes("Turn it into a table"), focusedText);
  const activeMarks = await ev(`[...${DLG}.querySelectorAll('ul > li > button[data-active]')].map((b) => b.textContent)`);
  check("hanya baris aktif yang tersorot", activeMarks.length === 1 && activeMarks[0].includes("Turn it into a table"), activeMarks);
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-11.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  mockupBrowser.close();
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika masih terkunci sebentar
  }
}

if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
