// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { SIDEBAR_LAYOUT_KEY } from "@/lib/sidebar-layout";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const base = { pending: 0, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };
const save = (vis: Record<string, string>, order?: string[]) => window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, order, vis }));
const nav = () => screen.findByRole("navigation", { name: "Main" });
const openMore = async (name: RegExp) => fireEvent.keyDown(await screen.findByRole("button", { name }), { key: "Enter" });

describe("AppSidebar saved layout (36.11a)", () => {
  it("hides rows and lists them under More, which opens the page", async () => {
    save({ tasks: "hide", search: "hide" });
    const { router } = renderWithApp(<AppSidebar {...base} />, "/chat");
    expect(within(await nav()).queryByRole("link", { name: "Tasks" })).toBeNull();
    expect(within(await nav()).queryByRole("button", { name: "Search" })).toBeNull();
    await openMore(/^More, 2 hidden$/);
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Search", "Tasks", "Usage", "Resources", "Customize sidebar…"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tasks" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
  });

  it("has no More button when nothing is hidden", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await nav();
    expect(screen.queryByRole("button", { name: /^More,/ })).toBeNull();
  });

  it.each(["expanded", "rail"] as const)("keeps a count-only Inbox visible while a request waits (%s)", async (mode) => {
    save({ inbox: "count" });
    const { unmount } = renderWithApp(<AppSidebar {...base} mode={mode} pending={2} />, "/chat");
    expect(within(await nav()).getByRole("link", { name: /Inbox/ })).toBeTruthy();
    unmount();
    renderWithApp(<AppSidebar {...base} mode={mode} />, "/chat");
    expect(within(await nav()).queryByRole("link", { name: /Inbox/ })).toBeNull();
    expect(screen.getByRole("button", { name: "More, 1 hidden" })).toBeTruthy();
  });

  it("marks More when a hidden page still has something waiting", async () => {
    stubBackend({ "GET /api/skill-proposals": { proposals: [{ name: "s" }] } });
    save({ skills: "hide" });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await openMore(/^More, 1 hidden, 1 waiting$/);
    expect(within(await screen.findByRole("menuitem", { name: /Skills & tools/ })).getByLabelText("1 waiting")).toBeTruthy();
  });

  it("marks More when hidden Teams has a chat waiting for the owner", async () => {
    stubBackend({
      "GET /api/inbox": { count: 1, items: [{ kind: "question", id: "q", done: false, team_id: "default", title: "Allow?", detail: "", created_at: "2026-12-25T00:00:00Z", actionable: true, link: { route: "inbox" }, waiting_kind: "approval" }] },
    });
    save({ teams: "hide" });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByRole("button", { name: "More, 1 hidden, 1 waiting" });
    expect(screen.queryByRole("button", { name: "Teams" })).toBeNull();
  });

  it("hides a section and brings it back from More", async () => {
    save({ recents: "hide" });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByRole("button", { name: "Teams" });
    expect(screen.queryByRole("button", { name: "Recents" })).toBeNull();
    await openMore(/^More, 1 hidden$/);
    fireEvent.click(await screen.findByRole("menuitem", { name: /Recents/ }));
    expect(await screen.findByRole("button", { name: "Recents" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^More,/ })).toBeNull();
  });

  it("keeps More in the remote browser, which has no Settings row", async () => {
    save({ tasks: "hide" });
    renderWithApp(<AppSidebar {...base} showSettings={false} />, "/chat");
    expect(await screen.findByRole("button", { name: "More, 1 hidden" })).toBeTruthy();
  });

  it("draws rows and sections in the saved order", async () => {
    save({}, ["tasks", "new", "recents", "inbox", "teams", "search", "memory", "skills"]);
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const aside = (await nav()).closest("aside")!;
    const names = [...aside.querySelectorAll(".nav-label, [data-sidebar-section]")].map((node) => node.getAttribute("data-sidebar-section") ?? node.textContent);
    expect(names).toEqual(["Tasks", "New chat", "recents", "Inbox", "teams", "Search", "Memory", "Skills & tools", "Settings"]);
  });

  it("follows another window through the storage event", async () => {
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await within(await nav()).findByRole("link", { name: "Tasks" });
    save({ tasks: "hide" });
    fireEvent(window, new StorageEvent("storage", { key: SIDEBAR_LAYOUT_KEY }));
    expect(screen.queryByRole("link", { name: "Tasks" })).toBeNull();
  });
});

describe("AppSidebar size, logo and counts (36.11b)", () => {
  const saveMore = (more: Record<string, unknown>, order?: string[]) => window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, order, vis: {}, ...more }));

  it("moves Collapse sidebar next to the first item when the logo is off", async () => {
    saveMore({ logo: false });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const first = within(await nav()).getByRole("button", { name: "New chat" });
    expect(screen.queryByText("Works")).toBeNull();
    expect(screen.getByRole("button", { name: "Collapse sidebar" }).parentElement).toBe(first.parentElement!.parentElement);
  });

  it("puts Collapse sidebar on the section header when a section comes first", async () => {
    saveMore({ logo: false }, ["recents", "new"]);
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const header = (await screen.findByRole("button", { name: "Recents" })).parentElement!;
    expect(within(header).getByRole("button", { name: "Collapse sidebar" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Collapse sidebar" })).toHaveLength(1);
  });

  it("hides the numbers when counts are off", async () => {
    saveMore({ counts: false });
    renderWithApp(<AppSidebar {...base} pending={2} />, "/chat");
    expect(within(await nav()).getByRole("link", { name: "Inbox" })).toBeTruthy();
    expect(screen.queryByLabelText("2 waiting")).toBeNull();
  });

  it("marks the sidebar with a non-default row height only", async () => {
    saveMore({ row: 28 });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    expect((await nav()).closest("aside")!.getAttribute("data-sidebar-row")).toBe("28");
  });

  it("opens Settings › Sidebar from More", async () => {
    save({ tasks: "hide" });
    const { router } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await openMore(/^More, 1 hidden$/);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Customize sidebar…" }));
    await vi.waitFor(() => expect(router.state.location.search).toEqual({ section: "sidebar" }));
  });
});
