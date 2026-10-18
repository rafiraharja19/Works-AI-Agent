import assert from "node:assert/strict";
import { attachTriggerKind, researchModeState } from "../src/lib/files/attach-modes.ts";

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

assert.deepEqual(
  researchModeState({ available: false, selected: true, disabled: false, streaming: false }),
  { visible: false, checked: true, disabled: false, removable: true },
);
assert.deepEqual(
  researchModeState({ available: true, selected: true, disabled: false, streaming: false }),
  { visible: true, checked: true, disabled: false, removable: true },
);
assert.deepEqual(
  researchModeState({ available: true, selected: true, disabled: false, streaming: true }),
  { visible: true, checked: true, disabled: true, removable: false },
);
assert.deepEqual(
  researchModeState({ available: true, selected: false, disabled: true, streaming: false }),
  { visible: true, checked: false, disabled: true, removable: false },
);
assert.deepEqual(
  researchModeState({ available: true, selected: true, disabled: true, streaming: false }),
  { visible: true, checked: true, disabled: false, removable: true },
);

console.log("test-attach-modes: OK");
