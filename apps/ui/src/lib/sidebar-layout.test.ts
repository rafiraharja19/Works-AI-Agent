// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_LAYOUT_KEY, arrangeTeams, isSidebarItemShown, arrangeRecents, moveSidebarItem, parseSidebarLayout, readSidebarLayout, showSidebarItem, type TeamRank } from "@/lib/sidebar-layout";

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

describe("Teams and Recents choices (36.11c)", () => {
  const parse = (extra: object) => parseSidebarLayout(JSON.stringify({ version: 1, ...extra }));
  const chosen = { teamSort: "needs", teamHideQuiet: true, chatGroup: "none", chatLimit: 5, starred: false, channelFilter: false };

  it("keeps only known non-default values", () => {
    expect(parse(chosen)).toMatchObject(chosen);
    expect(Object.keys(parse({ teamSort: "manual", teamPreview: true, teamHideQuiet: false, chatGroup: "date", chatLimit: 7, starred: true, channelFilter: "no" }))).toEqual(["order", "vis"]);
  });

  const team = (name: string, extra: Partial<TeamRank> = {}) => ({ waiting: 0, busy: false, latest: 0, name, active: false, pinned: false, ...extra });
  const teams = [team("Beta", { latest: 1 }), team("Delta", { busy: true, latest: 3 }), team("Alpha"), team("Gamma", { busy: true, waiting: 2, latest: 2 }), team("Zed", { pinned: true })];
  const names = (extra: object) => arrangeTeams(teams, parse(extra), (entry) => entry).map((entry) => entry.name);

  it("sorts with pinned teams kept first", () => {
    expect(names({})).toEqual(["Beta", "Delta", "Alpha", "Gamma", "Zed"]);
    expect(names({ teamSort: "needs" })).toEqual(["Zed", "Gamma", "Delta", "Beta", "Alpha"]);
    expect(names({ teamSort: "recent" })).toEqual(["Zed", "Delta", "Gamma", "Beta", "Alpha"]);
    expect(names({ teamSort: "name" })).toEqual(["Zed", "Alpha", "Beta", "Delta", "Gamma"]);
  });

  it("hides quiet teams, never one that waits for the owner or is open", () => {
    expect(names({ teamHideQuiet: true })).toEqual(["Delta", "Gamma"]);
    const list = [team("Open", { active: true }), team("Asks", { waiting: 1 }), team("Quiet")];
    expect(arrangeTeams(list, parse({ teamHideQuiet: true }), (entry) => entry).map((entry) => entry.name)).toEqual(["Open", "Asks"]);
  });

  it("moves an item to the place of another", () => {
    const { order } = parse({});
    expect(moveSidebarItem(order, "tasks", "search").slice(0, 3)).toEqual(["new", "tasks", "search"]);
    expect(moveSidebarItem(order, "new", "inbox").slice(0, 3)).toEqual(["search", "inbox", "new"]);
    expect(moveSidebarItem(order, "new", "new")).toEqual(order);
  });
});

describe("chat limit and waiting chats (36.11, F2)", () => {
  it("never drops a chat that waits for permission", () => {
    const chat = (id: number, ai_status = "idle") => ({ id, origin_channel: "desktop" as const, pinned: false, ai_status, last_message_at: `2026-12-0${id}T00:00:00Z`, updated_at: `2026-12-0${id}T00:00:00Z` });
    const rows = [chat(1, "awaiting_input"), ...[2, 3, 4, 5, 6, 7].map((id) => chat(id))];
    const { sections } = arrangeRecents(rows, parseSidebarLayout('{"version":1,"chatLimit":5,"chatGroup":"none"}'), "all");
    expect(sections[0]!.groups[0]![1].map((row) => row.id)).toEqual([1, 3, 4, 5, 6, 7]);
  });
});

describe("older starred chats", () => {
  const chat = (id: number, extra: object = {}) => ({ id, origin_channel: "desktop" as const, pinned: false, last_message_at: `2026-12-0${id}T00:00:00Z`, updated_at: `2026-12-0${id}T00:00:00Z`, ...extra });
  const rows = [chat(3), chat(2), chat(1, { pinned: true, beyond_recent: true })];
  const listed = (result: ReturnType<typeof arrangeRecents<(typeof rows)[number]>>) => result.sections.flatMap((section) => section.groups.flatMap(([, group]) => group.map((row) => row.id)));

  it("shows them under Starred only", () => {
    const result = arrangeRecents(rows, parseSidebarLayout(null), "all");
    expect(result.pinned.map((row) => row.id)).toEqual([1]);
    expect(listed(result)).toEqual([3, 2]);
  });

  it("leaves Recents as it was when Starred is off or the chat was just unstarred", () => {
    expect(listed(arrangeRecents(rows, parseSidebarLayout('{"version":1,"starred":false}'), "all"))).toEqual([3, 2]);
    expect(listed(arrangeRecents([rows[0]!, { ...rows[2]!, pinned: false }], parseSidebarLayout(null), "all"))).toEqual([3]);
  });
});
