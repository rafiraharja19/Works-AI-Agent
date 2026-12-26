// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppSidebar, SidebarPreview } from "@/components/app-sidebar";
import { notify } from "@/lib/notify";
import { parseSidebarLayout, readSidebarLayout, SIDEBAR_LAYOUT_KEY } from "@/lib/sidebar-layout";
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
});

const base = { pending: 0, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };
const save = (layout: object) => window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, ...layout }));
const openMore = async (name: RegExp | string = /^More,/) => {
  fireEvent.keyDown(await screen.findByRole("button", { name }), { key: "Enter" });
  return screen.findByRole("menu");
};
const GB = 1024 ** 3;
const memory = (used: number) => ({ "GET /api/resources": { view: "works", desktop: true, total_memory: 10 * GB, memory: used * GB, committed_memory: used * GB, cpu: null, rows: [] } });

describe("Usage and Resources under More (36.11, F4)", () => {
  it.each(["expanded", "rail"] as const)("moves Resources into the menu once an item is hidden (%s)", async (mode) => {
    save({ vis: { tasks: "hide" } });
    renderWithApp(<AppSidebar {...base} mode={mode} />, "/chat");
    const menu = await openMore();
    expect(screen.queryByRole("button", { name: /^Resources/ })).toBeNull();
    expect(within(menu).getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual(["Tasks", "Usage", "Resources", "Customize sidebar…"]);
    expect(within(menu).getAllByRole("separator")).toHaveLength(2);
  });

  it("keeps the footer as it was when only the logo is off", async () => {
    save({ logo: false });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    expect(await screen.findByRole("button", { name: "Resources" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^More,/ })).toBeNull();
  });

  it("opens Settings › Usage & budget", async () => {
    save({ vis: { tasks: "hide" } });
    const { router } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await openMore();
    fireEvent.click(screen.getByRole("menuitem", { name: "Usage" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ section: "usage" }));
  });

  it("keeps the panel open after the menu closes and returns focus to More", async () => {
    stubBackend(memory(1));
    save({ vis: { tasks: "hide" } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await openMore();
    fireEvent.click(screen.getByRole("menuitem", { name: "Resources" }));
    const panel = await screen.findByRole("dialog", { name: "Resources" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(panel.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Resources" })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /^More,/ })));
  });

  it("shows the memory warning on More and on the Resources row, reading once", async () => {
    const calls = stubBackend(memory(8.5));
    save({ vis: { tasks: "hide" } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const menu = await openMore("More, 1 hidden, memory is almost full");
    expect(within(menu).getByRole("menuitem", { name: "Resources, memory is almost full" })).toBeTruthy();
    expect(calls.filter((call) => call.key === "GET /api/resources")).toHaveLength(1);
  });

  it("has neither Usage nor Resources in the remote browser", async () => {
    save({ vis: { tasks: "hide" } });
    renderWithApp(<AppSidebar {...base} showSettings={false} />, "/chat");
    const menu = await openMore();
    expect(within(menu).getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual(["Tasks"]);
  });

  it("drops the gauge from the Settings preview when something is hidden", async () => {
    const view = (vis: object) => renderWithApp(<SidebarPreview layout={parseSidebarLayout(JSON.stringify({ version: 1, vis }))} rail={false} width={245} />, "/settings");
    view({ tasks: "hide" });
    await screen.findByTestId("sidebar-preview");
    expect(document.querySelector("[data-testid=sidebar-preview] .lucide-gauge")).toBeNull();
    cleanup();
    view({});
    await screen.findByTestId("sidebar-preview");
    expect(document.querySelector("[data-testid=sidebar-preview] .lucide-gauge")).not.toBeNull();
  });
});

describe("bringing a section back (36.11, F5)", () => {
  it("says so and can undo it", async () => {
    const undo = vi.spyOn(notify, "undo").mockReturnValue("");
    save({ vis: { recents: "hide" } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await openMore();
    fireEvent.click(screen.getByRole("menuitem", { name: /Recents/ }));
    expect(undo.mock.calls[0]![0]).toBe("Recents shown again");
    undo.mock.calls[0]![1].onClick();
    expect(readSidebarLayout().vis).toEqual({ recents: "hide" });
  });
});
