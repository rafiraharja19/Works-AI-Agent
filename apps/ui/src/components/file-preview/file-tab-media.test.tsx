/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopFiles, FileMedia, FileRefusal } from "@/lib/api";
import type { WorkspaceTab } from "@/lib/workspace";
import { FileTab } from "./file-tab";
import { MAX_REMEMBERED_BYTES, remember, remembered } from "./remembered";

const apiJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), apiJson }));
const addFileToChat = vi.hoisted(() => vi.fn());
vi.mock("@/lib/add-to-chat", async (original) => ({ ...(await original<typeof import("@/lib/add-to-chat")>()), addFileToChat }));
vi.mock("@/components/chat-office-preview", () => ({
  ChatOfficePreview: ({ kind, downloadAction, errorText }: { kind: string; downloadAction: React.ReactNode; errorText: string }) => (
    <div data-testid="office" data-kind={kind}>
      {errorText}
      {downloadAction}
    </div>
  ),
}));

const openFile = vi.fn().mockResolvedValue("");
const openFolder = vi.fn().mockResolvedValue("");
const createURL = vi.fn();
const revokeURL = vi.fn();
let emitChange: (id: number) => void = () => undefined;
let files: { [K in keyof DesktopFiles]: ReturnType<typeof vi.fn> };

const media = (name: string, kind: FileMedia, extra: Record<string, unknown> = {}) => ({
  ok: true as const,
  path: `D:\\Garden\\${name}`,
  size: 3,
  mtimeMs: 1,
  binary: true,
  content: null,
  media: kind,
  bytes: new Uint8Array([1, 2, 3]),
  granted: false,
  ...extra,
});
const refused = (code: FileRefusal) => ({ ok: false as const, code });
const tab = (name: string): WorkspaceTab => ({ id: `t-${name}`, kind: "file-preview", title: name, isPinned: false, color: null, status: "idle", filePath: `D:\\Garden\\${name}` });
const open = (name: string) => render(<FileTab tab={tab(name)} />);
const menu = () => fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
const loaded = (image: HTMLElement, width: number, height: number) => {
  Object.defineProperty(image, "naturalWidth", { configurable: true, value: width });
  Object.defineProperty(image, "naturalHeight", { configurable: true, value: height });
  fireEvent.load(image);
};

beforeEach(() => {
  remembered.clear();
  let next = 0;
  createURL.mockImplementation(() => `blob:app/${++next}`);
  URL.createObjectURL = createURL;
  URL.revokeObjectURL = revokeURL;
  files = {
    read: vi.fn(),
    watch: vi.fn().mockResolvedValue({ ok: true, id: 7 }),
    unwatch: vi.fn().mockResolvedValue(undefined),
    pick: vi.fn(),
    revoke: vi.fn().mockResolvedValue(undefined),
    onChanged: vi.fn((listener: (id: number) => void) => {
      emitChange = listener;
      return () => undefined;
    }),
  };
  window.works = { desktop: { files, openFile, openFolder } as never };
  apiJson.mockResolvedValue({ work_folder: "D:\\Garden" });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete window.works;
});

describe("FileTab: gambar, PDF, Office (34.18b-2)", () => {
  it("gambar: pas jendela, zoom dari ukuran asli, ukuran piksel; URL dilepas saat ditutup", async () => {
    files.read.mockResolvedValue(media("bed.png", "png"));
    const view = open("bed.png");
    const image = await screen.findByRole("img", { name: "bed.png" });
    expect(image.getAttribute("src")).toBe("blob:app/1");
    expect((createURL.mock.calls[0][0] as Blob).type).toBe("image/png");
    loaded(image, 1600, 400);
    expect(screen.getByText("1600 × 400 · 3 B")).toBeTruthy();
    expect(screen.getByText("Fit")).toBeTruthy();
    expect(image.style.width).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Actual size" }));
    expect(image.style.width).toBe("1600px");
    expect(screen.getByText("100%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(image.style.width).toBe("2000px");
    fireEvent.click(screen.getByRole("button", { name: "Fit to window" }));
    expect(image.style.width).toBe("");
    view.unmount();
    expect(revokeURL).toHaveBeenCalledWith("blob:app/1");
  });

  it("gambar: Add to chat mengirim bytes berkas", async () => {
    files.read.mockResolvedValue(media("bed.png", "png"));
    open("bed.png");
    await screen.findByRole("img", { name: "bed.png" });
    fireEvent.click(screen.getByRole("button", { name: "Add to chat" }));
    const [blob, name] = addFileToChat.mock.calls[0] as [Blob, string];
    expect([blob.size, blob.type, name]).toEqual([3, "image/png", "bed.png"]);
  });

  it("gambar rusak: keterangan, bukan ikon pecah", async () => {
    files.read.mockResolvedValue(media("bed.png", "png"));
    open("bed.png");
    fireEvent.error(await screen.findByRole("img", { name: "bed.png" }));
    expect(screen.getByText("This file is damaged")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "bed.png" })).toBeNull();
  });

  it("isi tidak cocok dengan ekstensi: tanpa penampil", async () => {
    files.read.mockResolvedValue({ ok: true, path: "D:\\Garden\\fake.png", size: 9, mtimeMs: 1, binary: true, content: null, granted: false });
    const view = open("fake.png");
    expect(await screen.findByText("This file can’t be shown here")).toBeTruthy();
    expect(screen.getByText("It is damaged, or its content does not match the .png extension.")).toBeTruthy();
    expect(view.container.querySelector("img, iframe")).toBeNull();
    expect(createURL).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Add to chat" })).toBeNull();
  });

  it("PDF: penampil bawaan; muat ulang berkas yang sama tidak mengganti dokumen, berkas berubah mengganti", async () => {
    files.read.mockResolvedValue(media("guide.pdf", "pdf"));
    const view = open("guide.pdf");
    const frame = await screen.findByTitle("guide.pdf");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("src")).toBe("blob:app/1#page=1");
    expect((createURL.mock.calls[0][0] as Blob).type).toBe("application/pdf");
    await waitFor(() => expect(files.watch).toHaveBeenCalled());
    files.read.mockResolvedValue(media("guide.pdf", "pdf"));
    await act(async () => emitChange(7));
    expect(createURL).toHaveBeenCalledTimes(1);
    files.read.mockResolvedValue(media("guide.pdf", "pdf", { mtimeMs: 2 }));
    await act(async () => emitChange(7));
    expect(screen.getByTitle("guide.pdf").getAttribute("src")).toBe("blob:app/2#page=1");
    expect(revokeURL).toHaveBeenCalledWith("blob:app/1");
    view.unmount();
    expect(revokeURL).toHaveBeenCalledWith("blob:app/2");
  });

  it.each([
    ["plan.docx", "docx"],
    ["harvest.xlsx", "xlsx"],
    ["talk.pptx", "pptx"],
  ] as const)("Office %s: penampil bersama, galat menawarkan aplikasi bawaan", async (name, kind) => {
    files.read.mockResolvedValue(media(name, kind));
    open(name);
    const office = await screen.findByTestId("office");
    expect(office.dataset.kind).toBe(kind);
    expect(office.textContent).toContain("This file could not be previewed. It may be damaged or password protected.");
    fireEvent.click(screen.getByRole("button", { name: "Open with default app" }));
    expect(openFile).toHaveBeenCalledWith(`D:\\Garden\\${name}`, null);
  });

  it("terlalu besar menyebut batas jenisnya; zip yang mengembang ditolak dengan alasannya", async () => {
    files.read.mockResolvedValue(refused("too_large"));
    const first = open("big.xlsx");
    expect(await screen.findByText("Works shows Office files up to 25 MB.")).toBeTruthy();
    first.unmount();
    files.read.mockResolvedValue(refused("expands_too_much"));
    open("bomb.docx");
    expect(await screen.findByText("This file is too large to show")).toBeTruthy();
    expect(screen.getByText("It has too much content to show here.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open with default app" }));
    expect(openFile).toHaveBeenCalledWith("D:\\Garden\\bomb.docx", null);
  });

  it("gambar dihapus: versi terakhir tetap tampil", async () => {
    files.read.mockResolvedValue(media("bed.png", "png"));
    open("bed.png");
    await screen.findByRole("img", { name: "bed.png" });
    await waitFor(() => expect(files.watch).toHaveBeenCalled());
    files.read.mockResolvedValue(refused("not_found"));
    await act(async () => emitChange(7));
    expect(screen.getByText(/deleted from disk/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "bed.png" })).toBeTruthy();
  });

  it("berkas pilihan: Stop showing this file mencabut lalu isi hilang", async () => {
    files.read.mockResolvedValue(media("bed.png", "png", { granted: true }));
    open("bed.png");
    await screen.findByRole("img", { name: "bed.png" });
    files.read.mockResolvedValue(refused("denied"));
    menu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Stop showing this file" }));
    expect(await screen.findByText("This file is outside your folders")).toBeTruthy();
    expect(files.revoke).toHaveBeenCalledWith("D:\\Garden\\bed.png");
    expect(remembered.size).toBe(0);
    expect(revokeURL).toHaveBeenCalledWith("blob:app/1");
  });

  it("berkas di dalam folder: tidak ada baris cabut izin", async () => {
    files.read.mockResolvedValue(media("bed.png", "png"));
    open("bed.png");
    await screen.findByRole("img", { name: "bed.png" });
    menu();
    await screen.findByRole("menuitem", { name: "Copy path" });
    expect(screen.queryByRole("menuitem", { name: "Stop showing this file" })).toBeNull();
  });

  it("isi media yang diingat dibatasi total; yang terlama dibuang", () => {
    const data = (size: number) => ({ path: "p", size, mtimeMs: 1, binary: true, content: null, media: "png" as const, bytes: new Uint8Array(size) });
    remember("a", { data: data(MAX_REMEMBERED_BYTES - 1), mode: "source" });
    remember("b", { data: data(2) });
    expect(remembered.get("a")).toEqual({ data: undefined, mode: "source", banner: undefined });
    expect(remembered.get("b")?.data?.size).toBe(2);
    remember("c", { data: data(MAX_REMEMBERED_BYTES + 1) });
    expect(remembered.get("c")?.data).toBeTruthy();
  });
});
