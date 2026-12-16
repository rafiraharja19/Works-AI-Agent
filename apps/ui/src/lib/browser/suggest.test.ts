import { describe, expect, it } from "vitest";
import { buildSuggestions, groupHistoryByDay, stepZoom } from "./suggest";

describe("suggest", () => {
  it("menggabungkan tanpa duplikat, hanya http/https, status open menang", () => {
    const list = buildSuggestions({
      openUrls: ["https://a.com/x?q=1"],
      history: [{ id: "1", url: "https://a.com/x", title: "A", at: 1 }, { id: "2", url: "https://b.com/", title: "B", at: 2 }, { id: "3", url: "javascript:alert(1)", title: "x", at: 3 }],
      mentioned: [{ url: "https://c.com/p", title: "C" }, { url: "file:///etc/passwd" }, { url: "https://b.com" }],
    });
    expect(list.map((s) => [s.host, s.status])).toEqual([["a.com", "open"], ["b.com", "visited"], ["c.com", "mentioned"]]);
  });
  it("zoom bergerak per langkah dan terkunci di batas", () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(0.25, -1)).toBe(0.25);
    expect(stepZoom(5, 1)).toBe(5);
  });
  it("riwayat dikelompokkan per hari", () => {
    const now = new Date(2026, 11, 16, 12).getTime();
    const groups = groupHistoryByDay([{ id: "a", url: "https://a.com/", title: "", at: now }, { id: "b", url: "https://b.com/", title: "", at: now - 86_400_000 }], now);
    expect(groups.map((g) => g.label)).toEqual(["Today", "Yesterday"]);
  });
});
