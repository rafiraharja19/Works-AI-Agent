import { describe, expect, it } from "vitest";
import { splitHighlight } from "./knowledge-api";

describe("splitHighlight", () => {
  it("memisahkan sorotan [kata] dari teks biasa", () => {
    expect(splitHighlight("kode [rahasia] proyek [zebra]!")).toEqual([
      { text: "kode ", mark: false },
      { text: "rahasia", mark: true },
      { text: " proyek ", mark: false },
      { text: "zebra", mark: true },
      { text: "!", mark: false },
    ]);
  });

  it("teks tanpa sorotan tetap utuh dan kurung tak berpasangan tidak merusak", () => {
    expect(splitHighlight("tanpa sorotan")).toEqual([{ text: "tanpa sorotan", mark: false }]);
    expect(splitHighlight("kurung [tak berpasangan")).toEqual([{ text: "kurung [tak berpasangan", mark: false }]);
    expect(splitHighlight("")).toEqual([]);
  });
});
