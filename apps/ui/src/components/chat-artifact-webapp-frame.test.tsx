// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ChatArtifactWebApp, WEBAPP_LOAD_TIMEOUT_MS } from "@/components/chat-artifact-webapp";
import { renderWithApp } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const app = { type: "web-app", title: "Todo", content: "<p>hi</p>", source: { type: "plugin", name: "Planner" } };

describe("WebAppFrame (K5)", () => {
  it("names its source and shows the suggestion permission row", async () => {
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" />);
    expect(await screen.findByText("From Planner")).toBeTruthy();
    expect(screen.getByText(/can suggest messages/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow" })).toBeTruthy();
  });

  it("times out with Retry and Open in panel, and Retry remounts the iframe", async () => {
    const onOpenPanel = vi.fn();
    // jsdom langsung memicu load pada iframe; cegat di fase tangkap agar React tidak pernah melihatnya.
    const swallow = (event: Event) => event.stopPropagation();
    document.addEventListener("load", swallow, true);
    onTestFinished(() => document.removeEventListener("load", swallow, true));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" onOpenPanel={onOpenPanel} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(screen.getByTitle("Todo")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(WEBAPP_LOAD_TIMEOUT_MS + 10);
    });
    expect(screen.getByRole("alert").textContent).toContain("too long");
    fireEvent.click(screen.getByRole("button", { name: "Open in panel" }));
    expect(onOpenPanel).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTitle("Todo")).toBeTruthy();
  });

  it("does not time out once the iframe has loaded", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    fireEvent.load(screen.getByTitle("Todo"));
    act(() => {
      vi.advanceTimersByTime(WEBAPP_LOAD_TIMEOUT_MS + 10);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
