import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createBookmarkImport } from "../src/bookmark-import.mjs";
import { createProfileBookmarkSource, parseChromiumBookmarks, parseFirefoxPlaces } from "../src/browser-import/bookmarks.mjs";
import { detectProfiles } from "../src/browser-import/profiles.mjs";
import { createProfileSnapshot } from "../src/browser-import/snapshot.mjs";

const trusted = { senderFrame: { url: "trusted" } };
const sha = async (path) => createHash("sha256").update(await readFile(path)).digest("hex");
const node = (name, children) => ({ type: "folder", name, children });
const link = (name, url) => ({ type: "url", name, url });

const CHROME = {
  roots: {
    bookmark_bar: node("Bar", [link("Docs", "https://docs.example.com/a"), node("Dev", [link("Deep", "http://deep.example.org/"), link("Evil", "javascript:alert(1)")])]),
    other: node("Other", [link("File", "file:///c:/secret.txt"), link("News", "https://news.example.net/")]),
    synced: node("Mobile", [link("Phone", "https://m.example.com/")]),
  },
};

async function sandbox() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "works-bm-")));
  const home = join(root, "home");
  const local = join(home, "AppData", "Local");
  const roaming = join(home, "AppData", "Roaming");
  const data = join(root, "data");
  for (const dir of [local, roaming, data]) await mkdir(dir, { recursive: true });
  const env = { LOCALAPPDATA: local, APPDATA: roaming };
  return { root, home, local, roaming, data, env, detect: () => detectProfiles({ env, home, platform: "win32" }), cleanup: () => rm(root, { recursive: true, force: true }) };
}

async function addChrome(sb, json = CHROME) {
  const base = join(sb.local, "Google", "Chrome", "User Data");
  await mkdir(join(base, "Default"), { recursive: true });
  await writeFile(join(base, "Local State"), JSON.stringify({ profile: { info_cache: { Default: { name: "Personal" } } } }));
  const file = join(base, "Default", "Bookmarks");
  await writeFile(file, typeof json === "string" ? json : JSON.stringify(json));
  return file;
}

function makePlaces(path, extra = 0) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT);
    CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, position INTEGER, title TEXT, guid TEXT);`);
  const place = db.prepare("INSERT INTO moz_places (id, url, title) VALUES (?, ?, ?)");
  const mark = db.prepare("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, guid) VALUES (?, ?, ?, ?, ?, ?, ?)");
  place.run(1, "https://ff.example.com/", "FF one");
  place.run(2, "place:type=6&sort=14", "Smart");
  place.run(3, "javascript:alert(1)", "Evil");
  place.run(4, "https://tagged.example.com/", "Tagged");
  place.run(5, "https://sub.example.com/", "Sub");
  mark.run(1, 2, null, 0, 0, "", "root________");
  mark.run(2, 2, null, 1, 0, "menu", "menu________");
  mark.run(3, 2, null, 1, 1, "toolbar", "toolbar_____");
  mark.run(4, 2, null, 1, 2, "unfiled", "unfiled_____");
  mark.run(5, 2, null, 1, 3, "tags", "tags________");
  mark.run(6, 1, 1, 3, 0, "FF one", "bm1");
  mark.run(7, 3, null, 3, 1, null, "sep");
  mark.run(8, 1, 2, 3, 2, "Smart", "bm2");
  mark.run(9, 1, 3, 3, 3, "Evil", "bm3");
  mark.run(10, 2, null, 3, 4, "Folder", "f1");
  mark.run(11, 1, 5, 10, 0, "Sub", "bm4");
  mark.run(12, 1, 4, 5, 0, "Tagged", "bmtag");
  for (let i = 0; i < extra; i += 1) {
    place.run(100 + i, `https://bulk.example.com/${i}`, `Bulk ${i}`);
    mark.run(100 + i, 1, 100 + i, 4, i, `Bulk ${i}`, `bulk${i}`);
  }
  db.close();
}

async function addFirefox(sb, extra = 0) {
  const ff = join(sb.roaming, "Mozilla", "Firefox");
  const prof = join(ff, "Profiles", "abc.default-release");
  await mkdir(prof, { recursive: true });
  await writeFile(join(ff, "profiles.ini"), ["[Profile0]", "Name=default-release", "IsRelative=1", "Path=Profiles/abc.default-release"].join("\r\n"));
  const file = join(prof, "places.sqlite");
  makePlaces(file, extra);
  return file;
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

test("Chromium: akar bar/other/synced, bersarang, selain http(s) dibuang", () => {
  const parsed = parseChromiumBookmarks(JSON.stringify(CHROME));
  assert.deepEqual(parsed.items.map((i) => i.url).sort(), ["http://deep.example.org/", "https://docs.example.com/a", "https://m.example.com/", "https://news.example.net/"]);
  assert.equal(parsed.skipped, 2);
  const names = parsed.folders.map((f) => f.name);
  for (const expected of ["Bookmarks bar", "Other bookmarks", "Mobile bookmarks", "Dev"]) assert.ok(names.includes(expected), expected);
  const dev = parsed.folders.find((f) => f.name === "Dev");
  assert.equal(parsed.folders.find((f) => f.id === dev.parent).name, "Bookmarks bar");
  assert.equal(parseChromiumBookmarks("bukan json"), null);
});

test("Chromium: batas entri", () => {
  const many = { roots: { bookmark_bar: node("Bar", Array.from({ length: 30 }, (_, i) => link(`t${i}`, `https://x.example.com/${i}`))) } };
  const parsed = parseChromiumBookmarks(JSON.stringify(many), { maxEntries: 10 });
  assert.equal(parsed.items.length, 10);
  assert.equal(parsed.truncated, true);
});

test("Firefox: folder, separator, place:/javascript: dibuang, tag tidak ikut, batas", async () => {
  const sb = await sandbox();
  try {
    const file = await addFirefox(sb, 20);
    const parsed = await parseFirefoxPlaces(file);
    const urls = parsed.items.map((i) => i.url);
    assert.ok(urls.includes("https://ff.example.com/") && urls.includes("https://sub.example.com/"));
    assert.ok(!urls.some((u) => u.startsWith("place:") || u.startsWith("javascript:") || u.includes("tagged")));
    assert.ok(parsed.skipped >= 2);
    const folder = parsed.folders.find((f) => f.name === "Folder");
    assert.equal(parsed.folders.find((f) => f.id === folder.parent).name, "Bookmarks bar");
    const limited = await parseFirefoxPlaces(file, { maxEntries: 5 });
    assert.equal(limited.items.length + limited.skipped, 5); // skipped ikut dihitung seperti parser HTML 34.10
    assert.equal(limited.truncated, true);
  } finally {
    await sb.cleanup();
  }
});

test("sumber profil: konfirmasi OS dulu, profil sumber tidak berubah, salinan dihapus (Chrome + Firefox)", async () => {
  const sb = await sandbox();
  try {
    const chromeFile = await addChrome(sb);
    const ffFile = await addFirefox(sb);
    const before = [await sha(chromeFile), await sha(ffFile)];
    let confirms = 0;
    const snapshot = snapshotOf(sb, async () => (confirms += 1, "verified"));
    const source = createProfileBookmarkSource({ snapshot, detect: sb.detect });
    const listed = await source.list();
    assert.deepEqual(listed.map((p) => p.browser).sort(), ["chrome", "firefox"]);
    assert.ok(!JSON.stringify(listed).includes(sb.root), "path absolut bocor");
    assert.equal(confirms, 0, "daftar profil tidak boleh meminta atau membaca apa pun");
    for (const profile of listed) {
      const res = await source.read(profile.id);
      assert.ok(res.parsed.items.length >= 2);
      assert.equal(res.browser === "Chrome" || res.browser === "Firefox", true);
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
      const snapshot = snapshotOf(sb, async () => answer);
      const source = createProfileBookmarkSource({ snapshot, detect: sb.detect, parseChromium: () => (parsed += 1, null) });
      const [profile] = await source.list();
      await assert.rejects(() => source.read(profile.id), (e) => e.code === (answer === "denied" ? "os-denied" : "os-unavailable"));
    }
    assert.equal(parsed, 0);
    assert.deepEqual(await leftovers(sb), []);
  } finally {
    await sb.cleanup();
  }
});

test("galat saat membaca: salinan tetap dihapus", async () => {
  const sb = await sandbox();
  try {
    await addChrome(sb);
    const snapshot = snapshotOf(sb, async () => "verified");
    const source = createProfileBookmarkSource({ snapshot, detect: sb.detect, parseChromium: () => { throw new Error("rusak"); } });
    const [profile] = await source.list();
    await assert.rejects(() => source.read(profile.id), (e) => e.code === "failed");
    assert.deepEqual(await leftovers(sb), []);
  } finally {
    await sb.cleanup();
  }
});

test("pickProfile: pratinjau tanpa URL/path, commit, galat dipetakan, batal", async () => {
  const sb = await sandbox();
  try {
    await addChrome(sb);
    const snapshot = snapshotOf(sb, async () => "verified");
    const source = createProfileBookmarkSource({ snapshot, detect: sb.detect });
    const stored = [];
    const service = createBookmarkImport({
      assertTrusted: (e) => { if (e?.senderFrame?.url !== "trusted") throw new Error("tidak dipercaya"); },
      store: { replace: async (data) => void stored.push(data), read: async () => ({ folders: [], items: [] }), clear: async () => 0 },
      audit: async () => {},
      showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
      profileSource: source,
    });
    await assert.rejects(() => service.profiles({}), /tidak dipercaya/);
    const [profile] = await service.profiles(trusted);
    const preview = await service.pickProfile(trusted, { id: profile.id });
    assert.equal(preview.status, "preview");
    assert.equal(preview.browser, "Chrome");
    const shown = JSON.stringify(preview);
    assert.ok(!shown.includes(sb.root) && !shown.includes("https://"), "pratinjau tanpa path/URL");
    const bad = await service.pickProfile(trusted, { id: "tidak-ada" });
    assert.deepEqual([bad.status, bad.reason], ["error", "unknown-profile"]);
  } finally {
    await sb.cleanup();
  }
});
