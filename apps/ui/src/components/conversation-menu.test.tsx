// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ConversationMenu, type ConversationMenuProps } from "@/components/conversation-menu";
import { localSink } from "@/lib/files/sinks/local";

const exportMocks = vi.hoisted(() => ({ listMessages: vi.fn(), apiJson: vi.fn(), showBrowser: vi.fn(async () => {}) }));
vi.mock("@/lib/conversations", () => ({ listMessages: exportMocks.listMessages }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), apiJson: exportMocks.apiJson, showBrowser: exportMocks.showBrowser }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  delete (window as { works?: unknown }).works;
});

const conversation = { id: "c1", title: "Judul lama", updated_at: "2026-11-02T00:00:00Z", archived: false };

function setup(extra: Partial<ConversationMenuProps> = {}) {
  const props: ConversationMenuProps = {
    conversation,
    onBackgroundTasks: vi.fn(),
    onPlan: vi.fn(),
    onSetGoal: vi.fn(),
    onRename: vi.fn(),
    onArchive: vi.fn(),
    onFork: vi.fn(),
    onSideChat: vi.fn(),
    onCompact: vi.fn(),
    onRunInBackground: vi.fn(),
    onExport: vi.fn(),
    ...extra,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConversationMenu {...props} />
    </QueryClientProvider>,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "Chat actions" }), { key: "Enter" });
  return props;
}

const names = async () => (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());

describe("ConversationMenu (14b.5g)", () => {
  it("memuat item sesuai rencana dan tanpa Keep awake di browser biasa", async () => {
    setup();
    expect(await names()).toEqual(["Side chatCtrl+;", "Background tasks", "Plan", "Set goal", "Run in background", "Shorten history", "Export", "Rename", "Branch from here", "Archive", "Show browser", "Open home folder", "Open terminal in home"]);
  });

  it("urutan lengkap dengan Keep awake (Electron) dan incognito; tanpa Chapters, Collapse, Expand", async () => {
    (window as unknown as { works: unknown }).works = {
      desktop: { getSettings: async () => ({ settings: { keepAwake: false } }), setSettings: vi.fn() },
    };
    setup({ onIncognito: vi.fn() });
    const list = (await screen.findAllByRole("menuitemcheckbox")).concat(await screen.findAllByRole("menuitem")).map((i) => i.textContent?.trim() ?? "");
    expect(list.join("|")).not.toMatch(/Chapters|Collapse|Expand/);
    const all = Array.from(document.querySelectorAll('[role^="menuitem"]')).map((i) => i.textContent?.trim());
    expect(all).toEqual(["Side chatCtrl+;", "Background tasks", "Plan", "Set goal", "Run in background", "Shorten history", "Keep computer awakeOnly while this chat runs", "Margin explainNotes beside the text", "Export", "Rename", "Branch from here", "Archive", "Show browser", "Open home folder", "Open terminal in home", "New incognito chat"]);
  });

  it("New incognito chat / Leave incognito chat memanggil onIncognito (G1)", async () => {
    const onIncognito = vi.fn();
    setup({ onIncognito, incognito: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "New incognito chat" }));
    expect(onIncognito).toHaveBeenCalledTimes(1);
  });

  it("dalam incognito item berlabel Leave incognito chat (G1)", async () => {
    setup({ onIncognito: vi.fn(), incognito: true });
    expect(await screen.findByRole("menuitem", { name: "Leave incognito chat" })).toBeTruthy();
  });

  it("item memanggil callback-nya", async () => {
    const props = setup();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Plan" }));
    expect(props.onPlan).toHaveBeenCalledTimes(1);
  });

  it("Shorten history, Branch from here, Archive, Background tasks memanggil handler-nya", async () => {
    const props = setup();
    for (const name of ["Shorten history", "Branch from here", "Archive", "Background tasks"]) {
      fireEvent.click(await screen.findByRole("menuitem", { name }));
      fireEvent.keyDown(screen.getByRole("button", { name: "Chat actions" }), { key: "Enter" });
    }
    expect(props.onCompact).toHaveBeenCalledTimes(1);
    expect(props.onFork).toHaveBeenCalledTimes(1);
    expect(props.onArchive).toHaveBeenCalledTimes(1);
    expect(props.onBackgroundTasks).toHaveBeenCalledTimes(1);
  });

  it("Run in background: aktif memanggil handler tanpa dialog", async () => {
    const props = setup();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Run in background" }));
    expect(props.onRunInBackground).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Task")).toBeNull();
  });

  it("Run in background nonaktif tanpa giliran berjalan", async () => {
    setup({ onRunInBackground: undefined });
    expect((await screen.findByRole("menuitem", { name: "Run in background" })).getAttribute("aria-disabled")).toBe("true");
  });

  it("Export membuka dialog, memuat pesan, dan mengunduh Markdown", async () => {
    const localSave = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    exportMocks.listMessages.mockResolvedValue([{ id: "m1", role: "user", content: "Halo", created_at: "2026-11-02T00:00:00Z" }]);
    exportMocks.apiJson.mockResolvedValue({ chapters: [] });
    setup();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Export" }));
    await screen.findByText("Whole chat (1 message)");
    fireEvent.click(await screen.findByRole("button", { name: /download/i }));
    await waitFor(() => expect(localSave).toHaveBeenCalled());
    expect(localSave.mock.calls[0]![1]).toMatch(/\.md$/);
  });

  it("Rename membuka PromptDialog berisi judul dan mengirim judul baru", async () => {
    const props = setup();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const input = (await screen.findByLabelText("Title")) as HTMLInputElement;
    expect(input.value).toBe("Judul lama");
    fireEvent.change(input, { target: { value: "Judul baru" } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(props.onRename).toHaveBeenCalledWith("Judul baru");
  });

  it("Set goal mengirim teks tujuan", async () => {
    const props = setup();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Set goal" }));
    fireEvent.change(await screen.findByLabelText("Goal"), { target: { value: "Selesaikan laporan" } });
    fireEvent.click(screen.getByRole("button", { name: "Set goal" }));
    expect(props.onSetGoal).toHaveBeenCalledWith("Selesaikan laporan");
  });

  it("tanpa percakapan: item per-percakapan dinonaktifkan", async () => {
    setup({ conversation: null, onFork: undefined });
    for (const name of ["Set goal", "Rename", "Branch from here", "Archive"]) {
      expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe("true");
    }
    expect((await screen.findByRole("menuitem", { name: "Plan" })).getAttribute("aria-disabled")).toBeNull();
  });

  it("Keep computer awake hanya di Electron dan menyimpan lewat setSettings", async () => {
    const setSettings = vi.fn(async (patch: { keepAwake?: boolean }) => ({ settings: { keepAwake: Boolean(patch.keepAwake) } }));
    (window as unknown as { works: unknown }).works = {
      desktop: { getSettings: async () => ({ settings: { keepAwake: false } }), setSettings },
    };
    setup();
    const item = await screen.findByRole("menuitemcheckbox", { name: /Keep computer awake/ });
    await waitFor(() => expect(item.getAttribute("aria-checked")).toBe("false"));
    fireEvent.click(item);
    expect(setSettings).toHaveBeenCalledWith({ keepAwake: true });
    await waitFor(() => expect(item.getAttribute("aria-checked")).toBe("true"));
    expect(item.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
  });

  it("Margin explain: sakelar default On, menu tetap terbuka, pilihan disimpan per perangkat (30.8b)", async () => {
    window.localStorage.removeItem("works.marginExplain");
    (window as unknown as { works: unknown }).works = {
      desktop: { getSettings: async () => ({ settings: { keepAwake: false } }), setSettings: vi.fn() },
    };
    setup();
    const item = await screen.findByRole("menuitemcheckbox", { name: /Margin explain/ });
    // sakelar menu semua ukuran sm (28x16), sama dengan Keep computer awake
    const sizes = screen.getAllByRole("menuitemcheckbox").flatMap((el) => [...el.querySelectorAll("[data-size]")].map((sw) => sw.getAttribute("data-size")));
    expect(sizes).toHaveLength(2);
    expect(sizes.every((s) => s === "sm")).toBe(true);
    expect(item.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(item);
    await waitFor(() => expect(item.getAttribute("aria-checked")).toBe("false"));
    expect(window.localStorage.getItem("works.marginExplain")).toBe("off");
    expect(screen.getByRole("menuitemcheckbox", { name: /Margin explain/ })).toBe(item);
    fireEvent.click(item);
    await waitFor(() => expect(item.getAttribute("aria-checked")).toBe("true"));
    window.localStorage.removeItem("works.marginExplain");
  });

  it("aksi OS sementara: Show browser memanggil showBrowser; tanpa jembatan Folder & Terminal nonaktif", async () => {
    exportMocks.showBrowser.mockClear();
    setup();
    const folderItem = await screen.findByRole("menuitem", { name: "Open home folder" });
    expect(folderItem.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("menuitem", { name: "Open terminal in home" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Show browser" }));
    await waitFor(() => expect(exportMocks.showBrowser).toHaveBeenCalledTimes(1));
  });

  it("aksi OS Folder & Terminal membuka work folder melalui jembatan desktop", async () => {
    exportMocks.apiJson.mockImplementation(async (path: string) =>
      path.includes("/work-folder") ? { work_folder: "/kerja", is_default: false } : { chapters: [] },
    );
    const openFolder = vi.fn(async () => "");
    const openTerminal = vi.fn(async () => ({ pid: 1 }));
    (window as unknown as { works: unknown }).works = {
      desktop: { getSettings: async () => ({ settings: { keepAwake: false } }), setSettings: vi.fn(), openFolder, openTerminal },
    };
    setup();
    const folderItem = await screen.findByRole("menuitem", { name: "Open work folder" });
    fireEvent.click(folderItem);
    await waitFor(() => expect(openFolder).toHaveBeenCalledWith("/kerja"));
    fireEvent.keyDown(screen.getByRole("button", { name: "Chat actions" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open terminal" }));
    await waitFor(() => expect(openTerminal).toHaveBeenCalledWith("/kerja"));
  });
});
