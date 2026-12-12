import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Ukuran huruf kustom (`--text-*` di styles.css) harus dikenal sebagai font-size. Tanpa ini `text-footnote` dianggap
 * kelas warna dan menghapus `text-primary-foreground` pada tombol kecil (teks hitam di atas biru, kontras 3,87:1).
 */
const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["large-title", "title", "headline", "body", "callout", "control", "footnote", "caption", "micro", "toolbar-title", "settings-title", "settings-page-desc", "settings-detail", "settings-small", "inline", "initial"] }] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
