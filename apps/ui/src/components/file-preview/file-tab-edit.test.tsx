/** @vitest-environment jsdom */
// Mode edit Word (34.19d). Editor asli diganti tiruan: yang diuji alur izin, simpan, bentrok, dan tutup tab.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { zipSync, strToU8 } from "fflate";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnsavedDialog } from "@/components/file-preview/unsaved-dialog";
import { discardEdit, hiddenInEditor, unsavedCount } from "@/lib/docx-edit";
import type { WorkspaceTab } from "@/lib/workspace";
import { closeWorkspaceTab, getWorkspaceLayout, openWorkspaceTab } from "@/lib/workspace/store";
import { FileTab } from "./file-tab";
import { remembered } from "./remembered";

const editor = vi.hoisted(() => ({
  events: null as null | { onChange(): void; onFail(): void; onSave(): void },
  saved: new Uint8Array([9, 9, 9]),
  destroyed: 0,
}));
vi.mock("@/components/file-preview/docx-edit-host", () => ({
  mountEditor: (host: HTMLElement, _name: string, _bytes: Uint8Array, events: NonNullable<typeof editor.events>) => {
    host.textContent = "editor";
    editor.events = events;
    return { save: async () => editor.saved.slice().buffer, destroy: () => void editor.destroyed++ };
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
const type = () => act(() => editor.events!.onChange());
const saveButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });

describe("mode edit Word", () => {
  it("menyimpan hanya sesudah isi berubah, dengan izin dan hash dari file:edit", async () => {
    await startEditing();
    expect(files.edit).toHaveBeenCalledWith(PATH, null);
    expect(saveButton().disabled).toBe(true);
    act(() => editor.events!.onSave());
    expect(files.save).not.toHaveBeenCalled();

    type();
    expect(unsavedCount()).toBe(1);
    fireEvent.click(saveButton());
    await waitFor(() => expect(unsavedCount()).toBe(0));
    expect(files.save).toHaveBeenCalledWith("g1", editor.saved, sha(original), undefined);
  });

  it("berkas bertanda tangan atau bermakro tetap hanya baca, dengan alasannya", async () => {
    files.edit!.mockResolvedValue({ ok: false, code: "read_only" });
    render(<FileTab tab={tab} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect((await screen.findByRole("status")).textContent).toContain("only be viewed");
    expect(editor.events).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("editor yang gagal membuka berkas ditutup lagi dan diberi tahu", async () => {
    await startEditing();
    act(() => editor.events!.onFail());
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("couldn’t open");
    expect(editor.destroyed).toBe(1);
  });

  it("perubahan bertahan saat tab dipindah, lalu Done bertanya dulu", async () => {
    const view = await startEditing();
    type();
    view.unmount();
    expect(editor.destroyed).toBe(0);
    render(
      <>
        <FileTab tab={tab} />
        <UnsavedDialog />
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    fireEvent.click(await screen.findByRole("button", { name: "Don't save" }));
    expect(editor.destroyed).toBe(1);
    expect(files.save).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("berubah di luar: tanpa suntingan dimuat ulang, dengan suntingan berhenti dan menawarkan pilihan", async () => {
    await startEditing();
    const first = editor.events;
    disk = docx("<w:p><w:r/></w:p>");
    mtimeMs = 2;
    await act(async () => changed(7));
    await waitFor(() => expect(editor.events).not.toBe(first));
    expect(files.edit).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("status")).toBeNull();

    type();
    disk = docx("<w:p/><w:p/>");
    mtimeMs = 3;
    await act(async () => changed(7));
    await screen.findByRole("button", { name: "Overwrite" });
    expect(files.edit).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Save a copy" }));
    await waitFor(() => expect(files.saveCopy).toHaveBeenCalledWith("g1", editor.saved));
    expect(unsavedCount()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Overwrite" }));
    await waitFor(() => expect(files.save).toHaveBeenCalledWith("g1", editor.saved, expect.any(String), { overwrite: true }));
  });

  it("isi tab yang lebih lama dari yang disunting tidak memuat ulang editor atau melapor bentrok", async () => {
    const newer = docx("<w:p/><w:p/>");
    files.edit!.mockResolvedValue({ ok: true, id: "g1", path: PATH, hash: sha(newer), data: newer });
    const view = await startEditing();
    const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 50)));
    await settle();
    expect(files.edit).toHaveBeenCalledTimes(1);
    type();
    view.unmount();
    render(<FileTab tab={tab} />);
    await settle();
    expect(screen.queryByRole("status")).toBeNull();
    expect(files.edit).toHaveBeenCalledTimes(1);
  });

  it("simpan yang ditolak menjaga suntingan", async () => {
    await startEditing();
    type();
    files.save!.mockResolvedValue({ ok: false, code: "locked" });
    fireEvent.click(saveButton());
    expect((await screen.findByRole("status")).textContent).toContain("Another app has this file open");
    expect(unsavedCount()).toBe(1);
    expect(screen.getByRole("button", { name: "Save a copy" })).toBeTruthy();
  });

  it("menutup tab dengan suntingan ditahan sampai pengguna memilih", async () => {
    act(() => void openWorkspaceTab({ kind: "file-preview", title: "Plan.docx", filePath: PATH }));
    const groupId = getWorkspaceLayout().activeGroupId;
    const opened = getWorkspaceLayout().groups[groupId]!.tabs.find((item) => item.filePath === PATH)!;
    render(
      <>
        <FileTab tab={opened} />
        <UnsavedDialog />
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await waitFor(() => expect(editor.events).not.toBeNull());
    type();
    const has = () => getWorkspaceLayout().groups[groupId]?.tabs.some((item) => item.id === opened.id) ?? false;
    act(() => void closeWorkspaceTab(groupId, opened.id));
    expect(has()).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(has()).toBe(true);
    act(() => void closeWorkspaceTab(groupId, opened.id));
    fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(has()).toBe(false));
    expect(files.save).toHaveBeenCalled();
    expect(editor.destroyed).toBe(1);
  });
});

describe("yang tidak tampil di editor", () => {
  it("hanya menyebut yang ada di berkas", () => {
    expect(hiddenInEditor(original)).toBeNull();
    expect(hiddenInEditor(docx("<w:ins w:id='1'/>"))).toBe("Tracked changes");
    expect(hiddenInEditor(docx("<w:p/>", { "word/comments.xml": "<w:comments><w:comment w:id='0'/></w:comments>", "word/charts/chart1.xml": "<c/>" }))).toBe("Charts and comments");
    expect(hiddenInEditor(docx("<w:del />", { "word/comments.xml": "<w:comment >", "word/charts/chart1.xml": "<c/>" }))).toBe("Charts, comments, and tracked changes");
    expect(hiddenInEditor(new Uint8Array([1, 2]))).toBeNull();
  });
});
