// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatUserMessage } from "@/components/chat-user-message";
import type { ChatMessage } from "@/lib/chat-store";
import { mapRow } from "@/lib/chat/persistence";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

describe("ChatUserMessage timestamp (revisi pemilik)", () => {
  it("timestamp pertanyaan hanya tampil saat hover atau fokus", async () => {
    const message = { id: "u1", role: "user", text: "Halo", createdAt: Date.now() } as ChatMessage;
    const { container } = renderWithApp(<ChatUserMessage message={message} />);
    await screen.findByText("Halo");
    const wrapper = container.querySelector("time")!.closest("[data-message-time]") as HTMLElement;
    expect(wrapper.className).toContain("opacity-0");
    expect(wrapper.className).toContain("group-hover/user-message:opacity-100");
    expect(wrapper.className).toContain("group-focus-within/user-message:opacity-100");
  });
});

const chips = (container: HTMLElement) => [...container.querySelectorAll("[data-message-chip]")].map((chip) => chip.textContent);
const sent = (text: string, extra: Partial<ChatMessage> = {}) => ({ id: "u1", role: "user", text, createdAt: Date.now(), ...extra }) as ChatMessage;

describe("chip di pesan terkirim (38.2c)", () => {
  it("skill yang tercatat jadi chip di posisi namanya; salin tetap teks asli", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const { container } = renderWithApp(<ChatUserMessage message={sent("Use pdf to summarize", { skills: ["pdf"] })} />);
    await screen.findByRole("button", { name: "Copy message" });
    expect(chips(container)).toEqual(["Skill: pdf"]);
    expect(container.querySelector("[data-message-chip]")!.previousSibling?.textContent).toBe("Use ");
    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    expect(writeText).toHaveBeenCalledWith("Use pdf to summarize");
  });

  it("nama yang tidak ada di teks tetap tampil di depan", async () => {
    const { container } = renderWithApp(<ChatUserMessage message={sent("summarize pdfs", { skills: ["pdf"] })} />);
    await screen.findByRole("button", { name: "Copy message" });
    expect(chips(container)).toEqual(["Skill: pdf"]);
    expect(container.querySelector("[data-message-chip]")!.previousSibling).toBeNull();
  });

  it("pesan mulai goal berchip goal", async () => {
    const { container } = renderWithApp(<ChatUserMessage message={sent("Begin working on the goal.")} goalTurn />);
    await screen.findByRole("button", { name: "Copy message" });
    expect(chips(container)).toEqual(["Command: goal"]);
  });

  it("teks berisi /auto tanpa data perintah tidak berchip", async () => {
    const { container } = renderWithApp(<ChatUserMessage message={sent("/auto /goal pdf")} />);
    await screen.findByRole("button", { name: "Copy message" });
    expect(chips(container)).toEqual([]);
  });

  it("baris tersimpan membawa nama skill dari context_log", () => {
    const row = { id: "u1", role: "user", content: "x", created_at: "2026-01-01T00:00:00Z", context_log: { skills: ["pdf", 5] } };
    expect(mapRow(row as unknown as Parameters<typeof mapRow>[0]).skills).toEqual(["pdf"]);
  });
});
