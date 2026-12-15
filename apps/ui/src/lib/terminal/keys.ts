/**
 * Aturan tombol terminal (34.5), satu aturan: saat terminal fokus SEMUA tombol masuk ke shell, kecuali
 *  1. Ctrl+Shift+C / Ctrl+Shift+V = salin / tempel (ditangani terminal, tidak dikirim ke shell);
 *  2. pintasan aplikasi yang sudah ada tetap milik aplikasi dan TIDAK dikirim ke shell:
 *     Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+W (tutup tab), Ctrl+\ (split), Ctrl+; (side chat), Ctrl+/ (bantuan), Ctrl+Shift+A.
 * Konsekuensi: Ctrl+W (hapus kata) dan Ctrl+\ (SIGQUIT) tidak sampai ke shell; pakai Ctrl+Backspace untuk hapus kata.
 */
type KeyLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey">;

export function terminalKeyAction(event: KeyLike): "copy" | "paste" | "app" | "shell" {
  if (!event.ctrlKey || event.altKey || event.metaKey) return "shell";
  const key = event.key.toLowerCase();
  if (event.shiftKey && key === "c") return "copy";
  if (event.shiftKey && key === "v") return "paste";
  if (key === "tab") return "app";
  if (!event.shiftKey && (key === "w" || key === "\\" || key === ";" || key === "/")) return "app";
  if (event.shiftKey && key === "a") return "app";
  return "shell";
}
