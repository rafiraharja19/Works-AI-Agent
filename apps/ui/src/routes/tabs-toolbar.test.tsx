// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AppToolbar } from "@/components/app-toolbar";
import { AppShellProvider } from "@/lib/app-shell";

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

describe("source", () => {
  const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

  it("tasks.index.tsx draws no tabs or segments", () => {
    const source = read("tasks.index.tsx");
    expect(source).not.toContain("SegmentedControl");
    expect(source).not.toContain("<nav");
  });
});
