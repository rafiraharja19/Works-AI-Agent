// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SideChatLayout } from "@/components/side-chat-layout";
import { SideChatLayoutMenu } from "@/components/side-chat-layout-menu";
import { __resetSideChatLayout, getSideChatLayout, setSideChatLayout } from "@/lib/side-chat/layout";
import { addTab, emptyState, newTab } from "@/lib/side-chat/model";
import { __devSeedSideChat, getSideChat } from "@/lib/side-chat/store";
import { renderWithApp } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => __resetSideChatLayout());
afterEach(cleanup);

const layoutOf = (container: HTMLElement) => container.querySelector("[data-side-chat-layout]") as HTMLElement;

function setup(open: boolean) {
  return renderWithApp(<SideChatLayout open={open} main={<div data-testid="main">main</div>} panel={<div data-testid="panel">panel</div>} />);
}

describe("SideChatLayout (14b.10c-3/4)", () => {
  it("tertutup: hanya main chat, tanpa panel", async () => {
    const { container } = setup(false);
    expect(await screen.findByTestId("main")).toBeTruthy();
    expect(screen.queryByTestId("panel")).toBeNull();
    expect(layoutOf(container).dataset.sideChatLayout).toBe("closed");
  });

  it("empat posisi memakai arah flex yang sesuai dan main tetap satu elemen yang sama", async () => {
    const { container } = setup(true);
    const main = await screen.findByTestId("main");
    const cases = { right: "flex-row", left: "flex-row-reverse", bottom: "flex-col", top: "flex-col-reverse" } as const;
    for (const [position, cls] of Object.entries(cases)) {
      act(() => setSideChatLayout({ position: position as "left", fill: false }));
      expect(layoutOf(container).className.split(" ")).toContain(cls);
      expect(screen.getByTestId("main")).toBe(main); // tidak dipasang ulang (stream dan gulir main terjaga)
    }
  });

  it("Split menampilkan pemisah yang bisa diubah dengan keyboard dan hasilnya disimpan", async () => {
    setup(true);
    const separator = await screen.findByRole("separator");
    expect(separator.getAttribute("aria-orientation")).toBe("vertical");
    const before = getSideChatLayout().width;
    fireEvent.keyDown(separator, { key: "ArrowLeft" }); // panel kanan: separator ke kiri = panel membesar
    expect(getSideChatLayout().width).toBe(before + 24);
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(getSideChatLayout().width).toBe(before - 24);
    expect(window.localStorage.getItem("works.sideChat.layout")).toContain(String(before - 24));
  });

  it("Fill membuat main inert dan panel menutupi area", async () => {
    const { container } = setup(true);
    await screen.findByTestId("main");
    act(() => setSideChatLayout({ fill: true }));
    expect(layoutOf(container).dataset.sideChatLayout).toBe("fill");
    expect((await screen.findByTestId("main")).parentElement?.hasAttribute("inert")).toBe(true);
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("mengambang: panah menggeser jendela dan Shift+panah mengubah ukurannya, selalu dalam batas", async () => {
    const { container } = setup(true);
    await screen.findByTestId("main");
    act(() => setSideChatLayout({ position: "float", fill: false }));
    expect(layoutOf(container).dataset.sideChatLayout).toBe("float");
    expect(container.querySelectorAll("[data-resize-handle]")).toHaveLength(8);
    const wrapper = container.querySelector("[data-side-chat-wrapper]") as HTMLElement;
    expect(wrapper.className).toContain("shadow-(--shadow-window)");
    expect(wrapper.className).not.toContain("shadow-popover");
    expect(container.querySelector("[data-overlay], .bg-overlay")).toBeNull(); // latar main chat tidak diredupkan
    const grip = await screen.findByRole("button", { name: /Move Side Chat window/ });
    const start = getSideChatLayout().float;
    fireEvent.keyDown(grip, { key: "ArrowDown" });
    expect(getSideChatLayout().float.y).toBeGreaterThanOrEqual(start.y); // dibatasi area (jsdom: 0 px, jadi tak pernah keluar)
    fireEvent.keyDown(grip, { key: "ArrowRight", shiftKey: true });
    expect(getSideChatLayout().float.width).toBeGreaterThanOrEqual(320);
  });
});

describe("SideChatLayoutMenu (Foto 6)", () => {
  it("Move dan Fill and arrange mengubah tata letak", async () => {
    renderWithApp(<SideChatLayoutMenu />);
    fireEvent.keyDown(await screen.findByRole("button", { name: "Side Chat layout" }), { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("menuitemradio", { name: "Left" }), { key: "Enter" });
    expect(getSideChatLayout()).toMatchObject({ position: "left", fill: false });

    fireEvent.keyDown(await screen.findByRole("button", { name: "Side Chat layout" }), { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("menuitemradio", { name: "Fill" }), { key: "Enter" });
    expect(getSideChatLayout().fill).toBe(true);

    fireEvent.keyDown(await screen.findByRole("button", { name: "Side Chat layout" }), { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("menuitemradio", { name: "Float" }), { key: "Enter" });
    expect(getSideChatLayout()).toMatchObject({ position: "float", fill: false });

    fireEvent.keyDown(await screen.findByRole("button", { name: "Side Chat layout" }), { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("menuitemradio", { name: "Split" }), { key: "Enter" });
    expect(getSideChatLayout()).toMatchObject({ position: "right", fill: false }); // dari mengambang kembali ke kanan
  });
});

describe("menu tata letak (revisi pemilik 14b.10c)", () => {
  it("hanya satu tombol tata letak; kliknya membuka menu dan Fill dipilih dari menu", async () => {
    renderWithApp(<SideChatLayoutMenu />);
    expect(screen.queryByRole("button", { name: "Fill Side Chat" })).toBeNull();
    const trigger = await screen.findByRole("button", { name: "Side Chat layout" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Fill" }));
    expect(getSideChatLayout().fill).toBe(true);
  });
});

describe("item Open in window (L5.5)", () => {
  afterEach(() => {
    delete (window as unknown as { works?: unknown }).works;
    __devSeedSideChat(null);
    localStorage.clear();
  });

  it("tanpa jembatan desktop (browser biasa) item tidak ada", async () => {
    renderWithApp(<SideChatLayoutMenu />);
    fireEvent.keyDown(await screen.findByRole("button", { name: "Side Chat layout" }), { key: "Enter" });
    await screen.findByRole("menuitemradio", { name: "Fill" });
    expect(screen.queryByRole("menuitem", { name: "Open in window" })).toBeNull();
  });

  it("item terakhir menu; memilihnya membuka jendela dengan id tab aktif dan tab keluar dari panel", async () => {
    const open = vi.fn().mockResolvedValue(true);
    (window as unknown as { works: unknown }).works = { desktop: { openSideChatWindow: open } };
    __devSeedSideChat(addTab(emptyState("c1"), newTab("tab-1", "m1")));
    renderWithApp(<SideChatLayoutMenu />);
    fireEvent.keyDown(await screen.findByRole("button", { name: "Side Chat layout" }), { key: "Enter" });
    const item = await screen.findByRole("menuitem", { name: "Open in window" });
    const last = screen.getAllByRole("menuitemradio").at(-1)!;
    expect(last.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(item);
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith("tab-1"));
    expect(getSideChat()?.tabs).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("works.sideChatWindow.tab-1")!).conversationId).toBe("c1");
  });

  it("jendela gagal dibuka: tab kembali ke panel", async () => {
    (window as unknown as { works: unknown }).works = { desktop: { openSideChatWindow: vi.fn().mockResolvedValue(false) } };
    __devSeedSideChat(addTab(emptyState("c1"), newTab("tab-1", "m1")));
    renderWithApp(<SideChatLayoutMenu />);
    fireEvent.keyDown(await screen.findByRole("button", { name: "Side Chat layout" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open in window" }));
    await vi.waitFor(() => expect(getSideChat()?.tabs.map((tab) => tab.id)).toEqual(["tab-1"]));
    expect(localStorage.getItem("works.sideChatWindow.tab-1")).toBeNull();
  });
});
