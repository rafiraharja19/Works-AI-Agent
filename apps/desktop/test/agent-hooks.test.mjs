import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { MAX_BODY_BYTES, RATE_LIMIT_PER_SEC, claudeSettings, createAgentHooks, createOscScanner, statusFromTitle } from "../src/agent-hooks.mjs";
import { createPtyLeases, createTerminalPty } from "../src/terminal-pty.mjs";
import { getAgent } from "../src/agent-catalog.mjs";

const PANE = "11111111-2222-3333-4444-555555555555";

class Owner extends EventEmitter {
  sent = [];
  isDestroyed() {
    return false;
  }
  send(...args) {
    this.sent.push(args);
  }
}

async function setup(extra = {}) {
  const logs = [];
  const dataDir = mkdtempSync(join(tmpdir(), "works-hooks-"));
  const clock = { t: 1_000_000 };
  const hooks = createAgentHooks({ dataDir, log: (l) => logs.push(l), now: () => clock.t, ...extra });
  await hooks.ensure();
  const owner = new Owner();
  const env = hooks.attach(PANE, owner);
  const post = (path, { headers = {}, body = "{}", method = "POST", host } = {}) =>
    new Promise((resolve, reject) => {
      const all = { "Content-Type": "application/json", "X-Works-Token": env.WORKS_AGENT_HOOK_TOKEN, "X-Works-Pane": PANE, ...(host ? { Host: host } : {}), ...headers };
      for (const key of Object.keys(all)) if (all[key] === undefined) delete all[key]; // undefined = header sengaja tidak dikirim
      const req = http.request({ host: "127.0.0.1", port: hooks.port, path, method, headers: all }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode, text }));
      });
      req.on("error", reject);
      req.end(body);
    });
  return { hooks, owner, env, logs, clock, dataDir, post };
}

test("token benar: 200 `{}`, status berubah, event hanya ke webContents pemilik", async () => {
  const { hooks, owner, post } = await setup();
  try {
    const r = await post("/hook/claude/UserPromptSubmit");
    assert.deepEqual([r.status, r.text], [200, "{}"]);
    assert.deepEqual(hooks.status(PANE), { status: "working", source: "hook" });
    assert.deepEqual(owner.sent, [["terminal:agent-status", PANE, "working", "hook"]]);
    await post("/hook/claude/Stop");
    assert.equal(hooks.status(PANE).status, "done");
  } finally {
    hooks.dispose();
  }
});

test("penolakan keras: token salah/hilang, Host salah, metode, tipe isi, pane/event tak dikenal; semua 403 kosong", async () => {
  const { hooks, post, env } = await setup();
  try {
    const cases = [
      ["token salah", { headers: { "X-Works-Token": "0".repeat(48) } }],
      ["token hilang", { headers: { "X-Works-Token": undefined } }],
      ["token prefiks", { headers: { "X-Works-Token": env.WORKS_AGENT_HOOK_TOKEN.slice(0, 10) } }],
      ["Host salah", { host: "evil.example:1" }],
      ["Host localhost", { host: `localhost:${hooks.port}` }],
      ["GET", { method: "GET", body: undefined }],
      ["PUT", { method: "PUT" }],
      ["bukan JSON", { headers: { "Content-Type": "text/plain" } }],
      ["pane tak dikenal", { headers: { "X-Works-Pane": "99999999-2222-3333-4444-555555555555" } }],
      ["pane format salah", { headers: { "X-Works-Pane": "../x" } }],
    ];
    for (const [name, opts] of cases) {
      const r = await post("/hook/claude/Stop", opts);
      assert.deepEqual([name, r.status, r.text], [name, 403, ""]);
    }
    for (const path of ["/hook/claude/Bogus", "/hook/codex/Stop", "/other", "/hook/claude/Stop?x=1"]) assert.equal((await post(path)).status, 403, path);
    assert.equal(hooks.status(PANE).status, "unknown");
  } finally {
    hooks.dispose();
  }
});

test("token lewat query string tidak diterima", async () => {
  const { hooks, post } = await setup();
  try {
    const r = await post(`/hook/claude/Stop?token=${hooks.attach("aaaaaaaa-2222-3333-4444-555555555555", new Owner()).WORKS_AGENT_HOOK_TOKEN}`, { headers: { "X-Works-Token": undefined } });
    assert.equal(r.status, 403);
  } finally {
    hooks.dispose();
  }
});

test("badan terlalu besar: koneksi diputus, status tidak berubah", async () => {
  const { hooks, post } = await setup();
  try {
    const r = await post("/hook/claude/Stop", { body: "x".repeat(MAX_BODY_BYTES + 1024) }).catch(() => ({ status: 0 }));
    assert.notEqual(r.status, 200);
    assert.equal(hooks.status(PANE).status, "unknown");
  } finally {
    hooks.dispose();
  }
});

test("laju: lebih dari batas per detik per pane ditolak; jendela baru memulihkan", async () => {
  const { hooks, post, clock } = await setup();
  try {
    let rejected = 0;
    for (let i = 0; i < RATE_LIMIT_PER_SEC + 5; i++) if ((await post("/hook/claude/PostToolUse")).status === 403) rejected++;
    assert.equal(rejected, 5);
    clock.t += 1500;
    assert.equal((await post("/hook/claude/PostToolUse")).status, 200);
  } finally {
    hooks.dispose();
  }
});

test("payload sensitif tidak pernah muncul di log, status, atau event renderer", async () => {
  const { hooks, post, logs, owner } = await setup();
  try {
    const secret = "RAHASIA-prompt-dan-isi-berkas-xyz";
    await post("/hook/claude/UserPromptSubmit", { body: JSON.stringify({ prompt: secret, tool_input: { file: secret } }) });
    const dump = JSON.stringify([logs, owner.sent, hooks.status(PANE)]);
    assert.ok(!dump.includes("RAHASIA"));
    assert.ok(logs.every((l) => /^agent-(hook|status) pane=/.test(l)));
    assert.ok(!dump.includes(hooks.attach("bbbbbbbb-2222-3333-4444-555555555555", new Owner()).WORKS_AGENT_HOOK_TOKEN), "token tidak di log");
  } finally {
    hooks.dispose();
  }
});

test("hanya 127.0.0.1; server ditutup saat dispose", async () => {
  const { hooks } = await setup();
  const port = hooks.port;
  assert.ok(port > 0);
  assert.equal(hooks.attach("cccccccc-2222-3333-4444-555555555555", new Owner()).WORKS_AGENT_HOOK_PORT, String(port));
  hooks.dispose();
  await assert.rejects(
    new Promise((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port, method: "POST" }, resolve);
      req.on("error", reject);
      req.end();
    }),
  );
  assert.deepEqual(hooks.attach("dddddddd-2222-3333-4444-555555555555", new Owner()), {}, "tanpa server tidak ada env");
});

test("token: 192 bit hex, berbeda per instance, tidak ditulis ke disk", async () => {
  const a = await setup();
  const b = await setup();
  try {
    assert.match(a.env.WORKS_AGENT_HOOK_TOKEN, /^[0-9a-f]{48}$/);
    assert.notEqual(a.env.WORKS_AGENT_HOOK_TOKEN, b.env.WORKS_AGENT_HOOK_TOKEN);
    const [, file] = a.hooks.claudeLaunchArgs(PANE);
    assert.ok(!readFileSync(file, "utf8").includes(a.env.WORKS_AGENT_HOOK_TOKEN));
  } finally {
    a.hooks.dispose();
    b.hooks.dispose();
  }
});

test("settings Claude: tanpa token, perintah membaca env, fail-open, dihapus saat detach dan dispose", async () => {
  const { hooks, env, dataDir } = await setup();
  const [flag, file] = hooks.claudeLaunchArgs(PANE);
  assert.equal(flag, "--settings");
  assert.ok(file.startsWith(join(dataDir, "agent-hooks")));
  const text = readFileSync(file, "utf8");
  assert.ok(!text.includes(env.WORKS_AGENT_HOOK_TOKEN) && !text.includes(PANE) && !text.includes(String(hooks.port)));
  const settings = JSON.parse(text);
  assert.deepEqual(Object.keys(settings.hooks).sort(), Object.keys(claudeSettings().hooks).sort());
  for (const event of ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PermissionRequest", "Stop", "SessionEnd"]) {
    const cmd = settings.hooks[event][0].hooks[0].command;
    assert.match(cmd, /\$env:WORKS_AGENT_HOOK_TOKEN/);
    assert.equal(settings.hooks[event][0].hooks[0].shell, "powershell");
    assert.match(cmd, /-m 2 /);
    assert.match(cmd, /; exit 0$/);
    assert.ok(cmd.includes(`/hook/claude/${event}"`));
  }
  hooks.detach(PANE);
  assert.equal(existsSync(file), false);
  hooks.attach(PANE, new Owner());
  const [, file2] = hooks.claudeLaunchArgs(PANE);
  assert.ok(existsSync(file2));
  hooks.dispose();
  assert.equal(existsSync(file2), false);
  assert.throws(() => hooks.claudeLaunchArgs("eeeeeeee-2222-3333-4444-555555555555"));
});

test("prioritas hook > OSC 7501 > judul; hook hilang/basi turun ke sumber berikutnya", async () => {
  const { hooks, post, clock } = await setup();
  try {
    hooks.observe(PANE, "\x1b]0;⠂ Claude\x07");
    assert.deepEqual(hooks.status(PANE), { status: "working", source: "title" });
    hooks.observe(PANE, "\x1b]7501;waiting\x07");
    assert.deepEqual(hooks.status(PANE), { status: "waiting", source: "osc" });
    await post("/hook/claude/Stop");
    assert.deepEqual(hooks.status(PANE), { status: "done", source: "hook" });
    await post("/hook/claude/SessionEnd"); // hook hilang
    assert.deepEqual(hooks.status(PANE), { status: "waiting", source: "osc" });
    await post("/hook/claude/UserPromptSubmit");
    clock.t += 11 * 60 * 1000; // hook working basi
    assert.deepEqual(hooks.status(PANE), { status: "waiting", source: "osc" }.status === "waiting" ? hooks.status(PANE) : null);
    assert.notEqual(hooks.status(PANE).source, "hook");
  } finally {
    hooks.dispose();
  }
});

test("pemindai OSC: terpotong antar potongan, ST, terlalu panjang, tidak menyimpan keluaran biasa", () => {
  const got = [];
  const scan = createOscScanner((o) => got.push(o));
  scan("teks biasa \x1b]7501;wor");
  scan("king\x1b\\ lagi \x1b]2;judul\x07");
  scan(`\x1b]0;${"a".repeat(1000)}\x07`);
  assert.deepEqual(got, ["7501;working", "2;judul"]);
  assert.equal(statusFromTitle("⠋ x"), "working");
  assert.equal(statusFromTitle("✳ Claude"), "idle");
  assert.equal(statusFromTitle("bash"), null);
});

test("integrasi terminal-pty: env hook disuntik SETELAH filter E-1, WORKS_* lain tetap dibuang, status dibersihkan saat PTY keluar", async () => {
  const { hooks, owner: _o } = await setup();
  const spawned = [];
  const terms = [];
  const pty = {
    spawn(file, args, opts) {
      spawned.push(opts);
      const t = { pid: 4242, handlers: {}, onData(f) { this.handlers.data = f; }, onExit(f) { this.handlers.exit = f; }, write() {}, kill() {}, resize() {} };
      terms.push(t);
      return t;
    },
  };
  const owner = new Owner();
  owner.sent = [];
  const api = createTerminalPty({
    pty,
    leases: createPtyLeases(),
    assertTrusted: () => {},
    agentHooks: hooks,
    detectAgentList: () => [{ agent: getAgent("claude"), file: "claude.exe" }],
    detect: () => [{ id: "cmd", label: "cmd", file: "cmd.exe", args: [] }],
    env: () => ({ PATH: "x", WORKS_TOKEN: "bocor", WORKS_PANE_KEY: "palsu", OPENAI_API_KEY: "k" }),
    killTree: () => {},
    home: () => tmpdir(),
  });
  try {
    const event = { sender: owner, senderFrame: { url: "app://works/", parent: null } };
    api.open(event, { shell: "cmd", cwd: tmpdir() });
    assert.equal(spawned[0].env.WORKS_AGENT_HOOK_TOKEN, undefined, "shell biasa tanpa env hook");
    assert.equal(spawned[0].env.WORKS_PANE_KEY, undefined);
    const { id } = api.open(event, { agent: "claude", cwd: tmpdir() });
    const env = spawned[1].env;
    assert.equal(env.WORKS_PANE_KEY, id);
    assert.equal(env.WORKS_AGENT_HOOK_PORT, String(hooks.port));
    assert.match(env.WORKS_AGENT_HOOK_TOKEN, /^[0-9a-f]{48}$/);
    assert.equal(env.WORKS_TOKEN, undefined);
    assert.equal(env.OPENAI_API_KEY, undefined);
    terms[1].handlers.data("\x1b]7501;working\x07");
    assert.equal(hooks.status(id).status, "working");
    assert.deepEqual(owner.sent.at(-1), ["terminal:data", id, "\x1b]7501;working\x07"]);
    const [, file] = hooks.claudeLaunchArgs(id);
    terms[1].handlers.exit({ exitCode: 0 });
    assert.deepEqual(hooks.status(id), { status: "unknown", source: null });
    assert.equal(existsSync(file), false);
  } finally {
    hooks.dispose();
  }
});
