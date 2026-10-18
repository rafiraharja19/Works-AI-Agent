import { getAccessToken } from "../google/auth";
import { isDriveConfigured } from "../google/config";
import { uploadFile } from "../google/drive-api";
import {
  clearDriveFolder,
  getDriveFolder,
  setDriveFolder,
  type DriveFolder,
} from "../google/folder-pref";
import { preloadGoogle } from "../google/loader";
import { pickFolder } from "../google/picker";
import { FileSourceError, type FileSink } from "../types";
import { sanitizeFileName } from "./local";

/**
 * Simpan ke Drive pengguna (scope `drive.file`) ke folder yang dipilih lewat Picker (diingat di
 * browser ini). Blob diunggah langsung dari browser; server Works tidak terlibat.
 */
export const driveSink: FileSink = {
  id: "drive",
  available: isDriveConfigured,
  preload: preloadGoogle,
  // Token dan folder ditentukan lebih dulu, langsung dari rantai klik; export Blob berjalan paralel.
  async prepare(): Promise<DriveFolder> {
    const token = await getAccessToken({ interactive: true });
    const remembered = getDriveFolder();
    if (remembered) return remembered;
    const picked = await pickFolder({ token });
    if (!picked) throw new FileSourceError("cancelled");
    setDriveFolder(picked);
    return picked;
  },
  async save(blob, name, context) {
    const folder = context as DriveFolder | undefined;
    try {
      // Token sudah ada dari `prepare`; jangan membuka popup lagi (gestur sudah lewat).
      const token = await getAccessToken({ interactive: false });
      const file = await uploadFile(token, blob, sanitizeFileName(name), folder?.id);
      return { ok: true, url: file.webViewLink, folderName: folder?.name };
    } catch (error) {
      const code = error instanceof FileSourceError ? error.code : "unavailable";
      // Folder terhapus/tak lagi bisa diakses: lupakan agar penyimpanan berikutnya meminta folder baru.
      if (folder && (code === "unavailable" || code === "denied")) clearDriveFolder();
      return { ok: false, code };
    }
  },
};

/** Ganti folder tujuan tanpa menyimpan apa pun. Panggil langsung dari handler klik. */
export async function chooseDriveFolder(): Promise<DriveFolder | null> {
  const token = await getAccessToken({ interactive: true });
  const picked = await pickFolder({ token });
  if (picked) setDriveFolder(picked);
  return picked;
}
