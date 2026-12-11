/**
 * Batas file chat (Fase 2 rencana penyimpanan file).
 *
 * - MAX_RAW_FILE_BYTES: file mentah yang boleh dilampirkan di composer. Di atas ini ditolak
 *   langsung (toast) karena kompres di browser tidak realistis.
 * - MAX_PROCESS_FILE_BYTES: file yang boleh DIPROSES AI. HARUS sama dengan `MAX_UPLOAD_FILE_MB`
 *   di backend (`upload_limits.py`, default 10). File 10-50 MB boleh dilampirkan tetapi disorot
 *   "terlalu besar" dan memblokir pengiriman sampai dikompres/dihapus (kompres otomatis di composer
 *   menyusul di fase berikutnya).
 * - MAX_FILES_PER_MESSAGE: HARUS sama dengan `MAX_FILES_PER_MESSAGE` backend (default 20).
 */
export const MB = 1024 * 1024;
export const MAX_RAW_FILE_BYTES = 50 * MB;
export const MAX_PROCESS_FILE_BYTES = 10 * MB;
export const MAX_FILES_PER_MESSAGE = 20;
/** Total ukuran semua lampiran satu pesan: HARUS sama dengan `MAX_UPLOAD_REQUEST_MB` backend (default 60). */
export const MAX_UPLOAD_REQUEST_BYTES = 60 * MB;
/** Audio dan video: HARUS sama dengan `MAX_MEDIA_FILE_MB` backend (default 25). Tidak dikompres di browser. */
export const MAX_MEDIA_FILE_BYTES = 25 * MB;

const MEDIA_EXTENSIONS = [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".flac", ".opus", ".mp4", ".m4v", ".mov", ".webm", ".mkv"];

/** Audio atau video, menurut tipe MIME atau (bila tipe kosong) ekstensi. */
export function isMediaFile(file: Pick<File, "name" | "type">): boolean {
  if (file.type.startsWith("audio/") || file.type.startsWith("video/")) return true;
  const name = file.name.toLowerCase();
  return MEDIA_EXTENSIONS.some((extension) => name.endsWith(extension));
}

/** Batas ukuran yang boleh diproses AI untuk berkas ini: 25 MB untuk audio/video, 10 MB untuk lainnya. */
export function maxProcessBytes(file: Pick<File, "name" | "type">): number {
  return isMediaFile(file) ? MAX_MEDIA_FILE_BYTES : MAX_PROCESS_FILE_BYTES;
}

/** Tipe yang dapat diproses oleh chat. Dipakai juga oleh atribut `accept` picker. */
export const CHAT_ATTACHMENT_ACCEPT = [
  "image/*",
  "audio/*",
  "video/*",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt",
  ".md",
  ".csv",
  ".docx",
  ".xlsx",
  ".pptx",
  ...MEDIA_EXTENSIONS,
].join(",");

export type AttachmentIssue = "too_large";

export function issueForFile(file: File): AttachmentIssue | undefined {
  return file.size > maxProcessBytes(file) ? "too_large" : undefined;
}

/** "12,4" (satu desimal di bawah 10, bulat di atasnya) untuk label ukuran. */
export function formatMB(bytes: number): string {
  const value = bytes / MB;
  return value >= 10 ? String(Math.round(value)) : (Math.round(value * 10) / 10).toString();
}

/** Ukuran berkas untuk ditampilkan dengan satuan yang sesuai (B/KB/MB). */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${formatMB(bytes)} MB`;
}

/** Gerbang UI untuk tempat lampiran tanpa kompresi (Side Chat): jumlah, ukuran per berkas, dan total per pesan.
 * Mengembalikan berkas yang lolos dan satu pesan galat per penolakan (untuk toast). */
export function gateAttachFiles(current: File[], picked: File[]): { accepted: File[]; errors: string[] } {
  const accepted: File[] = [];
  const errors: string[] = [];
  let bytes = current.reduce((sum, file) => sum + file.size, 0);
  for (const file of picked) {
    if (current.length + accepted.length >= MAX_FILES_PER_MESSAGE) {
      errors.push(`At most ${MAX_FILES_PER_MESSAGE} files per message.`);
      break;
    }
    if (issueForFile(file)) {
      errors.push(`${file.name} is larger than ${maxProcessBytes(file) / MB} MB.`);
    } else if (bytes + file.size > MAX_UPLOAD_REQUEST_BYTES) {
      errors.push(`Attachments are limited to ${MAX_UPLOAD_REQUEST_BYTES / MB} MB in total per message.`);
    } else {
      accepted.push(file);
      bytes += file.size;
    }
  }
  return { accepted, errors };
}
