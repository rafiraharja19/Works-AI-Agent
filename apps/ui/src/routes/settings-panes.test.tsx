// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/api";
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

afterEach(() => {
  cleanup();
  window.localStorage.removeItem("works.developerMode");
  delete (window as unknown as { works?: unknown }).works;
});

async function renderAt(url: string) {
  stubBackend({});
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const paneLabels = (nav: HTMLElement) => within(nav).getAllByRole("link").map((link) => link.textContent?.trim());

describe("Settings pane list", () => {
  it("lists the panes as links in a left-hand list, in the order of the information map", async () => {
    await renderAt("/settings?section=appearance");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(paneLabels(nav)).toEqual(["Chat", "Appearance", "Sidebar", "Personal", "Models & keys", "Google", "Usage & budget", "Approvals & safety", "Access", "Automations", "Teams & bots", "Subagents", "Coding agents", "Browser & vault", "Data & backups", "Storage", "Diagnostics"]);
  });

  it("shows Developer in the list only while Developer mode is on, and section=developer falls back to Diagnostics", async () => {
    await renderAt("/settings?section=developer");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(within(nav).queryByRole("link", { name: "Developer" })).toBeNull();
    expect(within(nav).getByRole("link", { name: "Diagnostics" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(await screen.findByRole("switch", { name: "Developer mode" }));
    await waitFor(() => expect(within(nav).getByRole("link", { name: "Developer" })).toBeTruthy());
    fireEvent.click(within(nav).getByRole("link", { name: "Diagnostics" }));
    fireEvent.click(await screen.findByRole("switch", { name: "Developer mode" }));
    await waitFor(() => expect(within(nav).queryByRole("link", { name: "Developer" })).toBeNull());
  });

  it("adds Remote and Desktop (desktop app only) in their place in the map", async () => {
    (window as unknown as { works: unknown }).works = { desktop: {} };
    await renderAt("/settings?section=appearance");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(paneLabels(nav)).toEqual(["Chat", "Appearance", "Sidebar", "Notifications", "Personal", "Models & keys", "Google", "Usage & budget", "Approvals & safety", "Access", "Automations", "Teams & bots", "Subagents", "Coding agents", "Browser & vault", "Remote", "Data & backups", "Storage", "Desktop", "Diagnostics"]);
  });

  it("keeps the old section=desktop deep link working next to the new Notifications pane", async () => {
    (window as unknown as { works: unknown }).works = { desktop: {} };
    await renderAt("/settings?section=desktop");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(within(nav).getByRole("link", { name: "Desktop" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: /Notifications/ }).getAttribute("aria-current")).toBeNull();
  });

  it("groups the panes as the mockup does", async () => {
    await renderAt("/settings?section=automations");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    for (const group of ["General", "Models", "Safety", "Work", "Devices"]) expect(nav.textContent).toContain(group);
    expect(within(nav).queryByRole("link", { name: "Connectors" })).toBeNull();
  });

  it("marks the current pane and shows its content", async () => {
    await renderAt("/settings?section=appearance");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(within(nav).getByRole("link", { name: "Appearance" }).getAttribute("aria-current")).toBe("page");
    expect(await screen.findByRole("combobox", { name: "Theme" })).toBeTruthy();
  });

  it("clicking a pane changes the section in the URL and the content", async () => {
    const router = await renderAt("/settings?section=appearance");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    fireEvent.click(within(nav).getByRole("link", { name: "Access" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ section: "access" }));
    await waitFor(() => expect(within(nav).getByRole("link", { name: "Access" }).getAttribute("aria-current")).toBe("page"));
    expect(screen.queryByRole("combobox", { name: "Theme" })).toBeNull();
  });

  it("Models & keys is one page: providers, roles and other keys together", async () => {
    await renderAt("/settings?section=models");
    for (const name of ["Roles", "Providers", "Other keys"]) expect(await screen.findByRole("heading", { name })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Models and keys" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "On this pane" })).toBeNull();
  });

  it.each([
    ["section=keys", "?section=models&at=keys"],
    ["section=models&seg=keys", "?section=models&at=keys"],
    ["section=models&seg=google", "?section=google"],
    ["section=models&at=google", "?section=google"],
    ["section=models&seg=roles", "?section=models"],
    ["section=models&seg=pm", "?section=models"],
  ])("the old address ?%s is redirected", async (from, to) => {
    const router = await renderAt(`/settings?${from}`);
    const google = to === "?section=google";
    expect(await screen.findByRole("heading", { name: google ? "Google sign-in" : "Other keys" })).toBeTruthy();
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(within(nav).getByRole("link", { name: google ? /^Google/ : "Models & keys" }).getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(router.history.location.search).toBe(to));
    expect(router.history.length).toBe(1);
  });

  it.each(["nope"])("unknown section %s opens the first pane and normalizes the URL with replace", async (name) => {
    const router = await renderAt(`/settings?section=${name}`);
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(within(nav).getByRole("link", { name: "Chat" }).getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(router.history.location.search).toBe("?section=chat"));
    expect(router.history.length).toBe(1);
  });

  it("Google has its own pane, and Models & keys no longer carries the Google cards", async () => {
    await renderAt("/settings?section=google");
    for (const name of ["Google sign-in", "Google Drive"]) expect(await screen.findByRole("heading", { name })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Other keys" })).toBeNull();
    cleanup();
    await renderAt("/settings?section=models");
    expect(await screen.findByRole("heading", { name: "Other keys" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Google sign-in" })).toBeNull();
  });

  it("the toolbar has no tab strip of its own and the old tab strip is gone", async () => {
    await renderAt("/settings?section=appearance");
    await screen.findByRole("navigation", { name: "Settings panes" });
    expect(screen.queryByRole("navigation", { name: "Settings sections" })).toBeNull();
  });
});

describe("pane order follows docs/design/works-design.md Lampiran A A3.1", () => {
  const doc = readFileSync(new NodeURL("../../../../docs/design/works-design.md", import.meta.url), "utf8");
  const start = doc.indexOf("#### A3.1 Peta informasi");
  const end = doc.indexOf("#### A3.2", start);
  const section = start >= 0 && end > start ? doc.slice(start, end) : "";
  const mapOrder = [...section.matchAll(/^\| \d+ \| ([A-Za-z&' ]+?) \|/gm)].map((match) => match[1]!.trim());

  it("the panes that exist keep the relative order of the map", async () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    (window as unknown as { works: unknown }).works = { desktop: {} };
    await renderAt("/settings?section=appearance");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    const known = paneLabels(nav).filter((label) => mapOrder.includes(label!));
    const positions = known.map((label) => mapOrder.indexOf(label!));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(known.length).toBeGreaterThanOrEqual(6);
  });
});

describe("source", () => {
  it("settings.tsx no longer draws the underlined tab strip", () => {
    const source = readFileSync(new NodeURL("./settings.tsx", import.meta.url), "utf8");
    expect(source).not.toContain("border-b-2");
    expect(source).not.toContain("Settings sections");
  });
});

describe("Settings layar penuh (36.0a)", () => {
  it("opens a deep link as a full page, not a dialog, with the app sidebar hidden and search focused", async () => {
    await renderAt("/settings?section=appearance");
    expect(await screen.findByRole("combobox", { name: "Theme" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
    expect(document.querySelector("[data-app-sidebar-slot]")?.className).toBe("hidden");
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Search settings" }));
  });

  it("Escape returns to where Settings was opened from and gives focus back to the trigger", async () => {
    const router = await renderAt("/inbox");
    const trigger = await screen.findByRole("link", { name: /^Settings/ });
    trigger.focus();
    fireEvent.click(trigger);
    await screen.findByRole("combobox", { name: "Search settings" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/inbox"));
    expect(document.querySelector("[data-app-sidebar-slot]")?.className).toBe("contents");
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("the narrow panel: Escape closes it before leaving Settings, and picking a pane closes it", async () => {
    const router = await renderAt("/settings?section=appearance");
    const toggle = await screen.findByRole("button", { name: "Browse settings" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(router.state.location.pathname).toBe("/settings");
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("link", { name: "Chat" }));
    await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("false"));
    expect(screen.queryByTestId("settings-sheet-backdrop")).toBeNull();
  });

  it("an Escape already handled by a menu or dialog does not close Settings", async () => {
    const router = await renderAt("/settings?section=appearance");
    await screen.findByRole("navigation", { name: "Settings panes" });
    const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    event.preventDefault();
    window.dispatchEvent(event);
    expect(router.state.location.pathname).toBe("/settings");
  });
});

describe("Settings pane column", () => {
  const css = readFileSync(new NodeURL("../styles.css", import.meta.url), "utf8");

  it("the headers are as tall as the window controls strip", async () => {
    expect(css).toContain("--window-controls-h: 48px"); // = TOOLBAR_HEIGHT di apps/desktop/src/theme.mjs
    expect(css).not.toContain("--settings-modal-title");
    await renderAt("/settings?section=general");
    const back = (await screen.findAllByRole("button", { name: "Back to app" }))[0]!;
    expect(back.parentElement?.className).toContain("h-(--window-controls-h)");
  });

  it("memisahkan header tetap dari wadah gulir daftar pane dan memasang lapisan pudar di atas wadah gulir", async () => {
    await renderAt("/settings?section=chat");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(nav.className).toContain("flex-col");
    expect(nav.className).toContain("overflow-hidden");

    const scroller = nav.querySelector<HTMLElement>("[data-settings-pane-scroll]");
    expect(scroller).toBeTruthy();
    expect(scroller!.className).toContain("overflow-y-auto");

    const back = within(nav).getByRole("button", { name: "Back to app" });
    const search = within(nav).getByRole("combobox", { name: "Search settings" });
    expect(scroller!.contains(back)).toBe(false);
    expect(scroller!.contains(search)).toBe(false);
    expect(scroller!.contains(nav.querySelector("ul"))).toBe(true);

    const fade = scroller!.parentElement?.querySelector<HTMLElement>('[aria-hidden="true"].bg-gradient-to-b');
    expect(fade).toBeTruthy();
    expect(fade!.className).toContain("from-shell");
    expect(fade!.className).toContain("to-transparent");
    expect(fade!.className).toContain("pointer-events-none");

    fireEvent.change(search, { target: { value: "appearance" } });
    const listbox = await screen.findByRole("listbox", { name: "Search results" });
    expect(scroller!.contains(listbox)).toBe(true);
  });
});

describe("Search settings", () => {
  it("finds Plugins, labels it Skills & tools, and opens the plugin list", async () => {
    const router = await renderAt("/settings?section=appearance");
    fireEvent.change(await screen.findByRole("combobox", { name: "Search settings" }), { target: { value: "plugin" } });
    const list = await screen.findByRole("listbox", { name: "Search results" });
    const hit = await within(list).findByRole("option", { name: /Plugins/ });
    expect(hit.textContent).toContain("Skills & tools");
    fireEvent.click(hit);
    await waitFor(() => expect(router.state.location.pathname).toBe("/skills-tools"));
    expect(router.state.location.search).toEqual({ type: "plugin" });
  });

  it("finds an option, moves with the arrow keys, jumps with Enter, and Esc clears the field first", async () => {
    const router = await renderAt("/settings?section=appearance");
    const box = await screen.findByRole("combobox", { name: "Search settings" });
    fireEvent.change(box, { target: { value: "approval" } });
    const list = await screen.findByRole("listbox", { name: "Search results" });
    await waitFor(() => expect(within(list).getAllByRole("option").length).toBeGreaterThan(1));
    expect(within(list).getAllByRole("option")[0].textContent).toContain("Approvals & safety");
    expect(within(list).getAllByRole("option")[0].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(within(list).getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(box, { key: "ArrowUp" });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(router.state.location.search).toMatchObject({ section: "approvals" }));
    expect(screen.queryByRole("listbox", { name: "Search results" })).toBeNull();
    expect((box as HTMLInputElement).value).toBe("");
    fireEvent.change(box, { target: { value: "zzzz" } });
    expect((await screen.findByRole("listbox")).textContent).toContain("No results");
    fireEvent.keyDown(box, { key: "Escape" });
    await waitFor(() => expect((box as HTMLInputElement).value).toBe(""));
    expect(router.state.location.pathname).toBe("/settings");
    fireEvent.keyDown(box, { key: "Escape" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});

describe("Settings frame (22U)", () => {
  it("omits the right-pane header bar and blurb on every pane while Back to app leaves Settings", async () => {
    (window as unknown as { works: unknown }).works = { desktop: {} };
    window.localStorage.setItem("works.developerMode", "1");
    const router = await renderAt("/settings?section=chat");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    const rightPane = nav.nextElementSibling as HTMLElement;
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(21);
    for (const link of links) {
      fireEvent.click(link);
      await waitFor(() => expect(link.getAttribute("aria-current")).toBe("page"));
      expect(document.querySelector("[data-pane-blurb]"), link.textContent ?? "").toBeNull();
      expect(rightPane.querySelector('[class*="--settings-pane-title"]'), link.textContent ?? "").toBeNull();
      expect(rightPane.children).toHaveLength(2);
      expect(rightPane.lastElementChild?.firstElementChild?.classList.contains("settings-scale")).toBe(true);
    }
    fireEvent.click(within(rightPane).getByRole("button", { name: "Back to app" }));
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/settings"));
  });

  it("shows the New badge only during the release it was added in", async () => {
    (window as unknown as { works: unknown }).works = { desktop: { version: "1.10.2" } };
    await renderAt("/settings?section=appearance");
    const nav = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(within(nav).getByRole("link", { name: /Notifications/ }).textContent).toContain("New");
    cleanup();
    (window as unknown as { works: unknown }).works = { desktop: { version: "1.11.0" } };
    await renderAt("/settings?section=appearance");
    const nav2 = await screen.findByRole("navigation", { name: "Settings panes" });
    expect(within(nav2).getByRole("link", { name: /Notifications/ }).textContent).not.toContain("New");
  });

  it("says settings are only on the computer in the remote browser, with a Back button", async () => {
    const spy = vi.spyOn(api, "isRemoteBrowser").mockReturnValue(true);
    await renderAt("/settings?section=chat");
    expect(await screen.findByText("Settings are only on the computer")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Settings panes" })).toBeNull();
    spy.mockRestore();
  });
});
