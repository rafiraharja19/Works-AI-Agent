import type { FileSink } from "../types";

/** Ganti karakter yang tidak boleh ada di nama file (Windows/Unix); kosong -> "file". */
export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "file";
}

/** Unduh lewat anchor sementara. Satu-satunya tempat createObjectURL + anchor-download. */
export const localSink: FileSink = {
  id: "local",
  async save(blob, name) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = sanitizeFileName(name);
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Revoke setelah tick berikutnya, BUKAN langsung setelah click(): browser yang memulai fetch
    // blob URL secara async (mis. Firefox lama) bisa gagal bila URL sudah dicabut sebelum itu jalan.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    return { ok: true };
  },
};
