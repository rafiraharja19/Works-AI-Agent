/**
 * Galeri uji visual Chat Stream Agentic Activity (14b.9, G3) di Electron nyata lewat CDP, terang dan gelap, lebar 1280.
 * Satu skenario = satu giliran dengan frame stream yang dipalsukan di halaman (seperti activity-interaksi.mjs); data seed SEMENTARA.
 * Tiap skenario dipotret tertutup DAN terbuka bila ada bagian yang bisa dilipat, dan teks yang tampil disimpan ke teks.json.
 *
 *   npm run test:galeri-aktivitas   (butuh `npm run build` di apps/ui dan Python backend)
 *   npm run test:galeri-aktivitas -- --only shell-gagal,izin-sekali   hanya skenario itu (terang dan gelap)
 *   npm run test:galeri-aktivitas -- --only shell-gagal --theme dark  hanya satu tema
 *     Nama skenario = bagian nama berkas PNG (`<tema>-<nama>-<tertutup|terbuka|tampil>.png`); nama salah → galat + daftar nama.
 *     Dengan --only, teks.json hanya memperbarui entri terpilih; PNG skenario lain tidak disentuh.
 *   Env GALERI_ONLY dan GALERI_THEMES masih dibaca sebagai cadangan.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

const outDir = process.env.GALERI_OUT || join(repoRoot, "docs", "status", "uji-14b", "G3", "galeri");
mkdirSync(outDir, { recursive: true });
const texts = {};
const problems = [];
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
const NL = String.fromCharCode(10);

async function key(keyName, { ctrl = false, shift = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}
const editorBox = `document.querySelector("[data-composer-input]")`;

async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("O", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    await sleep(700);
    if (await ev(`!document.querySelector("[data-chat-column] [id^=msg-]")`)) return;
  }
}

/** Stream terkendali + pemalsuan endpoint pendukung; `window.__files`, `__learned`, `__plan` diatur per skenario. */
async function installStream() {
  await ev(`(() => {
    window.__sent = [];
    window.__files = [];
    window.__learned = [];
    window.__plan = false;
    const realFetch = window.fetch.bind(window);
    const enc = new TextEncoder();
    const json = (data) => Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }));
    const makeStream = (init) => {
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => { try { controller.close(); } catch {} };
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-galeri" } }));
    };
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      const method = (init?.method || "GET").toUpperCase();
      (window.__urls ||= []).push(method + " " + url);
      if (url.includes("/active-path")) return json({ active_leaf_id: "m-uji", messages: [{ id: "m-uji", role: "assistant", learned: window.__learned }], chapters: [] });
      if (url.includes("/api/checkpoints?")) return json({ turns: window.__files.length ? [{ id: "t-uji", created_at: new Date(Date.now() + 1000).toISOString(), tools: ["edit"], files: window.__files.map((path, i) => ({ id: i + 1, path, existed: true, tool: "edit", size: 4, status: "changed" })) }] : [] });
      if (url.includes("/api/work-mode/settings")) return json({ last_mode: window.__plan ? "plan" : "manual", modes: ["manual", "plan", "auto"] });
      if (url.includes("/api/memories/") && method === "DELETE") return json({});
      if (url.includes("/undo") && method === "POST") return json({ key: "language", value: "English", removed: false });
      if (url.includes("/api/background")) return json([{ id: "bg-1", title: "Lint whole repo", status: window.__bgStatus || "running" }]);
      if (url.includes("/api/chat/ask-user-response")) return makeStream(init);
      if (url.endsWith("/api/chat/stream")) { window.__sent.push(1); return makeStream(init); }
      return realFetch(input, init);
    };
  })()`);
}
const push = (frame) => ev(`window.__push(${JSON.stringify(frame)})`);
const tok = (text) => push({ type: "token", text });
const tool = (id, kind, name, summary, target, status = "ok", extra = {}) => push({ type: "tool_activity", id, name, kind, summary, target, status, duration_ms: status === "running" ? undefined : 900, ...extra });
const done = async (message, duration_ms = 72_000) => {
  await push({ type: "done", conversation_id: "conv-uji", message_id: "m-uji", model: null, route: null, sources: null, web_sources: null, images: null, message, duration_ms });
  await ev(`window.__close()`);
};
const out = (n) => Array.from({ length: n }, (_, i) => `file-${i + 1}.txt`).join(NL);
const DIFF = ["--- a/src/parser.ts", "+++ b/src/parser.ts", "@@ -22,1 +22,4 @@", "-  return parseISO(value)", "+  return parseISO(value, {", '+    in: tz("UTC"),', "+  })"].join(NL);

const APPROVAL = (tool, target, summary) => ({
  question: `Allow ${tool}?`, header: "Permission", multiSelect: false, kind: "approval", tool, target, reason: "Publishes the branch so the PR can be opened.", summary, expires_at: new Date(Date.now() + 582_000).toISOString(),
  detail: { type: "command", text: target },
  options: [{ id: "approve", label: "Allow once", tone: "primary" }, { id: "approve_session", label: "Allow for session" }, { id: "deny", label: "Deny", tone: "danger" }],
});

/** Skenario: { id, group, title, prompt, run(), fold?: false }. `run` memicu frame dan menyisakan halaman siap dipotret. */
const S = [];
const add = (id, group, title, run, opts = {}) => S.push({ id, group, title, run, ...opts });

// Berkas
add("write-file", "Berkas", "Write file", async () => {
  await tool("w1", "write", "write_file", "Write src/new.ts", "src/new.ts", "ok", { stats: { lines_added: 12, lines_removed: 0 }, result_preview: "Wrote 12 lines" });
  await tok("Berkas baru sudah dibuat."); await done("Berkas baru sudah dibuat.", 9000);
}, { files: ["d:/kerja/src/new.ts"] });
add("edit-file", "Berkas", "Edit file (diff)", async () => {
  await tool("e1", "edit", "edit", "Edit src/parser.ts", "src/parser.ts", "ok", { stats: { lines_added: 4, lines_removed: 1 }, result_preview: DIFF });
  await tok("Parser sekarang memakai UTC."); await done("Parser sekarang memakai UTC.", 14_000);
}, { files: ["d:/kerja/src/parser.ts"] });
add("delete-file", "Berkas", "Delete file (lewat shell rm)", async () => {
  await tool("d1", "shell", "run_shell", "Run command rm old.txt", "rm old.txt", "ok", { exit_code: 0, result_preview: "" });
  await tok("Berkas lama dihapus."); await done("Berkas lama dihapus.", 5000);
});
add("move-file", "Berkas", "Move / rename file", async () => {
  await tool("m1", "write", "move_files", "Move a.txt to b.txt", "a.txt → b.txt", "ok", { result_preview: "Moved 1 file" });
  await tok("Berkas dipindah."); await done("Berkas dipindah.", 4000);
}, { files: ["d:/kerja/b.txt"] });
add("read-file", "Berkas", "Read file", async () => {
  await tool("r1", "read", "read_file", "Read src/parser.ts", "src/parser.ts", "ok", { result_preview: "lines 1–80" });
  await tok("Saya sudah membaca parser."); await done("Saya sudah membaca parser.", 3000);
});

// Perintah
add("shell-ok", "Perintah", "Run command sukses", async () => {
  await tool("c1", "shell", "run_shell", "Run command git status", "git status", "ok", { exit_code: 0, result_preview: "On branch main" + NL + "nothing to commit" });
  await tok("Tidak ada perubahan."); await done("Tidak ada perubahan.", 3000);
});
add("shell-gagal", "Perintah", "Run command gagal (exit code)", async () => {
  await tool("c1", "shell", "run_shell", "Run command npm test", "npm test -- parser", "error", { exit_code: 1, error_code: "E_EXIT", duration_ms: 6100, result_preview: ["FAIL src/parser.test.ts", '  ✕ parses "2026-11-01T08:00" in UTC (12 ms)', "    Expected: 08:00  Received: 01:00", "Tests: 1 failed, 41 passed", ...Array.from({ length: 44 }, (_, i) => "  line " + (i + 5))].join(NL) });
  for (const id of ["c2", "c3"]) await tool(id, "shell", "run_shell", "Run command git status", "git status", "ok", { exit_code: 0, duration_ms: 600, result_preview: "clean" });
  await tok("Satu tes gagal."); await done("Satu tes gagal.", 9400);
});
add("shell-panjang", "Perintah", "Output panjang (Show all N lines)", async () => {
  await tool("c1", "shell", "run_shell", "Run command ls", "ls -la", "ok", { exit_code: 0, result_preview: out(48) });
  await tok("Ada 48 berkas."); await done("Ada 48 berkas.", 3000);
});
add("shell-ulang", "Perintah", "Perintah berulang (×N)", async () => {
  for (const id of ["c1", "c2"]) await tool(id, "shell", "run_shell", "Run command git status", "git status", "ok", { exit_code: 0, duration_ms: 600, result_preview: "clean" });
  await tok("Bersih."); await done("Bersih.", 4000);
});

// Pencarian
add("search-web", "Pencarian", "Search web", async () => {
  await tool("s1", "search", "web_search", "Search the web", "parseISO timezone UTC", "ok", { duration_ms: 1800, result_preview: "1. parseISO ignores local offset · github.com" + NL + "2. Handling UTC in tests · date-fns.org" });
  await tok("Ketemu dokumentasinya."); await done("Ketemu dokumentasinya.", 6000);
});
add("search-grep", "Pencarian", "Search berkas (grep)", async () => {
  await tool("s1", "search", "search_files", "Search files", "parseISO", "ok", { result_preview: "src/parser.ts:22: return parseISO(value)" });
  await tok("Ada di parser.ts."); await done("Ada di parser.ts.", 2000);
});
add("search-memori", "Pencarian", "Recalled memories + Open Knowledge", async () => {
  await tool("s1", "search", "memory_search", "Search memories", "preferensi tes", "ok", { result_preview: JSON.stringify({ memories: [{ content: "Jalankan tes sebelum push" }, { content: "Pakai UTC" }] }) });
  await tok("Saya ingat preferensi Anda."); await done("Saya ingat preferensi Anda.", 3000);
});
add("fetch-halaman", "Pencarian", "Read a web page", async () => {
  await tool("f1", "fetch", "web_extract", "Fetch page", "https://date-fns.org/docs/parseISO", "ok", { result_preview: "parseISO(argument)" });
  await tok("Halaman dibaca."); await done("Halaman dibaca.", 4000);
});

// Tool umum, MCP, GitHub
add("tool-umum", "Tool", "Tool umum", async () => {
  await tool("o1", "other", "calculator", "Run calculator", "2+2", "ok", { result_preview: "4" });
  await tok("Hasilnya 4."); await done("Hasilnya 4.", 2000);
});
add("browser", "Tool", "Browser", async () => {
  await tool("b1", "browser", "browser_manage", "Browser open", "https://example.com", "ok", { result_preview: "Example Domain" });
  await tok("Halaman terbuka."); await done("Halaman terbuka.", 5000);
});
add("mcp-tool", "Tool", "MCP tool", async () => {
  await tool("m1", "mcp", "mcp_call", "Call notes.search", "search", "ok", { server: "notes", input_summary: '{"q":"rapat"}', result_preview: "3 hasil" });
  await tok("Ada 3 catatan."); await done("Ada 3 catatan.", 3000);
});
add("github-pr", "Tool", "GitHub create_pull_request", async () => {
  await tool("g1", "mcp", "mcp_call", "Call github.create_pull_request", "create_pull_request", "ok", { server: "GitHub", input_summary: '{"title":"Fix UTC parsing","base":"main"}', result_preview: "works#163 · Fix UTC parsing", duration_ms: 900 });
  await tok("PR terbuka."); await done("PR terbuka.", 7000);
});
add("memori-tersimpan", "Tool", "Save memory / preference (tool)", async () => {
  await tool("k1", "memory", "memory_save", "Save memory", "Suka kopi", "ok", { result_preview: "saved" });
  await tool("k2", "preference", "about_me_update", "Save preference", "language", "ok", { result_preview: "saved" });
  await tok("Tersimpan."); await done("Tersimpan.", 3000);
});

// Delegasi dan latar
add("subagen", "Delegasi", "Subagen berjalan dan selesai", async () => {
  await push({ type: "subagent_activity", run_id: "r1", profile: "researcher", status: "completed", tokens: 1200 });
  await push({ type: "subagent_activity", run_id: "r2", profile: "coder", status: "running", tokens: null });
  await ev(`void 0`);
}, { hold: true });
add("subagen-selesai", "Delegasi", "Subagen selesai/gagal", async () => {
  await push({ type: "subagent_activity", run_id: "r1", profile: "researcher", status: "completed", tokens: 1200 });
  await push({ type: "subagent_activity", run_id: "r2", profile: "coder", status: "failed", tokens: 800 });
  await tok("Delegasi selesai."); await done("Delegasi selesai.", 20_000);
});
add("latar-berjalan", "Delegasi", "Tugas latar berjalan", async () => {
  await push({ type: "background_update", id: "bg-1", title: "Lint whole repo", status: "running" });
  await tok("Berjalan di latar."); await done("Berjalan di latar.", 3000);
});
add("latar-selesai", "Delegasi", "Tugas latar selesai (Open result)", async () => {
  await ev(`window.__bgStatus = "completed"`);
  await push({ type: "background_update", id: "bg-1", title: "Lint whole repo", status: "completed" });
  await tok("Lint selesai."); await done("Lint selesai.", 3000);
});

// Izin
add("izin-menunggu", "Izin", "Menunggu izin (kartu + chip)", async () => {
  await tool("c1", "shell", "run_shell", "Run command git push", "git push origin fix", "waiting_approval");
  await push({ type: "ask_user_question", pending_id: "p-1", conversation_id: null, questions: [APPROVAL("run_shell", "git push origin fix-parser-utc", "Run git push")] });
  await ev(`window.__close()`);
  await waitFor(() => ev(`document.querySelector("[data-question-card][data-kind=approval]")`), 5000);
}, {});
for (const [id, label, optId] of [["izin-sekali", "Allowed once", "Allow once"], ["izin-ditolak", "Denied", "Deny"]]) {
  add(id, "Izin", label, async () => {
    // Percakapan baru: id diketahui sejak frame pertama (seperti backend), supaya jejak "Allowed once" tidak direset saat done.
    await push({ type: "status", stage: "generating", conversation_id: "conv-uji" });
    await push({ type: "ask_user_question", pending_id: "p-1", conversation_id: null, questions: [APPROVAL("run_shell", "git push origin fix-parser-utc", "Run git push")] });
    await ev(`window.__close()`);
    await waitFor(() => ev(`document.querySelector("[data-question-card][data-kind=approval]")`), 5000);
    await sleep(400);
    await ev(`window.__push = null`);
    await click(`[...document.querySelectorAll("[data-question-card] button")].find((b) => b.innerText.includes(${JSON.stringify(optId)}))`);
    await waitFor(() => ev(`document.querySelector("[data-ask-summary]")`), 5000);
    await sleep(500);
    if (!(await waitFor(() => ev(`typeof window.__push === "function"`), 6000))) throw new Error("stream jawaban izin tidak tersambung: " + (await ev(`(window.__urls || []).slice(-8).join(" ; ")`)));
    await tool("c1", "shell", "run_shell", "Run command git push", "git push origin fix-parser-utc", optId === "Deny" ? "error" : "ok", optId === "Deny" ? { error_code: "E_DENIED", approval: { decision: "deny", answered_at: 1 } } : { exit_code: 0, result_preview: "pushed", approval: { decision: "allow_once", answered_at: 1 } }); // G4c: jawaban datang dari backend
    await tok(optId === "Deny" ? "Dibatalkan." : "Sudah di-push."); await done("selesai", 8000);
  });
}
add("auto", "Izin", "Lencana Auto", async () => {
  await tool("c1", "shell", "run_shell", "Run command ls", "ls", "ok", { exit_code: 0, result_preview: "a.txt", auto: true });
  await tok("Jalan tanpa izin."); await done("Jalan tanpa izin.", 3000);
});

// Berpikir
add("thought", "Berpikir", "Thought for Ns", async () => {
  await push({ type: "reasoning", text: "CI gagal di tes parser tanggal. ", duration_ms: 0, text_offset: 0 });
  await push({ type: "reasoning", text: "", duration_ms: 4000, text_offset: 0, final: true });
  await tok("Saya cek parsernya."); await done("Saya cek parsernya.", 6000);
});
add("thinking", "Berpikir", "Thinking… (sebelum konten pertama)", async () => {
  await push({ type: "status", stage: "generating" });
  await sleep(500);
}, { hold: true });
add("thinking-live", "Berpikir", "Reasoning berjalan", async () => {
  await push({ type: "reasoning", text: "Memeriksa tes yang gagal. ", duration_ms: 0, text_offset: 0 });
  await sleep(300);
}, { hold: true });

// Baris khas
add("pref-saved", "Baris khas", "Saved preference + Undo", async () => {
  await push({ type: "preference_saved", key: "language", label: "Language", value: "Indonesian", previous_value: "English", version: 2 });
  await tok("Baik."); await done("Baik.", 3000);
});
add("pref-undo", "Baris khas", "Preference restored (setelah Undo)", async () => {
  await push({ type: "preference_saved", key: "language", label: "Language", value: "Indonesian", previous_value: "English", version: 2 });
  await tok("Baik."); await done("Baik.", 3000);
  await sleep(600);
  await click(`[...document.querySelectorAll("[data-learning-row] button")].find((b) => b.innerText.trim() === "Undo")`);
  await sleep(800);
});
add("learn-remembered", "Baris khas", "Remembered + Undo", async () => {
  await ev(`window.__learned = [{ proposal_id: 1, kind: "memory", summary: "Suka kopi", status: "approved", memory_id: "mem-1" }]`);
  await tok("Baik."); await done("Baik.", 3000);
}, { learned: true });
add("learn-forgot", "Baris khas", "Forgot (setelah Undo)", async () => {
  await ev(`window.__learned = [{ proposal_id: 1, kind: "memory", summary: "Suka kopi", status: "approved", memory_id: "mem-1" }]`);
  await tok("Baik."); await done("Baik.", 3000);
  await waitFor(() => ev(`/Remembered/.test(document.querySelector("[data-learning-rows]")?.innerText ?? "")`), 9000);
  await click(`[...document.querySelectorAll("[data-learning-row] button")].find((b) => b.innerText.trim() === "Undo")`);
  await sleep(800);
}, { learned: true });
add("learn-skill", "Baris khas", "Suggested a skill + Review", async () => {
  await ev(`window.__learned = [{ proposal_id: 2, kind: "skill", summary: "deploy-checks", status: "pending" }]`);
  await tok("Baik."); await done("Baik.", 3000);
}, { learned: true });
add("learn-memory-usul", "Baris khas", "Suggested a memory + Review", async () => {
  await ev(`window.__learned = [{ proposal_id: 3, kind: "memory", summary: "Tidak suka gula", status: "pending" }]`);
  await tok("Baik."); await done("Baik.", 3000);
}, { learned: true });
add("learn-many", "Baris khas", "Learned N things + Review", async () => {
  await ev(`window.__learned = [{ proposal_id: 1, kind: "memory", summary: "A", status: "approved", memory_id: "m1" }, { proposal_id: 2, kind: "skill", summary: "B", status: "pending" }, { proposal_id: 3, kind: "memory", summary: "C", status: "pending" }]`);
  await tok("Baik."); await done("Baik.", 3000);
}, { learned: true });
add("goal", "Baris khas", "Pembatas goal (continue)", async () => {
  await push({ type: "goal_update", phase: "continue", step: 3, max_steps: 30, reason: "PR open, waiting for CI" });
  await tool("c1", "shell", "run_shell", "Run command ls", "ls", "ok", { exit_code: 0, result_preview: "a" });
  await tok("PR terbuka."); await done("PR terbuka.", 72_000);
});
add("goal-working", "Baris khas", "Pembatas goal (working, tanpa alasan)", async () => {
  await push({ type: "goal_update", phase: "working", step: 1, max_steps: 5, reason: "" });
  await tok("Mulai."); await done("Mulai.", 8000);
});
add("plan", "Baris khas", "Tanda Plan (giliran berjalan)", async () => {
  await ev(`window.__plan = true`);
  await push({ type: "status", stage: "generating" });
  await tok("Saya susun rencananya dulu. ");
  await sleep(1200);
}, { hold: true });

// Keadaan giliran
add("berjalan", "Keadaan giliran", "Berjalan (Working… m:ss)", async () => {
  await tool("c1", "shell", "run_shell", "Run command npm test", "npm test", "running");
  await tok("Saya jalankan tes. ");
  await sleep(2200);
  // Chip antrean (mockup G4b): pesan yang diketik saat agent bekerja.
  await click(editorBox);
  await page.send("Input.insertText", { text: "also update the changelog" });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await waitFor(() => ev(`document.querySelector('[aria-label="Queued messages"]')`), 5000);
}, { hold: true });
add("berjalan-header", "Keadaan giliran", "Header Working… (teks tanpa tool)", async () => {
  await tok("Saya mulai dari sini. ");
  await sleep(2200);
}, { hold: true });
add("retry", "Keadaan giliran", "Retry ke-N", async () => {
  await push({ type: "status", stage: "retrying", attempt: 2 });
  await sleep(600);
}, { hold: true });
add("gagal", "Keadaan giliran", "Giliran gagal", async () => {
  await tool("c1", "shell", "run_shell", "Run command npm test", "npm test", "error", { exit_code: 1, error_code: "E_EXIT", result_preview: "FAIL" });
  await tok("Saya mencoba, tetapi ");
  await push({ type: "task_status", status: "failed", message: "The AI provider returned an error." });
  await ev(`window.__close()`);
});
add("dihentikan", "Keadaan giliran", "Dihentikan pengguna", async () => {
  await tool("c1", "shell", "run_shell", "Run command npm run e2e", "npm run e2e", "running");
  await sleep(500);
  await click(`document.querySelector('[aria-label="Stop answer"]')`);
  await sleep(1200);
});
add("anggaran", "Keadaan giliran", "Terputus (budget_exceeded)", async () => {
  await tok("Setengah jalan. ");
  await push({ type: "task_status", status: "budget_exceeded", message: "The task hit its time limit." });
  await ev(`window.__close()`);
});

// Ringkasan giliran + footer
add("ringkasan-sukses", "Ringkasan", "Ringkasan + footer: giliran sukses", async () => {
  await tool("e1", "edit", "edit", "Edit src/parser.ts", "src/parser.ts", "ok", { stats: { lines_added: 4, lines_removed: 1 }, result_preview: DIFF });
  for (const id of ["r1", "r2", "r3"]) await tool(id, "read", "read_file", "Read " + id, id + ".ts", "ok");
  for (const id of ["c1", "c2", "c3", "c4"]) await tool(id, "shell", "run_shell", "Run command " + id, "cmd " + id, "ok", { exit_code: 0, result_preview: "ok" });
  await tok("Selesai."); await done("Selesai.", 72_000);
}, { files: ["d:/kerja/src/parser.ts"] });
add("ringkasan-gagal", "Ringkasan", "Ringkasan: ada yang gagal", async () => {
  await tool("c1", "shell", "run_shell", "Run command npm test", "npm test", "error", { exit_code: 1, error_code: "E_EXIT", result_preview: "FAIL" });
  await tool("e1", "edit", "edit", "Edit src/parser.ts", "src/parser.ts", "ok", { stats: { lines_added: 4, lines_removed: 1 }, result_preview: DIFF });
  await tok("Tes gagal."); await done("Tes gagal.", 12_000);
}, { files: ["d:/kerja/src/parser.ts"] });
add("ringkasan-dihentikan", "Ringkasan", "Ringkasan: dihentikan", async () => {
  await tool("r1", "read", "read_file", "Read a.txt", "a.txt", "ok");
  await tool("c1", "shell", "run_shell", "Run command sleep 99", "sleep 99", "running");
  await sleep(500);
  await click(`document.querySelector('[aria-label="Stop answer"]')`);
  await sleep(1200);
});
add("ringkasan-banyak-jenis", "Ringkasan", "Ringkasan: banyak jenis", async () => {
  const kinds = [["edit", "edit"], ["write", "write_file"], ["read", "read_file"], ["shell", "run_shell"], ["search", "web_search"], ["fetch", "web_extract"], ["mcp", "mcp_call"], ["browser", "browser_manage"], ["memory", "memory_save"], ["preference", "about_me_update"], ["other", "calculator"]];
  for (const [kind, name] of kinds) await tool("k-" + kind, kind, name, "Tool " + kind, kind + " x", "ok", kind === "edit" ? { stats: { lines_added: 4, lines_removed: 1 } } : {});
  await tok("Semua jenis."); await done("Semua jenis.", 95_000);
}, { files: ["d:/kerja/a.ts", "d:/kerja/b.ts"] });
add("ringkasan-jamak", "Ringkasan", "Ringkasan: jamak dan tunggal", async () => {
  await tool("r1", "read", "read_file", "Read a", "a", "ok");
  await tool("c1", "shell", "run_shell", "Run a", "a", "ok", { exit_code: 0, result_preview: "1" });
  await tool("c2", "shell", "run_shell", "Run b", "b", "ok", { exit_code: 0, result_preview: "2" });
  await tok("Selesai."); await done("Selesai.", 4300);
}, { files: ["d:/kerja/a.ts"] });

const SETTLE = { default: 1600, learned: 3800 };

// Flag: --only a,b  --theme light|dark  (atau --only=a,b). Dicek sebelum Electron dan seed dijalankan.
const fail = (msg) => { console.error(`galeri: ${msg}`); process.exit(2); };
function flag(name) {
  const argv = process.argv.slice(2);
  const i = argv.findIndex((a) => a === name || a.startsWith(name + "="));
  if (i < 0) return null;
  if (argv[i].includes("=")) return argv[i].slice(name.length + 1);
  if (argv[i + 1] === undefined) fail(`${name} butuh nilai`);
  return argv[i + 1];
}
const VALID_IDS = [...S.map((sc) => sc.id), "reconnecting"];
const onlyArg = flag("--only") ?? process.env.GALERI_ONLY ?? null;
const only = onlyArg === null ? null : new Set(onlyArg.split(",").map((s) => s.trim()).filter(Boolean));
if (only) {
  const unknown = [...only].filter((id) => !VALID_IDS.includes(id));
  if (unknown.length) fail(`nama skenario tidak dikenal: ${unknown.join(", ")}\nnama yang valid: ${VALID_IDS.join(", ")}`);
  if (only.size === 0) fail(`--only kosong. nama yang valid: ${VALID_IDS.join(", ")}`);
}
const themeArg = flag("--theme") ?? process.env.GALERI_THEMES ?? null;
const themes = themeArg === null ? ["light", "dark"] : themeArg.split(",").map((s) => s.trim());
const badTheme = themes.filter((t) => t !== "light" && t !== "dark");
if (badTheme.length) fail(`tema tidak dikenal: ${badTheme.join(", ")} (pilih light atau dark)`);

const dataDir = mkdtempSync(join(tmpdir(), "works-galeri-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

/** Buka/tutup semua bagian yang bisa dilipat pada pesan bot terakhir (beberapa putaran karena baris anak baru muncul sesudah grup terbuka). */
async function setOpen(open) {
  for (let pass = 0; pass < 4; pass++) {
    await ev(`(() => {
      const msgs = [...document.querySelectorAll("[data-chat-column] [id^=msg-]")];
      const root = msgs.at(-1);
      if (!root) return;
      for (const b of root.querySelectorAll("button[aria-expanded]")) if (b.getAttribute("aria-expanded") !== ${JSON.stringify(String(open))}) b.click();
      root.querySelectorAll("details").forEach((d) => { d.open = ${open}; });
    })()`);
    await sleep(260);
  }
}
const hasFold = () => ev(`(() => { const msgs = [...document.querySelectorAll("[data-chat-column] [id^=msg-]")]; const root = msgs.at(-1); return !!root && !!root.querySelector("button[aria-expanded], details"); })()`);
const turnText = () => ev(`(() => { const msgs = [...document.querySelectorAll("[data-chat-column] [id^=msg-]")]; return msgs.at(-1)?.innerText ?? ""; })()`);
const dockText = () => ev(`(() => { const d = document.querySelector("[data-chat-composer]")?.closest("[data-dock]") ?? document.querySelector("[data-chat-composer]")?.parentElement; return d?.innerText ?? ""; })()`);

async function shot(theme, id, state) {
  // Data uji tanpa penyedia AI: sembunyikan spanduk setup hanya saat memotret (perilaku aplikasi tidak diubah).
  await ev(`document.querySelectorAll("[role=status]").forEach((el) => { if (/not connected to an AI provider/.test(el.textContent || "")) el.style.display = "none"; })`);
  await ev(`(() => { const msgs = [...document.querySelectorAll("[data-chat-column] [id^=msg-]")]; msgs[0]?.scrollIntoView({ block: "start" }); })()`);
  await sleep(350);
  let shotData;
  for (let attempt = 0; attempt < 4 && !shotData; attempt++) {
    try {
      // Dari tepi atas toolbar supaya "Working… 0:23" / "Waiting for you" di samping judul ikut terpotret (G4b).
      const top = Math.max(0, Math.floor(Number(await ev(`document.querySelector(".app-toolbar")?.getBoundingClientRect().top ?? 100`))));
      shotData = (await page.send("Page.captureScreenshot", { format: "png", clip: { x: 208, y: top, width: 1072, height: 1100 - top, scale: 1 } })).data;
    } catch (error) {
      if (attempt === 3) throw error;
      await page.send("Page.bringToFront").catch(() => {});
      await sleep(1500);
    }
  }
  writeFileSync(join(outDir, `${theme}-${id}-${state}.png`), Buffer.from(shotData, "base64"));
}

async function runScenario(theme, sc) {
  await newChat();
  await installStream();
  await ev(`window.__files = ${JSON.stringify(sc.files ?? [])}`);
  await click(editorBox);
  await page.send("Input.insertText", { text: sc.prompt ?? "Fix the failing CI and open a PR." });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await waitFor(() => ev(`window.__sent.length >= 1 && typeof window.__push === "function"`), 8000);
  await sc.run();
  await sleep(sc.learned ? SETTLE.learned : SETTLE.default);
  const fold = await hasFold();
  if (theme === themes[0]) texts[sc.id] = { group: sc.group, title: sc.title, dock: String(await dockText()).trim() };
  if (fold) {
    await setOpen(false);
    if (theme === themes[0]) texts[sc.id].tertutup = String(await turnText());
    await shot(theme, sc.id, "tertutup");
    await setOpen(true);
    if (theme === themes[0]) texts[sc.id].terbuka = String(await turnText());
    await shot(theme, sc.id, "terbuka");
  } else {
    if (theme === themes[0]) texts[sc.id].tampil = String(await turnText());
    await shot(theme, sc.id, "tampil");
  }
  if (sc.hold) await ev(`window.__close?.()`);
  console.log(`  ${theme} ${sc.id}${fold ? " (tertutup+terbuka)" : ""}`);
}

async function runReconnect(theme) {
  await newChat();
  await ev(`(() => {
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    const enc = new TextEncoder();
    const sse = (id, frame) => "id: " + id + String.fromCharCode(10) + "data: " + JSON.stringify(frame) + String.fromCharCode(10, 10);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.endsWith("/api/chat/stream")) { window.__sent.push(1); const body = new ReadableStream({ start(c) { c.enqueue(enc.encode(sse(1, { type: "status", stage: "generating" }))); c.close(); } }); return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } })); }
      if (url.includes("/api/tasks/t-rc/events")) { const body = new ReadableStream({ start() {} }); return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } })); }
      return realFetch(input, init);
    };
  })()`);
  await click(editorBox);
  await page.send("Input.insertText", { text: "Reconnecting" });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await waitFor(() => ev(`/Reconnecting…/.test(document.querySelector("[data-reconnecting]")?.innerText ?? "")`), 8000);
  await sleep(600);
  if (theme === themes[0]) texts["reconnecting"] = { group: "Keadaan giliran", title: "Reconnecting…", tampil: String(await turnText()), dock: "" };
  await shot(theme, "reconnecting", "tampil");
  console.log(`  ${theme} reconnecting`);
}

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  for (const sc of S) {
    if (only && !only.has(sc.id)) continue;
    try {
      await ev(`location.hash = "#/chat"`);
      await page.send("Page.reload");
      await waitFor(() => ev(`document.querySelector("[data-composer-controls]")`), 30_000);
      await sleep(600);
      await runScenario(theme, sc);
    } catch (error) {
      problems.push(`${theme} ${sc.id}: ${error?.message ?? error}`);
      console.log(`  GAGAL ${theme} ${sc.id}: ${error?.message ?? error}`);
    }
  }
  if (!only || only.has("reconnecting")) {
    try {
      await ev(`location.hash = "#/chat"`);
      await page.send("Page.reload");
      await waitFor(() => ev(`document.querySelector("[data-composer-controls]")`), 30_000);
      await sleep(600);
      await runReconnect(theme);
    } catch (error) {
      problems.push(`${theme} reconnecting: ${error?.message ?? error}`);
    }
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });
  for (const theme of themes) await suite(theme);
  // Dengan --only, gabungkan ke teks.json yang ada agar entri skenario lain tidak hilang.
  const teksPath = join(outDir, "teks.json");
  const lama = only && existsSync(teksPath) ? JSON.parse(readFileSync(teksPath, "utf8")) : {};
  writeFileSync(teksPath, JSON.stringify({ ...lama, ...texts }, null, 2));
} catch (error) {
  problems.push(`skrip: ${error?.stack ?? error}`);
} finally {
  electron.kill();
}
console.log(`\n${problems.length === 0 ? "galeri selesai" : "galeri selesai dengan masalah:"}`);
for (const p of problems) console.log(`  ${p}`);
process.exit(problems.length ? 1 : 0);
