import type { PreviewKind } from "@/lib/file-preview";

export const MAX_OFFICE_ROWS = 500;
export const MAX_OFFICE_SLIDES = 100;

export type OfficeSheet = {
  name: string;
  rows: string[][];
};

export type OfficePreview =
  | { kind: "docx"; html: string }
  | { kind: "xlsx"; sheets: OfficeSheet[] }
  | { kind: "csv"; sheets: OfficeSheet[] }
  | { kind: "pptx"; slides: string[][]; truncated: boolean };

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toLocaleDateString("en-US");
  return String(value);
}

/** CSV kecil untuk preview: RFC 4180 dasar, termasuk kutip ganda, koma di dalam kutip, dan CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

async function parseDocx(blob: Blob): Promise<OfficePreview> {
  const mammoth = await import("mammoth/mammoth.browser");
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
  return { kind: "docx", html: value };
}

async function parseXlsx(blob: Blob): Promise<OfficePreview> {
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  const workbook = await readXlsxFile(await blob.arrayBuffer());
  const sheets = workbook.map(({ sheet, data }) => ({
    name: sheet,
    rows: data.map((row) => row.map(cellText)),
  }));
  return { kind: "xlsx", sheets };
}

async function parsePptx(blob: Blob): Promise<OfficePreview> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const files = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/i.test(path))
    .sort((left, right) => {
      const leftNumber = Number(left.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      const rightNumber = Number(right.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      return leftNumber - rightNumber;
    });
  const truncated = files.length > MAX_OFFICE_SLIDES;
  const slides = await Promise.all(
    files.slice(0, MAX_OFFICE_SLIDES).map(async (path) => {
      const xml = await zip.file(path)?.async("string");
      if (!xml) return [];
      const document = new DOMParser().parseFromString(xml, "application/xml");
      return Array.from(
        document.getElementsByTagNameNS(
          "http://schemas.openxmlformats.org/drawingml/2006/main",
          "p",
        ),
      )
        .map((paragraph) =>
          Array.from(
            paragraph.getElementsByTagNameNS(
              "http://schemas.openxmlformats.org/drawingml/2006/main",
              "t",
            ),
          )
            .map((text) => text.textContent ?? "")
            .join(""),
        )
        .filter(Boolean);
    }),
  );
  return { kind: "pptx", slides, truncated };
}

/** Parser Office sengaja tidak diimpor sampai panel preview benar-benar dibuka. */
export async function parseOfficePreview(
  kind: Extract<PreviewKind, "docx" | "xlsx" | "csv" | "pptx">,
  blob: Blob,
): Promise<OfficePreview> {
  if (kind === "docx") return parseDocx(blob);
  if (kind === "xlsx") return parseXlsx(blob);
  if (kind === "csv")
    return { kind: "csv", sheets: [{ name: "CSV", rows: parseCsv(await blob.text()) }] };
  return parsePptx(blob);
}

/** Teks polos dari dokumen Office yang sudah diurai untuk aksi "Copy text" (25c.4, T5). */
export function officePreviewText(preview: OfficePreview): string {
  if (preview.kind === "docx") {
    if (typeof DOMParser !== "undefined") {
      const doc = new DOMParser().parseFromString(preview.html, "text/html");
      return (doc.body.textContent ?? "").trim();
    }
    return preview.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  if (preview.kind === "xlsx" || preview.kind === "csv") {
    return preview.sheets
      .map((sheet) => {
        const body = sheet.rows.map((row) => row.join("\t")).join("\n");
        return preview.sheets.length > 1 ? `${sheet.name}\n${body}` : body;
      })
      .join("\n\n")
      .trim();
  }
  return preview.slides
    .map((paragraphs, index) => `Slide ${index + 1}\n${paragraphs.join("\n")}`)
    .join("\n\n")
    .trim();
}
