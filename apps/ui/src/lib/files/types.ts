import type { ComponentType } from "react";

/** Kode galat tunggal untuk semua sumber/tujuan file (pintu masuk dan keluar). */
export type FileErrorCode =
  | "denied"
  | "unavailable"
  | "too_large"
  | "network"
  | "auth"
  | "cancelled";

/** Teks galat untuk pengguna, per kode. */
export const FILE_ERROR_TEXT: Record<FileErrorCode, string> = {
  denied: "Access denied. Check permissions and try again.",
  unavailable: "This file source is not available on this device or browser.",
  too_large: "The file is too large.",
  network: "Network problem. Please try again.",
  auth: "Sign-in failed or was cancelled.",
  cancelled: "Cancelled.",
};

export class FileSourceError extends Error {
  readonly code: FileErrorCode;

  constructor(code: FileErrorCode, message?: string) {
    super(message ?? code);
    this.name = "FileSourceError";
    this.code = code;
  }
}

/** Tujuan penyimpanan file hasil: unduhan lokal dan Google Drive (25d.5). */
export type SinkId = "local" | "drive";

export type SaveResult =
  | { ok: true; url?: string; folderName?: string }
  | { ok: false; code: FileErrorCode };

export interface FileSink {
  readonly id: SinkId;
  /** Opsional: tujuan yang butuh konfigurasi tersembunyi bila `false`. */
  available?(): boolean;
  /**
   * Opsional: dipanggil SINKRON dari handler klik, SEBELUM Blob dibuat (export bisa memakan waktu).
   * Untuk tujuan yang butuh gestur pengguna sebelum Blob siap.
   * Hasilnya diteruskan sebagai `context` ke `save`.
   */
  prepare?(): Promise<unknown>;
  /** Opsional: dipanggil saat menu dibuka agar skrip siap sebelum klik. */
  preload?(): void;
  save(blob: Blob, name: string, context?: unknown): Promise<SaveResult>;
}

/** Sumber file untuk pintu masuk: pemilih lokal, kamera, dan Google Drive. */
export type SourceId = "local" | "camera" | "drive";

export interface PickOptions {
  /** Nilai atribut `accept` (MIME/ekstensi dipisah koma). */
  accept?: string;
  multiple?: boolean;
  /** Sisa slot lampiran; sumber boleh memotong hasil, konsumen tetap memvalidasi. */
  maxFiles?: number;
  /** Sumber yang mengunduh melapor kemajuan: `done` dari `total` berkas. */
  onProgress?: (done: number, total: number) => void;
  /** Satu berkas dilewati (mis. terlalu besar) tanpa membatalkan berkas lain. */
  onSkipped?: (name: string, error: FileSourceError) => void;
}

/**
 * Kontrak sumber file. `pick` HARUS dipanggil sinkron dari handler klik (izin popup/kamera).
 * Dibatalkan pengguna => resolve `[]` (bukan galat). Gagal => throw `FileSourceError`.
 * Validasi ukuran/jumlah/tipe BUKAN tugas sumber; itu milik konsumen (attachChatFile, DropZone).
 */
export interface FileSource {
  readonly id: SourceId;
  readonly label: string;
  readonly icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  available(): boolean;
  /** Opsional: dipanggil saat menu dibuka agar skrip/izin siap sebelum klik pemilihan. */
  preload?(): void;
  /** Opsional: item tetap tampil tetapi nonaktif (mis. kamera saat slot lampiran habis). */
  disabled?(options: PickOptions): boolean;
  pick(options: PickOptions): Promise<File[]>;
}
