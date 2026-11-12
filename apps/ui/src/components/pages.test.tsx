// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InboxPage } from "@/components/inbox-page";
import { SetupBanner } from "@/components/setup-banner";
import { SetupPage } from "@/components/setup-page";
import { RemindersTab } from "@/components/tasks/reminders-tab";
import { useInboxCount } from "@/lib/inbox-api";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOT_READY = { ready: false, providers_with_key: [], folders: 0, docker: false, steps: [{ id: "provider", done: false, required: true }] };
const READY = { ...NOT_READY, ready: true, providers_with_key: ["gemini"], steps: [{ id: "provider", done: true, required: true }] };

describe("SetupBanner", () => {
  it("reminds the user to finish setup when no provider has a key", async () => {
    stubBackend({ "GET /api/setup/status": NOT_READY });
    renderWithApp(<SetupBanner />);
    expect(await screen.findByText(/not connected to an AI provider/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Finish setup" }).getAttribute("href")).toBe("/setup");
  });

  it("stays out of the way once a provider is connected", async () => {
    stubBackend({ "GET /api/setup/status": READY });
    const { container } = renderWithApp(<SetupBanner />);
    await waitFor(() => expect(container.querySelector("[role=status]")).toBeNull());
  });
});

describe("SetupPage", () => {
  it("saves the Gemini key, tests it and reports success; Start chatting unlocks", async () => {
    let ready = false;
    const calls = stubBackend({
      "GET /api/setup/status": () => (ready ? READY : NOT_READY),
      "GET /api/permissions/folders": { folders: [] },
      "PUT /api/secrets/gemini_api_key": () => ({ saved: true }),
      "POST /api/secrets/gemini_api_key/test": () => {
        ready = true;
        return { ok: true, detail: "Key accepted." };
      },
    });
    renderWithApp(<SetupPage />);
    const input = await screen.findByLabelText(/Gemini API key/);
    fireEvent.change(input, { target: { value: "AIza-test-key-123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and test" }));
    expect(await screen.findByText(/The key works\./)).toBeTruthy();
    expect(calls.find((call) => call.key === "PUT /api/secrets/gemini_api_key")?.body).toEqual({ value: "AIza-test-key-123456" });
    await waitFor(() => expect(screen.getByRole("link", { name: "Start chatting" }).getAttribute("aria-disabled")).toBe("false"));
  });

  it("explains a failed test without losing the saved key", async () => {
    stubBackend({
      "GET /api/setup/status": NOT_READY,
      "GET /api/permissions/folders": { folders: [] },
      "PUT /api/secrets/gemini_api_key": { saved: true },
      "POST /api/secrets/gemini_api_key/test": { ok: false, detail: "API key not valid." },
    });
    renderWithApp(<SetupPage />);
    fireEvent.change(await screen.findByLabelText(/Gemini API key/), { target: { value: "wrong-key-123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and test" }));
    expect(await screen.findByText(/saved, but the test failed/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Start chatting" }).getAttribute("aria-disabled")).toBe("true");
  });
});

describe("InboxPage and badge", () => {
  const INBOX = {
    count: 2,
    items: [
      { id: "question:p1", kind: "question", title: "Question in: Plan trip", detail: "Write file notes.txt?", created_at: "2026-10-22T03:00:00+00:00", actionable: true, link: { route: "chat", conversation: "c-1" } },
      { id: "skill:recap", kind: "skill", title: "Skill: recap", detail: "Recap meetings", created_at: "2026-10-22T02:00:00+00:00", actionable: true, link: { route: "knowledge", tab: "skills" } },
      { id: "request:7", kind: "request", title: "Agent skill request rejected: bad", detail: "secrets: API key in SKILL.md", created_at: "2026-10-22T01:00:00+00:00", actionable: false, link: { route: "knowledge", tab: "skills" } },
    ],
  };

  it("lists waiting items first with links to where the decision is made", async () => {
    stubBackend({ "GET /api/inbox": INBOX });
    renderWithApp(<InboxPage />);
    expect(await screen.findByText("Question in: Plan trip")).toBeTruthy();
    expect(screen.getByText("Waiting for you (2)")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Review" }).getAttribute("href")).toBe("/chat?c=c-1");
    expect(screen.getByRole("link", { name: "Review and install" }).getAttribute("href")).toBe("/knowledge?tab=skills");
    expect(screen.getByRole("link", { name: "Details" }).getAttribute("href")).toBe("/knowledge?tab=skills");
    expect(screen.getByText("Recent agent requests that were not accepted")).toBeTruthy();
  });

  it("shows an empty state", async () => {
    stubBackend({ "GET /api/inbox": { count: 0, items: [] } });
    renderWithApp(<InboxPage />);
    expect(await screen.findByText("Nothing is waiting for you.")).toBeTruthy();
  });

  it("offers Retry when the inbox cannot be loaded", async () => {
    stubBackend({});
    renderWithApp(<InboxPage />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("useInboxCount returns the number of actionable items and 0 on failure", async () => {
    function Probe() {
      return <span data-testid="count">{useInboxCount()}</span>;
    }
    stubBackend({ "GET /api/inbox": INBOX });
    renderWithApp(<Probe />);
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("2"));
    cleanup();
    stubBackend({});
    renderWithApp(<Probe />);
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("0"));
  });
});

describe("RemindersTab", () => {
  const REMINDER = { id: "r1", title: "Call mom", detail: null, category: null, due_at: null, is_completed: false, completed_at: null, priority: "high", recurrence: "none", tags: [], created_at: "2026-10-22T00:00:00+00:00" };

  it("lists open reminders and marks one as done", async () => {
    const calls = stubBackend({ "GET /api/reminders": { reminders: [REMINDER], has_more: false }, "POST /api/reminders/r1/complete": { ok: true } });
    renderWithApp(<RemindersTab />);
    expect(await screen.findByText("Call mom")).toBeTruthy();
    expect(screen.getByText("High priority")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: 'Mark "Call mom" as done' }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/reminders/r1/complete")?.body).toEqual({ is_completed: true }));
  });

  it("creates a reminder from the form", async () => {
    const calls = stubBackend({ "GET /api/reminders": { reminders: [], has_more: false }, "POST /api/reminders": { reminder: REMINDER } });
    renderWithApp(<RemindersTab />);
    fireEvent.change(await screen.findByLabelText("Title"), { target: { value: "Buy milk" } });
    fireEvent.click(screen.getByRole("button", { name: "Add reminder" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/reminders")).toBe(true));
    expect(calls.find((call) => call.key === "POST /api/reminders")?.body).toMatchObject({ title: "Buy milk", priority: "medium", recurrence: "none", due_at: null });
  });
});
