// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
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
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.removeItem("works.developerMode");
});

const job = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `Job ${id}`, instruction: "Summarize", schedule_kind: "daily", schedule_spec: { time: "09:00" }, status: "active", catch_up: "skip", mode: "manual", max_seconds: 600, max_steps: 10, notify: {}, next_run_at: null, last_run_at: null, ...extra });
const reminder = (id: string, extra: Record<string, unknown> = {}) => ({ id, title: `Reminder ${id}`, detail: null, due_at: null, priority: "medium", recurrence: "none", is_completed: false, ...extra });
const workflow = (id: string) => ({ id, name: `Flow ${id}`, steps: [{ id: "read", type: "agent", instruction: "Read the menu" }], created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" });
const run = (id: string, extra: Record<string, unknown> = {}) => ({ id, workflow_id: "w1", name: "Flow w1", status: "waiting", current_step: 0, conversation_id: null, error: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", finished_at: null, steps: [{ id: "ask", type: "approval", message: "Continue?" }], results: [{ status: "waiting", message: "Continue?" }], input: "", ...extra });

function backend(extra: Record<string, unknown> = {}) {
  return {
    "GET /api/schedule/jobs": { jobs: [job("j1")] },
    "GET /api/schedule/notify-channels": { channels: [] },
    "GET /api/schedule/jobs/j1/runs": { runs: [] },
    "GET /api/reminders": { reminders: [reminder("r1")] },
    "GET /api/workflows": { workflows: [workflow("w1")] },
    "GET /api/workflows/runs": { runs: [run("run1")] },
    ...extra,
  };
}

async function renderAt(url: string, extra: Record<string, unknown> = {}) {
  const calls = stubBackend(backend(extra));
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, calls };
}

type Rendered = Awaited<ReturnType<typeof renderAt>>;
const path = (router: Rendered["router"]) => router.state.location.pathname;
const sent = (calls: Rendered["calls"], key: string) => calls.some((call) => call.key === key);
const trail = () => screen.getByRole("navigation", { name: "Breadcrumb" });
const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));

async function keepEditing() {
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog.textContent).toContain("Discard unsaved changes?");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
}

async function confirmDelete() {
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
}

describe("Scheduled task page", () => {
  it("spaces every group on the page the same way (pane-group siblings)", async () => {
    await renderAt("/tasks/job/j1");
    const edit = (await screen.findByRole("heading", { name: "Edit Job j1" })).closest("section");
    expect(edit?.classList.contains("pane-group")).toBe(true);
    expect(edit?.previousElementSibling?.classList.contains("pane-card")).toBe(true);
    expect(screen.getByRole("group", { name: "Permissions" }).classList.contains("pane-group")).toBe(true);
  });

  it("has a trail, Run now, the Active switch, and Delete at the bottom", async () => {
    const { router, calls } = await renderAt("/tasks/job/j1", { "POST /api/schedule/jobs/j1/run-now": {}, "POST /api/schedule/jobs/j1/pause": {}, "DELETE /api/schedule/jobs/j1": {} });
    expect(await screen.findByDisplayValue("Job j1")).toBeTruthy();
    expect(trail().textContent).toContain("Tasks");
    expect(trail().textContent).toContain("Job j1");
    await click("Run now");
    await waitFor(() => expect(sent(calls, "POST /api/schedule/jobs/j1/run-now")).toBe(true));
    fireEvent.click(screen.getByRole("switch", { name: "Active" }));
    await waitFor(() => expect(sent(calls, "POST /api/schedule/jobs/j1/pause")).toBe(true));
    const headings = screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);
    expect(headings.at(-1)).toBe("Delete");
    await click("Delete task");
    await confirmDelete();
    await waitFor(() => expect(path(router)).toBe("/tasks"));
    expect(sent(calls, "DELETE /api/schedule/jobs/j1")).toBe(true);
  });

  it("adds a task, and warns before leaving unsaved changes", async () => {
    const { router, calls } = await renderAt("/tasks/job/new", { "POST /api/schedule/jobs": job("j2") });
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Morning" } });
    void router.navigate({ to: "/memory" });
    await keepEditing();
    expect(path(router)).toBe("/tasks/job/new");
    fireEvent.change(screen.getByLabelText(/What should Works do/), { target: { value: "Summarize" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Time" }), { target: { value: "07:15" } });
    fireEvent.blur(screen.getByRole("textbox", { name: "Time" }));
    await click("Create task");
    await waitFor(() => expect(path(router)).toBe("/tasks"));
    expect(sent(calls, "POST /api/schedule/jobs")).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("says so when the task is gone", async () => {
    await renderAt("/tasks/job/nope");
    expect(await screen.findByText("This scheduled task no longer exists.")).toBeTruthy();
  });
});

describe("Reminder page", () => {
  it("marks done, warns about unsaved changes, and deletes after confirming", async () => {
    const { router, calls } = await renderAt("/tasks/reminder/r1", { "POST /api/reminders/r1/complete": reminder("r1"), "PATCH /api/reminders/r1": reminder("r1"), "DELETE /api/reminders/r1": {} });
    fireEvent.click(await screen.findByRole("switch", { name: "Done" }));
    await waitFor(() => expect(calls.some((call) => call.key.includes("/api/reminders/r1"))).toBe(true));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Buy flour" } });
    void router.navigate({ to: "/memory" });
    await keepEditing();
    await click("Delete reminder");
    await confirmDelete();
    await waitFor(() => expect(path(router)).toBe("/tasks"));
    expect(sent(calls, "DELETE /api/reminders/r1")).toBe(true);
  });

  it("adds a reminder and returns to Tasks", async () => {
    const { router, calls } = await renderAt("/tasks/reminder/new", { "POST /api/reminders": reminder("r2") });
    fireEvent.change(await screen.findByLabelText("Title"), { target: { value: "Buy flour" } });
    await click("Create reminder");
    await waitFor(() => expect(path(router)).toBe("/tasks"));
    expect(router.state.location.search).toEqual({ section: "reminders" });
    expect(sent(calls, "POST /api/reminders")).toBe(true);
  });
});

describe("Workflow page", () => {
  it("runs with input, keeps run actions, warns about unsaved steps, and deletes", async () => {
    const { router, calls } = await renderAt("/tasks/workflow/w1", { "POST /api/workflows/w1/run": run("run2"), "POST /api/workflows/runs/run1/approve": {}, "DELETE /api/workflows/w1": {} });
    fireEvent.change(await screen.findByLabelText("Input for Flow w1"), { target: { value: "menu" } });
    await click("Run");
    await waitFor(() => expect(calls.some((call) => call.key.startsWith("POST /api/workflows/w1"))).toBe(true));
    await click("Approve");
    await waitFor(() => expect(sent(calls, "POST /api/workflows/runs/run1/approve")).toBe(true));
    fireEvent.change(screen.getByLabelText("Step 1 instruction"), { target: { value: "Read it twice" } });
    void router.navigate({ to: "/memory" });
    await keepEditing();
    await click("Delete workflow");
    await confirmDelete();
    await waitFor(() => expect(path(router)).toBe("/tasks"));
    expect(sent(calls, "DELETE /api/workflows/w1")).toBe(true);
  });

  it("creates a workflow and returns to Tasks", async () => {
    const { router, calls } = await renderAt("/tasks/workflow/new", { "POST /api/workflows": workflow("w2") });
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Menu" } });
    fireEvent.change(screen.getByLabelText("Step 1 instruction"), { target: { value: "Read" } });
    await click("Create workflow");
    await waitFor(() => expect(path(router)).toBe("/tasks"));
    expect(router.state.location.search).toEqual({ section: "workflows" });
    expect(sent(calls, "POST /api/workflows")).toBe(true);
  });
});

const six = [1, 2, 3, 4, 5, 6];
const activity = (id: string, extra: Record<string, unknown> = {}) => ({ source: "task", id, title: `Work ${id}`, summary: "", status: "done", reason: null, unread: false, conversation_id: null, updated_at: "2026-12-01T00:00:00Z", ...extra });
const list = (extra: Record<string, unknown> = {}) => ({
  "GET /api/schedule/jobs": { jobs: six.map((n) => job(`j${n}`)) },
  "GET /api/audit": { entries: [] },
  "GET /api/activity": { items: six.map((n) => activity(`a${n}`)), waiting_count: 0 },
  ...extra,
});
const sections = () => screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);

describe("Tasks page", () => {
  it("shows every section on one page, five rows each, without tabs or a search box", async () => {
    const { router } = await renderAt("/tasks", list());
    expect(await screen.findByText("Job j5")).toBeTruthy();
    expect(screen.queryByText("Job j6")).toBeNull();
    expect(await screen.findByText("Work a5")).toBeTruthy();
    expect(screen.queryByText("Work a6")).toBeNull();
    expect(sections()).toEqual(["Scheduled", "Reminders", "Workflows", "Activity"]);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    for (const name of [/New scheduled task/, /New reminder/, /New workflow/, /See all activity/]) expect(screen.getByRole("button", { name })).toBeTruthy();
    await click(/New reminder/);
    await waitFor(() => expect(path(router)).toBe("/tasks/reminder/new"));
  });

  it("shows the Audit log row only in Developer mode", async () => {
    window.localStorage.setItem("works.developerMode", "1");
    const { router } = await renderAt("/tasks", list());
    await click(/Audit log/);
    await waitFor(() => expect(path(router)).toBe("/tasks/audit"));
    expect(await screen.findByLabelText("Filter by tool name")).toBeTruthy();
  });

  it("keeps Show all and the scroll position when coming back", async () => {
    const { router } = await renderAt("/tasks", list());
    await click("Show all 6");
    const scroller = () => screen.getByText("Job j1").closest<HTMLElement>(".overflow-y-auto")!;
    scroller().scrollTop = 120;
    fireEvent.scroll(scroller());
    await click(/Job j6/);
    await waitFor(() => expect(path(router)).toBe("/tasks/job/j6"));
    void router.navigate({ to: "/tasks" });
    expect(await screen.findByText("Job j6")).toBeTruthy();
    await waitFor(() => expect(scroller().scrollTop).toBe(120));
  });

  it("ticks a reminder from the list", async () => {
    const { calls } = await renderAt("/tasks", list({ "POST /api/reminders/r1/complete": reminder("r1") }));
    fireEvent.click(await screen.findByRole("checkbox", { name: 'Mark "Reminder r1" as done' }));
    await waitFor(() => expect(calls.some((call) => call.key.includes("/api/reminders/r1"))).toBe(true));
  });

  it.each([
    ["/tasks?tab=scheduled", "/tasks", { section: "scheduled" }],
    ["/tasks?tab=reminders", "/tasks", { section: "reminders" }],
    ["/tasks?tab=workflows", "/tasks", { section: "workflows" }],
    ["/tasks?tab=activity", "/tasks/activity", {}],
    ["/tasks?tab=notifications", "/inbox", null],
    ["/tasks?tab=audit", "/tasks", {}],
    ["/tasks/audit", "/tasks", {}],
  ])("sends the old address %s to %s", async (from, to, search) => {
    const { router } = await renderAt(from, list());
    await waitFor(() => expect(path(router)).toBe(to));
    if (search) await waitFor(() => expect(router.state.location.search).toEqual(search));
  });
});

describe("Activity page", () => {
  it("searches, filters by menu, marks all read, and shows the steps of a deleted workflow's run", async () => {
    const items = [activity("run9", { source: "workflow_run", title: "Flow gone", unread: true }), activity("a2")];
    const { calls } = await renderAt(
      "/tasks/activity",
      list({ "GET /api/activity": { items, waiting_count: 0 }, "GET /api/workflows/runs": { runs: [run("run9", { workflow_id: "gone" })] }, "POST /api/activity/read": {} }),
    );
    expect(await screen.findByText("Flow gone")).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: /filter/i })).toBeTruthy();
    expect(trail().textContent).toContain("Activity");
    await click("Show steps");
    expect(await screen.findByRole("button", { name: "Approve" })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search activity" }), { target: { value: "Work a2" } });
    expect(screen.queryByText("Flow gone")).toBeNull();
    await click("Mark all read");
    await waitFor(() => expect(calls.some((call) => call.key.startsWith("POST /api/activity"))).toBe(true));
  });
});
