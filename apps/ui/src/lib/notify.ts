import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { describeError } from "@/lib/describe-error";

/**
 * Satu-satunya pintu notifikasi toast di luar Settings (14b.10e-2, keputusan pemilik 2026-11-03):
 * tidak ada toast sukses/info/loading (umpan balik berupa keadaan yang sudah terlihat), galat tetap tampil dan memuat kode,
 * dan Undo tetap ada. Satu pengecualian (25d.6, spesifikasi): `action` untuk hasil simpan ke Drive dengan aksi Open. ESLint melarang impor `sonner` langsung di luar berkas ini dan `components/settings/*`.
 */

/** Kode galat untuk ditampilkan: `code` backend, kalau tidak ada status HTTP, kalau tidak ada jenis galatnya. */
export function errorCode(cause: unknown): string | null {
  if (cause instanceof ApiError) return cause.code ?? (cause.status ? `HTTP ${cause.status}` : cause.kind);
  return null;
}

/** Durasi toast (L2.8): galat 4 dtk, Undo 5 dtk (mockup `.toast`); Toaster memakai `error` sebagai bawaan. */
export const TOAST_DURATION = { error: 4000, undo: 5000 } as const;

export const notify = {
  /** Toast galat; `cause` (galat yang ditangkap) menambahkan kode di belakang pesan, atau `code` eksplisit. `retry` menambah tautan "Retry". */
  error(message: string, options?: { cause?: unknown; code?: string | null; id?: string | number; retry?: () => void }) {
    const code = options?.code ?? errorCode(options?.cause);
    const hint = options?.cause instanceof ApiError ? describeError(options.cause).hint : null; // saran hanya untuk kode yang dikenal
    const extra = {
      ...(hint ? { description: hint } : {}),
      ...(options?.id !== undefined ? { id: options.id } : {}),
      ...(options?.retry ? { action: { label: "Retry", onClick: options.retry } } : {}),
    };
    return toast.error(code ? `${message} (${code})` : message, Object.keys(extra).length ? extra : undefined);
  },
  /** Toast informasi dengan satu aksi opsional (mis. Open setelah menyimpan ke Drive, Switch ke Team lain). */
  action(
    message: string,
    options?: {
      label?: string;
      onClick?: () => void;
      description?: string;
      duration?: number;
      id?: string | number;
      onDismiss?: () => void;
    },
  ) {
    return toast(message, {
      duration: options?.duration ?? TOAST_DURATION.undo,
      ...(options?.id !== undefined ? { id: options.id } : {}),
      ...(options?.description ? { description: options.description } : {}),
      ...(options?.onDismiss ? { onDismiss: options.onDismiss } : {}),
      ...(options?.label && options.onClick ? { action: { label: options.label, onClick: options.onClick } } : {}),
    });
  },
  /** Toast dengan tombol Undo. */
  undo(message: string, options: { label: string; onClick: () => void; description?: string; duration?: number; id?: string | number }) {
    const { label, onClick, ...rest } = options;
    return toast(message, { duration: TOAST_DURATION.undo, ...rest, action: { label, onClick } });
  },
};
