// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarSettingsSection } from "@/components/settings/sidebar-section";
import { AppShellProvider, SIDEBAR_RAIL_KEY, SIDEBAR_WIDTH_KEY } from "@/lib/app-shell";
import { CONVERSATION_LIST_LIMIT } from "@/lib/conversations";
import { notify } from "@/lib/notify";
import { readSidebarLayout, saveSidebarLayout, SIDEBAR_LAYOUT_KEY } from "@/lib/sidebar-layout";
import { renderWithApp } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const render = () => renderWithApp(<AppShellProvider><SidebarSettingsSection /></AppShellProvider>, "/settings");
const pick = async (name: string, option: string) => {
  fireEvent.click(await screen.findByRole("combobox", { name }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};
const undoSpy = () => vi.spyOn(notify, "undo").mockReturnValue("");

describe("Settings › Sidebar (36.11b)", () => {
  it("applies a starting point and undoes it", async () => {
    const undo = undoSpy();
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, "300");
    render();
    fireEvent.click(await screen.findByRole("button", { name: /^Compact/ }));
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("200");
    expect(readSidebarLayout().row).toBe(28);
    expect(screen.getByRole("button", { name: /^Compact/ }).getAttribute("aria-pressed")).toBe("true");
    undo.mock.calls.at(-1)![1].onClick();
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("300");
    expect(readSidebarLayout().row).toBeUndefined();
  });

  it("undoes only what the action changed", async () => {
    const undo = undoSpy();
    render();
    fireEvent.click(await screen.findByRole("button", { name: /^Compact/ }));
    // another window changes something else afterwards
    saveSidebarLayout({ ...readSidebarLayout(), chatGroup: "none", vis: { tasks: "hide" } });
    undo.mock.calls.at(-1)![1].onClick();
    expect(readSidebarLayout()).toMatchObject({ chatGroup: "none", vis: { tasks: "hide" } });
    expect(readSidebarLayout().row).toBeUndefined();
  });

  it("offers only the allowed choices and offers Undo after hiding", async () => {
    const undo = undoSpy();
    render();
    fireEvent.click(await screen.findByRole("combobox", { name: "Inbox visibility" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Show", "Only when waiting"]);
    fireEvent.click(screen.getByRole("option", { name: "Only when waiting" }));
    expect(readSidebarLayout().vis).toEqual({ inbox: "count" });
    await pick("Tasks visibility", "Hide");
    expect(undo.mock.calls.at(-1)![0]).toBe("Tasks hidden. Find it under More.");
    undo.mock.calls.at(-1)![1].onClick();
    expect(readSidebarLayout().vis).toEqual({ inbox: "count" });
    expect(screen.queryByRole("combobox", { name: "New chat visibility" })).toBeNull();
  });

  it("moves an item with the keyboard menu", async () => {
    render();
    fireEvent.keyDown(await screen.findByRole("button", { name: "Move Search" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move up" }));
    expect(readSidebarLayout().order.slice(0, 2)).toEqual(["search", "new"]);
    expect(screen.getByText("Search is now number 1 of 8.")).toBeTruthy();
  });

  it("moves an item by picking up its handle", async () => {
    undoSpy();
    render();
    const handle = await screen.findByRole("button", { name: "Reorder Tasks" });
    fireEvent.keyDown(handle, { key: " " });
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    fireEvent.keyDown(handle, { key: " " });
    expect(readSidebarLayout().order.indexOf("tasks")).toBe(4);
  });

  it("changes mode, row height, logo and counts", async () => {
    render();
    await pick("Row height", "Large");
    fireEvent.click(screen.getByRole("switch", { name: "Works logo" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show counts" }));
    fireEvent.change(screen.getByRole("slider", { name: "Width" }), { target: { value: "300" } });
    await pick("Sidebar", "Icons only");
    expect(readSidebarLayout()).toMatchObject({ row: 40, logo: false, counts: false });
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("300");
    expect(window.localStorage.getItem(SIDEBAR_RAIL_KEY)).toBe("1");
    expect((screen.getByRole("slider", { name: "Width" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("resets everything and undoes the reset", async () => {
    const undo = undoSpy();
    window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, vis: { tasks: "hide" }, logo: false }));
    render();
    const reset = await screen.findByRole("button", { name: "Reset" });
    fireEvent.click(reset);
    expect(readSidebarLayout().vis).toEqual({});
    expect((reset as HTMLButtonElement).disabled).toBe(true);
    undo.mock.calls.at(-1)![1].onClick();
    expect(readSidebarLayout()).toMatchObject({ vis: { tasks: "hide" }, logo: false });
  });

  it("returns the Teams/Recents split to automatic on reset and previews no splitter (38.2y)", async () => {
    undoSpy();
    window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, teamsShare: 0.7 }));
    render();
    const reset = await screen.findByRole("button", { name: "Reset" });
    expect((await screen.findByTestId("sidebar-preview")).querySelector("[data-sidebar-split]")).toBeNull();
    fireEvent.click(reset);
    expect(readSidebarLayout().teamsShare).toBeUndefined();
  });

  it("previews the sidebar without adding anything to the tab order", async () => {
    window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, vis: { tasks: "hide" } }));
    render();
    const preview = await screen.findByTestId("sidebar-preview");
    expect(preview.hasAttribute("inert")).toBe(true);
    expect(within(preview).queryByText("Tasks")).toBeNull();
    expect(within(preview).getByText("Recents")).toBeTruthy();
  });
});

describe("Settings › Sidebar Teams and Recents (36.11c)", () => {
  it("names the longest chat list after the server limit", async () => {
    render();
    fireEvent.click(await screen.findByRole("combobox", { name: "Number of chats" }));
    expect(screen.getByRole("option", { name: `Latest ${CONVERSATION_LIST_LIMIT}` })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "All chats" })).toBeNull();
  });

  it("saves each Teams and Recents choice", async () => {
    render();
    await pick("Sort teams by", "Needs you first");
    await pick("Group chats by", "No groups");
    await pick("Number of chats", "Latest 20");
    for (const name of ["Show last message", "Hide quiet teams", "Starred at the top", "Channel filter"]) fireEvent.click(screen.getByRole("switch", { name }));
    expect(readSidebarLayout()).toMatchObject({ teamSort: "needs", teamPreview: false, teamHideQuiet: true, chatGroup: "none", chatLimit: 20, starred: false, channelFilter: false });
    await pick("Sort teams by", "My order");
    expect(readSidebarLayout().teamSort).toBeUndefined();
  });

  it("sets the Teams choices from the starting points", async () => {
    undoSpy();
    render();
    fireEvent.click(await screen.findByRole("button", { name: /^Teams first/ }));
    expect(readSidebarLayout().teamSort).toBe("needs");
    fireEvent.click(screen.getByRole("button", { name: /^Compact/ }));
    expect(readSidebarLayout()).toMatchObject({ teamPreview: false });
    expect(readSidebarLayout().teamSort).toBeUndefined();
  });
});

describe("Settings › Sidebar preview examples (36.11c)", () => {
  const show = async (saved: object = {}) => {
    window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, ...saved }));
    render();
    return screen.findByTestId("sidebar-preview");
  };
  const teams = (preview: HTMLElement) => [...preview.querySelectorAll("[data-preview-team]")].map((el) => el.getAttribute("data-preview-team"));
  const chats = (preview: HTMLElement) => [...preview.querySelectorAll("[data-preview-chat]")].map((el) => el.textContent);

  it("draws example teams, bots, and chats without calling the API", async () => {
    const fetchSpy = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchSpy);
    const preview = await show();
    expect(teams(preview)).toEqual(["Old crew", "General", "Video"]);
    expect(within(preview).getByText("Narrator: Narrator setup")).toBeTruthy();
    expect(within(preview).getByText("Boss Video")).toBeTruthy();
    expect(within(preview).getByText("Starred")).toBeTruthy();
    expect(within(preview).getAllByText("Yesterday")).not.toHaveLength(0);
    expect(chats(preview)).toHaveLength(10);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["needs", ["Video", "General", "Old crew"]],
    ["recent", ["Video", "General", "Old crew"]],
    ["name", ["General", "Old crew", "Video"]],
  ])("sorts the example teams by %s", async (teamSort, order) => {
    expect(teams(await show({ teamSort }))).toEqual(order);
  });

  it("hides the quiet example team but keeps the one waiting for permission", async () => {
    expect(teams(await show({ teamHideQuiet: true }))).toEqual(["General", "Video"]);
  });

  it("hides last messages", async () => {
    const preview = await show({ teamPreview: false });
    expect(within(preview).queryByText("Narrator: Narrator setup")).toBeNull();
    expect(within(preview).queryByText("Editor setup")).toBeNull();
  });

  it("drops date groups, Starred, and the channel filter", async () => {
    const preview = await show({ chatGroup: "none", starred: false, channelFilter: false });
    expect(within(preview).queryByText("Yesterday")).toBeNull();
    expect(within(preview).queryByText("Starred")).toBeNull();
    expect(within(preview).queryByRole("radiogroup", { hidden: true })).toBeNull();
    expect(chats(preview)).toContain("Budget 2027");
  });

  it("shows the channel filter and limits the chats", async () => {
    const preview = await show({ chatLimit: 5 });
    expect(preview.querySelector("[data-preview-filter]")).toBeTruthy();
    expect(chats(preview)).toHaveLength(6); // Starred + 5
  });

  it("applies row height, counts, and icon-only shape", async () => {
    const preview = await show({ row: 28 });
    expect(preview.getAttribute("data-sidebar-row")).toBe("28");
    expect(preview.querySelector("[data-sidebar-recents] [class*='min-h-[30px]']")).toBeTruthy();
    expect(preview.querySelector("[data-team-list='expanded'] .min-h-8")).toBeTruthy();
    expect(preview.querySelectorAll("[aria-label='2 waiting']")).toHaveLength(2);
    cleanup();
    expect((await show({ counts: false })).querySelector("[aria-label='2 waiting']")).toBeNull();
    cleanup();
    window.localStorage.setItem(SIDEBAR_RAIL_KEY, "1");
    const rail = await show();
    expect(teams(rail)).toEqual(["Old crew", "General", "Video"]);
    expect(chats(rail)).toHaveLength(0);
  });
});
