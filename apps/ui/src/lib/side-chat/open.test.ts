import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listMessages: vi.fn(),
  createSideChat: vi.fn(),
}));
vi.mock("@/lib/conversations", () => ({ listMessages: mocks.listMessages }));
vi.mock("./store", () => ({ createSideChat: mocks.createSideChat }));

import { NO_ANSWER_MESSAGE, TOO_MANY_MESSAGE, openSideChatMessage, openSideChatTab } from "./open";

beforeEach(() => {
  mocks.listMessages.mockReset();
  mocks.createSideChat.mockReset();
});

describe("openSideChatTab (+ menu and side chat action)", () => {
  it("creates on the server and opens a side-chat tab bound to the parent and the server id", async () => {
    mocks.listMessages.mockResolvedValue([{ id: "u1", role: "user", content: "hi" }, { id: "a1", role: "assistant", content: "answer" }]);
    mocks.createSideChat.mockResolvedValue({ id: "sc-9" });
    const open = vi.fn();
    expect(await openSideChatTab("conv-1", open, { groupId: "g1" })).toBe("opened");
    expect(mocks.createSideChat).toHaveBeenCalledWith("conv-1", "a1");
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0]).toMatchObject({ kind: "side-chat", conversationId: "conv-1", sideChatId: "sc-9" });
    expect(open.mock.calls[0][1]).toEqual({ groupId: "g1" });
  });

  it("reports no_answer without calling the server when there is no assistant answer", async () => {
    mocks.listMessages.mockResolvedValue([{ id: "u1", role: "user", content: "hi" }]);
    const open = vi.fn();
    expect(await openSideChatTab("conv-1", open)).toBe("no_answer");
    expect(mocks.createSideChat).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("passes the server limit error through and opens no tab", async () => {
    mocks.createSideChat.mockResolvedValue({ error: "too_many" });
    const open = vi.fn();
    expect(await openSideChatTab("conv-1", open, { anchorMessageId: "a1" })).toBe("too_many");
    expect(open).not.toHaveBeenCalled();
  });

  it("returns failed when the request throws, and maps results to messages", async () => {
    mocks.createSideChat.mockRejectedValue(new Error("down"));
    expect(await openSideChatTab("conv-1", vi.fn(), { anchorMessageId: "a1" })).toBe("failed");
    expect(openSideChatMessage("too_many")).toBe(TOO_MANY_MESSAGE);
    expect(openSideChatMessage("no_answer")).toBe(NO_ANSWER_MESSAGE);
    expect(openSideChatMessage("failed")).toBe("Could not open a side chat.");
    expect(openSideChatMessage("opened")).toBeNull();
  });
});
