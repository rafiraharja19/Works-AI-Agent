const GOOGLE_APPS_PREFIX = "application/vnd.google-apps.";

export interface ExportTarget {
  mime: string;
  ext: string;
}

/**
 * Berkas Google-native tidak dapat diunduh langsung; harus diekspor. Target dipilih agar cocok dengan
 * tipe yang didukung chat (`CHAT_ATTACHMENT_ACCEPT`): OOXML untuk Docs/Sheets/Slides.
 */
const EXPORTS: Record<string, ExportTarget> = {
  [`${GOOGLE_APPS_PREFIX}document`]: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: "docx",
  },
  [`${GOOGLE_APPS_PREFIX}spreadsheet`]: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ext: "xlsx",
  },
  [`${GOOGLE_APPS_PREFIX}presentation`]: {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ext: "pptx",
  },
  [`${GOOGLE_APPS_PREFIX}drawing`]: { mime: "image/png", ext: "png" },
};

export function isGoogleNative(mimeType: string): boolean {
  return mimeType.startsWith(GOOGLE_APPS_PREFIX);
}

/** Target ekspor, atau `null` bila jenis Google-native ini tidak bisa diekspor (folder, form, peta, ...). */
export function exportTarget(mimeType: string): ExportTarget | null {
  return EXPORTS[mimeType] ?? null;
}

/** MIME Google-native yang bisa diekspor; dipakai Picker agar file itu ikut tampil. */
export function exportableNativeMimeTypes(): string[] {
  return Object.keys(EXPORTS);
}

/** Pastikan nama berakhiran `.ext` (tanpa menggandakan bila sudah ada). */
export function withExtension(name: string, ext: string): string {
  const suffix = `.${ext}`;
  return name.toLowerCase().endsWith(suffix) ? name : `${name}${suffix}`;
}
