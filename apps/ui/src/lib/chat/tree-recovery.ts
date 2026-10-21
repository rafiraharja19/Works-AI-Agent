/**
 * Pemulihan senyap cabang yang basi (`treeStale`): kegagalan sementara (backend lokal baru dimulai ulang, jaringan putus)
 * diulang di latar dengan jeda bertahap, tanpa banner. Banner hanya jadi jaring pengaman setelah semua percobaan habis.
 */
export const TREE_RECOVERY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000] as const;

/** Jeda sebelum percobaan ke-`attempt` (mulai 0), atau null bila percobaan sudah habis. */
export function nextRecoveryDelay(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 0) return null;
  return TREE_RECOVERY_DELAYS_MS[attempt] ?? null;
}
