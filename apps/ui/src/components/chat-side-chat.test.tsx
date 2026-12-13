// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SideChatPanel } from "@/components/chat-side-chat";
import { addTab, emptyState, newTab, patchTab, type SideChatTab } from "@/lib/side-chat/model";
import { DEFAULT_LAYOUT, setSideChatLayout, getSideChatLayout } from "@/lib/side-chat/layout";
import { __devSeedSideChat, getSideChat } from "@/lib/side-chat/store";
import { renderWithApp } from "@/test/render";

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

const answered = (id: string, question: string, answer: string): SideChatTab => ({
  ...newTab(id, "m1"),
  messages: [
    { id: `${id}-u`, role: "user", text: question, createdAt: "t" },
    { id: `${id}-a`, role: "assistant", text: answer, createdAt: "t" },
  ],
});

function seed(tabs: SideChatTab[]) {
  let state = emptyState("c1");
  for (const tab of tabs) state = addTab(state, tab);
  __devSeedSideChat(state);
}

const NOW = new Date().toISOString();
const dated = (id: string, question: string, answer: string): SideChatTab => ({
  ...newTab(id, "m1"),
  messages: [
    { id: `${id}-u`, role: "user", text: question, createdAt: NOW },
    { id: `${id}-a`, role: "assistant", text: answer, createdAt: NOW },
  ],
});

const props = () => ({ conversationTitle: "Rencana", userName: "u", onNewTab: vi.fn(), onSendToMain: vi.fn(), onFocusMain: vi.fn() });

beforeEach(() => {
  globalThis.crypto ??= {} as Crypto;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => {
  cleanup();
  __devSeedSideChat(null);
});

describe("SideChatPanel (14b.10c)", () => {
  it("menampilkan strip tab, baris Reads, dan jawaban tab aktif; tab lain tidak ikut tampil", async () => {
    seed([answered("a", "pertanyaan satu", "jawaban satu"), answered("b", "pertanyaan dua", "jawaban dua")]);
    renderWithApp(<SideChatPanel {...props()} />);
    expect(await screen.findAllByRole("tab")).toHaveLength(2);
    expect(screen.getByText("Reads this conversation · nothing here is added to it")).toBeTruthy();
    expect(screen.getByText("jawaban dua")).toBeTruthy();
    expect(screen.queryByText("jawaban satu")).toBeNull();
    fireEvent.click(screen.getAllByRole("tab")[0]!);
    expect(await screen.findByText("jawaban satu")).toBeTruthy();
    expect(getSideChat()!.activeTabId).toBe("a");
  });

  it("Send to main chat mengirim teks jawaban ke composer utama (tanpa mengirim)", async () => {
    seed([answered("a", "q", "isi jawaban")]);
    const p = props();
    renderWithApp(<SideChatPanel {...p} />);
    fireEvent.click(await screen.findByRole("button", { name: "Send to main chat" }));
    expect(p.onSendToMain).toHaveBeenCalledWith("isi jawaban");
  });

  it("Ctrl+W menutup tab aktif dan Esc kembali ke composer utama", async () => {
    seed([answered("a", "q1", "a1"), answered("b", "q2", "a2")]);
    const p = props();
    renderWithApp(<SideChatPanel {...p} />);
    const panel = await screen.findByLabelText("Side chat");
    fireEvent.keyDown(panel, { key: "w", ctrlKey: true });
    expect(getSideChat()!.tabs.map((tab) => tab.id)).toEqual(["a"]);
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(p.onFocusMain).toHaveBeenCalledOnce();
  });

  it("tombol + nonaktif di batas 8 tab dengan alasan", async () => {
    seed(Array.from({ length: 8 }, (_, i) => newTab(`t${i}`, "m1")));
    renderWithApp(<SideChatPanel {...props()} />);
    const plus = await screen.findByRole("button", { name: "Up to 8 side chats per conversation" });
    expect((plus as HTMLButtonElement).disabled).toBe(true);
  });

  it("tab yang menjawab menampilkan penanda berjalan dan tab sendiri tidak terpengaruh tab lain", async () => {
    let state = emptyState("c1");
    state = addTab(state, newTab("a", "m1"));
    state = addTab(state, newTab("b", "m1"));
    __devSeedSideChat(patchTab(state, "a", { pending: true }));
    renderWithApp(<SideChatPanel {...props()} />);
    const tabs = await screen.findAllByRole("tab");
    expect(tabs[0]!.querySelector("svg")).toBeTruthy();
    expect(tabs[1]!.querySelector("svg")).toBeNull();
  });
});

describe("SideChatPanel revisi pemilik (14b.10c)", () => {
  it("tombol + berada di luar tablist dan urutan tombol kanan adalah +, aksi tata letak, tutup", async () => {
    seed([answered("a", "q", "a")]);
    renderWithApp(<SideChatPanel {...props()} actions={<button type="button" aria-label="Side Chat layout" />} />);
    const plus = await screen.findByRole("button", { name: "New side chat" });
    expect(screen.getByRole("tablist").contains(plus)).toBe(false);
    const order = [plus, screen.getByRole("button", { name: "Side Chat layout" }), screen.getByRole("button", { name: "Close Side Chat panel" })];
    for (let i = 0; i < order.length - 1; i++) expect(order[i]!.compareDocumentPosition(order[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("aksi jawaban (juga yang terbaru) dan timestamp hanya tampil saat hover atau fokus", async () => {
    seed([dated("a", "tanya", "jawab")]);
    const { container } = renderWithApp(<SideChatPanel {...props()} />);
    await screen.findByText("jawab");
    const rows = Array.from(container.querySelectorAll("[data-message-actions]")) as HTMLElement[];
    expect(rows).toHaveLength(2); // pertanyaan dan jawaban
    for (const row of rows) {
      expect(row.className).toContain("opacity-0");
      expect(row.className).toContain("group-hover/side-message:opacity-100");
      expect(row.className).toContain("focus-within:opacity-100");
    }
    expect(container.querySelectorAll("time")).toHaveLength(2);
    expect(rows[0]!.querySelector("button")).toBeNull(); // pertanyaan: hanya timestamp
    expect(rows[1]!.querySelectorAll("button")).toHaveLength(2); // Copy dan Send to main chat
  });

  it("tanpa createdAt valid (baris lama) tidak ada elemen waktu", async () => {
    seed([answered("a", "q", "jawab")]);
    const { container } = renderWithApp(<SideChatPanel {...props()} />);
    await screen.findByText("jawab");
    expect(container.querySelectorAll("time")).toHaveLength(0);
  });

  it("jawaban yang berjalan menampilkan strip aktivitas tanpa tombol Cancel dan tanpa timestamp", async () => {
    // Waktu mulai dibuat di dalam tes: header berganti ke "responding slowly" setelah 15 dtk, dan `NOW` (waktu muat berkas) bisa sudah lewat 15 dtk di runner padat.
    const started = new Date().toISOString();
    const tab = newTab("a", "m1");
    __devSeedSideChat(
      addTab(emptyState("c1"), {
        ...tab,
        pending: true,
        messages: [
          { id: "u", role: "user", text: "tanya", createdAt: started },
          { id: "s", role: "assistant", text: "", createdAt: started, streaming: true, stages: ["generating"] },
        ],
      }),
    );
    const { container } = renderWithApp(<SideChatPanel {...props()} />);
    expect(await screen.findByText("Working…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(screen.queryByText("Answering…")).toBeNull();
    expect(container.querySelectorAll("time")).toHaveLength(1); // hanya pertanyaan
  });
});

describe("SideChatPanel mengikuti main chat (14b.10e-5/6)", () => {
  it("latar panel sama dengan main chat (bg-background) dan composer memakai cangkang composer main chat", async () => {
    __devSeedSideChat(addTab(emptyState("c1"), answered("a", "q", "jawab")));
    const { container } = renderWithApp(<SideChatPanel {...props()} />);
    await screen.findByText("jawab");
    const panel = container.querySelector("[data-side-chat]") as HTMLElement;
    expect(panel.className).toContain("bg-background");
    expect(panel.className).not.toContain("bg-surface ");
    const composer = container.querySelector("[data-side-composer]") as HTMLElement;
    expect(composer.className).toContain("composer-shell");
    expect(container.querySelector("textarea")).toBeNull();
  });
});

describe("SideChatPanel strip tab (R7, N14b-68)", () => {
  const manyTabs = () => seed(["a", "b", "c", "d", "e"].map((id) => answered(id, "q", "a")));
  const strip = () => screen.getByRole("tablist");
  const overflow = (el: HTMLElement) => {
    Object.defineProperty(el, "scrollWidth", { configurable: true, value: 1000 });
    Object.defineProperty(el, "clientWidth", { configurable: true, value: 200 });
  };

  it("tanpa bilah gulir yang terlihat", async () => {
    manyTabs();
    renderWithApp(<SideChatPanel {...props()} />);
    await screen.findAllByRole("tab");
    expect(strip().className).toContain("side-chat-strip");
    const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
    expect(css).toMatch(/\.side-chat-strip\s*\{[^}]*scrollbar-width:\s*none/);
    expect(css).toMatch(/\.side-chat-strip::-webkit-scrollbar\s*\{[^}]*display:\s*none/);
  });

  it("roda vertikal menggeser scrollLeft dan dibatalkan bawaannya", async () => {
    manyTabs();
    renderWithApp(<SideChatPanel {...props()} />);
    await screen.findAllByRole("tab");
    overflow(strip());
    const event = new WheelEvent("wheel", { deltaY: 80, bubbles: true, cancelable: true });
    strip().dispatchEvent(event);
    expect(strip().scrollLeft).toBe(80);
    expect(event.defaultPrevented).toBe(true);
  });

  it("seret menggeser tanpa memicu klik tab; klik biasa tetap memilih", async () => {
    manyTabs();
    renderWithApp(<SideChatPanel {...props()} />);
    const tabs = await screen.findAllByRole("tab");
    overflow(strip());
    const target = tabs[3]!;
    const active = () => getSideChat()?.activeTabId;
    const before = active();
    fireEvent.pointerDown(target, { pointerType: "mouse", button: 0, clientX: 300, pointerId: 1 });
    fireEvent.pointerMove(strip(), { pointerType: "mouse", clientX: 220, pointerId: 1 });
    fireEvent.pointerUp(target, { pointerType: "mouse", clientX: 220, pointerId: 1 });
    fireEvent.click(target);
    expect(strip().scrollLeft).toBe(80);
    expect(active()).toBe(before);
    await new Promise((resolve) => setTimeout(resolve, 5));
    fireEvent.pointerDown(target, { pointerType: "mouse", button: 0, clientX: 300, pointerId: 1 });
    fireEvent.pointerUp(target, { pointerType: "mouse", clientX: 300, pointerId: 1 });
    fireEvent.click(target);
    expect(active()).not.toBe(before);
  });

  it("fade hanya di sisi yang menyembunyikan konten", async () => {
    manyTabs();
    renderWithApp(<SideChatPanel {...props()} />);
    await screen.findAllByRole("tab");
    overflow(strip());
    fireEvent.scroll(strip());
    expect(strip().dataset.fadeEnd).toBe("true");
    expect(strip().dataset.fadeStart).toBeUndefined();
    strip().scrollLeft = 100;
    fireEvent.scroll(strip());
    expect(strip().dataset.fadeStart).toBe("true");
    strip().scrollLeft = 800;
    fireEvent.scroll(strip());
    expect(strip().dataset.fadeEnd).toBeUndefined();
  });
});

describe("SideChatPanel isi 7.11", () => {
  it("Expand melebarkan panel 380 → 640 lalu Collapse mengembalikan; Reads memakai ikon mata", async () => {
    setSideChatLayout({ ...DEFAULT_LAYOUT });
    seed([answered("a", "q", "jawaban")]);
    const { container } = renderWithApp(<SideChatPanel {...props()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Expand" }));
    expect(getSideChatLayout().width).toBe(640);
    fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
    expect(getSideChatLayout().width).toBe(380);
    expect(container.querySelector("[data-side-chat-reads] svg")).toBeTruthy();
    setSideChatLayout({ ...DEFAULT_LAYOUT });
  });
});

describe("SideChatPanel tooltip header (25c.8)", () => {
  it("tombol header side chat menampilkan tooltip di bawah (data-side=bottom)", async () => {
    setSideChatLayout({ ...DEFAULT_LAYOUT });
    seed([answered("a", "q", "jawaban")]);
    renderWithApp(<SideChatPanel {...props()} />);
    for (const name of ["New side chat", "Expand", "Close Side Chat panel"]) {
      const btn = await screen.findByRole("button", { name });
      fireEvent.focus(btn);
      const tip = await screen.findByRole("tooltip", { name });
      expect(tip.closest("[data-side]")?.getAttribute("data-side")).toBe("bottom");
      fireEvent.blur(btn);
    }
  });
});
