// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatUserMessage } from "@/components/chat-user-message";
import type { ChatMessage } from "@/lib/chat-store";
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
