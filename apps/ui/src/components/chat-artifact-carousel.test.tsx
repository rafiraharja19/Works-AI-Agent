// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatArtifactCarousel } from "@/components/chat-artifact-carousel";

// Embla butuh tata letak nyata; di jsdom diganti api tiruan. Geser sungguhan diuji di apps/desktop/test/25b-2-carousel-interaksi.mjs.
const embla = vi.hoisted(() => {
  let index = 0;
  const listeners: Array<() => void> = [];
  const go = (next: number) => {
    index = Math.max(0, Math.min(1, next));
    listeners.forEach((fn) => fn());
  };
  const api = {
    scrollSnapList: () => [0, 1],
    selectedScrollSnap: () => index,
    canScrollPrev: () => index > 0,
    canScrollNext: () => index < 1,
    scrollPrev: () => go(index - 1),
    scrollNext: () => go(index + 1),
    on: (event: string, fn: () => void) => void (event === "select" && listeners.push(fn)),
    off: () => undefined,
  };
  return { api, reset: () => ((index = 0), (listeners.length = 0)) };
});
vi.mock("embla-carousel-react", () => ({ default: () => [() => undefined, embla.api] }));
const quickCreate = vi.hoisted(() => vi.fn(async () => ({ status: "applied" })));
vi.mock("@/lib/chat-sse", async (importOriginal) => ({ ...(await importOriginal<object>()), quickCreateReminder: quickCreate }));

beforeEach(() => embla.reset());
afterEach(cleanup);

const artifact = {
  title: "Set up a local model",
  description: "Four steps.",
  slides: [
    { stepNumber: 2, title: "Pull the model", content: "Download it.", estimatedTime: "5 min", checklist: ["Check free memory", "Run pull"] },
    { title: "Start the server", content: "Run it.", warning: "Port in use.", codeBlock: "ollama serve" },
  ],
};

describe("ChatArtifactCarousel", () => {
  it("shows meta, count, and an unticked checklist that can be ticked and unticked", () => {
    render(<ChatArtifactCarousel artifact={artifact} />);
    expect(screen.getByText("Step 2 · ~5 min")).toBeTruthy();
    expect(screen.getByText("1 of 2")).toBeTruthy();
    const box = screen.getByRole("checkbox", { name: "Check free memory" }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    expect(screen.getByText("Check free memory").className).toContain("line-through");
    expect((screen.getByRole("checkbox", { name: "Run pull" }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
  });

  it("moves with the footer buttons and the arrow keys; only the current slide is interactive", () => {
    const { container } = render(<ChatArtifactCarousel artifact={artifact} />);
    const back = screen.getByRole("button", { name: "Back" }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: "Next" }) as HTMLButtonElement;
    const slides = container.querySelectorAll('[aria-roledescription="slide"]');
    expect(back.disabled).toBe(true);
    expect(slides[1].hasAttribute("inert")).toBe(true);
    fireEvent.click(next);
    expect(screen.getByText("2 of 2")).toBeTruthy();
    expect(next.disabled).toBe(true);
    expect(slides[0].hasAttribute("inert")).toBe(true);
    expect(slides[1].hasAttribute("inert")).toBe(false);
    act(() => void fireEvent.keyDown(back, { key: "ArrowLeft" }));
    expect(screen.getByText("1 of 2")).toBeTruthy();
    expect(container.querySelector("[data-carousel-warning]")?.textContent).toBe("Port in use.");
  });

  it("saves as task from the footer", async () => {
    render(<ChatArtifactCarousel artifact={artifact} />);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save as task" })));
    expect(quickCreate).toHaveBeenCalledWith({ title: "Set up a local model", detail: "Four steps." });
  });

  it("keeps an existing tilde and non-numeric times as written", () => {
    render(<ChatArtifactCarousel artifact={{ slides: [{ title: "A", content: "B", estimatedTime: "~3 menit" }] }} />);
    expect(screen.getByText("Step 1 · ~3 menit")).toBeTruthy();
  });

  it("rejects malformed data", () => {
    render(<ChatArtifactCarousel artifact={{ slides: [] }} />);
    expect(screen.getByText("This artifact's data is incomplete or malformed.")).toBeTruthy();
  });
});
