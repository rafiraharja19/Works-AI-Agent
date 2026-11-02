import { describe, expect, it } from "vitest";
import { phrasePattern } from "./explain-anchor";

describe("phrasePattern (garis bawah Explain, 14b.5)", () => {
  it("mencocokkan frasa tanpa peduli huruf besar dan tanda baca", () => {
    const pattern = phrasePattern("a newer minor release of the test runner");
    expect(pattern?.test("... resolves A  Newer, minor release of the Test-Runner and its ...")).toBe(true);
  });

  it("frasa terlalu pendek tidak digarisbawahi", () => {
    expect(phrasePattern("ok")).toBeNull();
  });
});
