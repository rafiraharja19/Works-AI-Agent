import assert from "node:assert/strict";
import test from "node:test";
import { isTransientLoadError, withLoadRetry } from "../src/lib/chat/load-retry.ts";

const noSleep = async () => {};

test("galat sementara diulang tepat satu kali lalu berhasil", async () => {
  let calls = 0;
  const result = await withLoadRetry(
    async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("Failed to fetch");
      return "ok";
    },
    { sleep: noSleep },
  );
  assert.equal(result, "ok");
  assert.equal(calls, 2);
});

test("galat sementara yang berulang dilempar setelah satu percobaan ulang", async () => {
  let calls = 0;
  await assert.rejects(
    withLoadRetry(
      async () => {
        calls += 1;
        throw new TypeError("Failed to fetch");
      },
      { sleep: noSleep },
    ),
    /Failed to fetch/,
  );
  assert.equal(calls, 2);
});

test("galat deterministik tidak diulang", async () => {
  for (const message of ["Missing tree metadata", "Incomplete tree schema", "Tree unavailable"]) {
    let calls = 0;
    await assert.rejects(
      withLoadRetry(
        async () => {
          calls += 1;
          throw new Error(message);
        },
        { sleep: noSleep },
      ),
    );
    assert.equal(calls, 1, message);
  }
});

test("klasifikasi galat sementara", () => {
  assert.equal(isTransientLoadError({ message: "JWT expired", code: "PGRST301" }), true);
  assert.equal(isTransientLoadError({ message: "x", status: 503 }), true);
  assert.equal(isTransientLoadError({ message: "x", code: "502" }), true);
  assert.equal(isTransientLoadError(new Error("network timeout")), true);
  assert.equal(isTransientLoadError(new Error("permission denied for table")), false);
  assert.equal(isTransientLoadError(null), false);
  assert.equal(isTransientLoadError("Failed to fetch"), false);
});

test("jeda dipanggil dengan delayMs dan predikat khusus dihormati", async () => {
  const delays: number[] = [];
  let calls = 0;
  const result = await withLoadRetry(
    async () => {
      calls += 1;
      if (calls === 1) throw new Error("Inconsistent active path");
      return calls;
    },
    {
      delayMs: 250,
      sleep: async (ms) => void delays.push(ms),
      isRetryable: (error) => error instanceof Error && error.message === "Inconsistent active path",
    },
  );
  assert.equal(result, 2);
  assert.deepEqual(delays, [250]);
});

test("jeda bawaan 500 ms dan pesan deterministik tidak dianggap sementara", async () => {
  const delays: number[] = [];
  let calls = 0;
  await withLoadRetry(
    async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("Failed to fetch");
    },
    { sleep: async (ms) => void delays.push(ms) },
  );
  assert.deepEqual(delays, [500]);
  assert.equal(isTransientLoadError(new Error("Missing tree metadata")), false);
});
