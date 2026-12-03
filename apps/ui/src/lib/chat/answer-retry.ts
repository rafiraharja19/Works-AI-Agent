/** Jawaban kartu yang gagal diproses dicoba ulang otomatis sebelum tombol Retry manual muncul (14b.16). */
export const ANSWER_RETRY_LIMIT = 3;
export const ANSWER_RETRY_DELAY_MS = 3000;

export type AnswerRetryResult = "sent" | "exhausted" | "stopped" | "failed";

/** Kartu sudah tidak berlaku: mengulang tidak akan pernah berhasil dan tombol Retry disembunyikan. */
const STALE_CODES = new Set(["pending_branch_changed", "invalid_answer", "http_404", "http_400", "http_409", "http_422", "approval_not_found", "approval_expired", "approval_args_changed", "approval_already_answered"]);
const RULE_CODES: Record<string, string> = {
  rule_pattern_rejected: "This pattern can't be saved. Edit it and try again.",
  rule_pattern_mismatch: "The pattern does not match the action on this card.",
  rule_not_allowed: "This action can't be covered by a rule.",
};
const PERMANENT_CODES = new Set(["provider_unconfigured", "provider_rejected", "provider_permission_denied", "model_not_found", "provider_bad_request", ...Object.keys(RULE_CODES), ...STALE_CODES]);

/** Ulang otomatis hanya untuk galat sementara: rate_limited, provider_unavailable, network, unknown, resume_in_progress, dan 5xx. */
export const answerErrorRetryable = (code: string): boolean => !PERMANENT_CODES.has(code);
export const answerErrorStale = (code: string | undefined): boolean => code !== undefined && STALE_CODES.has(code);

export function answerErrorText(code: string | undefined): string {
  switch (code) {
    case "provider_unconfigured":
      return "Works isn't connected to an AI provider. Finish setup in Settings, then Retry.";
    case "provider_rejected":
      return "Your AI provider rejected the API key. Check it in Settings, then Retry.";
    case "provider_permission_denied":
      return "Your AI provider denied access. Check that the API is enabled for your project and region, then Retry.";
    case "model_not_found":
      return "The selected model was not found. Choose another model in Settings, then Retry.";
    case "provider_bad_request":
      return "Your AI provider rejected the request. Check the selected model in Settings, then Retry.";
    case "rate_limited":
      return "Your AI provider is rate limiting requests. Wait a moment, then Retry.";
    case "provider_unavailable":
    case "network":
      return "Couldn't reach your AI provider. Check your connection, then Retry.";
    default:
      return answerErrorStale(code) ? "This request is no longer valid." : (RULE_CODES[code ?? ""] ?? "Couldn't send your answer.");
  }
}

export async function deliverAnswerWithRetry(hooks: {
  /** Satu percobaan mengirim jawaban; true bila berhasil. */
  run: () => Promise<boolean>;
  /** True bila pengguna membatalkan atau berpindah percakapan: berhenti tanpa memunculkan Retry. */
  shouldStop: () => boolean;
  /** Dipanggil sebelum menunggu; `attempt` mulai dari 1. */
  onWait: (attempt: number) => void;
  /** Dipanggil tepat sebelum percobaan ulang dijalankan. */
  onResume: () => void;
  /** Dipanggil setelah percobaan gagal; false = galat permanen, langsung "failed" tanpa ulang. */
  retryable?: () => boolean;
  sleep?: (ms: number) => Promise<void>;
}): Promise<AnswerRetryResult> {
  const sleep = hooks.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  if (await hooks.run()) return "sent";
  if (hooks.retryable && !hooks.retryable()) return "failed";
  for (let attempt = 1; attempt <= ANSWER_RETRY_LIMIT; attempt += 1) {
    if (hooks.shouldStop()) return "stopped";
    hooks.onWait(attempt);
    await sleep(ANSWER_RETRY_DELAY_MS);
    if (hooks.shouldStop()) return "stopped";
    hooks.onResume();
    if (await hooks.run()) return "sent";
    if (hooks.retryable && !hooks.retryable()) return "failed";
  }
  return hooks.shouldStop() ? "stopped" : "exhausted";
}
