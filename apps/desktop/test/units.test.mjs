import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { backendEnv, generateToken, findFreePort, resolveAgentDir, resolvePython } from "../src/backend.mjs";
import { DEFAULT_PREFS, applyPrefChange, loadPrefs, normalizePrefs, savePrefs } from "../src/config.mjs";
import { buildCsp } from "../src/csp.mjs";
import { notificationText, parseSse, watchNotifications } from "../src/notifications.mjs";
import { mimeFor, resolveStaticPath, responseHeaders } from "../src/static-files.mjs";

const ORIGIN = "http://127.0.0.1:51234";
const tokens = (csp, name) => (csp.split("; ").find((directive) => directive.startsWith(`${name} `)) ?? "").split(" ").slice(1);

test("CSP: aplikasi tidak boleh eval/skrip inline, hanya bicara ke diri sendiri dan backend lokal", () => {
  const csp = buildCsp({ backendOrigin: ORIGIN });
  assert.match(csp, /default-src 'none'/);
  assert.deepEqual(tokens(csp, "script-src"), ["'self'", "'wasm-unsafe-eval'"]); // tanpa unsafe-eval dan unsafe-inline
  assert.ok(!tokens(csp, "script-src").includes("'unsafe-inline'"));
  assert.match(csp, new RegExp(`connect-src 'self' ${ORIGIN} https://cdn.jsdelivr.net/pyodide/`));
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /form-action 'none'/);
});

test("CSP: gambar web diblokir kecuali diizinkan pengguna", () => {
  assert.doesNotMatch(buildCsp({ backendOrigin: ORIGIN }), /img-src[^;]*https:/);
  assert.match(buildCsp({ backendOrigin: ORIGIN, allowRemoteImages: true }), /img-src[^;]*https:/);
});

test("CSP: unsafe-eval hanya untuk dokumen sandbox Python, tanpa akses backend dan tanpa gambar web", () => {
  const frame = buildCsp({ backendOrigin: ORIGIN, allowRemoteImages: true, sandboxFrame: true });
  assert.deepEqual(tokens(frame, "script-src"), ["'self'", "'wasm-unsafe-eval'", "'unsafe-eval'"]);
  assert.doesNotMatch(frame, new RegExp(ORIGIN));
  assert.doesNotMatch(frame, /img-src[^;]*https:/);
  assert.match(frame, /frame-ancestors 'self'/);
  assert.ok(!tokens(buildCsp({ backendOrigin: ORIGIN }), "script-src").includes("'unsafe-eval'"));
});

test("CSP: menolak backend selain loopback", () => {
  for (const bad of ["https://example.com", "http://evil.test:80", "http://127.0.0.1", "http://127.0.0.1.evil.com:5000"]) {
    assert.throws(() => buildCsp({ backendOrigin: bad }), /loopback/);
  }
});

test("berkas statis: path aman tetap di dalam akar", () => {
  const root = join(tmpdir(), "works-ui");
  assert.equal(resolveStaticPath(root, "/"), join(root, "index.html"));
  assert.equal(resolveStaticPath(root, "/assets/app.js"), join(root, "assets", "app.js"));
  assert.equal(resolveStaticPath(root, "/pyodide/pyodide.asm.wasm"), join(root, "pyodide", "pyodide.asm.wasm"));
  for (const evil of ["/../secret", "/..%2Fsecret", "/%2e%2e/secret", "/assets/..\\..\\secret", "/a%00b", "/%E0%A4%A"]) {
    assert.equal(resolveStaticPath(root, evil), null, evil);
  }
});

test("berkas statis: MIME dan header (CSP hanya untuk HTML, ACAO hanya untuk /pyodide/)", () => {
  assert.equal(mimeFor("x/pyodide.asm.wasm"), "application/wasm");
  assert.equal(mimeFor("a.MJS"), "text/javascript; charset=utf-8");
  assert.equal(mimeFor("a.unknown"), "application/octet-stream");
  const html = responseHeaders("/index.html", "text/html; charset=utf-8", "default-src 'none'");
  assert.equal(html["Content-Security-Policy"], "default-src 'none'");
  assert.equal(html["Access-Control-Allow-Origin"], undefined);
  const wasm = responseHeaders("/pyodide/pyodide.asm.wasm", "application/wasm", "x");
  assert.equal(wasm["Access-Control-Allow-Origin"], "*");
  assert.equal(wasm["Content-Security-Policy"], undefined);
  assert.equal(wasm["X-Content-Type-Options"], "nosniff");
});

test("preferensi: bawaan, normalisasi, simpan atomik, dan perubahan hanya untuk kunci boolean yang dikenal", () => {
  const dir = mkdtempSync(join(tmpdir(), "works-prefs-"));
  const path = join(dir, "sub", "prefs.json");
  assert.deepEqual(loadPrefs(path), DEFAULT_PREFS); // belum ada
  writeFileSync(join(dir, "rusak.json"), "{bukan json");
  assert.deepEqual(loadPrefs(join(dir, "rusak.json")), DEFAULT_PREFS);
  assert.deepEqual(normalizePrefs({ autostart: "ya", keepRunningOnClose: false, lastNotifiedId: -3, intruder: true }), { ...DEFAULT_PREFS, keepRunningOnClose: false });
  savePrefs(path, { ...DEFAULT_PREFS, autostart: true, lastNotifiedId: 7 });
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { ...DEFAULT_PREFS, autostart: true, lastNotifiedId: 7 });
  assert.deepEqual(loadPrefs(path).autostart, true);
  assert.equal(applyPrefChange(DEFAULT_PREFS, "autostart", true).autostart, true);
  for (const [key, value] of [["lastNotifiedId", true], ["autostart", "true"], ["__proto__", true], ["unknown", true]]) {
    assert.throws(() => applyPrefChange(DEFAULT_PREFS, key, value), /tidak valid/, key);
  }
});

test("backend: token acak berbeda, port bebas loopback, lingkungan tidak bisa dibajak", async () => {
  assert.notEqual(generateToken(), generateToken());
  assert.ok(generateToken().length >= 40);
  const port = await findFreePort();
  assert.ok(Number.isInteger(port) && port > 1023);
  const env = backendEnv({ WORKS_API_TOKEN: "bocor", WORKS_DISABLE_LOCAL_ACCESS: "1", ELECTRON_RUN_AS_NODE: "1", UVICORN_RELOAD: "1", PATH: "p" }, { port, token: "benar" });
  assert.equal(env.WORKS_API_TOKEN, "benar");
  assert.equal(env.PORT, String(port));
  assert.equal(env.WORKS_DISABLE_LOCAL_ACCESS, undefined);
  assert.equal(env.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(env.UVICORN_RELOAD, undefined);
  assert.equal(env.PATH, "p");
});

test("backend: urutan pencarian Python dan kode agent", () => {
  const present = new Set(["C:/custom/python.exe", "C:/res/python/python.exe", "C:/repo/services/agent/.venv/Scripts/python.exe"].map((p) => p.replaceAll("/", "\\")));
  const exists = (p) => present.has(p.replaceAll("/", "\\")) || present.has(p);
  const base = { repoRoot: "C:/repo", resourcesPath: "C:/res", exists };
  if (process.platform === "win32") {
    assert.equal(resolvePython({ ...base, env: { WORKS_PYTHON: "C:/custom/python.exe" }, packaged: true }), "C:/custom/python.exe");
    assert.match(resolvePython({ ...base, env: {}, packaged: true }).replaceAll("\\", "/"), /C:\/res\/python\/python\.exe/);
    assert.match(resolvePython({ ...base, env: {}, packaged: false }).replaceAll("\\", "/"), /repo\/services\/agent\/\.venv\/Scripts\/python\.exe/);
  }
  assert.throws(() => resolvePython({ ...base, env: {}, packaged: false, exists: () => false }), /tidak ditemukan/);
  assert.throws(() => resolveAgentDir({ repoRoot: "C:/repo", packaged: false, exists: () => false }), /tidak ditemukan/);
});

test("notifikasi: parser SSE membaca id, mengabaikan keepalive dan frame korup, menahan sisa", () => {
  const { events, rest } = parseSse(': keepalive\n\nid: 5\ndata: {"id": 5, "title": "Selesai"}\n\ndata: {rusak}\n\nid: 6\ndata: {"id": 6');
  assert.deepEqual(events, [{ id: 5, data: { id: 5, title: "Selesai" } }]);
  assert.equal(rest, 'id: 6\ndata: {"id": 6');
});

test("notifikasi: teks aman untuk OS (tanpa karakter kontrol, dipotong)", () => {
  assert.equal(notificationText("a\u0000b\u001bc\nd", 50), "a b c\nd");
  assert.equal(notificationText(null, 10), "");
  assert.equal(notificationText("x".repeat(500), 20).length, 20);
});

test("notifikasi: watcher mengirim notifikasi baru, mengikuti id terakhir, dan menyambung ulang setelah terputus", async () => {
  const controller = new AbortController();
  const seen = [];
  const urls = [];
  let call = 0;
  const encoder = new TextEncoder();
  const fakeFetch = async (url, init) => {
    urls.push(url);
    assert.equal(init.headers.Authorization, "Bearer tok");
    call += 1;
    if (call === 1) {
      const body = new ReadableStream({ start(c) { c.enqueue(encoder.encode('id: 3\ndata: {"id": 3, "title": "Satu"}\n\n')); c.close(); } });
      return new Response(body, { status: 200 });
    }
    if (call === 2) return new Response("x", { status: 500 });
    const body = new ReadableStream({ start(c) { c.enqueue(encoder.encode('id: 4\ndata: {"id": 4, "title": "Dua"}\n\n')); c.close(); } });
    return new Response(body, { status: 200 });
  };
  const done = watchNotifications({
    origin: ORIGIN,
    token: "tok",
    after: 2,
    signal: controller.signal,
    fetchImpl: fakeFetch,
    retryMs: 5,
    onNotification: (n) => {
      seen.push(n.title);
      if (seen.length === 2) controller.abort();
    },
  });
  await done;
  assert.deepEqual(seen, ["Satu", "Dua"]);
  assert.equal(urls[0], `${ORIGIN}/api/notifications/stream?after=2`);
  assert.equal(urls[2], `${ORIGIN}/api/notifications/stream?after=3`); // lanjut dari id terakhir, bukan dari awal
});
