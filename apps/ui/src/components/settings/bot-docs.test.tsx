// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotDocs } from "@/components/settings/bot-docs";
import { ApiError } from "@/lib/api";
import { botTeamsApi, type BotRecord } from "@/lib/bot-teams-api";

const bot = { id: "b1", name: "Scout" } as BotRecord;
const docs = { soul: { content: "Old soul", version: 2 }, memory: { content: "alpha\nbeta", version: 3 } };
const stale = () => new ApiError("http", "Doc version conflict.", 409, "doc_version_conflict");

const click = (element: HTMLElement) => fireEvent.click(element);
const type = (name: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

function setup(value = docs) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BotDocs bot={bot} docs={value} />
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe("BotDocs", () => {
  const save = vi.spyOn(botTeamsApi, "saveBotDoc");
  const restore = vi.spyOn(botTeamsApi, "restoreBotDoc");

  beforeEach(() => {
    save.mockReset().mockResolvedValue(undefined);
    restore.mockReset().mockResolvedValue(undefined);
    vi.spyOn(botTeamsApi, "botHistory").mockResolvedValue({
      revisions: [
        { doc_kind: "memory", version: 3, source: "bot_chat", summary: "Added 1 memory", created_at: "2026-01-02T00:00:00Z" },
        { doc_kind: "soul", version: 1, source: "owner", summary: "initial", created_at: "2026-01-01T00:00:00Z" },
      ],
      entries: [{ text: "alpha", source: "upkeep", created_at: "2026-01-01T00:00:00Z" }],
    });
    vi.spyOn(botTeamsApi, "getBot").mockResolvedValue({ bot, policy: null, docs: { soul: { content: "Their soul", version: 5 }, memory: docs.memory } });
  });

  it("saves and discards Soul with the version the edit started from", async () => {
    setup();
    const box = screen.getByRole("textbox", { name: "Soul" });
    type("Soul", "Old soul!");
    click(screen.getByRole("button", { name: "Discard" }));
    expect((box as HTMLTextAreaElement).value).toBe("Old soul");
    type("Soul", "Old soul!");
    click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith("b1", "soul", "Old soul!", 2, "Soul edited");
  });

  it("adds and forgets one line per entry", async () => {
    setup();
    type("New memory", "gamma");
    fireEvent.submit(screen.getByRole("textbox", { name: "New memory" }).closest("form")!);
    expect(save).toHaveBeenCalledWith("b1", "memory", "alpha\nbeta\ngamma", 3, "Added 1 memory");
    await waitFor(() => expect(screen.getByRole("button", { name: "Forget: alpha" }).hasAttribute("disabled")).toBe(false));
    click(screen.getByRole("button", { name: "Forget: alpha" }));
    expect(save).toHaveBeenLastCalledWith("b1", "memory", "beta", 3, "Forgot 1 memory");
    expect(await screen.findByText(/^Memory upkeep ·/)).toBeTruthy();
  });

  it("filters History and restores an older version against the current one", async () => {
    setup();
    click(await screen.findByRole("button", { name: "Restore Soul version 1" }));
    expect(restore).toHaveBeenCalledWith("b1", "soul", 1, 2);
    expect(screen.getByText("Current")).toBeTruthy();
    click(screen.getByRole("combobox", { name: "Show history for" }));
    click(screen.getByRole("option", { name: "Memory" }));
    expect(screen.queryByText("Created")).toBeNull();
  });

  it.each([
    ["Keep mine", ["b1", "soul", "Old soul!", 5, "Soul edited"]],
    ["Use theirs", ["b1", "soul", "Old soul!", 5, "Soul edited", true]],
  ])("resolves a conflict with %s", async (choice, args) => {
    save.mockRejectedValueOnce(stale());
    setup();
    type("Soul", "Old soul!");
    click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Soul changed while you were editing" });
    expect(within(dialog).getByText("Their soul")).toBeTruthy();
    expect(within(dialog).getByText("Old soul!")).toBeTruthy();
    click(within(dialog).getByRole("button", { name: choice }));
    expect(save).toHaveBeenLastCalledWith(...args);
  });

  it("keeps the typed text when the conflict is cancelled", async () => {
    save.mockRejectedValueOnce(stale());
    setup();
    const box = screen.getByRole("textbox", { name: "Soul" });
    type("Soul", "Old soul!");
    click(screen.getByRole("button", { name: "Save" }));
    click(await screen.findByRole("button", { name: "Cancel" }));
    expect((box as HTMLTextAreaElement).value).toBe("Old soul!");
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe("BotDocs draf Soul", () => {
  it("selamat saat halaman dilepas lalu dipasang lagi; client lain tidak mewarisinya", () => {
    vi.spyOn(botTeamsApi, "botHistory").mockResolvedValue({ revisions: [], entries: [] });
    const client = new QueryClient();
    const view = () => (
      <QueryClientProvider client={client}>
        <BotDocs bot={bot} docs={docs} />
      </QueryClientProvider>
    );
    const first = render(view());
    type("Soul", "unsaved text");
    first.unmount();
    render(view());
    expect((screen.getByRole("textbox", { name: "Soul" }) as HTMLTextAreaElement).value).toBe("unsaved text");
    cleanup();
    setup();
    expect((screen.getByRole("textbox", { name: "Soul" }) as HTMLTextAreaElement).value).toBe("Old soul");
  });
});
