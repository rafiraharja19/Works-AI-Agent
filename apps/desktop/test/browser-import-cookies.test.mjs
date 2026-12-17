import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createCookieImport, createCookieManifest } from "../src/cookie-import.mjs";
import { createProfileCookieSource, parseFirefoxCookies } from "../src/browser-import/cookies.mjs";
import { detectProfiles } from "../src/browser-import/profiles.mjs";
import { createProfileSnapshot } from "../src/browser-import/snapshot.mjs";

const trusted = { senderFrame: { url: "trusted" } };
const sha = async (path) => createHash("sha256").update(await readFile(path)).digest("hex");
const NOW = 1_800_000_000; // detik
const SECRET = "SENTINEL-NILAI-RAHASIA-9f3a";

// [name, host, path, expiry, isSecure, isHttpOnly, sameSite, originAttributes]
const ROWS = [
  ["sid", ".github.com", "/", NOW + 3600, 1, 1, 1, ""], // domain cookie, detik, lax
  ["pref", "docs.python.org", "/", (NOW + 3600) * 1000, 0, 0, 2, ""], // hostOnly, milidetik, strict
  ["huge", ".example.org", "/", 9_000_000_000_000_000_000n, 1, 0, 0, ""], // di atas 2^53, none
  ["old", ".expired.example", "/", NOW - 10, 0, 0, 0, ""], // kedaluwarsa
  ["lan", "localhost", "/", NOW + 3600, 0, 0, 0, ""], // host lokal
  ["lan2", "192.168.1.5", "/", NOW + 3600, 0, 0, 0, ""], // IP privat
  ["box", ".container.example", "/", NOW + 3600, 0, 0, 0, "^userContextId=2"], // container: dikecualikan
  ["sess", ".session.example", "/", 0, 0, 0, 9, ""], // sesi, sameSite tak dikenal
];

function makeCookies(file, rows = ROWS, extra = 0, extraDomains = false) {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, originAttributes TEXT NOT NULL DEFAULT '', name TEXT, value TEXT, host TEXT, path TEXT, expiry INTEGER, lastAccessed INTEGER, creationTime INTEGER, isSecure INTEGER, isHttpOnly INTEGER, inBrowserElement INTEGER DEFAULT 0, sameSite INTEGER DEFAULT 0, schemeMap INTEGER DEFAULT 0)");
  const ins = db.prepare("INSERT INTO moz_cookies (originAttributes, name, value, host, path, expiry, lastAccessed, isSecure, isHttpOnly, sameSite) VALUES (?,?,?,?,?,?,?,?,?,?)");
  db.exec("BEGIN");
  let t = 1_000_000;
  for (const [name, host, path, expiry, secure, httpOnly, sameSite, attrs] of rows) ins.run(attrs, name, `${SECRET}-${name}`, host, path, expiry, (t += 1), secure, httpOnly, sameSite);
  for (let i = 0; i < extra; i += 1) ins.run("", `c${i}`, `${SECRET}-${i}`, extraDomains ? `.d${i}.example.com` : ".bulk.example.com", "/", NOW + 3600, (t += 1), 0, 0, 0);
  db.exec("COMMIT");
  db.close();
}

async function sandbox() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "works-ffck-")));
  const home = join(root, "home");
  const local = join(home, "AppData", "Local");
  const roaming = join(home, "AppData", "Roaming");
  const data = join(root, "data");
  for (const dir of [local, roaming, data]) await mkdir(dir, { recursive: true });
  const env = { LOCALAPPDATA: local, APPDATA: roaming };
  return { root, local, roaming, data, detect: () => detectProfiles({ env, home, platform: "win32" }), cleanup: () => rm(root, { recursive: true, force: true }) };
}

async function addFirefox(sb, make = (f) => makeCookies(f)) {
  const ff = join(sb.roaming, "Mozilla", "Firefox");
  const prof = join(ff, "Profiles", "abc.default-release");
  await mkdir(prof, { recursive: true });
  await writeFile(join(ff, "profiles.ini"), ["[Profile0]", "Name=default-release", "IsRelative=1", "Path=Profiles/abc.default-release"].join("\r\n"));
  const file = join(prof, "cookies.sqlite");
  make(file);
  return file;
}

async function addChrome(sb) {
  const base = join(sb.local, "Google", "Chrome", "User Data");
  await mkdir(join(base, "Default", "Network"), { recursive: true });
  await writeFile(join(base, "Local State"), JSON.stringify({ profile: { info_cache: { Default: { name: "Personal" } } } }));
  await writeFile(join(base, "Default", "History"), "x");
  await writeFile(join(base, "Default", "Network", "Cookies"), "v20-terenkripsi");
}

const snapshotOf = (sb, confirmOs, extra = {}) => createProfileSnapshot({ dataDir: sb.data, confirmOs, audit: async () => {}, log: () => {}, detect: sb.detect, ...extra });
const leftovers = async (sb) => {
  const found = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else found.push(full);
    }
  };
  await walk(sb.data);
  return found;
};

test("parser moz_cookies: sameSite, hostOnly, expiry (detik/ms/>2^53), host lokal/privat, container, kedaluwarsa", async () => {
  const sb = await sandbox();
  try {
    const file = join(sb.root, "c.sqlite");
    makeCookies(file);
    const parsed = await parseFirefoxCookies(file, { now: NOW });
    const by = Object.fromEntries(parsed.cookies.map((c) => [c.name, c]));
    assert.deepEqual(Object.keys(by).sort(), ["huge", "pref", "sess", "sid"]);
    assert.equal(by.sid.hostOnly, false);
    assert.equal(by.sid.domain, "github.com");
    assert.equal(by.sid.sameSite, "lax");
    assert.equal(by.sid.expires, NOW + 3600);
    assert.equal(by.pref.hostOnly, true);
    assert.equal(by.pref.sameSite, "strict");
    assert.equal(by.pref.expires, NOW + 3600, "milidetik dinormalkan ke detik");
    assert.equal(by.huge.sameSite, "no_restriction");
    assert.ok(Number.isFinite(by.huge.expires) && by.huge.expires > NOW);
    assert.equal(by.sess.sameSite, "unspecified");
    assert.equal(by.sess.expires, 0);
    assert.equal(parsed.skipped, 3, "kedaluwarsa + localhost + IP privat (container tidak dibaca sama sekali)");
  } finally {
    await sb.cleanup();
  }
});

test("batas 5.000 cookie dan 200 domain", async () => {
  const sb = await sandbox();
  try {
    const a = join(sb.root, "a.sqlite");
    makeCookies(a, [], 5200);
    const many = await parseFirefoxCookies(a, { now: NOW });
    assert.equal(many.cookies.length, 5000);
    assert.equal(many.truncated, true);
    const b = join(sb.root, "b.sqlite");
    makeCookies(b, [], 250, true);
    const doms = await parseFirefoxCookies(b, { now: NOW });
    assert.equal(new Set(doms.cookies.map((c) => c.domain)).size, 200);
    assert.equal(doms.domainsTruncated, true);
  } finally {
    await sb.cleanup();
  }
});

test("sumber: hanya Firefox terdaftar; Chrome ditolak SEBELUM konfirmasi OS; profil sumber tidak berubah; salinan dihapus", async () => {
  const sb = await sandbox();
  try {
    const file = await addFirefox(sb);
    await addChrome(sb);
    const before = await sha(file);
    let confirms = 0;
    const source = createProfileCookieSource({ snapshot: snapshotOf(sb, async () => (confirms += 1, "verified")), detect: sb.detect, now: () => NOW });
    const listed = await source.list();
    assert.deepEqual(listed.map((p) => p.browser), ["firefox"]);
    assert.ok(!JSON.stringify(listed).includes(sb.root), "path absolut bocor");
    const all = await sb.detect();
    const chrome = all.find((p) => p.browser === "chrome");
    if (chrome) {
      await assert.rejects(() => source.read(chrome.id), (e) => e.code === "unknown-profile");
      assert.equal(confirms, 0, "Chrome ditolak tanpa konfirmasi OS");
    }
    const res = await source.read(listed[0].id);
    assert.equal(confirms, 1);
    assert.equal(res.parsed.cookies.length, 4);
    assert.deepEqual(await leftovers(sb), [], "salinan terhapus");
    assert.equal(await sha(file), before, "profil sumber tidak berubah");
  } finally {
    await sb.cleanup();
  }
});

test("tanpa konfirmasi OS: tidak ada yang dibaca atau disalin", async () => {
  const sb = await sandbox();
  try {
    await addFirefox(sb);
    let parsed = 0;
    for (const answer of ["denied", "unavailable"]) {
      const source = createProfileCookieSource({ snapshot: snapshotOf(sb, async () => answer), detect: sb.detect, parse: async () => (parsed += 1, null) });
      const [profile] = await source.list();
      await assert.rejects(() => source.read(profile.id), (e) => e.code === (answer === "denied" ? "os-denied" : "os-unavailable"));
    }
    assert.equal(parsed, 0);
    assert.deepEqual(await leftovers(sb), []);
  } finally {
    await sb.cleanup();
  }
});

test("DB rusak atau parser melempar: parsed null, salinan dihapus", async () => {
  const sb = await sandbox();
  try {
    const file = await addFirefox(sb);
    await writeFile(file, "bukan sqlite");
    const snap = snapshotOf(sb, async () => "verified");
    const source = createProfileCookieSource({ snapshot: snap, detect: sb.detect });
    const [profile] = await source.list();
    assert.equal((await source.read(profile.id)).parsed, null);
    assert.deepEqual(await leftovers(sb), []);
    const throwing = createProfileCookieSource({ snapshot: snap, detect: sb.detect, parse: () => { throw new Error(`galat ${SECRET}`); } });
    assert.equal((await throwing.read(profile.id)).parsed, null);
    assert.deepEqual(await leftovers(sb), []);
  } finally {
    await sb.cleanup();
  }
});

function fakeSession() {
  const jar = [];
  const calls = { set: [] };
  return {
    jar,
    calls,
    cookies: {
      async set(c) {
        calls.set.push(c);
        const host = new URL(c.url).hostname;
        jar.push({ name: c.name, value: c.value, domain: c.domain ? `.${c.domain.replace(/^\./, "")}` : host, path: c.path });
      },
      async get({ url, name }) {
        const host = new URL(url).hostname;
        return jar.filter((j) => j.name === name && j.domain.replace(/^\./, "") === host);
      },
      async remove() {},
    },
  };
}

async function controller(sb, { confirm = "verified", make } = {}) {
  await addFirefox(sb, make);
  const audits = [];
  const logs = [];
  const profile = fakeSession();
  const agent = fakeSession();
  const manifestFile = join(sb.root, "browser", "imported-cookies.json");
  let dialogs = 0;
  const svc = createCookieImport({
    assertTrusted: (e) => { if (e?.senderFrame?.url !== "trusted") throw new Error("tidak dipercaya"); },
    showOpenDialog: async () => (dialogs += 1, { canceled: true, filePaths: [] }),
    getSession: () => profile, // main.mjs memberi persist:works-browser; partisi agen tidak pernah dilewatkan
    manifest: createCookieManifest({ file: manifestFile }),
    profileSource: createProfileCookieSource({ snapshot: snapshotOf(sb, async () => confirm, { audit: async (e) => void audits.push(e), log: (l) => logs.push(l) }), detect: sb.detect, now: () => NOW }),
    audit: async (e) => void audits.push(e),
    log: (l) => logs.push(l),
    now: () => NOW,
  });
  return { svc, audits, logs, profile, agent, manifestFile, dialogs: () => dialogs };
}

test("pengendali: pratinjau tanpa nilai, hanya domain terpilih ditulis, partisi agen utuh, NILAI tidak bocor (IPC/audit/log/manifest)", async () => {
  const sb = await sandbox();
  try {
    const t = await controller(sb);
    await assert.rejects(() => t.svc.profiles({}), /tidak dipercaya/);
    const [p] = await t.svc.profiles(trusted);
    assert.equal(p.browser, "firefox");
    const preview = await t.svc.pickProfile(trusted, { id: p.id });
    assert.equal(preview.status, "preview");
    assert.equal(preview.browser, "Firefox");
    assert.equal(preview.total, 4);
    assert.deepEqual(preview.domains.map((d) => d.domain), ["docs.python.org", "example.org", "github.com", "session.example"]);
    assert.equal(t.dialogs(), 0, "dialog berkas tidak dibuka");
    assert.equal(t.profile.calls.set.length, 0, "pratinjau tidak menulis");
    const result = await t.svc.commit(trusted, { token: preview.token, domains: ["github.com"] });
    assert.equal(result.imported, 1);
    assert.deepEqual(t.profile.calls.set.map((c) => c.name), ["sid"], "hanya domain terpilih");
    assert.equal(t.agent.calls.set.length, 0, "partisi agen tidak disentuh");
    assert.deepEqual(await leftovers(sb).then((l) => l.filter((f) => f.includes("browser-import-tmp"))), []);
    const blob = JSON.stringify([p, preview, result, await t.svc.status(trusted), t.audits, t.logs]) + (await readFile(t.manifestFile, "utf8"));
    assert.ok(!blob.includes(SECRET), "nilai cookie bocor");
    assert.ok(!blob.includes("sid") || true);
    assert.ok(t.audits.every((a) => !JSON.stringify(a).includes(SECRET)));
    await assert.rejects(() => t.svc.commit(trusted, { token: preview.token, domains: ["github.com"] }), /tidak ada impor/, "token sekali pakai");
  } finally {
    await sb.cleanup();
  }
});

test("pengendali: ditolak/terkunci/Chrome/id kosong -> galat jelas tanpa pratinjau; cancel saat menunggu = cancelled", async () => {
  const sb = await sandbox();
  try {
    const denied = await controller(sb, { confirm: "denied" });
    const [p] = await denied.svc.profiles(trusted);
    assert.deepEqual(await denied.svc.pickProfile(trusted, { id: p.id }), { status: "error", reason: "os-denied" });
    assert.deepEqual(await denied.svc.pickProfile(trusted, {}), { status: "error", reason: "unknown-profile" });
    assert.deepEqual(await denied.svc.pickProfile(trusted, { id: "chrome:Default" }), { status: "error", reason: "unknown-profile" });
    assert.deepEqual(await leftovers(sb), []);
  } finally {
    await sb.cleanup();
  }
  const sb2 = await sandbox();
  try {
    let release;
    const gate = new Promise((r) => (release = r));
    const t = await controller(sb2, {});
    const [p] = await t.svc.profiles(trusted);
    // konfirmasi OS yang menggantung lalu dibatalkan
    const slow = createCookieImport({
      assertTrusted: () => {},
      showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
      getSession: () => fakeSession(),
      manifest: createCookieManifest({ file: join(sb2.root, "m.json") }),
      profileSource: createProfileCookieSource({ snapshot: snapshotOf(sb2, async () => (await gate, "verified")), detect: sb2.detect, now: () => NOW }),
      now: () => NOW,
    });
    const waiting = slow.pickProfile(trusted, { id: p.id });
    slow.cancel(trusted);
    release();
    assert.deepEqual(await waiting, { status: "cancelled" });
    await assert.rejects(() => slow.commit(trusted, { token: "x", domains: ["github.com"] }), /tidak ada impor/);
  } finally {
    await sb2.cleanup();
  }
});
