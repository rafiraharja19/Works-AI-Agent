/** @vitest-environment jsdom */
// Previous versions (34.19, temuan T2). Editor tiruan; yang diuji alur daftar, konfirmasi, dan pemulihan.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { zipSync, strToU8 } from "fflate";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnsavedDialog } from "@/components/file-preview/unsaved-dialog";
import { discardEdit, unsavedCount } from "@/lib/docx-edit";
import type { WorkspaceTab } from "@/lib/workspace";
import { FileTab } from "./file-tab";
import { remembered } from "./remembered";

type Events = { onChange(): void; onReady(): void; onFail(): void; onSave(): void };
const editor = vi.hoisted(() => ({
  events: null as null | Events,
  saved: new Uint8Array([9, 9, 9]),
  destroyed: 0,
  /** Editor yang sudah dibuang, dikenali dari `events`-nya. */
  gone: new Set<Events>(),
  /** `true`: editor berikutnya tidak pernah siap sampai tes memanggil `onReady`. */
  hold: false,
}));
vi.mock("@/components/file-preview/docx-edit-host", () => ({
  mountEditor: (host: HTMLElement, _name: string, _bytes: Uint8Array, events: NonNullable<typeof editor.events>) => {
    host.textContent = "editor";
    editor.events = events;
    if (!editor.hold) queueMicrotask(() => events.onReady());
    return {
      save: async () => editor.saved.slice().buffer,
      destroy: () => {
        editor.destroyed++;
        editor.gone.add(events);
      },
    };
  },
}));
vi.mock("@/components/office-native-view", () => ({ default: () => <div>preview</div>, OfficeNativeView: () => <div>preview</div> }));
vi.mock("@/components/chat-office-preview", () => ({ ChatOfficePreview: () => <div>preview</div>, default: () => <div>preview</div> }));

const PATH = "D:\\Garden\\Plan.docx";
const docx = (body: string, extra: Record<string, string> = {}) =>
  zipSync({ "word/document.xml": strToU8(`<w:document>${body}</w:document>`), ...Object.fromEntries(Object.entries(extra).map(([name, text]) => [name, strToU8(text)])) }) as Uint8Array<ArrayBuffer>;
const sha = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const original = docx("<w:p/>");

let files: Record<string, ReturnType<typeof vi.fn>>;
let changed: (id: number) => void;
let disk = original;
let mtimeMs = 1;

const tab: WorkspaceTab = { id: "t-plan", kind: "file-preview", title: "Plan.docx", isPinned: false, color: null, status: "idle", filePath: PATH };

beforeEach(() => {
  remembered.clear();
  disk = original;
  mtimeMs = 1;
  editor.events = null;
  editor.destroyed = 0;
  editor.gone.clear();
  editor.hold = false;
  files = {
    read: vi.fn(async () => ({ ok: true, path: PATH, size: disk.length, mtimeMs, binary: true, content: null, media: "docx", bytes: disk })),
    watch: vi.fn().mockResolvedValue({ ok: true, id: 7 }),
    unwatch: vi.fn().mockResolvedValue(undefined),
    pick: vi.fn(),
    revoke: vi.fn(),
    onChanged: vi.fn((listener: (id: number) => void) => {
      changed = listener;
      return () => undefined;
    }),
    edit: vi.fn(async () => ({ ok: true, id: "g1", path: PATH, hash: sha(disk), data: disk })),
    save: vi.fn(async () => ({ ok: true, hash: "new-hash" })),
    saveCopy: vi.fn(async () => ({ ok: true, path: "D:\\Garden\\Plan copy.docx", hash: "h" })),
  };
  window.works = { desktop: { files, openFile: vi.fn(), openFolder: vi.fn() } as never };
});

afterEach(() => {
  act(() => discardEdit(tab.id));
  cleanup();
  delete window.works;
});

async function startEditing() {
  const view = render(
    <>
      <FileTab tab={tab} />
      <UnsavedDialog />
    </>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  await waitFor(() => expect(editor.events).not.toBeNull());
  return view;
}

const V = [{ id: 5, size: 2048, created_at: "2026-12-20T03:04:05.000000+00:00" }];

async function openVersions() {
  fireEvent.pointerDown(await screen.findByRole("button", { name: "More actions" }), { button: 0 });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Previous versions…" }));
}
const restoreRow = async () => fireEvent.click(await screen.findByRole("button", { name: /^Restore version from/ }));
const confirm = async () => fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
const mount = () =>
  render(
    <>
      <FileTab tab={tab} />
      <UnsavedDialog />
    </>,
  );

describe("Previous versions", () => {
  beforeEach(() => {
    files.versions = vi.fn(async () => ({ ok: true, versions: V }));
    files.restore = vi.fn(async () => ({ ok: true, hash: "h2", data: original }));
  });

  it("menampilkan daftar, meminta konfirmasi, lalu memulihkan dengan hash isi sekarang", async () => {
    mount();
    await openVersions();
    expect((await screen.findByRole("dialog")).textContent).toContain("2.0 KB");
    await restoreRow();
    expect(files.restore).not.toHaveBeenCalled();
    const reads = files.read!.mock.calls.length;
    await confirm();
    await waitFor(() => expect(files.restore).toHaveBeenCalledWith("g1", 5, sha(original)));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(files.read!.mock.calls.length).toBeGreaterThan(reads);
  });

  it("Cancel pada konfirmasi tidak memulihkan apa pun", async () => {
    mount();
    await openVersions();
    await restoreRow();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(files.restore).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("keadaan kosong, gagal memuat, dan berkas hanya-baca", async () => {
    files.versions!.mockResolvedValue({ ok: true, versions: [] });
    mount();
    await openVersions();
    await screen.findByText("No previous versions yet");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    files.versions!.mockResolvedValue({ ok: false, code: "unavailable" });
    await openVersions();
    await screen.findByText("Works couldn’t load the previous versions.");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    files.edit!.mockResolvedValue({ ok: false, code: "read_only" });
    await openVersions();
    await screen.findByText(/only be viewed/);
  });

  it("versi kedaluwarsa atau berkas berubah di luar: tidak menimpa, diberi tahu, daftar dimuat lagi", async () => {
    mount();
    await openVersions();
    for (const [code, text] of [["not_found", /no longer available/], ["changed", /changed on disk/], ["denied", /isn’t allowed/]] as const) {
      files.restore!.mockResolvedValueOnce({ ok: false, code });
      const asked = files.versions!.mock.calls.length;
      await restoreRow();
      await confirm();
      expect((await screen.findByRole("alert")).textContent).toMatch(text);
      await waitFor(() => expect(files.versions!.mock.calls.length).toBeGreaterThan(asked));
    }
  });

  it("dengan suntingan belum disimpan: bertanya dulu, Cancel tidak mengubah apa pun, Save menyimpan sebelum memulihkan", async () => {
    files.save!.mockImplementation(async () => {
      disk = editor.saved.slice();
      return { ok: true, hash: sha(editor.saved) };
    });
    await startEditing();
    act(() => editor.events!.onChange());
    await openVersions();
    await restoreRow();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(unsavedCount()).toBe(1);
    expect(files.restore).not.toHaveBeenCalled();
    await restoreRow();
    fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    await confirm();
    await waitFor(() => expect(files.restore).toHaveBeenCalledWith("g1", 5, sha(editor.saved)));
  });
});
