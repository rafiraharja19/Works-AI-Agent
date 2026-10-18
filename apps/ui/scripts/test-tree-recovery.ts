import assert from "node:assert/strict";
import { test } from "node:test";
import { nextRecoveryDelay, TREE_RECOVERY_DELAYS_MS } from "../src/lib/chat/tree-recovery.ts";

test("jeda bertahap lalu habis", () => {
  assert.equal(nextRecoveryDelay(0), 1000);
  assert.equal(nextRecoveryDelay(1), 2000);
  assert.equal(nextRecoveryDelay(TREE_RECOVERY_DELAYS_MS.length - 1), 15000);
  assert.equal(nextRecoveryDelay(TREE_RECOVERY_DELAYS_MS.length), null);
});

test("indeks tidak valid dianggap habis", () => {
  assert.equal(nextRecoveryDelay(-1), null);
  assert.equal(nextRecoveryDelay(1.5), null);
  assert.equal(nextRecoveryDelay(Number.NaN), null);
});
