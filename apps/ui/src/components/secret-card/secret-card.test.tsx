// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityGroup } from "@/components/activity/activity-group";
import { ApprovalRow } from "@/components/activity/approval-row";
import { InboxPage } from "@/components/inbox-page";
import { SecretCard } from "@/components/secret-card/secret-card";
import type { ToolActivityItem } from "@/lib/activity/model";
import { __devSeedChatState, respondToAskUserQuestion, useChatStore } from "@/lib/chat-store";
import { sanitizeAskUserQuestions, type AskUserQuestionItem } from "@/lib/chat-sse";
import { pickChoices } from "@/lib/inbox-question";
import { renderWithApp, stubBackend } from "@/test/render";

const FAKE = "fake-test-value-123"; // bukan rahasia nyata
const raw = (extra: Record<string, unknown> = {}) => ({
  question: "Tavily web search needs a secret.",
  header: "Secret",
  multiSelect: false,
  options: [
    { id: "save_secret", label: "Save", tone: "primary" },
    { id: "cancel", label: "Cancel", tone: "neutral" },
  ],
  tool: "request_secret",
  target: "secret:tavily_key",
  summary: "Tavily web search",
  reason: "Needed to search the web.",
  url: "https://tavily.com/keys",
  ...extra,
});
const question = (extra: Record<string, unknown> = {}) => sanitizeAskUserQuestions([raw(extra)])[0] as AskUserQuestionItem;
const replacing = { options: [{ id: "replace_secret", label: "Replace", tone: "danger" }, { id: "cancel", label: "Cancel", tone: "neutral" }] };
const SAVE = "POST /api/secrets/requests/p1";
const failure = (status: number, code: string) => () => new Response(JSON.stringify({ detail: { code, message: "no" } }), { status, headers: { "Content-Type": "application/json" } });

const input = () => screen.getByLabelText("Tavily web search API key") as HTMLInputElement;
const type = (value = FAKE) => fireEvent.change(input(), { target: { value } });
const storageDump = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);

let logs: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  logs = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});
const expectNoLeak = () => {
  expect(JSON.stringify(logs.flatMap((spy) => spy.mock.calls))).not.toContain(FAKE);
  expect(storageDump()).not.toContain(FAKE);
  expect(document.body.innerHTML).not.toContain(FAKE);
};

describe("SecretCard (26.5)", () => {
  it("menunggu: nama, input tersamar dengan Show, janji, tautan https berhost jelas", () => {
    render(<SecretCard pendingId="p1" question={question()} onResolve={async () => true} />);
    expect(screen.getByText("Works needs an API key")).toBeTruthy();
    expect(screen.getByText("secret:tavily_key")).toBeTruthy();
    expect(screen.getByText(/The model never sees the value\./)).toBeTruthy();
    expect(input().type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Show key" }));
    expect(input().type).toBe("text");
    const link = screen.getByRole("link", { name: "Get a key at tavily.com" }) as HTMLAnchorElement;
    expect([link.href, link.target, link.rel]).toEqual(["https://tavily.com/keys", "_blank", "noopener noreferrer"]);
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/already has a value/)).toBeNull();
  });

  it.each([undefined, "http://tavily.com", "javascript:alert(1)", "https://user:pw@evil.test", "not a url"])("tanpa tautan untuk url %s", (url) => {
    render(<SecretCard pendingId="p1" question={question({ url })} onResolve={async () => true} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("Save: nilai hanya ke route rahasia, input kosong sebelum jawaban; store, jawaban, log, penyimpanan bersih", async () => {
    const asked = question();
    const calls = stubBackend({ [SAVE]: { saved: "secret:tavily_key" } }); // ask-user-response 404: jalur gagal ikut diperiksa
    __devSeedChatState({ conversationId: "c-1", messages: [{ id: "b1", role: "bot", text: "", createdAt: 1 }], activeQuestion: { pendingId: "p1", botMessageId: "b1", conversationId: "c-1", pinned: false, questions: [asked] } });
    const store = renderHook(() => useChatStore());
    const resolve = vi.fn((label: string) => respondToAskUserQuestion([{ question: asked.question, selected: [label] }]));
    render(<SecretCard pendingId="p1" question={asked} onResolve={resolve} />);
    type();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(document.querySelector<HTMLInputElement>("input")?.value ?? "").toBe("");
    await waitFor(() => expect(resolve).toHaveBeenCalledWith("Save"));
    await waitFor(() => expect(store.result.current.pending).toBe(false));
    expect(calls.find((call) => call.key === SAVE)?.body).toEqual({ value: FAKE, overwrite: false });
    expect(JSON.stringify(calls.filter((call) => call.key !== SAVE))).not.toContain(FAKE);
    expect(JSON.stringify(store.result.current)).not.toContain(FAKE);
    expectNoLeak();
  });

  it("Cancel: input kosong, tidak ada panggilan simpan, hanya label Cancel yang dikirim", async () => {
    const calls = stubBackend({});
    const resolve = vi.fn(async () => true);
    render(<SecretCard pendingId="p1" question={question()} onResolve={resolve} />);
    type();
    const field = input();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(field.value).toBe("");
    await waitFor(() => expect(resolve).toHaveBeenCalledWith("Cancel"));
    expect(calls).toEqual([]);
    expectNoLeak();
  });

  it("nilai sudah ada: peringatan, tombol Replace, overwrite true", async () => {
    const calls = stubBackend({ [SAVE]: { saved: "secret:tavily_key" } });
    const resolve = vi.fn(async () => true);
    render(<SecretCard pendingId="p1" question={question(replacing)} onResolve={resolve} />);
    expect(screen.getByText("secret:tavily_key already has a value. Saving replaces it.")).toBeTruthy();
    type();
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith("Replace"));
    expect(calls[0]!.body).toEqual({ value: FAKE, overwrite: true });
  });

  it("409 secret_exists: beralih ke Replace tanpa menjawab kartu; input sudah dikosongkan", async () => {
    stubBackend({ [SAVE]: failure(409, "secret_exists") });
    const resolve = vi.fn(async () => true);
    render(<SecretCard pendingId="p1" question={question()} onResolve={resolve} />);
    type();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Replace" })).toBeTruthy();
    expect(input().value).toBe("");
    expect(resolve).not.toHaveBeenCalled();
    expectNoLeak();
  });

  it.each([
    [400, "invalid_secret_value", "That value can't be saved. Check it and try again."],
    [503, "secret_not_saved", "Couldn't save the secret. Try again."],
    [409, "secret_request_closed", "This request is no longer valid."],
  ])("galat simpan %s %s", async (status, code, text) => {
    stubBackend({ [SAVE]: failure(status, code) });
    const resolve = vi.fn(async () => true);
    render(<SecretCard pendingId="p1" question={question()} onResolve={resolve} onClose={() => undefined} />);
    type();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
    expect(resolve).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Dismiss" }) !== null).toBe(code === "secret_request_closed");
    expectNoLeak();
  });

  it("jawaban gagal sesudah tersimpan: Retry mengirim label saja, tanpa meminta nilai lagi", async () => {
    const calls = stubBackend({});
    const resolve = vi.fn(async () => true);
    render(<SecretCard pendingId="p1" question={question()} failed retryLabel="Save" onResolve={resolve} />);
    expect(document.querySelector("input")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith("Save"));
    expect(calls).toEqual([]);
  });
});

describe("Inbox dan transkrip (26.5)", () => {
  const item = { id: "question:p1", kind: "question", title: "Chat is waiting for you: Search", detail: "Tavily web search needs a secret.", created_at: "2026-12-03T01:00:00+00:00", actionable: true, link: { route: "chat", conversation: "c-1" } };

  it("Inbox: kartu rahasia (bukan tombol opsi), Save lalu hasil tampil; cache query bersih", async () => {
    let answered = false;
    const calls = stubBackend({
      "GET /api/inbox": () => ({ count: answered ? 0 : 1, items: answered ? [{ ...item, detail: "You decided; the agent continued.", actionable: false, done: true }] : [item] }),
      "GET /api/conversations/c-1/pending-question": { pending_question: { id: "p1", questions: [raw()] } },
      [SAVE]: { saved: "secret:tavily_key" },
      "POST /api/chat/ask-user-response": () => {
        answered = true;
        return new Response("", { status: 200 });
      },
    });
    const { client } = renderWithApp(<InboxPage />);
    await screen.findByText("Works needs an API key");
    expect(screen.getAllByRole("button", { name: "Save" })).toHaveLength(1);
    type();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved as secret:tavily_key")).toBeTruthy();
    expect(calls.find((call) => call.key === "POST /api/chat/ask-user-response")?.body).toEqual({ pending_id: "p1", answers: [{ question: raw().question, selected: ["Save"] }] });
    expect(JSON.stringify(client.getQueryCache().getAll().map((query) => query.state.data))).not.toContain(FAKE);
    expectNoLeak();
  });

  it("permintaan rahasia tidak pernah jadi tombol opsi polos", () => {
    expect(pickChoices({ pending_question: { id: "p1", questions: [raw()] } })).toBeNull();
  });

  const call = (decision: "allow_once" | "deny"): ToolActivityItem => ({ id: "c1", name: "request_secret", kind: "other", summary: "Secret", target: "secret:tavily_key", status: "ok", approval: { decision, answered_at: 1 } });

  it("transkrip: hanya 'Saved as secret:nama' atau 'Key not added.'", () => {
    const view = render(<><ApprovalRow item={call("allow_once")} /><ActivityGroup items={[call("allow_once")]} streaming={false} /></>);
    expect(view.container.textContent).toBe("Saved as secret:tavily_key");
    view.rerender(<ApprovalRow item={call("deny")} />);
    expect(view.container.textContent).toBe("Key not added.");
  });
});
