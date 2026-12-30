import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** 38.2u: tebal garis composer diatur satu aturan; outline ke dalam supaya tata letak tidak bergeser. */
const read = (file: string) => readFileSync(join(import.meta.dirname, file), "utf8");
const css = read("styles.css");

describe("38.2u garis composer", () => {
  it("satu aturan untuk composer dan baris pilihannya", () => {
    expect(css.match(/--composer-line:/g)).toHaveLength(1);
    expect(css).toMatch(/\.composer-shell,\s*\.composer-tray\s*\{[^}]*--composer-line:\s*2px;[^}]*border-color:\s*transparent;[^}]*outline:\s*var\(--composer-line\) solid var\(--border-strong\);[^}]*outline-offset:\s*calc\(-1 \* var\(--composer-line\)\);/);
    expect(read("components/composer-project-picker.tsx")).toContain("composer-tray");
  });

  it("menang atas utilitas hairline (ditulis sesudahnya)", () => {
    expect(css.indexOf("--composer-line:")).toBeGreaterThan(css.indexOf(".border-hairline-strong {"));
  });
});
