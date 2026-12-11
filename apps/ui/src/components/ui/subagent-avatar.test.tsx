// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SubagentAvatar } from "@/components/ui/subagent-avatar";
import icons from "@/lib/subagent-icons.json";

afterEach(cleanup);

describe("SubagentAvatar", () => {
  it.each([
    ["blue", "bg-accent-soft"],
    ["green", "bg-status-success-bg"],
    ["amber", "bg-status-warning-bg"],
    ["violet", "bg-status-pro-bg"],
    ["neutral", "bg-surface"],
  ])("tint %s uses its token", (tint, cls) => {
    render(<SubagentAvatar name="Reviewer" tint={tint} />);
    expect(screen.getByRole("img", { name: "Reviewer" }).className).toContain(cls);
  });

  it("falls back to neutral tint and default icon when empty or unknown", () => {
    const { container, rerender } = render(<SubagentAvatar name="A" icon="tidak-ada" tint="merah" />);
    const unknown = container.innerHTML;
    expect(screen.getByRole("img").className).toContain("bg-surface");
    rerender(<SubagentAvatar name="A" />);
    expect(container.innerHTML).toBe(unknown);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("renders an icon for every name in the shared list", () => {
    for (const icon of icons.icons) {
      const { container } = render(<SubagentAvatar name={icon} icon={icon} />);
      expect(container.querySelectorAll("svg")).toHaveLength(1);
      cleanup();
    }
  });

  it("pulses only while running, and only with motion allowed", () => {
    const { rerender } = render(<SubagentAvatar name="A" />);
    expect(screen.getByRole("img").className).not.toContain("animate-[");
    rerender(<SubagentAvatar name="A" running />);
    const cls = screen.getByRole("img").className;
    expect(cls).toContain("motion-safe:animate-[subagent-avatar-run_1.4s");
    expect(cls).not.toMatch(/(^|\s)animate-\[/);
  });

  it("labels with the name and hides the icon from assistive tech", () => {
    const { container } = render(<SubagentAvatar name="Researcher" icon="search" />);
    expect(screen.getByRole("img", { name: "Researcher" })).toBeTruthy();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
