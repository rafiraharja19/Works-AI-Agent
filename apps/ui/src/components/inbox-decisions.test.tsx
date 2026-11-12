// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { InboxPage } from "@/components/inbox-page";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const decision = {
  pending_id: "p1",
  question: "Run robocopy?",
  tool: "run_shell",
  target: "robocopy D:\\Backup E:\\",
  job_id: null,
  options: [
    { id: "approve", label: "Allow once", tone: "primary" },
    { id: "deny", label: "Deny", tone: "danger" },
  ],
};
const permission = { id: "question:p1", kind: "question", title: "Question in: Plan", detail: "Run robocopy?", created_at: "2026-11-12T01:00:00+00:00", actionable: true, link: { route: "chat", conversation: "c-1" }, decision };

describe("Inbox decisions (8.4)", () => {
  it("answers a permission card with the same endpoint and option id as the chat card, then shows it as Done", async () => {
    let answered = false;
    const calls = stubBackend({
      "GET /api/inbox": () => (answered ? { count: 0, items: [] } : { count: 1, items: [permission] }),
      "POST /api/chat/ask-user-response": () => {
        answered = true;
        return new Response("", { status: 200 });
      },
    });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow once" }));
    await waitFor(() => expect(document.querySelector('[data-inbox-item="question:p1"][data-done]')).toBeTruthy());
    expect(calls.find((c) => c.key === "POST /api/chat/ask-user-response")?.body).toEqual({
      pending_id: "p1",
      answers: [{ question: "Run robocopy?", selected: ["approve"] }],
    });
    expect(screen.getByText("Done")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Deny" })).toBeNull();
    expect(screen.getByText(/Needs your decision/)).toBeTruthy();
  });

  it("sends Deny with its option id", async () => {
    const calls = stubBackend({ "GET /api/inbox": { count: 1, items: [permission] }, "POST /api/chat/ask-user-response": new Response("", { status: 200 }) });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Deny" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/chat/ask-user-response")).toBe(true));
    expect((calls.find((c) => c.key === "POST /api/chat/ask-user-response")?.body as { answers: { selected: string[] }[] }).answers[0]!.selected).toEqual(["deny"]);
  });

  it("keeps the item waiting when the decision cannot be sent", async () => {
    stubBackend({ "GET /api/inbox": { count: 1, items: [permission] }, "POST /api/chat/ask-user-response": new Response("{}", { status: 409 }) });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow once" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Allow once" }).hasAttribute("disabled")).toBe(false));
    expect(document.querySelector("[data-done]")).toBeNull();
  });

  it("renders a done item from the backend dimmed with the Done label and no buttons", async () => {
    const done = { ...permission, actionable: false, done: true, decision: undefined };
    stubBackend({ "GET /api/inbox": { count: 0, items: [done] } });
    renderWithApp(<InboxPage />);
    expect(await screen.findByText("Done")).toBeTruthy();
    const row = document.querySelector('[data-inbox-item="question:p1"]')!;
    expect(row.className).toContain("opacity-45");
    expect(row.querySelector("button")).toBeNull();
  });

  it("approves a waiting tool with Approve", async () => {
    const tool = { id: "tool:csv_diff", kind: "tool", title: "Tool: csv_diff", detail: "", created_at: "", actionable: true, link: { route: "knowledge", tab: "skills" } };
    const calls = stubBackend({ "GET /api/inbox": { count: 1, items: [tool] }, "POST /api/supervisor/tools/csv_diff/approve": {} });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/supervisor/tools/csv_diff/approve")).toBe(true));
  });
  it("clamps the description to two lines with the full text in a tooltip, and shows the target in mono", async () => {
    const long = "Run a very long command. ".repeat(30).trim();
    stubBackend({ "GET /api/inbox": { count: 1, items: [{ ...permission, detail: long }] } });
    renderWithApp(<InboxPage />);
    const detail = (await screen.findByTitle(long)) as HTMLElement;
    expect(detail.className).toContain("line-clamp-2");
    const target = screen.getByTitle(decision.target);
    expect(target.className).toContain("font-mono");
  });
});
