import { FileSourceError } from "../types";
import { googleConfig } from "./config";
import { loadPicker } from "./loader";
import type { DriveFolder } from "./folder-pref";
import { exportableNativeMimeTypes } from "./mime";

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

/** Picker tidak mengenal wildcard (`image/*`); perluas ke tipe gambar yang umum. */
const WILDCARDS: Record<string, string[]> = {
  "image/*": [
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "image/heic",
    "image/bmp",
  ],
};

/**
 * Ubah nilai atribut `accept` jadi daftar MIME untuk Picker: wildcard diperluas, ekstensi (`.pdf`)
 * dibuang (tipe MIME-nya sudah ada di daftar), lalu berkas Google-native yang bisa diekspor ditambahkan.
 */
export function pickerMimeTypes(accept?: string): string[] {
  const result = new Set<string>();
  for (const token of (accept ?? "").split(",")) {
    const value = token.trim().toLowerCase();
    if (!value || value.startsWith(".")) continue;
    for (const mime of WILDCARDS[value] ?? [value]) {
      if (!mime.endsWith("/*")) result.add(mime);
    }
  }
  // Tanpa filter `accept` => semua tipe tampil (tidak menyempitkan ke Google-native saja).
  if (result.size === 0) return [];
  exportableNativeMimeTypes().forEach((mime) => result.add(mime));
  return [...result];
}

/** Buka Google Picker. Dibatalkan/ditutup => `[]`. Jumlah pilihan dipotong ke `maxFiles`. */
export async function openPicker({
  accept,
  multiple = true,
  maxFiles,
  token,
}: {
  accept?: string;
  multiple?: boolean;
  maxFiles?: number;
  token: string;
}): Promise<PickedDriveFile[]> {
  await loadPicker();
  const picker = window.google?.picker;
  if (!picker) throw new FileSourceError("unavailable");
  const { pickerApiKey, appId } = googleConfig();

  const view = new picker.DocsView(picker.ViewId.DOCS);
  view.setIncludeFolders(false);
  const mimeTypes = pickerMimeTypes(accept);
  if (mimeTypes.length) view.setMimeTypes(mimeTypes.join(","));

  return new Promise<PickedDriveFile[]>((resolve) => {
    let builder = new picker.PickerBuilder()
      .setAppId(appId)
      .setOAuthToken(token)
      .setDeveloperKey(pickerApiKey)
      .addView(view)
      .setCallback((data) => {
        const action = data[picker.Response.ACTION];
        if (action === picker.Action.CANCEL) return resolve([]);
        if (action !== picker.Action.PICKED) return; // LOADED dan aksi lain diabaikan
        const documents = (data[picker.Response.DOCUMENTS] as Record<string, unknown>[]) ?? [];
        const picked = documents.map((doc) => ({
          id: String(doc[picker.Document.ID]),
          name: String(doc[picker.Document.NAME]),
          mimeType: String(doc[picker.Document.MIME_TYPE]),
          sizeBytes:
            doc[picker.Document.SIZE_BYTES] === undefined
              ? undefined
              : Number(doc[picker.Document.SIZE_BYTES]),
        }));
        resolve(maxFiles === undefined ? picked : picked.slice(0, Math.max(0, maxFiles)));
      });
    if (multiple) builder = builder.enableFeature(picker.Feature.MULTISELECT_ENABLED);
    builder.build().setVisible(true);
  });
}

/** Pilih satu folder tujuan di Drive. Dibatalkan/ditutup => `null`. */
export async function pickFolder({ token }: { token: string }): Promise<DriveFolder | null> {
  await loadPicker();
  const picker = window.google?.picker;
  if (!picker) throw new FileSourceError("unavailable");
  const { pickerApiKey, appId } = googleConfig();

  const view = new picker.DocsView(picker.ViewId.FOLDERS);
  view.setIncludeFolders(true);
  view.setSelectFolderEnabled(true);
  view.setMimeTypes("application/vnd.google-apps.folder");

  return new Promise<DriveFolder | null>((resolve) => {
    new picker.PickerBuilder()
      .setAppId(appId)
      .setOAuthToken(token)
      .setDeveloperKey(pickerApiKey)
      .addView(view)
      .setCallback((data) => {
        const action = data[picker.Response.ACTION];
        if (action === picker.Action.CANCEL) return resolve(null);
        if (action !== picker.Action.PICKED) return;
        const [doc] = (data[picker.Response.DOCUMENTS] as Record<string, unknown>[]) ?? [];
        resolve(
          doc
            ? { id: String(doc[picker.Document.ID]), name: String(doc[picker.Document.NAME]) }
            : null,
        );
      })
      .build()
      .setVisible(true);
  });
}
