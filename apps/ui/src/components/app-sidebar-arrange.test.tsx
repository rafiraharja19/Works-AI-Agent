// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { DEFAULT_GENERAL_TEAM } from "@/lib/bot-teams-api";
import { notify } from "@/lib/notify";
import { readSidebarLayout, SIDEBAR_LAYOUT_KEY } from "@/lib/sidebar-layout";
import { DEFAULT_TEAM_ID, resetWorkspaceStore } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
  resetWorkspaceStore();
});

const base = { pending: 0, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };
const save = (layout: object) => window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, ...layout }));
const item = (id: string) => document.querySelector<HTMLElement>(`[data-sidebar-item="${id}"]`)!;
const menu = async (target: Element) => {
  fireEvent.contextMenu(target, { clientX: 40, clientY: 60 });
  return (await screen.findAllByRole("menuitem")).map((entry) => entry.textContent);
};
const choose = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));
const order = () => readSidebarLayout().order;
const ready = () => screen.findByRole("link", { name: "Tasks" });

describe("sidebar right-click (36.11c, SB-10)", () => {
  it("moves a row and puts focus back on it", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await ready();
    expect(await menu(item("tasks"))).toEqual(["Move up", "Move down", "Hide from sidebar", "Customize sidebar…"]);
    choose("Move up");
    expect(order().slice(4, 6)).toEqual(["tasks", "skills"]);
    await waitFor(() => expect(document.activeElement).toBe(item("tasks")));
    expect(screen.getByText("Tasks is now number 5 of 8.")).toBeTruthy();
  });

  it("hides a row and undoes it", async () => {
    const undo = vi.spyOn(notify, "undo").mockReturnValue("");
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await ready();
    await menu(item("tasks"));
    choose("Hide from sidebar");
    expect(readSidebarLayout().vis).toEqual({ tasks: "hide" });
    expect(undo.mock.calls[0]![0]).toBe("Tasks hidden. Find it under More.");
    undo.mock.calls[0]![1].onClick();
    expect(readSidebarLayout().vis).toEqual({});
  });

  it("never hides New chat, and keeps Inbox when something waits", async () => {
    vi.spyOn(notify, "undo").mockReturnValue("");
    renderWithApp(<AppSidebar {...base} pending={1} />, "/chat");
    await ready();
    expect(await menu(item("new"))).toEqual(["Move up", "Move down", "Customize sidebar…"]);
    expect(screen.getByRole("menuitem", { name: "Move up" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await menu(item("inbox"));
    choose("Show only when waiting");
    expect(readSidebarLayout().vis).toEqual({ inbox: "count" });
  });

  it("works on a section header and offers only Customize on empty space", async () => {
    const { router } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await ready();
    expect(await menu(screen.getByRole("button", { name: "Recents" }))).toEqual(["Move up", "Move down", "Hide from sidebar", "Customize sidebar…"]);
    expect(screen.getByRole("menuitem", { name: "Move down" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(await menu(screen.getByRole("navigation", { name: "Main" }))).toEqual(["Customize sidebar…"]);
    choose("Customize sidebar…");
    await waitFor(() => expect(router.state.location.search).toMatchObject({ section: "sidebar" }));
  });
});

describe("sidebar drag (36.11c, SB-10)", () => {
  const dataTransfer = () => ({ setData: vi.fn(), getData: vi.fn(), effectAllowed: "", dropEffect: "" });

  it("drops a row on another and takes its place", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await ready();
    const transfer = dataTransfer();
    expect(item("tasks").getAttribute("draggable")).toBe("true");
    fireEvent.dragStart(item("tasks"), { dataTransfer: transfer });
    fireEvent.dragOver(item("search"), { dataTransfer: transfer });
    expect(item("search").getAttribute("data-drop")).toBe("before");
    fireEvent.drop(item("search"), { dataTransfer: transfer });
    expect(order().slice(0, 3)).toEqual(["new", "tasks", "search"]);
    expect(document.querySelector("[data-drop]")).toBeNull();
    expect(screen.getByText("Tasks is now number 2 of 8.").getAttribute("role")).toBe("status");
  });

  it("ignores a drag that did not start on a sidebar item", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await ready();
    const before = order();
    fireEvent.drop(item("search"), { dataTransfer: dataTransfer() });
    expect(order()).toEqual(before);
  });
});

describe("Teams choices and scroll (36.11c)", () => {
  const team = (id: string, name: string) => ({ ...DEFAULT_GENERAL_TEAM, id, slug: id, name, is_default: id === DEFAULT_TEAM_ID, pinned: false });
  const teams = { "GET /api/bot-teams": { teams: [team(DEFAULT_TEAM_ID, "General"), team("zed", "Zed"), team("amy", "Amy")] } };
  const shownTeams = () => [...document.querySelectorAll("[data-team-item]")].map((node) => node.getAttribute("data-team-item"));

  it("sorts by name", async () => {
    stubBackend(teams);
    save({ teamSort: "name" });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await waitFor(() => expect(shownTeams()).toEqual(["amy", DEFAULT_TEAM_ID, "zed"]));
  });

  it("hides quiet teams but keeps the open one and one waiting for permission", async () => {
    stubBackend({
      ...teams,
      "GET /api/inbox": { count: 1, items: [{ kind: "question", id: "q", done: false, team_id: "amy", title: "Allow?", detail: "", created_at: "2026-12-25T00:00:00Z", actionable: true, link: { route: "inbox" }, waiting_kind: "approval" }] },
    });
    save({ teamHideQuiet: true });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await waitFor(() => expect(shownTeams()).toEqual([DEFAULT_TEAM_ID, "amy"]));
  });

  it("uses one scroll area once Teams and Recents swap places", async () => {
    save({ order: ["new", "search", "inbox", "memory", "skills", "tasks", "recents", "teams"] });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByRole("button", { name: "Recents" });
    const area = document.querySelector("[data-sidebar-scroll]")!;
    expect(area.className).toContain("overflow-y-auto");
    expect(within(area as HTMLElement).getByRole("button", { name: "Teams" })).toBeTruthy();
    expect(area.innerHTML).not.toContain("max-h-[420px]");
    expect(area.querySelector("[data-sidebar-recents] .overflow-y-auto")).toBeNull();
  });

  it("keeps two scroll areas in the default order", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await ready();
    expect(document.querySelector("[data-sidebar-scroll]")).toBeNull();
  });
});
