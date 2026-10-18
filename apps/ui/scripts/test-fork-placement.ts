import assert from "node:assert/strict";
import test from "node:test";
import { forkPlacement, type ForkPlacement } from "../src/lib/chat/fork-placement.ts";

const cases: Array<{
  role: "user" | "bot";
  hasTreeMessage: boolean;
  botActionBarVisible: boolean;
  expected: ForkPlacement;
}> = [
  { role: "user", hasTreeMessage: false, botActionBarVisible: false, expected: "none" },
  { role: "user", hasTreeMessage: false, botActionBarVisible: true, expected: "none" },
  { role: "user", hasTreeMessage: true, botActionBarVisible: false, expected: "user-row" },
  { role: "user", hasTreeMessage: true, botActionBarVisible: true, expected: "user-row" },
  { role: "bot", hasTreeMessage: false, botActionBarVisible: false, expected: "none" },
  { role: "bot", hasTreeMessage: false, botActionBarVisible: true, expected: "none" },
  { role: "bot", hasTreeMessage: true, botActionBarVisible: false, expected: "standalone" },
  { role: "bot", hasTreeMessage: true, botActionBarVisible: true, expected: "action-bar" },
];

for (const input of cases) {
  test(`forkPlacement ${input.role}/${input.hasTreeMessage}/${input.botActionBarVisible}`, () => {
    assert.equal(forkPlacement(input), input.expected);
  });
}
