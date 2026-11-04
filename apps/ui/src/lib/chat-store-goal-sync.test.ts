// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const user = { id: "u1", role: "user" as const, text: "kerjakan", createdAt: 1 };
const bot = (goal?: { phase: string; step: number; maxSteps: number; reason: string }) => ({
  id: "b1", role: "bot" as const, text: "langkah 2", createdAt: 2, streamStatus: "final" as const, goal,
});

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
});

async function seeded(messages: unknown[], conversationId = "c1") {
  const store = await import("@/lib/chat-store");
  const view = renderHook(() => store.useChatStore());
  act(() => store.__devSeedChatState({ conversationId, messages: messages as never }));
  return { store, view };
}

describe("syncGoalPhase (N14b-18)", () => {
  it("replaces the stale judging phase of the last goal message with the polled result", async () => {
    const { store, view } = await seeded([user, bot({ phase: "judging", step: 2, maxSteps: 30, reason: "" })]);
    act(() => store.syncGoalPhase("c1", { phase: "continue", step: 2, maxSteps: 30, reason: "belum selesai" }));
    expect(view.result.current.messages[1].goal).toEqual({ phase: "continue", step: 2, maxSteps: 30, reason: "belum selesai" });
    act(() => store.syncGoalPhase("c1", { phase: "done", step: 3, maxSteps: 30, reason: "" }));
    expect(view.result.current.messages[1].goal?.phase).toBe("done");
  });

  it("does not touch the state when the phase is unchanged (no render loop)", async () => {
    const goal = { phase: "judging", step: 2, maxSteps: 30, reason: "" };
    const { store, view } = await seeded([user, bot(goal)]);
    const before = view.result.current.messages;
    act(() => store.syncGoalPhase("c1", { ...goal }));
    expect(view.result.current.messages).toBe(before);
  });

  it("ignores another conversation and messages that never carried a goal", async () => {
    const { store, view } = await seeded([user, bot()]);
    const before = view.result.current.messages;
    act(() => store.syncGoalPhase("c1", { phase: "done", step: 1, maxSteps: 30, reason: "" }));
    act(() => store.syncGoalPhase("other", { phase: "done", step: 1, maxSteps: 30, reason: "" }));
    expect(view.result.current.messages).toBe(before);
  });
});
