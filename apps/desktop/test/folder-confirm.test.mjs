import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BackendProcess, backendEnv } from "../src/backend.mjs";
import { confirmOptions, createFolderGrant, visiblePath } from "../src/folder-confirm.mjs";

const SECRET = "rahasia-uji";
const NOW = 1_700_000_000_000;

test("rahasia: hanya di lingkungan backend, selalu diisi, warisan dibuang, tidak di log", async () => {
  const inherited = { WORKS_FOLDER_CONFIRM_SECRET: "bocor", WORKS_DISABLE_LOCAL_ACCESS: "1" };
  assert.equal(backendEnv(inherited, { port: 1, token: "t", folderSecret: "baru" }).WORKS_FOLDER_CONFIRM_SECRET, "baru");
  assert.equal(backendEnv(inherited, { port: 1, token: "t" }).WORKS_FOLDER_CONFIRM_SECRET, undefined);
  assert.equal(backendEnv(inherited, { port: 1, token: "t" }).WORKS_DISABLE_LOCAL_ACCESS, undefined);

  const dir = mkdtempSync(join(tmpdir(), "works-rahasia-"));
  writeFileSync(join(dir, "main.py"), "console.log('ada=' + Boolean(process.env.WORKS_FOLDER_CONFIRM_SECRET));");
  const make = () => new BackendProcess({ python: process.execPath, agentDir: dir, port: 1, token: "t", env: { ...process.env }, logPath: join(dir, "backend.log") });
  const backend = make();
  assert.ok(backend.folderSecret.length >= 40);
  assert.notEqual(backend.folderSecret, make().folderSecret);
  assert.equal(backend.env.WORKS_FOLDER_CONFIRM_SECRET, backend.folderSecret);
  // anak proses utama (terminal, buka berkas, dsb.) mewarisi process.env: rahasia tidak pernah ditaruh di sana
  const child = execFileSync(process.execPath, ["-e", "process.stdout.write(JSON.stringify(process.env))"], { encoding: "utf8" });
  assert.ok(!child.includes(backend.folderSecret));

  const exited = new Promise((done) => backend.once("exit", done));
  backend.start();
  await exited;
  await new Promise((done) => setTimeout(done, 200));
  const log = readFileSync(join(dir, "backend.log"), "utf8");
  assert.match(log, /ada=true/);
  assert.ok(!log.includes(backend.folderSecret));
});

/** Backend tiruan: `resolve` memetakan jalur permintaan ke jalur akhir (bisa diubah saat dialog terbuka, seperti junction ditukar). */
function setup({ answers = [1], needs = true, resolve = (path) => path, confirm, fail } = {}) {
  const calls = [];
  const dialogs = [];
  let time = NOW;
  const grant = createFolderGrant({
    assertTrusted: (event) => {
      if (!event.trusted) throw new Error("pengirim tidak dipercaya");
    },
    connect: () => ({ origin: "http://127.0.0.1:1", token: "tok", secret: SECRET }),
    confirm: confirm ?? (async (options) => (dialogs.push(options), answers.shift() ?? 0)),
    now: () => time,
    fetchImpl: async (url, init) => {
      const path = new URL(url).pathname;
      const body = JSON.parse(init.body);
      calls.push({ path, method: init.method, body, auth: init.headers.Authorization });
      if (fail && path.endsWith(fail)) return { ok: false, status: 403, json: async () => ({ detail: { code: "folder_confirmation_required", message: "Confirm." } }) };
      if (path.endsWith("/prepare")) {
        const real = resolve(body.path);
        return { ok: true, json: async () => ({ path: real, subject: real.toLowerCase(), needs_confirmation: needs }) };
      }
      return { ok: true, json: async () => ({ saved: true }) };
    },
  });
  return { grant: (request, event = { trusted: true }) => grant(event, request), calls, dialogs, advance: (ms) => (time += ms) };
}

const ADD = { kind: "allowed", path: "C:\\Data", access: "read" };
const mutations = (calls) => calls.filter((call) => !call.path.endsWith("/prepare") && !call.path.endsWith("/declined"));

test("izinkan: bukti HMAC terikat jalur akhir, dikirim proses utama, tidak kembali ke renderer", async () => {
  const s = setup();
  const result = await s.grant(ADD);
  assert.deepEqual(result, { ok: true, data: { saved: true } });
  const [post] = mutations(s.calls);
  assert.equal(post.path, "/api/permissions/folders");
  assert.equal(post.method, "POST");
  assert.equal(post.auth, "Bearer tok");
  const { nonce, exp, mac } = post.body.proof;
  assert.equal(exp, NOW / 1000 + 60);
  assert.equal(mac, createHmac("sha256", SECRET).update(["allowed", "read", "c:\\data", "", String(exp), nonce].join("\n")).digest("hex"));
  assert.ok(!JSON.stringify(result).includes(mac));
  const [options] = s.dialogs;
  assert.deepEqual(options.buttons, ["Cancel", "Allow"]);
  assert.equal(options.defaultId, 0);
  assert.equal(options.cancelId, 0);
  assert.match(options.detail, /C:\\Data[\s\S]*Read only/);
});

test("folder kerja (termasuk worktree): rute PUT, baca-tulis, terikat percakapan", async () => {
  const s = setup();
  await s.grant({ kind: "work", path: "C:\\Data", conversationId: "7" });
  const [call] = mutations(s.calls);
  assert.deepEqual([call.method, call.path], ["PUT", "/api/conversations/7/work-folder"]);
  const { nonce, exp, mac } = call.body.proof;
  assert.equal(mac, createHmac("sha256", SECRET).update(["work", "readwrite", "c:\\data", "7", String(exp), nonce].join("\n")).digest("hex"));
  assert.deepEqual(s.calls[0].body, { path: "C:\\Data", access: "readwrite", kind: "work", conversation_id: "7" });
  assert.match(s.dialogs[0].detail, /Read and write/);
});

test("tidak perlu konfirmasi: tanpa dialog, tanpa bukti", async () => {
  const s = setup({ needs: false });
  assert.equal((await s.grant(ADD)).ok, true);
  assert.equal(s.dialogs.length, 0);
  assert.equal(mutations(s.calls)[0].body.proof, undefined);
});

test("batal: tidak ada perubahan, dicatat, lalu ada jeda yang memanjang", async () => {
  const s = setup({ answers: [0, 0, 1] });
  assert.deepEqual(await s.grant(ADD), { cancelled: true });
  assert.equal(mutations(s.calls).length, 0);
  assert.ok(s.calls.some((call) => call.path.endsWith("/declined")));
  assert.equal((await s.grant(ADD)).error.code, "folder_confirm_cooldown");
  assert.equal(s.dialogs.length, 1);
  s.advance(5001);
  assert.deepEqual(await s.grant(ADD), { cancelled: true });
  s.advance(5001);
  assert.equal((await s.grant(ADD)).error.code, "folder_confirm_cooldown"); // penolakan kedua: jeda dua kali lipat
  s.advance(5000);
  assert.equal((await s.grant(ADD)).ok, true);
});

test("permintaan beruntun tidak menumpuk dialog", async () => {
  let answer;
  let opened = 0;
  const s = setup({ confirm: () => (opened++, new Promise((done) => (answer = done))) });
  const first = s.grant(ADD);
  const rest = await Promise.all([s.grant(ADD), s.grant({ ...ADD, path: "C:\\Lain" })]);
  assert.deepEqual(rest.map((r) => r.error.code), ["folder_confirm_busy", "folder_confirm_busy"]);
  await new Promise((done) => setImmediate(done));
  answer(1);
  assert.equal((await first).ok, true);
  assert.equal(opened, 1);
});

test("junction ditukar saat dialog terbuka: ditolak", async () => {
  let target = "C:\\Aman";
  const s = setup({ resolve: (path) => (path === "C:\\Tautan" ? target : path), confirm: async () => ((target = "C:\\Rahasia"), 1) });
  const result = await s.grant({ ...ADD, path: "C:\\Tautan" });
  assert.equal(result.error.code, "folder_changed");
  assert.equal(mutations(s.calls).length, 0);
});

test("yang dikirim adalah jalur yang ditampilkan", async () => {
  const s = setup({ resolve: (path) => (path === "C:\\Tautan" ? "C:\\Asli" : path) });
  await s.grant({ ...ADD, path: "C:\\Tautan" });
  assert.equal(mutations(s.calls)[0].body.path, "C:\\Asli");
});

test("pengirim tak dipercaya dan argumen salah ditolak sebelum menyentuh backend", async () => {
  const s = setup();
  await assert.rejects(s.grant(ADD, { trusted: false }), /tidak dipercaya/);
  for (const bad of [null, { ...ADD, kind: "x" }, { ...ADD, path: 1 }, { ...ADD, access: "full" }, { kind: "work", path: "C:\\a", access: "readwrite" }, { kind: "work", path: "C:\\a", access: "readwrite", conversationId: "1/../2" }]) {
    assert.equal((await s.grant(bad)).error.code, "folder_request_invalid");
  }
  assert.equal(s.calls.length, 0);
});

test("galat backend diteruskan apa adanya", async () => {
  const s = setup({ fail: "/folders" });
  assert.deepEqual(await s.grant(ADD), { error: { code: "folder_confirmation_required", message: "Confirm." } });
});

test("tampilan jalur: karakter tak terlihat jadi kode, jalur panjang dibungkus dan dibatasi", async () => {
  assert.equal(visiblePath("C:\\a b\\\u00E9"), "C:\\a b\\\u00E9");
  assert.equal(visiblePath("C:\\a\u202Eb\u200Bc\u00A0d\ne\u00AD\u3164"), "C:\\a<U+202E>b<U+200B>c<U+00A0>d<U+000A>e<U+00AD><U+3164>");
  const long = "C:\\" + "x".repeat(400);
  const { detail } = confirmOptions("allowed", long, "read");
  assert.ok(detail.split("\n").every((line) => line.length <= 80));
  assert.ok(detail.replaceAll("\n\u21B3 ", "").includes(long));
  const s = setup({ resolve: () => "C:\\" + "y".repeat(700) });
  assert.equal((await s.grant(ADD)).error.code, "folder_path_too_long");
  assert.equal(s.dialogs.length, 0);
});

// --- kartu akses di luar folder izin (paket B) ---

const CARD = { action: "Read a file outside your allowed folders", outside: ["C:\\Luar\\a.txt"], inside: 0, folder: "C:\\Luar", access: "read", subject: "abc", scopes: ["once", "session"] };

function cardSetup({ answers = [1], card = () => CARD, confirm } = {}) {
  const calls = [];
  const dialogs = [];
  let time = NOW;
  const grant = createFolderGrant({
    assertTrusted: (event) => {
      if (!event.trusted) throw new Error("pengirim tidak dipercaya");
    },
    connect: () => ({ origin: "http://127.0.0.1:1", token: "tok", secret: SECRET }),
    confirm: confirm ?? (async (options) => (dialogs.push(options), answers.shift() ?? 0)),
    now: () => time,
    fetchImpl: async (url, init) => {
      const path = new URL(url).pathname;
      calls.push({ path, method: init.method, body: init.body && JSON.parse(init.body) });
      return { ok: true, json: async () => (init.method === "GET" ? card() : { ok: true }) };
    },
  });
  return { approve: (request, event = { trusted: true }) => grant.card(event, request), grant: (request) => grant({ trusted: true }, request), calls, dialogs, advance: (ms) => (time += ms) };
}

const APPROVE = { pendingId: "3f2a-9c", scope: "once" };
const posts = (calls) => calls.filter((call) => call.method === "POST");

test("kartu: dialog, bukti terikat kartu dan lingkup, dikirim proses utama", async () => {
  for (const scope of ["once", "session"]) {
    const s = cardSetup();
    assert.deepEqual(await s.approve({ ...APPROVE, scope }), { ok: true });
    const [post] = posts(s.calls);
    assert.equal(post.path, "/api/permissions/cards/3f2a-9c/confirm");
    assert.equal(post.body.scope, scope);
    const { nonce, exp, mac } = post.body.proof;
    assert.equal(mac, createHmac("sha256", SECRET).update([`card:${scope}`, "read", "abc", "3f2a-9c", String(exp), nonce].join("\n")).digest("hex"));
    const [options] = s.dialogs;
    assert.deepEqual(options.buttons, ["Cancel", "Allow"]);
    assert.equal(options.defaultId, 0);
    assert.equal(options.cancelId, 0);
    assert.match(options.detail, /Read a file outside[\s\S]*C:\\Luar\\a\.txt[\s\S]*Read only/);
    // izin per percakapan membuka seluruh folder: folder itu harus terbaca di dialog, dan tidak disebut saat sekali saja
    assert.equal(/conversation[\s\S]*C:\\Luar(?!\\)/.test(options.detail), scope === "session");
  }
});

test("kartu: batal tidak mengirim apa pun ke backend, lalu jeda (dipakai bersama folder)", async () => {
  const s = cardSetup({ answers: [0] });
  assert.deepEqual(await s.approve(APPROVE), { cancelled: true });
  assert.equal(posts(s.calls).length, 0);
  assert.equal((await s.approve(APPROVE)).error.code, "folder_confirm_cooldown");
  assert.equal(s.dialogs.length, 1);
});

test("kartu: tindakan berubah saat dialog terbuka ditolak; dialog tidak menumpuk dengan dialog folder", async () => {
  let subject = "abc";
  let answer;
  const s = cardSetup({ card: () => ({ ...CARD, subject }), confirm: () => new Promise((done) => (answer = done)) });
  const first = s.approve(APPROVE);
  await new Promise((done) => setImmediate(done));
  assert.equal((await s.approve(APPROVE)).error.code, "folder_confirm_busy");
  assert.equal((await s.grant(ADD)).error.code, "folder_confirm_busy");
  subject = "lain";
  answer(1);
  assert.equal((await first).error.code, "folder_changed");
  assert.equal(posts(s.calls).length, 0);
});

test("kartu: semua jalur luar tampil dan dihitung, jalur dalam hanya dihitung, karakter tak terlihat jadi kode", async () => {
  const outside = Array.from({ length: 10 }, (_, i) => `C:\\Luar\\f${i}\u202E.txt`);
  const s = cardSetup({ card: () => ({ ...CARD, outside, inside: 5, folder: null, access: "readwrite", scopes: ["once"] }) });
  await s.approve(APPROVE);
  const { detail } = s.dialogs[0];
  assert.match(detail, /Outside your allowed folders \(10\):/);
  for (let i = 0; i < 10; i += 1) assert.match(detail, new RegExp(`f${i}<U\\+202E>\\.txt`));
  assert.match(detail, /Also inside your allowed folders: 5/);
  assert.doesNotMatch(detail, /more|card/i);
  assert.match(detail, /Read and write/);
});

test("kartu: spasi beruntun jadi kode, baris sambungan bertanda, pasangan pindah dipisah", async () => {
  const long = `C:\\Luar\\${"y".repeat(100)}`;
  const s = cardSetup({ card: () => ({ ...CARD, outside: [`C:\\Luar\\a     Read only -> ${long}`], folder: null }) });
  await s.approve(APPROVE);
  const lines = s.dialogs[0].detail.split("\n");
  assert.ok(lines.includes("1. C:\\Luar\\a<U+0020><U+0020><U+0020><U+0020><U+0020>Read only"), lines.join("|"));
  const to = lines.findIndex((line) => line.startsWith("   -> C:\\Luar\\y"));
  assert.ok(to > 0 && lines[to + 1].startsWith("   \u21B3 y"), lines.join("|"));
});

test("kartu: jalur atau teks yang terlalu panjang tidak bisa disetujui, tidak dipotong", async () => {
  const cases = [
    { outside: ["C:\\" + "y".repeat(700)] },
    { outside: Array.from({ length: 10 }, (_, i) => `C:\\${"y".repeat(200)}${i}`) },
  ];
  for (const change of cases) {
    const s = cardSetup({ card: () => ({ ...CARD, ...change }) });
    assert.equal((await s.approve(APPROVE)).error.code, "folder_path_too_long");
    assert.equal(s.dialogs.length, 0);
  }
});

test("kartu: pengirim tak dipercaya, argumen salah, dan lingkup yang tidak ditawarkan ditolak", async () => {
  const s = cardSetup({ card: () => ({ ...CARD, scopes: ["once"] }) });
  await assert.rejects(s.approve(APPROVE, { trusted: false }), /tidak dipercaya/);
  for (const bad of [null, { ...APPROVE, pendingId: "../folders" }, { ...APPROVE, pendingId: 1 }, { ...APPROVE, scope: "always" }]) {
    assert.equal((await s.approve(bad)).error.code, "folder_request_invalid");
  }
  assert.equal(s.calls.length, 0);
  assert.equal((await s.approve({ ...APPROVE, scope: "session" })).error.code, "folder_request_invalid");
  assert.equal(s.dialogs.length, 0);
});
