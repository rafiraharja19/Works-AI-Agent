import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import http from "node:http";
import test from "node:test";
import { createLocalApps, createPtyTap, extractLoopbackUrls, stripTerminal, TAP_TAIL_CHARS } from "../src/local-apps.mjs";
import { createPortScanner, parseNetstat, parseTasklist } from "../src/local-ports.mjs";
import { cleanTitle, probePage, resolveLoopback } from "../src/local-probe.mjs";
import { createPtyLeases, createTerminalPty } from "../src/terminal-pty.mjs";

const EN = `
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1000
  TCP    127.0.0.1:5173         0.0.0.0:0              LISTENING       4242
  TCP    127.0.0.1:5173         127.0.0.1:50000        ESTABLISHED     4242
  TCP    [::1]:3000             [::]:0                 LISTENING       4343
  TCP    192.168.1.5:8080       0.0.0.0:0              LISTENING       4444
  UDP    0.0.0.0:5353           *:*                                    900
  garbage line
  TCP    127.0.0.1:abc          0.0.0.0:0              LISTENING       12
`;
const DE = `  TCP    127.0.0.1:8000         0.0.0.0:0              ABHÖREN         777\n  TCPv6  [::]:9000              [::]:0                 ABHÖREN         778\n`;

test("parseNetstat: Inggris, Jerman, IPv4/IPv6, baris rusak, kosong", () => {
  const en = parseNetstat(EN);
  assert.deepEqual(en.map((s) => [s.address, s.port, s.pid]), [["0.0.0.0", 135, 1000], ["127.0.0.1", 5173, 4242], ["::1", 3000, 4343], ["192.168.1.5", 8080, 4444]]);
  assert.deepEqual(parseNetstat(DE).map((s) => [s.address, s.port, s.pid]), [["127.0.0.1", 8000, 777], ["::", 9000, 778]]);
  for (const bad of ["", null, undefined, 5, "\u0000\u0001", "TCP"]) assert.deepEqual(parseNetstat(bad), []);
});

test("parseTasklist tidak melempar dan membaca kolom", () => {
  const list = parseTasklist('"node.exe","4242","Console","1","50,000 K","Running","PC\\user","0:00:01","N/A"\r\n"System","4","Services","0","10 K"\r\nrusak');
  assert.equal(list.get(4242).name, "node.exe");
  assert.equal(list.get(4242).user, "PC\\user");
  assert.equal(list.get(4).sessionNumber, 0);
});

test("scanner: bukan Windows = kosong tanpa galat; exec gagal = ok:false", async () => {
  const linux = createPortScanner({ platform: "linux" });
  assert.equal(linux.supported, false);
  assert.deepEqual((await linux.scan()).sockets, []);
  const broken = createPortScanner({ platform: "win32", exec: (f, a, o, cb) => cb(new Error("x")) });
  assert.equal((await broken.scan()).ok, false);
  assert.equal(await broken.inspect(5), null);
});

test("scanner memakai execFile dengan argv tetap (tanpa shell)", async () => {
  const calls = [];
  const scanner = createPortScanner({ platform: "win32", exec: (file, args, options, cb) => (calls.push([file, args, options]), cb(null, "")) });
  await scanner.scan();
  await scanner.inspect(42);
  assert.ok(calls.length >= 3);
  for (const [file, args, options] of calls) {
    assert.match(file, /^(netstat|tasklist)\.exe$/);
    assert.ok(Array.isArray(args));
    assert.notEqual(options.shell, true);
  }
  assert.deepEqual(calls.at(-1)[1], ["/V", "/FO", "CSV", "/NH", "/FI", "PID eq 42"]);
});

test("tap: ANSI dibuang, hanya loopback, buffer berbatas, mati = tidak membaca", () => {
  assert.equal(stripTerminal("\u001b[32mLocal:\u001b[0m \u001b]0;title\u0007http://localhost:5173/"), "Local: http://localhost:5173/");
  assert.deepEqual(extractLoopbackUrls("http://example.com:5173 https://127.0.0.1:8443/x?y=1#z http://0.0.0.0:3000"), [
    { port: 8443, url: "https://localhost:8443" },
    { port: 3000, url: "http://localhost:3000" },
  ]);
  let on = true;
  const tap = createPtyTap({ enabled: () => on });
  tap.feed("a", "  \u001b[1mLocal:\u001b[22m   http://local");
  tap.feed("a", "host:5173/\r\n");
  assert.equal(tap.labelsFor("a").get(5173).url, "http://localhost:5173");
  tap.feed("b", "http://evil.example:80 \n");
  assert.equal(tap.labelsFor("b").size, 0);
  tap.feed("c", "x".repeat(TAP_TAIL_CHARS * 10));
  assert.ok(tap.labelsFor("c").size === 0);
  on = false;
  tap.feed("d", "http://localhost:9999\n");
  assert.equal(tap.labelsFor("d").size, 0);
});

test("tap PTY tidak mengubah keluaran terminal dan galat tap ditelan", () => {
  const handlers = {};
  const term = { pid: 9, onData: (fn) => (handlers.data = fn), onExit: () => {}, write() {}, resize() {}, kill() {} };
  const owner = Object.assign(new EventEmitter(), { sent: [], isDestroyed: () => false, send(...a) { this.sent.push(a); } });
  const seen = [];
  const api = createTerminalPty({
    pty: { spawn: () => term }, leases: createPtyLeases(), assertTrusted: () => {}, env: () => ({}), home: () => process.cwd(), killTree: () => {},
    detect: () => [{ id: "cmd", label: "cmd", file: "cmd.exe", args: [] }],
    tap: (id, data) => { seen.push(data); throw new Error("tap rusak"); },
  });
  const { id } = api.open({ sender: owner, senderFrame: { url: "app://works/", parent: null } }, { shell: "cmd", cwd: process.cwd() });
  handlers.data("\u001b[31mhttp://localhost:1234\u001b[0m");
  assert.deepEqual(owner.sent, [["terminal:data", id, "\u001b[31mhttp://localhost:1234\u001b[0m"]]);
  assert.equal(seen.length, 1);
  assert.deepEqual(api.sessionList().map((s) => [s.id, s.pid, s.owner === owner]), [[id, 9, true]]);
});

// --- probe ----------------------------------------------------------------------------------------------------------------------

const serve = (handler) => new Promise((resolve) => { const s = http.createServer(handler).listen(0, "127.0.0.1", () => resolve(s)); });

test("probe: judul dibersihkan dan dipotong 120; redirect lintas origin ditolak; non-loopback ditolak", async () => {
  const other = await serve((req, res) => (res.setHeader("content-type", "text/html"), res.end("<title>LUAR</title>")));
  const hits = [];
  const main = await serve((req, res) => {
    hits.push({ url: req.url, cookie: req.headers.cookie, auth: req.headers.authorization });
    if (req.url === "/xo") return (res.writeHead(302, { location: `http://127.0.0.1:${other.address().port}/` }), res.end());
    if (req.url === "/same") return (res.writeHead(302, { location: "/t" }), res.end());
    res.setHeader("content-type", "text/html");
    if (req.url === "/big") return res.end(`<!doctype html>${"a".repeat(200_000)}<title>terlambat</title>`);
    res.end(`<html><head><title>  <script>alert(1)</script>Hai\u0000‮ ${"x".repeat(300)}</title><link rel="icon" href="/f.png"></head></html>`);
  });
  const base = `http://127.0.0.1:${main.address().port}`;
  try {
    const page = await probePage(`${base}/t`);
    assert.ok(page.title.length <= 120);
    assert.ok(!/[\u0000‮<>]/.test(page.title), page.title);
    assert.match(page.title, /^alert\(1\)Hai x+/);
    assert.equal((await probePage(`${base}/same`)).title.startsWith("alert"), true);
    assert.equal((await probePage(`${base}/xo`)).title, "");
    assert.equal((await probePage(`${base}/big`)).title, ""); // badan dibatasi: judul setelah batas tidak terbaca
    assert.equal((await probePage("http://example.com/")).title, "");
    assert.equal((await probePage("http://192.168.1.2:80/")).title, "");
    assert.ok(hits.every((h) => h.cookie === undefined && h.auth === undefined));
  } finally {
    main.close();
    other.close();
  }
});

test("probe: resolveLoopback menolak host non-loopback dan DNS yang me-resolve keluar", async () => {
  assert.equal(await resolveLoopback("127.0.0.1"), "127.0.0.1");
  assert.equal(await resolveLoopback("[::1]"), "::1");
  assert.equal(await resolveLoopback("10.0.0.1"), null);
  assert.equal(await resolveLoopback("example.com"), null);
  assert.equal(await resolveLoopback("localhost", async () => [{ address: "127.0.0.1" }]), "127.0.0.1");
  assert.equal(await resolveLoopback("localhost", async () => [{ address: "127.0.0.1" }, { address: "8.8.8.8" }]), null);
  assert.equal(cleanTitle("a\u0007b\n\tc"), "a b c");
});

test("probe: timeout pendek", async () => {
  const slow = await serve(() => {});
  const started = Date.now();
  assert.equal((await probePage(`http://127.0.0.1:${slow.address().port}/`)).title, "");
  assert.ok(Date.now() - started < 4000);
  slow.closeAllConnections?.();
  slow.close();
});

// --- layanan -------------------------------------------------------------------------------------------------------------------

const owner = { id: "me" };
const evt = (sender = owner, url = "app://works/index.html") => ({ sender, senderFrame: { url, parent: null } });
const trust = (event) => { if (!String(event.senderFrame?.url).startsWith("app://works/")) throw new Error("pengirim tidak dipercaya"); };

function harness({ sockets, names, inspect, sessions, feed = [], confirmResult = true, own = [1], blocked = [9000], kill = () => {} } = {}) {
  const state = { sockets, names };
  const killed = [];
  const audits = [];
  const confirms = [];
  const scanner = {
    supported: true,
    scan: async () => ({ ok: true, sockets: state.sockets, names: state.names }),
    inspect: async (pid) => (inspect ? inspect(pid) : state.names.get(pid) ?? null),
  };
  const api = createLocalApps({
    assertTrusted: trust, ptySessions: () => sessions, ownPids: () => new Set(own), blockedPorts: () => new Set(blocked), scanner,
    probe: async (url) => ({ title: `T ${url}`, favicon: null }),
    confirm: async (info) => (confirms.push(info), confirmResult), audit: async (e) => void audits.push(e),
    kill: (pid) => (killed.push(pid), kill(pid)), currentUser: () => "me",
  });
  for (const [id, data] of feed) api.tapFeed(id, data);
  return { api, state, killed, audits, confirms };
}
const sock = (pid, port) => ({ address: "127.0.0.1", port, pid });
const nm = (pid, name = "node.exe", extra = {}) => [pid, { pid, name, sessionName: "Console", sessionNumber: 1, user: "PC\\me", ...extra }];

test("atribusi: label URL dari terminal = workspace; lainnya = others; port Works dan proses Works disembunyikan", async () => {
  const h = harness({
    sockets: [sock(20, 5173), sock(30, 4000), sock(40, 9000), sock(1, 7000), sock(50, 6000)],
    names: new Map([nm(20), nm(30, "python.exe"), nm(40), nm(1), nm(50, "vite.exe")]),
    sessions: [{ id: "s1", owner, pid: 10 }, { id: "s2", owner: { id: "other" }, pid: 11 }],
  });
  h.api.tapFeed("s1", "  Local: http://localhost:6000/\n");
  const result = await h.api.list(evt());
  assert.equal(result.supported, true);
  assert.deepEqual(result.apps.map((a) => [a.port, a.name]), [[6000, "vite.exe"]]);
  assert.equal(result.apps.find((a) => a.port === 6000).url, "http://localhost:6000");
  assert.deepEqual(result.others.map((o) => o.port).sort(), [4000, 5173]);
  assert.ok(!JSON.stringify(result).includes('"pid"'));
});

test("PID berubah membuang label; proses hilang membuang label", async () => {
  const h = harness({ sockets: [sock(50, 6000)], names: new Map([nm(50)]), sessions: [{ id: "s1", owner, pid: 10 }] });
  h.api.tapFeed("s1", "http://localhost:6000\n");
  assert.equal((await h.api.list(evt())).apps.length, 1);
  h.state.sockets = [sock(51, 6000)];
  h.state.names = new Map([nm(51)]);
  await new Promise((r) => setTimeout(r, 2100));
  const after = await h.api.list(evt());
  assert.equal(after.apps.length, 0);
  assert.deepEqual(after.others, [{ name: "node.exe", port: 6000 }]);
});

test("setelan mati: tidak memindai dan tidak ada tap", async () => {
  const h = harness({ sockets: [sock(20, 5173)], names: new Map([nm(20)]), sessions: [{ id: "s1", owner, pid: 10 }] });
  h.api.setEnabled(evt(), false);
  h.api.tapFeed("s1", "http://localhost:5173\n");
  assert.equal(h.api.tap.labelsFor("s1").size, 0);
  assert.deepEqual(await h.api.list(evt()), { supported: true, enabled: false, apps: [], others: [] });
  assert.throws(() => h.api.setEnabled(evt(), "ya"), /argumen/);
});

test("IPC: jendela tak tepercaya, frame anak, dan argumen salah ditolak", async () => {
  const h = harness({ sockets: [], names: new Map(), sessions: [] });
  await assert.rejects(h.api.list(evt(owner, "https://evil.example/")), /tidak dipercaya/);
  await assert.rejects(h.api.stop(evt(owner, "https://evil.example/"), "x"), /tidak dipercaya/);
  await assert.rejects(h.api.list({ sender: owner, senderFrame: { url: "app://works/", parent: {} } }), /frame utama/);
  await assert.rejects(h.api.stop(evt(), { pid: 1 }), /argumen/);
  assert.deepEqual(await h.api.stop(evt(), "tidak-ada"), { ok: false, reason: "That app is no longer listed. Refresh the page." });
  assert.deepEqual(h.killed, []);
});

async function listed(h) {
  const result = await h.api.list(evt());
  return result.apps[0]?.id;
}
const base = () => ({ sockets: [sock(20, 5173)], names: new Map([nm(20)]), sessions: [{ id: "s1", owner, pid: 10 }], feed: [["s1", "http://localhost:5173\n"]] });

test("Stop sukses: konfirmasi, hanya PID itu, audit tanpa command line/judul", async () => {
  const h = harness(base());
  const id = await listed(h);
  assert.deepEqual(await h.api.stop(evt(), id), { ok: true });
  assert.deepEqual(h.killed, [20]);
  assert.deepEqual(h.confirms, [{ name: "node.exe", port: 5173 }]);
  assert.deepEqual(h.audits, [{ process: "node.exe", port: 5173, result: "stopped" }]);
});

test("Stop dibatalkan = tanpa kill dan tanpa audit", async () => {
  const h = harness({ ...base(), confirmResult: false });
  const out = await h.api.stop(evt(), await listed(h));
  assert.deepEqual(out, { ok: false, cancelled: true });
  assert.deepEqual([h.killed, h.audits], [[], []]);
});

test("Stop menolak: PID tukar pemilik port, nama berubah, proses sistem, pengguna lain, proses Works", async () => {
  const cases = {
    "port dipegang PID lain": (h) => { h.state.sockets = [sock(21, 5173)]; },
    "nama berubah": (h) => { h.state.names = new Map([nm(20, "other.exe")]); },
    "pengguna lain": (h) => { h.state.names = new Map([nm(20, "node.exe", { user: "PC\\lain" })]); },
    "sesi layanan": (h) => { h.state.names = new Map([nm(20, "node.exe", { sessionNumber: 0 })]); },
    "proses sistem": (h) => { h.state.names = new Map([nm(20, "svchost.exe")]); },
    "pengguna tak terbaca": (h) => { h.state.names = new Map([nm(20, "node.exe", { user: null })]); },
  };
  for (const [label, mutate] of Object.entries(cases)) {
    const h = harness(base());
    const id = await listed(h);
    mutate(h);
    const out = await h.api.stop(evt(), id);
    assert.equal(out.ok, false, label);
    assert.ok(out.reason, label);
    assert.deepEqual(h.killed, [], label);
    assert.deepEqual(h.confirms, [], label);
    assert.equal(h.audits[0]?.result, "refused", label);
  }
  const h = harness({ ...base(), own: [1, 20] }); // PID Works tidak pernah muncul
  assert.equal((await h.api.list(evt())).apps.length, 0);
});

test("Stop: pemilik berubah SETELAH dialog tetap menolak (TOCTOU)", async () => {
  const h = harness({ ...base(), confirmResult: false });
  // dialog terbuka lama: saat konfirmasi, PID 20 mati dan PID 21 mengambil port
  const api = createLocalApps({
    assertTrusted: trust, ptySessions: () => base().sessions, ownPids: () => new Set([1]), blockedPorts: () => new Set(),
    scanner: { supported: true, scan: async () => ({ ok: true, sockets: h.state.sockets, names: h.state.names }), inspect: async (pid) => h.state.names.get(pid) ?? null },
    probe: async () => ({ title: "", favicon: null }), confirm: async () => { h.state.sockets = [sock(21, 5173)]; return true; }, audit: async () => {}, kill: (pid) => h.killed.push(pid), currentUser: () => "me",
  });
  api.tapFeed("s1", "http://localhost:5173\n");
  const out = await api.stop(evt(), (await api.list(evt())).apps[0].id);
  assert.equal(out.ok, false);
  assert.deepEqual(h.killed, []);
});

test("Stop: kill gagal dicatat sebagai failed", async () => {
  const h = harness({ ...base(), kill: () => { throw Object.assign(new Error("x"), { code: "EPERM" }); } });
  const out = await h.api.stop(evt(), await listed(h));
  assert.equal(out.ok, false);
  assert.equal(h.audits[0].result, "failed");
});
