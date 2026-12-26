// 34.19c: simpan aman .docx/.xlsx/.csv. Tiap ancaman §7 (docs/design/rencana-office-asli-edit.md) punya tes di sini.
// Backend diganti palsu; keputusan aslinya diuji di services/agent/test_file_save.py. Berkas "terkunci" dikunci sungguhan lewat PowerShell.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import test from "node:test";
import { crc32 } from "node:zlib";

import { createFilePreview } from "../src/file-preview-ipc.mjs";
import { unsavedDialogOptions } from "../src/lifecycle.mjs";

const win = process.platform === "win32";
const sha = (data) => createHash("sha256").update(data).digest("hex");

/** Zip "stored" minimal: cukup untuk pemeriksaan isi Office. */
function zip(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const rawName = Buffer.from(name);
    const data = Buffer.from(text);
    const head = Buffer.alloc(30);
    head.write("PK\x03\x04", 0, "latin1");
    head.writeUInt32LE(crc32(data), 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(rawName.length, 26);
    const item = Buffer.alloc(46);
    item.write("PK\x01\x02", 0, "latin1");
    item.writeUInt32LE(crc32(data), 16);
    item.writeUInt32LE(data.length, 20);
    item.writeUInt32LE(data.length, 24);
    item.writeUInt16LE(rawName.length, 28);
    item.writeUInt32LE(offset, 42);
    locals.push(head, rawName, data);
    central.push(item, rawName);
    offset += 30 + rawName.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const docx = (text, ...more) => zip([["[Content_Types].xml", "<Types/>"], ["word/document.xml", text], ...more]);
const xlsx = (text, ...more) => zip([["[Content_Types].xml", "<Types/>"], ["xl/workbook.xml", text], ...more]);
const CONTENT = { "a.docx": [docx("lama"), docx("baru")], "a.xlsx": [xlsx("lama"), xlsx("baru")], "a.csv": [Buffer.from("a;b\r\n001;2\r\n"), Buffer.from("a;b\r\n002;2\r\n")] };
const [OLD, NEW] = CONTENT["a.docx"];

function fakeSender(url = "app://works/index.html") {
  const contents = Object.assign(new EventEmitter(), { sent: [], isDestroyed: () => false });
  contents.send = (...args) => contents.sent.push(args);
  contents.mainFrame = { url, parent: null };
  return contents;
}

function setup(extra = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fs-")));
  const dirs = Object.fromEntries(["rw", "ro", "outside", "data"].map((name) => [name, join(base, name)]));
  for (const dir of Object.values(dirs)) mkdirSync(dir);
  for (const dir of [dirs.rw, dirs.ro, dirs.outside, dirs.data]) for (const [name, [old]] of Object.entries(CONTENT)) writeFileSync(join(dir, name), old);
  const within = (root, path) => !relative(root, path).startsWith("..");
  const state = { folders: { [dirs.rw]: "readwrite", [dirs.ro]: "read" }, picks: [], saves: [], confirms: [], confirm: true, log: [], backups: new Map(), backup: null };
  const decide = async (path, _conversationId, access = "read") => {
    const inside = Object.entries(state.folders).some(([root, level]) => within(root, path) && (access === "read" || level === "readwrite"));
    return { inside, forbidden: basename(path).startsWith(".env") || within(dirs.data, path), canonical: true };
  };
  const sender = fakeSender();
  const deps = {
    getMain: () => ({ webContents: sender }),
    isTrustedUrl: (url) => url.startsWith("app://works/"),
    authorize: decide,
    showOpenDialog: async () => {
      const next = state.picks.shift();
      return next ? { canceled: false, filePaths: [next] } : { canceled: true, filePaths: [] };
    },
    grantsFile: join(base, "grants.json"),
    interval: 20,
    authorizeWrite: (path, conversationId) => decide(path, conversationId, "readwrite"),
    confirmEdit: async (path) => (state.confirms.push(path), state.confirm),
    showSaveDialog: async (options) => {
      state.saveOptions = options;
      const next = state.saves.shift();
      return next ? { canceled: false, filePath: next } : { canceled: true };
    },
    backup: async (path) => {
      state.log.push(`backup:${basename(path)}`);
      if (state.backup) return state.backup(path);
      const data = readFileSync(path);
      const id = state.backups.size + 1;
      state.backups.set(id, { path, data });
      return { ok: true, id, hash: sha(data) };
    },
    versions: async (path) => [...state.backups].filter(([, item]) => item.path === path).map(([id, item]) => ({ id, size: item.data.length, created_at: "2026-12-25T00:00:00+00:00" })).reverse(),
    versionContent: async (path, id) => (state.backups.get(id)?.path === path ? state.backups.get(id).data : null),
    ...extra,
  };
  const preview = createFilePreview(deps);
  const event = { sender, senderFrame: sender.mainFrame };
  const api = Object.fromEntries(["edit", "save", "saveCopy", "versions", "restore", "read", "pick", "revoke"].map((name) => [name, (...args) => preview[name](event, ...args)]));
  const pick = (path) => (state.picks.push(path), preview.pick(event));
  /** Buka untuk disunting; gagal = tes gagal. */
  const editing = async (path) => {
    const opened = await api.edit(path);
    assert.equal(opened.ok, true, `edit ${path}: ${opened.code}`);
    return opened;
  };
  return { base, dirs, state, deps, preview, event, sender, ...api, pick, editing, done: () => (preview.releaseAll(), rmSync(base, { recursive: true, force: true })) };
}

async function using(extra, body) {
  const t = setup(extra);
  try {
    await body(t);
  } finally {
    t.done();
  }
}

/** Isi asli utuh dan tidak ada berkas sementara yang tertinggal. */
function intact(t, path, expected = OLD) {
  assert.deepEqual(readFileSync(path), expected);
  assert.deepEqual(readdirSync(join(path, "..")).filter((name) => name.endsWith(".tmp")), []);
}

test("file-save: docx, xlsx, dan csv tersimpan; cadangan versi lama dibuat lebih dulu", () =>
  using({}, async (t) => {
    for (const [name, [old, next]] of Object.entries(CONTENT)) {
      const path = join(t.dirs.rw, name);
      const opened = await t.editing(path);
      assert.equal(opened.hash, sha(old));
      assert.deepEqual(Buffer.from(opened.data), old);
      const saved = await t.save(opened.id, new Uint8Array(next), opened.hash);
      assert.deepEqual(saved, { ok: true, hash: sha(next) });
      intact(t, path, next);
    }
    assert.deepEqual(t.state.log, ["backup:a.docx", "backup:a.xlsx", "backup:a.csv"]);
    assert.deepEqual(t.state.backups.get(1).data, OLD);
    assert.deepEqual(t.state.confirms, [], "folder baca-tulis tidak perlu dialog");
  }));

test("file-save: byte yang sama dengan disk tidak ditulis ulang", () =>
  using({}, async (t) => {
    const opened = await t.editing(join(t.dirs.rw, "a.docx"));
    assert.deepEqual(await t.save(opened.id, OLD, opened.hash), { ok: true, hash: sha(OLD), unchanged: true });
    assert.deepEqual(t.state.log, []);
  }));

test("file-save: izin baca tidak cukup untuk menulis; dialog Windows diminta saat Edit", () =>
  using({}, async (t) => {
    const readOnly = join(t.dirs.ro, "a.docx");
    const picked = join(t.dirs.outside, "a.docx");
    assert.equal((await t.pick(picked)).ok, true);
    assert.equal((await t.read(picked)).ok, true);
    t.state.confirm = false;
    for (const path of [readOnly, picked]) assert.deepEqual(await t.edit(path), { ok: false, code: "canceled" }, path);
    assert.equal(t.state.confirms.length, 1, "sesudah Cancel ada jeda, tidak ada dialog beruntun");
    assert.deepEqual(t.state.log, []);
    intact(t, picked);
  }));

test("file-save: dialog disetujui memberi izin tulis hanya untuk berkas itu", () =>
  using({}, async (t) => {
    const picked = join(t.dirs.outside, "a.docx");
    await t.pick(picked);
    const opened = await t.editing(picked);
    assert.deepEqual(t.state.confirms, [picked]);
    assert.equal((await t.save(opened.id, NEW, opened.hash)).ok, true);
    intact(t, picked, NEW);
  }));

test("file-save: berkas di luar izin tidak bisa disunting, dan jalur bebas bukan id izin", () =>
  using({}, async (t) => {
    const outside = join(t.dirs.outside, "a.docx");
    assert.deepEqual(await t.edit(outside), { ok: false, code: "denied" });
    assert.deepEqual(await t.edit(join(t.dirs.data, "a.docx")), { ok: false, code: "forbidden" });
    for (const id of [outside, "", "x", null, 7]) assert.deepEqual(await t.save(id, NEW, sha(OLD)), { ok: false, code: "denied" }, String(id));
    assert.deepEqual(await t.versions(outside), { ok: false, code: "denied" });
    assert.deepEqual(t.state.confirms, []);
    intact(t, outside);
  }));

test("file-save: UNC, jalur perangkat, `..` keluar folder, dan aliran data ditolak", () =>
  using({}, async (t) => {
    for (const path of ["\\\\server\\share\\a.docx", "\\\\?\\C:\\a.docx", `${join(t.dirs.rw, "a.docx")}::$DATA`, "a.docx"]) {
      assert.deepEqual(await t.edit(path), { ok: false, code: "invalid_path" }, path);
    }
    assert.deepEqual(await t.edit(join(t.dirs.rw, "..", "outside", "a.docx")), { ok: false, code: "denied" });
  }));

test("file-save: ekstensi selain .docx, .xlsx, .csv ditolak", () =>
  using({}, async (t) => {
    for (const [name, code] of [["a.docm", "read_only"], ["a.xlsm", "read_only"], ["a.pptx", "unsupported"], ["a.txt", "unsupported"], ["a.exe", "unsupported"]]) {
      writeFileSync(join(t.dirs.rw, name), OLD);
      assert.deepEqual(await t.edit(join(t.dirs.rw, name)), { ok: false, code }, name);
    }
  }));

test("file-save: isi harus cocok dengan ekstensi; berkas asli tetap utuh", () =>
  using({}, async (t) => {
    const word = await t.editing(join(t.dirs.rw, "a.docx"));
    for (const data of [Buffer.from("teks biasa"), CONTENT["a.xlsx"][0], Buffer.from("MZ\x90\x00"), "bukan byte", null]) {
      assert.deepEqual(await t.save(word.id, data, word.hash), { ok: false, code: "mismatch" });
    }
    const table = await t.editing(join(t.dirs.rw, "a.csv"));
    for (const data of [OLD, Buffer.from("%PDF-1.7"), Buffer.from("MZ\x90\x00"), Buffer.from("a\0b")]) {
      assert.deepEqual(await t.save(table.id, data, table.hash), { ok: false, code: "mismatch" });
    }
    const utf16 = Buffer.from("\ufeffa\tb\r\n", "utf16le");
    assert.equal((await t.save(table.id, utf16, table.hash)).ok, true, "CSV UTF-16 ber-BOM sah");
    intact(t, join(t.dirs.rw, "a.docx"));
  }));

test("file-save: berkas bertanda tangan atau bermakro ditolak, juga sebagai isi baru", () =>
  using({}, async (t) => {
    const signed = docx("x", ["_xmlsignatures/origin.sigs", ""]);
    const macro = docx("x", ["word/vbaProject.bin", "x"]);
    for (const [name, data] of [["signed.docx", signed], ["macro.docx", macro], ["macro.xlsx", xlsx("x", ["xl/vbaProject.bin", "x"])]]) {
      writeFileSync(join(t.dirs.rw, name), data);
      assert.deepEqual(await t.edit(join(t.dirs.rw, name)), { ok: false, code: "read_only" }, name);
    }
    const path = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(path);
    for (const data of [signed, macro]) assert.deepEqual(await t.save(opened.id, data, opened.hash), { ok: false, code: "read_only" });
    intact(t, path);
    // Ditandatangani aplikasi lain sesudah dibuka: Overwrite pun tidak menimpanya.
    writeFileSync(path, signed);
    assert.deepEqual(await t.save(opened.id, NEW, opened.hash, { overwrite: true }), { ok: false, code: "read_only" });
    intact(t, path, signed);
  }));

test("file-save: berubah di luar ditolak; Overwrite tetap mencadangkan versi di disk", () =>
  using({}, async (t) => {
    const path = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(path);
    const theirs = docx("orang lain");
    writeFileSync(path, theirs);
    assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code: "changed" });
    assert.deepEqual(t.state.log, []);
    intact(t, path, theirs);
    assert.equal((await t.save(opened.id, NEW, opened.hash, { overwrite: true })).ok, true);
    assert.deepEqual(t.state.backups.get(1).data, theirs);
    intact(t, path, NEW);
  }));

test("file-save: hash pembuka yang tidak sah ditolak", () =>
  using({}, async (t) => {
    const opened = await t.editing(join(t.dirs.rw, "a.docx"));
    for (const hash of [undefined, "", "abc", 12]) assert.deepEqual(await t.save(opened.id, NEW, hash), { ok: false, code: "changed" });
  }));

test("file-save: berubah di antara berkas sementara dan penggantian tidak ditimpa", () => {
  const theirs = docx("menyela");
  let target;
  const opener = async (path, flags) => {
    const handle = await open(path, flags);
    if (flags === "wx") writeFileSync(target, theirs);
    return handle;
  };
  return using({ open: opener }, async (t) => {
    target = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(target);
    assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code: "changed" });
    intact(t, target, theirs);
  });
});

test("file-save: cadangan gagal atau tidak cocok = tidak menulis", () =>
  using({}, async (t) => {
    const path = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(path);
    for (const [backup, code] of [
      [async () => ({ ok: false, code: "backup_failed" }), "backup_failed"],
      [async () => ({ ok: false, code: "disk_full" }), "disk_full"],
      [async () => Promise.reject(new Error("mati")), "backup_failed"],
      [async () => null, "backup_failed"],
      [async () => ({ ok: true, id: 1, hash: sha(NEW) }), "changed"],
    ]) {
      t.state.backup = backup;
      assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code });
      intact(t, path);
    }
  }));

for (const [errno, code] of [["ENOSPC", "disk_full"], ["EIO", "write_failed"]]) {
  test(`file-save: tulis gagal di tengah (${errno}) meninggalkan asli utuh tanpa berkas sementara`, () => {
    const opener = async (path, flags) => {
      const handle = await open(path, flags);
      if (flags !== "wx") return handle;
      return {
        write: async (buffer) => {
          await handle.write(buffer, 0, 3, 0);
          throw Object.assign(new Error(errno), { code: errno });
        },
        sync: () => handle.sync(),
        close: () => handle.close(),
      };
    };
    return using({ open: opener }, async (t) => {
      const path = join(t.dirs.rw, "a.docx");
      const opened = await t.editing(path);
      assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code });
      intact(t, path);
    });
  });
}

/** Kunci sungguhan: `share` = apa yang masih diizinkan bagi proses lain. */
async function lockFile(path, share) {
  const script = `$h=[IO.File]::Open($env:WORKS_LOCK,'Open','Read','${share}'); Write-Output ready; [Console]::In.ReadLine() | Out-Null; $h.Close()`;
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...process.env, WORKS_LOCK: path }, stdio: ["pipe", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    child.stdout.once("data", resolve);
    child.once("exit", (code) => reject(new Error(`pengunci keluar ${code}`)));
  });
  return () => new Promise((resolve) => (child.once("exit", resolve), child.stdin.end("\n")));
}

// None: tidak bisa dibaca pun; Read: tidak bisa ditulis; ReadWrite: bisa ditulis tapi tidak bisa diganti (tanpa FILE_SHARE_DELETE).
for (const share of ["None", "Read", "ReadWrite"]) {
  test(`file-save: berkas yang dikunci proses lain (FileShare ${share}) dilaporkan terkunci`, { skip: !win }, () =>
    using({}, async (t) => {
      const path = join(t.dirs.rw, "a.docx");
      const opened = await t.editing(path);
      const release = await lockFile(path, share);
      try {
        assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code: "locked" });
      } finally {
        await release();
      }
      intact(t, path);
    }));
}

test("file-save: berkas beratribut read-only ditolak, bukan ditimpa", () =>
  using({}, async (t) => {
    const path = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(path);
    chmodSync(path, 0o444);
    try {
      assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code: "denied" });
      intact(t, path);
    } finally {
      chmodSync(path, 0o666);
    }
  }));

test("file-save: folder ditukar junction ke luar sesudah Edit ditolak tepat sebelum menulis", () =>
  using({}, async (t) => {
    const folder = join(t.dirs.rw, "sub");
    mkdirSync(folder);
    writeFileSync(join(folder, "a.docx"), OLD);
    const opened = await t.editing(join(folder, "a.docx"));
    renameSync(folder, `${folder}-asli`);
    for (const target of [t.dirs.outside, t.dirs.data]) {
      symlinkSync(target, folder, "junction");
      const result = await t.save(opened.id, NEW, opened.hash);
      assert.equal(result.ok, false);
      assert.match(result.code, /^(denied|forbidden)$/);
      intact(t, join(target, "a.docx"));
      rmSync(folder);
    }
  }));

test("file-save: junction yang dipasang saat berkas sementara ditulis juga tertangkap", () => {
  let swap;
  const opener = async (path, flags) => {
    const handle = await open(path, flags);
    if (flags !== "wx") return handle;
    return { write: (...args) => handle.write(...args), sync: () => handle.sync(), close: async () => (await handle.close(), swap()) };
  };
  return using({ open: opener }, async (t) => {
    const folder = join(t.dirs.rw, "sub");
    mkdirSync(folder);
    writeFileSync(join(folder, "a.docx"), OLD);
    const opened = await t.editing(join(folder, "a.docx"));
    swap = () => {
      renameSync(folder, `${folder}-asli`);
      symlinkSync(t.dirs.outside, folder, "junction");
    };
    const result = await t.save(opened.id, NEW, opened.hash);
    assert.equal(result.ok, false);
    intact(t, join(t.dirs.outside, "a.docx"));
    assert.deepEqual(readFileSync(join(`${folder}-asli`, "a.docx")), OLD);
    rmSync(folder);
  });
});

test("file-save: izin yang dicabut sesudah Edit berlaku saat simpan", () =>
  using({}, async (t) => {
    const inFolder = await t.editing(join(t.dirs.rw, "a.docx"));
    t.state.folders[t.dirs.rw] = "read";
    assert.deepEqual(await t.save(inFolder.id, NEW, inFolder.hash), { ok: false, code: "denied" });
    const picked = join(t.dirs.outside, "a.docx");
    await t.pick(picked);
    const chosen = await t.editing(picked);
    t.preview.revoke(t.event, picked);
    assert.deepEqual(await t.save(chosen.id, NEW, chosen.hash), { ok: false, code: "denied" });
    intact(t, picked);
  }));

test("file-save: berkas yang sudah dihapus tidak dibuat lagi", () =>
  using({}, async (t) => {
    const path = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(path);
    unlinkSync(path);
    assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code: "not_found" });
    assert.equal(existsSync(path), false);
  }));

test("file-save: hanya frame utama jendela utama; muat ulang membuang izin tulis", () =>
  using({}, async (t) => {
    const opened = await t.editing(join(t.dirs.rw, "a.docx"));
    const other = fakeSender();
    for (const event of [
      { sender: other, senderFrame: other.mainFrame },
      { sender: t.sender, senderFrame: { url: "app://works/x.html", parent: t.sender.mainFrame } },
      { sender: t.sender, senderFrame: { url: "https://jahat.example/", parent: null } },
    ]) {
      for (const name of ["edit", "save", "saveCopy", "versions", "restore"]) await assert.rejects(async () => t.preview[name](event, opened.id, NEW, opened.hash), /tidak dipercaya/);
    }
    t.sender.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
    assert.deepEqual(await t.save(opened.id, NEW, opened.hash), { ok: false, code: "denied" });
  }));

test("file-save: Save as copy lewat dialog; tujuan diperiksa", () =>
  using({}, async (t) => {
    const opened = await t.editing(join(t.dirs.rw, "a.docx"));
    assert.deepEqual(await t.saveCopy(opened.id, NEW), { ok: false, code: "canceled" });
    assert.equal(t.state.saveOptions.defaultPath, join(t.dirs.rw, "a (copy).docx"));
    for (const [target, code] of [
      [join(t.dirs.outside, "salinan.exe"), "unsupported"],
      [join(t.dirs.data, "salinan.docx"), "forbidden"],
      ["\\\\server\\share\\salinan.docx", "invalid_path"],
    ]) {
      t.state.saves.push(target);
      assert.deepEqual(await t.saveCopy(opened.id, NEW), { ok: false, code }, target);
      if (!target.startsWith("\\\\")) assert.equal(existsSync(target), false);
    }
    const target = join(t.dirs.outside, "salinan.docx");
    t.state.saves.push(target);
    assert.deepEqual(await t.saveCopy(opened.id, NEW), { ok: true, path: target, hash: sha(NEW) });
    intact(t, target, NEW);
    intact(t, join(t.dirs.rw, "a.docx"));
    // Menimpa berkas yang sudah ada (dialog Windows sudah bertanya): versi lamanya tetap dicadangkan.
    t.state.saves.push(join(t.dirs.outside, "a.docx"));
    assert.equal((await t.saveCopy(opened.id, NEW)).ok, true);
    assert.deepEqual([...t.state.backups.values()].at(-1).data, OLD);
  }));

test("file-save: Previous versions; Restore mencadangkan versi sekarang dulu", () =>
  using({}, async (t) => {
    const path = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(path);
    const saved = await t.save(opened.id, NEW, opened.hash);
    const listed = await t.versions(opened.id);
    assert.deepEqual(listed, { ok: true, versions: [{ id: 1, size: OLD.length, created_at: "2026-12-25T00:00:00+00:00" }] });
    assert.deepEqual(await t.restore(opened.id, 99, saved.hash), { ok: false, code: "not_found" });
    const restored = await t.restore(opened.id, 1, saved.hash);
    assert.equal(restored.ok, true);
    assert.equal(restored.hash, sha(OLD));
    assert.deepEqual(Buffer.from(restored.data), OLD);
    assert.deepEqual(t.state.backups.get(2).data, NEW);
    intact(t, path);
  }));

test("file-save: tanda unduhan internet (Zone.Identifier) tetap menempel", { skip: !win }, () =>
  using({}, async (t) => {
    const path = join(t.dirs.rw, "a.docx");
    writeFileSync(`${path}:Zone.Identifier`, "[ZoneTransfer]\r\nZoneId=3\r\n");
    const opened = await t.editing(path);
    assert.equal((await t.save(opened.id, NEW, opened.hash)).ok, true);
    assert.match(readFileSync(`${path}:Zone.Identifier`, "utf8"), /ZoneId=3/);
  }));

test("file-save: preload dan main.mjs memasang IPC yang sama", () => {
  const src = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
  for (const [method, channel] of [["edit", "edit"], ["save", "save"], ["saveCopy", "save-copy"], ["versions", "versions"], ["restore", "restore"]]) {
    assert.match(src("preload.cjs"), new RegExp(`${method}: \\([^)]*\\) => ipcRenderer\\.invoke\\("file:${channel}"`), method);
    assert.match(src("main.mjs"), new RegExp(`\\["${channel}", "${method}"\\]`), method);
  }
});

// 34.19: layanan Works mati (proses sudah keluar) -> Save a copy boleh membuat berkas BARU saja.
/** Backend palsu yang bisa dimatikan sesudah `edit`. */
function killable() {
  const off = { dead: false };
  const within = (path) => (off.dead ? Promise.reject(new Error("ECONNREFUSED")) : Promise.resolve({ inside: true, forbidden: false, canonical: true }));
  return { off, extra: { backendDead: () => off.dead, authorize: within, authorizeWrite: within } };
}

test("file-save: layanan mati, Save a copy membuat berkas baru; asli tetap; log tanpa nama", async () => {
  for (const [name, [old, next]] of Object.entries(CONTENT)) {
    const { off, extra } = killable();
    const logs = [];
    await using({ ...extra, log: (line) => logs.push(line) }, async (t) => {
      const path = join(t.dirs.rw, name);
      const opened = await t.editing(path);
      off.dead = true;
      const target = join(t.dirs.outside, `salinan-${name}`);
      t.state.saves.push(target);
      assert.deepEqual(await t.saveCopy(opened.id, next), { ok: true, path: target, hash: sha(next) });
      intact(t, target, next);
      intact(t, path, old);
      assert.equal(logs.length, 1);
      assert.doesNotMatch(logs[0], /salinan|outside|works-fs-/);
    });
  }
});

test("file-save: layanan hidup tetapi menolak, galat, atau lambat: tetap ditolak; halaman tidak bisa mengaku mati", async () => {
  for (const [answer, code] of [
    [async () => null, "unavailable"],
    [async () => Promise.reject(new Error("500")), "unavailable"],
    [() => new Promise((_resolve, reject) => setTimeout(() => reject(new Error("timeout")), 30)), "unavailable"],
    [async () => ({ inside: true, forbidden: true, canonical: true }), "forbidden"],
  ]) {
    const state = { broken: false };
    const good = async () => ({ inside: true, forbidden: false, canonical: true });
    await using({ backendDead: () => false, authorize: good, authorizeWrite: (...args) => (state.broken ? answer(...args) : good()) }, async (t) => {
      const opened = await t.editing(join(t.dirs.rw, "a.docx"));
      state.broken = true;
      const target = join(t.dirs.outside, "salinan.docx");
      t.state.saves.push(target);
      assert.deepEqual(await t.preview.saveCopy(t.event, opened.id, NEW, { backendDead: true }), { ok: false, code });
      assert.equal(existsSync(target), false);
    });
  }
});

test("file-save: layanan mati, tujuan yang sudah ada ditolak, juga yang muncul tepat sebelum dibuat", async () => {
  const { off, extra } = killable();
  const race = { path: null };
  await using({ ...extra, open: async (path, flags) => (path === race.path && flags === "wx" && writeFileSync(path, "punya orang"), open(path, flags)) }, async (t) => {
    const opened = await t.editing(join(t.dirs.rw, "a.docx"));
    off.dead = true;
    const existing = join(t.dirs.outside, "a.docx");
    t.state.saves.push(existing);
    assert.deepEqual(await t.saveCopy(opened.id, NEW), { ok: false, code: "exists" });
    intact(t, existing);
    race.path = join(t.dirs.outside, "balapan.docx");
    t.state.saves.push(race.path);
    assert.deepEqual(await t.saveCopy(opened.id, NEW), { ok: false, code: "exists" });
    assert.equal(readFileSync(race.path, "utf8"), "punya orang");
    assert.deepEqual(t.state.log, []);
  });
});

test("file-save: layanan mati, penjaga proses utama tetap berlaku", async () => {
  const { off, extra } = killable();
  await using({ ...extra, protectedRoots: [] }, async (t) => {
    const opened = await t.editing(join(t.dirs.rw, "a.docx"));
    off.dead = true;
    t.deps.protectedRoots.push(t.dirs.data);
    const junction = join(t.dirs.outside, "pintas");
    symlinkSync(t.dirs.data, junction, "junction");
    for (const [target, code] of [
      [join(t.dirs.data, "salinan.docx"), "forbidden"],
      [join(junction, "salinan.docx"), "forbidden"],
      ["\\\\server\\share\\salinan.docx", "invalid_path"],
      [join(t.dirs.outside, "salinan.exe"), "unsupported"],
    ]) {
      t.state.saves.push(target);
      assert.deepEqual(await t.saveCopy(opened.id, NEW), { ok: false, code }, target);
      if (!target.startsWith("\\\\")) assert.equal(existsSync(target), false);
    }
    t.state.saves.push(join(t.dirs.outside, "salinan.docx"));
    assert.deepEqual(await t.saveCopy(opened.id, Buffer.from("bukan docx")), { ok: false, code: "mismatch" });
    assert.equal(existsSync(join(t.dirs.outside, "salinan.docx")), false);
  });
});

test("file-save: layanan mati, gagal menulis tidak meninggalkan berkas setengah jadi", async () => {
  const { off, extra } = killable();
  const failing = async (path, flags) => {
    const handle = await open(path, flags);
    if (flags === "wx") handle.sync = async () => Promise.reject(Object.assign(new Error("penuh"), { code: "ENOSPC" }));
    return handle;
  };
  await using({ ...extra, open: failing }, async (t) => {
    const opened = await t.editing(join(t.dirs.rw, "a.docx"));
    off.dead = true;
    const target = join(t.dirs.outside, "salinan.docx");
    t.state.saves.push(target);
    assert.deepEqual(await t.saveCopy(opened.id, NEW), { ok: false, code: "disk_full" });
    assert.equal(existsSync(target), false);
  });
});

test("file-save: layanan mati, Save, Overwrite, dan Restore tetap ditolak", async () => {
  const { off, extra } = killable();
  await using(extra, async (t) => {
    const path = join(t.dirs.rw, "a.docx");
    const opened = await t.editing(path);
    off.dead = true;
    for (const attempt of [t.save(opened.id, NEW, opened.hash), t.save(opened.id, NEW, opened.hash, { overwrite: true }), t.restore(opened.id, 1, opened.hash)]) assert.deepEqual(await attempt, { ok: false, code: "unavailable" });
    intact(t, path);
  });
});

test("file-save: main.mjs memakai tanda proses keluar; teks dialog menunjuk Save a copy", () => {
  const src = readFileSync(new URL("../src/main.mjs", import.meta.url), "utf8");
  assert.match(src, /backendDead: backendStopped,/);
  assert.equal(unsavedDialogOptions(1, "Quit", true).detail, "To keep the changes, cancel, choose Save on the file, then Save a copy. Restart Works after that.");
});
