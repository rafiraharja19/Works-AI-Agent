import { GoogleDriveIcon } from "@/components/files/google-drive-icon";
import { MAX_RAW_FILE_BYTES } from "@/lib/upload-limits";
import { downloadFile, getFileMeta } from "../google/drive-api";
import { withExtension } from "../google/mime";
import { openPicker, type PickedDriveFile } from "../google/picker";
import { ensureGoogleStatus, isDriveConfigured } from "../google/status";
import { FileSourceError, type FileSource, type PickOptions } from "../types";

/** Unduh satu berkas lewat proxy backend lalu bungkus sebagai File. Berkas native sudah diekspor server ke OOXML/PNG. */
async function fetchAsFile(item: PickedDriveFile): Promise<File> {
  const meta = await getFileMeta(item.id);
  if (meta.native && !meta.export) throw new FileSourceError("unavailable");
  // Ukuran diketahui dari metadata: tolak SEBELUM mengunduh.
  if (!meta.native && meta.size !== undefined && meta.size > MAX_RAW_FILE_BYTES) throw new FileSourceError("too_large");

  const blob = await downloadFile(meta.id);
  if (blob.size > MAX_RAW_FILE_BYTES) throw new FileSourceError("too_large");
  if (meta.native && meta.export) return new File([blob], withExtension(meta.name, meta.export.ext), { type: meta.export.mime });
  return new File([blob], meta.name, { type: meta.mimeType || blob.type });
}

async function pickFromDrive({ accept, multiple = true, maxFiles, onProgress, onSkipped }: PickOptions): Promise<File[]> {
  const picked = await openPicker({ mode: "files", accept, multiple, maxFiles });
  if (picked.length === 0) return [];

  const files: File[] = [];
  onProgress?.(0, picked.length);
  for (const [index, item] of picked.entries()) {
    try {
      files.push(await fetchAsFile(item));
    } catch (error) {
      // Sign-in tidak sah berlaku untuk semua berkas: hentikan. Lainnya: lewati satu berkas saja.
      if (!(error instanceof FileSourceError) || error.code === "auth") throw error;
      onSkipped?.(item.name, error);
    }
    onProgress?.(index + 1, picked.length);
  }
  return files;
}

/** Google Drive lewat Picker di browser sistem. Berkas diunduh lewat proxy backend; renderer tidak memegang token. */
export const driveSource: FileSource = {
  id: "drive",
  label: "Google Drive",
  icon: GoogleDriveIcon,
  available: isDriveConfigured,
  preload: () => ensureGoogleStatus(),
  pick: pickFromDrive,
};
