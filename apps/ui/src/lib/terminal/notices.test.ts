import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import pkg from "../../../package.json";

const notices = readFileSync(new URL("../../../../../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8");

describe("atribusi lisensi xterm", () => {
  it("setiap dependensi @xterm tercantum di THIRD_PARTY_NOTICES dengan versi dan MIT", () => {
    const deps = Object.entries(pkg.dependencies).filter(([name]) => name.startsWith("@xterm/"));
    expect(deps.length).toBeGreaterThan(0);
    for (const [name, version] of deps) expect(notices).toContain(`| ${name} | ${version} | MIT |`);
  });
});
