// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatToolbarActions } from "@/components/chat-toolbar-actions";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

describe("ChatToolbarActions (N14b-67)", () => {
  it("urutan tetap: Session rail, Side chat, menu", async () => {
    const onSideChat = vi.fn();
    renderWithApp(<ChatToolbarActions railOpen={false} onToggleRail={() => {}} sideChatOpen onSideChat={onSideChat} menu={<button aria-label="More">⋯</button>} />);
    const names = (await screen.findAllByRole("button")).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Show session rail", "Side chat", "More"]);
    const side = screen.getByRole("button", { name: "Side chat" });
    expect(side.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(side);
    expect(onSideChat).toHaveBeenCalledOnce();
  });

  it("Side chat nonaktif tanpa percakapan", async () => {
    renderWithApp(<ChatToolbarActions railOpen onToggleRail={() => {}} sideChatOpen={false} menu={null} />);
    expect((await screen.findByRole("button", { name: "Side chat" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
