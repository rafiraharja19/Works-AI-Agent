/** Daftar Tasks (L3.7c): kolom cari + filter status baru muncul bila daftar melebihi ambang ini (pola L3.7a/L4.7c). */
export const LIST_TOOLBAR_MIN = 10;

/** Cocok bila `needle` (sudah huruf kecil, tanpa spasi tepi) ada di salah satu teks; needle kosong = cocok. */
export function matchText(needle: string, ...texts: Array<string | null | undefined>): boolean {
  return !needle || texts.some((text) => (text ?? "").toLowerCase().includes(needle));
}
