import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { MAX_CODE_CHARS, RUN_LANGUAGE_IDS, TOKEN_TTL_MS, createCodeRun, resolveInterpreter } from "../src/code-run.mjs";
import { createPtyLeases, createTerminalPty } from "../src/terminal-pty.mjs";

const TRUSTED = "app://works/";
const assertTrusted = (event) => {
  if (!String(event.senderFrame?.url ?? "").startsWith(TRUSTED)) throw new Error("pengirim tidak dipercaya");
};
class FakeWebContents extends EventEmitter {
  isDestroyed() {
    return false;
  }
  send() {}
  event(url = `${TRUSTED}index.html`) {
    return { sender: this, senderFrame: { url, parent: null } };
  }
}
const fakePty = () => {
  const terms = [];
  return {
    terms,
    spawn(file, args, options) {
      const term = { file, args, options, pid: 2000 + terms.length, killed: false };
      term.onData = () => {};
      term.onExit = (cb) => (term.exitCb = cb);
      term.write = () => {};
      term.resize = () => {};
      term.kill = () => (term.killed = true);
      terms.push(term);
      return term;
    },
  };
};
const PYTHON = { file: "C:\\py\\python.exe", args: [], label: "Python" };

function setup({ max, resolve = () => PYTHON, now } = {}) {
  const pty = fakePty();
  const home = mkdtempSync(join(tmpdir(), "works-run-home-"));
  const runDir = join(mkdtempSync(join(tmpdir(), "works-run-")), "run-code");
  const audits = [];
  const terminal = createTerminalPty({ pty, leases: createPtyLeases(max), assertTrusted, env: () => ({ PATH: "C:\\bin", WORKS_TOKEN: "t", OPENAI_API_KEY: "k" }), home: () => home, killTree: () => {} });
  const api = createCodeRun({ terminal, assertTrusted, runDir, audit: async (entry) => void audits.push(entry), resolve, ...(now ? { now } : {}) });
  return { api, pty, runDir, audits, owner: new FakeWebContents(), home };
}
const files = (runDir) => (existsSync(runDir) ? readdirSync(runDir, { recursive: true }) : []);
const REQ = { language: "python", code: "print(input('nama? '))", conversation: "chat-1" };

test("prepare: tanpa efek samping (tidak ada berkas, tidak ada PTY)", () => {
  const { api, pty, runDir, owner } = setup();
  const card = api.prepare(owner.event(), REQ);
  assert.equal(card.interpreter, "Python");
  assert.match(card.fileName, /^run-[0-9a-f]{8}\.py$/);
  assert.equal(card.preapproved, false);
  assert.equal(pty.terms.length, 0);
  assert.deepEqual(files(runDir), []);
});

test("Deny: tidak menulis berkas, tidak menjalankan apa pun, token hangus, audit denied", () => {
  const { api, pty, runDir, audits, owner } = setup();
  const { token } = api.prepare(owner.event(), REQ);
  api.deny(owner.event(), token);
  assert.equal(pty.terms.length, 0);
  assert.deepEqual(files(runDir), []);
  assert.throws(() => api.start(owner.event(), { token, decision: "allow" }), /tidak ditemukan/);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].result, "denied");
});

test("Allow: tulis berkas, jalankan interpreter via PTY dengan env tersaring, hapus berkas saat keluar", () => {
  const { api, pty, runDir, audits, owner, home } = setup();
  const { token } = api.prepare(owner.event(), REQ);
  const { id } = api.start(owner.event(), { token, decision: "allow", cols: 100, rows: 30 });
  assert.ok(id);
  const [term] = pty.terms;
  assert.equal(term.file, PYTHON.file);
  const script = term.args.at(-1);
  assert.equal(readFileSync(script, "utf8"), REQ.code);
  assert.ok(script.startsWith(runDir));
  assert.ok(!("WORKS_TOKEN" in term.options.env) && !("OPENAI_API_KEY" in term.options.env));
  assert.ok(term.options.cwd.startsWith(runDir), "tanpa cwd percakapan: folder sementara per run");
  assert.notEqual(term.options.cwd, home);
  term.exitCb({ exitCode: 0 });
  assert.deepEqual(files(runDir), []);
  assert.deepEqual(Object.keys(audits[0]).sort(), ["interpreter", "language", "result", "sha256"]);
  assert.equal(audits[0].result, "allowed");
  assert.ok(!JSON.stringify(audits).includes("print("), "audit tidak boleh memuat isi kode");
});

test("cwd percakapan dipakai bila ada; Stop (kill) mematikan proses dan menghapus berkas", () => {
  const { api, pty, runDir, owner, home } = setup();
  const { token } = api.prepare(owner.event(), REQ);
  const { id } = api.start(owner.event(), { token, decision: "allow", cwd: home });
  assert.equal(pty.terms[0].options.cwd, home);
  assert.equal(files(runDir).length > 0, true);
  // kill lewat jalur terminal yang sama dengan tombol Stop
  const terminalKill = pty.terms[0];
  owner.emit("destroyed"); // tab/jendela ditutup -> semua PTY milik webContents dibersihkan
  assert.equal(terminalKill.killed, true);
  assert.deepEqual(files(runDir), []);
  assert.ok(id);
});

test("token: sekali pakai, hanya untuk pemilik, kedaluwarsa", () => {
  let t = 1000;
  const { api, owner, pty } = setup({ now: () => t });
  const other = new FakeWebContents();
  const a = api.prepare(owner.event(), REQ);
  assert.throws(() => api.start(other.event(), { token: a.token, decision: "allow" }), /tidak ditemukan/);
  api.start(owner.event(), { token: a.token, decision: "allow" });
  assert.throws(() => api.start(owner.event(), { token: a.token, decision: "allow" }), /tidak ditemukan/);
  const b = api.prepare(owner.event(), REQ);
  t += TOKEN_TTL_MS + 1;
  assert.throws(() => api.start(owner.event(), { token: b.token, decision: "allow" }), /tidak ditemukan/);
  assert.equal(pty.terms.length, 1);
});

test("Always allow (E-8): hanya untuk percakapan + bahasa itu; preapproved ditolak tanpa catatan di main", () => {
  const { api, owner, audits } = setup();
  const first = api.prepare(owner.event(), REQ);
  assert.throws(() => api.start(owner.event(), { token: first.token, decision: "preapproved" }), /belum disetujui/);
  const second = api.prepare(owner.event(), REQ);
  api.start(owner.event(), { token: second.token, decision: "always" });
  assert.equal(audits.at(-1).result, "always_allowed");
  api.start(owner.event(), { token: api.prepare(owner.event(), REQ).token, decision: "preapproved" });
  assert.equal(audits.at(-1).result, "preapproved");
  api.start(owner.event(), { token: api.prepare(owner.event(), { ...REQ, conversation: "chat-3" }).token, decision: "allow" });
  assert.equal(audits.at(-1).result, "allowed");
  assert.equal(api.prepare(owner.event(), REQ).preapproved, true);
  assert.equal(api.prepare(owner.event(), { ...REQ, conversation: "chat-2" }).preapproved, false);
  assert.equal(api.prepare(owner.event(), { ...REQ, language: "javascript" }).preapproved, false);
  const third = api.prepare(owner.event(), REQ);
  api.start(owner.event(), { token: third.token, decision: "preapproved" });
});

test("validasi: bahasa, kode, percakapan, interpreter, pengirim", () => {
  const { api, owner } = setup();
  for (const bad of [
    { ...REQ, language: "ruby" }, { ...REQ, language: "__proto__" }, { ...REQ, code: "" }, { ...REQ, code: "a\0b" },
    { ...REQ, code: "x".repeat(MAX_CODE_CHARS + 1) }, { ...REQ, conversation: "../x" }, { ...REQ, conversation: undefined }, null, [],
  ]) assert.throws(() => api.prepare(owner.event(), bad), undefined, JSON.stringify(bad)?.slice(0, 40));
  assert.throws(() => api.prepare(owner.event("https://evil.example/"), REQ), /tidak dipercaya/);
  assert.throws(() => setup({ resolve: () => null }).api.prepare(owner.event(), REQ), /interpreter tidak terpasang/);
  assert.throws(() => api.start(owner.event(), { token: "x", decision: "root" }), /argumen/);
});

test("batas 6 PTY (E-2) berlaku untuk Run; gagal tidak meninggalkan berkas", () => {
  const { api, runDir, audits, owner } = setup({ max: 1 });
  api.start(owner.event(), { token: api.prepare(owner.event(), REQ).token, decision: "allow" });
  const before = files(runDir).length;
  assert.throws(() => api.start(owner.event(), { token: api.prepare(owner.event(), REQ).token, decision: "allow" }), /terlalu banyak terminal/);
  assert.equal(files(runDir).length, before);
  assert.equal(audits.at(-1).result, "failed");
});

test("resolveInterpreter: peta tetap, lewati alias WindowsApps, bash lewat shell tetap", () => {
  assert.deepEqual(RUN_LANGUAGE_IDS, ["python", "javascript", "powershell", "bash", "cmd"]);
  const find = (names) => (names[0] === "python" ? "C:\\Users\\x\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe" : names[0] === "py" ? "C:\\Windows\\py.exe" : "C:\\node\\node.exe");
  assert.deepEqual(resolveInterpreter("python", { platform: "win32", find, env: {} }), { file: "C:\\Windows\\py.exe", args: ["-3"], label: "Python" });
  assert.equal(resolveInterpreter("javascript", { platform: "win32", find, env: {} }).file, "C:\\node\\node.exe");
  const detect = () => [{ id: "git-bash", file: "C:\\Git\\bin\\bash.exe" }];
  assert.equal(resolveInterpreter("bash", { platform: "win32", detect, env: {} }).file, "C:\\Git\\bin\\bash.exe");
  assert.equal(resolveInterpreter("powershell", { platform: "win32", detect, env: {} }), null);
  assert.equal(resolveInterpreter("ruby", { platform: "win32", env: {} }), null);
  assert.equal(resolveInterpreter("python", { platform: "linux", find, env: {} }), null);
});

test("IPC run code block: preload, main.mjs and api.ts stay in sync (34.11)", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
  const preload = read("../src/preload.cjs");
  const main = read("../src/main.mjs");
  const api = read("../../ui/src/lib/api.ts");
  for (const [channel, method] of [["terminal:run-prepare", "runPrepare"], ["terminal:run-start", "runStart"], ["terminal:run-deny", "runDeny"]]) {
    assert.ok(preload.includes(`"${channel}"`), `preload ${channel}`);
    assert.ok(main.includes(`"${channel}"`), `main ${channel}`);
    assert.ok(api.includes(`${method}(`), `api.ts ${method}`);
  }
});
