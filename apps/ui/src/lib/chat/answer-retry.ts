/** Jawaban kartu yang gagal diproses dicoba ulang otomatis sebelum tombol Retry manual muncul (14b.16). */
export const ANSWER_RETRY_LIMIT = 3;
export const ANSWER_RETRY_DELAY_MS = 3000;

export type AnswerRetryResult = "sent" | "exhausted" | "stopped";

export async function deliverAnswerWithRetry(hooks: {
  /** Satu percobaan mengirim jawaban; true bila berhasil. */
  run: () => Promise<boolean>;
  /** True bila pengguna membatalkan atau berpindah percakapan: berhenti tanpa memunculkan Retry. */
  shouldStop: () => boolean;
  /** Dipanggil sebelum menunggu; `attempt` mulai dari 1. */
  onWait: (attempt: number) => void;
  /** Dipanggil tepat sebelum percobaan ulang dijalankan. */
  onResume: () => void;
  sleep?: (ms: number) => Promise<void>;
}): Promise<AnswerRetryResult> {
  const sleep = hooks.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  if (await hooks.run()) return "sent";
  for (let attempt = 1; attempt <= ANSWER_RETRY_LIMIT; attempt += 1) {
    if (hooks.shouldStop()) return "stopped";
    hooks.onWait(attempt);
    await sleep(ANSWER_RETRY_DELAY_MS);
    if (hooks.shouldStop()) return "stopped";
    hooks.onResume();
    if (await hooks.run()) return "sent";
  }
  return hooks.shouldStop() ? "stopped" : "exhausted";
}
