// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { SplitPanesContext } from "@/lib/workspace/split-panes";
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

const setup = (props: Partial<React.ComponentProps<typeof ChatComposer>> = {}, split = true) => {
  stubBackend({});
  const { container } = renderWithApp(
    <SplitPanesContext value={split}>
      <ChatComposer attachments={[]} prefill={null} onSend={vi.fn(async () => true)} {...props} />
    </SplitPanesContext>,
  );
  const shell = () => container.querySelector(".composer-shell") as HTMLElement;
  return { shell };
};

describe("composer ringkas 70% saat dua panel atau lebih (34.17f, 38.2i)", () => {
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

describe("satu panel atau New chat: selalu 100% (38.2i)", () => {
  it.each([
    ["kosong tanpa fokus", {}, false],
    ["giliran berjalan", { streaming: true }, false],
    ["New chat di layar terbagi", { variant: "landing" }, true],
    ["side chat satu panel", { variant: "side" }, false],
  ] as const)("%s", async (_name, props, split) => {
    const { shell } = setup(props, split);
    await screen.findByRole("textbox");
    expect(shell().dataset.compact).toBe("false");
  });
});
