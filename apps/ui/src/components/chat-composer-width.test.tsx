// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});
afterEach(() => cleanup());

const setup = (props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) => {
  stubBackend({});
  const { container } = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={vi.fn(async () => true)} {...props} />);
  const shell = () => container.querySelector(".composer-shell") as HTMLElement;
  return { shell };
};

describe("composer ringkas 70% (34.17f)", () => {
  it("awal ringkas, melebar saat fokus, ringkas lagi saat blur kosong", async () => {
    const { shell } = setup();
    const box = await screen.findByRole("textbox");
    expect(shell().dataset.compact).toBe("true");
    fireEvent.focus(box);
    expect(shell().dataset.compact).toBe("false");
    fireEvent.blur(box);
    expect(shell().dataset.compact).toBe("true");
  });

  it("blur berisi teks tetap lebar", async () => {
    const { shell } = setup({ prefill: null, initialDraft: "halo" } as never);
    const box = await screen.findByRole("textbox");
    fireEvent.focus(box);
    fireEvent.blur(box);
    expect(shell().dataset.compact).toBe("false");
  });

  it("giliran berjalan selalu ringkas walau fokus", async () => {
    const { shell } = setup({ streaming: true });
    const box = await screen.findByRole("textbox");
    fireEvent.focus(box);
    expect(shell().dataset.compact).toBe("true");
  });

  it("pop up terbuka (aria-expanded) tidak menciutkan saat fokus pindah", async () => {
    const { shell } = setup();
    const box = await screen.findByRole("textbox");
    fireEvent.focus(box);
    const trigger = shell().querySelector("button") as HTMLElement;
    trigger.setAttribute("aria-expanded", "true");
    fireEvent.blur(box, { relatedTarget: document.body });
    expect(shell().dataset.compact).toBe("false");
  });
});
