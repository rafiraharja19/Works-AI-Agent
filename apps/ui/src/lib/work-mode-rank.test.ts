import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { WORK_MODE_RANK } from "./bot-teams-api";

// Kunci pilihan di UI harus sama dengan yang ditolak server.
it("ranks work modes exactly like bot_policy.WORK_MODE_ORDER", () => {
  const source = readFileSync(new URL("../../../../services/agent/bot_policy.py", import.meta.url), "utf8");
  const block = /WORK_MODE_ORDER: dict\[str, int\] = \{([^}]*)\}/.exec(source)?.[1] ?? "";
  const server = Object.fromEntries([...block.matchAll(/"(\w+)":\s*(\d+)/g)].map((match) => [match[1], Number(match[2])]));
  expect(WORK_MODE_RANK).toEqual(server);
});
