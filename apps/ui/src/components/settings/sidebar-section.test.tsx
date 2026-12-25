// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarSettingsSection } from "@/components/settings/sidebar-section";
import { AppShellProvider, SIDEBAR_RAIL_KEY, SIDEBAR_WIDTH_KEY } from "@/lib/app-shell";
import { CONVERSATION_LIST_LIMIT } from "@/lib/conversations";
import { notify } from "@/lib/notify";
import { readSidebarLayout, SIDEBAR_LAYOUT_KEY } from "@/lib/sidebar-layout";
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
