// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactFeaturedCard } from "@/components/chat-artifact-featured-card";

afterEach(cleanup);

describe("ChatArtifactFeaturedCard", () => {
  it("shows the text and a Visit link styled as a small secondary button", () => {
    render(<ChatArtifactFeaturedCard artifact={{ title: "Ollama", subtitle: "Local models", description: "Runs offline.", url: "https://ollama.com" }} />);
    expect(screen.getByText("Local models")).toBeTruthy();
    expect(screen.getByText("Runs offline.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Visit" });
    expect(link.getAttribute("href")).toBe("https://ollama.com");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("data-variant")).toBe("secondary");
  });

  it("has no link without a url", () => {
    render(<ChatArtifactFeaturedCard artifact={{ title: "Ollama", description: "Runs offline." }} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("reports malformed data", () => {
    render(<ChatArtifactFeaturedCard artifact={{ title: "Ollama" }} />);
    expect(screen.getByText(/incomplete or malformed/)).toBeTruthy();
  });
});
