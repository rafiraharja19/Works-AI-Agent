import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("menjaga warna teks saat ukuran huruf kustom ditambahkan", () => {
    expect(cn("text-body text-primary-foreground", "text-footnote")).toBe("text-primary-foreground text-footnote");
  });
  it("tetap menggabungkan ukuran huruf yang bertabrakan dan warna yang bertabrakan", () => {
    expect(cn("text-body", "text-footnote")).toBe("text-footnote");
    expect(cn("text-foreground", "text-primary-foreground")).toBe("text-primary-foreground");
  });
});
