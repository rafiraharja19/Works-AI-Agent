/**
 * 25b.4 Kuis: bandingkan ukuran kuis di aplikasi Electron nyata dengan mockup tab 13 (quiz), tema light dan dark, lebar 1280 dan 720.
 * WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25b-4-kuis-interaksi.mjs docs/status/komparasi/bukti/fase-25b-16   (butuh `npm run build -w @works/ui`)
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-16"));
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

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-4-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan: empat kuis (belum dijawab, salah, benar, skor). Data palsu.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Kuis git"})
cid = conv["id"]
def quiz(title, n):
    qs = []
    for i in range(n):
        qs.append({"id": f"q{i}", "prompt": "Which command shows the files changed since the last commit?",
          "options": [{"id": "a", "text": "git log", "rationale": "git log lists past commits, not changes that are not committed yet."}, {"id": "b", "text": "git status"}, {"id": "c", "text": "git branch"}, {"id": "d", "text": "git fetch"}],
          "correct_option_id": "b", "explanation": "git status compares the working folder with the last commit and lists changed, staged, and new files.", "hint": "Think of the current state."})
    return {"type": "quiz", "title": title, "questions": qs}
def score_quiz(): # soal dan jawaban = baris skor mockup; jawaban benar selalu opsi kedua
    rows = [("Which command shows the files changed…", "git status"), ("How do you create a new branch?", "git switch -c"),
            ("What does git fetch do?", "Downloads without merging"), ("How do you undo the last commit but keep changes?", "git reset --soft HEAD~1")]
    return {"type": "quiz", "title": "Git basics", "questions": [{"id": f"s{i}", "prompt": p, "options": [{"id": "a", "text": "git log"}, {"id": "b", "text": a}], "correct_option_id": "b", "explanation": "x"} for i, (p, a) in enumerate(rows)]}
artifacts = [quiz("Quiz one", 4), quiz("Quiz two", 4), quiz("Quiz three", 4), score_quiz()]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Quiz me on git"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Here you go.", "parent_id": u["id"], "artifacts": artifacts})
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
  // Foto pancingan: jendela di latar baru memajukan animasi saat frame diminta (sapaan "Hi there" tertinggal setengah pudar).
  await page.send("Page.captureScreenshot", { format: "png" });
  await sleep(700);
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

// Metrik satu elemen; kunci sama di mockup dan aplikasi, angka toleransi 0,5 px, warna harus persis.
const MET = `(el) => { const cs = getComputedStyle(el), n = (v) => Math.round(parseFloat(v) * 10) / 10; return {
  h: n(el.getBoundingClientRect().height), padT: n(cs.paddingTop), padL: n(cs.paddingLeft), gap: cs.columnGap === "normal" ? 0 : n(cs.columnGap),
  fs: n(cs.fontSize), fw: cs.fontWeight, color: cs.color, bg: cs.backgroundColor, radius: Math.min(n(cs.borderTopLeftRadius), 999) }; }`;
// Baris selebar kartu: jarak tepi baris ke tepi kartu dan tebal garis atas.
const PUT = `const M = ${MET}, out = {}, put = (p, el) => { const o = M(el); for (const k in o) out[p + "." + k] = o[k]; };
  const GAP = (a, b) => Math.round((b.getBoundingClientRect().top - a.getBoundingClientRect().bottom) * 10) / 10;
  const GEO = (card, row) => { const c = card.getBoundingClientRect(), r = row.getBoundingClientRect(), n = (v) => Math.round(v * 10) / 10;
    out.insetL = n(r.left - c.left); out.insetR = n(c.right - r.right); out.line = n(parseFloat(getComputedStyle(row).borderTopWidth)); };`;

const MOCKUP_EXPR = (state) => `(() => { ${PUT}
  const root = document.querySelector('#root section.ab'); const st = ${JSON.stringify(state)};
  if (st === "score") {
    put("score", [...root.querySelectorAll('.sec div')].find((d) => d.style.fontSize === "20px"));
    const rows = root.querySelectorAll('.r'); put("row0", rows[0]); put("row2", rows[2]); put("ans0", rows[0].querySelector('small')); put("ans2", rows[2].querySelector('small')); out.answers = [...rows].map((r) => r.querySelector('small').textContent).join(" | ");
    out.scoreText = [...root.querySelectorAll('.sec div')].find((d) => d.style.fontSize === "20px").textContent;
    out.titles = [...rows].map((r) => r.querySelector('b').textContent.replace("…", "")).join(" | ");
    put("scoresec", root.querySelector('.sec')); put("title0", rows[0].querySelector('b')); put("foot", root.querySelector('.foot')); GEO(root, rows[0]); put("review", rows[2].querySelector('.btn')); put("retry", root.querySelector('.foot .btn'));
    return out; }
  put("qtop", root.querySelector('.qtop span')); put("bar", root.querySelector('.bar'));
  out.fill = Math.round(root.querySelector('.bar i').getBoundingClientRect().width / root.querySelector('.bar').getBoundingClientRect().width * 100);
  put("prompt", root.querySelector('h4')); const opts = root.querySelectorAll('.qopt');
  put("opt1", opts[1]); put("key1", opts[1].querySelector('kbd')); put("opt2", opts[2]); put("key2", opts[2].querySelector('kbd'));
  const secs = root.querySelectorAll('.sec'); put("qsec", secs[0]); put("foot", root.querySelector('.foot')); GEO(root, opts[0]);
  if (st !== "q") { put("opt0", opts[0]); put("key0", opts[0].querySelector('kbd')); put("answersec", secs[1]); put("callout", root.querySelector('.callout')); put("explain", secs[1].querySelector('p'));
    out.calloutText = root.querySelector('.callout').textContent.trim(); out.explainText = secs[1].querySelector('p').textContent.trim(); out.calloutGap = GAP(root.querySelector('.callout'), secs[1].querySelector('p')); }
  else { put("hintsec", secs[1]); put("hint", secs[1].querySelector('.btn')); out.hintText = secs[1].querySelector('.btn').textContent.replace("\u{1F4A1}", "").trim(); }
  put("next", root.querySelector('.foot .btn')); return out; })()`;

const APP_EXPR = (idx, state) => `(() => { ${PUT}
  const root = document.querySelectorAll('[data-chat-block="quiz"]')[${idx}]; const st = ${JSON.stringify(state)};
  const q = (s) => root.querySelector('[data-quiz="' + s + '"]'), qa = (s) => root.querySelectorAll('[data-quiz="' + s + '"]');
  if (st === "score") { put("score", q("score")); const rows = qa("row"); put("row0", rows[0]); put("row2", rows[2]); put("ans0", rows[0].querySelector('[data-quiz="answer"]')); put("ans2", rows[2].querySelector('[data-quiz="answer"]')); out.answers = [...rows].map((r) => r.querySelector('[data-quiz="answer"]').textContent).join(" | ");
    out.scoreText = q("score").textContent.trim();
    out.titles = [...rows].map((r) => r.querySelector('[data-quiz="rowtitle"]').textContent.replace("…", "")).join(" | ");
    put("scoresec", q("scoresec")); put("title0", rows[0].querySelector('[data-quiz="rowtitle"]')); put("foot", q("foot")); GEO(root, rows[0]); put("review", rows[2].querySelector("button")); put("retry", [...root.querySelectorAll("button")].find((b) => b.textContent.includes("Try again"))); return out; }
  put("qtop", q("qtop")); put("bar", q("bar"));
  out.fill = Math.round(q("bar").firstElementChild.getBoundingClientRect().width / q("bar").getBoundingClientRect().width * 100);
  put("prompt", q("prompt")); const opts = qa("option"), keys = qa("key");
  put("opt1", opts[1]); put("key1", keys[1]); put("opt2", opts[2]); put("key2", keys[2]);
  put("qsec", q("qsec")); put("foot", q("foot")); GEO(root, opts[0].parentElement);
  if (st !== "q") { put("opt0", opts[0]); put("key0", keys[0]); put("answersec", q("answersec")); put("callout", q("callout")); put("explain", q("explain"));
    out.calloutText = q("callout").textContent.trim(); out.explainText = q("explain").textContent.trim(); out.calloutGap = GAP(q("callout"), q("explain")); }
  else { put("hintsec", q("hintsec")); put("hint", q("hint")); out.hintText = q("hint").textContent.trim(); }
  put("next", q("next")); return out; })()`;

const clickText = (idx, text) => ev(`(() => { const b = [...document.querySelectorAll('[data-chat-block="quiz"]')[${idx}].querySelectorAll('button')].find((x) => x.textContent.trim().includes(${JSON.stringify(text)})); if (b) b.click(); return !!b; })()`);
// Selisih yang bukan milik irisan ini dicatat sebagai info (alasan tertulis), bukan kegagalan.
const INFO = [
  [/^(next|review|retry|hint)\.gap$/, "gap-2 primitif Button: tak terlihat pada tombol teks; pada tombol berikon menjadi jarak ikon lucide pengganti glyph mockup"],
  [/^prompt\.(fs|fw|h)$/, "h4 mockup tanpa gaya (bawaan browser 14/700); rencana 25b.4 menetapkan 15/600"],
  [/^(qtop|score|callout)\.h$/, "line-height token skala teks (1,4/1,3) vs 1,45 bawaan mockup; token global"],
  [/^bar\.fs$/, "elemen tanpa teks"],
  [/^(callout|key0)\.bg$/, "token status global (--status-*-bg, --destructive) berbeda dari --bg-*/--danger mockup"],
  [/^(row[02]|ans[02]|title0|scoresec|qsec|answersec|explain|hintsec|foot)\.h$/, "line-height token skala teks vs 1,45 mockup"],
];
// Di bawah 768 tombol bertarget sentuh 40 px (dipertahankan sejak 25b.15); bagian yang memuatnya ikut lebih tinggi.
const TOUCH = [/^(next|review|retry|hint|hintsec|foot|row2)\.h$/, "target sentuh 40 px di bawah 768"];
function cmp(mk, app, width) {
  const all = diffMetrics(mk, app), rules = width < 768 ? [...INFO, TOUCH] : INFO;
  const why = (d) => rules.find(([re]) => re.test(d.key))?.[1];
  return { hard: all.filter((d) => !why(d)), info: all.filter(why).map((d) => ({ ...d, why: why(d) })) };
}
const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const mockupBrowser = await openMockupBrowser();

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

  for (const theme of ["light", "dark"]) {
    for (const vp of [{ label: "1280", width: 1280 }, { label: "720", width: 720 }]) {
      // Muat ulang tiap kombinasi supaya ketiga kuis kembali ke keadaan awal.
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
      await page.send("Page.reload");
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 1400, deviceScaleFactor: 1, mobile: false });
      const ready = await waitFor(() => ev(`document.querySelectorAll('[data-chat-block="quiz"]').length >= 4`), 30000);
      check(`${theme}/${vp.label}: empat kuis tampil`, ready);
      await sleep(1500); // tunggu transisi muat selesai supaya tangkapan layar tidak pudar
      await ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)})`);
      for (const i of [0, 1, 2]) { // maju ke soal 2 dari 4 (mockup: "Question 2 of 4", isi bar 50%)
        await clickText(i, "git status");
        await clickText(i, "Next");
      }
      await clickText(1, "git log"); // salah
      await clickText(2, "git status"); // benar
      await sleep(300);
      for (const [i, st] of ["q", "wrong", "right"].entries()) {
        await ev(`document.querySelectorAll('[data-chat-block="quiz"]')[${i}].scrollIntoView({ block: "start" })`);
        await sleep(120);
        await shot(`${theme}-${vp.label}-${st}`);
        const mk = await mockupBrowser.measure({ file: mockupFile, hash: `v=quiz&mode=new&w=${vp.label}&theme=${theme}&st=${st}&bare=1`, width: vp.width, expr: MOCKUP_EXPR(st), shot: join(outDir, `mockup-${theme}-${vp.label}-${st}.png`) });
        const app = await ev(APP_EXPR(i, st));
        const { hard, info } = cmp(mk, app, vp.width);
        report.mockup[`${theme}-${vp.label}-${st}`] = { mockup: mk, app, hard, info };
        check(`${theme}/${vp.label}: kuis "${st}" cocok dengan mockup tab 13`, hard.length === 0, hard);
      }
      // Skor: selesaikan kuis skor (empat soal; soal ketiga salah) lalu bandingkan.
      for (let k = 0; k < 4; k++) {
        await ev(`document.querySelectorAll('[data-chat-block="quiz"]')[3].querySelectorAll('[data-quiz="option"]')[${k === 2 ? 0 : 1}].click()`);
        await sleep(80);
        await clickText(3, k === 3 ? "See score" : "Next");
        await sleep(80);
      }
      await sleep(300);
      await ev(`document.querySelectorAll('[data-chat-block="quiz"]')[3].scrollIntoView({ block: "start" })`);
      await shot(`${theme}-${vp.label}-score`);
      const mkScore = await mockupBrowser.measure({ file: mockupFile, hash: `v=quiz&mode=new&w=${vp.label}&theme=${theme}&st=score&bare=1`, width: vp.width, expr: MOCKUP_EXPR("score"), shot: join(outDir, `mockup-${theme}-${vp.label}-score.png`) });
      const appScore = await ev(APP_EXPR(3, "score"));
      const sc = cmp(mkScore, appScore, vp.width);
      report.mockup[`${theme}-${vp.label}-score`] = { mockup: mkScore, app: appScore, hard: sc.hard, info: sc.info };
      check(`${theme}/${vp.label}: skor cocok dengan mockup tab 13`, sc.hard.length === 0, sc.hard);
      const long = await ev(`(() => { const t = document.querySelectorAll('[data-chat-block="quiz"]')[3].querySelector('[data-quiz="rowtitle"]');
        const prompt = t.textContent, h = t.getBoundingClientRect().height, full = t.title === prompt; t.textContent = "A very long quiz question ".repeat(12);
        const r = { full, oneLine: t.getBoundingClientRect().height === h, clipped: t.scrollWidth > t.clientWidth, ellipsis: getComputedStyle(t).textOverflow };
        t.textContent = prompt; return r; })()`);
      check(`${theme}/${vp.label}: judul panjang satu baris dengan elipsis, teks penuh di title`, long.full && long.oneLine && long.clipped && long.ellipsis === "ellipsis", long);
      check(`${theme}/${vp.label}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    }
  }
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-16.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
process.exit(0); // timer pembersih profil mockup-ukur bisa gagal rm di Windows
