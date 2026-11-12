import { describe, expect, it, vi } from "vitest";
import { ANSWER_RETRY_DELAY_MS, ANSWER_RETRY_LIMIT, deliverAnswerWithRetry } from "@/lib/chat/answer-retry";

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
});
