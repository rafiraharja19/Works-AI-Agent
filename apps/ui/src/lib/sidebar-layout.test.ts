// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_LAYOUT_KEY, isSidebarItemShown, parseSidebarLayout, readSidebarLayout, showSidebarItem } from "@/lib/sidebar-layout";

const DEFAULT = { order: ["new", "search", "inbox", "memory", "skills", "tasks", "teams", "recents"], vis: {} };
const parse = (value: unknown) => parseSidebarLayout(JSON.stringify(value));

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("sidebar layout storage (36.11a)", () => {
  it.each([null, "", "{", "null", "[]", '"x"', "7", '{"order":["tasks"]}', '{"version":2,"order":["tasks"],"vis":{"tasks":"hide"}}', '{"version":1,"order":"x","vis":[]}'])(
    "falls back to the default for %s",
    (raw) => expect(parseSidebarLayout(raw)).toEqual(DEFAULT),
  );

  it("keeps a saved order and choices", () => {
    const saved = { version: 1, order: ["new", "teams", "search", "inbox", "tasks", "memory", "skills", "recents"], vis: { inbox: "count", tasks: "hide" } };
    expect(parse(saved)).toEqual({ order: saved.order, vis: saved.vis });
  });

  it("drops unknown ids, repeats, and non-strings", () => {
    expect(parse({ version: 1, order: ["ghost", "new", "new", 4, null], vis: { ghost: "hide" } })).toEqual(DEFAULT);
  });

  it("puts an item missing from the saved order after its default neighbour, shown", () => {
    const layout = parse({ version: 1, order: ["recents", "memory", "new", "search", "inbox", "skills", "teams"], vis: {} });
    expect(layout.order).toEqual(["recents", "memory", "new", "search", "inbox", "skills", "tasks", "teams"]);
    expect(layout.vis).toEqual({});
  });

  it("refuses a choice the item does not offer (SB-3, SB-4)", () => {
    const vis = { new: "hide", inbox: "hide", tasks: "count", teams: "count", memory: "nope", search: true, skills: "show" };
    expect(parse({ version: 1, vis }).vis).toEqual({});
  });

  it("shows a count-only item while something waits", () => {
    const layout = parse({ version: 1, vis: { inbox: "count", tasks: "hide" } });
    expect(isSidebarItemShown(layout, "inbox", 0)).toBe(false);
    expect(isSidebarItemShown(layout, "inbox", 1)).toBe(true);
    expect(isSidebarItemShown(layout, "tasks", 1)).toBe(false);
    expect(isSidebarItemShown(layout, "memory", 0)).toBe(true);
  });

  it("saves a shown item without touching the other choices", () => {
    window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, vis: { teams: "hide", tasks: "hide" } }));
    showSidebarItem("teams");
    expect(JSON.parse(window.localStorage.getItem(SIDEBAR_LAYOUT_KEY)!)).toEqual({ version: 1, order: DEFAULT.order, vis: { tasks: "hide" } });
  });

  it("uses the default when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readSidebarLayout()).toEqual(DEFAULT);
  });
});

describe("sidebar size choices (36.11b)", () => {
  it("keeps only non-default row, logo and counts", () => {
    const parse = (extra: object) => parseSidebarLayout(JSON.stringify({ version: 1, ...extra }));
    expect(parse({ row: 40, logo: false, counts: false })).toMatchObject({ row: 40, logo: false, counts: false });
    expect(Object.keys(parse({ row: 34, logo: true, counts: "no" }))).toEqual(["order", "vis"]);
    expect(parse({ row: 99 }).row).toBeUndefined();
  });
});
