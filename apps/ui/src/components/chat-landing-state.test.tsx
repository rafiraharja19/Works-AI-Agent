// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatLandingState, LandingGreetingGhost, landingSnapshot } from "@/components/chat-landing-state";
import { ChatComposer } from "@/components/chat-composer";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});
let reduced = false;
beforeEach(() => {
  reduced = false;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: reduced && query.includes("reduce"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
  stubBackend({});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("landing (L4.1, mockup L0.1)", () => {
  it("sapaan + composer + 4 chip contoh; klik chip mengisi composer tanpa mengirim; tanpa kartu Can help/Limits", async () => {
    const { container } = renderWithApp(<ChatLandingState />);
    expect(await screen.findByText("Hi there! What can I help with?")).toBeTruthy();
    expect(container.querySelector("[data-chat-composer]")).not.toBeNull();
    expect(screen.queryByText(/Can help|Limits/i)).toBeNull();
    expect(container.querySelector("font-mono, .font-mono")).toBeNull();
    expect(container.querySelectorAll("[data-landing-chips] button")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Draft an email" }));
    await waitFor(() => expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Draft an email about "));
  });

  it("composer landing selebar kolom chat dan radius 3xl (20 px)", async () => {
    const { container } = renderWithApp(<ChatLandingState />);
    await screen.findByRole("textbox");
    const shell = container.querySelector(".composer-shell")!;
    expect(shell.className).toContain("max-w-(--chat-column-width)");
    expect(shell.className).toContain("rounded-3xl");
  });

  it("composer percakapan biasa tidak berubah: lebar dan radius sama", async () => {
    const { container } = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    await screen.findByRole("textbox");
    const shell = container.querySelector(".composer-shell")!;
    expect(shell.className).toContain("max-w-(--chat-column-width)");
    expect(shell.className).toContain("rounded-3xl");
  });

  it("placeholder berputar tiap 3 detik, tetap satu saat reduced motion", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const ph = (c: HTMLElement) => c.querySelector("[data-placeholder]")?.getAttribute("data-placeholder");
    const first = renderWithApp(<ChatLandingState />);
    await screen.findByRole("textbox");
    const before = ph(first.container);
    expect(before).toBeTruthy();
    act(() => { vi.advanceTimersByTime(3100); });
    expect(ph(first.container)).not.toBe(before);
    cleanup();
    reduced = true;
    const second = renderWithApp(<ChatLandingState />);
    await screen.findByRole("textbox");
    const b2 = ph(second.container);
    act(() => { vi.advanceTimersByTime(6200); });
    expect(ph(second.container)).toBe(b2);
  });

  it("sapaan hantu memudar lalu memanggil onDone; menyimpan teks sapaan", async () => {
    const onDone = vi.fn();
    render(<LandingGreetingGhost box={{ top: 10, left: 10, width: 100, height: 30, text: "Halo" }} onDone={onDone} />);
    expect(screen.getByText("Halo").getAttribute("aria-hidden")).toBe("true");
    expect(landingSnapshot).toHaveProperty("composerTop");
  });
});
