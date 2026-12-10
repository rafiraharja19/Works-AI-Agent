import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** 29 R4: tiap berkas yang membuka `DialogContent`/`AlertDialogContent` juga memuat Description (atau `aria-describedby` eksplisit). */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}

describe("Dialog/AlertDialog punya Description", () => {
  const files = sources(join(import.meta.dirname, "components")).filter((p) => !/components[\\/]ui[\\/](alert-)?dialog\.tsx$/.test(p));
  it("tiap berkas pemakai Content memuat Description", () => {
    const bad = files.filter((p) => {
      const text = readFileSync(p, "utf8");
      return /<(Alert)?DialogContent\b/.test(text) && !/<(Alert)?DialogDescription\b|aria-describedby/.test(text);
    });
    expect(bad).toEqual([]);
  });
});
