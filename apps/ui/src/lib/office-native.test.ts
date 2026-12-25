// @vitest-environment node
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { csvDelimiter, nativeOptions, tooBigForSimpleView } from "./office-native";

const zip = (name: string, size: number) => new Blob([zipSync({ [name]: new Uint8Array(size), "[Content_Types].xml": strToU8("<a/>") }) as Uint8Array<ArrayBuffer>]);
const MiB = 1024 * 1024;

describe("office-native", () => {
  it("opsi bersama: batas ketat, lokal pengguna, tautan mati", () => {
    expect(nativeOptions()).toMatchObject({
      resourceLimits: { maxArchiveEntryBytes: 32 * MiB, maxTotalInflatedBytes: 96 * MiB },
      xlsxWorksheetLimits: { maxRows: 200_000, maxCells: 2_000_000, maxOwnedUtf8Bytes: 128 * MiB, maxJsonBytes: 256 * MiB },
      regionalFormat: navigator.language,
      enableHyperlinks: false,
    });
  });

  it("menolak tampilan lama untuk XML yang akan membekukan jendela", async () => {
    expect(await tooBigForSimpleView("docx", zip("word/document.xml", 2 * MiB + 1))).toBe(true);
    expect(await tooBigForSimpleView("docx", zip("word/document.xml", MiB))).toBe(false);
    expect(await tooBigForSimpleView("xlsx", zip("xl/worksheets/sheet1.xml", 6 * MiB + 1))).toBe(true);
    expect(await tooBigForSimpleView("pptx", zip("ppt/slides/slide1.xml", 2 * MiB + 1))).toBe(true);
  });

  it("berkas rusak dibiarkan sampai ke pengurai supaya galatnya yang tampil", async () => {
    expect(await tooBigForSimpleView("docx", new Blob(["bukan zip"]))).toBe(false);
  });

  it("CSV: pemisah dari baris pertama, BOM diabaikan", async () => {
    expect(await csvDelimiter(new Blob(["\uFEFFa;b\n1,5;2,5"]))).toBe(";");
  });
});
