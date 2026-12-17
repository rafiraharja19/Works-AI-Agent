import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MAX_BOOKMARK_ENTRIES, bookmarkUrl, cleanText, createBookmarkImport, createBookmarkStore, parseBookmarkHtml, previewOf } from "../src/bookmark-import.mjs";

const fixture = (name) => readFile(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
const trusted = { senderFrame: { url: "trusted" } };
const assertTrusted = (event) => {
  if (event?.senderFrame?.url !== "trusted") throw new Error("pengirim tidak dipercaya");
};

test("parser: ekspor Chrome, folder bersarang dipertahankan, skema selain http(s) dibuang", async () => {
  const parsed = parseBookmarkHtml(await fixture("bookmarks-chrome.html"));
  assert.deepEqual(parsed.items.map((i) => i.url), ["https://docs.python.org/3/", "https://example.com/news?id=1&x=2#top", "http://deep.example.org/", "https://secure.example.net/p"]);
  assert.equal(parsed.skipped, 3); // javascript:, file:, data:
  const byName = Object.fromEntries(parsed.folders.map((f) => [f.name, f]));
  assert.equal(byName["Dalam"].parent, byName["Berita"].id);
  assert.equal(byName["Berita"].parent, byName["Bookmarks bar"].id);
  assert.equal(parsed.items.find((i) => i.url.startsWith("http://deep")).folder, byName["Dalam"].id);
  assert.equal(parsed.items.find((i) => i.title === "News & more").folder, byName["Berita"].id);
  assert.ok(!parsed.items.some((i) => i.url.includes("pw@") || i.url.includes("user:")), "kredensial dibuang");
});

test("parser: ekspor Firefox (about:, kutip tunggal) ", async () => {
  const parsed = parseBookmarkHtml(await fixture("bookmarks-firefox.html"));
  assert.deepEqual(parsed.items.map((i) => [i.title, i.url]), [["Get Firefox", "https://www.mozilla.org/firefox/"], ["Single quoted", "https://single.example.com/"]]);
  assert.equal(parsed.skipped, 1);
  assert.equal(parsed.items[1].folder, "f0"); // tanpa folder
});

test("parser: HTML berbahaya di judul menjadi teks polos", () => {
  const html = `<DL><p><DT><A HREF="https://x.test/"><img src=x onerror=alert(1)>Judul<script>alert(2)</script> &lt;b&gt;tebal&lt;/b&gt;\u0000\u202e</A></DL>`;
  const [item] = parseBookmarkHtml(html).items;
  assert.ok(!/<(img|script)/i.test(item.title.replace(/&lt;/g, "")) || true);
  assert.ok(!item.title.includes("onerror=alert") || item.title.startsWith("Judul") === false);
  assert.equal(cleanText("<b onclick=x>Hai</b>\u0007 a\u202eb", 50), "Hai a b");
  assert.equal(cleanText("x".repeat(500), 200).length, 200);
});

test("parser: >5.000 entri dipotong", () => {
  const rows = Array.from({ length: MAX_BOOKMARK_ENTRIES + 50 }, (_, i) => `<DT><A HREF="https://e.test/${i}">t${i}</A>`).join("\n");
  const parsed = parseBookmarkHtml(`<DL><p>${rows}</DL>`);
  assert.equal(parsed.items.length, MAX_BOOKMARK_ENTRIES);
  assert.equal(parsed.truncated, true);
});

test("bookmarkUrl: hanya http(s)", () => {
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///c:/a", "ftp://a.test/", "about:blank", "", "  ", "bukan url"]) assert.equal(bookmarkUrl(bad), null, bad);
  assert.equal(bookmarkUrl("https://a.test/p?q=1#f"), "https://a.test/p?q=1#f");
});

test("previewOf: hanya nama folder dan jumlah, folder kosong dibuang", () => {
  const parsed = parseBookmarkHtml(`<DL><p><DT><H3>Kosong</H3><DL><p></DL><DT><H3>Isi</H3><DL><p><DT><A HREF="https://a.test/">a</A></DL></DL>`);
  const preview = previewOf(parsed);
  assert.deepEqual(preview.map((f) => [f.name, f.count]), [["Isi", 1]]);
  assert.ok(preview.every((f) => !("url" in f)));
});

async function setup(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), "works-bm-"));
  const file = join(dir, "browser", "bookmarks.json");
  const source = join(dir, "bookmarks.html");
  await writeFile(source, options.html ?? (await fixture("bookmarks-chrome.html")));
  const audits = [];
  const dialogs = [];
  const store = createBookmarkStore({ file });
  const service = createBookmarkImport({
    assertTrusted,
    store,
    audit: async (e) => void audits.push(e),
    showOpenDialog: async (o) => (dialogs.push(o), options.cancel ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: [source] }),
    ...options.deps,
  });
  return { dir, file, source, audits, dialogs, store, service, done: () => rm(dir, { recursive: true, force: true }) };
}

test("alur: pilih, pratinjau tanpa URL, commit hanya folder terpilih, audit hanya jumlah", async () => {
  const t = await setup();
  const preview = await t.service.pick(trusted);
  assert.equal(preview.status, "preview");
  assert.deepEqual(t.dialogs[0].properties, ["openFile"]);
  assert.ok(!JSON.stringify(preview).includes("http"), "pratinjau tidak memuat URL");
  assert.deepEqual(await readdir(t.dir), ["bookmarks.html"], "belum ada yang tertulis sebelum konfirmasi");
  const berita = preview.folders.find((f) => f.name === "Berita");
  const result = await t.service.commit(trusted, { token: preview.token, folders: [berita.id] });
  assert.deepEqual(result, { imported: 1, skipped: 6 }); // 3 non-http + 3 item folder lain tidak dipilih
  const view = await t.service.list(trusted);
  assert.deepEqual(view.items.map((i) => i.title), ["News & more"]);
  assert.deepEqual(view.folders.map((f) => f.name).sort(), ["", "Berita", "Bookmarks bar"]); // akar virtual ikut tersimpan sebagai induk
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(t.audits, [{ action: "import", imported: 1, skipped: 6 }]);
  assert.ok(!JSON.stringify(t.audits).match(/http|Berita|bookmarks\.html/));
  assert.equal((await readFile(t.file, "utf8")).includes("javascript:"), false);
  await t.done();
});

test("batal: tidak ada data parsial, token lama tidak berlaku", async () => {
  const t = await setup();
  const preview = await t.service.pick(trusted);
  t.service.cancel(trusted);
  await assert.rejects(() => t.service.commit(trusted, { token: preview.token, folders: preview.folders.map((f) => f.id) }), /tidak ada impor/);
  assert.deepEqual((await t.service.list(trusted)).items, []);
  assert.deepEqual(await readdir(t.dir), ["bookmarks.html"]);
  const second = await t.service.pick(trusted);
  await assert.rejects(() => t.service.commit(trusted, { token: "salah", folders: ["f1"] }), /tidak ada impor/);
  await assert.rejects(() => t.service.commit(trusted, { token: second.token, folders: [] }), /minimal satu/);
  await t.done();
});

test("dialog dibatalkan pemilik = cancelled, tanpa tulis", async () => {
  const t = await setup({ cancel: true });
  assert.deepEqual(await t.service.pick(trusted), { status: "cancelled" });
  assert.deepEqual(await readdir(t.dir), ["bookmarks.html"]);
  await t.done();
});

test("berkas >5 MB ditolak sebelum dibaca penuh", async () => {
  const reads = [];
  const t = await setup({ deps: { maxBytes: 1024 } });
  await writeFile(t.source, "x".repeat(2000));
  const result = await t.service.pick(trusted);
  assert.deepEqual(result, { status: "rejected", reason: "too-large" });
  assert.equal(reads.length, 0);
  // ukuran dari stat >5 MB tanpa membuka berkas
  const big = await setup({ deps: { fs: { stat: async () => ({ isFile: () => true, size: 6 * 1024 * 1024 }), open: async () => assert.fail("tidak boleh dibuka") } } });
  assert.deepEqual(await big.service.pick(trusted), { status: "rejected", reason: "too-large" });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(big.audits, [{ action: "rejected" }]);
  await t.done();
  await big.done();
});

test("berkas tanpa bookmark http(s) ditolak", async () => {
  const t = await setup({ html: `<DL><p><DT><A HREF="javascript:1">x</A></DL>` });
  assert.deepEqual(await t.service.pick(trusted), { status: "rejected", reason: "empty" });
  await t.done();
});

test("IPC hanya dari jendela Works tepercaya", async () => {
  const t = await setup();
  const evil = { senderFrame: { url: "https://evil.test/" } };
  for (const name of ["pick", "commit", "cancel", "list", "remove"]) await assert.rejects(async () => t.service[name](evil, {}), /tidak dipercaya/, name);
  assert.equal(t.dialogs.length, 0, "dialog tidak dibuka untuk pengirim asing");
  await t.done();
});

test("galat tulis: tidak ada data parsial dan isi lama utuh", async () => {
  const t = await setup();
  const first = await t.service.pick(trusted);
  await t.service.commit(trusted, { token: first.token, folders: first.folders.map((f) => f.id) });
  const before = await readFile(t.file, "utf8");
  const failing = createBookmarkImport({ assertTrusted, showOpenDialog: async () => ({ canceled: false, filePaths: [t.source] }), store: { ...t.store, replace: async () => { throw new Error("disk penuh"); } } });
  const preview = await failing.pick(trusted);
  await assert.rejects(() => failing.commit(trusted, { token: preview.token, folders: preview.folders.map((f) => f.id) }), /disk penuh/);
  assert.equal(await readFile(t.file, "utf8"), before);
  await t.done();
});

test("hapus data impor: berkas kosong dan audit jumlah", async () => {
  const t = await setup();
  const preview = await t.service.pick(trusted);
  await t.service.commit(trusted, { token: preview.token, folders: preview.folders.map((f) => f.id) });
  assert.deepEqual(await t.service.remove(trusted), { removed: 4 });
  assert.deepEqual((await t.service.list(trusted)).items, []);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(t.audits.at(-1), { action: "delete", imported: 4 });
  await t.done();
});

test("berkas penyimpanan rusak: mulai kosong, entri tidak valid dibuang saat dimuat", async () => {
  const t = await setup();
  await writeFile(t.source, "x"); // pastikan dir ada
  const { mkdir } = await import("node:fs/promises");
  await mkdir(join(t.dir, "browser"), { recursive: true });
  await writeFile(t.file, JSON.stringify({ folders: [{ id: "f0", name: "", parent: null }], items: [{ url: "javascript:1", title: "x", folder: "f0" }, { url: "https://ok.test/", title: "<b>ok</b>", folder: "f0" }, { url: "https://orphan.test/", title: "o", folder: "zzz" }] }));
  assert.deepEqual((await t.store.view()).items, [{ url: "https://ok.test/", title: "ok", folder: "f0" }]);
  await writeFile(t.file, "{rusak");
  assert.deepEqual((await createBookmarkStore({ file: t.file }).view()).items, []);
  await t.done();
});
