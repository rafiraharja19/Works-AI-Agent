// Turunan: makro, tanda tangan (palsu, hanya untuk uji keutuhan bagian), rusak, zip bom, CSV. Lalu checkMedia Works.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { unzipSync, zipSync, strToU8, strFromU8 } from "./app/node_modules/fflate/esm/index.mjs";
import { png } from "./png.mjs";
import { pathToFileURL } from "node:url";

const repo = process.argv[2];
const { checkMedia, mediaByName } = await import(pathToFileURL(`${repo}/apps/desktop/src/file-media.mjs`));
const read = (n) => unzipSync(readFileSync(`samples/${n}`));
const write = (n, parts) => writeFileSync(`samples/${n}`, zipSync(parts, { level: 6 }));
const edit = (parts, name, fn) => { parts[name] = strToU8(fn(strFromU8(parts[name]))); };

function sign(parts) {
  parts["_xmlsignatures/origin.sigs"] = new Uint8Array(0);
  parts["_xmlsignatures/sig1.xml"] = strToU8('<?xml version="1.0"?><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>UJI</SignatureValue></Signature>');
  parts["_xmlsignatures/_rels/origin.sigs.rels"] = strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/signature" Target="sig1.xml"/></Relationships>');
  edit(parts, "_rels/.rels", (t) => t.replace("</Relationships>", '<Relationship Id="rIdSig" Type="http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/origin" Target="_xmlsignatures/origin.sigs"/></Relationships>'));
  edit(parts, "[Content_Types].xml", (t) => t.replace("</Types>", '<Default Extension="sigs" ContentType="application/vnd.openxmlformats-package.digital-signature-origin"/><Override PartName="/_xmlsignatures/sig1.xml" ContentType="application/vnd.openxmlformats-package.digital-signature-xmlsignature+xml"/></Types>'));
  return parts;
}
write("ttd.docx", sign(read("contoh.docx")));
write("ttd.xlsx", sign(read("contoh.xlsx")));

const x = read("contoh-makro-dasar.xlsm");
x["xl/vbaProject.bin"] = strToU8("VBA-PALSU-".repeat(200));
edit(x, "[Content_Types].xml", (t) => t.replace("</Types>", '<Override PartName="/xl/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>'));
edit(x, "xl/_rels/workbook.xml.rels", (t) => t.replace("</Relationships>", '<Relationship Id="rIdVba" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>'));
write("makro.xlsm", x);

const mainPart = { docx: "word/document.xml", xlsx: "xl/worksheets/sheet1.xml", pptx: "ppt/slides/slide1.xml" };
for (const [ext, part] of Object.entries(mainPart)) {
  const whole = readFileSync(`samples/contoh.${ext}`);
  writeFileSync(`samples/rusak-potong.${ext}`, whole.subarray(0, whole.length >> 1));
  const p = read(`contoh.${ext}`);
  p[part] = p[part].subarray(0, p[part].length >> 1);
  write(`rusak-xml.${ext}`, p);
}

// Zip bom di bagian yang TIDAK dihitung MAX_PARSED (total tetap di bawah 200 MB).
const filler = (head, unit, tail, mb) => { const n = Math.floor((mb * 1024 * 1024 - head.length - tail.length) / unit.length); const out = Buffer.alloc(head.length + n * unit.length + tail.length); out.write(head, 0); out.fill(unit, head.length, head.length + n * unit.length); out.write(tail, head.length + n * unit.length); return new Uint8Array(out.buffer, out.byteOffset, out.length); };
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
let p = read("contoh.docx");
const header = Object.keys(p).filter((k) => /^word\/header\d\.xml$/.test(k));
p[header[1] ?? header[0]] = filler(`<?xml version="1.0"?><w:hdr ${W}>`, "<w:p><w:r><w:t>bom</w:t></w:r></w:p>", "</w:hdr>", 150);
for (const h of header) p[h] = filler(`<?xml version="1.0"?><w:hdr ${W}>`, "<w:p><w:r><w:t>bom</w:t></w:r></w:p>", "</w:hdr>", Math.floor(150 / header.length));
write("bom-xml.docx", p);
p = read("contoh.xlsx");
p["xl/styles.xml"] = (() => { const s = strFromU8(p["xl/styles.xml"]); const i = s.indexOf("</cellXfs>"); return filler(s.slice(0, i), '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', s.slice(i), 150); })();
write("bom-xml.xlsx", p);
p = read("contoh.pptx");
{ const s = strFromU8(p["ppt/slideLayouts/slideLayout1.xml"]); const i = s.indexOf("</p:spTree>"); p["ppt/slideLayouts/slideLayout1.xml"] = filler(s.slice(0, i), '<p:sp><p:nvSpPr><p:cNvPr id="9" name="b"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9" cy="9"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:sp>', s.slice(i), 150); }
write("bom-xml.pptx", p);
// Sel di pojok lembar: berkas kecil, rentang 1.048.576 x 16.384.
p = read("contoh.xlsx");
edit(p, "xl/worksheets/sheet3.xml", (t) => t.replace(/<dimension [^>]*\/>/, '<dimension ref="A1:XFD1048576"/>').replace("</sheetData>", '<row r="1048576"><c r="XFD1048576"><v>1</v></c></row></sheetData>'));
write("bom-pojok.xlsx", p);
// Gambar 16000x16000 (256 MP) di dalam docx: ~1 GB bila diurai.
png(16000, 16000, "samples/raksasa-px.png", true);
p = read("contoh.docx"); p["word/media/image1.png"] = new Uint8Array(readFileSync("samples/raksasa-px.png"));
write("bom-gambar.docx", p);

const csv = ["kode;nama;jumlah;catatan"];
for (let i = 1; i <= 100000; i++) csv.push(`${String(i).padStart(5, "0")};Barang é ü — ${i};${i % 97},5;"isi; dengan titik koma"`);
writeFileSync("samples/besar.csv", "\uFEFF" + csv.join("\r\n") + "\r\n");
writeFileSync("samples/contoh.csv", "\uFEFF" + [...csv.slice(0, 20), '00127;"Kutip ""ganda""";1.234,50;=SUM(A1)'].join("\r\n") + "\r\n");

const rows = [];
for (const f of readdirSync("samples").sort()) {
  const media = mediaByName(f);
  const data = readFileSync(`samples/${f}`);
  rows.push({ f, kb: Math.round(data.length / 1024), checkMedia: media ? await checkMedia(media, data) : "-" });
}
writeFileSync("out/check-media.json", JSON.stringify(rows, null, 1));
console.table(rows);
