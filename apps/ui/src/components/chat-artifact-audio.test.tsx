// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatArtifactAudio } from "@/components/chat-artifact-audio";

vi.mock("@/lib/ai-images", () => ({
  useAiImageUrl: (artifact: Record<string, unknown>) => (artifact.storage_path ? "blob:audio-test" : null),
}));

afterEach(cleanup);

const PATH = "ai-generated/c1/0a0b0c0d-0000-4000-8000-000000000000.wav";
const view = (artifact: Record<string, unknown>) =>
  render(<ChatArtifactAudio artifact={artifact} />);

describe("ChatArtifactAudio", () => {
  it("renders a labelled audio player with the fetched file and the duration", () => {
    const { container } = view({ type: "audio", storage_path: PATH, duration_seconds: 75.4, text: "Halo dunia" });
    const audio = container.querySelector("audio");
    expect(audio).not.toBeNull();
    expect(audio?.getAttribute("src")).toBe("blob:audio-test");
    expect(audio?.hasAttribute("controls")).toBe(true);
    expect(audio?.getAttribute("aria-label")).toBe("Spoken audio");
    expect(screen.getByText("1:15")).toBeTruthy();
  });

  it("offers the spoken text as a collapsible transcript", () => {
    view({ type: "audio", storage_path: PATH, text: "Halo dunia" });
    expect(screen.getByText("Transcript")).toBeTruthy();
    expect(screen.getByText("Halo dunia")).toBeTruthy();
  });

  it("shows a clear message when the file cannot be loaded or the data is malformed", () => {
    view({ type: "audio" });
    expect(screen.getByRole("alert").textContent).toMatch(/audio/i);
    cleanup();
    view({ type: "audio", storage_path: 5 });
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
