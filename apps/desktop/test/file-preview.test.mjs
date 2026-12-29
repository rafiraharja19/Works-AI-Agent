// 34.18a: baca dan pantau berkas untuk tab file-preview. Backend diganti `authorize` palsu; keputusan aslinya diuji di
// services/agent/test_file_preview_access.py. Symlink berkas butuh hak khusus di Windows, jadi penggantian diuji dengan junction.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, relative, sep } from "node:path";
import test from "node:test";

import { MAX_FILE_BYTES, MAX_WATCHES, createFilePreview } from "../src/file-preview-ipc.mjs";
import { validatePath } from "../src/path-ipc.mjs";

const SECRET = "rahasia-TOKEN";
const win = process.platform === "win32";
const junction = (target, link) => symlinkSync(target, link, "junction");
const within = (root, path) => !relative(root, path).startsWith("..") && relative(root, path) !== path;

function fakeSender(url = "app://works/index.html") {
  const contents = Object.assign(new EventEmitter(), { sent: [], isDestroyed: () => false });
  contents.send = (...args) => contents.sent.push(args);
  contents.mainFrame = { url, parent: null };
  return contents;
}

function setup(extra = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fp-")));
  const dirs = Object.fromEntries(["allowed", "outside", "data"].map((name) => [name, join(base, name)]));
  for (const dir of Object.values(dirs)) mkdirSync(dir);
  for (const dir of [dirs.allowed, dirs.outside, dirs.data]) {
    writeFileSync(join(dir, "note.txt"), `isi ${basename(dir)}`);
    writeFileSync(join(dir, ".env"), SECRET);
  }
  const sender = fakeSender();
  const asked = [];
  const picks = [];
  const backend = async (path) => {
    asked.push(path);
    const name = basename(path).toLowerCase();
    return { inside: within(dirs.allowed, path), forbidden: name.startsWith(".env") || within(dirs.data, path), canonical: true };
  };
  const deps = {
    getMain: () => ({ webContents: sender }),
    isTrustedUrl: (url) => url.startsWith("app://works/"),
    authorize: backend,
    showOpenDialog: async () => {
      const next = picks.shift();
      return next ? { canceled: false, filePaths: [next] } : { canceled: true, filePaths: [] };
    },
    grantsFile: join(base, "grants.json"),
    protectedRoots: [],
    interval: 20,
    ...extra,
  };
  const preview = createFilePreview(deps);
  const event = { sender, senderFrame: sender.mainFrame };
  const read = (path, conversationId) => preview.read(event, path, conversationId);
  const pick = (path) => (picks.push(path), preview.pick(event));
  return { base, dirs, sender, asked, deps, backend, preview, event, read, pick, done: () => (preview.releaseAll(), rmSync(base, { recursive: true, force: true })) };
}

const waitFor = async (check) => {
  for (let i = 0; i < 100 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
};

test("file-preview: berkas di folder yang diizinkan terbaca; di luar ditolak", async () => {
  const t = setup();
  try {
    const result = await t.read(join(t.dirs.allowed, "note.txt"));
    assert.equal(result.ok, true);
    assert.equal(result.content, "isi allowed");
    assert.equal(result.binary, false);
    assert.equal(result.path, join(t.dirs.allowed, "note.txt"));
    assert.deepEqual(await t.read(join(t.dirs.outside, "note.txt")), { ok: false, code: "denied" });
  } finally {
    t.done();
  }
});

test("file-preview: `.env` di folder yang diizinkan dan data Works ditolak, juga bila dipilih lewat dialog", async () => {
  const t = setup();
  try {
    for (const path of [join(t.dirs.allowed, ".env"), join(t.dirs.data, "note.txt"), join(t.dirs.outside, ".env")]) {
      assert.deepEqual(await t.read(path), { ok: false, code: "forbidden" });
      assert.deepEqual(await t.pick(path), { ok: false, code: "forbidden" });
      assert.deepEqual(await t.read(path), { ok: false, code: "forbidden" });
    }
  } finally {
    t.done();
  }
});

test("file-preview: folder data di proses utama ditolak walau backend mengizinkan", async () => {
  const t = setup({ authorize: async () => ({ inside: true, forbidden: false, canonical: true }) });
  try {
    t.deps.protectedRoots.push(t.dirs.data);
    assert.deepEqual(await createFilePreview(t.deps).read(t.event, join(t.dirs.data, "note.txt")), { ok: false, code: "forbidden" });
  } finally {
    t.done();
  }
});

test("file-preview: UNC, perangkat, nama khusus, aliran data, relatif, dan NUL ditolak sebelum berkas disentuh", async () => {
  const t = setup();
  try {
    const bad = ["", "note.txt", "..\\note.txt", "\\\\server\\share\\a.txt", "//server/share/a.txt", "\\\\?\\C:\\a.txt", "\\\\.\\PhysicalDrive0", `${join(t.dirs.allowed, "note.txt")}\0`, "x".repeat(5000), 42, null];
    if (win) {
      bad.push("\\??\\C:\\a.txt", "C:note.txt", `${join(t.dirs.allowed, "note.txt")}::$DATA`, `${join(t.dirs.allowed, "note.txt")}:stream`, `${join(t.dirs.allowed, ".env")}::$DATA`);
      for (const name of ["CON", "nul", "NUL.txt", "aux .md", "com1", "LPT9.log", "COM¹", "CONIN$"]) bad.push(join(t.dirs.allowed, name), join(t.dirs.allowed, name, "a.txt"));
    }
    for (const path of bad) assert.deepEqual(await t.read(path), { ok: false, code: "invalid_path" }, String(path));
    assert.equal(t.asked.length, 0);
    if (win) assert.throws(() => validatePath(join(t.dirs.allowed, "NUL")), /nama khusus/);
  } finally {
    t.done();
  }
});

test("file-preview: folder dan berkas di atas 50 MB ditolak; tepat 50 MB boleh", async () => {
  const t = setup();
  try {
    assert.deepEqual(await t.read(t.dirs.allowed), { ok: false, code: "not_file" });
    mkdirSync(join(t.dirs.allowed, "sub"));
    assert.deepEqual(await t.read(join(t.dirs.allowed, "sub")), { ok: false, code: "not_file" });
    const big = join(t.dirs.allowed, "big.bin");
    writeFileSync(big, "");
    truncateSync(big, MAX_FILE_BYTES + 1);
    assert.deepEqual(await t.read(big), { ok: false, code: "too_large" });
    truncateSync(big, MAX_FILE_BYTES);
    assert.equal((await t.read(big)).ok, true);
  } finally {
    t.done();
  }
});

test("validatePath: berkas sah bernama mirip perangkat tetap bisa dibuka; nama perangkat utuh ditolak", { skip: process.platform !== "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "works-nama-"));
  try {
    for (const name of ["aux.txt", "con.md", "aux.ts"]) {
      writeFileSync(join(dir, name), "x");
      assert.equal(validatePath(join(dir, name), "file"), join(dir, name));
    }
    for (const name of ["CON", "nul", "aux ", "COM1.", "LPT9"]) assert.throws(() => validatePath(join(dir, name), "any"), /nama khusus/, name);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("file-preview: biner dikenali dari byte NUL di 8 KB pertama dan isinya tidak dikirim", async () => {
  const t = setup();
  try {
    const early = join(t.dirs.allowed, "early.dat");
    writeFileSync(early, Buffer.concat([Buffer.alloc(8191, 65), Buffer.from([0]), Buffer.from(SECRET)]));
    const binary = await t.read(early);
    assert.equal(binary.binary, true);
    assert.equal(binary.content, null);
    assert.ok(!JSON.stringify(binary).includes(SECRET));
    const late = join(t.dirs.allowed, "late.dat");
    writeFileSync(late, Buffer.concat([Buffer.alloc(8192, 65), Buffer.from([0])]));
    assert.equal((await t.read(late)).binary, false);
  } finally {
    t.done();
  }
});

test("file-preview: CSV sampai 5 MB membawa byte aslinya, dan UTF-16 dibaca sebagai teks", async () => {
  const t = setup();
  try {
    const write = (name, data) => {
      writeFileSync(join(t.dirs.allowed, name), data);
      return join(t.dirs.allowed, name);
    };
    const western = Buffer.from("Kaf\xe9;1\r\n", "latin1");
    assert.deepEqual((await t.read(write("a.csv", western))).bytes, western);
    for (const [name, data] of [
      ["le.csv", Buffer.from("\ufeffa,é", "utf16le")],
      ["be.csv", Buffer.from("\ufeffa,é", "utf16le").swap16()],
    ]) {
      const result = await t.read(write(name, data));
      assert.equal(result.binary, false);
      assert.equal(result.content, "a,é");
      assert.deepEqual(result.bytes, data);
    }
    assert.equal((await t.read(write("big.csv", Buffer.alloc(5 * 1024 * 1024 + 1, 65)))).bytes, undefined);
    assert.equal((await t.read(write("blob.csv", Buffer.from([65, 0, 66])))).bytes, undefined);
    assert.equal((await t.read(write("a.log", "x"))).bytes, undefined);
  } finally {
    t.done();
  }
});

test("file-preview: `..`, huruf besar-kecil, dan junction keluar folder", async () => {
  const t = setup();
  try {
    assert.deepEqual(await t.read(`${t.dirs.allowed}${sep}..${sep}outside${sep}note.txt`), { ok: false, code: "denied" });
    assert.deepEqual(await t.read(`${t.dirs.allowed}${sep}..${sep}data${sep}note.txt`), { ok: false, code: "forbidden" });
    junction(t.dirs.outside, join(t.dirs.allowed, "out"));
    assert.deepEqual(await t.read(join(t.dirs.allowed, "out", "note.txt")), { ok: false, code: "denied" });
    junction(t.dirs.data, join(t.dirs.allowed, "d"));
    assert.deepEqual(await t.read(join(t.dirs.allowed, "d", "note.txt")), { ok: false, code: "forbidden" });
    if (win) {
      const upper = await t.read(join(t.dirs.allowed, "NOTE.TXT"));
      assert.equal(upper.path, join(t.dirs.allowed, "note.txt"));
      assert.deepEqual(await t.read(join(t.dirs.allowed, ".ENV")), { ok: false, code: "forbidden" });
    }
  } finally {
    t.done();
  }
});

test("file-preview: tautan yang targetnya UNC ditolak (readlink palsu di atas junction nyata)", async () => {
  const t = setup();
  try {
    junction(t.dirs.outside, join(t.dirs.allowed, "net"));
    for (const target of ["\\\\server\\share", "\\\\?\\UNC\\server\\share", "\\??\\UNC\\server\\share", "//server/share"]) {
      const preview = createFilePreview({ ...t.deps, readLink: async () => target });
      assert.deepEqual(await preview.read(t.event, join(t.dirs.allowed, "net", "note.txt")), { ok: false, code: "invalid_path" }, target);
    }
    assert.equal(t.asked.length, 0);
  } finally {
    t.done();
  }
});

test("file-preview: tautan ke jalur jaringan ditolak sebelum diikuti", async (context) => {
  const t = setup();
  try {
    try {
      symlinkSync("\\\\127.0.0.1\\tidak-ada\\a.txt", join(t.dirs.allowed, "net.txt"), "file");
    } catch {
      return context.skip("symlink berkas ditolak mesin ini (butuh Developer Mode)");
    }
    assert.deepEqual(await t.read(join(t.dirs.allowed, "net.txt")), { ok: false, code: "invalid_path" });
    assert.equal(t.asked.length, 0);
  } finally {
    t.done();
  }
});

test("file-preview: izin dialog hanya untuk berkas itu, disimpan, dan tidak ikut bila jalurnya diganti", async () => {
  const t = setup();
  try {
    const inner = join(t.dirs.outside, "inner");
    mkdirSync(inner);
    writeFileSync(join(inner, "pilih.txt"), "pilihan");
    writeFileSync(join(inner, "tetangga.txt"), "tetangga");
    const chosen = join(inner, "pilih.txt");
    assert.deepEqual(await t.read(chosen), { ok: false, code: "denied" });
    assert.deepEqual(await t.pick(chosen), { ok: true, path: chosen });
    assert.equal((await t.read(chosen)).content, "pilihan");
    assert.deepEqual(await t.read(join(inner, "tetangga.txt")), { ok: false, code: "denied" });
    assert.equal((await createFilePreview(t.deps).read(t.event, chosen)).content, "pilihan", "bertahan setelah restart");
    assert.deepEqual(JSON.parse(readFileSync(t.deps.grantsFile, "utf8")), [chosen]);

    renameSync(inner, `${inner}-asli`);
    const other = join(t.dirs.outside, "lain");
    mkdirSync(other);
    writeFileSync(join(other, "pilih.txt"), SECRET);
    junction(other, inner);
    assert.deepEqual(await t.read(chosen), { ok: false, code: "denied" });
    rmSync(inner);
    junction(t.dirs.data, inner);
    writeFileSync(join(t.dirs.data, "pilih.txt"), SECRET);
    assert.deepEqual(await t.read(chosen), { ok: false, code: "forbidden" });
  } finally {
    t.done();
  }
});

test("file-preview: dialog dibatalkan tidak memberi izin; argumen UI tidak bisa mengisi izin", async () => {
  const t = setup();
  try {
    const target = join(t.dirs.outside, "note.txt");
    assert.deepEqual(await t.preview.pick(t.event, target), { ok: false, code: "canceled" });
    assert.deepEqual(await t.read(target), { ok: false, code: "denied" });
  } finally {
    t.done();
  }
});

test("file-preview: drive jaringan ditolak sebelum jalurnya disentuh", async () => {
  const t = setup({ onNetwork: async () => true });
  try {
    // berkas yang tidak ada: tanpa penolakan dini, jawabannya "not_found" sesudah lstat/realpath
    assert.deepEqual(await t.read(join(t.dirs.allowed, "tidak-ada.txt")), { ok: false, code: "invalid_path" });
    assert.deepEqual(t.asked, []);
  } finally {
    t.done();
  }
});

test("file-preview: backend diam atau jawaban tak lengkap berarti tolak", async () => {
  for (const authorize of [async () => Promise.reject(new Error("mati")), async () => null, async () => ({}), async () => ({ inside: true }), async () => ({ inside: true, forbidden: false, canonical: false })]) {
    const t = setup({ authorize });
    try {
      const result = await t.read(join(t.dirs.allowed, "note.txt"));
      assert.equal(result.ok, false);
      assert.ok(!("content" in result));
      assert.equal((await t.preview.watch(t.event, join(t.dirs.allowed, "note.txt"))).ok, false);
    } finally {
      t.done();
    }
  }
});

test("file-preview: berkas yang ditukar antara pemeriksaan dan pembacaan tidak terbaca", async () => {
  const swapFolder = (t) => {
    renameSync(join(t.dirs.allowed, "sub"), join(t.dirs.allowed, "sub-asli"));
    junction(t.dirs.data, join(t.dirs.allowed, "sub"));
  };
  const swapFile = (t) => {
    renameSync(join(t.dirs.allowed, "sub", "note.txt"), join(t.dirs.allowed, "sub", "lama.txt"));
    writeFileSync(join(t.dirs.allowed, "sub", "note.txt"), SECRET);
  };
  const prepare = (t) => {
    mkdirSync(join(t.dirs.allowed, "sub"));
    writeFileSync(join(t.dirs.allowed, "sub", "note.txt"), "awal");
    return join(t.dirs.allowed, "sub", "note.txt");
  };

  // saat backend ditanya
  const first = setup();
  try {
    const path = prepare(first);
    const preview = createFilePreview({ ...first.deps, authorize: async (real) => (swapFolder(first), first.backend(real)) });
    const result = await preview.read(first.event, path);
    assert.equal(result.ok, false);
    assert.ok(!JSON.stringify(result).includes("isi data"));
  } finally {
    first.done();
  }
  // tepat sebelum dibuka (folder diganti junction), dan tepat sesudah dibuka (berkas di jalur itu diganti)
  for (const [swap, after] of [[swapFolder, false], [swapFile, true]]) {
    const t = setup();
    try {
      const path = prepare(t);
      const preview = createFilePreview({
        ...t.deps,
        open: async (...args) => {
          if (!after) swap(t);
          const handle = await open(...args);
          if (after) swap(t);
          return handle;
        },
      });
      assert.deepEqual(await preview.read(t.event, path), { ok: false, code: "changed" });
    } finally {
      t.done();
    }
  }
});

test("file-preview: berkas hilang = not_found hanya bila boleh dilihat", async () => {
  const t = setup();
  try {
    assert.deepEqual(await t.read(join(t.dirs.allowed, "hilang.txt")), { ok: false, code: "not_found" });
    assert.deepEqual(await t.read(join(t.dirs.outside, "hilang.txt")), { ok: false, code: "denied" });
  } finally {
    t.done();
  }
});

test("file-preview: pengirim selain frame utama jendela utama ditolak", async () => {
  const t = setup();
  try {
    const popout = fakeSender();
    const browserTab = fakeSender("https://example.com/");
    const subframe = { sender: t.sender, senderFrame: { url: "app://works/index.html", parent: t.sender.mainFrame } };
    const navigated = { sender: browserTab, senderFrame: browserTab.mainFrame };
    for (const event of [{ sender: popout, senderFrame: popout.mainFrame }, navigated, subframe, { sender: t.sender, senderFrame: null }]) {
      for (const name of ["read", "watch", "unwatch", "pick"]) await assert.rejects(async () => t.preview[name](event, join(t.dirs.allowed, "note.txt")), /pengirim/, name);
    }
    t.sender.mainFrame.url = "https://example.com/";
    await assert.rejects(async () => t.read(join(t.dirs.allowed, "note.txt")), /pengirim/);
  } finally {
    t.done();
  }
});

test("file-preview: pemantau hanya untuk berkas yang boleh, memberi tanda perubahan, dan bisa dilepas", async () => {
  const t = setup();
  try {
    assert.deepEqual(await t.preview.watch(t.event, join(t.dirs.outside, "note.txt")), { ok: false, code: "denied" });
    assert.deepEqual(await t.preview.watch(t.event, join(t.dirs.allowed, ".env")), { ok: false, code: "forbidden" });
    assert.equal(t.preview.watchCount(), 0);
    const path = join(t.dirs.allowed, "note.txt");
    const { id } = await t.preview.watch(t.event, path);
    await new Promise((resolve) => setTimeout(resolve, 60));
    writeFileSync(path, "isi yang lebih panjang");
    await waitFor(() => t.sender.sent.length);
    assert.deepEqual(t.sender.sent[0], ["file:changed", id]);
    t.preview.unwatch(t.event, id);
    assert.equal(t.preview.watchCount(), 0);
  } finally {
    t.done();
  }
});

test("file-preview: jumlah pemantau dibatasi dan dilepas saat jendela tutup atau dimuat ulang", async () => {
  const t = setup();
  try {
    const path = join(t.dirs.allowed, "note.txt");
    const results = await Promise.all(Array.from({ length: MAX_WATCHES + 3 }, () => t.preview.watch(t.event, path)));
    assert.equal(results.filter((r) => r.ok).length, MAX_WATCHES);
    assert.equal(results.at(-1).code, "limit");
    t.sender.emit("did-start-navigation", { isMainFrame: true, isSameDocument: true });
    assert.equal(t.preview.watchCount(), MAX_WATCHES, "pindah hash tidak melepas");
    t.sender.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
    assert.equal(t.preview.watchCount(), 0);
    await t.preview.watch(t.event, path);
    t.sender.emit("destroyed");
    assert.equal(t.preview.watchCount(), 0);
  } finally {
    t.done();
  }
});

test("file-preview: preload dan main.mjs sinkron, dan izin tidak punya jalur masuk dari UI", () => {
  const source = (name) => readFileSync(join(import.meta.dirname, "..", "src", name), "utf8");
  const preload = source("preload.cjs");
  const main = source("main.mjs");
  for (const channel of ["file:read", "file:watch", "file:unwatch", "file:pick"]) {
    assert.ok(preload.includes(`"${channel}"`), channel);
  }
  assert.match(main, /for \(const name of \["read", "watch", "unwatch", "pick", "revoke"\]\) ipcMain\.handle\(`file:\$\{name\}`/);
  assert.match(preload, /pick: \(\) => ipcRenderer\.invoke\("file:pick"\)/);
});
