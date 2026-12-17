import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { MAX_HISTORY, createHistoryStore } from "../src/browser-history.mjs";
import { MAX_IMPORT_HISTORY, createHistoryImport, createProfileHistorySource, parseChromiumHistory, parseFirefoxHistory } from "../src/browser-import/history.mjs";
import { detectProfiles } from "../src/browser-import/profiles.mjs";
import { createProfileSnapshot } from "../src/browser-import/snapshot.mjs";

const trusted = { senderFrame: { url: "trusted" } };
const sha = async (path) => createHash("sha256").update(await readFile(path)).digest("hex");
const EPOCH = 11_644_473_600_000n;
const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
const chromeTime = (ms) => (BigInt(ms) + EPOCH) * 1000n; // ~1,3e16: di atas 2^53, sengaja seperti Chrome nyata
const TOKEN = "https://app.example.com/reset?token=SECRET-TOKEN-123#access_token=SECRET-FRAG";

async function sandbox() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "works-hist-")));
  const home = join(root, "home");
  const local = join(home, "AppData", "Local");
  const roaming = join(home, "AppData", "Roaming");
  const data = join(root, "data");
  for (const dir of [local, roaming, data]) await mkdir(dir, { recursive: true });
  const env = { LOCALAPPDATA: local, APPDATA: roaming };
  return { root, home, local, roaming, data, detect: () => detectProfiles({ env, home, platform: "win32" }), cleanup: () => rm(root, { recursive: true, force: true }) };
}

/** Baris tiruan: [url, title, ageMinutes, hidden]. */
const ROWS = [
  [TOKEN, "Reset \u0007password", 1, 0],
  ["https://user:pass@site.example.org/a/b?q=1#frag", "Dengan kredensial", 2, 0],
  ["https://site.example.org/a/b?q=2", "Duplikat lama", 30, 0], // sama dengan baris kedua setelah normalisasi
  ["http://plain.example.net/", "", 3, 0],
  ["file:///c:/secret.txt", "File", 4, 0],
  ["javascript:alert(1)", "Evil", 5, 0],
  ["chrome://settings/", "Settings", 6, 0],
  ["https://hidden.example.com/", "Hidden", 7, 1],
];

function makeChrome(file, rows = ROWS, extra = 0) {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE urls (id INTEGER PRIMARY KEY, url LONGVARCHAR, title LONGVARCHAR, visit_count INTEGER DEFAULT 0, typed_count INTEGER DEFAULT 0, last_visit_time INTEGER NOT NULL, hidden INTEGER DEFAULT 0 NOT NULL)");
  db.exec("CREATE TABLE visits (id INTEGER PRIMARY KEY, url INTEGER NOT NULL, visit_time INTEGER NOT NULL)");
  const ins = db.prepare("INSERT INTO urls (url, title, last_visit_time, hidden) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  for (const [url, title, age, hidden] of rows) ins.run(url, title, chromeTime(NOW - age * 60_000), hidden);
  for (let i = 0; i < extra; i += 1) ins.run(`https://bulk.example.com/${i}?x=${i}`, `Bulk ${i}`, chromeTime(NOW - (100 + i) * 60_000), 0); // i=0 terbaru
  db.exec("COMMIT");
  db.close();
}

function makeFirefox(file, rows = ROWS, extra = 0) {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url LONGVARCHAR, title LONGVARCHAR, hidden INTEGER DEFAULT 0 NOT NULL, last_visit_date INTEGER)");
  db.exec("CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER)");
  db.exec("CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, position INTEGER, title TEXT, guid TEXT)");
  const ins = db.prepare("INSERT INTO moz_places (url, title, hidden, last_visit_date) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  for (const [url, title, age, hidden] of rows) ins.run(url, title, hidden, (NOW - age * 60_000) * 1000);
  ins.run("https://never.example.com/", "Tanpa kunjungan", 0, null);
  for (let i = 0; i < extra; i += 1) ins.run(`https://bulk.example.com/${i}?x=${i}`, `Bulk ${i}`, 0, (NOW - (100 + i) * 60_000) * 1000);
  db.exec("COMMIT");
  db.close();
}

async function addChrome(sb, extra = 0) {
  const base = join(sb.local, "Google", "Chrome", "User Data");
  await mkdir(join(base, "Default"), { recursive: true });
  await writeFile(join(base, "Local State"), JSON.stringify({ profile: { info_cache: { Default: { name: "Personal" } } } }));
  const file = join(base, "Default", "History");
  makeChrome(file, ROWS, extra);
  return file;
}
async function addFirefox(sb, extra = 0) {
  const ff = join(sb.roaming, "Mozilla", "Firefox");
  const prof = join(ff, "Profiles", "abc.default-release");
  await mkdir(prof, { recursive: true });
  await writeFile(join(ff, "profiles.ini"), ["[Profile0]", "Name=default-release", "IsRelative=1", "Path=Profiles/abc.default-release"].join("\r\n"));
  const file = join(prof, "places.sqlite");
  makeFirefox(file, ROWS, extra);
  return file;
}

const snapshotOf = (sb, confirmOs) => createProfileSnapshot({ dataDir: sb.data, confirmOs, audit: async () => {}, log: () => {}, detect: sb.detect });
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

function checkNormalized(parsed) {
  const urls = parsed.items.map((i) => i.url);
  assert.deepEqual(urls, ["https://app.example.com/reset", "https://site.example.org/a/b", "http://plain.example.net/"], "terbaru dulu, query/fragment/kredensial dibuang, dedup");
  const text = JSON.stringify(parsed);
  for (const secret of ["SECRET-TOKEN", "SECRET-FRAG", "pass@", "?q=", "#frag", "file:", "javascript:", "chrome:", "hidden.example"]) assert.ok(!text.includes(secret), `bocor: ${secret}`);
  assert.equal(parsed.items[0].title, "Reset  password".replace("  ", " ").replace(/ +/g, " "), "karakter kontrol diganti spasi lalu dipangkas");
  assert.equal(parsed.items[2].title, "http://plain.example.net/", "judul kosong memakai URL");
  assert.equal(parsed.skipped, 3, "file:, javascript:, chrome:");
  assert.equal(parsed.items[0].at, NOW - 60_000, "waktu kunjungan terkonversi dari epoch 1601 tanpa kehilangan presisi");
}

test("Chromium: query/fragment/kredensial/token dibuang, non-http dibuang, dedup, urut terbaru, waktu benar", async () => {
  const sb = await sandbox();
  try {
    const file = await addChrome(sb);
    const parsed = await parseChromiumHistory(file);
    assert.equal(parsed.truncated, false);
    checkNormalized({ ...parsed, items: parsed.items.map((i) => ({ ...i, title: i.title.replace(/\s+/g, " ") })) });
  } finally {
    await sb.cleanup();
  }
});

test("Firefox: sama, baris tanpa kunjungan dan hidden dibuang", async () => {
  const sb = await sandbox();
  try {
    const file = await addFirefox(sb);
    const parsed = await parseFirefoxHistory(file);
    checkNormalized({ ...parsed, items: parsed.items.map((i) => ({ ...i, title: i.title.replace(/\s+/g, " ") })) });
    assert.ok(!JSON.stringify(parsed).includes("never.example"));
  } finally {
    await sb.cleanup();
  }
});

test("batas 2.000: tepat yang terbaru, truncated", async () => {
  const sb = await sandbox();
  try {
    const file = join(sb.root, "big.sqlite");
    makeChrome(file, [], 2500);
    const parsed = await parseChromiumHistory(file);
    assert.equal(parsed.items.length, MAX_IMPORT_HISTORY);
    assert.equal(parsed.truncated, true);
    assert.equal(parsed.items[0].url, "https://bulk.example.com/0");
    assert.equal(parsed.items.at(-1).url, "https://bulk.example.com/1999");
    assert.ok(parsed.items.every((item, i, all) => i === 0 || all[i - 1].at >= item.at));
    const ff = join(sb.root, "big-ff.sqlite");
    makeFirefox(ff, [], 2500);
    const parsedFf = await parseFirefoxHistory(ff);
    assert.equal(parsedFf.items.length, MAX_IMPORT_HISTORY);
    assert.equal(parsedFf.truncated, true);
  } finally {
    await sb.cleanup();
  }
});

test("sumber profil: konfirmasi OS dulu, profil sumber tidak berubah (hash), salinan dihapus (Chrome + Firefox)", async () => {
  const sb = await sandbox();
  try {
    const chromeFile = await addChrome(sb);
    const ffFile = await addFirefox(sb);
    const before = [await sha(chromeFile), await sha(ffFile)];
    let confirms = 0;
    const source = createProfileHistorySource({ snapshot: snapshotOf(sb, async () => (confirms += 1, "verified")), detect: sb.detect });
    const listed = await source.list();
    assert.deepEqual(listed.map((p) => p.browser).sort(), ["chrome", "firefox"]);
    assert.ok(!JSON.stringify(listed).includes(sb.root), "path absolut bocor");
    assert.equal(confirms, 0, "daftar profil tidak meminta konfirmasi atau membaca");
    for (const profile of listed) {
      const res = await source.read(profile.id);
      assert.equal(res.parsed.items.length, 3);
      assert.deepEqual(await leftovers(sb), [], "salinan harus terhapus");
    }
    assert.equal(confirms, 2);
    assert.deepEqual([await sha(chromeFile), await sha(ffFile)], before);
  } finally {
    await sb.cleanup();
  }
});

test("tanpa konfirmasi OS: tidak ada yang dibaca atau disalin", async () => {
  const sb = await sandbox();
  try {
    await addChrome(sb);
    let parsed = 0;
    for (const answer of ["denied", "unavailable"]) {
      const source = createProfileHistorySource({ snapshot: snapshotOf(sb, async () => answer), detect: sb.detect, parseChromium: () => (parsed += 1, null) });
      const [profile] = await source.list();
      await assert.rejects(() => source.read(profile.id), (e) => e.code === (answer === "denied" ? "os-denied" : "os-unavailable"));
    }
    assert.equal(parsed, 0);
    assert.deepEqual(await leftovers(sb), []);
  } finally {
    await sb.cleanup();
  }
});

test("galat saat membaca (DB rusak): salinan dihapus, hasil null = unreadable", async () => {
  const sb = await sandbox();
  try {
    const file = await addChrome(sb);
    await writeFile(file, "bukan sqlite");
    const source = createProfileHistorySource({ snapshot: snapshotOf(sb, async () => "verified"), detect: sb.detect });
    const [profile] = await source.list();
    assert.equal((await source.read(profile.id)).parsed, null);
    assert.deepEqual(await leftovers(sb), []);
    const throwing = createProfileHistorySource({ snapshot: snapshotOf(sb, async () => "verified"), detect: sb.detect, parseChromium: () => { throw new Error("x"); } });
    assert.equal((await throwing.read(profile.id)).parsed, null);
    assert.deepEqual(await leftovers(sb), []);
  } finally {
    await sb.cleanup();
  }
});

async function controller(sb, { audit = async () => {}, file } = {}) {
  const store = createHistoryStore({ file: file ?? join(sb.root, "browser", "history.json"), now: () => NOW });
  const service = createHistoryImport({
    assertTrusted: (e) => { if (e?.senderFrame?.url !== "trusted") throw new Error("tidak dipercaya"); },
    store,
    audit,
    profileSource: createProfileHistorySource({ snapshot: snapshotOf(sb, async () => "verified"), detect: sb.detect }),
  });
  return { store, service };
}

test("pengendali: pratinjau hanya jumlah, commit ke store, audit hanya jumlah, Delete imported data", async () => {
  const sb = await sandbox();
  try {
    await addChrome(sb);
    const audits = [];
    const { store, service } = await controller(sb, { audit: async (entry) => void audits.push(entry) });
    await store.add("https://visit.example.com/real?x=1", "Nyata");
    await assert.rejects(() => service.profiles({}), /tidak dipercaya/);
    const [profile] = await service.profiles(trusted);
    // tanpa konfirmasi/preview: commit ditolak
    await assert.rejects(() => service.commit(trusted, { token: "x" }), /tidak ada impor/);
    const preview = await service.pickProfile(trusted, { id: profile.id });
    assert.equal(preview.status, "preview");
    assert.equal(preview.total, 3);
    assert.equal(preview.limit, 2000);
    const shown = JSON.stringify(preview);
    assert.ok(!shown.includes(sb.root) && !shown.includes("https://") && !shown.includes("SECRET"), "pratinjau tanpa path/URL/token");
    assert.equal((await store.list()).length, 1, "pratinjau belum menulis");
    await assert.rejects(() => service.commit(trusted, { token: "salah" }), /tidak ada impor/);
    assert.deepEqual(await service.commit(trusted, { token: preview.token }), { imported: 3, skipped: 3 });
    await assert.rejects(() => service.commit(trusted, { token: preview.token }), /tidak ada impor/, "token sekali pakai");
    const all = await store.list();
    assert.equal(all.length, 4);
    assert.ok(all.every((e) => !/SECRET|\?|#/.test(e.url)));
    assert.deepEqual(await service.status(trusted), { imported: true });
    assert.deepEqual(await service.remove(trusted), { removed: 3 });
    assert.deepEqual((await store.list()).map((e) => e.url), ["https://visit.example.com/real"], "hanya entri impor yang terhapus");
    assert.deepEqual(await service.status(trusted), { imported: false });
    await store.flush();
    assert.ok(audits.length >= 2);
    for (const entry of audits) {
      assert.deepEqual(Object.keys(entry).filter((k) => !["action", "imported", "skipped"].includes(k)), []);
      assert.ok(!JSON.stringify(entry).includes("example"));
    }
    assert.deepEqual(audits.map((a) => a.action), ["import", "delete"]);
  } finally {
    await sb.cleanup();
  }
});

test("pengendali: galat dipetakan, id tak dikenal, batal", async () => {
  const sb = await sandbox();
  try {
    await addChrome(sb);
    const { service } = await controller(sb);
    const bad = await service.pickProfile(trusted, { id: "tidak-ada" });
    assert.deepEqual([bad.status, bad.reason], ["error", "unknown-profile"]);
    const denied = createHistoryImport({
      assertTrusted: () => {},
      store: createHistoryStore({ file: join(sb.root, "h2.json") }),
      profileSource: createProfileHistorySource({ snapshot: snapshotOf(sb, async () => "denied"), detect: sb.detect }),
    });
    const [profile] = await denied.profiles(trusted);
    assert.equal((await denied.pickProfile(trusted, { id: profile.id })).reason, "os-denied");
    // batal saat menunggu konfirmasi: hasil terlambat dibuang
    let release;
    const slow = createHistoryImport({
      assertTrusted: () => {},
      store: createHistoryStore({ file: join(sb.root, "h3.json") }),
      profileSource: { list: async () => [], read: () => new Promise((resolve) => (release = () => resolve({ parsed: { items: [{ url: "https://a.example.com/", title: "a", at: 1 }], skipped: 0, truncated: false }, browser: "Chrome", profile: "P", size: 1 }))) },
    });
    const waiting = slow.pickProfile(trusted, { id: "x" });
    slow.cancel(trusted);
    release();
    assert.equal((await waiting).status, "cancelled");
  } finally {
    await sb.cleanup();
  }
});

test("store: batas baru 2.000, list/sanitize/Clear tetap bekerja dan cepat", async () => {
  assert.equal(MAX_HISTORY, 2000);
  const sb = await sandbox();
  try {
    const file = join(sb.root, "browser", "history.json");
    let clock = NOW;
    await mkdir(join(sb.root, "browser"), { recursive: true });
    await writeFile(file, JSON.stringify(Array.from({ length: MAX_HISTORY }, (_, i) => ({ id: `s${i}`, url: `https://example.com/${i}?secret=1#x`, title: `Judul ${i}`, at: NOW + i }))));
    const store = createHistoryStore({ file, now: () => (clock += 1) });
    for (let i = MAX_HISTORY; i < MAX_HISTORY + 25; i += 1) await store.add(`https://example.com/${i}?secret=1#x`, `Judul ${i}`); // di atas batas: yang tertua terbuang
    await store.flush();
    const all = await store.list();
    assert.equal(all.length, MAX_HISTORY);
    assert.equal(all[0].url, `https://example.com/${MAX_HISTORY + 24}`);
    assert.equal((await store.list("judul 24")).length > 0, true);
    // muat ulang dari disk (sanitize 2.000 entri) + list: jauh di bawah 1 detik
    const fresh = createHistoryStore({ file, now: () => NOW });
    const started = performance.now();
    const reloaded = await fresh.list();
    const listed = await fresh.list("example");
    const elapsed = performance.now() - started;
    assert.equal(reloaded.length, MAX_HISTORY);
    assert.equal(listed.length, MAX_HISTORY);
    assert.ok(elapsed < 500, `muat+list 2.000 entri terlalu lambat: ${elapsed}ms`);
    assert.ok((await readFile(file, "utf8")).length < 1_000_000, "berkas riwayat tetap kecil");
    await fresh.clear();
    assert.deepEqual(await fresh.list(), []);
    assert.deepEqual(await createHistoryStore({ file }).list(), []);
  } finally {
    await sb.cleanup();
  }
});

test("store: impor disisipkan urut waktu, batas MAX_HISTORY, ganti impor lama, tidak menggabung kunjungan nyata, bertahan setelah muat ulang", async () => {
  const sb = await sandbox();
  try {
    const file = join(sb.root, "browser", "history.json");
    const store = createHistoryStore({ file, now: () => NOW });
    await store.add("https://real-new.example.com/", "Baru"); // at = NOW
    const imported = await store.importMany([
      { url: "https://old.example.com/a?x=1#y", title: "Lama", at: NOW - 3_600_000 },
      { url: "https://mid.example.com/", title: "Tengah", at: NOW - 60_000 },
      { url: "https://future.example.com/", title: "Masa depan", at: NOW + 9_999_999 }, // dijepit ke sekarang
      { url: "ftp://nope.example.com/", title: "x", at: NOW },
    ]);
    assert.equal(imported, 3);
    const urls = (await store.list()).map((e) => e.url);
    assert.deepEqual(urls.slice(-2), ["https://mid.example.com/", "https://old.example.com/a"], "urutan menurut waktu (terbaru dulu)");
    assert.ok(urls.includes("https://future.example.com/") && urls.includes("https://real-new.example.com/"));
    assert.ok((await store.list()).every((e) => e.at <= NOW));
    // kunjungan nyata ke URL yang sama dengan entri impor terakhir tidak menggabung ke entri impor
    await store.add("https://future.example.com/", "Nyata");
    await store.importMany([{ url: "https://second.example.com/", title: "Kedua", at: NOW - 5 }]); // ganti impor lama
    const after = (await store.list()).map((e) => e.url);
    assert.ok(!after.includes("https://old.example.com/a") && after.includes("https://second.example.com/") && after.includes("https://future.example.com/"));
    await store.flush();
    const reload = createHistoryStore({ file, now: () => NOW });
    assert.equal(await reload.hasImported(), true);
    assert.equal(await reload.removeImported(), 1);
    assert.ok((await reload.list()).every((e) => e.title !== "Kedua"));
    assert.ok((await reload.list()).some((e) => e.url === "https://future.example.com/"), "kunjungan nyata tetap");
    // batas
    const many = Array.from({ length: MAX_HISTORY }, (_, i) => ({ url: `https://m.example.com/${i}`, title: "m", at: NOW - (i + 1) * 1000 }));
    assert.equal(await reload.importMany(many) <= MAX_HISTORY, true);
    assert.ok((await reload.list()).length <= MAX_HISTORY);
  } finally {
    await sb.cleanup();
  }
});

test("entri tidak masuk works.db, log, atau audit: modul tidak mengimpor sqlite tulis/ log dan audit hanya jumlah", async () => {
  const source = await readFile(new URL("../src/browser-import/history.mjs", import.meta.url), "utf8");
  const code = source.replace(/^\s*\/\/.*$/gm, ""); // komentar boleh menyebut works.db
  assert.ok(!/works\.db|appendFile|console\./.test(code));
  assert.ok(!/log\([^)]*(url|title)/i.test(source));
  const main = await readFile(new URL("../src/main.mjs", import.meta.url), "utf8");
  assert.match(main, /for \(const name of \["commit", "cancel", "status", "remove", "profiles", "pickProfile"\]\) ipcMain\.handle\(`historyImport:\$\{name\}`/);
  const preload = await readFile(new URL("../src/preload.cjs", import.meta.url), "utf8");
  assert.match(preload, /historyImport: Object\.fromEntries\(\["commit", "cancel", "status", "remove", "profiles", "pickProfile"\]/);
  assert.doesNotMatch(main, /historyImport:pickProfile.*(dir|path)/i);
});
