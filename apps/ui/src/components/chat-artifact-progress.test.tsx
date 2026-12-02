// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactProgress } from "@/components/chat-artifact-progress";

afterEach(cleanup);

describe("ChatArtifactProgress", () => {
  it("keeps labelled progressbars and clamps values", () => {
    render(<ChatArtifactProgress artifact={{ items: [{ label: "Translate", value: 140, caption: "18 of 25" }, { label: "Proofread", value: -5 }] }} />);
    expect(screen.getByRole("progressbar", { name: "Translate" }).getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByRole("progressbar", { name: "Proofread" }).getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByText("100%")).toBeTruthy();
    expect(screen.getByText("18 of 25")).toBeTruthy();
  });

  it("reports malformed data", () => {
    render(<ChatArtifactProgress artifact={{}} />);
    expect(screen.getByText(/incomplete or malformed/)).toBeTruthy();
  });
});
