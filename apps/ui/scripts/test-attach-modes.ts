import assert from "node:assert/strict";
import { attachTriggerKind } from "../src/lib/files/attach-modes.ts";

const triggerCases: Array<[number, number, ReturnType<typeof attachTriggerKind>]> = [
  [0, 0, "none"],
  [0, 1, "menu"],
  [1, 0, "direct"],
  [1, 1, "menu"],
  [2, 0, "menu"],
  [2, 1, "menu"],
];

for (const [sources, modes, expected] of triggerCases) {
  assert.equal(attachTriggerKind(sources, modes), expected, `${sources} sources, ${modes} modes`);
}

console.log("test-attach-modes: OK");
