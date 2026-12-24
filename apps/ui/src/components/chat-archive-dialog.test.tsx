// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ChatArchiveDialog, type ArchiveServices } from "./chat-archive-dialog";
import type { ConversationRow } from "@/lib/conversations";

afterEach(cleanup);

const row = (id: string, title: string, extra: Partial<ConversationRow> = {}) =>
  ({ id, title, archived: true, pinned: false, unread: false, ai_status: "idle", ai_status_at: new Date().toISOString(), ...extra }) as ConversationRow;

describe("Archived conversations status icon (36.0h)", () => {
  it("uses StatusIcon right of the title and nothing when idle", async () => {
    const rows = [
      row("a", "Fence repair", { ai_status: "awaiting_input", waiting_kind: "approval" }),
      row("b", "Seed catalog", { ai_status: "generating" }),
      row("c", "Pond notes"),
    ];
    const services = { list: async () => ({ rows, hasMore: false }) } as unknown as ArchiveServices;
    render(<ChatArchiveDialog open onOpenChange={() => undefined} services={services} />);
    const title = await screen.findByRole("button", { name: "Fence repair" });
    const icon = screen.getByRole("img", { name: "Needs your approval" });
    expect(title.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("img", { name: "Working" })).toBeTruthy();
    expect(document.querySelector('[data-archive-row="c"] [role="img"]')).toBeNull();
  });
});
