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
    expect(row.className).not.toContain("opacity");
    expect(row.querySelector("span.text-muted-foreground")?.textContent).toBe(permission.title);
    expect(row.querySelector("button")).toBeNull();
  });

  it.each([
    ["tool", "csv_diff", "/api/supervisor/tools/csv_diff/reject"],
    ["plugin", "kitchen-pack", "/api/plugins/kitchen-pack/reject"],
  ])("a waiting %s has Review to its own page and Reject, never Approve", async (kind, name, path) => {
    const item = { id: `${kind}:${name}`, kind, title: name, detail: "", created_at: "", actionable: true, link: { route: "knowledge", tab: "waiting" } };
    const calls = stubBackend({ "GET /api/inbox": { count: 1, items: [item] }, [`POST ${path}`]: {} });
    renderWithApp(<InboxPage />);
    const review = await screen.findByRole("link", { name: "Review" });
    expect(review.getAttribute("href")).toBe(`/skills-tools/review/${kind}/${name}`);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(calls.some((c) => c.key === `POST ${path}`)).toBe(true));
  });
  it("links a task item without a conversation to the Activity page", async () => {
    const task = { id: "background:t1", kind: "background", title: "Background task", detail: "", created_at: "", actionable: true, link: { route: "tasks", tab: "activity" } };
    stubBackend({ "GET /api/inbox": { count: 1, items: [task] } });
    renderWithApp(<InboxPage />);
    expect((await screen.findByRole("link", { name: "Review" })).getAttribute("href")).toBe("/tasks/activity");
  });

  it("links a skill proposal to its review page", async () => {
    const skill = { id: "skill:recap", kind: "skill", title: "Skill: recap", detail: "", created_at: "", actionable: true, link: { route: "knowledge", tab: "waiting" } };
    stubBackend({ "GET /api/inbox": { count: 1, items: [skill] } });
    renderWithApp(<InboxPage />);
    expect((await screen.findByRole("link", { name: "Review and install" })).getAttribute("href")).toBe("/skills-tools/review/skill/recap");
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

describe("Pertanyaan berpilihan di Inbox (I-05)", () => {
  const plain = { id: "question:p9", kind: "question", title: "Chat is waiting for you: Trip", detail: "Which color?", created_at: "2026-11-12T01:00:00+00:00", actionable: true, link: { route: "chat", conversation: "c-9" } };
  const pending = (extra: object = {}) => ({ conversation_id: "c-9", pending_question: { id: "p9", questions: [{ question: "Which color?", options: [{ label: "Red" }, { label: "Blue" }], ...extra }] } });

  it("answers by option label with the same endpoint as the chat card", async () => {
    const calls = stubBackend({
      "GET /api/inbox": { count: 1, items: [plain] },
      "GET /api/conversations/c-9/pending-question": pending(),
      "POST /api/chat/ask-user-response": new Response("", { status: 200 }),
    });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Blue" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/chat/ask-user-response")).toBe(true));
    expect(calls.find((c) => c.key === "POST /api/chat/ask-user-response")?.body).toEqual({ pending_id: "p9", answers: [{ question: "Which color?", selected: ["Blue"] }] });
    expect(screen.getByRole("link", { name: "Open chat" })).toBeTruthy();
  });

  it("leaves multi-select questions to the chat", async () => {
    stubBackend({ "GET /api/inbox": { count: 1, items: [plain] }, "GET /api/conversations/c-9/pending-question": pending({ multiSelect: true }) });
    renderWithApp(<InboxPage />);
    await screen.findByRole("link", { name: "Open chat" });
    await sleepTick();
    expect(screen.queryByRole("button", { name: "Blue" })).toBeNull();
  });
});

const sleepTick = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("Add to job permissions (8.4b)", () => {
  const envelope = { read_folders: [], write_folders: ["d:\\backup"], tools: ["write_file"], shell_patterns: [], max_actions: 200 };
  const jobItem = (grant: unknown) => ({
    ...permission,
    decision: {
      ...decision,
      job_id: "j1",
      grant,
      options: [
        { id: "approve", label: "Allow once", tone: "primary" },
        { id: "approve_session", label: "Allow for this chat", tone: "neutral" },
        { id: "deny", label: "Deny", tone: "neutral" },
      ],
    },
  });
  const grant = { base_hash: "h0", envelope, summary: "write folder d:\\backup", adds: { write_folders: ["d:\\backup"] } };

  it("puts the button between Allow once and Deny, drops the chat-only option, and shows what is added", async () => {
    stubBackend({ "GET /api/inbox": { count: 1, items: [jobItem(grant)] } });
    renderWithApp(<InboxPage />);
    await screen.findByRole("button", { name: "Add to job permissions" });
    const names = [...document.querySelectorAll('[data-inbox-item="question:p1"] [role=group] button')].map((b) => b.textContent);
    expect(names).toEqual(["Allow once", "Add to job permissions", "Deny"]);
    expect(screen.getByText(/Always allow changes in d:\\backup for this job/)).toBeTruthy();
  });

  it("saves, approves the envelope with the new hash, then answers Allow once", async () => {
    const calls = stubBackend({
      "GET /api/inbox": { count: 1, items: [jobItem(grant)] },
      "GET /api/schedule/jobs/j1/envelope": { envelope: null, hash: "h0", approved: true, approved_at: "x", summary: "" },
      "PUT /api/schedule/jobs/j1/envelope": { envelope, hash: "h1", approved: false, approved_at: null, summary: "" },
      "POST /api/schedule/jobs/j1/envelope/approve": { envelope, hash: "h1", approved: true, approved_at: "x", summary: "" },
      "POST /api/chat/ask-user-response": new Response("", { status: 200 }),
    });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to job permissions" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/chat/ask-user-response")).toBe(true));
    const order = calls.map((c) => c.key).filter((k) => k.includes("envelope") || k.includes("ask-user"));
    expect(order).toEqual(["GET /api/schedule/jobs/j1/envelope", "PUT /api/schedule/jobs/j1/envelope", "POST /api/schedule/jobs/j1/envelope/approve", "POST /api/chat/ask-user-response"]);
    expect(calls.find((c) => c.key === "PUT /api/schedule/jobs/j1/envelope")?.body).toEqual(envelope);
    expect(calls.find((c) => c.key === "POST /api/schedule/jobs/j1/envelope/approve")?.body).toEqual({ hash: "h1" });
  });

  it("changes nothing when the job permissions changed since the request was made", async () => {
    const calls = stubBackend({
      "GET /api/inbox": { count: 1, items: [jobItem(grant)] },
      "GET /api/schedule/jobs/j1/envelope": { envelope: null, hash: "OTHER", approved: true, approved_at: "x", summary: "" },
    });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to job permissions" }));
    await waitFor(() => expect(calls.some((c) => c.key === "GET /api/schedule/jobs/j1/envelope")).toBe(true));
    await sleepTick();
    expect(calls.some((c) => c.key.startsWith("PUT") || c.key.includes("ask-user"))).toBe(false);
  });

  it("has no button without a safe proposal, and none for a chat permission", async () => {
    stubBackend({ "GET /api/inbox": { count: 2, items: [jobItem(null), { ...permission, id: "question:p2", decision: { ...decision, pending_id: "p2", grant: null } }] } });
    renderWithApp(<InboxPage />);
    await screen.findAllByRole("button", { name: "Deny" });
    expect(screen.queryByRole("button", { name: "Add to job permissions" })).toBeNull();
  });
});

describe("Inbox mengikuti mockup (11.1j)", () => {
  it("memberi kartu pertanyaan tombol Open chat dan Updates tanpa tombol Details", async () => {
    const waiting = { id: "question:c-1", kind: "question", title: "Question in: Plan", detail: "A plan is ready to approve.", created_at: "2026-11-12T01:00:00+00:00", actionable: true, link: { route: "chat", conversation: "c-1" } };
    const update = { id: "request:r1", kind: "request", title: "Agent skill request rejected: bad-skill", detail: "", created_at: "2026-11-12T01:00:00+00:00", actionable: false, link: { route: "knowledge", tab: "skills" } };
    stubBackend({ "GET /api/inbox": { count: 1, items: [waiting, update] } });
    renderWithApp(<InboxPage />);
    expect(await screen.findByRole("link", { name: "Open chat" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Updates" })).toBeTruthy();
    expect(screen.queryByText(/merged from|one place for every/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Details" })).toBeNull();
  });
});

describe("Not now pada kartu skill (11.1j)", () => {
  const skill = { id: "skill:invoice-extract", kind: "skill", title: "Skill: invoice-extract", detail: "", created_at: "2026-11-12T01:00:00+00:00", actionable: true, link: { route: "knowledge", tab: "skills" } };
  afterEach(() => localStorage.clear());

  it("menyembunyikan kartu, tetap tersembunyi setelah muat ulang, tanpa memanggil backend", async () => {
    const calls = stubBackend({ "GET /api/inbox": { count: 1, items: [skill] } });
    renderWithApp(<InboxPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    await waitFor(() => expect(document.querySelector('[data-inbox-item="skill:invoice-extract"]')).toBeNull());
    expect(calls.some((c) => c.key.startsWith("POST"))).toBe(false);
    cleanup();
    renderWithApp(<InboxPage />);
    await screen.findByText(/Needs your decision/);
    expect(document.querySelector('[data-inbox-item="skill:invoice-extract"]')).toBeNull();
  });
});
