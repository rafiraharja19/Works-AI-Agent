/**
 * 25b.0 Bingkai artefak (K-1) + kartu aksi bg-card + Card size: uji interaksi Electron nyata, tema light / dark / tasku-light,
 * lebar 1280 dan 720. WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25b-0-bingkai-artefak-interaksi.mjs docs/status/komparasi/bukti/fase-25b-0   (butuh `npm run build -w @works/ui`)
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-0"));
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

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-0-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan: tabel, grafik, KPI (ber-frame) + kartu hasil berkas (bg-card). Data palsu.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Laporan kuartal"})
cid = conv["id"]
fdir = db.files_dir() / "ai-generated" / cid
fdir.mkdir(parents=True, exist_ok=True)
md = "# Ringkasan\\n\\nAngka kuartal."
(fdir / "ringkasan.md").write_text(md, encoding="utf-8")
artifacts = [
    {"type": "table", "title": "Sales by region", "columns": ["Region", "Q1", "Q2"], "rows": [["North", "120", "140"], ["South", "98", "110"], ["West", "76", "90"]]},
    {"type": "chart", "title": "Monthly revenue", "chart_kind": "bar", "categories": ["Jan", "Feb", "Mar", "Apr"], "series": [{"name": "Revenue", "values": [12, 18, 15, 22]}]},
    {"type": "kpi-card", "title": "Key metrics", "items": [{"label": "Revenue", "value": "$48k", "change": "+12%", "trend": "up"}, {"label": "Churn", "value": "3%", "trend": "down"}]},
    {"type": "file", "name": "ringkasan.md", "storage_path": f"ai-generated/{cid}/ringkasan.md", "mime_type": "text/markdown", "size": len(md.encode("utf-8"))},
]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Ringkas penjualan kuartal ini"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Berikut ringkasannya.", "parent_id": u["id"], "artifacts": artifacts})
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
const report = { checks: {}, geometry: {} };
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

// Ukuran bingkai: padding kepala dan isi, ukuran judul, ukuran font code (harus tetap), padding isi ganda.
const measure = `(() => {
  const px = (v) => Math.round(parseFloat(v) * 10) / 10;
  const blocks = [...document.querySelectorAll('[data-chat-block]')].map((el) => {
    const header = el.querySelector(':scope > header');
    const body = el.querySelector(':scope > [data-chat-block-body]');
    const h3 = header?.querySelector('h3');
    const hs = header ? getComputedStyle(header) : null;
    const bs = body ? getComputedStyle(body) : null;
    const first = body?.firstElementChild ? getComputedStyle(body.firstElementChild) : null;
    return {
      type: el.dataset.chatBlock,
      head: hs ? [px(hs.paddingTop), px(hs.paddingLeft)] : null,
      body: bs ? [px(bs.paddingTop), px(bs.paddingLeft)] : null,
      bodyTopBorder: bs ? px(bs.borderTopWidth) : null,
      innerPad: first ? px(first.paddingLeft) : null,
      title: h3 ? px(getComputedStyle(h3).fontSize) : null,
      bg: getComputedStyle(el).backgroundColor,
    };
  });
  const file = document.querySelector('[data-file-result]');
  const codeSize = px(getComputedStyle(document.documentElement).getPropertyValue('--code-font-size') || '0');
  return {
    blocks,
    fileBg: file ? getComputedStyle(file).backgroundColor : null,
    pageBg: getComputedStyle(document.body).backgroundColor,
    codeSize,
    hScroll: document.documentElement.scrollWidth > window.innerWidth,
  };
})()`;

// Banding mockup (tab "0 Bingkai"): kunci sama di kedua sisi; angka toleransi 0,5 px, warna harus persis.
const FRAME_METRICS = `(card, head, ic, h3, tl, body, page) => {
  const cs = (el) => getComputedStyle(el);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  return {
    cardBg: cs(card).backgroundColor, cardBorderW: n(cs(card).borderTopWidth), cardBorderColor: cs(card).borderTopColor, cardRadius: n(cs(card).borderTopLeftRadius),
    headPadT: n(cs(head).paddingTop), headPadL: n(cs(head).paddingLeft), headGap: n(cs(head).columnGap),
    iconW: n(ic.getBoundingClientRect().width), iconColor: cs(ic).color,
    titleSize: n(cs(h3).fontSize), titleWeight: cs(h3).fontWeight, titleColor: cs(h3).color,
    typeSize: n(cs(tl).fontSize), typeColor: cs(tl).color,
    bodyPadT: n(cs(body).paddingTop), bodyPadL: n(cs(body).paddingLeft), bodyLineW: n(cs(body).borderTopWidth), bodyLineColor: cs(body).borderTopColor,
    pageBg: cs(page).backgroundColor,
  };
}`;
const MOCKUP_FRAME = `(() => { const card = document.querySelector('#root section.ab'), head = card.querySelector(':scope > header');
  return (${FRAME_METRICS})(card, head, head.querySelector('.ic'), head.querySelector('h3'), head.querySelector('.tl'), card.querySelector(':scope > .sec'), document.querySelector('.stagechat')); })()`;
// Kepala kartu kpi-card: isinya ber-padding seperti .sec mockup (tabel/grafik flush menempel tepi).
const APP_FRAME = `(() => { const card = document.querySelector('[data-chat-block="kpi-card"]'), head = card.querySelector(':scope > header');
  return (${FRAME_METRICS})(card, head, head.querySelector('svg'), head.querySelector('h3'), head.querySelector('h3 + span'), card.querySelector(':scope > [data-chat-block-body]'), document.body); })()`;
const mockupBrowser = await openMockupBrowser();
report.mockup = {};

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 60000);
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
  const ready = await waitFor(() => ev(`document.querySelectorAll('[data-chat-block]').length >= 3 && !!document.querySelector('[data-file-result]')`), 30000);
  check("tiga artefak ber-frame + kartu berkas tampil", ready);

  for (const theme of ["light", "dark", "tasku-light"]) {
    await ev(`(async () => {
      localStorage.setItem("works.theme", ${JSON.stringify(theme)});
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    })()`);
    for (const vp of [{ label: "1280", width: 1280 }, { label: "720", width: 720 }]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      const m = await ev(measure);
      report.geometry[`${theme}-${vp.label}`] = m;
      const framed = m.blocks.filter((b) => ["table", "chart", "kpi-card"].includes(b.type));
      check(`${theme}/${vp.label}: kepala 10/14, isi 10/14 di bawah garis rambut`, framed.length >= 3 && framed.every((b) => b.head?.[0] === 10 && b.head?.[1] === 14 && b.body?.[0] === 10 && b.body?.[1] === 14 && b.bodyTopBorder > 0), framed);
      check(`${theme}/${vp.label}: judul 15 px (text-headline)`, framed.every((b) => b.title === 15), framed.map((b) => b.title));
      check(`${theme}/${vp.label}: tanpa padding ganda di isi`, framed.every((b) => !b.innerPad), framed.map((b) => b.innerPad));
      check(`${theme}/${vp.label}: kartu berkas bg-card beda dari latar halaman`, m.fileBg && m.fileBg !== m.pageBg, { fileBg: m.fileBg, pageBg: m.pageBg });
      check(`${theme}/${vp.label}: tanpa scroll horizontal`, !m.hScroll);
      if (theme !== "tasku-light") {
        await ev(`document.querySelector('[data-chat-block]')?.scrollIntoView({ block: "start" })`);
        await sleep(150);
        await shot(`${theme}-${vp.label}`);
        const mk = await mockupBrowser.measure({
          file: join(repoRoot, "docs", "design", "mockup-komponen-chat.html"),
          hash: `v=frame&mode=new&w=${vp.label}&theme=${theme}&bare=1`,
          width: vp.width,
          expr: MOCKUP_FRAME,
          shot: join(outDir, `mockup-${theme}-${vp.label}.png`),
        });
        const app = await ev(APP_FRAME);
        const diffs = diffMetrics(mk, app);
        report.mockup[`${theme}-${vp.label}`] = { mockup: mk, app, diffs };
        check(`${theme}/${vp.label}: bingkai cocok dengan mockup tab 0 Bingkai`, diffs.length === 0, diffs);
      }
    }
  }

  // Card size: Small dan Large lewat setAppearance nyata (atribut + localStorage), code font size tetap.
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const base = await ev(measure);
  const expect = { small: { pad: [6, 10], title: 13 }, large: { pad: [12, 18], title: 17 } };
  for (const size of ["small", "large"]) {
    await ev(`(() => {
      const raw = JSON.parse(localStorage.getItem("works.appearance") || "{}");
      raw.cardSize = ${JSON.stringify(size)};
      localStorage.setItem("works.appearance", JSON.stringify(raw));
      document.documentElement.setAttribute("data-card-size", ${JSON.stringify(size)});
    })()`);
    await sleep(250);
    const m = await ev(measure);
    report.geometry[`card-${size}`] = m;
    const framed = m.blocks.filter((b) => ["table", "chart", "kpi-card"].includes(b.type));
    const e = expect[size];
    check(`Card size ${size}: padding ${e.pad.join("/")}, judul ${e.title}`, framed.every((b) => b.head?.[0] === e.pad[0] && b.head?.[1] === e.pad[1] && b.body?.[0] === e.pad[0] && b.title === e.title), framed);
    check(`Card size ${size}: --code-font-size tetap`, m.codeSize === base.codeSize, { base: base.codeSize, now: m.codeSize });
    await ev(`document.querySelector('[data-chat-block]')?.scrollIntoView({ block: "start" })`);
    await sleep(150);
    await shot(`tasku-light-1280-card-${size}`);
  }
  // Muat ulang: theme-init.js memasang data-card-size dari localStorage sebelum React.
  await page.send("Page.reload");
  await sleep(500);
  await waitFor(() => ev(`document.querySelectorAll('[data-chat-block]').length >= 3`), 30000);
  const sizeAfter = await waitFor(() => ev(`document.documentElement?.getAttribute("data-card-size")`), 10000);
  check("theme-init memasang data-card-size setelah muat ulang", sizeAfter === "large", sizeAfter);
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-0.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
