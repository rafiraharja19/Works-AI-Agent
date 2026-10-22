// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatBranchControls } from "@/components/chat-branch-controls";
import { clearEditNotice, setEditNotice } from "@/lib/edit-notice";
import type { ConversationTree, TreeNode } from "@/lib/chat/tree";

afterEach(() => {
  cleanup();
  clearEditNotice();
});

const node = (id: string, role: "user" | "bot", parentId: string | null, createdAt: number): TreeNode =>
  ({ id, role, text: id, createdAt, conversationId: "c1", parentId }) as unknown as TreeNode;

// u-old dan u-new bersaudara (suntingan): u-new adalah versi yang tampil.
const tree: ConversationTree = {
  conversationId: "c1",
  nodes: [node("u-old", "user", null, 1), node("u-new", "user", null, 2), node("b-new", "bot", "u-new", 3)],
  activeLeafId: "b-new",
};

describe("ChatBranchControls after an edit", () => {
  it("shows a note and an Undo button that returns to the previous version", async () => {
    const onSelect = vi.fn(async () => true);
    render(<ChatBranchControls tree={tree} messageId="u-new" disabled={false} onSelect={onSelect} />);
    expect(screen.queryByText(/Edited\./)).toBeNull();
    act(() => setEditNotice("u-old"));
    expect(await screen.findByText(/previous version is kept/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onSelect).toHaveBeenCalledWith("u-old");
    await vi.waitFor(() => expect(screen.queryByText(/previous version is kept/)).toBeNull());
  });

  it("does not show the note on the old version or when dismissed", () => {
    const onSelect = vi.fn(async () => true);
    render(<ChatBranchControls tree={tree} messageId="u-old" disabled={false} onSelect={onSelect} />);
    act(() => setEditNotice("u-old"));
    expect(screen.queryByText(/previous version is kept/)).toBeNull();
    cleanup();
    render(<ChatBranchControls tree={tree} messageId="u-new" disabled={false} onSelect={onSelect} />);
    act(() => setEditNotice("u-old"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText(/previous version is kept/)).toBeNull();
  });
});
