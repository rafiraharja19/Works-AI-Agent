// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactStatus } from "@/components/chat-artifact-status";

afterEach(cleanup);

describe("ChatArtifactStatus", () => {
  it("shows a status word per row and colours only the failed detail", () => {
    render(
      <ChatArtifactStatus
        artifact={{
          items: [
            { label: "Build", status: "completed", detail: "Done in 4 min" },
            { label: "Docs", status: "failed", detail: "Permission denied" },
          ],
        }}
      />,
    );
    expect(screen.getByText("Completed")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText("Permission denied").className).toContain("text-status-danger-text");
    expect(screen.getByText("Done in 4 min").className).toContain("text-muted-foreground");
  });

  it("reports malformed data", () => {
    render(<ChatArtifactStatus artifact={{ items: [{ label: "x", status: "unknown" }] }} />);
    expect(screen.getByText(/incomplete or malformed/)).toBeTruthy();
  });
});
