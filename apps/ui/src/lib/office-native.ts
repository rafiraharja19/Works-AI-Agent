/** Pemuat bersama tampilan asli Office (34.19b). Pustaka dimuat malas per format oleh penampilnya. */
import { detectDelimiter, type Delimiter } from "@/lib/delimited";

const MiB = 1024 * 1024;
export const MAX_DOCX_PAGES = 200;

/** Opsi muat untuk ketiga format; batas ketat supaya zip bom tidak menghabiskan memori (uji 34.19a §6). */
export function nativeOptions() {
  return {
    resourceLimits: { maxArchiveEntryBytes: 32 * MiB, maxTotalInflatedBytes: 96 * MiB },
    xlsxWorksheetLimits: { maxRows: 200_000, maxCells: 2_000_000, maxOwnedUtf8Bytes: 128 * MiB, maxJsonBytes: 256 * MiB },
    regionalFormat: navigator.language,
    enableHyperlinks: false,
  };
}

export async function csvDelimiter(blob: Blob): Promise<Delimiter> {
  return detectDelimiter(await blob.slice(0, 64 * 1024).text());
}

// Batas XML tampilan lama (dulu `MAX_PARSED` di desktop/src/file-media.mjs): di atasnya pengurai utas utama membekukan jendela.
const SIMPLE_VIEW_LIMITS = {
  docx: [2 * MiB, /^word\/document\.xml$/i],
  xlsx: [6 * MiB, /^xl\/(worksheets\/[^/]+|sharedStrings)\.xml$/i],
  pptx: [2 * MiB, /^ppt\/slides\/slide\d+\.xml$/i],
} as const;

/** Ukuran menurut central directory, tanpa membuka entri. Zip rusak dianggap kecil supaya pengurainya yang melapor. */
export async function tooBigForSimpleView(kind: "docx" | "xlsx" | "pptx", blob: Blob): Promise<boolean> {
  const { unzipSync } = await import("fflate");
  const [limit, part] = SIMPLE_VIEW_LIMITS[kind];
  let total = 0;
  try {
    unzipSync(new Uint8Array(await blob.arrayBuffer()), {
      filter: (file) => {
        if (part.test(file.name)) total += file.originalSize;
        return false;
      },
    });
  } catch {
    return false;
  }
  return total > limit;
}
