// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AppToolbar } from "@/components/app-toolbar";
import { AppShellProvider } from "@/lib/app-shell";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(cleanup);

async function renderAt(url: string, backend: Parameters<typeof stubBackend>[0] = {}) {
  stubBackend(backend);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("AppToolbar tabs slot", () => {
  const order = (header: HTMLElement) => [...header.querySelectorAll("h1, [data-testid=tabs], button")].map((el) => el.getAttribute("data-testid") ?? el.tagName.toLowerCase());
  const toolbar = <AppToolbar title="Tasks" tabs={<div data-testid="tabs">tabs</div>} actions={<button type="button">Act</button>} />;

  it("renders the tabs between the title and the actions, without a sidebar toggle when docked", () => {
    render(toolbar); // tanpa provider: shell cadangan = docked (>= 900 px)
    expect(order(screen.getByRole("banner"))).toEqual(["h1", "tabs", "button"]); // judul, tab, aksi
  });

  it("puts the sidebar toggle first below 900 px", () => {
    render(<AppShellProvider>{toolbar}</AppShellProvider>); // matchMedia di-stub false = overlay
    expect(order(screen.getByRole("banner"))).toEqual(["button", "h1", "tabs", "button"]); // toggle, judul, tab, aksi
  });
});

describe("Knowledge page", () => {
  it("shows its sections as a segmented control in the toolbar and switches with the URL", async () => {
    const router = await renderAt("/knowledge?tab=memory");
    const group = await screen.findByRole("radiogroup", { name: "Knowledge sections" });
    expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Memory", "Skills & tools"]);
    expect(within(group).getByRole("radio", { name: "Memory" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("heading", { level: 1 }).closest("header")!.contains(group)).toBe(true);
    fireEvent.click(within(group).getByRole("radio", { name: "Skills & tools" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "skills" }));
    expect(router.state.location.pathname).toBe("/knowledge");
  });

  it("the removed Search tab link falls back to Memory", async () => {
    const router = await renderAt("/knowledge?tab=search");
    const group = await screen.findByRole("radiogroup", { name: "Knowledge sections" });
    expect(within(group).queryByRole("radio", { name: "Search" })).toBeNull();
    expect(within(group).getByRole("radio", { name: "Memory" }).getAttribute("aria-checked")).toBe("true");
    expect(router.state.location.pathname).toBe("/knowledge");
  });

  it("has no underlined tab strip any more", async () => {
    await renderAt("/knowledge?tab=memory");
    await screen.findByRole("radiogroup", { name: "Knowledge sections" });
    expect(screen.queryByRole("navigation", { name: "Knowledge sections" })).toBeNull();
  });
});

describe("Tasks page", () => {
  it("shows four sections, and Audit log only in Developer mode", async () => {
    window.localStorage.removeItem("works.developerMode");
    const router = await renderAt("/tasks?tab=scheduled");
    const group = await screen.findByRole("radiogroup", { name: "Task sections" });
    expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Scheduled", "Reminders", "Workflows", "Activity"]);
    fireEvent.click(within(group).getByRole("radio", { name: "Reminders" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "reminders" }));
    expect(screen.queryByRole("navigation", { name: "Task sections" })).toBeNull();
    cleanup();
    window.localStorage.setItem("works.developerMode", "1");
    await renderAt("/tasks?tab=audit");
    const dev = await screen.findByRole("radiogroup", { name: "Task sections" });
    expect(within(dev).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Scheduled", "Reminders", "Workflows", "Activity", "Audit log"]);
    window.localStorage.removeItem("works.developerMode");
  });

  it("redirects the old Notifications tab to Inbox", async () => {
    const router = await renderAt("/tasks?tab=notifications");
    await waitFor(() => expect(router.state.location.pathname).toBe("/inbox"));
  });

  it("keeps sr-only checkboxes inside a positioned box in the scroller (Notify checkbox page-jump bug)", async () => {
    window.localStorage.removeItem("works.developerMode");
    await renderAt("/tasks?tab=scheduled", { "GET /api/schedule/jobs": { jobs: [] }, "GET /api/schedule/notify-channels": { channels: [] } });
    fireEvent.click(await screen.findByRole("button", { name: "New scheduled task" }));
    const box = await screen.findByRole("checkbox", { name: "Notification list" });
    // Tanpa leluhur `relative` di dalam area gulir, kotak sr-only (absolute) memakai akar `h-dvh overflow-hidden` sebagai acuan dan fokus menggulirnya.
    const anchor = box.closest(".relative");
    expect(anchor).not.toBeNull();
    expect(anchor!.closest(".overflow-y-auto")).not.toBeNull();
  });

  it("normalizes tab=audit in the URL when Developer mode is off", async () => {
    window.localStorage.removeItem("works.developerMode");
    const router = await renderAt("/tasks?tab=audit");
    await screen.findByRole("radiogroup", { name: "Task sections" });
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "scheduled" }));
  });
});

describe("source", () => {
  const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

  it("knowledge.tsx and tasks.tsx no longer draw underlined tabs", () => {
    for (const file of ["knowledge.tsx", "tasks.tsx"]) {
      const source = read(file);
      expect(source, file).toContain("SegmentedControl");
      expect(source, file).not.toContain("border-b-2");
      expect(source, file).not.toContain("<nav");
    }
  });
});
