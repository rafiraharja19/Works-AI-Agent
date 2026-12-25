import { describe, expect, it } from "vitest";
import { cellValue, encodeCsv, parseCsvDocument, setCell, type CsvDocument } from "@/lib/csv-document";

// Byte ditulis tangan per encoding, supaya tes tidak memakai pengode yang sedang diuji.
const utf8 = (text: string) => new TextEncoder().encode(text);
const bytes = (...parts: (number[] | Uint8Array)[]) => Uint8Array.from(parts.flatMap((part) => [...part]));
const latin = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
const utf16 = (text: string, big = false) =>
  Uint8Array.from([0xfeff, ...Array.from({ length: text.length }, (_, at) => text.charCodeAt(at))].flatMap((unit) => (big ? [unit >> 8, unit & 255] : [unit & 255, unit >> 8])));
const open = (data: Uint8Array) => parseCsvDocument(data) as CsvDocument;
const saved = (doc: CsvDocument, copy = false) => {
  const out = encodeCsv(doc, copy);
  if (typeof out === "string") throw new Error(out);
  return [...out];
};
const values = (doc: CsvDocument) => doc.rows.map((row, r) => row.fields.map((_, c) => cellValue(doc, r, c)));

describe("csv yang tidak disentuh tetap sama byte per byte", () => {
  const sample = 'code,name\r\n007,"Lettuce, ""green"""\n1/2,  =A1  \r"a\nb",12345678901234567890\r\n\r\nx';
  const cases: [string, Uint8Array, string, boolean][] = [
    ["UTF-8 tanpa BOM", utf8(`${sample},é€`), "utf-8", false],
    ["UTF-8 dengan BOM", bytes([0xef, 0xbb, 0xbf], utf8(`${sample},é`)), "utf-8", true],
    ["UTF-16 LE", utf16(`${sample},é€\r\n`), "utf-16le", true],
    ["UTF-16 BE", utf16(`${sample},é€\r\n`, true), "utf-16be", true],
    ["Windows-1252", latin(`nama;harga\r\nKaf\xe9;\x80 5\r\n`), "windows-1252", false],
    ["tab, LF", utf8("a\tb\n1\t2\n"), "utf-8", false],
    ["tanpa baris baru terakhir", utf8("a,b\n1,2"), "utf-8", false],
    ["kutip rusak", utf8('a,b\n"x"y,z"w\n"tidak ditutup,1\n2,3\n'), "utf-8", false],
    ["kosong", utf8(""), "utf-8", false],
  ];
  it.each(cases)("%s", (_, data, encoding, bom) => {
    const doc = open(data);
    expect([doc.encoding, doc.bom]).toEqual([encoding, bom]);
    expect(saved(doc)).toEqual([...data]);
  });

  it("menampilkan setiap sel sebagai teks apa adanya", () => {
    expect(values(open(utf8(sample)))).toEqual([
      ["code", "name"],
      ["007", 'Lettuce, "green"'],
      ["1/2", "  =A1  "],
      ["a\nb", "12345678901234567890"],
      [""],
      ["x"],
    ]);
  });
});

describe("hanya baris yang berubah ditulis ulang", () => {
  const source = '"code","name",n\r\n007,"a",1\n008,b\r009,"c",3,extra';

  it("mempertahankan kutip, akhir baris, dan baris lain", () => {
    const doc = open(utf8(source));
    setCell(doc, 1, 2, "2");
    expect(saved(doc)).toEqual([...utf8('"code","name",n\r\n007,"a",2\n008,b\r009,"c",3,extra')]);
    setCell(doc, 1, 1, "z");
    expect(saved(doc)).toEqual([...utf8('"code","name",n\r\n007,"z",2\n008,b\r009,"c",3,extra')]);
  });

  // Satu sel di baris tengah diubah: byte di luar sel itu harus sama persis dengan masukan.
  const bom = (text: string) => bytes([0xef, 0xbb, 0xbf], utf8(text));
  const variants: [string, (text: string) => Uint8Array, string][] = [
    ["UTF-8 tanpa BOM, CRLF", utf8, '"é",b\r\n007,OLD\r\nz , 1\r\n'],
    ["UTF-8 dengan BOM", bom, '"é",b\r\n007,OLD\r\nz , 1\r\n'],
    ["UTF-16 LE", utf16, '"é",b\r\n007,OLD\r\nz , 1\r\n'],
    ["UTF-16 BE", (text) => utf16(text, true), '"é",b\r\n007,OLD\r\nz , 1\r\n'],
    ["Windows-1252", latin, '"\xe9",b\r\n007,OLD\r\nz , 1\r\n'],
    ["LF", utf8, '"é",b\n007,OLD\nz , 1\n'],
    ["akhir baris campuran", utf8, '"é",b\n007,OLD\r\nz , 1\rx,y'],
    ["titik koma", utf8, '"é";b\r\n007;OLD\r\nz ; 1\r\n'],
    ["tab", utf8, '"é"\tb\r\n007\tOLD\r\nz \t 1\r\n'],
  ];
  it.each(variants)("menyisakan byte lain: %s", (_, encode, text) => {
    const doc = open(encode(text));
    setCell(doc, 1, 1, "NEW");
    expect(saved(doc)).toEqual([...encode(text.replace("OLD", "NEW"))]);
  });

  it("mengutip hanya bila perlu", () => {
    const doc = open(utf8("a;b\n1;2\n"));
    setCell(doc, 1, 0, 'x;"y"\nz');
    setCell(doc, 1, 1, "  007, =A1 ");
    expect(saved(doc)).toEqual([...utf8('a;b\n"x;""y""\nz";  007, =A1 \n')]);
    expect(values(open(Uint8Array.from(saved(doc))))[1]).toEqual(['x;"y"\nz', "  007, =A1 "]);
  });

  it("mengisi baris pendek tanpa mengubah baris lain", () => {
    const doc = open(utf8("a,b,c\n1\n2,3,4\n"));
    setCell(doc, 1, 2, "");
    expect(saved(doc)).toEqual([...utf8("a,b,c\n1\n2,3,4\n")]);
    setCell(doc, 1, 2, "9");
    expect(saved(doc)).toEqual([...utf8("a,b,c\n1,,9\n2,3,4\n")]);
  });

  it("mengembalikan byte asli saat nilai dikembalikan", () => {
    const doc = open(utf8('"007",1\n'));
    setCell(doc, 0, 0, "8");
    setCell(doc, 0, 0, "007");
    expect(saved(doc)).toEqual([...utf8('"007",1\n')]);
  });

  it("menjaga baris yang dikosongkan pada berkas satu kolom", () => {
    const doc = open(utf8("a\nb\n"));
    setCell(doc, 1, 0, "");
    expect(saved(doc)).toEqual([...utf8('a\n""\n')]);
  });

  it("menulis dalam encoding asli", () => {
    const western = open(latin("Kaf\xe9;1\r\n"));
    setCell(western, 0, 1, "€ à");
    expect(saved(western)).toEqual([...latin("Kaf\xe9;\x80 \xe0\r\n")]);
    const wide = open(utf16("a,b\r\n"));
    setCell(wide, 0, 1, "é→😀");
    expect(saved(wide)).toEqual([...utf16("a,é→😀\r\n")]);
  });
});

describe("encoding yang tidak bisa ditulis dengan aman", () => {
  it("menolak karakter di luar Windows-1252, salinan menjadi UTF-8 ber-BOM", () => {
    const doc = open(latin("Kaf\xe9;1\r\n"));
    setCell(doc, 0, 1, "→");
    expect(encodeCsv(doc, false)).toBe("encoding");
    expect(saved(doc, true)).toEqual([0xef, 0xbb, 0xbf, ...utf8("Kafé;→\r\n")]);
  });

  it.each([
    ["byte yang tidak ada di Windows-1252", latin("a,\x81\x40\n")],
    ["dua byte per karakter", latin("name,\x93\xfa\x96\x7b\n")],
    ["UTF-8 rusak sebagian", bytes(utf8("é,"), latin("\xe9\n"))],
  ])("tidak menimpa berkas: %s", (_, data) => {
    const doc = open(data);
    expect(doc.encoding).toBe("unknown");
    expect(saved(doc)).toEqual([...data]);
    setCell(doc, 0, 0, "zz");
    expect(encodeCsv(doc, false)).toBe("encoding_unknown");
    // Salinan: byte asli dipertahankan selama ketikan baru ASCII.
    expect(saved(doc, true).slice(0, 2)).toEqual([...latin("zz")]);
    expect(saved(doc, true).slice(-3)).toEqual([...data.slice(-3)]);
  });

  it("tidak membuka UTF-16 atau UTF-8 ber-BOM yang rusak", () => {
    expect(parseCsvDocument(bytes([0xff, 0xfe, 0x61]))).toBeNull();
    expect(parseCsvDocument(bytes([0xef, 0xbb, 0xbf, 0xe9, 0x0a]))).toBeNull();
    expect(parseCsvDocument(bytes([0xff, 0xfe, 0, 0, 0x61, 0, 0, 0]))).toBeNull();
  });
});

describe("pemisah dan kutip (34.19f)", () => {
  it.each([",", ";", "\t", "|"])("nilai baru berisi %j dibaca kembali sebagai satu sel", (mark) => {
    const doc = open(utf8("name\nann\nbob\n"));
    const value = `x${mark} y${mark} z`;
    setCell(doc, 1, 0, value);
    expect(values(open(Uint8Array.from(saved(doc))))).toEqual([["name"], [value], ["bob"]]);
  });

  it.each(['a\n"0,', 'a,b\n1,"x', 'a\n"x""'])("kutip yang tidak ditutup ditandai: %j", (text) => {
    expect(open(utf8(text)).unclosed).toBe(true);
  });

  it.each(['a\n"x"', '"a""b",1\n', 'a\nx"y\n', 'a\n""', ""])("kutip yang utuh tidak ditandai: %j", (text) => {
    expect(open(utf8(text)).unclosed).toBe(false);
  });
});
