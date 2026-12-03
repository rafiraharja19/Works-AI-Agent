import { describe, expect, it, vi } from "vitest";
import { ANSWER_RETRY_DELAY_MS, ANSWER_RETRY_LIMIT, answerErrorRetryable, answerErrorStale, answerErrorText, deliverAnswerWithRetry } from "@/lib/chat/answer-retry";

function hooks(results: boolean[], stopAfterRuns = Infinity) {
  let runs = 0;
  const sleep = vi.fn(async (_ms: number) => undefined);
  const onWait = vi.fn();
  const onResume = vi.fn();
  return {
    sleep,
    onWait,
    onResume,
    runs: () => runs,
    h: {
      run: async () => results[Math.min(runs++, results.length - 1)]!,
      shouldStop: () => runs >= stopAfterRuns,
      onWait,
      onResume,
      sleep,
    },
  };
}

describe("deliverAnswerWithRetry", () => {
  it("berhasil pada percobaan pertama: tanpa menunggu", async () => {
    const t = hooks([true]);
    expect(await deliverAnswerWithRetry(t.h)).toBe("sent");
    expect(t.sleep).not.toHaveBeenCalled();
  });

  it("gagal dua kali lalu berhasil: dua kali jeda 3 detik", async () => {
    const t = hooks([false, false, true]);
    expect(await deliverAnswerWithRetry(t.h)).toBe("sent");
    expect(t.sleep.mock.calls.map((call) => call[0])).toEqual([ANSWER_RETRY_DELAY_MS, ANSWER_RETRY_DELAY_MS]);
    expect(t.onWait.mock.calls.map((call) => call[0])).toEqual([1, 2]);
    expect(t.runs()).toBe(3);
  });

  it("gagal terus: 1 percobaan awal + 3 ulang, lalu exhausted (Retry manual muncul)", async () => {
    const t = hooks([false]);
    expect(await deliverAnswerWithRetry(t.h)).toBe("exhausted");
    expect(t.runs()).toBe(1 + ANSWER_RETRY_LIMIT);
    expect(t.sleep).toHaveBeenCalledTimes(ANSWER_RETRY_LIMIT);
    expect(ANSWER_RETRY_DELAY_MS).toBe(3000);
  });

  it("dibatalkan pengguna: berhenti tanpa mencoba lagi", async () => {
    const t = hooks([false], 1);
    expect(await deliverAnswerWithRetry(t.h)).toBe("stopped");
    expect(t.runs()).toBe(1);
    expect(t.sleep).not.toHaveBeenCalled();
  });

  it("galat permanen: tidak diulang sama sekali", async () => {
    const t = hooks([false]);
    expect(await deliverAnswerWithRetry({ ...t.h, retryable: () => false })).toBe("failed");
    expect(t.runs()).toBe(1);
    expect(t.sleep).not.toHaveBeenCalled();
  });

  it("galat sementara: tetap diulang 3 kali", async () => {
    const t = hooks([false]);
    expect(await deliverAnswerWithRetry({ ...t.h, retryable: () => true })).toBe("exhausted");
    expect(t.runs()).toBe(1 + ANSWER_RETRY_LIMIT);
  });
});

describe("answerError*", () => {
  const cases: Array<[string | undefined, string, boolean]> = [
    ["provider_unconfigured", "Works isn't connected to an AI provider. Finish setup in Settings, then Retry.", false],
    ["provider_rejected", "Your AI provider rejected the API key. Check it in Settings, then Retry.", false],
    ["provider_permission_denied", "Your AI provider denied access. Check that the API is enabled for your project and region, then Retry.", false],
    ["model_not_found", "The selected model was not found. Choose another model in Settings, then Retry.", false],
    ["provider_bad_request", "Your AI provider rejected the request. Check the selected model in Settings, then Retry.", false],
    ["rate_limited", "Your AI provider is rate limiting requests. Wait a moment, then Retry.", true],
    ["provider_unavailable", "Couldn't reach your AI provider. Check your connection, then Retry.", true],
    ["network", "Couldn't reach your AI provider. Check your connection, then Retry.", true],
    ["unknown", "Couldn't send your answer.", true],
    ["resume_in_progress", "Couldn't send your answer.", true],
    ["http_503", "Couldn't send your answer.", true],
    ["pending_branch_changed", "This request is no longer valid.", false],
    ["http_404", "This request is no longer valid.", false],
    ["rule_pattern_rejected", "This pattern can't be saved. Edit it and try again.", false],
    ["rule_pattern_mismatch", "The pattern does not match the action on this card.", false],
    ["rule_not_allowed", "This action can't be covered by a rule.", false],
    ["approval_not_found", "This request is no longer valid.", false],
    ["approval_expired", "This request is no longer valid.", false],
    ["approval_args_changed", "This request is no longer valid.", false],
    ["approval_already_answered", "This request is no longer valid.", false],
    [undefined, "Couldn't send your answer.", true],
  ];
  it.each(cases)("%s: teks dan ulang otomatis", (code, text, retryable) => {
    expect(answerErrorText(code)).toBe(text);
    expect(answerErrorRetryable(code ?? "unknown")).toBe(retryable);
  });

  it("hanya kartu tak berlaku yang menyembunyikan Retry", () => {
    expect(answerErrorStale("http_409")).toBe(true);
    expect(answerErrorStale("provider_rejected")).toBe(false);
  });
});
