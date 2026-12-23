/**
 * 31c.2 di Electron nyata lewat CDP: catatan kompaksi otomatis (berhasil dan gagal), terang dan gelap, lebar 1280.
 * Model palsu lokal OpenAI-compat; percakapan panjang disemai ke folder data SEMENTARA sehingga pesan lama jatuh dari jendela.
 *
 *   node test/31c-2-kompaksi-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend; BUKTI_DIR = folder tangkapan layar)
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const agentDir = join(desktopDir, "..", "..", "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const outDir = process.env.BUKTI_DIR ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

const CASES = [
  { theme: "light", kind: "compacted", title: "Rencana A terang", text: "Earlier messages were summarized to fit this model." },
  { theme: "light", kind: "failed", title: "Rencana B terang", text: "Couldn't summarize earlier messages. This reply may miss some of them." },
  { theme: "dark", kind: "compacted", title: "Rencana C gelap", text: "Earlier messages were summarized to fit this model." },
  { theme: "dark", kind: "failed", title: "Rencana D gelap", text: "Couldn't summarize earlier messages. This reply may miss some of them." },
];

let failSummary = false;
const fake = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    // Giliran chat membawa tools; panggilan ringkasan tidak.
    const summaryCall = !body.tools?.length && raw.includes("Catatan lama");
    if (summaryCall && failSummary) {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end("{}");
    }
    const content = summaryCall ? "Keputusan: -\nFakta: pengguna menyusun rencana anggaran dan jadwal.\nBelum diketahui: -\nReferensi: -" : "Baik. Langkah berikutnya adalah menyiapkan daftar uji untuk minggu depan.";
    const usage = { prompt_tokens: 5, completion_tokens: 5 };
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage }));
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (data) => res.write("data: " + JSON.stringify(data) + "\n\n");
    send({ id: "x", model: "fake-1", choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] });
    send({ id: "x", model: "fake-1", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage });
    res.end("data: [DONE]\n\n");
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const fakeUrl = "http://127.0.0.1:" + fake.address().port + "/v1";

const dataDir = mkdtempSync(join(tmpdir(), "works-kompaksi-"));
const workDir = mkdtempSync(join(tmpdir(), "works-kompaksi-kerja-"));
execFileSync(python, ["-I", join(here, "stop-proses-seed.py"), dataDir, fakeUrl, workDir]);
const seed = `
import sys
sys.path.insert(0, sys.argv[1])
import conversations as c
from store import db
for title in sys.argv[2:]:
    cid = c.get_or_create_conversation(None)["id"]
    parent = None
    for i in range(30):  # isi tanpa angka: check_retention menolak ringkasan yang menghilangkannya
        row = c.insert_message(cid, "user" if i % 2 == 0 else "assistant", ("Catatan lama terakhir. " if i == 29 else "Catatan lama. ") + "rincian anggaran dan jadwal " * 35, parent_id=parent)
        c.advance_active_leaf(cid, parent, row["id"])
        parent = row["id"]
    c.set_conversation_title(cid, title)
print(db.db_path())
`;
execFileSync(python, ["-c", seed, agentDir, ...CASES.map((c) => c.title)], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, cwd: agentDir });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log("  " + (ok ? "OK   " : "GAGAL") + " " + name + (detail ? " — " + detail : ""));
};
async function waitFor(fn, timeout = 30_000, step = 200) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(step);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
async function key(keyName, { code = keyName, vk = 0, text } = {}) {
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: keyName, code, windowsVirtualKeyCode: vk });
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  for (const c of CASES) {
    console.log("\n== " + c.theme + " " + c.kind + " ==");
    failSummary = c.kind === "failed";
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await waitFor(() => ev("!!window.works?.desktop"));
    await ev(`(localStorage.setItem('works.theme', '${c.theme}'), window.works.desktop.setTheme('${c.theme}'), location.hash = '#/chat')`);
    await page.send("Page.reload");
    const row = `[...document.querySelectorAll('[class*="group/history-row"] a, [class*="group/history-row"] button')].find((el) => el.textContent.includes(${JSON.stringify(c.title)}))`;
    check("percakapan ada di Recents", !!(await waitFor(() => ev(`!!(${row})`))));
    await waitFor(() => ev(`(() => { const el = ${row}; el?.click(); return !!el; })()`));
    await waitFor(() => ev("document.body.innerText.includes('Catatan lama terakhir')"));
    await ev("document.querySelector('[data-composer-input]').focus()");
    await page.send("Input.insertText", { text: "Apa langkah berikutnya?" });
    await key("Enter", { code: "Enter", vk: 13, text: "\r" });
    const done = await waitFor(() => ev("document.body.innerText.includes('Langkah berikutnya adalah')"), 60_000);
    check("jawaban tampil", !!done);
    await sleep(1500);
    const notes = await ev("[...document.querySelectorAll('[data-context-note]')].map((n) => n.textContent)");
    check("tepat satu catatan dengan teks yang benar", notes.length === 1 && notes[0] === c.text, JSON.stringify(notes));
    await ev("document.querySelector('[data-context-note]')?.scrollIntoView({ block: 'center' })");
    await sleep(500);
    writeFileSync(join(outDir, `31c-2-1280-${c.theme}-${c.kind}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  }
} finally {
  page?.close();
  electron.kill();
  fake.close();
}
console.log(failed ? `\n${failed} pemeriksaan gagal` : "\nsemua pemeriksaan lulus");
process.exit(failed ? 1 : 0);
