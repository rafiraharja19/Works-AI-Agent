// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatArtifactAction } from "@/components/chat-artifact-action";
import { ChatBranchComparison, ChatBranchControls } from "@/components/chat-branch-controls";
import type { ConversationTree, TreeNode } from "@/lib/chat/tree";
import { pickOption, selectedLabel } from "@/test/pick-option";

/** 14b.17d: kontrol di blok chat memakai Select/DateTimeField Works, bukan kontrol bawaan peramban. */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});
afterEach(cleanup);

describe("ChatArtifactAction edit form (17d)", () => {
  it("memilih kategori lewat menu dan tenggat lewat DateTimeField masuk ke payload_override", async () => {
    const onSubmit = vi.fn(async () => ({ ok: true, results: [{ id: "op1", status: "applied" }] }));
    const artifact = { operations: [{ id: "op1", kind: "create", summary: "Buy milk", payload: { title: "Buy milk" } }] };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <ChatArtifactAction artifact={artifact} onSubmit={onSubmit} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(container.querySelector("select, input[type=datetime-local]")).toBeNull();
    expect(selectedLabel("Category")).toBe("No category");
    pickOption("Category", "Work");
    expect(selectedLabel("Category")).toBe("Work");
    const due = screen.getByRole("textbox", { name: "Due date" });
    fireEvent.change(due, { target: { value: "2026-11-05 14:30" } });
    fireEvent.blur(due);
    fireEvent.click(screen.getByRole("button", { name: "Done editing" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve all" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const [decision] = (onSubmit.mock.calls[0] as unknown as [Array<{ payload_override?: Record<string, unknown> }>])[0];
    expect(decision!.payload_override?.category).toBe("pekerjaan");
    expect(decision!.payload_override?.due_at).toBe(new Date("2026-11-05T14:30").toISOString());
  });
});

describe("ChatBranchControls compare column (17d)", () => {
  const node = (id: string, role: "user" | "bot", parentId: string | null, createdAt: number): TreeNode =>
    ({ id, role, text: id, createdAt, conversationId: "c1", parentId }) as unknown as TreeNode;
  const tree: ConversationTree = {
    conversationId: "c1",
    nodes: [node("u1", "user", null, 1), node("b1", "bot", "u1", 2), node("b2", "bot", "u1", 3)],
    activeLeafId: "b2",
  };

  it("tidak memakai <select> bawaan", () => {
    const { container } = render(<ChatBranchControls tree={tree} messageId="b2" disabled={false} onSelect={vi.fn(async () => true)} />);
    expect(container.querySelector("select")).toBeNull();
  });

  it("Compare versions menampilkan kedua versi bersusun, tanpa tab (T6)", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ChatBranchComparison siblings={tree.nodes.slice(1)} initialId="b1" open onOpenChange={vi.fn()} disabled={false} onSelect={vi.fn(async () => true)} />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("tab")).toBeNull();
    for (const name of ["Left version", "Right version"]) expect(screen.getByRole("region", { name }).className).not.toContain("hidden");
  });
});
