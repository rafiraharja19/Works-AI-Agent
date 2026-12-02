// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactComparisonCard } from "@/components/chat-artifact-comparison-card";

afterEach(cleanup);

const items = [
  { name: "Ollama", url: "https://ollama.com", attributes: [{ label: "License", value: "MIT" }] },
  { name: "LM Studio", attributes: [{ label: "License", value: "Proprietary" }] },
];

describe("ChatArtifactComparisonCard", () => {
  it("uses item names as column headers and attribute labels as row headers", () => {
    render(<ChatArtifactComparisonCard artifact={{ items }} />);
    expect(screen.getByRole("columnheader", { name: "LM Studio" })).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: "License" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Proprietary" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ollama" }).getAttribute("href")).toBe("https://ollama.com");
  });

  it("reports malformed data", () => {
    render(<ChatArtifactComparisonCard artifact={{ items: [items[0]] }} />);
    expect(screen.getByText(/incomplete or malformed/)).toBeTruthy();
  });
});
