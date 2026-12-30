// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { ChatGoalBar } from "@/components/chat-goal-bar";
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GOAL = (phase: string, steps = 2, extra: Record<string, unknown> = {}) => ({
  goal: { text: "Compare the three reports", phase, steps, tokens: 5000, max_steps: 30, max_tokens: 200000, reason: null, updated_at: `2026-10-25T01:00:0${steps}+00:00`, ...extra },
});

describe("Goal bar", () => {
  it("shows one line with the goal, a progress bar and the step count; the chevron opens the detail", async () => {
    stubBackend({ "GET /api/conversations/c1/goal": GOAL("working", 3, { max_steps: 5 }) });
    renderWithApp(<ChatGoalBar conversationId="c1" streaming={false} onContinue={async () => true} />);
    expect(await screen.findByText("Goal: Compare the three reports")).toBeTruthy();
    expect(screen.getByText("3 of 5 steps")).toBeTruthy();
    expect(screen.getByRole("progressbar").firstElementChild?.getAttribute("style")).toContain("width: 60%");
    expect(screen.queryByText(/Working · step 3 of 5/)).toBeNull();
    const chevron = screen.getByRole("button", { name: "Goal details" });
    expect(chevron.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(chevron);
    expect(screen.getByText(/Working · step 3 of 5/)).toBeTruthy();
    expect(chevron.getAttribute("aria-expanded")).toBe("true");
  });

  it("sends one follow-up turn when the judge says continue, and only once", async () => {
    stubBackend({ "GET /api/conversations/c1/goal": GOAL("continue", 2) });
    const onContinue = vi.fn(async () => true);
    renderWithApp(<ChatGoalBar conversationId="c1" streaming={false} onContinue={onContinue} />);
    await waitFor(() => expect(onContinue).toHaveBeenCalledWith("Continue working toward the goal."));
    await new Promise((resolve) => setTimeout(resolve, 100)); // setelah dikirim, query disegarkan: pesan yang sama tidak dikirim ulang
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("starts with a different message on the first step", async () => {
    stubBackend({ "GET /api/conversations/c1/goal": GOAL("continue", 0) });
    const onContinue = vi.fn(async () => true);
    renderWithApp(<ChatGoalBar conversationId="c1" streaming={false} onContinue={onContinue} />);
    await waitFor(() => expect(onContinue).toHaveBeenCalledWith("Begin working on the goal."));
  });

  it("does not send while a turn is running or when the goal is not in the continue phase", async () => {
    for (const [phase, streaming] of [["continue", true], ["done", false], ["stopped", false], ["paused", false], ["waiting", false], ["judging", false]] as const) {
      stubBackend({ "GET /api/conversations/c1/goal": GOAL(phase) });
      const onContinue = vi.fn(async () => true);
      renderWithApp(<ChatGoalBar conversationId="c1" streaming={streaming} onContinue={onContinue} />);
      await screen.findByText("Goal: Compare the three reports");
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(onContinue, `${phase}/${streaming}`).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("keeps the in-stream goal divider in step with the polled phase after the stream closed (N14b-18)", async () => {
    vi.resetModules();
    const { __devSeedChatState, useChatStore } = await import("@/lib/chat-store");
    const { ChatGoalBar: Bar } = await import("@/components/chat-goal-bar");
    const { renderHook, act } = await import("@testing-library/react");
    const hook = renderHook(() => useChatStore());
    act(() => __devSeedChatState({ conversationId: "c1", messages: [{ id: "b1", role: "bot", text: "x", createdAt: 1, streamStatus: "final", goal: { phase: "judging", step: 2, maxSteps: 30, reason: "" } }] as never }));
    stubBackend({ "GET /api/conversations/c1/goal": GOAL("done", 3) });
    renderWithApp(<Bar conversationId="c1" streaming={false} onContinue={async () => true} />);
    await waitFor(() => expect(hook.result.current.messages[0].goal?.phase).toBe("done"));
    expect(hook.result.current.messages[0].goal?.step).toBe(3);
  });

  it("stops the goal from the close button", async () => {
    const calls = stubBackend({ "GET /api/conversations/c1/goal": GOAL("waiting"), "DELETE /api/conversations/c1/goal": { removed: true } });
    renderWithApp(<ChatGoalBar conversationId="c1" streaming={false} onContinue={async () => true} />);
    fireEvent.click(await screen.findByRole("button", { name: "Goal details" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop goal" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/conversations/c1/goal")).toBe(true));
  });

  it("offers Dismiss for a finished goal and shows the reason", async () => {
    stubBackend({ "GET /api/conversations/c1/goal": GOAL("stopped", 30, { reason: "Stopped after 30 steps without finishing." }) });
    renderWithApp(<ChatGoalBar conversationId="c1" streaming={false} onContinue={async () => true} />);
    fireEvent.click(await screen.findByRole("button", { name: "Goal details" }));
    expect(await screen.findByRole("button", { name: "Dismiss goal" })).toBeTruthy();
    expect(screen.getByText(/Stopped after 30 steps/)).toBeTruthy();
  });

  it("renders nothing without a goal or a conversation", async () => {
    stubBackend({ "GET /api/conversations/c1/goal": { goal: null } });
    const none = renderWithApp(<ChatGoalBar conversationId="c1" streaming={false} onContinue={async () => true} />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(none.container.querySelector("section")).toBeNull();
    cleanup();
    const calls = stubBackend({});
    const empty = renderWithApp(<ChatGoalBar conversationId={null} streaming={false} onContinue={async () => true} />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(empty.container.querySelector("section")).toBeNull();
    expect(calls.length).toBe(0);
  });
});

describe("/goal in the composer", () => {
  async function setup(onGoal?: (command: unknown) => Promise<void>) {
    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onGoal={onGoal} />);
    return { onSend, editor: await screen.findByRole("textbox") };
  }
  const type = (editor: HTMLElement, text: string) => {
    editor.textContent = text;
    window.getSelection()!.selectAllChildren(editor);
    window.getSelection()!.collapseToEnd(); // caret di ujung, seperti mengetik
    fireEvent.input(editor);
  };

  it("offers the command only when the composer can handle it", async () => {
    const withHandler = await setup(async () => undefined);
    type(withHandler.editor, "/");
    expect(await screen.findByRole("option", { name: /goal\s*keep working until a goal is done/ })).toBeTruthy();
    cleanup();
    const without = await setup();
    type(without.editor, "/");
    expect(screen.queryByRole("option", { name: /goal\s*keep working/ })).toBeNull();
  });

  it("runs the command instead of sending it as a message", async () => {
    const onGoal = vi.fn(async () => undefined);
    const { onSend, editor } = await setup(onGoal);
    type(editor, "/goal tidy my notes");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onGoal).toHaveBeenCalledWith({ kind: "set", text: "tidy my notes" }));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends the literal text when there is no handler", async () => {
    const { onSend, editor } = await setup();
    type(editor, "/goal x");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("/goal x"));
  });
});
