// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryTab } from "@/components/knowledge/memory-tab";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const MEMORY = { id: "m1", kind: "preference", content: "Suka kopi hitam", content_hash: "h", importance: 3, source: "user", source_conversation_id: null, source_task_id: null, embedded: 1, use_count: 0, created_at: "2026-10-22T00:00:00+00:00", updated_at: "2026-10-22T00:00:00+00:00", last_used_at: null };

describe("MemoryTab editing", () => {
  it("edits a memory and sends only a PATCH with the new values", async () => {
    const calls = stubBackend({
      "GET /api/memories": { memories: [MEMORY], total: 1 },
      "PATCH /api/memories/m1": { ...MEMORY, content: "Suka teh melati", importance: 5 },
    });
    renderWithApp(<MemoryTab />);
    expect(await screen.findByText("Suka kopi hitam")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Memory"), { target: { value: "Suka teh melati" } });
    pickOption("Importance", "5");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PATCH /api/memories/m1")).toBe(true));
    expect(calls.find((call) => call.key === "PATCH /api/memories/m1")?.body).toEqual({ content: "Suka teh melati", kind: "preference", importance: 5 });
  });

  it("cancel leaves the memory untouched", async () => {
    const calls = stubBackend({ "GET /api/memories": { memories: [MEMORY], total: 1 } });
    renderWithApp(<MemoryTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Suka kopi hitam")).toBeTruthy();
    expect(calls.some((call) => call.key.startsWith("PATCH"))).toBe(false);
  });
});

describe("MemoryTab type filter", () => {
  it("can pick a type and return to All (empty value)", async () => {
    stubBackend({ "GET /api/memories": { memories: [MEMORY], total: 1 } });
    renderWithApp(<MemoryTab />);
    expect(await screen.findByText("Suka kopi hitam")).toBeTruthy();
    expect(selectedLabel("Type")).toBe("All");
    pickOption("Type", /^Fact/);
    expect(selectedLabel("Type")).toBe("Fact");
    pickOption("Type", "All");
    expect(selectedLabel("Type")).toBe("All");
  });
});
