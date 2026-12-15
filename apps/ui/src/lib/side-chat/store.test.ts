import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", async (orig) => ({
  ...(await orig<typeof import("./api")>()),
  listSideChatTabs: vi.fn(async () => []),
  getSideChatPendingQuestion: vi.fn(async () => null),
  createSideChatTab: vi.fn(),
  deleteSideChatTab: vi.fn(async () => undefined),
}));

import * as api from "./api";
import { emptyTab } from "./model";
import { __devSeedSideChats, createSideChat, deleteSideChat, ensureSideChat, getSideChatTab, serverSideChatIds } from "./store";

afterEach(() => __devSeedSideChats([]));

describe("side chat store", () => {
  it("marks a tab the server no longer has as missing and drops it from the server ids", async () => {
    await ensureSideChat("c1", "gone");
    expect(getSideChatTab("gone")?.missing).toBe(true);
    expect(await serverSideChatIds("c1")).toEqual([]);
  });

  it("maps 409 too_many_side_chats to too_many", async () => {
    vi.mocked(api.createSideChatTab).mockRejectedValueOnce(new api.SideChatApiError(409, "too_many_side_chats"));
    expect(await createSideChat("c1", "m1")).toEqual({ error: "too_many" });
  });

  it("delete removes the tab locally and on the server", async () => {
    __devSeedSideChats([emptyTab("a", "c1")]);
    await deleteSideChat("a");
    expect(getSideChatTab("a")).toBeUndefined();
    expect(api.deleteSideChatTab).toHaveBeenCalledWith("c1", "a");
  });

  it("delete with a card waiting needs no confirmation: the tab goes and the server cascades the card", async () => {
    __devSeedSideChats([{ ...emptyTab("w", "c1"), question: { pendingId: "p1", questions: [{ question: "Allow?", options: [{ label: "Yes" }, { label: "No" }] }] } as never }]);
    await deleteSideChat("w");
    expect(getSideChatTab("w")).toBeUndefined();
    expect(api.deleteSideChatTab).toHaveBeenCalledWith("c1", "w");
  });
});
