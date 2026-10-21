import { describe, expect, it } from "vitest";
import { formatSize } from "./upload-limits";

describe("formatSize", () => {
  it("memakai satuan yang sesuai", () => {
    expect(formatSize(512)).toBe("512 B");
    expect(formatSize(2048)).toBe("2.0 KB");
    expect(formatSize(5 * 1024 * 1024)).toBe("5 MB");
    expect(formatSize(15 * 1024 * 1024)).toBe("15 MB");
  });
});
