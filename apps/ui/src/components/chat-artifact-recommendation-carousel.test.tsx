// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatArtifactRecommendationCarousel } from "@/components/chat-artifact-recommendation-carousel";

// Api harus objek yang sama tiap render, kalau tidak setApi memicu render tanpa henti.
const api = vi.hoisted(() => ({ scrollSnapList: () => [0, 1, 2], selectedScrollSnap: () => 0, canScrollPrev: () => false, canScrollNext: () => true, scrollPrev: () => undefined, scrollNext: () => undefined, on: () => undefined, off: () => undefined }));
vi.mock("embla-carousel-react", () => ({ default: () => [() => undefined, api] }));

afterEach(cleanup);

const artifact = {
  items: [
    { name: "Obsidian", subtitle: "Free for personal use", url: "https://obsidian.md", blurb: "Plain Markdown files." },
    { name: "Logseq", blurb: "Outliner." },
    { name: "Joplin", blurb: "Notes." },
  ],
};

describe("ChatArtifactRecommendationCarousel", () => {
  it("shows a flat item with a Visit link and the shared footer without dots", () => {
    const { container } = render(<ChatArtifactRecommendationCarousel artifact={artifact} />);
    const link = screen.getByRole("link", { name: "Visit" });
    expect(link.getAttribute("href")).toBe("https://obsidian.md");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("data-variant")).toBe("secondary");
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false);
    expect(container.querySelector(".bg-surface-2.p-4")).toBeNull();
    expect(container.querySelectorAll("span.size-1\\.5")).toHaveLength(0);
  });

  it("rejects malformed data", () => {
    render(<ChatArtifactRecommendationCarousel artifact={{ items: [{ name: "x" }] }} />);
    expect(screen.getByText("This artifact's data is incomplete or malformed.")).toBeTruthy();
  });
});
