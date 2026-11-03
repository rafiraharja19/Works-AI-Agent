import { toast } from "sonner";
import { ApiError } from "@/lib/api";

/**
 * Satu-satunya pintu notifikasi toast di luar Settings (14b.10e-2, keputusan pemilik 2026-11-03):
 * tidak ada toast sukses/info/loading (umpan balik berupa keadaan yang sudah terlihat), galat tetap tampil dan memuat kode,
 * dan Undo tetap ada. ESLint melarang impor `sonner` langsung di luar berkas ini dan `components/settings/*`.
 */

/** Kode galat untuk ditampilkan: `code` backend, kalau tidak ada status HTTP, kalau tidak ada jenis galatnya. */
export function errorCode(cause: unknown): string | null {
  if (cause instanceof ApiError) return cause.code ?? (cause.status ? `HTTP ${cause.status}` : cause.kind);
  return null;
}

export const notify = {
  /** Toast galat; `cause` (galat yang ditangkap) menambahkan kode di belakang pesan, atau `code` eksplisit. */
  error(message: string, options?: { cause?: unknown; code?: string | null; id?: string | number }) {
    const code = options?.code ?? errorCode(options?.cause);
    return toast.error(code ? `${message} (${code})` : message, options?.id !== undefined ? { id: options.id } : undefined);
  },
  /** Toast dengan tombol Undo. */
  undo(message: string, options: { label: string; onClick: () => void; description?: string; duration?: number; id?: string | number }) {
    const { label, onClick, ...rest } = options;
    return toast(message, { ...rest, action: { label, onClick } });
  },
};
