// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeResume, resetInstalledAgentsCache } from "@/lib/terminal/agents";
import type { WorkspaceTab } from "@/lib/workspace";
import { WorkspaceTabViewport } from "./workspace-tab-viewport";

vi.mock("@/components/terminal-tab-pane", () => ({ TerminalTabPane: () => <div data-testid="live-terminal" /> }));
vi.mock("@/components/side-chat-tab-pane", () => ({ SideChatTabPane: () => null }));

const tab = (agentCliId: string): WorkspaceTab =>
  ({ id: "a1", kind: "terminal", title: "Agent", shellId: "agent-cli", agentCliId, dormant: true, status: "idle" }) as WorkspaceTab;

function mockAgents(list: Array<{ id: string; label: string; resume: boolean }>) {
  resetInstalledAgentsCache();
  window.works = { desktop: { terminal: { agents: async () => list } as never } } as never;
}

beforeEach(() => mockAgents([{ id: "claude", label: "Claude Code", resume: true }, { id: "plain", label: "Plain", resume: false }]));
afterEach(() => {
  cleanup();
  delete window.works;
  consumeResume("a1");
});

describe("tab agent dormant (O-3)", () => {
  it("dormant tidak menjalankan terminal; menawarkan Resume dan New session", async () => {
    const onWake = vi.fn();
    render(<WorkspaceTabViewport tab={tab("claude")} onNewTab={() => undefined} onWakeTab={onWake} />);
    expect(screen.queryByTestId("live-terminal")).toBeNull();
    expect(onWake).not.toHaveBeenCalled();
    await screen.findByRole("button", { name: "Resume" });
    expect(screen.getByRole("button", { name: "New session" })).toBeTruthy();
    expect(screen.getByText(/Permission prompts appear in the CLI itself/)).toBeTruthy();
  });

  it("Resume menandai niat resume sekali lalu membangunkan tab; New session tidak", async () => {
    const onWake = vi.fn();
    render(<WorkspaceTabViewport tab={tab("claude")} onNewTab={() => undefined} onWakeTab={onWake} />);
    fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
    expect(onWake).toHaveBeenCalledWith("a1");
    expect(consumeResume("a1")).toBe(true);
    expect(consumeResume("a1")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "New session" }));
    expect(consumeResume("a1")).toBe(false);
  });

  it("agent tanpa resume hanya menawarkan New session", async () => {
    cleanup();
    mockAgents([{ id: "plain", label: "Plain", resume: false }]);
    render(<WorkspaceTabViewport tab={tab("plain")} onNewTab={() => undefined} onWakeTab={() => undefined} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "New session" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });
});
