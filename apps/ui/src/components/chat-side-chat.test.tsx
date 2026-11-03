// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SideChatPanel } from "@/components/chat-side-chat";
import { addTab, emptyState, newTab, patchTab, type SideChatTab } from "@/lib/side-chat/model";
import { __devSeedSideChat, getSideChat } from "@/lib/side-chat/store";
import { renderWithApp } from "@/test/render";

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
    expect(screen.getByText("Reads Rencana · nothing here is added to it")).toBeTruthy();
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
    const panel = await screen.findByLabelText("Side Chat");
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
