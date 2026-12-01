import { apiJson } from "@/lib/api";
import { notify } from "@/lib/notify";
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

interface PickerPollFile {
  id: string;
  name: string;
  /** Backend `drive_picker.py` mengembalikan `mime_type` & `size` (snake_case); terima camelCase juga demi kompatibilitas. */
  mime_type?: string;
  size?: number | null;
  mimeType?: string;
  sizeBytes?: number | null;
}

interface PickerPoll {
  status: "pending" | "opened" | "picked" | "cancelled" | "expired" | "error";
  files: PickerPollFile[];
  error: { code: string; message: string } | null;
}

export const PICKER_POLL_MS = 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Buka Picker Google (halaman loopback dilayani backend; di Electron diteruskan ke browser sistem) lalu tunggu pilihan.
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
  // Electron meneruskannya ke browser sistem lewat shell.openExternal (setWindowOpenHandler di main.mjs, ADR §10 D-1 b1); peramban biasa membuka tab baru.
  window.open(started.url, "_blank", "noopener,noreferrer");
  notify.action(
    options.mode === "folder"
      ? "Google Drive Picker opened in your browser. Choose a folder there, then return to Works."
      : "Google Drive Picker opened in your browser. Select files there, then return to Works.",
  );

  const path = `/api/google/drive/picker/${encodeURIComponent(started.session_id)}`;
  try {
    for (;;) {
      if (options.signal?.aborted) return [];
      await sleep(PICKER_POLL_MS);
      const poll = await apiJson<PickerPoll>(path);
      if (poll.status === "picked") {
        return poll.files.map((file) => ({
          id: file.id,
          name: file.name,
          mimeType: file.mime_type ?? file.mimeType ?? "",
          sizeBytes: file.size ?? file.sizeBytes ?? undefined,
        }));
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
