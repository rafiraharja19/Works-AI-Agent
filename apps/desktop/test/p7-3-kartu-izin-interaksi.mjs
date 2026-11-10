/**
 * Uji kartu izin 7.3 (Approval: command pendek/panjang, file edit) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Percakapan dengan kartu izin tertunda ditambahkan ke DB SEMENTARA (WORKS_DATA_DIR). Jawaban dicegat di klien (dicatat lalu ditolak 500):
 * model tidak dipanggil dan pending tidak habis. "Folder kedua tak bertanya lagi" dijaga tes backend (test_permissions_21_6_1.py), bukan di sini.
 *
 *   node test/p7-3-kartu-izin-interaksi.mjs   (butuh `npm run build` di apps/ui; P73_OUT = folder screenshot)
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
const agentDir = join(repoRoot, "services", "agent");

const dataDir = mkdtempSync(join(tmpdir(), "works-p73-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const seedCards = `
import sys, json, datetime
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
exp = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=9, seconds=45)).strftime("%Y-%m-%dT%H:%M:%SZ")
OPTS = [{"id": "approve", "label": "Allow once", "tone": "primary"}, {"id": "approve_session", "label": "Allow for this chat", "tone": "neutral"}, {"id": "deny", "label": "Deny", "tone": "neutral"}]
def pending(title, text, q):
    questions = [{"multiSelect": False, "options": OPTS, "kind": "approval", "header": "Approval", "expires_at": exp, **q}]
    conv = db.insert("conversations", {"title": title})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
    state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": text}]}, {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": questions}}}]}], "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"]}
    save_pending_tool_call(conv["id"], "ask_user_question", state, questions=questions)
    return conv["id"]
LONG = "\\n".join(["$ErrorActionPreference = 'Stop'", "$root = Join-Path $env:USERPROFILE 'Works'", "", "Write-Host 'Cleaning generated files...'", "if (Test-Path $out) { Remove-Item -Recurse -Force $out }", "npm ci --prefix $root --no-audit --no-fund", "# tests", "python -m pytest $root -q --maxfail=1"] + ["Write-Host 'Step %d'" % i for i in range(17)] + ["Invoke-WebRequest -Uri 'https://templates.example.com/reports/v2/assets/layouts/quarterly/summary-with-charts-and-appendix/default-layout-2026-q4-final-revision-3.json?token=abc123def456ghi789&download=1' -OutFile $out"])
DIFF = "\\n".join(["--- a/src/reports/date.ts", "+++ b/src/reports/date.ts", "@@ -20,4 +20,6 @@", "   if (!value) return null", " ", "-  return parseISO(value)", "+  return parseISO(value, {", '+    in: tz("UTC"),', "+  })", " }"])
shortq = {"question": "Allow Works to do this?\\nRun a command", "tool": "run_shell", "target": "rm -rf build/ && npm run build", "reason": "Deletes generated files before rebuilding.", "detail": {"type": "command", "text": "rm -rf build/ && npm run build"}}
ids = [pending("P73 " + name, "Bangun ulang", shortq) for name in ("short", "once", "session", "deny")]
ids.append(pending("P73 long", "Bangun semua", {"question": "Allow Works to do this?\\nRun a command", "tool": "run_shell", "target": "x", "reason": "Rebuilds all report bundles and downloads the layout template.", "detail": {"type": "command", "text": LONG}}))
ids.append(pending("P73 edit", "Perbaiki tanggal", {"question": "Allow Works to do this?\\nEdit a file", "tool": "edit_file", "target": "src/reports/date.ts", "reason": "Applies the UTC timezone when parsing report dates.", "diff": DIFF, "detail": {"type": "diff", "text": DIFF}}))
print(",".join(ids))
`;
const seedPy = () => execFileSync(python, ["-I", "-c", seedCards], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" }).trim().split("\n").pop().split(",");
let ids = [];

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
const outDir = process.env.P73_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p7-3");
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
const shot = async (name) => writeFileSync(join(outDir, `p7-3-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!document.querySelector("[data-question-card]")`), 30_000);
  await sleep(800);
};
const card = `document.querySelector("[data-question-card]")`;
const block = `${card}.querySelector("[data-detail] .thin")`;
const opt = (n) => `${card}.querySelectorAll("[data-option]")[${n}]`;
const click = async (expr) => {
  const found = await ev(`(() => { const e = ${expr}; if (!e) return false; e.scrollIntoView({ block: "center" }); return true; })()`);
  if (!found) throw new Error(`elemen tidak ada: ${expr}`);
  await sleep(200);
  const [x, y] = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await sleep(250);
};
// Jawaban dicegat di klien (dicatat lalu ditolak 500): model tidak dipanggil dan pending di DB tidak habis.
const hookFetch = () =>
  ev(`(() => { if (window.__sent) return; window.__sent = []; const f = window.fetch; window.fetch = (input, init) => { const body = typeof init?.body === "string" ? init.body : ""; if (body.includes('"selected"')) { window.__sent.push(body); return Promise.resolve(new Response("{}", { status: 500 })); } return f(input, init); }; })()`);
const sent = () => ev(`JSON.stringify(window.__sent ?? [])`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

  // Command pendek
  await openChat(ids[0]);
  const g = await ev(`(() => { const c = ${card}; const cs = getComputedStyle(c); const hd = c.children[1]; const hs = getComputedStyle(hd.firstElementChild); const t = c.querySelector("[role=timer]"); return { radius: cs.borderTopLeftRadius, pad: cs.padding, bw: cs.borderTopWidth, hdFs: hs.fontSize, hdFw: hs.fontWeight, hdIcon: !!hd.querySelector("svg.lucide-terminal"), shield: !!c.querySelector("svg.lucide-shield"), timer: t?.innerText, timerClock: !!t?.querySelector("svg.lucide-clock"), timerColor: getComputedStyle(t).color, mutedColor: getComputedStyle(c.querySelector("p.text-muted-foreground")).color, sep: [...c.children].some((e) => e.tagName === "HR") }; })()`);
  check("kartu: radius 12, padding 14px 16px, hairline", g.radius === "12px" && g.pad === "14px 16px" && parseFloat(g.bw) < 1, JSON.stringify(g));
  check("header 13px berat 400, ikon terminal (bukan Shield), tanpa separator", g.hdFs === "13px" && g.hdFw === "400" && g.hdIcon && !g.shield && !g.sep);
  check("timer 'Expires in m:ss' berikon jam, warna muted (bukan warning)", /^Expires in \d:\d\d$/.test(g.timer) && g.timerClock && g.timerColor === g.mutedColor, `${g.timer} ${g.timerColor} vs ${g.mutedColor}`);
  const b = await ev(`(() => { const e = ${block}; const s = getComputedStyle(e); const row = e.querySelector(".h-5"); const gut = row.firstElementChild; const spans = [...e.querySelectorAll("span")]; return { mh: s.maxHeight, ff: s.fontSize, lh: getComputedStyle(row).height, pb: s.paddingBottom, rad: s.borderTopLeftRadius, bg: s.backgroundColor, cardBg: getComputedStyle(${card}).backgroundColor, gutPos: getComputedStyle(gut).position, rowBb: getComputedStyle(row).borderBottomWidth, sel: getComputedStyle(gut).userSelect, gutBr: getComputedStyle(gut).borderRightWidth, kw: getComputedStyle(spans.find((x) => x.innerText === "rm")).color, flag: getComputedStyle(spans.find((x) => x.innerText === "-rf")).color, prim: getComputedStyle(e.querySelector("span.whitespace-pre")).color }; })()`);
  check("blok: max-height 128, mono 12px, baris 20px, padding-bottom 10, radius 8, latar beda dari kartu, nomor sticky tanpa garis antar baris", b.mh === "128px" && b.ff === "12px" && b.lh === "20px" && b.pb === "10px" && b.rad === "8px" && b.gutPos === "sticky" && b.rowBb === "0px" && b.sel === "none" && parseFloat(b.gutBr) < 1 && b.bg !== b.cardBg, JSON.stringify(b));
  check("syntax: kata kunci beda dari flag dan dari teks biasa", b.kw !== b.flag && b.kw !== b.prim, `${b.kw} ${b.flag} ${b.prim}`);
  const opts = await ev(`[...${card}.querySelectorAll("[data-option]")].map((o) => o.innerText.replace(/\\s+/g, " ").trim())`);
  check("tiga opsi bernomor: Allow once, Allow for this chat, Deny", JSON.stringify(opts) === JSON.stringify(["1 Allow once", "2 Allow for this chat", "3 Deny"]), JSON.stringify(opts));
  check("opsi: hairline radius 8 jarak 6px; tanpa Skip/Next", await ev(`(() => { const o = ${card}.querySelector("[data-option]"); const s = getComputedStyle(o); return parseFloat(s.borderTopWidth) < 1 && s.borderTopLeftRadius === "8px" && getComputedStyle(o.parentElement).rowGap === "6px" && !/Skip|Next/.test(${card}.innerText); })()`));
  await shot(`approval-${tag}`);

  // Tiga opsi mengirim id yang benar
  const ans = ["approve", "approve_session", "deny"];
  for (let i = 0; i < 3; i++) {
    await openChat(ids[i + 1]);
    await hookFetch();
    await click(opt(i));
    await sleep(500);
    const body = await sent();
    check(`klik '${opts[i].slice(2)}' mengirim selected ["${ans[i]}"]`, body.includes(`\\"selected\\":[\\"${ans[i]}\\"]`), body.slice(0, 160));
  }
  await openChat(ids[1]);
  await hookFetch();
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "2", code: "Digit2", text: "2", windowsVirtualKeyCode: 50 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "2", code: "Digit2", windowsVirtualKeyCode: 50 });
  await sleep(500);
  check("angka 2 (kartu terfokus) = Allow for this chat", (await sent()).includes("approve_session"));

  // Command panjang
  await openChat(ids[4]);
  const l = await ev(`(() => { const e = ${block}; const fade = e.parentElement.querySelector("[aria-hidden]"); return { scroll: e.scrollHeight > e.clientHeight, h: e.clientHeight, fade: !!fade && getComputedStyle(fade).height, fadeOp: fade && getComputedStyle(fade).opacity, info: e.parentElement.nextElementSibling.innerText.replace(/\\s+/g, " ") }; })()`);
  check("panjang: menggulir (tinggi 128, minus scrollbar 8), gradien pudar 16px tampil, 'N lines Copy'", l.scroll && l.h >= 120 && l.h <= 128 && l.fade === "16px" && l.fadeOp === "1" && /^\d+ lines Copy$/.test(l.info), JSON.stringify(l));
  await ev(`${block}.scrollTop = 99999`);
  await sleep(300);
  check("gulir ke dasar: gradien hilang", (await ev(`getComputedStyle(${block}.parentElement.querySelector("[aria-hidden]")).opacity`)) === "0");
  await ev(`${block}.scrollTop = 0; ${block}.scrollLeft = 60`);
  await sleep(200);
  check("gulir mendatar: nomor baris tetap di kiri (sticky)", await ev(`(() => { const e = ${block}; const gut = e.querySelector(".h-5").firstElementChild; return Math.abs(gut.getBoundingClientRect().left - e.getBoundingClientRect().left) < 1; })()`));
  await ev(`${block}.scrollLeft = 0`);
  await shot(`long-${tag}`);

  // File edit
  await openChat(ids[5]);
  const d = await ev(`(() => { const c = ${card}; const rows = [...${block}.querySelectorAll(".h-5")]; const bg = (r) => getComputedStyle(r).backgroundColor; return { icon: !!c.querySelector("svg.lucide-file-diff"), hd: c.children[1].innerText.replace(/\\s+/g, " "), addBg: bg(rows.find((r) => r.querySelector("span.text-success-text"))), remBg: bg(rows.find((r) => r.querySelector("span.text-destructive-text"))), ctxBg: bg(rows[0]), sum: ${block}.parentElement.nextElementSibling.innerText.replace(/\\s+/g, " "), nums: rows[2].firstElementChild.innerText.replace(/\\s+/g, " ").trim() }; })()`);
  check("edit: ikon file-diff, 'Edit file' + path, ringkasan '+3 −1 lines Copy'", d.icon && /Edit file src\/reports\/date.ts/.test(d.hd) && d.sum === "+3 −1 lines Copy", JSON.stringify(d));
  check("diff: latar beda untuk tambah/hapus/konteks (konteks polos), nomor lama '22'", d.addBg !== d.ctxBg && d.remBg !== d.ctxBg && d.addBg !== d.remBg && d.ctxBg === "rgba(0, 0, 0, 0)" && d.nums === "22", JSON.stringify(d));
  await shot(`edit-${tag}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  ids = seedPy();
  await sleep(500);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
