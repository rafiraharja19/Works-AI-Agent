import { toFileError, uploadFile } from "../google/drive-api";
import { ensureGoogleStatus, getGoogleStatus, isDriveConfigured } from "../google/status";
import type { FileSink } from "../types";
import { sanitizeFileName } from "./local";

/**
 * Simpan ke Drive pemilik (scope `drive.file`) lewat proxy backend. Folder tujuan = "Save destination"
 * di Settings (disimpan di backend); kosong = My Drive. Renderer tidak memegang token.
 */
export const driveSink: FileSink = {
  id: "drive",
  available: isDriveConfigured,
  preload: () => ensureGoogleStatus(),
  async save(blob, name) {
    const folder = getGoogleStatus()?.drive.save_folder ?? null;
    try {
      const file = await uploadFile(blob, sanitizeFileName(name), folder?.id);
      return { ok: true, url: file.webViewLink, folderName: folder?.name };
    } catch (error) {
      return { ok: false, code: toFileError(error).code };
    }
  },
};
