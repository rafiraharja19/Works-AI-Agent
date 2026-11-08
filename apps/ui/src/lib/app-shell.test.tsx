// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShellProvider, SIDEBAR_COLLAPSED_KEY, SIDEBAR_RAIL_KEY, useAppShell } from "@/lib/app-shell";

/** 14b.2a: sidebar punya tiga keadaan (expanded, rail, hidden) yang berputar dan diingat. */
function Probe() {
  const { mode, collapsed, cycleMode, toggleRail } = useAppShell();
  return (
    <>
    <button type="button" onClick={cycleMode} data-testid="probe">
      {mode}|{String(collapsed)}
    </button>
    <button type="button" onClick={toggleRail} data-testid="rail" />
    </>
  );
}

function stubWide(matches: boolean) {
  window.matchMedia = ((query: string) => ({ matches, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  window.localStorage.clear();
  stubWide(true);
});
afterEach(cleanup);

const mount = () => render(<AppShellProvider><Probe /></AppShellProvider>);
const text = () => screen.getByTestId("probe").textContent;

describe("AppShell modes", () => {
  it("starts expanded and cycles expanded → rail → hidden → expanded", () => {
    mount();
    expect(text()).toBe("expanded|false");
    act(() => fireEvent.click(screen.getByTestId("probe")));
    expect(text()).toBe("rail|false");
    act(() => fireEvent.click(screen.getByTestId("probe")));
    expect(text()).toBe("hidden|true");
    act(() => fireEvent.click(screen.getByTestId("probe")));
    expect(text()).toBe("expanded|false");
  });

  it("remembers the mode across mounts", () => {
    mount();
    act(() => fireEvent.click(screen.getByTestId("probe")));
    expect(window.localStorage.getItem(SIDEBAR_RAIL_KEY)).toBe("1");
    cleanup();
    mount();
    expect(text()).toBe("rail|false");
  });

  it("keeps reading the legacy collapsed key as hidden", () => {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    mount();
    expect(text()).toBe("hidden|true");
  });
});

describe("AppShell toggleRail", () => {
  it("switches expanded ↔ rail and leaves hidden for expanded", () => {
    mount();
    const rail = () => act(() => fireEvent.click(screen.getByTestId("rail")));
    rail();
    expect(text()).toBe("rail|false");
    rail();
    expect(text()).toBe("expanded|false");
    act(() => fireEvent.click(screen.getByTestId("probe")));
    act(() => fireEvent.click(screen.getByTestId("probe")));
    expect(text()).toBe("hidden|true");
    rail();
    expect(text()).toBe("expanded|false");
  });
});
