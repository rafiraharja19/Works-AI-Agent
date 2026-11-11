export const NOTIFICATION_FOCUS_EVENT = "works:notification-focus";

/** Bersihkan markdown dasar dari teks jawaban & potong jadi cuplikan pendek. */
export function truncateAnswerSnippet(text: string, maxLen = 80): string {
  const stripped = text
    .replace(/[`*_#>~[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, maxLen - 1).trimEnd()}…`;
}
