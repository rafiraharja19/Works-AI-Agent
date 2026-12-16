// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AgentStatusChip } from "./agent-status-chip";
import { clearAgentStatus, setAgentStatus } from "@/lib/terminal/agent-status";

afterEach(() => {
  cleanup();
  clearAgentStatus("a");
});

describe("AgentStatusChip", () => {
  it("tidak tampil untuk tab tanpa status (bukan agent)", () => {
    const { container } = render(<AgentStatusChip tabId="a" />);
    expect(container.innerHTML).toBe("");
  });

  it("mengikuti status: teks + aria-label + sumber di title, bukan hanya warna", () => {
    render(<AgentStatusChip tabId="a" />);
    act(() => setAgentStatus("a", { status: "waiting", source: "hook" }));
    const chip = screen.getByRole("status");
    expect(chip.textContent).toBe("Waiting for permission");
    expect(chip.getAttribute("aria-label")).toBe("Terminal agent status: Waiting for permission");
    expect(chip.getAttribute("title")).toContain("CLI hook");
    act(() => setAgentStatus("a", { status: "unknown", source: null }));
    expect(screen.getByRole("status").getAttribute("title")).toContain("no signal");
    act(() => clearAgentStatus("a"));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mode compact: ikon saja tetapi tetap berlabel", () => {
    setAgentStatus("a", { status: "working", source: "osc" });
    render(<AgentStatusChip tabId="a" compact />);
    const chip = screen.getByRole("status");
    expect(chip.textContent).toBe("");
    expect(chip.getAttribute("aria-label")).toBe("Terminal agent status: Working");
  });
});
