// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ConversationMenu, type ConversationMenuProps } from "@/components/conversation-menu";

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
    onReadingMode: vi.fn(),
    ...extra,
  };
  render(<ConversationMenu {...props} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
  return props;
}

const names = async () => (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());

describe("ConversationMenu (14b.5g)", () => {
  it("memuat item sesuai rencana dan tanpa Keep awake di browser biasa", async () => {
    setup();
    expect(await names()).toEqual(["Side chatCtrl+;", "Background tasks", "Plan mode", "Set goal…", "Rename…", "Fork conversation", "Archive", "Reading mode", "Collapse all activity", "Expand all activity"]);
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
    fireEvent.click(await screen.findByRole("menuitem", { name: "Plan mode" }));
    expect(props.onPlan).toHaveBeenCalledTimes(1);
  });

  it("Collapse all / Expand all aktivitas memanggil callback hanya bila ada aktivitas (N14b-28)", async () => {
    const onCollapseActivity = vi.fn();
    const onExpandActivity = vi.fn();
    setup({ hasActivity: true, onCollapseActivity, onExpandActivity });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Collapse all activity" }));
    expect(onCollapseActivity).toHaveBeenCalledTimes(1);
    expect(onExpandActivity).not.toHaveBeenCalled();
  });

  it("tanpa aktivitas kedua item dinonaktifkan (N14b-28)", async () => {
    setup({ hasActivity: false, onCollapseActivity: vi.fn(), onExpandActivity: vi.fn() });
    for (const name of ["Collapse all activity", "Expand all activity"]) {
      expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("Rename membuka PromptDialog berisi judul dan mengirim judul baru", async () => {
    const props = setup();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename…" }));
    const input = (await screen.findByLabelText("Title")) as HTMLInputElement;
    expect(input.value).toBe("Judul lama");
    fireEvent.change(input, { target: { value: "Judul baru" } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(props.onRename).toHaveBeenCalledWith("Judul baru");
  });

  it("Set goal mengirim teks tujuan", async () => {
    const props = setup();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Set goal…" }));
    fireEvent.change(await screen.findByLabelText("Goal"), { target: { value: "Selesaikan laporan" } });
    fireEvent.click(screen.getByRole("button", { name: "Set goal" }));
    expect(props.onSetGoal).toHaveBeenCalledWith("Selesaikan laporan");
  });

  it("tanpa percakapan: item per-percakapan dinonaktifkan", async () => {
    setup({ conversation: null, onFork: undefined, onReadingMode: undefined });
    for (const name of ["Set goal…", "Rename…", "Fork conversation", "Archive", "Reading mode"]) {
      expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe("true");
    }
    expect((await screen.findByRole("menuitem", { name: "Plan mode" })).getAttribute("aria-disabled")).toBeNull();
  });

  it("Keep computer awake hanya di Electron dan menyimpan lewat setSettings", async () => {
    const setSettings = vi.fn(async (patch: { keepAwake?: boolean }) => ({ settings: { keepAwake: Boolean(patch.keepAwake) } }));
    (window as unknown as { works: unknown }).works = {
      desktop: { getSettings: async () => ({ settings: { keepAwake: false } }), setSettings },
    };
    setup();
    const item = await screen.findByRole("menuitemcheckbox", { name: "Keep computer awake" });
    await waitFor(() => expect(item.getAttribute("aria-checked")).toBe("false"));
    fireEvent.click(item);
    expect(setSettings).toHaveBeenCalledWith({ keepAwake: true });
  });
});
