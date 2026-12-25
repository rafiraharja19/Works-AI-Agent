// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base = { pending: 0, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };

describe("AppSidebar (docked)", () => {
  it("lists New chat and Search, then Inbox, Memory, Skills & tools, Tasks, with Settings last", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    const labels = within(nav)
      .getAllByRole("link")
      .map((link) => link.textContent?.replace(/\d+\+?\s*waiting/, "").trim());
    expect(labels).toEqual(["Inbox", "Memory", "Skills & tools", "Tasks"]);
    expect(within(nav).getAllByRole("button").map((button) => button.querySelector(".nav-label")?.textContent?.trim())).toEqual(["New chat", "Search"]);
    const all = screen.getAllByRole("link").map((link) => link.textContent?.replace(/\d+\+?\s*waiting/, "").trim());
    expect(all[all.length - 1]).toBe("Settings");
  });

  it("marks the current page", async () => {
    renderWithApp(<AppSidebar {...base} />, "/inbox");
    const inbox = await screen.findByRole("link", { name: "Inbox" });
    expect(inbox.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Tasks" }).getAttribute("aria-current")).toBeNull();
  });

  it("links Tasks to the single page without an old tab address", async () => {
    renderWithApp(<AppSidebar {...base} />, "/inbox");
    expect((await screen.findByRole("link", { name: "Tasks" })).getAttribute("href")).toBe("/tasks");
  });

  it("keeps the active row at normal weight, styled by surface and text color only", async () => {
    renderWithApp(<AppSidebar {...base} />, "/inbox");
    const inbox = await screen.findByRole("link", { name: "Inbox" });
    expect(inbox.className).toContain("[&.active]:bg-shell-selected");
    expect(inbox.className).toContain("[&.active]:text-foreground");
    expect(inbox.className).not.toContain("font-semibold");
    expect(inbox.className).toContain("rounded-control");
  });

  it("shows the Ctrl K hint on Search when expanded", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    const search = within(nav).getByRole("button", { name: "Search" });
    expect(search.textContent).toContain("Ctrl K");
  });

  it("hides Settings in the remote browser", async () => {
    renderWithApp(<AppSidebar {...base} showSettings={false} />, "/chat");
    await screen.findByRole("link", { name: "Inbox" });
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
  });

  it("shows a count badge on Inbox when something waits", async () => {
    renderWithApp(<AppSidebar {...base} pending={3} />, "/chat");
    expect(await screen.findByLabelText("3 waiting")).toBeTruthy();
  });

  it("expanded badge is a tinted pill; rail badge stays a solid circle", async () => {
    const { unmount } = renderWithApp(<AppSidebar {...base} pending={3} />, "/chat");
    const pill = await screen.findByLabelText("3 waiting");
    expect(pill.className).toContain("bg-shell-selected");
    expect(pill.className).toContain("text-foreground");
    expect(pill.className).not.toContain("bg-primary");
    unmount();
    renderWithApp(<AppSidebar {...base} pending={3} mode="rail" />, "/chat");
    expect((await screen.findByLabelText("3 waiting")).className).toContain("bg-primary");
  });

  it.each(["expanded", "rail"] as const)("counts suggested memories and waiting skills on their rows (%s)", async (mode) => {
    stubBackend({
      "GET /api/learning/proposals": { proposals: [{ id: 1, kind: "memory", payload: { content: "a" } }, { id: 2, kind: "skill", payload: { name: "b" } }] },
      "GET /api/skill-proposals": { proposals: [{ name: "s" }] },
      "GET /api/supervisor/tools": { tools: [], waiting: [{}] },
      "GET /api/plugins": { installed: [], proposals: [] },
      "GET /api/catalog": { items: [] },
    });
    renderWithApp(<AppSidebar {...base} mode={mode} />, "/chat");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect((await within(nav).findByLabelText("1 suggested")).closest("a")!.getAttribute("href")).toBe("/memory");
    expect((await within(nav).findByLabelText("3 waiting")).closest("a")!.getAttribute("href")).toContain("/skills-tools");
  });

  it("caps the badge at 99+", async () => {
    renderWithApp(<AppSidebar {...base} pending={250} />, "/chat");
    expect(await screen.findByText("99+")).toBeTruthy();
  });

  it("shows no badge when nothing waits", async () => {
    renderWithApp(<AppSidebar {...base} pending={0} />, "/chat");
    await screen.findByRole("link", { name: "Inbox" });
    expect(screen.queryByText(/waiting/)).toBeNull();
    expect(screen.queryByLabelText(/waiting/)).toBeNull();
  });

  it("gives every link a visible icon that assistive technology ignores", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    for (const link of within(nav).getAllByRole("link")) {
      const icon = link.querySelector("svg");
      expect(icon, link.textContent ?? "").toBeTruthy();
      expect(icon!.getAttribute("aria-hidden")).toBe("true");
    }
  });
});

describe("AppSidebar (overlay on narrow screens)", () => {
  it("renders no dialog while closed", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByRole("link", { name: "Inbox" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens as a modal dialog with its own navigation", async () => {
    renderWithApp(<AppSidebar {...base} overlayOpen />, "/chat");
    const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(within(dialog).getAllByRole("link").length).toBe(5);
  });

  it("closes on Escape, on backdrop click, and after choosing a link", async () => {
    const onClose = vi.fn();
    renderWithApp(<AppSidebar {...base} overlayOpen onOverlayClose={onClose} />, "/chat");
    const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("app-sidebar-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(within(dialog).getByRole("link", { name: "Tasks" }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe("root layout", () => {
  const source = readFileSync(new NodeURL("../routes/__root.tsx", import.meta.url), "utf8");

  it("uses the sidebar instead of the text-link header", () => {
    expect(source).toContain("AppSidebar");
    expect(source).not.toContain("linkClass");
    expect(source).not.toMatch(/<header\b[^>]*border-b px-2/);
  });
});

describe("AppSidebar (rail)", () => {
  it("keeps every link reachable by name but shows only icons", async () => {
    renderWithApp(<AppSidebar {...base} mode="rail" />, "/chat");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(nav.getAttribute("data-rail")).toBe("true");
    expect(within(nav).getAllByRole("link").map((link) => link.textContent?.trim())).toEqual(["Inbox", "Memory", "Skills & tools", "Tasks"]);
    expect(nav.className).toContain("[&_.nav-label]:sr-only");
    expect(nav.closest("aside")?.getAttribute("data-sidebar-mode")).toBe("rail");
  });
});

describe("AppSidebar container (5.1)", () => {
  it("expanded: 245px column with a collapse button that switches to rail", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    const aside = nav.closest("aside")!;
    expect(aside.style.width).toBe("245px");
    expect(aside.className).toContain("bg-shell");
    expect(aside.className).toContain("ease-(--ease-standard)");
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeTruthy();
  });

  it("rail: 64px, expand button instead of collapse, badge pinned to the icon corner", async () => {
    renderWithApp(<AppSidebar {...base} mode="rail" pending={3} />, "/chat");
    const badge = await screen.findByLabelText("3 waiting");
    expect(badge.className).toContain("absolute");
    expect(badge.className).toContain("top-0.5");
    const aside = screen.getByRole("navigation", { name: "Main" }).closest("aside")!;
    expect(aside.className).toContain("w-16");
    expect(screen.queryByRole("button", { name: "Collapse sidebar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();
    expect(aside.querySelector("[data-sidebar-recents]")).toBeNull();
    expect(aside.querySelector("[data-team-list='rail']")).not.toBeNull();
    expect(screen.queryByText("Ctrl K")).toBeNull();
  });
});

describe("AppSidebar resize and accordions (30.6, KP-5)", () => {
  afterEach(() => window.localStorage.clear());
  const handle = async () => screen.findByRole("separator", { name: "Resize sidebar" });
  const aside = () => document.querySelector("aside") as HTMLElement;

  it("starts at 245 px with a keyboard-operable separator spanning 190-360", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const sep = await handle();
    expect(aside().style.width).toBe("245px");
    expect(sep.getAttribute("aria-valuemin")).toBe("190");
    expect(sep.getAttribute("aria-valuemax")).toBe("360");
    expect(sep.getAttribute("aria-valuenow")).toBe("245");
    expect(sep.getAttribute("aria-valuetext")).toBe("245 pixels");
    expect(sep.getAttribute("aria-controls")).toBe(aside().id);
  });

  it("resizes with arrow keys, clamps to the range, saves, and resets on double click", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const sep = await handle();
    fireEvent.keyDown(sep, { key: "ArrowRight" });
    expect(aside().style.width).toBe("261px");
    expect(window.localStorage.getItem("works.sidebarWidth")).toBe("261");
    fireEvent.keyDown(sep, { key: "End" });
    fireEvent.keyDown(sep, { key: "ArrowRight" });
    expect(aside().style.width).toBe("360px");
    fireEvent.keyDown(sep, { key: "Home" });
    fireEvent.keyDown(sep, { key: "ArrowLeft" });
    expect(aside().style.width).toBe("190px");
    fireEvent.doubleClick(sep);
    expect(aside().style.width).toBe("245px");
  });

  it("restores a saved width (clamped) and follows other windows through the storage event", async () => {
    window.localStorage.setItem("works.sidebarWidth", "9999");
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await handle();
    expect(aside().style.width).toBe("360px");
    window.localStorage.setItem("works.sidebarWidth", "320");
    fireEvent(window, new StorageEvent("storage", { key: "works.sidebarWidth" }));
    expect(aside().style.width).toBe("320px");
  });

  it("has no resize handle in the rail", async () => {
    renderWithApp(<AppSidebar {...base} mode="rail" />, "/chat");
    await screen.findByRole("navigation", { name: "Main" });
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("opens Teams and Recents by default, falls back to General team, and saves the toggles", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const teams = await screen.findByRole("button", { name: "Teams" });
    const recents = screen.getByRole("button", { name: "Recents" });
    expect(teams.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("General")).toBeTruthy();
    expect(recents.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(teams);
    expect(screen.queryByText("General")).toBeNull();
    fireEvent.click(recents);
    expect(recents.getAttribute("aria-expanded")).toBe("false");
    expect(JSON.parse(window.localStorage.getItem("works.sidebarSections")!)).toEqual({ teams: false, recents: false });
  });
});
