// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const open = vi.hoisted(() => ({ tab: vi.fn(), team: vi.fn(), load: vi.fn() }));
vi.mock("@/lib/workspace/store", async (actual) => ({ ...(await actual<object>()), openOrFocusWorkspaceTab: open.tab, switchTeam: open.team }));
vi.mock("@/lib/chat-store", async (actual) => ({ ...(await actual<object>()), loadConversation: open.load }));

import { AgentInstructions } from "@/components/settings/agent-instructions";
import { pickOption } from "@/test/pick-option";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const answer = (n: number) => ({ created_at: `2026-01-0${n}T10:00:00Z`, model: `model-${n}`, conversation_id: `c${n}`, profile: "classic", rules: ["classic/base"], tools: ["read_file", "open"] });
const view = (over: Record<string, unknown> = {}) => ({ profile: "classic", env_locked: false, answers: [], ...over });

describe("Developer pane: agent instructions", () => {
  it("shows Classic by default and saves Lean from the menu", async () => {
    const calls = stubBackend({ "GET /api/agent-instructions": view(), "PUT /api/agent-instructions": view({ profile: "lean" }) });
    renderWithApp(<AgentInstructions />);
    const select = await screen.findByRole("combobox", { name: "Instruction set" });
    expect(select.textContent).toContain("Classic");
    await pickOption("Instruction set", /^Lean/);
    await waitFor(() => expect(select.textContent).toContain("Lean"));
    expect(calls.find((call) => call.key === "PUT /api/agent-instructions")?.body).toEqual({ profile: "lean" });
  });

  it("says so and locks the menu when the environment variable decides", async () => {
    stubBackend({ "GET /api/agent-instructions": view({ profile: "lean", env_locked: true }) });
    renderWithApp(<AgentInstructions />);
    expect(await screen.findByText(/AI_CONTEXT_PROFILE/)).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Instruction set" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("lists file and tool names per answer, three first", async () => {
    stubBackend({ "GET /api/agent-instructions": view({ answers: [1, 2, 3, 4].map(answer) }) });
    renderWithApp(<AgentInstructions />);
    const first = await screen.findByRole("button", { name: /model-1/ });
    expect(first.textContent).toContain("Classic · 1 instruction file · 2 tools");
    expect(screen.queryByText("model-4", { exact: false })).toBeNull();
    fireEvent.click(first);
    expect(screen.getByText("classic/base.md")).toBeTruthy();
    expect(screen.getByText("read_file")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show all 4" }));
    expect(screen.getByRole("button", { name: /model-4/ })).toBeTruthy();
  });

  async function openAnswer(conversation: Record<string, unknown> | null) {
    stubBackend({ "GET /api/agent-instructions": view({ answers: [answer(1)] }), ...(conversation ? { "GET /api/conversations/c1": { conversation } } : {}) });
    renderWithApp(<AgentInstructions />);
    fireEvent.click(await screen.findByRole("button", { name: /model-1/ }));
    return (await screen.findByRole("button", { name: "Open chat" })) as HTMLButtonElement;
  }

  it("opens the chat of an answer", async () => {
    const button = await openAnswer({ id: "c1", title: "Plan", bot_id: null, team_id: "umum" });
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    expect(open.tab).toHaveBeenCalledWith({ kind: "chat", conversationId: "c1", title: "Plan" }, undefined);
    expect(open.load).toHaveBeenCalledWith("c1");
    expect(open.team).not.toHaveBeenCalled();
  });

  it("opens a Bot chat inside its team", async () => {
    const button = await openAnswer({ id: "c1", title: "Fix", bot_id: "b1", team_id: "t1" });
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    expect(open.team).toHaveBeenCalledWith("t1");
    expect(open.tab).toHaveBeenCalledWith({ kind: "chat", conversationId: "c1", botId: "b1", title: "Fix" }, { teamId: "t1" });
  });

  it("disables Open chat with a reason when the chat is gone", async () => {
    const button = await openAnswer(null); // stubBackend answers 404 for an unknown route
    expect(await screen.findByText("This chat was deleted.")).toBeTruthy();
    expect(button.disabled).toBe(true);
  });
});
