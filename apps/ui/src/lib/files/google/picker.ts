import { apiJson } from "@/lib/api";
import { FileSourceError } from "../types";
import { toFileError } from "./drive-api";

/** Hasil Picker: hanya metadata; token tidak pernah sampai ke renderer (ADR §10 D-1/D-2). */
export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

interface PickerStart {
  session_id: string;
  url: string;
  expires_in: number;
}

interface PickerPoll {
  status: "pending" | "opened" | "picked" | "cancelled" | "expired" | "error";
  files: Array<{ id: string; name: string; mimeType?: string; sizeBytes?: number | null }>;
  error: { code: string; message: string } | null;
}

export const PICKER_POLL_MS = 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Buka Picker Google (halaman loopback dilayani backend; di Electron jendela modal Works) lalu tunggu pilihan.
 * Dibatalkan, kedaluwarsa, atau ditutup tanpa memilih => `[]`. Gagal => `FileSourceError`.
 */
export async function openPicker(options: {
  mode: "files" | "folder";
  accept?: string;
  multiple?: boolean;
  maxFiles?: number;
  signal?: AbortSignal;
}): Promise<PickedDriveFile[]> {
  let started: PickerStart;
  try {
    started = await apiJson<PickerStart>("/api/google/drive/picker", {
      method: "POST",
      json: { mode: options.mode, accept: options.accept ?? null, multiple: options.multiple ?? true, max_files: options.maxFiles ?? null },
    });
  } catch (error) {
    throw toFileError(error);
  }
  // Electron membukanya sebagai jendela modal Picker di dalam Works (setWindowOpenHandler di main.mjs, drive-picker.mjs); peramban biasa membuka tab baru.
  window.open(started.url, "_blank", "noopener,noreferrer");

  const path = `/api/google/drive/picker/${encodeURIComponent(started.session_id)}`;
  try {
    for (;;) {
      if (options.signal?.aborted) return [];
      await sleep(PICKER_POLL_MS);
      const poll = await apiJson<PickerPoll>(path);
      if (poll.status === "picked") {
        return poll.files.map((file) => ({ id: file.id, name: file.name, mimeType: file.mimeType ?? "", sizeBytes: file.sizeBytes ?? undefined }));
      }
      if (poll.status === "cancelled" || poll.status === "expired") return [];
      if (poll.status === "error") {
        throw new FileSourceError(poll.error?.code === "picker_error" ? "unavailable" : "auth", poll.error?.message);
      }
    }
  } catch (error) {
    throw toFileError(error);
  } finally {
    // Sesi yang masih terbuka (mis. dibatalkan lewat signal) ditutup; sesi selesai sudah tidak ada: abaikan galat.
    void apiJson(path, { method: "DELETE" }).catch(() => undefined);
  }
}
