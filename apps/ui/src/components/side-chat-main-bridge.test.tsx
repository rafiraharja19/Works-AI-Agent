// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listSideChatTabs: vi.fn(async () => []),
  getSideChatPendingQuestion: vi.fn(async () => null),
  listSideQueue: vi.fn(async () => []),
  listProposals: vi.fn(async () => []),
  createProposal: vi.fn(),
  sendProposal: vi.fn(),
  declineProposal: vi.fn(async () => undefined),
  updateQueued: vi.fn(),
  removeQueued: vi.fn(async () => undefined),
}));
vi.mock("@/lib/side-chat/api", async (orig) => ({ ...(await orig<typeof import("@/lib/side-chat/api")>()), ...api }));
const openTab = vi.hoisted(() => vi.fn());
vi.mock("@/lib/workspace", async (orig) => ({ ...(await orig<object>()), openOrFocusWorkspaceTab: openTab }));

import { FromSideChatCard } from "@/components/from-side-chat-card";
import { SideChatContent } from "@/components/side-chat-content";
import { SideProposalCard } from "@/components/side-proposal-card";
import { SideQueueBubbles } from "@/components/side-queue-bubbles";
import { mapRow } from "@/lib/chat/persistence";
import { parseSideCard } from "@/lib/side-chat/card";
import { emptyTab } from "@/lib/side-chat/model";
import { PROPOSAL_LIMITS, type SideProposal } from "@/lib/side-chat/api";
import { __devSeedSideChats } from "@/lib/side-chat/store";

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
  __devSeedSideChats([]);
  vi.clearAllMocks();
});

const proposal: SideProposal = {
  id: "p1",
  side_chat_id: "s1",
  conversation_id: "c1",
  title: "Fix plan",
  content: "Use approach B.",
  files: ["a.ts", "b.ts"],
  files_more: 3,
  origin: "tool",
  status: "proposed",
};

function wrap(node: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
}

const rawCard = { title: "Fix plan", tab_title: "Side tab", content: "Use B", files: ["a.ts"], files_more: 2, side_chat_id: "s1", proposal_id: "p1", origin: { untrusted: true, source: "web" } };

describe("side_card mapping", () => {
  it("parses an object and a JSON string, ignores junk", () => {
    expect(parseSideCard(rawCard)).toMatchObject({ tabTitle: "Side tab", filesMore: 2, untrusted: true, sideChatId: "s1" });
    expect(parseSideCard(JSON.stringify(rawCard))?.content).toBe("Use B");
    expect(parseSideCard("{bad")).toBeUndefined();
    expect(parseSideCard(null)).toBeUndefined();
  });

  it("mapRow carries the card on user rows only and leaves old rows untouched", () => {
    const base = { id: "m", conversation_id: "c1", content: "x", created_at: "2026-12-15T00:00:00Z" } as never;
    expect(mapRow({ ...(base as object), role: "user", side_card: rawCard } as never).sideCard?.title).toBe("Fix plan");
    expect(mapRow({ ...(base as object), role: "assistant", side_card: rawCard } as never).sideCard).toBeUndefined();
    expect(mapRow({ ...(base as object), role: "user" } as never).sideCard).toBeUndefined();
  });
});

describe("SideProposalCard", () => {
  it("sends the edited title, content and files", async () => {
    api.sendProposal.mockResolvedValue({ proposal, delivered: true });
    const done = vi.fn();
    wrap(<SideProposalCard proposal={proposal} conversationId="c1" onDone={done} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New title" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Edited" } });
    fireEvent.click(screen.getByLabelText("Remove a.ts"));
    expect(screen.getByText("+3 more")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(api.sendProposal).toHaveBeenCalledWith("c1", "s1", "p1", { title: "New title", content: "Edited", files: ["b.ts"] });
  });

  it("Don't send declines the proposal", async () => {
    const done = vi.fn();
    wrap(<SideProposalCard proposal={proposal} conversationId="c1" onDone={done} />);
    fireEvent.click(screen.getByRole("button", { name: "Don't send" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(api.declineProposal).toHaveBeenCalledWith("c1", "s1", "p1");
    expect(api.sendProposal).not.toHaveBeenCalled();
  });

  it("blocks Send over the D-7 limits and shows counters", () => {
    wrap(<SideProposalCard proposal={proposal} conversationId="c1" onDone={vi.fn()} />);
    expect(screen.getByLabelText(`Title length 8 of ${PROPOSAL_LIMITS.title}`)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "t".repeat(PROPOSAL_LIMITS.title + 1) } });
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "ok" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "c".repeat(PROPOSAL_LIMITS.content + 1) } });
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("manual Send to main chat (D-10)", () => {
  it("creates a proposal that opens the same card", async () => {
    __devSeedSideChats([
      {
        ...emptyTab("s1", "c1"),
        loaded: true,
        title: "Side tab",
        messages: [{ id: "a1", role: "assistant", text: "Answer text", createdAt: "2026-12-15T00:00:00Z" }],
      },
    ]);
    api.createProposal.mockResolvedValue(proposal);
    api.listProposals.mockResolvedValueOnce([]).mockResolvedValue([proposal] as never);
    wrap(<SideChatContent conversationId="c1" sideChatId="s1" userName="U" />);
    fireEvent.click(await screen.findByRole("button", { name: "Send to main chat" }));
    await waitFor(() => expect(api.createProposal).toHaveBeenCalledWith("c1", "s1", "Side tab", "Answer text"));
    expect(await screen.findByRole("region", { name: "Send to main chat" })).toBeTruthy();
  });
});

describe("FromSideChatCard", () => {
  const card = parseSideCard(rawCard)!;
  it("shows content, files, untrusted marker and opens the tab", () => {
    __devSeedSideChats([{ ...emptyTab("s1", "c1"), loaded: true }]);
    render(<FromSideChatCard card={card} conversationId="c1" />);
    expect(screen.getByText("Use B")).toBeTruthy();
    expect(screen.getByText("+2 more")).toBeTruthy();
    expect(screen.getByText("Untrusted source")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open tab" }));
    expect(openTab).toHaveBeenCalledWith({ kind: "side-chat", title: "Side tab", conversationId: "c1", sideChatId: "s1" }, { activate: true });
  });

  it("disables the link when the tab was deleted", async () => {
    render(<FromSideChatCard card={{ ...card, untrusted: false }} conversationId="c1" />);
    expect(await screen.findByText("This side chat tab was deleted.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Open tab" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Untrusted source")).toBeNull();
  });
});

describe("SideQueueBubbles", () => {
  const queued = { ...proposal, status: "queued" as const };
  it("renders nothing without queued items", async () => {
    const { container } = wrap(<SideQueueBubbles conversationId="c1" />);
    await waitFor(() => expect(api.listSideQueue).toHaveBeenCalled());
    expect(container.querySelector("[data-side-queue]")).toBeNull();
  });

  it("Remove deletes the queued item", async () => {
    api.listSideQueue.mockResolvedValue([queued] as never);
    wrap(<SideQueueBubbles conversationId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Remove queued message/ }));
    await waitFor(() => expect(api.removeQueued).toHaveBeenCalledWith("c1", "p1"));
  });

  it("calls onDelivered when a queued item leaves the queue, but not after the user removes it", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onDelivered = vi.fn();
    api.listSideQueue.mockResolvedValue([queued] as never);
    render(<QueryClientProvider client={client}><SideQueueBubbles conversationId="c1" onDelivered={onDelivered} /></QueryClientProvider>);
    await screen.findByRole("button", { name: /Remove queued message/ });
    api.listSideQueue.mockResolvedValue([{ ...queued, status: "sent" }] as never);
    await client.invalidateQueries();
    await waitFor(() => expect(onDelivered).toHaveBeenCalledTimes(1));
    cleanup();
    onDelivered.mockClear();
    api.listSideQueue.mockResolvedValue([queued] as never);
    render(<QueryClientProvider client={client}><SideQueueBubbles conversationId="c1" onDelivered={onDelivered} /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: /Remove queued message/ }));
    api.listSideQueue.mockResolvedValue([] as never);
    await waitFor(() => expect(api.removeQueued).toHaveBeenCalled());
    await client.invalidateQueries();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Remove queued message/ })).toBeNull());
    expect(onDelivered).not.toHaveBeenCalled();
  });

  it("Edit saves the new text", async () => {
    api.listSideQueue.mockResolvedValue([queued] as never);
    api.updateQueued.mockResolvedValue(queued);
    wrap(<SideQueueBubbles conversationId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Edit queued message/ }));
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.updateQueued).toHaveBeenCalledWith("c1", "p1", { title: "Fix plan", content: "Changed" }));
  });
});

describe("retired drawer and IPC (KP-3)", () => {
  it("old drawer files are deleted", () => {
    for (const file of ["components/side-chat-layout.tsx", "components/side-chat-layout-menu.tsx", "lib/side-chat/layout.ts", "components/chat-side-chat.tsx"]) expect(existsSync(`src/${file}`)).toBe(false);
  });

  it("no send-to-main IPC in main, preload or the typed bridge", () => {
    for (const file of ["../desktop/src/main.mjs", "../desktop/src/preload.cjs", "../desktop/src/side-chat-window.mjs", "src/lib/api.ts"]) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toMatch(/send-to-main|sendSideChatToMain|onSideChatSentToMain|returned-to-main|sendToMain/);
    }
  });

  it("no drawer references remain in the UI sources", () => {
    const chat = readFileSync("src/routes/chat.tsx", "utf8");
    expect(chat).not.toMatch(/sidePanelOpen|SideChatLayout|side-chat-layout/);
  });
});

describe("old composer prefill path", () => {
  it("is gone from the root route", () => {
    const root = readFileSync("src/routes/__root.tsx", "utf8");
    expect(root).not.toContain("forwardToComposer");
    expect(root).not.toContain("setChatPrefill");
    expect(readFileSync("src/lib/side-chat/window-bridge.ts", "utf8")).not.toContain("useSideChatWindowReturn");
  });
});
