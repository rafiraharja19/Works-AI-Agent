// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { pickOption } from "@/test/pick-option";
import { stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  toast.dismiss(); // sonner menyimpan toast secara global; jangan bocor ke tes berikut
  cleanup();
  vi.unstubAllGlobals();
});

const memory = (n: number, extra: Record<string, unknown> = {}) => ({ id: `m${n}`, kind: n % 2 ? "preference" : "fact", content: `Memory number ${n}`, importance: 3, source: "user", use_count: n === 1 ? 14 : 0, created_at: "2026-10-22T00:00:00+00:00", last_used_at: null, state: "active", ...extra });
const SEVEN = [1, 2, 3, 4, 5, 6, 7].map((n) => memory(n));
const SUGGESTION = { id: 9, kind: "memory", trigger_kind: "habit", status: "pending", payload: { content: "Your flour supplier is Northfield Mills." }, reason: "untrusted_source", source_kind: "web" };
const SKILL_SUGGESTION = { id: 10, kind: "skill", trigger_kind: "success", status: "pending", payload: { name: "label-allergens", description: "d", instructions: "i" } };

async function renderAt(url: string, backend: Parameters<typeof stubBackend>[0] = {}) {
  const calls = stubBackend({
    "GET /api/memories": { memories: SEVEN, total: 7 },
    "GET /api/learning/proposals": { proposals: [SUGGESTION, SKILL_SUGGESTION] },
    ...backend,
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, calls };
}

const path = (router: Awaited<ReturnType<typeof renderAt>>["router"]) => router.state.location.pathname;
const rows = () => screen.queryAllByRole("button", { name: /^Memory number/ });

describe("Memory page", () => {
  it("has a 24 px title, suggestions, five saved rows, Show all, and New memory last; no tabs", async () => {
    await renderAt("/memory");
    expect((await screen.findByRole("heading", { level: 1, name: "Memory" })).className).toContain("text-settings-title");
    expect(await screen.findByText("Your flour supplier is Northfield Mills.")).toBeTruthy();
    expect(screen.queryByText("label-allergens")).toBeNull(); // usulan skill bukan urusan halaman ini
    await waitFor(() => expect(rows()).toHaveLength(5));
    fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(rows()).toHaveLength(7);
    expect(screen.getByRole("button", { name: "Show less" })).toBeTruthy();
    const saved = screen.getByTestId("saved-memories");
    const buttons = within(saved).getAllByRole("button");
    expect(buttons[buttons.length - 1]!.textContent).toBe("New memory");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("approves a suggestion from the top of the page", async () => {
    const { calls } = await renderAt("/memory", { "POST /api/learning/proposals/9/approve": {} });
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/learning/proposals/9/approve")).toBe(true));
  });

  it("says why each suggestion was not saved automatically", async () => {
    const kinds = { web: "this chat read a web page", browser: "this chat used the browser", attachment: "this chat looked at an attachment", outside_file: "this chat read a file outside your work folder" };
    const held = Object.keys(kinds).map((source_kind, i) => ({ ...SUGGESTION, id: 20 + i, source_kind }));
    await renderAt("/memory", { "GET /api/learning/proposals": { proposals: [...held, { ...SUGGESTION, id: 30, reason: null, source_kind: null }] } });
    for (const text of Object.values(kinds)) expect(await screen.findByText(`Not saved automatically: ${text}. Check that it is really about you.`)).toBeTruthy();
    expect(screen.getByText("Saved to memory when you approve.")).toBeTruthy();
  });

  it("keeps the saved list when suggestions fail to load", async () => {
    await renderAt("/memory", { "GET /api/learning/proposals": new Response("{}", { status: 500 }) });
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(screen.getByRole("button", { name: /retry/i })).toBeTruthy();
  });

  it("searches while typing and filters by type from a menu", async () => {
    await renderAt("/memory", { "GET /api/memories/search": { memories: [memory(20, { via: ["vector"] })] } });
    await waitFor(() => expect(rows()).toHaveLength(5));
    fireEvent.keyDown(screen.getByRole("button", { name: "Type" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Fact/ }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.getByText("3 of 7")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search memories" }), { target: { value: "twenty" } });
    expect(await screen.findByText("Memory number 20")).toBeTruthy();
    expect(screen.queryByText("Your flour supplier is Northfield Mills.")).toBeNull();
  });

  it("opens a memory in one click and restores search, type, and Show all on return", async () => {
    const { router } = await renderAt("/memory");
    await waitFor(() => expect(rows()).toHaveLength(5));
    fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    fireEvent.click(screen.getByRole("button", { name: /^Memory number 6/ }));
    await waitFor(() => expect(path(router)).toBe("/memory/m6"));
    const trail = await screen.findByRole("navigation", { name: "Breadcrumb" });
    fireEvent.click(within(trail).getByRole("button", { name: "Memory" }));
    await waitFor(() => expect(path(router)).toBe("/memory"));
    await waitFor(() => expect(rows()).toHaveLength(7));
  });

  it("?section=suggested focuses the suggestions", async () => {
    await renderAt("/memory?section=suggested");
    await waitFor(() => expect((document.activeElement as HTMLElement).textContent).toContain("Suggested memories"));
  });
});

const openMenu = async (n: number) => {
  fireEvent.keyDown(await screen.findByRole("button", { name: `More: Memory number ${n}` }), { key: "Enter" });
  return screen.findByRole("menu");
};
const owned = (n: number, extra: Record<string, unknown> = {}) => memory(n, { source: "extraction", origin: null, pinned: false, in_profile: false, version_count: 1, expires_at: null, ...extra });
const one = (row: Record<string, unknown>) => ({ "GET /api/memories": { memories: [row], total: 1 } });

describe("Memory rows (31e.11b2)", () => {
  it("marks pinned, in profile, origin, and Until or Ended", async () => {
    const list = [
      owned(1, { origin: "owner_said", pinned: true, in_profile: true }),
      owned(2, { origin: "owner_approved" }),
      owned(3, { source: "user", origin: "owner_said", expires_at: "2099-01-04T12:00:00.000000+00:00" }),
      owned(4, { origin: "outside" }),
      owned(5, { expires_at: "2020-01-02T12:00:00.000000+00:00" }),
    ];
    await renderAt("/memory", { "GET /api/memories": { memories: list, total: 5 } });
    await waitFor(() => expect(rows()).toHaveLength(5));
    const saved = within(screen.getByTestId("saved-memories"));
    for (const text of ["Pinned", "In profile", "You said", "You approved", "Added by you", "Works learned", "Unknown", "Until 4 Jan 2099", "Ended 2 Jan 2020 · not sent"]) expect(saved.getAllByText(text)).toHaveLength(1);
  });

  it("offers Pin, Edit, Until, History (n), Delete, and pins or unpins", async () => {
    const { calls } = await renderAt("/memory", { ...one(owned(1, { version_count: 3 })), "PUT /api/memories/m1/pin": {} });
    const menu = await openMenu(1);
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Pin", "Edit…", "UntilNo end date", "History (3)…", "Delete…"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Pin" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/memories/m1/pin")).toBe(true));
  });

  it("unpins a pinned memory", async () => {
    const { calls } = await renderAt("/memory", { ...one(owned(1, { pinned: true })), "DELETE /api/memories/m1/pin": {} });
    fireEvent.click(within(await openMenu(1)).getByRole("menuitem", { name: "Unpin" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/memories/m1/pin")).toBe(true));
  });

  it("sets Until from a short choice, a picked date, or none", async () => {
    const { calls } = await renderAt("/memory", { ...one(owned(1)), "PUT /api/memories/m1/until": {} });
    const sent = () => calls.filter((call) => call.key === "PUT /api/memories/m1/until").map((call) => (call.body as { expires_at: string | null }).expires_at);
    const choose = async (name: string) => {
      fireEvent.click(within(await openMenu(1)).getByRole("menuitem", { name: /^Until/ }));
      fireEvent.click(await screen.findByRole("menuitem", { name }));
    };
    await choose("1 week");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(Math.round((Date.parse(sent()[0]!) - Date.now()) / 86_400_000)).toBe(7);
    await choose("No end date");
    await waitFor(() => expect(sent()[1]).toBeNull());
    await choose("Pick a date…");
    const dialog = await screen.findByRole("dialog", { name: "Keep until" });
    const field = within(dialog).getByRole("textbox", { name: "End date and time" });
    fireEvent.change(field, { target: { value: "2099-03-05 23:59" } });
    fireEvent.blur(field);
    fireEvent.click(within(dialog).getByRole("button", { name: "Set date" }));
    await waitFor(() => expect(sent()[2]).toBe("2099-03-05T23:59"));
  });

  it("shows History with Current and Restore, and can undo a restore", async () => {
    const versions = [
      { ...owned(1, { origin: "owner_approved" }), superseded_at: null },
      { ...owned(2, { content: "Old text", source: "user" }), superseded_at: "2026-12-27T08:00:00+00:00" },
    ];
    const { calls } = await renderAt("/memory", { ...one(owned(1, { version_count: 2 })), "GET /api/memories/m1/history": { memories: versions }, "POST /api/memories/m2/restore": {}, "POST /api/memories/m1/restore": {} });
    fireEvent.click(within(await openMenu(1)).getByRole("menuitem", { name: "History (2)…" }));
    const dialog = await screen.findByRole("dialog", { name: "History" });
    expect(await within(dialog).findByText("Current")).toBeTruthy();
    expect(within(dialog).getByText("Added by you · 22 Oct · replaced 27 Dec")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/memories/m2/restore")).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/memories/m1/restore")).toBe(true));
  });

  it("says every version goes when deleting, and waits for confirmation", async () => {
    const { calls } = await renderAt("/memory", { ...one(owned(1, { version_count: 3 })), "DELETE /api/memories/m1": { removed: true } });
    fireEvent.click(within(await openMenu(1)).getByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("All its versions are deleted too.");
    expect(calls.some((call) => call.key === "DELETE /api/memories/m1")).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/memories/m1")).toBe(true));
  });

  it("Edit opens the memory page, which says the pin stays", async () => {
    const { router } = await renderAt("/memory", one(owned(1, { pinned: true })));
    fireEvent.click(within(await openMenu(1)).getByRole("menuitem", { name: "Edit…" }));
    await waitFor(() => expect(path(router)).toBe("/memory/m1"));
    expect(await screen.findByText("Pinned. The pin stays on the new text.")).toBeTruthy();
  });

  it("keeps pin and menu on search results", async () => {
    await renderAt("/memory", { ...one(owned(1, { pinned: true, version_count: 3 })), "GET /api/memories/search": { memories: [memory(1)] } });
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search memories" }), { target: { value: "one" } });
    await screen.findByText("Matching memories");
    await waitFor(() => expect(screen.getByText("Pinned")).toBeTruthy());
    expect(within(await openMenu(1)).getByRole("menuitem", { name: "Unpin" })).toBeTruthy();
  });
});

describe("Memory detail", () => {
  it("shows origin and use, saves content and type, with Delete last", async () => {
    const { router, calls } = await renderAt("/memory/m1", { "PATCH /api/memories/m1": memory(1) });
    expect(await screen.findByText("added by you")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect(screen.getByText("used 14×")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Memory" }), { target: { value: "Changed" } });
    pickOption("Type", /^Fact/);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/memories/m1")?.body).toEqual({ content: "Changed", kind: "fact", importance: 3 }));
    await waitFor(() => expect(path(router)).toBe("/memory"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("warns before leaving with unsaved edits", async () => {
    const { router } = await renderAt("/memory/m1");
    fireEvent.change(await screen.findByRole("textbox", { name: "Memory" }), { target: { value: "Draft" } });
    void router.navigate({ to: "/memory" });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Discard unsaved changes?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(path(router)).toBe("/memory/m1");
  });

  it("restores an archived memory and deletes after confirming", async () => {
    const { router, calls } = await renderAt("/memory/m1", { "GET /api/memories": { memories: [memory(1, { state: "archived" })], total: 1 }, "PATCH /api/memories/m1": memory(1), "DELETE /api/memories/m1": { removed: true } });
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/memories/m1")?.body).toEqual({ state: "active" }));
    const buttons = screen.getAllByRole("button");
    expect(buttons[buttons.length - 1]!.textContent).toBe("Delete memory");
    fireEvent.click(screen.getByRole("button", { name: "Delete memory" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(path(router)).toBe("/memory"));
    expect(calls.some((call) => call.key === "DELETE /api/memories/m1")).toBe(true);
  });

  it("says so when the memory is gone", async () => {
    await renderAt("/memory/nope");
    expect(await screen.findByText("This memory no longer exists.")).toBeTruthy();
  });

  it("adds a memory from /memory/new", async () => {
    const { router, calls } = await renderAt("/memory/new", { "POST /api/memories": memory(8) });
    fireEvent.change(await screen.findByRole("textbox", { name: "Memory" }), { target: { value: "New thing" } });
    fireEvent.click(screen.getByRole("button", { name: "Save memory" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/memories")?.body).toEqual({ content: "New thing", kind: "preference", importance: 3 }));
    await waitFor(() => expect(path(router)).toBe("/memory"));
  });
});

describe("old addresses", () => {
  it("Skills & tools has no Memory segment any more", async () => {
    await renderAt("/skills-tools");
    expect(await screen.findByRole("heading", { level: 1, name: "Skills & tools" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Knowledge sections" })).toBeNull();
  });

  it.each([["/knowledge"], ["/knowledge?tab=memory"], ["/knowledge?tab=search"]])("%s opens Memory", async (from) => {
    const { router } = await renderAt(from);
    await waitFor(() => expect(path(router)).toBe("/memory"));
  });

  it.each([
    ["/knowledge?tab=skills", {}],
    ["/knowledge?tab=skills&view=waiting", { section: "waiting" }],
    ["/settings?section=plugins", { type: "plugin" }],
  ])("%s opens Skills & tools", async (from, search) => {
    const { router } = await renderAt(from);
    await waitFor(() => expect(path(router)).toBe("/skills-tools"));
    expect(router.state.location.search).toEqual(search);
    expect(screen.queryByRole("radiogroup", { name: "Knowledge sections" })).toBeNull();
  });
});
