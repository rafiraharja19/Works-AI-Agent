/** @vitest-environment jsdom */
// Mode edit CSV (34.19e): editor tabel asli; yang ditiru hanya jembatan desktop.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnsavedDialog } from "@/components/file-preview/unsaved-dialog";
import { discardEdit, startEdit, unsavedCount } from "@/lib/docx-edit";
import type { WorkspaceTab } from "@/lib/workspace";
import { FileTab } from "./file-tab";
import { remembered } from "./remembered";

vi.mock("@/components/office-native-view", () => ({ default: () => <div>preview</div>, OfficeNativeView: () => <div>preview</div> }));
vi.mock("@/components/chat-office-preview", () => ({ ChatOfficePreview: () => <div>preview</div>, default: () => <div>preview</div> }));

const PATH = "D:\\Garden\\seeds.csv";
const utf8 = (text: string) => new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
const sha = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const original = 'code,name\r\n00127,"Lettuce, green"\r\n00342,"a\r\nb"\r\n';
const tab: WorkspaceTab = { id: "t-seeds", kind: "file-preview", title: "seeds.csv", isPinned: false, color: null, status: "idle", filePath: PATH };

let files: Record<string, ReturnType<typeof vi.fn>>;
let changed: (id: number) => void;
let disk: Uint8Array<ArrayBuffer>;
let mtimeMs = 1;
let size: number | null = null;
let binary = false;

beforeEach(() => {
  remembered.clear();
  disk = utf8(original);
  mtimeMs = 1;
  size = null;
  binary = false;
  files = {
    read: vi.fn(async () => ({ ok: true, path: PATH, size: size ?? disk.length, mtimeMs, binary, content: binary ? null : new TextDecoder().decode(disk), ...(size === null && { bytes: disk }) })),
    watch: vi.fn().mockResolvedValue({ ok: true, id: 7 }),
    unwatch: vi.fn().mockResolvedValue(undefined),
    pick: vi.fn(),
    revoke: vi.fn(),
    onChanged: vi.fn((listener: (id: number) => void) => {
      changed = listener;
      return () => undefined;
    }),
    edit: vi.fn(async () => ({ ok: true, id: "g1", path: PATH, hash: sha(disk), data: disk })),
    save: vi.fn(async (_id: string, data: Uint8Array) => ({ ok: true, hash: sha(data) })),
    saveCopy: vi.fn(async () => ({ ok: true, path: "D:\\Garden\\seeds (copy).csv", hash: "h" })),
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
  await screen.findByRole("grid");
  return view;
}
const grid = () => screen.getByRole("grid");
const cell = (name: string) => document.querySelector<HTMLElement>(`[data-cell="${name}"]`)!;
const bar = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Cell value" });
const saveButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
const sent = (call = 0) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(files.save!.mock.calls[call]![1] as Uint8Array);
const press = (target: Element, key: string, options: object = {}) => fireEvent.keyDown(target, { key, ...options });
function retype(name: string, value: string) {
  fireEvent.doubleClick(cell(name));
  const box = screen.getByRole("textbox", { name: `Cell ${name}` });
  fireEvent.change(box, { target: { value } });
  press(box, "Enter");
}

describe("mode edit CSV", () => {
  it("menampilkan sel apa adanya dan hanya menulis baris yang berubah", async () => {
    await startEditing();
    expect(cell("A2").textContent).toBe("00127");
    expect(screen.getByText("CSV · comma · UTF-8")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    retype("A2", "007");
    expect(unsavedCount()).toBe(1);
    fireEvent.click(saveButton());
    await waitFor(() => expect(unsavedCount()).toBe(0));
    expect(files.save).toHaveBeenCalledWith("g1", expect.any(Uint8Array), sha(utf8(original)), undefined);
    expect(sent()).toBe(original.replace("00127", "007"));
  });

  it("tidak menganggap berubah bila sel dibuka lalu ditutup, walau berisi CRLF", async () => {
    await startEditing();
    fireEvent.doubleClick(cell("B3"));
    press(screen.getByRole("textbox", { name: "Cell B3" }), "Enter");
    expect(unsavedCount()).toBe(0);
    retype("B3", "a\nbc");
    fireEvent.click(saveButton());
    await waitFor(() => expect(files.save).toHaveBeenCalled());
    expect(sent()).toBe(original.replace('"a\r\nb"', '"a\r\nbc"'));
  });

  it("elemen editor tidak dipindah saat tab digambar ulang (memindahnya membuang fokus di Chromium)", async () => {
    await startEditing();
    const table = grid();
    const moved = new MutationObserver(() => undefined);
    moved.observe(document.body, { childList: true, subtree: true });
    retype("A2", "1");
    const removed = moved.takeRecords().flatMap((record) => [...record.removedNodes]);
    moved.disconnect();
    expect(removed.filter((node) => node !== table && node.contains(table))).toEqual([]);
  });

  it("bisa dipakai lewat keyboard, dengan undo dan redo", async () => {
    await startEditing();
    press(grid(), "ArrowDown");
    press(grid(), "ArrowRight");
    expect(bar().value).toBe("Lettuce, green");
    press(grid(), "Z");
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Cell B2" });
    expect(box.value).toBe("Z");
    press(box, "Enter");
    expect(cell("B2").textContent).toBe("Z");
    expect(bar().value).toBe("a\nb");
    press(grid(), "z", { ctrlKey: true });
    expect(cell("B2").textContent).toBe("Lettuce, green");
    press(grid(), "y", { ctrlKey: true });
    expect(cell("B2").textContent).toBe("Z");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(cell("B2").textContent).toBe("Lettuce, green");
    press(grid(), "Delete");
    fireEvent.doubleClick(cell("A2"));
    const open = screen.getByRole("textbox", { name: "Cell A2" });
    fireEvent.change(open, { target: { value: "batal" } });
    press(open, "Escape");
    expect(cell("A2").textContent).toBe("00127");
  });

  it("Ctrl+S menyimpan ketikan sel yang belum di-Enter, juga dari bar nilai", async () => {
    await startEditing();
    fireEvent.doubleClick(cell("A1"));
    const box = screen.getByRole("textbox", { name: "Cell A1" });
    fireEvent.change(box, { target: { value: "kode" } });
    press(box, "s", { ctrlKey: true });
    await waitFor(() => expect(unsavedCount()).toBe(0));
    expect(sent()).toBe(original.replace("code", "kode"));
    fireEvent.focus(bar());
    fireEvent.change(bar(), { target: { value: "K" } });
    press(bar(), "s", { ctrlKey: true });
    await waitFor(() => expect(files.save).toHaveBeenCalledTimes(2));
    expect(sent(1)).toBe(original.replace("code", "K"));
  });

  it("ketikan selagi simpan berjalan tidak hilang", async () => {
    let finish!: (answer: object) => void;
    files.save!.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await startEditing();
    retype("A2", "1");
    fireEvent.click(saveButton());
    await waitFor(() => expect(files.save).toHaveBeenCalled());
    retype("A3", "2");
    await act(async () => finish({ ok: true, hash: "h1" }));
    expect(unsavedCount()).toBe(1);
    expect(cell("A3").textContent).toBe("2");
    fireEvent.click(saveButton());
    await waitFor(() => expect(files.save).toHaveBeenCalledTimes(2));
    expect(sent(1)).toBe(original.replace("00127", "1").replace("00342", "2"));
    expect(files.save!.mock.calls[1]![2]).toBe("h1");
  });

  it("berubah di luar: bersih dimuat ulang, kotor berhenti dan bertanya", async () => {
    await startEditing();
    disk = utf8("x\r\n1\r\n");
    mtimeMs = 2;
    await act(async () => changed(7));
    await waitFor(() => expect(cell("A1").textContent).toBe("x"));
    retype("A1", "mine");
    disk = utf8("y\r\n");
    mtimeMs = 3;
    await act(async () => changed(7));
    expect(await screen.findByText(/changed on disk/)).toBeTruthy();
    expect(cell("A1").textContent).toBe("mine");
  });

  it("kutip yang tidak ditutup: hanya bisa dilihat, dengan alasan", async () => {
    disk = utf8('a,b\n1,"x\n');
    render(<FileTab tab={tab} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByText("This file has a quote that is never closed, so it can only be viewed.")).toBeTruthy();
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("karakter di luar encoding asli tidak disimpan diam-diam; tawarkan Save a copy", async () => {
    disk = Uint8Array.from("Kaf\xe9;1\r\n", (char) => char.charCodeAt(0));
    await startEditing();
    expect(screen.getByText("CSV · semicolon · Windows-1252")).toBeTruthy();
    retype("B1", "→");
    fireEvent.click(saveButton());
    expect(await screen.findByText(/can’t be written in this file’s text encoding/)).toBeTruthy();
    expect(files.save).not.toHaveBeenCalled();
    expect(unsavedCount()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Save a copy" }));
    await waitFor(() => expect(files.saveCopy).toHaveBeenCalled());
    expect([...(files.saveCopy!.mock.calls[0]![1] as Uint8Array)]).toEqual([0xef, 0xbb, 0xbf, ...utf8("Kafé;→\r\n")]);
  });

  it("menawarkan Edit untuk UTF-16 dan menolak berkas di atas 5 MB dengan alasan", async () => {
    binary = true;
    disk = Uint8Array.from([0xff, 0xfe, 0x61, 0, 0x2c, 0, 0x62, 0]);
    await startEditing();
    expect(screen.getByText("CSV · comma · UTF-16 LE")).toBeTruthy();
    act(() => discardEdit(tab.id));
    cleanup();
    remembered.clear();
    files.edit!.mockClear();
    size = 6 * 1024 * 1024;
    binary = false;
    render(<FileTab tab={tab} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByText("CSV files over 5 MB are read-only in Works.")).toBeTruthy();
    expect(files.edit).not.toHaveBeenCalled();
  });

  it("ditutup tepat setelah tabel tergambar, sebelum effect jalan: dibongkar tanpa error", async () => {
    const errors: string[] = [];
    const record = (event: ErrorEvent) => errors.push(event.message);
    window.addEventListener("error", record);
    // Di luar act: React harus menjadwalkan commit dan effect sendiri, seperti di aplikasi.
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    const created = vi.spyOn(document, "createElement");
    await startEdit(tab.id, PATH, null);
    const host = created.mock.results[0]!.value as HTMLElement;
    created.mockRestore();
    await new Promise<void>((done) => {
      new MutationObserver((_, observer) => {
        if (!host.querySelector('[role="grid"]')) return;
        observer.disconnect();
        discardEdit(tab.id);
        done();
      }).observe(host, { childList: true, subtree: true });
    });
    await new Promise((done) => setTimeout(done));
    vi.unstubAllGlobals();
    window.removeEventListener("error", record);
    expect(errors).toEqual([]);
  });

  it("hanya menggambar baris yang terlihat pada berkas besar", async () => {
    disk = utf8(Array.from({ length: 50_000 }, (_, index) => `${index},x`).join("\n"));
    await startEditing();
    expect(document.querySelectorAll('[role="row"]').length).toBeLessThan(80);
    press(grid(), "End", { ctrlKey: true });
    expect(cell("B50000").textContent).toBe("x");
  });
});
