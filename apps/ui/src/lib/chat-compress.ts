/**
 * Kompres berbasis KEBIJAKAN untuk lampiran chat (Fase 3 rencana penyimpanan file).
 *
 * Bukan pengejar target: gambar/PDF diperkecil ke pengaturan bawaan yang terbukti terbaca
 * (lihat Docs/kalibrasi-kompres/HASIL.md), lalu turun bertahap HANYA bila masih di atas batas
 * proses, tidak pernah di bawah batas bawah, dan tidak pernah mengembalikan hasil yang lebih
 * besar dari aslinya. Ukuran akhir dipakai sebagai validasi terima/tolak.
 */
import {
  classifyPdfDocument,
  detectKind,
  loadPdfjsDocument,
  pdfHasEncryption,
  renderPdfPass,
} from "@/lib/compress";
import { MAX_PROCESS_FILE_BYTES } from "@/lib/upload-limits";

export type ChatCompressResult = {
  file: File;
  /** true bila `file` sudah berada di bawah batas proses. */
  ok: boolean;
  /** true bila isi berkas diubah (bukan file asli). */
  changed: boolean;
  note: string;
};

type Step = { maxSide: number; quality: number };
type PdfStep = { scale: number; quality: number };

/** Bawaan lalu batas bawah (gambar >= 1600 px & q0,6). */
const IMAGE_STEPS: Step[] = [
  { maxSide: 2048, quality: 0.8 },
  { maxSide: 1800, quality: 0.7 },
  { maxSide: 1600, quality: 0.6 },
];
/** 150 DPI q0,7 bawaan; batas bawah 100 DPI q0,6 (skala pdf.js = DPI / 72). */
const PDF_STEPS: PdfStep[] = [
  { scale: 150 / 72, quality: 0.7 },
  { scale: 125 / 72, quality: 0.65 },
  { scale: 100 / 72, quality: 0.6 },
];

function withName(blob: Blob, name: string, type: string): File {
  return new File([blob], name, { type, lastModified: Date.now() });
}

function replaceExt(name: string, ext: string): string {
  return name.includes(".") ? `${name.replace(/\.[^.]+$/, "")}.${ext}` : `${name}.${ext}`;
}

async function encodeImage(bitmap: ImageBitmap, step: Step): Promise<Blob> {
  const longest = Math.max(bitmap.width, bitmap.height);
  const ratio = longest > step.maxSide ? step.maxSide / longest : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas isn't supported in this browser.");
  // JPEG tidak punya alfa: latar putih agar PNG transparan tidak menjadi hitam.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Couldn't create the image."))),
      "image/jpeg",
      step.quality,
    ),
  );
  canvas.width = 1;
  canvas.height = 1;
  return blob;
}

async function compressImageByPolicy(file: File, limit: number): Promise<ChatCompressResult> {
  const bitmap = await createImageBitmap(file);
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    // Sudah kecil dan tidak besar: tidak ada alasan menyentuhnya.
    if (longest <= IMAGE_STEPS[0].maxSide && file.size <= limit) {
      return { file, ok: true, changed: false, note: "The image is already small enough." };
    }
    let best: Blob | null = null;
    for (const step of IMAGE_STEPS) {
      const blob = await encodeImage(bitmap, step);
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= limit) break;
    }
    if (!best || best.size >= file.size) {
      return { file, ok: file.size <= limit, changed: false, note: "The image is already optimal." };
    }
    const out = withName(best, replaceExt(file.name, "jpg"), "image/jpeg");
    return { file: out, ok: out.size <= limit, changed: true, note: "The image was made smaller." };
  } finally {
    bitmap.close();
  }
}

async function compressPdfByPolicy(
  file: File,
  limit: number,
  onProgress?: (note: string) => void,
): Promise<ChatCompressResult> {
  const keep = (note: string): ChatCompressResult => ({
    file,
    ok: file.size <= limit,
    changed: false,
    note,
  });
  if (await pdfHasEncryption(file)) return keep("Encrypted PDFs are not compressed.");

  const { pdfjs, loadingTask, doc } = await loadPdfjsDocument(file);
  try {
    const kind = await classifyPdfDocument(pdfjs, doc);
    // PDF teks: tidak dirasterisasi (merusak teks). Kecil sudah cukup; besar hanya bisa lossless.
    if (kind === "text") {
      if (file.size <= limit) return keep("The text PDF was kept as is.");
      const { PDFDocument } = await import("pdf-lib");
      const source = new Uint8Array(await file.arrayBuffer());
      const pdf = await PDFDocument.load(source);
      const pages = pdf.getPageCount();
      const bytes = await pdf.save({ useObjectStreams: true });
      const reopened = await PDFDocument.load(bytes).catch(() => null);
      if (!reopened || reopened.getPageCount() !== pages || bytes.length >= file.size) {
        return keep("This text PDF can't be made smaller without damaging the text.");
      }
      const out = withName(new Blob([bytes as unknown as BlobPart]), file.name, "application/pdf");
      return { file: out, ok: out.size <= limit, changed: true, note: "The text PDF was optimized." };
    }

    // PDF scan/gambar: mulai dari kebijakan bawaan, turun bertahap hanya bila masih > batas.
    let best: Blob | null = null;
    for (const [index, step] of PDF_STEPS.entries()) {
      onProgress?.(`Compressing PDF (${Math.round(step.scale * 72)} DPI)…`);
      const blob = await renderPdfPass(doc, step.scale, step.quality);
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= limit) break;
      if (index === PDF_STEPS.length - 1) break;
    }
    if (!best || best.size >= file.size) return keep("The PDF is already optimal.");
    const out = withName(best, file.name, "application/pdf");
    return { file: out, ok: out.size <= limit, changed: true, note: "The PDF was made smaller." };
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Siapkan satu lampiran untuk dikirim ke AI. Tidak pernah melempar untuk file yang tidak
 * didukung: file dikembalikan apa adanya dan `ok` hanya bergantung pada ukuran.
 */
export async function compressForChat(
  file: File,
  opts: { limit?: number; onProgress?: (note: string) => void } = {},
): Promise<ChatCompressResult> {
  const limit = opts.limit ?? MAX_PROCESS_FILE_BYTES;
  const kind = detectKind(file);
  try {
    if (kind === "image") return await compressImageByPolicy(file, limit);
    if (kind === "pdf") return await compressPdfByPolicy(file, limit, opts.onProgress);
  } catch (error) {
    const note = error instanceof Error ? error.message : "Compression failed.";
    return { file, ok: file.size <= limit, changed: false, note };
  }
  return { file, ok: file.size <= limit, changed: false, note: "This file type is not compressed." };
}
