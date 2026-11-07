/** Uji demo-data.mjs: backend Python sungguhan di folder data SEMENTARA; seed dua kali tanpa duplikat, penolakan folder tidak aman. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { findPython, runSeedScript, seedDemo, seedDemoRunning } from "./demo-data.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const token = "tes-demo-token";
const port = 18100 + Math.floor(Math.random() * 800);
const dataDir = mkdtempSync(join(tmpdir(), "works-demo-"));
const base = `http://127.0.0.1:${port}`;
let backend;
const api = async (path) => (await fetch(base + path, { headers: { Authorization: `Bearer ${token}` } })).json();

before(async () => {
  runSeedScript(dataDir, { log: () => {} });
  backend = spawn(findPython(), ["main.py"], { cwd: join(repoRoot, "services", "agent"), env: { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_API_TOKEN: token, PORT: String(port) }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + "/health")).ok) return;
    } catch {
      /* belum siap */
    }
    await sleep(300);
  }
  throw new Error("backend tidak siap");
});
after(async () => {
  if (backend && backend.exitCode === null) {
    const exited = new Promise((resolve) => backend.once("exit", resolve));
    backend.kill();
    await exited;
  }
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    /* Windows: berkas masih dikunci proses anak backend; folder sementara OS yang membersihkan */
  }
});

test("seedDemo mengisi lalu idempoten", async () => {
  const first = await seedDemo(base, { log: () => {}, token });
  assert.equal(first.created, 3);
  assert.deepEqual(first.unsupported.filter((u) => u.includes("belum ada")), []);
  const second = await seedDemo(base, { log: () => {}, token });
  assert.equal(second.created, 0);
  assert.equal(second.skipped, 3);

  const active = (await api("/api/conversations?limit=100")).conversations;
  const titles = active.map((c) => c.title);
  assert.ok(titles.includes("[Demo] Galeri activity"));
  assert.equal(titles.filter((t) => t === "[Demo] Berbintang").length, 1);
  assert.equal(active.find((c) => c.title === "[Demo] Berbintang").pinned, true);
  assert.equal(active.find((c) => c.title === "[Demo] Dari WhatsApp").origin_channel, "whatsapp");
  assert.equal((await api("/api/conversations?archived=true&limit=100")).conversations.filter((c) => c.title === "[Demo] Diarsipkan").length, 1);
  const galeri = active.find((c) => c.title === "[Demo] Galeri activity");
  assert.equal((await api(`/api/checkpoints?conversation_id=${galeri.id}`)).turns[0].files.length, 2);
  const side = active.find((c) => c.title === "[Demo] Side chat dan chapters");
  assert.equal((await api(`/api/conversations/${side.id}/side-chats`)).side_chats.length, 2);
  assert.ok((await api(`/api/conversations/${side.id}/goal`)).goal);

  // 1.3: sumber web, folder git, subagen, kartu tertunda
  const by = (title) => active.find((c) => c.title === title);
  const srcConv = by("[Demo] Jawaban dengan 5 sumber");
  const msgs = (await api(`/api/conversations/${srcConv.id}/messages`)).messages;
  assert.equal(msgs.find((m) => m.role === "assistant").web_sources.length, 5);
  assert.ok(by("[Demo] Folder git (2 branch, 1 worktree)").work_folder || (await api(`/api/conversations/${by("[Demo] Folder git (2 branch, 1 worktree)").id}/work-folder`)).path);
  for (const title of ["[Demo] Pertanyaan tertunda", "[Demo] Izin tertunda", "[Demo] Izin kedaluwarsa"]) assert.ok(by(title), title);
  assert.equal(seedDemoRunning(dataDir, { log: () => {} }).running, 1);
  assert.equal(seedDemoRunning(dataDir, { log: () => {} }).running, 0);
  const runs = (await api("/api/subagents/runs?limit=50")).runs ?? [];
  assert.deepEqual(runs.map((r) => r.status).sort(), ["completed", "running"]);
});

test("skrip seed kedua tidak menambah baris dan menolak folder tak aman", () => {
  const again = runSeedScript(dataDir, { log: () => {} });
  assert.equal(Object.values(again).reduce((a, b) => a + b, 0), 0);
  assert.throws(() => runSeedScript(join(repoRoot, "tmp-demo-ditolak"), { log: () => {} }), /menolak/);
  assert.throws(() => runSeedScript("", { log: () => {} }), /dataDir wajib/);
});
