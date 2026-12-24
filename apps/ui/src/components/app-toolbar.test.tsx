// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { AppToolbar } from "@/components/app-toolbar";
import { AppShellProvider, SIDEBAR_COLLAPSED_KEY, SIDEBAR_RAIL_KEY, useAppShell } from "@/lib/app-shell";
import { renderWithApp } from "@/test/render";

function stubViewport(wide: boolean) {
  const listeners = new Set<() => void>();
  let isWide = wide;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      get matches() {
        return query.includes("900") ? isWide : false;
      },
      media: query,
      addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
    }),
  });
  return {
    resize(next: boolean) {
      isWide = next;
      for (const fn of [...listeners]) fn();
    },
  };
}

function ShellProbe() {
  const shell = useAppShell();
  return (
    <p data-testid="probe">
      {String(shell.sidebarVisible)}|{String(shell.overlayOpen)}
    </p>
  );
}

// Pada lebar docked tombol toolbar disembunyikan (11.2s); jalur toggleRail diuji lewat tombol uji ini.
function RailButton() {
  const { toggleRail } = useAppShell();
  return (
    <button type="button" onClick={toggleRail}>
      rail-test
    </button>
  );
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("AppToolbar", () => {
  it("shows the page title as the page heading with an actions slot, and no sidebar toggle when docked (>= 900 px)", () => {
    stubViewport(true);
    render(
      <AppShellProvider>
        <AppToolbar title="Inbox" actions={<button type="button">Refresh</button>} />
      </AppShellProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Inbox" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Toggle sidebar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();
  });

  it("shows the sidebar toggle below 900 px (overlay), and not on a bare toolbar", () => {
    stubViewport(false);
    const { rerender } = render(
      <AppShellProvider>
        <AppToolbar title="Inbox" />
      </AppShellProvider>,
    );
    expect(screen.getByRole("button", { name: "Toggle sidebar" })).toBeTruthy();
    rerender(
      <AppShellProvider>
        <AppToolbar title="Chat" bare />
      </AppShellProvider>,
    );
    expect(screen.queryByRole("button", { name: "Toggle sidebar" })).toBeNull();
  });

  it("title-fade only when titleFade is set (L7.4)", () => {
    stubViewport(true);
    const { rerender } = render(
      <AppShellProvider>
        <AppToolbar title="Chat A" bare status={<span>s</span>} />
      </AppShellProvider>,
    );
    expect(screen.getByRole("heading", { name: "Chat A" }).className).not.toContain("title-fade");
    rerender(
      <AppShellProvider>
        <AppToolbar title="Chat A" bare titleFade status={<span>s</span>} />
      </AppShellProvider>,
    );
    expect(screen.getByRole("heading", { name: "Chat A" }).className).toContain("title-fade");
  });

  it("toggle is wired to the shell: switches the docked sidebar expanded ↔ rail and persists it", () => {
    stubViewport(true);
    render(
      <AppShellProvider>
        <RailButton />
        <ShellProbe />
      </AppShellProvider>,
    );
    const toggle = screen.getByRole("button", { name: "rail-test" });
    expect(screen.getByTestId("probe").textContent).toBe("true|false");
    fireEvent.click(toggle);
    expect(screen.getByTestId("probe").textContent).toBe("true|false"); // rail tetap terlihat
    expect(window.localStorage.getItem(SIDEBAR_RAIL_KEY)).toBe("1");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("0");
    fireEvent.click(toggle);
    expect(window.localStorage.getItem(SIDEBAR_RAIL_KEY)).toBe("0");
  });

  it("from hidden the toggle brings the sidebar back to expanded", () => {
    stubViewport(true);
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    render(
      <AppShellProvider>
        <RailButton />
        <ShellProbe />
      </AppShellProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "rail-test" }));
    expect(screen.getByTestId("probe").textContent).toBe("true|false");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("0");
  });

  it("restores the collapsed state after a restart", () => {
    stubViewport(true);
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    render(
      <AppShellProvider>
        <ShellProbe />
      </AppShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("false|false");
  });

  it("on narrow screens the toggle opens the overlay instead, and leaves the docked preference alone", () => {
    stubViewport(false);
    render(
      <AppShellProvider>
        <AppToolbar title="Chat" />
        <ShellProbe />
      </AppShellProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    expect(screen.getByTestId("probe").textContent).toBe("true|true");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
  });

  it("closes the overlay when the screen becomes wide", () => {
    const viewport = stubViewport(false);
    render(
      <AppShellProvider>
        <AppToolbar title="Chat" />
        <ShellProbe />
      </AppShellProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    expect(screen.getByTestId("probe").textContent).toBe("true|true");
    act(() => viewport.resize(true));
    expect(screen.getByTestId("probe").textContent).toBe("true|false");
  });
});

describe("AppSidebar collapsed", () => {
  it("is not shown when collapsed on wide screens", async () => {
    stubViewport(true);
    renderWithApp(<AppSidebar pending={0} showSettings collapsed overlayOpen={false} onOverlayClose={vi.fn()} />, "/chat");
    const aside = (await screen.findAllByRole("navigation", { hidden: true }))[0]!.closest("aside")!;
    expect(aside.className).not.toContain("md:flex");
    expect(aside.className).toContain("hidden");
  });
});

describe("every page uses the toolbar", () => {
  const read = (path: string) => readFileSync(new NodeURL(`../${path}`, import.meta.url), "utf8");

  for (const file of ["components/knowledge/skills-tools-list.tsx", "components/tasks/tasks-list.tsx", "routes/pair.tsx", "components/inbox-page.tsx"]) {
    it(`${file} renders AppToolbar and no second h1`, () => {
      const source = read(file);
      expect(source).toContain("<AppToolbar");
      expect(source).not.toContain('<h1 className="font-display');
    });
  }

  it("routes/chat.tsx renders WorkspaceSplitView without AppToolbar or h1", () => {
    const source = read("routes/chat.tsx");
    expect(source).toContain("<WorkspaceSplitView");
    expect(source).not.toContain("<AppToolbar");
    expect(source).not.toContain("<h1");
  });

  it("AppToolbar is the only place that renders an <h1>", () => {
    const files = import.meta.glob("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const offenders = Object.entries(files)
      // Settings is full-window (36.0a): no AppToolbar, its breadcrumb is the page heading.
      // Memory, Skills & tools and Tasks pages give AppToolbar a trail (N-2), which replaces its h1, so they draw their own.
      .filter(([path, text]) => !path.endsWith(".test.tsx") && !path.endsWith("/components/app-toolbar.tsx") && !path.endsWith("/routes/settings.tsx") && !/\/knowledge\/(memory-(detail-)?page|skills-tools-(shell|list))\.tsx$/.test(path) && !/\/tasks\/(tasks-list|task-detail-page)\.tsx$/.test(path) && /<h1[\s>]/.test(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it("the root layout no longer has its own narrow-screen top bar", () => {
    const root = read("routes/__root.tsx");
    expect(root).toContain("AppShellProvider");
    expect(root).not.toContain("Open navigation");
  });
});

describe("window drag region (Electron titleBarOverlay)", () => {
  const css = readFileSync(new NodeURL("../styles.css", import.meta.url), "utf8");

  it("the toolbar element is the draggable region", () => {
    stubViewport(true);
    const { container } = render(
      <AppShellProvider>
        <AppToolbar title="Chat" />
      </AppShellProvider>,
    );
    const header = container.querySelector("header")!;
    expect(header.className).toContain("app-toolbar");
    expect(header.className).toContain("min-h-12"); // 48 px = TOOLBAR_HEIGHT di apps/desktop/src/theme.mjs
  });

  it("styles.css makes it draggable, keeps controls clickable, and leaves room for the native window buttons", () => {
    expect(css).toMatch(/\.app-toolbar\s*\{[^}]*-webkit-app-region:\s*drag/);
    expect(css).toMatch(/\.app-toolbar[^{]*(button|a)[^{]*\{[^}]*-webkit-app-region:\s*no-drag/);
    // P11.2h: header sidebar (.app-toolbar-drag) dan [data-no-drag] juga harus no-drag, kalau tidak klik asli ditelan OS.
    expect(css).toMatch(/\.app-toolbar-drag\s+:is\([^)]*button[^)]*\)[^{]*\{[^}]*-webkit-app-region:\s*no-drag/);
    expect(css).toMatch(/(^|,)\s*\[data-no-drag\]\s*[,{][^}]*-webkit-app-region:\s*no-drag/m);
    expect(css).toMatch(/env\(titlebar-area-x/);
    expect(css).toMatch(/env\(titlebar-area-width/);
  });
});
