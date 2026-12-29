// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPaneContent } from "@/components/chat-pane-content";
import { renderWithApp, stubBackend } from "@/test/render";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.scrollTo ??= () => undefined;
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
});

vi.hoisted(() => localStorage.setItem("works.connection", JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "t" })));

const sse = (frame: object) => new Response(`id: 1\ndata: ${JSON.stringify(frame)}\n\n`, { status: 200, headers: { "Content-Type": "text/event-stream" } });
const done = (id: string, cid: string) => sse({ type: "done", conversation_id: cid, message_id: id, message: "OK" });

function backend(cid: string, answer: () => Response) {
  const now = "2026-12-20T00:00:00Z";
  const conversation = { id: cid, title: "T", archived: false, pinned: false, updated_at: now, created_at: now };
  return stubBackend({
    [`GET /api/conversations/${cid}`]: { conversation },
    [`GET /api/conversations/${cid}/messages`]: { messages: [{ id: "m1", conversation_id: cid, parent_id: null, role: "user", content: "Delete the logs", created_at: now }] },
    [`GET /api/conversations/${cid}/active-path`]: { messages: [{ id: "m1" }] },
    [`GET /api/conversations/${cid}/pending-question`]: {
      conversation_id: cid,
      pending_question: {
        id: "p1", conversation_id: cid, tool_name: "ask_user_question", parent_message_id: "m1", expected_leaf_id: "m1",
        questions: [{ question: "Allow this command?", kind: "approval", tool: "run_shell", options: [{ id: "approve", label: "Allow once" }, { id: "deny", label: "Deny" }] }],
      },
    },
    "POST /api/chat/ask-user-response": answer,
    "POST /api/chat/stream": () => done("b2", cid),
  });
}

async function type(cid: string, text: string) {
  renderWithApp(
    <ChatPaneContent groupId="g1" tab={{ id: cid, kind: "chat", title: "T", conversationId: cid, isPinned: false, color: null, status: "idle" }} isActive visiblePanes={1} isFilled={false} railOpen={false} onToggleRail={() => undefined} onOpenRail={() => undefined} />,
  );
  const input = await screen.findByRole("textbox", { name: "Tell Works what to do instead" });
  input.textContent = text;
  fireEvent.input(input);
  fireEvent.keyDown(input, { key: "Enter" });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("typing while an approval card waits", () => {
  it("denies the action without the text, then sends the text as the next message", async () => {
    const calls = backend("r1", () => done("b1", "r1"));
    await type("r1", "List the logs instead");
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/chat/stream")).toBe(true));
    const sent = calls.filter((call) => call.key.startsWith("POST /api/chat/"));
    expect(sent.map((call) => call.key)).toEqual(["POST /api/chat/ask-user-response", "POST /api/chat/stream"]);
    expect(sent[0]!.body).toMatchObject({ answers: [{ selected: ["deny"], other_text: null }] });
    expect(JSON.stringify(sent[1]!.body)).toContain("List the logs instead");
    expect(JSON.stringify(sent[1]!.body)).not.toContain("approve");
  });

  it("keeps the text queued and does not send it when the deny fails", async () => {
    const calls = backend("r2", () => new Response(JSON.stringify({ detail: { code: "pending_not_found", message: "Gone." } }), { status: 409 }));
    await type("r2", "List the logs instead");
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/chat/ask-user-response")).toBe(true));
    expect(await screen.findByText("List the logs instead")).toBeTruthy();
    expect(calls.some((call) => call.key === "POST /api/chat/stream")).toBe(false);
  });
});
