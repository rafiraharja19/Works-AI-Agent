// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatTodoProgress } from "@/components/chat-todo-progress";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIST = {
  items: [
    { content: "Read the files", status: "completed" },
    { content: "Write the summary", status: "in_progress" },
    { content: "Check the numbers", status: "pending" },
  ],
  updated_at: "2026-10-25T01:00:00+00:00",
};

describe("Todo progress card", () => {
  it("shows the steps with their state and a count", async () => {
    stubBackend({ "GET /api/conversations/c1/todo": LIST });
    renderWithApp(<ChatTodoProgress conversationId="c1" streaming={false} />);
    expect(await screen.findByText("Read the files")).toBeTruthy();
    expect(screen.getByText("1 of 3 done")).toBeTruthy();
    expect(screen.getByText("Write the summary").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("Check the numbers").closest("li")?.getAttribute("aria-current")).toBeNull();
  });

  it("renders nothing when the agent has not made a list", async () => {
    stubBackend({ "GET /api/conversations/c1/todo": { items: [], updated_at: null } });
    const { container } = renderWithApp(<ChatTodoProgress conversationId="c1" streaming={false} />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.querySelector("section")).toBeNull();
  });

  it("does not ask the backend without a conversation", async () => {
    const calls = stubBackend({});
    renderWithApp(<ChatTodoProgress conversationId={null} streaming={false} />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.length).toBe(0);
  });
});
