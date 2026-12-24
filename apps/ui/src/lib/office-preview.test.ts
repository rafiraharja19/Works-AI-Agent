/** @vitest-environment jsdom */
/** Uji negatif 34.18b-2: dokumen Office tidak mengambil sumber daya luar dan tidak menjalankan rumus. */
import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseOfficePreview } from "./office-preview";

const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = (items: string) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;

async function zip(entries: Record<string, string>) {
  const archive = new JSZip();
  for (const [name, text] of Object.entries(entries)) archive.file(name, text);
  return new Blob([await archive.generateAsync({ type: "arraybuffer" })]);
}

function watchNetwork() {
  const fetch = vi.fn();
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
  vi.stubGlobal("fetch", fetch);
  return () => expect([fetch.mock.calls.length, xhr.mock.calls.length]).toEqual([0, 0]);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("parseOfficePreview: sumber luar", () => {
  it("DOCX dengan gambar dari internet: tidak diambil dan tidak masuk HTML", async () => {
    const blob = await zip({
      "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
      "_rels/.rels": rels(`<Relationship Id="r1" Type="${R}/officeDocument" Target="word/document.xml"/>`),
      "word/_rels/document.xml.rels": rels(`<Relationship Id="r9" Type="${R}/image" Target="http://tracker.invalid/pixel.png" TargetMode="External"/>`),
      "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${R}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body><w:p><w:r><w:t>Bed plan</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:link="r9"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>`,
    });
    const assertOffline = watchNetwork();
    const preview = await parseOfficePreview("docx", blob);
    expect(preview.kind === "docx" && preview.html).toContain("Bed plan");
    expect(preview.kind === "docx" && preview.html).not.toContain("tracker.invalid");
    assertOffline();
  });

  it("XLSX berisi rumus dan tautan luar: hanya nilai tersimpan, tanpa jaringan", async () => {
    const blob = await zip({
      "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
      "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="Harvest" sheetId="1" r:id="r1"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": rels(`<Relationship Id="r1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${R}/externalLink" Target="http://tracker.invalid/book.xlsx" TargetMode="External"/>`),
      "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="str"><f>WEBSERVICE("http://tracker.invalid/q")</f><v>cached</v></c><c r="B1"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>`,
    });
    const assertOffline = watchNetwork();
    const preview = await parseOfficePreview("xlsx", blob);
    expect(preview).toEqual({ kind: "xlsx", sheets: [{ name: "Harvest", rows: [["cached", "2"]] }] });
    assertOffline();
  });
});
