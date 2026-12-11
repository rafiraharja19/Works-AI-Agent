/** Jumlah pekerjaan yang menunggu pengguna dari respons `GET /api/activity?status=waiting&limit=1` (bentuk tak dikenal = 0). */
export function waitingCountFrom(feed) {
  const count = feed?.waiting_count;
  return Number.isInteger(count) && count > 0 ? count : 0;
}

/** Jumlah tugas berjalan dari `GET /api/activity?status=running&limit=1` (`total` = jumlah yang tersaring; bentuk tak dikenal = 0). */
export function runningCountFrom(feed) {
  const count = feed?.total;
  return Number.isInteger(count) && count > 0 ? count : 0;
}

/** Petunjuk tray: jumlah yang menunggu ikut tampil di tooltip, tanpa menimpa petunjuk akses jarak jauh. */
export function trayTooltip({ remoteOn = false, waitingCount = 0 } = {}) {
  const base = remoteOn ? "Works (remote access on)" : "Works";
  return waitingCount > 0 ? `${base} - ${waitingCount} waiting for you` : base;
}

/** Jumlah item Inbox yang masih terbuka (`count` dari `GET /api/inbox`) untuk badge taskbar/dok; bentuk tak dikenal = 0. */
export function inboxCountFrom(inbox) {
  const count = inbox?.count;
  return Number.isInteger(count) && count > 0 ? count : 0;
}
