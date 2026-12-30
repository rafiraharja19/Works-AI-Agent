// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarSettingsSection } from "@/components/settings/sidebar-section";
import { AppShellProvider } from "@/lib/app-shell";
import { notify } from "@/lib/notify";
import { readSidebarLayout, SIDEBAR_LAYOUT_KEY } from "@/lib/sidebar-layout";
import { renderWithApp } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const render = (route = "/settings?section=sidebar&page=size") => renderWithApp(<AppShellProvider><SidebarSettingsSection /></AppShellProvider>, route);
const save = (layout: object) => window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, ...layout }));
const undoSpy = () => vi.spyOn(notify, "undo").mockReturnValue("");

describe("Team and bot size page (38.2t)", () => {
  it("opens from the Teams card", async () => {
    const { router } = render("/settings?section=sidebar");
    fireEvent.click(await screen.findByRole("button", { name: /^Team and bot size/ }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ section: "sidebar", page: "size" }));
    expect(screen.queryByRole("switch", { name: "Show last message" })).toBeNull();
  });

  it("saves a slider without a notice and reads its value in px", async () => {
    const undo = undoSpy();
    render();
    const slider = await screen.findByRole("slider", { name: "Bot photo" });
    fireEvent.change(slider, { target: { value: "30" } });
    fireEvent.change(slider, { target: { value: "31" } });
    expect(readSidebarLayout().size).toEqual({ botA: 31 });
    expect(slider.getAttribute("aria-valuetext")).toBe("31 px");
    expect(undo).not.toHaveBeenCalled();
    fireEvent.change(slider, { target: { value: "24" } });
    expect(readSidebarLayout().size).toBeUndefined();
  });

  it("applies a starting point and undoes it without touching the rest", async () => {
    const undo = undoSpy();
    save({ size: { botA: 30 }, teamSort: "name", teamsShare: 0.6 });
    render();
    fireEvent.click(await screen.findByRole("button", { name: /^Large/ }));
    expect(readSidebarLayout().size).toMatchObject({ teamA: 35, botA: 35, indent: 0 });
    expect(readSidebarLayout().teamsShare).toBe(0.6);
    expect(screen.getByRole("button", { name: /^Large/ }).getAttribute("aria-pressed")).toBe("true");
    undo.mock.calls.at(-1)![1].onClick();
    expect(readSidebarLayout()).toMatchObject({ size: { botA: 30 }, teamSort: "name" });
  });

  it("resets the sizes only, and undoes the reset", async () => {
    const undo = undoSpy();
    save({ size: { nameB: 14 }, teamSort: "name" });
    render();
    const reset = await screen.findByRole("button", { name: "Reset" });
    fireEvent.click(reset);
    expect(readSidebarLayout()).toMatchObject({ teamSort: "name" });
    expect(readSidebarLayout().size).toBeUndefined();
    expect((reset as HTMLButtonElement).disabled).toBe(true);
    undo.mock.calls.at(-1)![1].onClick();
    expect(readSidebarLayout().size).toEqual({ nameB: 14 });
  });

  it("hides the last message in the preview when its position is Hidden", async () => {
    render();
    fireEvent.click(await screen.findByRole("combobox", { name: "Last message position" }));
    fireEvent.click(await screen.findByRole("option", { name: "Hidden" }));
    expect(readSidebarLayout().size).toEqual({ sub: "none" });
    expect(screen.queryByText("Editor setup")).toBeNull();
  });
});
