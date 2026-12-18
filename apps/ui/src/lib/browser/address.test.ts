import { describe, expect, it } from "vitest";
import { TAB_LIMIT_MESSAGE, describeBrowserError, describeOpenFailure, normalizeAddress } from "./address";

describe("normalizeAddress", () => {
  it("adds https:// to host-like input and keeps http(s) URLs", () => {
    expect(normalizeAddress("example.com/docs")).toEqual({ ok: true, url: "https://example.com/docs" });
    expect(normalizeAddress("  localhost:3000 ")).toEqual({ ok: true, url: "https://localhost:3000/" });
    expect(normalizeAddress("http://example.com")).toEqual({ ok: true, url: "http://example.com/" });
  });

  it.each(["file:///C:/Windows/win.ini", "javascript:alert(1)", "data:text/html,hi", "chrome://gpu", "ftp://example.com", "mailto:a@example.com"])(
    "accepts any scheme (34.17a) %s",
    (raw) => {
      expect(normalizeAddress(raw).ok).toBe(true);
    },
  );

  it("still rejects credentials in the URL", () => {
    expect(normalizeAddress("https://user:pw@example.com").ok).toBe(false);
    expect(normalizeAddress("ftp://user:pw@example.com").ok).toBe(false);
  });

  it("does not turn free text into a search", () => {
    for (const raw of ["", "   ", "hello world how are you", "best pizza"]) {
      const result = normalizeAddress(raw);
      expect(result.ok).toBe(false);
    }
  });
});

describe("browser error copy", () => {
  it("describes known codes only", () => {
    expect(describeBrowserError("blocked-scheme")).toContain("could not be opened");
    expect(describeBrowserError("load-failed")).toContain("could not be loaded");
    expect(describeBrowserError(null)).toBeNull();
    expect(describeBrowserError("unknown")).toBeNull();
  });

  it("maps the tab limit error to a friendly message", () => {
    expect(describeOpenFailure(new Error("tab-limit:8"))).toBe(TAB_LIMIT_MESSAGE);
  });
});
