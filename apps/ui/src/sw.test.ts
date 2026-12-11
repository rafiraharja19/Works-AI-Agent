import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("sw.js", () => {
  const source = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");
  it("handles only push and notificationclick", () => {
    const events = [...source.matchAll(/addEventListener\("(\w+)"/g)].map((match) => match[1]);
    expect(events).toEqual(["push", "notificationclick"]);
    expect(source).not.toMatch(/caches|indexedDB|localStorage|"fetch"/);
  });
});
