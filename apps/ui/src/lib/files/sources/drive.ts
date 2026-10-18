import { GoogleDriveIcon } from "@/components/files/google-drive-icon";
import { MAX_RAW_FILE_BYTES } from "@/lib/upload-limits";
import { getAccessToken } from "../google/auth";
import { isPickerConfigured } from "../google/config";
import { downloadFile, exportFile, getFileMeta } from "../google/drive-api";
import { preloadGoogle } from "../google/loader";
import { exportTarget, isGoogleNative, withExtension } from "../google/mime";
import { openPicker, type PickedDriveFile } from "../google/picker";
import { FileSourceError, type FileSource, type PickOptions } from "../types";

/** Unduh satu berkas Drive di browser lalu bungkus sebagai File. Berkas native diekspor ke OOXML/PNG. */
async function fetchAsFile(token: string, item: PickedDriveFile): Promise<File> {
  const meta = await getFileMeta(token, item.id);

  if (isGoogleNative(meta.mimeType)) {
    const target = exportTarget(meta.mimeType);
    if (!target) throw new FileSourceError("unavailable");
    const blob = await exportFile(token, meta.id, target.mime);
    if (blob.size > MAX_RAW_FILE_BYTES) throw new FileSourceError("too_large");
    return new File([blob], withExtension(meta.name, target.ext), { type: target.mime });
  }

  // Ukuran diketahui dari metadata: tolak SEBELUM mengunduh agar tidak menarik berkas raksasa.
  if (meta.size !== undefined && meta.size > MAX_RAW_FILE_BYTES) {
    throw new FileSourceError("too_large");
  }
  const blob = await downloadFile(token, meta.id);
  return new File([blob], meta.name, { type: meta.mimeType || blob.type });
}

async function pickFromDrive({
  accept,
  multiple = true,
  maxFiles,
  onProgress,
  onSkipped,
}: PickOptions): Promise<File[]> {
  // Token pertama, langsung dari rantai klik (popup consent butuh gestur pengguna).
  const token = await getAccessToken({ interactive: true });
  const picked = await openPicker({ accept, multiple, maxFiles, token });
  if (picked.length === 0) return [];

  const files: File[] = [];
  onProgress?.(0, picked.length);
  for (const [index, item] of picked.entries()) {
    try {
      files.push(await fetchAsFile(token, item));
    } catch (error) {
      // Token tidak sah berlaku untuk semua berkas: hentikan. Lainnya: lewati satu berkas saja.
      if (!(error instanceof FileSourceError) || error.code === "auth") throw error;
      onSkipped?.(item.name, error);
    }
    onProgress?.(index + 1, picked.length);
  }
  return files;
}

/** Google Drive lewat Picker. Berkas diunduh langsung di browser; server Works tidak melihat token. */
export const driveSource: FileSource = {
  id: "drive",
  labelKey: "files.source.drive",
  icon: GoogleDriveIcon,
  available: isPickerConfigured,
  preload: preloadGoogle,
  pick: pickFromDrive,
};
