// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActivityRunStatus } from "@/components/activity/activity-run-status";
import { TurnSummary } from "@/components/activity/turn-summary";
import type { ChatMessage } from "@/lib/chat/types";
import { renderWithApp, stubBackend } from "@/test/render";

const chatStateMock = vi.hoisted(() => ({
  conversationId: "conv-1" as string | null,
  incognito: false,
}));

vi.mock("@/lib/chat-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat-store")>()),
  useChatStore: () => chatStateMock,
}));

function makeBotMessage(over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m-bot",
    role: "bot",
    text: "",
    createdAt: Date.now() - 4000,
    streaming: true,
    ...over,
  };
}

function renderQueryOnly(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  const utils = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return {
    ...utils,
    rerenderQuery: (nextUi: ReactNode) =>
      utils.rerender(<QueryClientProvider client={client}>{nextUi}</QueryClientProvider>),
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  chatStateMock.conversationId = "conv-1";
  chatStateMock.incognito = false;
});

describe("ActivityRunStatus (Poin 1 / 1A inline di kolom chat)", () => {
  it("merender [data-activity-header] dengan 'Working…', jam berjalan, dan lencana Plan saat mode plan aktif", async () => {
    stubBackend({
      "GET /api/conversations/conv-1/mode": { mode: "plan" },
    });
    const { container } = renderWithApp(
      <ActivityRunStatus message={makeBotMessage()} waiting={false} />,
    );
    expect(await screen.findByText("Working…")).toBeTruthy();
    expect(container.querySelector("[data-activity-header]")).not.toBeNull();
    expect(await screen.findByText("Plan")).toBeTruthy();
    expect(container.querySelector("[data-plan-badge]")).not.toBeNull();
  });

  it("merender [data-run-status='waiting'] dengan 'Waiting for you' dan badge Plan bila menunggu jawaban", async () => {
    stubBackend({
      "GET /api/conversations/conv-1/mode": { mode: "plan" },
    });
    const { container } = renderWithApp(
      <ActivityRunStatus message={undefined} waiting={true} />,
    );
    expect(await screen.findByText("Waiting for you")).toBeTruthy();
    expect(container.querySelector('[data-run-status="waiting"]')).not.toBeNull();
    expect(await screen.findByText("Plan")).toBeTruthy();
  });

  it("menghilang saat giliran selesai (!streaming && !waiting) dan TurnSummary mengambil alih", () => {
    stubBackend({});
    const { container, rerenderQuery } = renderQueryOnly(
      <ActivityRunStatus message={makeBotMessage({ streaming: true })} waiting={false} />,
    );
    expect(container.querySelector("[data-activity-header]")).not.toBeNull();

    rerenderQuery(
      <>
        <ActivityRunStatus message={makeBotMessage({ streaming: false })} waiting={false} />
        <TurnSummary
          items={[
            { id: "t1", kind: "read", name: "read_file", summary: "Read a.ts", status: "ok", duration_ms: 1000 },
          ]}
          durationMs={4200}
        />
      </>,
    );
    expect(container.querySelector("[data-activity-header]")).toBeNull();
    expect(container.querySelector('[data-run-status="waiting"]')).toBeNull();
    expect(screen.getByText("Worked for 4.2s")).toBeTruthy();
  });
});
