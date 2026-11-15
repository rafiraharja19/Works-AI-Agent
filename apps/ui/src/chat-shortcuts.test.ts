import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("shortcut halaman chat saat composer fokus (regresi 14b.10a-R)", () => {
  it("shortcut bermodifier berjalan walau fokus di area tulis (composer fokus otomatis)", () => {
    const source = readFileSync(join(import.meta.dirname, "routes/chat.tsx"), "utf8");
    for (const combo of ["mod+shift+a", "mod+;"]) {
      const line = source.split("\n").find((l) => l.includes(`useShortcut("${combo}"`));
      expect(line, combo).toBeTruthy();
      expect(line, combo).toContain("allowInInput: true");
    }
  });

  it("alias mod+shift+o sudah dihapus", () => {
    expect(readFileSync(join(import.meta.dirname, "routes/chat.tsx"), "utf8")).not.toContain("mod+shift+o");
  });
});
