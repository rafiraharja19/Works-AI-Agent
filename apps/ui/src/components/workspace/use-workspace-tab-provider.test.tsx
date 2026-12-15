// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setPendingModel } from "@/lib/pending-model";
import { createDefaultWorkspaceLayout, resetWorkspaceStore, type WorkspaceTab } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";
import { WorkspaceInactiveChatPane } from "./workspace-inactive-chat-pane";
import { WorkspaceTabPill } from "./workspace-tab-pill";
import { WorkspaceTabViewport } from "./workspace-tab-viewport";

const chatStoreMock = vi.hoisted(() => ({
  conversationId: null as string | null,
  messages: [] as Array<{ id: string; role: "user" | "bot"; text: string; model?: string; createdAt: number }>,
}));

vi.mock("@/lib/chat-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat-store")>()),
  useChatStore: () => chatStoreMock,
}));

function makeTab(over: Partial<WorkspaceTab> = {}): WorkspaceTab {
  return {
    id: "t-chat",
    kind: "chat",
    title: "Tab Title Should Not Repeat",
    isPinned: false,
    color: null,
    status: "idle",
    ...over,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setPendingModel(null);
  chatStoreMock.conversationId = null;
  chatStoreMock.messages = [];
  resetWorkspaceStore(createDefaultWorkspaceLayout());
});

describe("Provider logo & bot avatar di chip tab (Poin 3 / 2A)", () => {
  it("prioritas 1: model eksplisit percakapan mengalahkan pesan asisten dan role default", async () => {
    stubBackend({
      "GET /api/conversations/conv-1/model": {
        model: "claude-sonnet-5-5",
        available: [
          { id: "claude-sonnet-5-5", provider_id: "anthropic" },
          { id: "gpt-4o", provider_id: "openai" },
        ],
      },
      "GET /api/conversations/conv-1/messages": {
        messages: [{ id: "m1", conversation_id: "conv-1", role: "assistant", content: "Hi", model: "gpt-4o", created_at: "2026-12-13T00:00:00Z" }],
      },
      "GET /api/roles": { roles: { chat: ["gemini-3-flash"] } },
      "GET /api/models": { selectable: [{ id: "gemini-3-flash", provider_id: "gemini" }] },
    });

    const { container } = renderWithApp(
      <WorkspaceTabPill
        tab={makeTab({ conversationId: "conv-1" })}
        active={true}
        onActivate={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-provider-logo="anthropic"]')).not.toBeNull();
    });
    expect(container.querySelector('[data-provider-logo="openai"]')).toBeNull();
    expect(container.querySelector('[data-provider-logo="gemini"]')).toBeNull();
  });

  it("prioritas 1 (draft): pendingModel menentukan logo provider pada chat baru sebelum pesan pertama", async () => {
    stubBackend({
      "GET /api/models": { selectable: [{ id: "gpt-4o", provider_id: "openai" }] },
      "GET /api/roles": { roles: { chat: ["gemini-3-flash"] } },
    });
    setPendingModel("gpt-4o");

    const { container } = renderWithApp(
      <WorkspaceTabPill
        tab={makeTab({ conversationId: undefined })}
        active={true}
        onActivate={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-provider-logo="openai"]')).not.toBeNull();
    });
  });

  it("prioritas 2: memakai model pesan asisten terakhir bila model eksplisit percakapan null (Auto)", async () => {
    stubBackend({
      "GET /api/conversations/conv-2/model": {
        model: null,
        available: [{ id: "gpt-4o", provider_id: "openai" }],
      },
      "GET /api/conversations/conv-2/messages": {
        messages: [
          { id: "m1", conversation_id: "conv-2", role: "user", content: "Hello", model: null, created_at: "2026-12-13T00:00:00Z" },
          { id: "m2", conversation_id: "conv-2", role: "assistant", content: "World", model: "gpt-4o", created_at: "2026-12-13T00:00:01Z" },
        ],
      },
      "GET /api/roles": { roles: { chat: ["gemini-3-flash"] } },
      "GET /api/models": { models: [{ model_id: "gemini-3-flash", provider_id: "gemini" }] },
    });

    const { container } = renderWithApp(
      <WorkspaceTabPill
        tab={makeTab({ conversationId: "conv-2" })}
        active={false}
        onActivate={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-provider-logo="openai"]')).not.toBeNull();
    });
  });

  it("prioritas 3: fallback ke role default chat dari Settings (/api/roles + /api/models) jika belum ada model eksplisit/pesan", async () => {
    stubBackend({
      "GET /api/conversations/conv-3/model": { model: null, available: [] },
      "GET /api/conversations/conv-3/messages": { messages: [] },
      "GET /api/roles": { roles: { main: ["gemini-3-flash"] } },
      "GET /api/models": {
        models: [{ model_id: "gemini-3-flash", provider_id: "gemini", remote_name: "gemini-3-flash", capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null }],
        selectable: [{ id: "gemini-3-flash", provider_id: "gemini" }],
      },
    });

    const { container } = renderWithApp(
      <WorkspaceTabPill
        tab={makeTab({ conversationId: "conv-3" })}
        active={true}
        onActivate={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-provider-logo="gemini"]')).not.toBeNull();
    });
  });

  it("prioritas 4: fallback ke ikon Sparkles ketika offline atau tidak ada provider terkonfigurasi", async () => {
    stubBackend({
      "GET /api/roles": { roles: {} },
      "GET /api/models": { models: [], selectable: [] },
    });

    const { container } = renderWithApp(
      <WorkspaceTabPill
        tab={makeTab({ conversationId: undefined })}
        active={true}
        onActivate={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector("svg.lucide-sparkles")).not.toBeNull();
    });
    expect(container.querySelector("[data-provider-logo]")).toBeNull();
  });

  it("tab bot merender botAvatarUrl valid dan fallback ke ikon Bot bila gagal dimuat", async () => {
    const validBot = makeTab({
      id: "t-bot",
      kind: "bot-chat",
      title: "Research Bot",
      botId: "researcher",
      botAvatarUrl: "data:image/png;base64,AAAA",
    });

    const { container } = renderWithApp(
      <WorkspaceTabPill tab={validBot} active={true} onActivate={() => undefined} />,
    );
    const img = await waitFor(() => {
      const el = container.querySelector<HTMLImageElement>("img[data-tab-bot-avatar]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(img.className).toContain("size-4");
    fireEvent.error(img);
    expect(container.querySelector("img[data-tab-bot-avatar]")).toBeNull();
    expect(container.querySelector("svg.lucide-bot")).not.toBeNull();

    cleanup();
    // Skema berbahaya ditolak dan langsung fallback ke Bot
    const { container: containerXss } = renderWithApp(
      <WorkspaceTabPill
        tab={makeTab({
          id: "t-bot-xss",
          kind: "bot-chat",
          title: "Bad Avatar",
          botAvatarUrl: "javascript:alert(1)",
        })}
        active={true}
        onActivate={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(containerXss.querySelector("svg.lucide-bot")).not.toBeNull();
    });
    expect(containerXss.querySelector("img[data-tab-bot-avatar]")).toBeNull();
  });
});

describe("Tanpa pengulangan judul tab di badan pane & viewport (Poin 2)", () => {
  it("WorkspaceInactiveChatPane tidak mengulang judul tab di atas pratinjau pesan", async () => {
    stubBackend({
      "GET /api/conversations/conv-p/messages": {
        messages: [
          {
            id: "m1",
            conversation_id: "conv-p",
            role: "assistant",
            content: "Preview body text",
            model: null,
            created_at: "2026-12-13T00:00:00Z",
          },
        ],
      },
    });
    renderWithApp(
      <WorkspaceInactiveChatPane
        groupId="g1"
        tab={makeTab({ id: "t-p", title: "Unique Inactive Title", conversationId: "conv-p", status: "working" })}
      />,
    );
    expect(await screen.findByText("Preview body text")).toBeTruthy();
    expect(screen.queryByText("Unique Inactive Title")).toBeNull();
  });

  it("WorkspaceTabViewport tidak merender <h2>{title}</h2> untuk terminal, browser, maupun placeholder", () => {
    const { container, rerender } = render(
      <WorkspaceTabViewport
        tab={makeTab({ kind: "terminal", title: "Repeated Terminal Title", dormant: true })}
        onNewTab={() => undefined}
        onWakeTab={() => undefined}
      />,
    );
    expect(screen.queryByText("Repeated Terminal Title")).toBeNull();
    expect(container.querySelector("h2")).toBeNull();
    expect(screen.getByRole("button", { name: /^Start / })).toBeTruthy();

    rerender(
      <WorkspaceTabViewport
        tab={makeTab({ kind: "browser", title: "Repeated Browser Title", url: "https://example.com", dormant: true })}
        onNewTab={() => undefined}
        onWakeTab={() => undefined}
      />,
    );
    expect(screen.queryByText("Repeated Browser Title")).toBeNull();
    expect(container.querySelector("h2")).toBeNull();
    expect(screen.getByText("https://example.com")).toBeTruthy();

    rerender(
      <WorkspaceTabViewport
        tab={makeTab({ kind: "file-preview", title: "Repeated Preview Title", filePath: "README.md" })}
        onNewTab={() => undefined}
        onWakeTab={() => undefined}
      />,
    );
    expect(screen.queryByText("Repeated Preview Title")).toBeNull();
    expect(container.querySelector("h2")).toBeNull();
    expect(screen.getByText("README.md")).toBeTruthy();
  });
});
