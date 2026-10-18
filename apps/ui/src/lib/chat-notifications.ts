let permissionRequested = false;

/** Minta izin notifikasi sekali saja, dipanggil dalam gesture klik/Enter user. */
export function requestNotificationPermissionOnce(): void {
  if (typeof Notification === "undefined" || permissionRequested) return;
  permissionRequested = true;
  if (Notification.permission === "default") {
    void Notification.requestPermission();
  }
}

export const NOTIFICATION_FOCUS_EVENT = "works:notification-focus";

/** Tampilkan notifikasi native browser bahwa jawaban AI sudah siap. */
export function notifyResponseReady(params: {
  title: string;
  body: string;
  messageId: string;
}): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const notification = new Notification(params.title, {
    body: params.body,
    tag: `works-bot-${params.messageId}`,
  });
  notification.onclick = () => {
    if (typeof window !== "undefined") {
      window.focus();
      window.dispatchEvent(
        new CustomEvent(NOTIFICATION_FOCUS_EVENT, { detail: { messageId: params.messageId } }),
      );
    }
    notification.close();
  };
}

/** Bersihkan markdown dasar dari teks jawaban & potong jadi cuplikan pendek. */
export function truncateAnswerSnippet(text: string, maxLen = 80): string {
  const stripped = text
    .replace(/[`*_#>~[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, maxLen - 1).trimEnd()}…`;
}
