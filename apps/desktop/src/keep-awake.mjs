/** Keep-awake (Fase 10): laptop tidak boleh tidur selama ada jalan masuk dari jauh yang menyala (listener remote berjalan atau Telegram terhubung). */

/**
 * @param {{ enabled?: boolean, listener?: { running?: boolean } } | null | undefined} remote  hasil `GET /api/remote`
 * @param {{ enabled?: boolean, running?: boolean } | null | undefined} telegram  hasil `GET /api/telegram`
 * @param {boolean} [manual]  pengguna menyalakan "Keep computer awake" (pengaturan `keepAwake`)
 */
export function needsKeepAwake(remote, telegram, manual = false) {
  return Boolean(manual || (remote?.enabled && remote?.listener?.running) || (telegram?.enabled && telegram?.running));
}
