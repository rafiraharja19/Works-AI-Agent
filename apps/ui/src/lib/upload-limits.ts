/**
 * Batas file chat (Fase 2 rencana penyimpanan file).
 *
 * - MAX_RAW_FILE_BYTES: file mentah yang boleh dilampirkan di composer. Di atas ini ditolak
 *   langsung (toast) karena kompres di browser tidak realistis.
 * - MAX_PROCESS_FILE_BYTES: file yang boleh DIPROSES AI. HARUS sama dengan `MAX_UPLOAD_FILE_MB`
 *   di backend (`upload_limits.py`, default 10). File 10-50 MB boleh dilampirkan tetapi disorot
 *   "terlalu besar" dan memblokir pengiriman sampai dikompres/dihapus (kompres otomatis di composer
 *   menyusul di fase berikutnya).
 * - MAX_FILES_PER_MESSAGE: HARUS sama dengan `MAX_FILES_PER_MESSAGE` backend (default 5).
 */
export const MB = 1024 * 1024;
export const MAX_RAW_FILE_BYTES = 50 * MB;
export const MAX_PROCESS_FILE_BYTES = 10 * MB;
export const MAX_FILES_PER_MESSAGE = 5;

/** Tipe yang dapat diproses oleh chat. Dipakai juga oleh atribut `accept` picker. */
export const CHAT_ATTACHMENT_ACCEPT = [
  "image/*",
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
].join(",");

export type AttachmentIssue = "too_large";

export function issueForFile(file: File): AttachmentIssue | undefined {
  return file.size > MAX_PROCESS_FILE_BYTES ? "too_large" : undefined;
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
