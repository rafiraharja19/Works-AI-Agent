import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { MAX_PTYS, MAX_WRITE_BYTES, createPtyLeases, createTerminalPty, detectShells, isSecretEnvName, sanitizeEnv } from "../src/terminal-pty.mjs";

const TRUSTED = "app://works/";
const assertTrusted = (event) => {
  if (!String(event.senderFrame?.url ?? "").startsWith(TRUSTED)) throw new Error("pengirim tidak dipercaya");
};

class FakeWebContents extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
    this.destroyedFlag = false;
  }
  isDestroyed() {
    return this.destroyedFlag;
  }
  send(channel, ...args) {
    this.sent.push([channel, ...args]);
  }
  event(url = `${TRUSTED}index.html`, parent = null) {
    return { sender: this, senderFrame: { url, parent } };
  }
}

function fakePty() {
  const terms = [];
  return {
    terms,
    spawn(file, args, options) {
      const term = { file, args, options, pid: 1000 + terms.length, written: [], killed: false, size: null, dataCb: null, exitCb: null };
      term.onData = (cb) => (term.dataCb = cb);
      term.onExit = (cb) => (term.exitCb = cb);
      term.write = (data) => term.written.push(data);
      term.resize = (c, r) => (term.size = [c, r]);
      term.kill = () => (term.killed = true);
      term.flowLog = [];
      term.pause = () => term.flowLog.push("pause");
      term.resume = () => term.flowLog.push("resume");
      terms.push(term);
      return term;
    },
  };
}

const ALL_SHELLS = () => [
  { id: "powershell", label: "PowerShell", file: "C:\\Windows\\ps.exe", args: ["-NoLogo"] },
  { id: "cmd", label: "Command Prompt", file: "C:\\Windows\\cmd.exe", args: [] },
  { id: "git-bash", label: "Git Bash", file: "C:\\Git\\bash.exe", args: ["--login", "-i"] },
  { id: "wsl", label: "WSL", file: "C:\\Windows\\wsl.exe", args: [] },
];

function setup(overrides = {}) {
  const pty = fakePty();
  const leases = createPtyLeases();
  const logs = [];
  const killedTrees = [];
  const home = mkdtempSync(join(tmpdir(), "works-pty-home-"));
  const api = createTerminalPty({
    pty,
    leases,
    assertTrusted,
    log: (line) => logs.push(line),
    env: () => ({ PATH: "C:\\bin", USERPROFILE: "C:\\Users\\x", WORKS_TOKEN: "t", OPENAI_API_KEY: "k" }),
    detect: ALL_SHELLS,
    home: () => home,
    killTree: (pid) => killedTrees.push(pid),
    ...overrides,
  });
  return { api, pty, leases, logs, killedTrees, home };
}

test("G-7 sanitizeEnv: URL/DSN/connection string hanya dibuang bila nilainya berkredensial; nama memuat kata rahasia dibuang", () => {
  const out = sanitizeEnv({
    DATABASE_URL: "postgres://u:p@h/db", REDIS_URI: "redis://:pw@h:6379", SENTRY_DSN: "https://key@o1.ingest.sentry.io/1", DB_CONNECTION_STRING: "Server=h;Password=x",
    SAFE_URL: "sqlite:///x.db", HOMEPAGE_URL: "https://example.com/a", CONNECTION_STRING: "Server=h;Trusted_Connection=yes",
    GITHUB_TOKEN_FOR_CI: "a", my_secret_key_2: "b", STRIPE_PASSWD: "c", SOME_PRIVATE_KEY_PATH: "d", AZURE_CREDENTIAL_X: "e",
    PATH: "p", HOME: "h", USERPROFILE: "u", PSModulePath: "m", ProgramFiles: "pf", SystemRoot: "s", LANG: "en", EDITOR: "vim", NO_PROXY: "x",
  });
  for (const gone of ["DATABASE_URL", "REDIS_URI", "SENTRY_DSN", "DB_CONNECTION_STRING", "GITHUB_TOKEN_FOR_CI", "my_secret_key_2", "STRIPE_PASSWD", "SOME_PRIVATE_KEY_PATH", "AZURE_CREDENTIAL_X"]) assert.ok(!(gone in out), `${gone} harus dibuang`);
  for (const kept of ["SAFE_URL", "HOMEPAGE_URL", "CONNECTION_STRING", "PATH", "HOME", "USERPROFILE", "PSModulePath", "ProgramFiles", "SystemRoot", "LANG", "EDITOR", "NO_PROXY"]) assert.ok(kept in out, `${kept} harus tetap`);
  assert.equal(isSecretEnvName("DATABASE_URL"), false); // tanpa nilai: tidak ada bukti kredensial
});

test("sanitizeEnv: WORKS_*, kunci penyedia, token/rahasia dibuang; variabel lain tetap", () => {
  const out = sanitizeEnv({
    PATH: "p", Path: "p2", USERPROFILE: "u", TEMP: "t", NODE_ENV: "x", HF_HOME_NOT: "y",
    WORKS_TOKEN: "a", works_data_dir: "b", OPENAI_API_KEY: "c", ANTHROPIC_AUTH_TOKEN: "d", GEMINI_API_KEY: "e", GOOGLE_API_KEY: "f",
    MY_SERVICE_API_KEY: "g", SOME_SECRET: "h", DB_PASSWORD: "i", GITHUB_TOKEN: "j", AWS_SECRET_ACCESS_KEY: "k", AWS_SESSION_TOKEN: "l", OPENROUTER_BASE: "m",
    undefinedValue: undefined,
  });
  for (const gone of ["WORKS_TOKEN", "works_data_dir", "OPENAI_API_KEY", "ANTHROPIC_AUTH_TOKEN", "GEMINI_API_KEY", "GOOGLE_API_KEY", "MY_SERVICE_API_KEY", "SOME_SECRET", "DB_PASSWORD", "GITHUB_TOKEN", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "OPENROUTER_BASE", "undefinedValue"]) {
    assert.ok(!(gone in out), `${gone} harus dibuang`);
  }
  for (const kept of ["PATH", "Path", "USERPROFILE", "TEMP", "NODE_ENV"]) assert.ok(kept in out, `${kept} harus tetap`);
  assert.equal(out.TERM, "xterm-256color");
  assert.ok(!isSecretEnvName("COMPUTERNAME"));
  assert.ok(!isSecretEnvName("KEYBOARD_LAYOUT"));
  assert.ok(isSecretEnvName("Anthropic_Api_Key"));
});

test("detectShells: Git Bash di folder pasang bebas lewat gitRoots (registri)", () => {
  const env = { SystemRoot: "C:\\Windows", ProgramFiles: "C:\\Program Files" };
  const bash = join("D:\\Git", "bin", "bash.exe");
  const found = detectShells({ env, platform: "win32", exists: (file) => file === bash, gitRoots: ["D:\\Git"] });
  assert.deepEqual(found.map((item) => item.id), ["git-bash"]);
  assert.equal(found[0].file, bash);
  assert.deepEqual(detectShells({ env, platform: "win32", exists: (file) => file === bash, gitRoots: [] }), []);
});

test("detectShells: hanya yang terpasang, jalur dari konstanta sistem bukan PATH", () => {
  const present = new Set(["C:\\Windows\\System32\\cmd.exe", "C:\\Program Files\\Git\\bin\\bash.exe"]);
  const found = detectShells({ env: { SystemRoot: "C:\\Windows", ProgramFiles: "C:\\Program Files" }, platform: "win32", exists: (p) => present.has(p) });
  assert.deepEqual(found.map((s) => s.id), ["cmd", "git-bash"]);
  assert.deepEqual(detectShells({ env: {}, platform: "linux", exists: () => true }), []);
});

test("shells(): hanya id dan label, tanpa jalur biner", () => {
  const { api } = setup();
  const list = api.shells(new FakeWebContents().event());
  assert.deepEqual(list.map((s) => Object.keys(s).sort()), [["id", "label"], ["id", "label"], ["id", "label"], ["id", "label"]]);
});

test("open: id shell tidak dikenal / jalur bebas / argumen ditolak; tidak ada spawn", () => {
  const { api, pty, leases } = setup();
  const wc = new FakeWebContents();
  for (const shell of ["C:\\Windows\\System32\\cmd.exe", "cmd.exe", "cmd /c calc", "bash", "", null, 5, {}, "POWERSHELL", "__proto__"]) {
    assert.throws(() => api.open(wc.event(), { shell }), /shell tidak dikenal/, String(shell));
  }
  assert.throws(() => api.open(wc.event(), null), /argumen/);
  assert.throws(() => api.open(wc.event(), "cmd"), /argumen/);
  assert.equal(pty.terms.length, 0);
  assert.equal(leases.active, 0);
});

test("open: shell yang tidak terpasang ditolak", () => {
  const { api, pty } = setup({ detect: () => ALL_SHELLS().slice(0, 1) });
  assert.throws(() => api.open(new FakeWebContents().event(), { shell: "wsl" }), /tidak terpasang/);
  assert.equal(pty.terms.length, 0);
});

test("open: file/args tetap dari daftar, env tersaring, argumen tambahan renderer diabaikan", () => {
  const { api, pty, home } = setup();
  const wc = new FakeWebContents();
  const session = api.open(wc.event(), { shell: "git-bash", cwd: home, cols: 100, rows: 30, args: ["-c", "calc"], file: "evil.exe", env: { X: "1" } });
  assert.match(session.id, /^[0-9a-f-]{36}$/);
  const term = pty.terms[0];
  assert.equal(term.file, "C:\\Git\\bash.exe");
  assert.deepEqual(term.args, ["--login", "-i"]);
  assert.equal(term.options.cwd, home);
  assert.deepEqual([term.options.cols, term.options.rows], [100, 30]);
  assert.ok(!("WORKS_TOKEN" in term.options.env) && !("OPENAI_API_KEY" in term.options.env));
  assert.equal(term.options.env.PATH, "C:\\bin");
  assert.ok(!("X" in term.options.env));
});

test("open: cwd tidak sah / bukan folder / tidak ada → folder home", () => {
  const { api, pty, home } = setup();
  const wc = new FakeWebContents();
  const file = join(home, "berkas.txt");
  writeFileSync(file, "x");
  for (const cwd of [undefined, null, 5, "", "relatif", "\\\\server\\share", join(home, "tidak-ada"), file, `${home}\0x`]) api.kill(wc.event(), api.open(wc.event(), { shell: "cmd", cwd }).id);
  assert.equal(pty.terms.length, 9);
  for (const term of pty.terms) assert.equal(term.options.cwd, home);
});

test("open/resize: cols/rows dibatasi", () => {
  const { api } = setup();
  const wc = new FakeWebContents();
  for (const [cols, rows] of [[0, 24], [1, 24], [501, 24], [80, 0], [80, 201], [80.5, 24], ["80", 24], [NaN, 24], [Infinity, 24]]) {
    assert.throws(() => api.open(wc.event(), { shell: "cmd", cols, rows }), /tidak valid/, `${cols}x${rows}`);
  }
  const { id } = api.open(wc.event(), { shell: "cmd" });
  assert.throws(() => api.resize(wc.event(), id, 9999, 24), /tidak valid/);
  assert.equal(api.resize(wc.event(), id, 120, 40), true);
});

test("write: batas ukuran dan tipe; sesi tak dikenal ditolak", () => {
  const { api, pty } = setup();
  const wc = new FakeWebContents();
  const { id } = api.open(wc.event(), { shell: "cmd" });
  assert.equal(api.write(wc.event(), id, "dir\r"), true);
  assert.deepEqual(pty.terms[0].written, ["dir\r"]);
  for (const data of ["", null, 5, {}, "a".repeat(MAX_WRITE_BYTES + 1), "é".repeat(MAX_WRITE_BYTES / 2 + 1)]) assert.throws(() => api.write(wc.event(), id, data), /tidak valid/);
  assert.equal(api.write(wc.event(), id, "a".repeat(MAX_WRITE_BYTES)), true);
  for (const bad of ["x", "", null, 1, "00000000-0000-0000-0000-000000000000"]) assert.throws(() => api.write(wc.event(), bad, "a"), /sesi/);
});

test("kepemilikan: webContents lain tidak bisa write/resize/kill", () => {
  const { api, pty } = setup();
  const a = new FakeWebContents();
  const b = new FakeWebContents();
  const { id } = api.open(a.event(), { shell: "cmd" });
  assert.throws(() => api.write(b.event(), id, "x"), /sesi tidak ditemukan/);
  assert.throws(() => api.resize(b.event(), id, 80, 24), /sesi tidak ditemukan/);
  assert.throws(() => api.kill(b.event(), id), /sesi tidak ditemukan/);
  assert.equal(pty.terms[0].written.length, 0);
  assert.equal(pty.terms[0].killed, false);
});

test("data/exit hanya ke webContents pemilik; isi tidak masuk log", () => {
  const { api, pty, logs, leases } = setup();
  const a = new FakeWebContents();
  const b = new FakeWebContents();
  const { id } = api.open(a.event(), { shell: "cmd" });
  api.open(b.event(), { shell: "cmd" });
  pty.terms[0].dataCb("RAHASIA-KELUARAN");
  assert.deepEqual(a.sent, [["terminal:data", id, "RAHASIA-KELUARAN"]]);
  assert.deepEqual(b.sent, []);
  api.write(a.event(), id, "ketik-rahasia\r");
  pty.terms[0].exitCb({ exitCode: 3 });
  assert.deepEqual(a.sent.at(-1), ["terminal:exit", id, 3, null]);
  assert.equal(leases.active, 1);
  assert.throws(() => api.write(a.event(), id, "x"), /sesi/);
  const dump = logs.join("\n");
  assert.ok(!dump.includes("RAHASIA") && !dump.includes("ketik") && !dump.includes("Temp") && !/[A-Z]:\\/.test(dump), dump);
  assert.match(dump, /exit code=3/);
});

test("batas E-2: ke-7 ditolak, slot dilepas setelah exit dan kill", () => {
  const { api, pty, leases } = setup();
  const wc = new FakeWebContents();
  const ids = Array.from({ length: MAX_PTYS }, () => api.open(wc.event(), { shell: "cmd" }).id);
  assert.throws(() => api.open(wc.event(), { shell: "cmd" }), /terlalu banyak terminal/);
  assert.equal(pty.terms.length, MAX_PTYS);
  pty.terms[0].exitCb({ exitCode: 0 });
  assert.equal(leases.active, MAX_PTYS - 1);
  const next = api.open(wc.event(), { shell: "cmd" });
  assert.throws(() => api.open(wc.event(), { shell: "cmd" }), /terlalu banyak/);
  api.kill(wc.event(), next.id);
  assert.equal(leases.active, MAX_PTYS - 1);
  api.open(wc.event(), { shell: "cmd" });
  assert.equal(ids.length, MAX_PTYS);
});

test("leases bersama: slot yang disewa pihak lain (kartu Run 34.11) dihitung", () => {
  const { api, leases } = setup();
  const releases = Array.from({ length: MAX_PTYS - 1 }, () => leases.acquire());
  const wc = new FakeWebContents();
  api.open(wc.event(), { shell: "cmd" });
  assert.throws(() => api.open(wc.event(), { shell: "cmd" }), /terlalu banyak/);
  releases[0]();
  releases[0](); // pelepasan ganda tidak menghitung dua kali
  assert.equal(leases.active, MAX_PTYS - 1);
});

test("spawn gagal: slot dilepas dan pesan asli (jalur) tidak diteruskan", () => {
  const { api, leases } = setup({ pty: { spawn: () => { throw Object.assign(new Error("gagal C:\\rahasia\\x.exe"), { code: "ENOENT" }); } } });
  assert.throws(() => api.open(new FakeWebContents().event(), { shell: "cmd" }), (error) => !error.message.includes("rahasia") && /ENOENT/.test(error.message));
  assert.equal(leases.active, 0);
});

test("kill: pohon proses dihentikan dan slot dilepas", () => {
  const { api, pty, killedTrees, leases } = setup();
  const wc = new FakeWebContents();
  const { id } = api.open(wc.event(), { shell: "cmd" });
  api.kill(wc.event(), id);
  assert.equal(pty.terms[0].killed, true);
  assert.deepEqual(killedTrees, [pty.terms[0].pid]);
  assert.equal(leases.active, 0);
  pty.terms[0].dataCb("telat"); // keluaran setelah kill dibuang
  assert.deepEqual(wc.sent, []);
});

test("pembersihan: webContents destroyed / render gone / reload; hash tidak; sesi webContents lain tetap", () => {
  const { api, pty, killedTrees, leases } = setup();
  const a = new FakeWebContents();
  const b = new FakeWebContents();
  api.open(a.event(), { shell: "cmd" });
  api.open(a.event(), { shell: "cmd" });
  api.open(b.event(), { shell: "cmd" });
  a.emit("did-start-navigation", { isMainFrame: true, isSameDocument: true });
  a.emit("did-start-navigation", { isMainFrame: false, isSameDocument: false });
  assert.equal(leases.active, 3);
  a.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false }); // reload
  assert.equal(leases.active, 1);
  assert.deepEqual(killedTrees.sort(), [pty.terms[0].pid, pty.terms[1].pid].sort());
  assert.equal(pty.terms[2].killed, false);
  api.open(a.event(), { shell: "cmd" });
  a.emit("render-process-gone");
  assert.equal(leases.active, 1);
  api.open(a.event(), { shell: "cmd" });
  a.destroyedFlag = true;
  a.emit("destroyed");
  assert.equal(leases.active, 1);
  assert.equal(api.active, 1);
});

test("dispose (before-quit/will-quit): semua PTY dibunuh, idempotent", () => {
  const { api, pty, killedTrees, leases } = setup();
  const a = new FakeWebContents();
  const b = new FakeWebContents();
  api.open(a.event(), { shell: "cmd" });
  api.open(b.event(), { shell: "powershell" });
  api.dispose();
  api.dispose();
  assert.ok(pty.terms.every((t) => t.killed));
  assert.equal(killedTrees.length, 2);
  assert.equal(leases.active, 0);
  assert.equal(api.active, 0);
});

test("assertTrusted: URL asing, tanpa frame, dan frame non-utama ditolak di semua IPC", () => {
  const { api, pty } = setup();
  const wc = new FakeWebContents();
  const { id } = api.open(wc.event(), { shell: "cmd" });
  const bad = [wc.event("https://evil.example/"), wc.event(""), { sender: wc, senderFrame: null }, wc.event(`${TRUSTED}index.html`, { url: "x" })];
  for (const event of bad) {
    assert.throws(() => api.shells(event));
    assert.throws(() => api.open(event, { shell: "cmd" }));
    assert.throws(() => api.write(event, id, "x"));
    assert.throws(() => api.resize(event, id, 80, 24));
    assert.throws(() => api.kill(event, id));
  }
  assert.equal(pty.terms.length, 1);
  assert.equal(pty.terms[0].written.length, 0);
});

test("flow: pause/resume hanya milik pemilik, argumen harus boolean", () => {
  const { api, pty } = setup();
  const a = new FakeWebContents();
  const b = new FakeWebContents();
  const { id } = api.open(a.event(), { shell: "cmd" });
  api.flow(a.event(), id, true);
  api.flow(a.event(), id, false);
  assert.deepEqual(pty.terms[0].flowLog, ["pause", "resume"]);
  assert.throws(() => api.flow(a.event(), id, "ya"), /argumen tidak valid/);
  assert.throws(() => api.flow(b.event(), id, true), /sesi tidak ditemukan/);
});

// --- Agent CLI (34.5c) -----------------------------------------------------------------------------------------------------------------
const AGENT_LIST = () => [
  { agent: { id: "claude", label: "Claude Code", resumeArgs: ["--continue"], hookProvider: "claude" }, file: "C:\\bin\\claude.exe" },
  { agent: { id: "codex", label: "Codex", resumeArgs: ["resume", "--last"] }, file: "D:\\bin\\codex.cmd" },
];
function agentSetup(overrides = {}) {
  const calls = [];
  const detached = [];
  const hooks = {
    attach: (id) => (calls.push(["attach", id]), { WORKS_PANE_KEY: "pane" }),
    claudeLaunchArgs: (id) => ["--settings", `C:\\tmp\\${id}.json`],
    observe() {},
    detach: (id) => detached.push(id),
  };
  return { ...setup({ agentHooks: hooks, detectAgentList: AGENT_LIST, ...overrides }), detached, calls };
}
test("agents: hanya yang terpasang, tanpa jalur biner; ditolak dari pengirim tidak dipercaya; cache singkat + refresh", () => {
  let t = 0;
  let scans = 0;
  const { api } = setup({ detectAgentList: () => (scans++, AGENT_LIST()), now: () => t });
  const wc = new FakeWebContents();
  assert.deepEqual(api.agents(wc.event()), [
    { id: "claude", label: "Claude Code", resume: true },
    { id: "codex", label: "Codex", resume: true },
  ]);
  api.agents(wc.event());
  assert.equal(scans, 1, "dalam jendela cache tidak memindai ulang");
  api.agents(wc.event(), true);
  assert.equal(scans, 2, "refresh memindai ulang");
  t = 60_000;
  api.agents(wc.event());
  assert.equal(scans, 3, "cache kedaluwarsa");
  assert.throws(() => api.agents(wc.event("https://evil.example/")), /tidak dipercaya/);
});

test("open agent: id katalog -> executable + argv dari main; Claude mendapat --settings; env E-1 tetap", () => {
  const { api, pty, logs } = agentSetup();
  const wc = new FakeWebContents();
  const result = api.open(wc.event(), { agent: "claude", cwd: undefined });
  assert.equal(result.shell, "agent:claude");
  assert.equal(api.sessionList()[0].busy, true); // 36.10b: agent CLI dianggap sibuk
  const term = pty.terms[0];
  assert.equal(term.file, "C:\\bin\\claude.exe");
  assert.deepEqual(term.args, ["--settings", `C:\\tmp\\${result.id}.json`]);
  assert.equal(term.options.env.WORKS_TOKEN, undefined);
  assert.equal(term.options.env.OPENAI_API_KEY, undefined);
  assert.equal(term.options.env.WORKS_PANE_KEY, "pane");
  assert.ok(logs.some((l) => l.includes("agent=claude resume=false")));
  assert.ok(logs.every((l) => !l.includes("C:\\bin") && !l.includes("settings")), "log hanya id/status");
});

test("open shell biasa: tanpa env hook & tanpa attach; tab agen: dengan env hook", () => {
  const { api, pty, calls } = agentSetup();
  const wc = new FakeWebContents();
  const { id } = api.open(wc.event(), { shell: "cmd" });
  const env = pty.terms[0].options.env;
  assert.equal(env.WORKS_PANE_KEY, undefined);
  assert.equal(env.WORKS_AGENT_HOOK_PORT, undefined);
  assert.equal(env.WORKS_AGENT_HOOK_TOKEN, undefined);
  assert.ok(!calls.some(([, attached]) => attached === id), "shell biasa tidak didaftarkan ke hook");
  const agent = api.open(wc.event(), { agent: "claude" });
  assert.equal(pty.terms[1].options.env.WORKS_PANE_KEY, "pane");
  assert.ok(calls.some(([, attached]) => attached === agent.id));
});

test("open agent: resume memakai resumeArgs katalog; shim .cmd lewat PowerShell", () => {
  const { api, pty } = agentSetup();
  const wc = new FakeWebContents();
  api.open(wc.event(), { agent: "claude", resume: true });
  assert.deepEqual(pty.terms[0].args.slice(0, 1), ["--continue"]);
  api.open(wc.event(), { agent: "codex", resume: true });
  assert.equal(pty.terms[1].file, "C:\\Windows\\ps.exe");
  assert.match(pty.terms[1].args[3], /^& 'D:\\bin\\codex\.cmd' 'resume' '--last'$/);
});

test("open agent: id tak dikenal, tidak terpasang, bentuk argumen liar, dan campuran shell+agent ditolak tanpa spawn/lease", () => {
  const { api, pty, leases } = agentSetup();
  const wc = new FakeWebContents();
  const before = leases.count?.() ?? 0;
  for (const request of [
    { agent: "nope" },
    { agent: "__proto__" },
    { agent: "hermes" }, // di katalog tetapi tidak terpasang
    { agent: "claude", shell: "cmd" },
    { agent: "claude", resume: "yes" },
    { agent: "claude", args: ["--dangerously-skip-permissions"], file: "C:\\evil.exe" },
    { shell: "cmd", resume: true },
  ]) {
    if ("args" in request) {
      // field liar diabaikan: argv tidak pernah berasal dari renderer
      api.open(wc.event(), request);
      assert.ok(!pty.terms.at(-1).args.includes("--dangerously-skip-permissions"));
      assert.notEqual(pty.terms.at(-1).file, "C:\\evil.exe");
      continue;
    }
    assert.throws(() => api.open(wc.event(), request), /agent|argumen|resume/, JSON.stringify(request));
  }
  assert.equal(pty.terms.length, 1);
  void before;
});

test("open agent: batas 6 PTY memberi galat dan tidak membuat sesi", () => {
  const { api, pty } = agentSetup();
  const wc = new FakeWebContents();
  for (let i = 0; i < MAX_PTYS; i += 1) api.open(wc.event(), { agent: "codex" });
  assert.throws(() => api.open(wc.event(), { agent: "claude" }), /terlalu banyak terminal/);
  assert.equal(pty.terms.length, MAX_PTYS);
});

test("agent: kill dan exit memanggil detach (hapus settings sementara) tepat sekali; spawn gagal juga membersihkan", () => {
  const { api, pty, detached } = agentSetup();
  const wc = new FakeWebContents();
  const a = api.open(wc.event(), { agent: "claude" });
  api.kill(wc.event(), a.id);
  assert.ok(detached.includes(a.id));
  const b = api.open(wc.event(), { agent: "claude" });
  pty.terms[1].exitCb({ exitCode: 0 });
  assert.ok(detached.includes(b.id));
  const failing = { spawn() { throw Object.assign(new Error("C:\\rahasia"), { code: "ENOENT" }); } };
  const { api: api2, detached: d2 } = agentSetup({ pty: failing });
  assert.throws(() => api2.open(wc.event(), { agent: "claude" }), (error) => !/rahasia/.test(error.message));
  assert.equal(d2.length, 1);
});

test("agent: keluaran tidak masuk log dan hanya dikirim ke webContents pemilik", () => {
  const { api, pty, logs } = agentSetup();
  const wc = new FakeWebContents();
  const other = new FakeWebContents();
  const { id } = api.open(wc.event(), { agent: "codex" });
  pty.terms[0].dataCb("RAHASIA-AGENT");
  assert.ok(wc.sent.some(([ch, , data]) => ch === "terminal:data" && data === "RAHASIA-AGENT"));
  assert.equal(other.sent.length, 0);
  assert.ok(logs.every((l) => !l.includes("RAHASIA-AGENT")));
  assert.throws(() => api.write(other.event(), id, "x"));
});

test("36.10a: sessionList memuat waktu mulai PTY untuk mengenali PID yang dipakai ulang", () => {
  const { api } = setup();
  const before = Date.now();
  api.open(new FakeWebContents().event(), { shell: "cmd" });
  const [session] = api.sessionList();
  assert.ok(session.startedAt >= before && session.startedAt <= Date.now());
  api.dispose();
});

test("36.10b: stopById menghentikan sesi, memberi tahu pemilik, dan menolak id asing", () => {
  const { api, killedTrees } = setup();
  const owner = new FakeWebContents();
  const { id } = api.open(owner.event(), { shell: "cmd" });
  const [{ pid, busy }] = api.sessionList();
  assert.equal(busy, false); // shell biasa; agent/run block sibuk
  assert.equal(api.stopById("asing"), false);
  assert.equal(api.stopById(id), true);
  assert.deepEqual(killedTrees, [pid]);
  assert.ok(owner.sent.some(([channel, sent]) => channel === "terminal:exit" && sent === id));
  assert.equal(api.active, 0);
  assert.equal(api.stopById(id), false);
});
