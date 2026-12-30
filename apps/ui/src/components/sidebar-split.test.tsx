// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { clampTeams, RECENTS_MIN, TEAMS_MIN } from "@/components/sidebar-split";
import { parseSidebarLayout, readSidebarLayout, SIDEBAR_LAYOUT_KEY } from "@/lib/sidebar-layout";
import { resetWorkspaceStore } from "@/lib/workspace";
import { renderWithApp } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  resetWorkspaceStore();
});

const base = { pending: 0, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };
const section = (id: string) => document.querySelector<HTMLElement>(`aside [data-sidebar-section="${id}"]`)!;
const separator = () => screen.queryByRole("separator", { name: "Resize Teams and Recents" });

/** jsdom tanpa layout: Teams 200 px dan Recents 300 px. */
async function setup() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const id = this.getAttribute("data-sidebar-section");
    return { height: id === "teams" ? 200 : id === "recents" ? 300 : 0 } as DOMRect;
  });
  renderWithApp(<AppSidebar {...base} />, "/chat");
  await screen.findByRole("button", { name: "Recents" });
}

const drag = (from: number, to: number) => {
  const target = separator()!;
  target.setPointerCapture = () => undefined;
  fireEvent.pointerDown(target, { clientY: from, button: 0 });
  fireEvent.pointerMove(target, { clientY: to });
  fireEvent.pointerUp(target, { clientY: to });
};

describe("Teams/Recents splitter (38.2y)", () => {
  it("keeps both sides at their minimum, and yields when the window is too short", () => {
    expect(clampTeams(10, 500)).toBe(TEAMS_MIN);
    expect(clampTeams(490, 500)).toBe(500 - RECENTS_MIN);
    expect(clampTeams(10, 100)).toBe(50);
    expect(clampTeams(90, 100)).toBe(50);
  });

  it("reads a broken saved share as automatic", () => {
    for (const teamsShare of [0, 1, -2, "0.5", null]) expect(parseSidebarLayout(JSON.stringify({ version: 1, teamsShare })).teamsShare).toBeUndefined();
    expect(parseSidebarLayout(JSON.stringify({ version: 1, teamsShare: 0.25 })).teamsShare).toBe(0.25);
  });

  it("saves the dragged share and applies it to both sections; double-click returns to automatic", async () => {
    await setup();
    expect(section("teams").style.flex).toBe("");
    drag(100, 150);
    expect(readSidebarLayout().teamsShare).toBe(0.5);
    expect(section("teams").style.flex).toBe("0.5 1 0px");
    expect(section("recents").style.flex).toBe("0.5 1 0px");
    fireEvent.doubleClick(separator()!);
    expect(readSidebarLayout().teamsShare).toBeUndefined();
    expect(section("teams").style.flex).toBe("");
  });

  it("does not save on a click without movement", async () => {
    await setup();
    drag(100, 100);
    expect(window.localStorage.getItem(SIDEBAR_LAYOUT_KEY)).toBeNull();
  });

  it("works from the keyboard", async () => {
    await setup();
    const share = () => readSidebarLayout().teamsShare;
    const press = (key: string) => fireEvent.keyDown(separator()!, { key });
    expect(separator()!.getAttribute("aria-valuetext")).toBe("Automatic: Teams 40%, Recents 60%");
    press("ArrowDown");
    expect(share()).toBe(0.432);
    expect(separator()!.getAttribute("aria-valuenow")).toBe("43");
    press("Home");
    expect(share()).toBe(TEAMS_MIN / 500);
    press("End");
    expect(share()).toBe((500 - RECENTS_MIN) / 500);
    press("Enter");
    expect(share()).toBeUndefined();
  });

  it("is absent with one section collapsed, in another order, and in the narrow overlay", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Recents" }));
    expect(separator()).toBeNull();
    cleanup();
    window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, order: ["new", "recents", "teams"] }));
    window.localStorage.removeItem("works.sidebarSections");
    await setup();
    expect(separator()).toBeNull();
    cleanup();
    window.localStorage.clear();
    renderWithApp(<AppSidebar {...base} overlayOpen />, "/chat");
    const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
    expect(within(dialog).queryByRole("separator")).toBeNull();
  });
});
