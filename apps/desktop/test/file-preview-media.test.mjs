// 34.18b-2: byte gambar, PDF, dan Office untuk tab file-preview, dan pencabutan izin berkas pilihan.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import test from "node:test";
import { crc32, deflateRawSync } from "node:zlib";

import { checkMedia, mediaByName } from "../src/file-media.mjs";
import { MAX_ZIP_EXPANDED, MEDIA_LIMITS, createFilePreview } from "../src/file-preview-ipc.mjs";

const SECRET = "rahasia-TOKEN";

function setup(extra = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fpm-")));
  const dirs = Object.fromEntries(["allowed", "outside"].map((name) => [name, join(base, name)]));
  for (const dir of Object.values(dirs)) mkdirSync(dir);
  const sender = Object.assign(new EventEmitter(), { isDestroyed: () => false, send: () => {} });
  sender.mainFrame = { url: "app://works/index.html", parent: null };
  const picks = [];
  const inside = (path) => !relative(dirs.allowed, path).startsWith("..");
  const deps = {
    getMain: () => ({ webContents: sender }),
    isTrustedUrl: (url) => url.startsWith("app://works/"),
    authorize: async (path) => ({ inside: inside(path), forbidden: basename(path).toLowerCase().startsWith(".env"), canonical: true }),
    showOpenDialog: async () => {
      const next = picks.shift();
      return next ? { canceled: false, filePaths: [next] } : { canceled: true, filePaths: [] };
    },
    grantsFile: join(base, "grants.json"),
    interval: 20,
    ...extra,
  };
  const preview = createFilePreview(deps);
  const event = { sender, senderFrame: sender.mainFrame };
  const put = (name, bytes, dir = dirs.allowed) => {
    writeFileSync(join(dir, name), bytes);
    return join(dir, name);
  };
  return { base, dirs, deps, sender, preview, event, put, read: (path) => preview.read(event, path), pick: (path) => (picks.push(path), preview.pick(event)), done: () => (preview.releaseAll(), rmSync(base, { recursive: true, force: true })) };
}

/** Zip minimal. `declared` menimpa ukuran asli yang ditulis di header (zip yang berbohong). */
function zip(entries, { descriptor = false } = {}) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data, declared, localName = name, extra = Buffer.alloc(0) } of entries) {
    const packed = deflateRawSync(data);
    const id = Buffer.from(name);
    const localId = Buffer.from(localName);
    const size = declared ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    // Data descriptor (bit 3): ukuran di local header nol, ditulis sesudah data.
    const trailer = Buffer.alloc(descriptor ? 16 : 0);
    if (descriptor) {
      local.writeUInt16LE(8, 6);
      trailer.writeUInt32LE(0x08074b50, 0);
      trailer.writeUInt32LE(packed.length, 8);
      trailer.writeUInt32LE(size, 12);
    } else {
      local.writeUInt32LE(packed.length, 18);
      local.writeUInt32LE(size, 22);
    }
    local.writeUInt16LE(localId.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(8, 10);
    head.writeUInt32LE(packed.length, 20);
    head.writeUInt32LE(size, 24);
    head.writeUInt16LE(id.length, 28);
    head.writeUInt16LE(extra.length, 30);
    head.writeUInt32LE(offset, 42);
    if (descriptor) head.writeUInt16LE(8, 8);
    locals.push(local, localId, packed, trailer);
    central.push(head, id, extra);
    offset += 30 + localId.length + packed.length + trailer.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const office = (main, ...more) => zip([{ name: "[Content_Types].xml", data: Buffer.from("<Types/>") }, { name: main, data: Buffer.from("<x/>") }, ...more]);

const SAMPLES = {
  "a.png": ["png", Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")],
  "a.jpg": ["jpeg", Buffer.from("ffd8ffe000104a464946", "hex")],
  "a.jpeg": ["jpeg", Buffer.from("ffd8ffe000104a464946", "hex")],
  "a.gif": ["gif", Buffer.from("GIF89a\x01\x00\x01\x00")],
  "a.webp": ["webp", Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ")],
  "a.avif": ["avif", Buffer.from("\x00\x00\x00\x1cftypavif\x00\x00\x00\x00avifmif1miaf", "latin1")],
  "a.bmp": ["bmp", Buffer.from("424d3a0000000000000036000000", "hex")],
  "a.PDF": ["pdf", Buffer.from("%PDF-1.7\n1 0 obj << /S /JavaScript /JS (app.alert\\(1\\)) >> endobj")],
  "a.docx": ["docx", office("word/document.xml")],
  "a.xlsx": ["xlsx", office("xl/workbook.xml")],
  "a.pptx": ["pptx", office("ppt/presentation.xml")],
};

test("media: jenis yang didukung dikirim sebagai byte, tanpa teks (termasuk PDF berisi JavaScript)", async () => {
  const t = setup();
  try {
    for (const [name, [media, bytes]] of Object.entries(SAMPLES)) {
      const result = await t.read(t.put(name, bytes));
      assert.equal(result.media, media, name);
      assert.equal(result.binary, true, name);
      assert.equal(result.content, null, name);
      assert.deepEqual(Buffer.from(result.bytes), bytes, name);
    }
  } finally {
    t.done();
  }
});

test("media: ekstensi palsu, `.env` jadi `.png`, dan biner lain tidak dikirim isinya", async () => {
  const t = setup();
  try {
    const png = SAMPLES["a.png"][1];
    const cases = {
      "env.png": Buffer.from(`OPENAI_API_KEY=${SECRET}\n`),
      "env.pdf": Buffer.from(`KEY=${SECRET}\n`),
      "env.bmp": Buffer.from(`BM_KEY=${SECRET}\n`),
      "env.docx": Buffer.from(`PK=${SECRET}\n`),
      "jpeg.png": SAMPLES["a.jpg"][1],
      "plain.zip.docx": zip([{ name: "rahasia.txt", data: Buffer.from(SECRET) }]),
      "sheet.docx": SAMPLES["a.xlsx"][1],
      "cut.xlsx": SAMPLES["a.xlsx"][1].subarray(0, 40),
      "app.exe": Buffer.concat([Buffer.from("MZ\x00\x00"), Buffer.from(SECRET)]),
      "png.dat": Buffer.concat([png, Buffer.alloc(4), Buffer.from(SECRET)]),
      "archive.zip": Buffer.concat([SAMPLES["a.docx"][1], Buffer.from(SECRET)]),
    };
    for (const [name, bytes] of Object.entries(cases)) {
      const result = await t.read(t.put(name, bytes));
      assert.equal(result.bytes, undefined, name);
      assert.equal(result.media, undefined, name);
      assert.equal(result.content, null, name);
      assert.ok(!JSON.stringify(result).includes(SECRET), name);
    }
    // SVG tetap teks (Source), tidak pernah jadi byte gambar.
    const svg = await t.read(t.put("a.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>'));
    assert.equal(svg.bytes, undefined);
    assert.match(svg.content, /<svg/);
  } finally {
    t.done();
  }
});

test("media: pemeriksaan akses 34.18a tetap lebih dulu", async () => {
  const t = setup();
  try {
    const png = SAMPLES["a.png"][1];
    assert.deepEqual(await t.read(t.put("x.png", png, t.dirs.outside)), { ok: false, code: "denied" });
    assert.deepEqual(await t.read(t.put(".env.png", png)), { ok: false, code: "forbidden" });
    const popout = { sender: new EventEmitter(), senderFrame: { url: "app://works/", parent: null } };
    await assert.rejects(async () => t.preview.read(popout, t.put("y.png", png)), /pengirim/);
  } finally {
    t.done();
  }
});

test("media: zip yang mengembang berlebihan ditolak, juga bila header berbohong", async () => {
  const t = setup();
  try {
    const big = Buffer.alloc(MAX_ZIP_EXPANDED / 2 + 1);
    const honest = office("word/document.xml", { name: "a.bin", data: big }, { name: "b.bin", data: big });
    assert.ok(honest.length < 2 * 1024 * 1024);
    assert.deepEqual(await t.read(t.put("bomb.docx", honest)), { ok: false, code: "expands_too_much" });
    const lying = office("word/document.xml", { name: "a.bin", data: big, declared: 10 }, { name: "b.bin", data: big, declared: 10 });
    assert.deepEqual(await t.read(t.put("bohong.docx", lying)), { ok: false, code: "expands_too_much" });
  } finally {
    t.done();
  }
});

/** Salinan `bytes` dengan jumlah entri di EOCD diubah (`at` 8: di disk ini, 10: total). */
const lieCount = (bytes, value, ...at) => {
  const out = Buffer.from(bytes);
  for (const offset of at) out.writeUInt16LE(value, out.length - 22 + offset);
  return out;
};

/** Extra field Info-ZIP Unicode Path (0x7075); JSZip memakainya sebagai nama entri. */
const unicodePath = (rawName, unicodeName) => {
  const name = Buffer.from(unicodeName);
  const field = Buffer.alloc(9);
  field.writeUInt16LE(0x7075, 0);
  field.writeUInt16LE(5 + name.length, 2);
  field.writeUInt8(1, 4);
  field.writeUInt32LE(crc32(Buffer.from(rawName)), 5);
  return Buffer.concat([field, name]);
};

test("media: jumlah entri palsu di akhir zip ditolak", async () => {
  const t = setup();
  try {
    for (const [ext, main] of [["docx", "word/document.xml"], ["xlsx", "xl/workbook.xml"], ["pptx", "ppt/presentation.xml"]]) {
      const honest = office(main, { name: "a.bin", data: Buffer.alloc(10) });
      for (const [label, bytes] of Object.entries({ disk: lieCount(honest, 2, 8), total: lieCount(honest, 2, 10), dua: lieCount(honest, 2, 8, 10) })) {
        const result = await t.read(t.put(`${label}.${ext}`, bytes));
        assert.equal(result.bytes, undefined, `${label}.${ext}`);
      }
    }
  } finally {
    t.done();
  }
});

test("media: nama entri yang dibaca pengurai harus sama dengan nama di central directory", async () => {
  const t = setup();
  try {
    const data = Buffer.from("<x/>");
    const cases = {
      "lokal.docx": office("word/document.xml", { name: "junk.bin", localName: "word/document.xml", data }),
      "unicode.docx": office("word/document.xml", { name: "junk.bin", data, extra: unicodePath("junk.bin", "word/document.xml") }),
    };
    for (const [name, bytes] of Object.entries(cases)) assert.equal((await t.read(t.put(name, bytes))).bytes, undefined, name);
    const same = office("word/document.xml", { name: "a.bin", data, extra: unicodePath("a.bin", "a.bin") });
    assert.equal((await t.read(t.put("sama.docx", same))).media, "docx");
  } finally {
    t.done();
  }
});

test("media: nama yang dirapikan JSZip, UTF-8 tidak sah, dan 0x7075 yang terpotong ditolak", async () => {
  const data = Buffer.from("<x/>");
  // Extra 0x7075 yang menyatakan panjang lebih dari extra field: JSZip meneruskan bacaannya ke komentar entri.
  const overrun = unicodePath("a.bin", "a.bin");
  overrun.writeUInt16LE(overrun.readUInt16LE(2) + 12, 2);
  const cases = {
    ...Object.fromEntries(["word/./document.xml", "word//document.xml", "x/../word/document.xml", "./word/document.xml"].map((name) => [name, { name, data }])),
    overlong: { name: Buffer.from("word/\xc0\xae/document.xml", "latin1"), data },
    overrun: { name: "a.bin", data, extra: overrun },
  };
  for (const [label, entry] of Object.entries(cases)) assert.equal(await checkMedia("docx", office("word/document.xml", entry)), "mismatch", label);
});

test("media: total byte terkompresi yang dibaca tidak melebihi berkas", async () => {
  const t = setup();
  try {
    const base = office("word/document.xml", { name: "a.bin", data: randomBytes(10_000) });
    const end = base.length - 22;
    const directory = base.readUInt32LE(end + 16);
    // Catatan central terakhir diulang: semuanya menunjuk data yang sama.
    const last = base.subarray(base.lastIndexOf("PK\x01\x02", end, "latin1"), end);
    const tail = Buffer.from(base.subarray(end));
    tail.writeUInt16LE(6, 8);
    tail.writeUInt16LE(6, 10);
    tail.writeUInt32LE(end - directory + 3 * last.length, 12);
    const overlapping = Buffer.concat([base.subarray(0, end), last, last, last, tail]);
    assert.equal((await t.read(t.put("tumpuk.docx", overlapping))).bytes, undefined);
    const descriptor = zip([{ name: "word/document.xml", data: randomBytes(10_000) }], { descriptor: true });
    assert.equal((await t.read(t.put("descriptor.docx", descriptor))).media, "docx");
  } finally {
    t.done();
  }
});

test("media: GIF dibatasi menurut layar dan tiap frame; GIF rusak tidak dibaca di luar datanya", async () => {
  const t = setup();
  try {
    const u16 = (value) => [value & 0xff, value >> 8];
    const frame = (w, h, x = 0, y = 0) => [0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), 0x80, 0, 0, 0, 0, 0, 0, 2, 1, 0x44, 0];
    // Layar 1x1 dengan tabel warna global, satu extension, lalu frame.
    const gif = (...frames) => Buffer.from([...Buffer.from("GIF89a"), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0x21, 0xf9, 4, 0, 0, 0, 0, 0, ...frames.flat(), 0x3b]);
    assert.equal((await t.read(t.put("kecil.gif", gif(frame(100, 100))))).media, "gif");
    for (const [name, bytes] of Object.entries({ satu: gif(frame(12000, 12000)), kedua: gif(frame(1, 1), frame(12000, 12000)) })) {
      assert.deepEqual(await t.read(t.put(`${name}.gif`, bytes)), { ok: false, code: "expands_too_much" }, name);
    }
    // Posisi frame ikut memperbesar kanvas; layar dan frame digabung per sisi.
    assert.equal((await t.read(t.put("geser.gif", gif(frame(10, 10, 500, 500))))).media, "gif");
    for (const [name, bytes] of Object.entries({ jauh: gif(frame(10, 10, 60000, 60000)), silang: gif(frame(60000, 1), frame(1, 60000)) })) {
      assert.deepEqual(await t.read(t.put(`${name}.gif`, bytes)), { ok: false, code: "expands_too_much" }, name);
    }
    const big = gif(frame(12000, 12000));
    for (let length = 6; length <= big.length; length += 1) {
      const result = await checkMedia("gif", big.subarray(0, length));
      assert.ok(["ok", "expands_too_much"].includes(result), `${length}: ${result}`);
    }
  } finally {
    t.done();
  }
});

test("media: ekstensi bernama properti objek bukan jenis media", () => {
  for (const name of ["a.constructor", "a.__proto__", "a.toString"]) assert.equal(mediaByName(name), null, name);
});

test("media: batas ukuran per jenis", async () => {
  const t = setup();
  try {
    for (const name of ["a.png", "a.PDF", "a.docx"]) {
      const path = t.put(name, SAMPLES[name][1]);
      const limit = MEDIA_LIMITS[SAMPLES[name][0]];
      truncateSync(path, limit + 1);
      assert.deepEqual(await t.read(path), { ok: false, code: "too_large" }, name);
    }
  } finally {
    t.done();
  }
});

test("media: XML Office yang diurai di renderer dibatasi per jenis, gambar di dalamnya tidak", async () => {
  const t = setup();
  try {
    const MB = 1024 * 1024;
    // Nama entri, jumlah entri, dan ukuran per entri: tepat di batas diterima, lebih satu byte ditolak.
    const cases = [
      ["docx", "word/document.xml", ["word/document.xml"], 2 * MB],
      // Excel 50 ribu baris (34.19a: lembar + teks bersama sekitar 17 MB) harus lolos.
      ["xlsx", "xl/workbook.xml", ["xl/worksheets/sheet1.xml", "xl/sharedStrings.xml"], 10 * MB],
      ["pptx", "ppt/presentation.xml", ["ppt/slides/slide1.xml", "ppt/slides/slide2.xml"], MB],
    ];
    for (const [ext, main, parts, each] of cases) {
      const file = (extra) => {
        const entries = parts.map((name, index) => ({ name, data: Buffer.alloc(each + (index ? 0 : extra)) }));
        return main === parts[0] ? zip(entries) : office(main, ...entries);
      };
      assert.equal((await t.read(t.put(`pas.${ext}`, file(0)))).media, ext, ext);
      assert.deepEqual(await t.read(t.put(`lebih.${ext}`, file(1))), { ok: false, code: "expands_too_much" }, ext);
    }
    // Semua XML dijumlahkan juga: bom di header, gaya, atau tata letak slide tidak boleh sampai ke pengurai.
    const rest = [
      ["docx", "word/document.xml", "word/header1.xml"],
      ["xlsx", "xl/workbook.xml", "xl/styles.xml"],
      ["pptx", "ppt/presentation.xml", "ppt/slideLayouts/slideLayout1.xml"],
    ];
    for (const [ext, main, part] of rest) {
      const file = (size) => office(main, { name: part, data: Buffer.alloc(size) });
      assert.equal((await t.read(t.put(`rapat.${ext}`, file(31 * MB)))).media, ext, ext);
      assert.deepEqual(await t.read(t.put(`bom.${ext}`, file(32 * MB))), { ok: false, code: "expands_too_much" }, ext);
    }
    const foto = office("word/document.xml", { name: "word/media/foto.png", data: Buffer.alloc(20 * MB) });
    assert.equal((await t.read(t.put("foto.docx", foto))).media, "docx");
  } finally {
    t.done();
  }
});

test("media: gambar berpiksel raksasa ditolak walau berkasnya kecil", async () => {
  const t = setup();
  try {
    // Header minimal per jenis dengan lebar dan tinggi yang diminta.
    const bytes = (length, ...writes) => {
      const out = Buffer.alloc(length);
      for (const [offset, value, size = value.length, big = false] of writes) {
        if (typeof value === "number") out[big ? "writeUIntBE" : "writeUIntLE"](value, offset, size);
        else out.write(value, offset, "latin1");
      }
      return out;
    };
    const images = {
      png: (w, h) => bytes(33, [0, "\x89PNG\r\n\x1a\n"], [12, "IHDR"], [16, w, 4, true], [20, h, 4, true]),
      jpg: (w, h) => bytes(30, [0, "\xff\xd8\xff\xe0"], [4, 4, 2, true], [8, "\xff\xc2"], [10, 11, 2, true], [13, h, 2, true], [15, w, 2, true]),
      gif: (w, h) => bytes(13, [0, "GIF89a"], [6, w, 2], [8, h, 2]),
      bmp: (w, h) => bytes(54, [0, "BM"], [14, 40, 4], [18, w, 4], [22, 2 ** 32 - h, 4]),
      webp: (w, h) => bytes(30, [0, "RIFF"], [8, "WEBPVP8X"], [24, w - 1, 3], [27, h - 1, 3]),
      avif: (w, h) => bytes(48, [3, "\x1c"], [4, "ftypavif"], [28, "ispe"], [36, w, 4, true], [40, h, 4, true]),
    };
    for (const [ext, image] of Object.entries(images)) {
      assert.ok((await t.read(t.put(`foto.${ext}`, image(12000, 9000)))).media, ext);
      assert.deepEqual(await t.read(t.put(`raksasa.${ext}`, image(12000, 12000))), { ok: false, code: "expands_too_much" }, ext);
    }
  } finally {
    t.done();
  }
});

test("media: berkas yang ditukar saat dibaca tidak terbaca", async () => {
  const t = setup();
  try {
    const path = t.put("foto.png", SAMPLES["a.png"][1]);
    const preview = createFilePreview({
      ...t.deps,
      open: async (...args) => {
        const handle = await open(...args);
        renameSync(path, join(t.dirs.allowed, "lama.png"));
        writeFileSync(path, SECRET);
        return handle;
      },
    });
    assert.deepEqual(await preview.read(t.event, path), { ok: false, code: "changed" });
  } finally {
    t.done();
  }
});

test("izin: `granted` hanya untuk berkas pilihan di luar folder; revoke mencabut dan tidak pernah menambah", async () => {
  const t = setup();
  try {
    const inner = t.put("in.txt", "a");
    const outer = t.put("out.txt", "b", t.dirs.outside);
    const other = t.put("lain.txt", "c", t.dirs.outside);
    assert.equal((await t.read(inner)).granted, false);
    assert.equal((await t.pick(outer)).ok, true);
    assert.equal((await t.read(outer)).granted, true);

    // Jalur yang tak pernah dipilih, dan argumen aneh: tidak menambah apa pun.
    for (const value of [other, 42, null, "", "..\\x"]) await t.preview.revoke(t.event, value);
    assert.deepEqual(await t.read(other), { ok: false, code: "denied" });
    assert.equal((await t.read(outer)).ok, true);

    await t.preview.revoke(t.event, outer.toUpperCase());
    if (process.platform !== "win32") await t.preview.revoke(t.event, outer);
    assert.deepEqual(await t.read(outer), { ok: false, code: "denied" });
    assert.ok(!readFileSync(t.deps.grantsFile, "utf8").includes("out.txt"));

    const popout = { sender: new EventEmitter(), senderFrame: { url: "app://works/", parent: null } };
    await assert.rejects(async () => t.preview.revoke(popout, outer), /pengirim/);
  } finally {
    t.done();
  }
});

test("izin: preload dan main.mjs punya file:revoke", () => {
  const source = (name) => readFileSync(join(import.meta.dirname, "..", "src", name), "utf8");
  assert.match(source("preload.cjs"), /revoke: \(path\) => ipcRenderer\.invoke\("file:revoke", path\)/);
  assert.match(source("main.mjs"), /for \(const name of \["read", "watch", "unwatch", "pick", "revoke"\]\)/);
});
