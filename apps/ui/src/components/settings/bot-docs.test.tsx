// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotDocs } from "@/components/settings/bot-docs";
import { ApiError } from "@/lib/api";
import { botTeamsApi, type BotRecord } from "@/lib/bot-teams-api";

// Penahan navigasi butuh router; perilakunya diuji di routes/settings-teams-nav.test.tsx.
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useBlocker: () => undefined }));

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

describe("BotDocs daftar terlipat", () => {
  const many = { ...docs, memory: { content: "n1\nn2\nn3\nn4\nn5\nn6\nn7", version: 3 } };
  const history = () =>
    vi.spyOn(botTeamsApi, "botHistory").mockResolvedValue({
      revisions: [7, 6, 5, 4, 3, 2, 1].map((version) => ({ doc_kind: "memory" as const, version, source: "owner" as const, summary: `rev ${version}`, created_at: "2026-01-01T00:00:00Z" })),
      entries: [],
    });

  it("menampilkan 5 terbaru dengan jumlah, bisa dibuka dan dilipat", async () => {
    history();
    setup(many);
    expect(screen.queryByText("n2")).toBeNull();
    expect(screen.getByText("n3")).toBeTruthy();
    await screen.findByText("rev 7");
    expect(screen.queryByText("rev 2")).toBeNull();
    const [notes, revisions] = screen.getAllByRole("button", { name: "Show all 7" });
    click(notes);
    expect(screen.getByText("n1")).toBeTruthy();
    click(revisions);
    expect(screen.getByText("rev 1")).toBeTruthy();
    click(screen.getAllByRole("button", { name: "Show less" })[0]);
    expect(screen.queryByText("n1")).toBeNull();
  });

  it("5 baris atau kurang tidak punya tombol", () => {
    vi.spyOn(botTeamsApi, "botHistory").mockResolvedValue({ revisions: [], entries: [] });
    setup();
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("fokus tetap di kartu sesudah menambah dan melupakan", async () => {
    history();
    vi.spyOn(botTeamsApi, "saveBotDoc").mockResolvedValue(undefined);
    setup(many);
    type("New memory", "n8");
    fireEvent.submit(screen.getByRole("textbox", { name: "New memory" }).closest("form")!);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "New memory" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Forget: n7" }).hasAttribute("disabled")).toBe(false));
    screen.getByRole("button", { name: "Forget: n7" }).focus();
    click(screen.getByRole("button", { name: "Forget: n7" }));
    // Dokumen uji tidak berubah, jadi baris yang sama masih ada dan harus fokus lagi.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Forget: n7" })));
  });
});

describe("BotDocs Long Soul", () => {
  // Perkiraan token sama dengan backend `estimate_tokens`: (2 * panjang + 6) / 7. 3496 karakter = 999, 3497 = 1.000.
  const SHORT = "a".repeat(3496);
  const LONG = "a".repeat(3497);
  const soulDocs = { soul: { content: SHORT, version: 2 }, memory: docs.memory };
  const warning = () => screen.queryByText(/Long Soul: about/);
  const announcements = () => [...document.querySelectorAll<HTMLElement>("[aria-live=polite]")].filter((node) => node.textContent?.includes("Long Soul"));

  beforeEach(() => {
    vi.spyOn(botTeamsApi, "botHistory").mockResolvedValue({ entries: [], revisions: [] });
    vi.spyOn(botTeamsApi, "saveBotDoc").mockResolvedValue(undefined);
  });

  it("warns from about 1,000 tokens, not below", () => {
    setup({ soul: { content: SHORT, version: 2 }, memory: docs.memory });
    expect(warning()).toBeNull();
    type("Soul", LONG);
    expect(screen.getByText(/Long Soul: about 1,000 tokens\./)).toBeTruthy();
    type("Soul", SHORT);
    expect(warning()).toBeNull();
  });

  it("keeps Save enabled above the limit", () => {
    const save = vi.mocked(botTeamsApi.saveBotDoc);
    setup({ soul: { content: SHORT, version: 2 }, memory: docs.memory });
    type("Soul", LONG);
    click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith("b1", "soul", LONG, 2, "Soul edited");
  });

  it("announces once when the limit is crossed, not on every keystroke", () => {
    setup({ soul: { content: SHORT, version: 2 }, memory: docs.memory });
    expect(announcements()).toHaveLength(0);
    type("Soul", LONG);
    expect(announcements()).toHaveLength(1);
    const announced = announcements()[0].textContent;
    type("Soul", `${LONG}b`);
    type("Soul", `${LONG}bc`);
    expect(announcements()).toHaveLength(1);
    expect(announcements()[0].textContent).toBe(announced);
    type("Soul", SHORT);
    expect(announcements()).toHaveLength(0);
  });
});
