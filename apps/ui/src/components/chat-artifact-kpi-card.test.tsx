// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactKpiCard } from "@/components/chat-artifact-kpi-card";

afterEach(cleanup);

describe("ChatArtifactKpiCard", () => {
  it("shows values and colours changes with the status text tokens", () => {
    render(
      <ChatArtifactKpiCard
        artifact={{
          items: [
            { label: "Revenue", value: "$48.2k", change: "+12%", trend: "up" },
            { label: "Orders", value: "1,284", change: "−3%", trend: "down" },
            { label: "Refunds", value: "1.9%" },
          ],
        }}
      />,
    );
    expect(screen.getByText("$48.2k").className).toContain("tabular-nums");
    expect(screen.getByText("+12%").className).toContain("text-status-success-text");
    expect(screen.getByText("−3%").className).toContain("text-status-danger-text");
    expect(screen.getByText("Refunds")).toBeTruthy();
  });

  it("reports malformed data", () => {
    render(<ChatArtifactKpiCard artifact={{ items: [] }} />);
    expect(screen.getByText(/incomplete or malformed/)).toBeTruthy();
  });
});
