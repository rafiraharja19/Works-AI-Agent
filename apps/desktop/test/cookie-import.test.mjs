import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MAX_COOKIES, MAX_COOKIE_DOMAINS, createCookieImport, createCookieManifest, isBlockedHost, parseCookieFile, previewOf } from "../src/cookie-import.mjs";

const NOW = 1_800_000_000;
const FUTURE = NOW + 86_400;
const SECRET = "s3cr3t-VALUE-0123";
const trusted = { senderFrame: { url: "trusted" } };
const assertTrusted = (event) => {
  if (event?.senderFrame?.url !== "trusted") throw new Error("pengirim tidak dipercaya");
};
const ns = (...rows) => ["# Netscape HTTP Cookie File", ...rows].join("\n");
const row = (domain, { sub = "TRUE", path = "/", secure = "TRUE", exp = FUTURE, name = "sid", value = SECRET } = {}) => [domain, sub, path, secure, exp, name, value].join("\t");

test("Netscape: kolom, #HttpOnly_, domain titik, kedaluwarsa dan komentar", () => {
  const p = parseCookieFile(ns(row(".github.com"), `#HttpOnly_${row("docs.python.org", { sub: "FALSE", name: "h" })}`, row("old.example.com", { exp: NOW - 5 }), "bukan baris cookie"), { now: NOW });
  assert.equal(p.format, "netscape");
  assert.equal(p.cookies.length, 2);
  assert.equal(p.skipped, 2); // kedaluwarsa + baris rusak
  const [a, b] = p.cookies;
  assert.deepEqual([a.domain, a.hostOnly, a.httpOnly, a.secure], ["github.com", false, false, true]);
  assert.deepEqual([b.domain, b.hostOnly, b.httpOnly], ["docs.python.org", true, true]);
});

test("Netscape: expiry 0 = cookie sesi (dipertahankan); nilai dengan karakter kontrol (tab) ditolak", () => {
  const p = parseCookieFile(ns(`example.com\tTRUE\t/\tFALSE\t0\tsess\tabc`, `example.com\tTRUE\t/\tFALSE\t0\ttabbed\ta\tb`), { now: NOW });
  assert.equal(p.cookies.length, 1);
  assert.equal(p.cookies[0].expires, 0);
  assert.equal(p.skipped, 1);
});

test("JSON: array ekstensi (expirationDate, sameSite, hostOnly) dan {cookies:[...]}", () => {
  const list = [
    { name: "a", value: "1", domain: ".example.com", path: "/", secure: true, httpOnly: true, sameSite: "no_restriction", expirationDate: FUTURE + 0.5, hostOnly: false },
    { name: "b", value: "2", domain: "www.example.com", secure: false, sameSite: "Lax", session: true },
    { name: "c", value: "3", domain: "x.example.com", expirationDate: NOW - 1 },
    { name: "d", value: "4", domain: "x.example.com", sameSite: "bogus" },
    null,
  ];
  for (const text of [JSON.stringify(list), JSON.stringify({ cookies: list })]) {
    const p = parseCookieFile(text, { now: NOW });
    assert.equal(p.format, "json");
    assert.deepEqual(p.cookies.map((c) => [c.name, c.sameSite, c.hostOnly, c.httpOnly]), [["a", "no_restriction", false, true], ["b", "lax", true, false]]);
    assert.equal(p.skipped, 3);
  }
});

test("berkas rusak: JSON tidak valid, teks acak, JSON bukan daftar cookie -> nol cookie, tanpa lempar", () => {
  assert.equal(parseCookieFile("{ rusak", { now: NOW }).format, "unknown");
  assert.equal(parseCookieFile("\u0000\u0001\u0002 acak\n\n\t\t", { now: NOW }).cookies.length, 0);
  assert.equal(parseCookieFile('{"a":1}', { now: NOW }).cookies.length, 0);
  assert.equal(parseCookieFile("", { now: NOW }).cookies.length, 0);
});

test("validasi: nama/nilai/path/sameSite tidak sah dibuang atau dinormalkan", () => {
  const bad = [
    { name: "a b", value: "v", domain: "example.com" },
    { name: "", value: "v", domain: "example.com" },
    { name: "n", value: "x;y", domain: "example.com" },
    { name: "n", value: "x\ny", domain: "example.com" },
    { name: "n", value: "v".repeat(5000), domain: "example.com" },
    { name: "n", value: "v", domain: "exa mple.com" },
    { name: "n", value: "v", domain: "example.com", expirationDate: -1 },
  ];
  const p = parseCookieFile(JSON.stringify([...bad, { name: "ok", value: "v", domain: "example.com", path: "relatif;x" }]), { now: NOW });
  assert.equal(p.cookies.length, 1);
  assert.equal(p.cookies[0].path, "/");
  assert.equal(p.skipped, bad.length);
});

test("host lokal/loopback/privat/satu label/berport ditolak", () => {
  for (const host of ["localhost", "app.localhost", "127.0.0.1", "127.1.2.3", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.1.1", "0.0.0.0", "[::1]", "::1", "intranet", "printer.local", "127.0.0.1:8000", "localhost:5173", "svc.internal"]) assert.equal(isBlockedHost(host), true, host);
  for (const host of ["example.com", "a.b.example.co.id", "8.8.8.8", "172.32.0.1"]) assert.equal(isBlockedHost(host), false, host);
  const p = parseCookieFile(ns(row("localhost"), row("127.0.0.1"), row("127.0.0.1:8000"), row(".local"), row("example.com")), { now: NOW });
  assert.deepEqual(p.cookies.map((c) => c.domain), ["example.com"]);
  assert.equal(p.skipped, 4);
});

test("batas: 5.000 cookie (terpotong, truncated) dan 200 domain (sisanya dilewati)", () => {
  const many = ns(...Array.from({ length: MAX_COOKIES + 50 }, (_, i) => row("example.com", { name: `c${i}` })));
  const a = parseCookieFile(many, { now: NOW });
  assert.equal(a.cookies.length, MAX_COOKIES);
  assert.equal(a.truncated, true);
  const doms = ns(...Array.from({ length: MAX_COOKIE_DOMAINS + 10 }, (_, i) => row(`d${i}.example.com`)));
  const b = parseCookieFile(doms, { now: NOW });
  assert.equal(previewOf(b.cookies).length, MAX_COOKIE_DOMAINS);
  assert.equal(b.domainsTruncated, true);
  assert.equal(b.skipped, 10);
});

test("duplikat (domain, path, nama) dilewati; pratinjau hanya domain + jumlah, tanpa nilai", () => {
  const p = parseCookieFile(ns(row("a.com"), row("a.com"), row("a.com", { name: "x" }), row("b.com")), { now: NOW });
  const preview = previewOf(p.cookies);
  assert.deepEqual(preview, [{ domain: "a.com", count: 2 }, { domain: "b.com", count: 1 }]);
  assert.ok(!JSON.stringify(preview).includes(SECRET));
  assert.equal(p.skipped, 1);
});

// ---- alur impor dengan sesi palsu ----
function fakeSession({ failFor = new Set(), silentDrop = new Set() } = {}) {
  const jar = [];
  const calls = { set: [], remove: [] };
  return {
    jar,
    calls,
    cookies: {
      async set(c) {
        calls.set.push(c);
        const host = new URL(c.url).hostname;
        if (failFor.has(host)) throw new Error(`Chromium menolak cookie ${c.name}=${c.value}`); // galat yang membocorkan nilai: tidak boleh keluar
        if (silentDrop.has(host)) return;
        jar.push({ name: c.name, value: c.value, domain: c.domain ? `.${c.domain.replace(/^\./, "")}` : host, path: c.path });
      },
      async get({ url, name }) {
        const host = new URL(url).hostname;
        return jar.filter((j) => j.name === name && (j.domain.replace(/^\./, "") === host));
      },
      async remove(url, name) {
        calls.remove.push([url, name]);
        const host = new URL(url).hostname;
        const i = jar.findIndex((j) => j.name === name && j.domain.replace(/^\./, "") === host);
        if (i >= 0) jar.splice(i, 1);
      },
    },
  };
}

async function setup(text, { session = fakeSession(), manifestFs, dialog } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "works-cookie-test-"));
  const file = join(dir, "cookies.txt");
  await writeFile(file, text);
  const audits = [];
  const logs = [];
  const manifestFile = join(dir, "browser", "imported-cookies.json");
  const svc = createCookieImport({
    assertTrusted,
    showOpenDialog: dialog ?? (async () => ({ canceled: false, filePaths: [file] })),
    getSession: () => session,
    manifest: createCookieManifest({ file: manifestFile, ...(manifestFs ? { fs: manifestFs } : {}) }),
    audit: async (e) => void audits.push(e),
    log: (l) => logs.push(l),
    now: () => NOW,
  });
  return { dir, file, svc, session, audits, logs, manifestFile, done: () => rm(dir, { recursive: true, force: true }) };
}

const MIXED = ns(row("github.com", { name: "a" }), row("github.com", { name: "b" }), row("docs.python.org"), row("bank.example.org", { name: "bank" }));

test("alur: pick -> pratinjau tanpa nilai -> commit hanya domain terpilih -> verifikasi jar -> audit jumlah saja", async () => {
  const t = await setup(MIXED);
  try {
    const preview = await t.svc.pick(trusted);
    assert.equal(preview.status, "preview");
    assert.deepEqual(preview.domains, [{ domain: "bank.example.org", count: 1 }, { domain: "docs.python.org", count: 1 }, { domain: "github.com", count: 2 }]);
    assert.equal(t.session.calls.set.length, 0, "pick tidak menulis apa pun");
    const result = await t.svc.commit(trusted, { token: preview.token, domains: ["github.com", "docs.python.org"] });
    assert.deepEqual(result, { imported: 3, skipped: 1, failed: 0, domains: 2 });
    assert.deepEqual(t.session.jar.map((c) => c.name).sort(), ["a", "b", "sid"]);
    assert.ok(!t.session.jar.some((c) => c.domain.includes("bank")), "domain tidak dipilih tidak ditulis");
    assert.deepEqual(t.audits, [{ action: "import", imported: 3, skipped: 1, failed: 0, domains: 2 }]);
    // token sekali pakai
    await assert.rejects(() => t.svc.commit(trusted, { token: preview.token, domains: ["github.com"] }));
  } finally {
    await t.done();
  }
});

test("NILAI cookie tidak muncul di hasil IPC, pratinjau, audit, log, atau manifest (eksplisit)", async () => {
  const session = fakeSession({ failFor: new Set(["fail.example.org"]) });
  const t = await setup(ns(row("github.com"), row("fail.example.org"), row("x.example.org", { name: "n2", value: "ANOTHER-SECRET-999" })), { session });
  try {
    const preview = await t.svc.pick(trusted);
    const result = await t.svc.commit(trusted, { token: preview.token, domains: ["github.com", "fail.example.org"] });
    assert.equal(result.failed, 1);
    const status = await t.svc.status(trusted);
    const removed = await t.svc.remove(trusted);
    const blob = JSON.stringify([preview, result, status, removed, t.audits, t.logs]) + (await readFile(t.manifestFile, "utf8"));
    for (const secret of [SECRET, "ANOTHER-SECRET-999"]) assert.ok(!blob.includes(secret), `bocor: ${secret}`);
    assert.ok(!JSON.stringify([t.audits, t.logs]).includes("cookies.txt"), "nama berkas tidak ke audit/log");
    const files = await readdir(join(t.dir, "browser"));
    assert.ok(files.every((f) => !f.endsWith(".tmp")));
    const raw = JSON.stringify(t.audits);
    assert.ok(!raw.includes("github.com") && !raw.includes("sid"), "audit tanpa domain/nama");
  } finally {
    await t.done();
  }
});

test("tulis gagal/ditolak diam-diam dihitung gagal; yang lain tetap terimpor", async () => {
  const session = fakeSession({ failFor: new Set(["bad.example.org"]), silentDrop: new Set(["quiet.example.org"]) });
  const t = await setup(ns(row("ok.example.com"), row("bad.example.org"), row("quiet.example.org")), { session });
  try {
    const p = await t.svc.pick(trusted);
    const r = await t.svc.commit(trusted, { token: p.token, domains: ["ok.example.com", "bad.example.org", "quiet.example.org"] });
    assert.deepEqual([r.imported, r.failed], [1, 2]);
    assert.equal(session.jar.length, 1);
  } finally {
    await t.done();
  }
});

test("commit: domain kosong, domain di luar berkas, token salah ditolak dan tidak menulis", async () => {
  const t = await setup(MIXED);
  try {
    const p = await t.svc.pick(trusted);
    await assert.rejects(() => t.svc.commit(trusted, { token: p.token, domains: [] }));
    await assert.rejects(() => t.svc.commit(trusted, { token: p.token, domains: ["evil.example.com"] }));
    await assert.rejects(() => t.svc.commit(trusted, { token: "salah", domains: ["github.com"] }));
    await assert.rejects(() => t.svc.commit(trusted, { token: p.token, domains: "github.com" }));
    await assert.rejects(() => t.svc.commit(trusted, undefined));
    assert.equal(t.session.calls.set.length, 0);
  } finally {
    await t.done();
  }
});

test("batal = tanpa data parsial: cancel, ganti berkas, dialog dibatalkan; tidak ada tulis jar/manifest", async () => {
  const t = await setup(MIXED);
  try {
    const p = await t.svc.pick(trusted);
    t.svc.cancel(trusted);
    await assert.rejects(() => t.svc.commit(trusted, { token: p.token, domains: ["github.com"] }), /menunggu/);
    const p2 = await t.svc.pick(trusted);
    const p3 = await t.svc.pick(trusted); // pick baru menggantikan yang lama
    await assert.rejects(() => t.svc.commit(trusted, { token: p2.token, domains: ["github.com"] }));
    assert.equal(p3.status, "preview");
    assert.equal(t.session.calls.set.length, 0);
    assert.deepEqual(await t.svc.status(trusted), { count: 0 });
    await assert.rejects(() => readFile(t.manifestFile), "manifest tidak dibuat");
    const c = await setup(MIXED, { dialog: async () => ({ canceled: true, filePaths: [] }) });
    assert.deepEqual(await c.svc.pick(trusted), { status: "cancelled" });
    await c.done();
  } finally {
    await t.done();
  }
});

test("manifest gagal tersimpan = cookie yang baru ditulis dicabut (tanpa data parsial)", async () => {
  const fs = { mkdir: async () => undefined, readFile: async () => { throw new Error("ENOENT"); }, rename: async () => undefined, rm: async () => undefined, writeFile: async () => { throw new Error("disk penuh"); } };
  const t = await setup(MIXED, { manifestFs: fs });
  try {
    const p = await t.svc.pick(trusted);
    await assert.rejects(() => t.svc.commit(trusted, { token: p.token, domains: ["github.com", "docs.python.org"] }), /manifest/);
    assert.equal(t.session.jar.length, 0, "dicabut kembali");
    assert.equal(t.audits.length, 0);
  } finally {
    await t.done();
  }
});

test("Delete imported data: hanya cookie hasil impor dihapus, cookie lain di jar tetap; manifest dikosongkan", async () => {
  const session = fakeSession();
  session.jar.push({ name: "milik-pemilik", value: "x", domain: "github.com", path: "/" }); // cookie lama pemilik, nama beda
  const t = await setup(ns(row("github.com", { name: "a" })), { session });
  try {
    const p = await t.svc.pick(trusted);
    await t.svc.commit(trusted, { token: p.token, domains: ["github.com"] });
    assert.deepEqual(await t.svc.status(trusted), { count: 1 });
    const r = await t.svc.remove(trusted);
    assert.deepEqual(r, { removed: 1, failed: 0 });
    assert.deepEqual(session.jar.map((c) => c.name), ["milik-pemilik"]);
    assert.deepEqual(await t.svc.status(trusted), { count: 0 });
    assert.deepEqual(t.audits.at(-1), { action: "delete", imported: 1 });
  } finally {
    await t.done();
  }
});

test("berkas: terlalu besar, kosong/rusak -> ditolak, tanpa pending; pengirim tak tepercaya ditolak", async () => {
  const big = await setup(MIXED);
  try {
    const small = createCookieImport({ assertTrusted, showOpenDialog: async () => ({ canceled: false, filePaths: [big.file] }), getSession: () => big.session, manifest: createCookieManifest({ file: big.manifestFile }), maxBytes: 10, audit: async (e) => void big.audits.push(e) });
    assert.deepEqual(await small.pick(trusted), { status: "rejected", reason: "too-large" });
    await writeFile(big.file, "bukan cookie");
    assert.deepEqual(await big.svc.pick(trusted), { status: "rejected", reason: "empty" });
    await writeFile(big.file, "{ rusak");
    assert.deepEqual(await big.svc.pick(trusted), { status: "rejected", reason: "format" });
    await assert.rejects(() => big.svc.pick({}), /tidak dipercaya/);
    await assert.rejects(() => big.svc.commit({}, {}), /tidak dipercaya/);
    await assert.rejects(() => big.svc.remove({}), /tidak dipercaya/);
    assert.ok(big.audits.every((a) => a.action === "rejected"));
  } finally {
    await big.done();
  }
});

test("partisi: modul memakai sesi dari getSession saja; main.mjs memberi persist:works-browser, bukan partisi agen", async () => {
  const main = await readFile(fileURLToPath(new URL("../src/main.mjs", import.meta.url)), "utf8");
  const preload = await readFile(fileURLToPath(new URL("../src/preload.cjs", import.meta.url)), "utf8");
  const mod = await readFile(fileURLToPath(new URL("../src/cookie-import.mjs", import.meta.url)), "utf8");
  const block = main.slice(main.indexOf("const cookieImport = createCookieImport"), main.indexOf("// 34.6: tab browser"));
  assert.match(block, /getSession: \(\) => session\.fromPartition\(BROWSER_PARTITION\)/);
  assert.doesNotMatch(block, /AGENT_PARTITION|works-agent-tab/);
  assert.doesNotMatch(mod.replace(/^\s*\/\/.*$/gm, ""), /fromPartition|works-agent-tab|works\.db|sqlite/i);
  assert.match(preload, /cookies: Object\.fromEntries\(\["pick", "commit", "cancel", "status", "remove", "profiles", "pickProfile"\]/);
  assert.match(main, /for \(const name of \["pick", "commit", "cancel", "status", "remove", "profiles", "pickProfile"\]\) ipcMain\.handle\(`cookies:\$\{name\}`/);
  assert.doesNotMatch(main, /cookies:pick.*filePath/);
});
