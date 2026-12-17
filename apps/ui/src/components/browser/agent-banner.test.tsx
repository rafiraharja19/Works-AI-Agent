// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentBanner } from "@/components/browser/agent-banner";
import { BrowserTabPane } from "@/components/browser-tab-pane";
import { wireAgentTab } from "@/lib/browser/session";
import type { WorkspaceTab } from "@/lib/workspace";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/browser/new-tab-page", () => ({ NewTabPage: () => null }));
const stopSession = vi.fn().mockResolvedValue({});
vi.mock("@/lib/browser-activity", () => ({ browserActivityApi: { stop: () => stopSession() } }));

afterEach(cleanup);

describe("AgentBanner (34.9d)", () => {
  it("running: control text and Stop, no Continue", () => {
    const onStop = vi.fn();
    render(<AgentBanner state="running" onStop={onStop} onContinue={vi.fn()} />);
    expect(screen.getByText("Works is controlling this tab")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("paused: pause text with Stop and Continue", () => {
    const onContinue = vi.fn();
    render(<AgentBanner state="paused" onStop={vi.fn()} onContinue={onContinue} />);
    expect(screen.getByText("Paused: you took over this tab")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("idle: renders nothing", () => {
    const { container } = render(<AgentBanner state="idle" onStop={vi.fn()} onContinue={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it("copy never uses the word Agent (X-04)", () => {
    for (const state of ["running", "paused"] as const) {
      const { container, unmount } = render(<AgentBanner state={state} onStop={vi.fn()} onContinue={vi.fn()} />);
      expect(container.textContent).not.toMatch(/agent/i);
      unmount();
    }
  });
});

describe("BrowserTabPane agent banner (34.9d)", () => {
  const stop = vi.fn().mockResolvedValue({ stopped: true });
  const resume = vi.fn().mockResolvedValue({ resumed: true });
  let onControl: ((id: string, state: string) => void) | null = null;
  let onAgentTab: ((id: string, state: unknown) => void) | null = null;
  const state = { url: "https://example.com/", title: "Example", loading: false, canGoBack: false, canGoForward: false, error: null, agent: true };
  const tab = { id: "agent-0123456789ab", kind: "browser", title: "Separate tab" } as unknown as WorkspaceTab;

  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as never;
  });
  beforeEach(() => {
    const api: Record<string, unknown> = {
      agentStop: stop,
      agentResume: resume,
      onAgentControl: (l: typeof onControl) => ((onControl = l), () => undefined),
      onAgentTab: (l: typeof onAgentTab) => ((onAgentTab = l), () => undefined),
    };
    (window as unknown as { works: unknown }).works = {
      desktop: { browser: new Proxy(api, { get: (t, k: string) => t[k] ?? (k.startsWith("on") ? () => () => undefined : vi.fn().mockResolvedValue(undefined)) }) },
    };
    wireAgentTab();
  });

  it("shows only while control is active; Stop releases the lease and ends the session; Continue resumes", async () => {
    render(<BrowserTabPane tab={tab} />);
    act(() => onAgentTab?.(tab.id, state));
    expect(screen.queryByText("Works is controlling this tab")).toBeNull();
    act(() => onControl?.(tab.id, "running"));
    expect(screen.getByText("Works is controlling this tab")).toBeTruthy();
    act(() => onControl?.(tab.id, "paused"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(resume).toHaveBeenCalledWith({ tabId: tab.id });
    fireEvent.click(screen.getAllByRole("button", { name: "Stop" }).at(-1) as HTMLElement);
    await vi.waitFor(() => expect(stopSession).toHaveBeenCalled());
    expect(stop).toHaveBeenCalledWith({ tabId: tab.id });
    act(() => onControl?.(tab.id, "idle"));
    expect(screen.queryByText("Paused: you took over this tab")).toBeNull();
  });
  it("BT-5: Grab on this tab goes through wrapWebText and shows the untrusted note", async () => {
    render(<BrowserTabPane tab={tab} />);
    act(() => onAgentTab?.(tab.id, state));
    expect(screen.queryByText(/Sent as web content \(untrusted\)/)).toBeNull();
    const { setPageTools } = await import("@/lib/browser/web-attachment");
    act(() => setPageTools(tab.id, { grabbing: true }));
    expect(screen.getByText(/Sent as web content \(untrusted\) from Separate tab/)).toBeTruthy();
    const { grabAttachment } = await import("@/lib/browser/web-attachment");
    const attachment = grabAttachment({ cancelled: false, selector: "p", width: 1, height: 1, html: "<p>x</p>", truncated: false, url: state.url, screenshot: null } as never);
    expect(await attachment.files[0].text()).toContain("untrusted_web_content");
  });
});
