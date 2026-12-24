/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopFiles, FileRefusal } from "@/lib/api";
import { openFileInTab } from "@/lib/file-preview";
import { createDefaultWorkspaceLayout, getActiveTab, getWorkspaceLayout, resetWorkspaceStore, type WorkspaceTab } from "@/lib/workspace";
import { WorkspaceTabPill } from "@/components/workspace/workspace-tab-pill";
import { FileTab } from "./file-tab";
import { PAGE_CHARS, remembered } from "./remembered";

const apiJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), apiJson }));
const addFileToChat = vi.hoisted(() => vi.fn());
vi.mock("@/lib/add-to-chat", async (original) => ({ ...(await original<typeof import("@/lib/add-to-chat")>()), addFileToChat }));

const writeText = vi.fn().mockResolvedValue(undefined);
const openFile = vi.fn().mockResolvedValue("");
const openFolder = vi.fn().mockResolvedValue("");
let emitChange: (id: number) => void = () => undefined;
const offChanged = vi.fn();
let files: { [K in keyof DesktopFiles]: ReturnType<typeof vi.fn> };

const content = (text: string, path = "D:\\Garden\\README.md") => ({ ok: true as const, path, size: text.length, mtimeMs: 1, binary: false, content: text });
const refused = (code: FileRefusal) => ({ ok: false as const, code });

function tab(filePath: string, extra: Partial<WorkspaceTab> = {}): WorkspaceTab {
  return { id: `t-${filePath}`, kind: "file-preview", title: filePath, isPinned: false, color: null, status: "idle", filePath, ...extra };
}

beforeEach(() => {
  remembered.clear();
  files = {
    read: vi.fn().mockResolvedValue(content("# Raised bed plan\n\nFour beds.")),
    watch: vi.fn().mockResolvedValue({ ok: true, id: 7 }),
    unwatch: vi.fn().mockResolvedValue(undefined),
    pick: vi.fn(),
    revoke: vi.fn(),
    onChanged: vi.fn((listener: (id: number) => void) => {
      emitChange = listener;
      return offChanged;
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

describe("FileTab (34.18b)", () => {
  it("Markdown membuka Preview, bisa pindah ke Source", async () => {
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    expect(screen.getByText("Loading file…")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Raised bed plan" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "View" }).textContent).toContain("Preview");
    fireEvent.click(screen.getByRole("combobox", { name: "View" }));
    fireEvent.click(await screen.findByRole("option", { name: "Source" }));
    expect((screen.getByLabelText("README.md")).textContent).toContain("# Raised bed plan");
    expect(screen.queryByRole("heading", { name: "Raised bed plan" })).toBeNull();
  });

  it("CSV membuka Table", async () => {
    files.read.mockResolvedValue(content("date,crop\n2026-04-18,Lettuce", "D:\\Garden\\harvest.csv"));
    render(<FileTab tab={tab("D:\\Garden\\harvest.csv")} />);
    expect(await screen.findByRole("columnheader", { name: "crop" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "View" }).textContent).toContain("Table");
  });

  it("HTML dan SVG tampil sebagai Source, tanpa iframe", async () => {
    for (const name of ["page.html", "logo.svg"]) {
      files.read.mockResolvedValue(content("<svg><script>x()</script></svg>", `D:\\Garden\\${name}`));
      const view = render(<FileTab tab={tab(`D:\\Garden\\${name}`)} />);
      expect((await screen.findByLabelText(name)).textContent).toContain("<script>x()</script>");
      expect(view.container.querySelector("iframe, script")).toBeNull();
      expect(screen.queryByRole("combobox")).toBeNull();
      view.unmount();
    }
  });

  it("klik path menyalin; muat ulang membaca lagi", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    await screen.findByRole("heading", { name: "Raised bed plan" });
    fireEvent.click(screen.getByRole("button", { name: "Copy path D:\\Garden\\README.md" }));
    expect(writeText).toHaveBeenCalledWith("D:\\Garden\\README.md");
    expect(await screen.findByText("Path copied")).toBeTruthy();
    files.read.mockResolvedValue(content("# Changed"));
    fireEvent.click(screen.getByRole("button", { name: "Reload from disk" }));
    expect(await screen.findByRole("heading", { name: "Changed" })).toBeTruthy();
  });

  it("menu titik tiga: path relatif, lokasi berkas, aplikasi bawaan", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    files.read.mockResolvedValue(content("x", "D:\\Garden\\src\\a.md"));
    render(<FileTab tab={tab("src/a.md", { conversationId: "c1" })} />);
    await waitFor(() => expect(files.read).toHaveBeenCalledWith("D:\\Garden\\src\\a.md", "c1"));
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy relative path" }));
    expect(writeText).toHaveBeenCalledWith("src\\a.md");
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Show in File Explorer" }));
    expect(openFolder).toHaveBeenCalledWith("D:\\Garden\\src");
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open with default app" }));
    expect(openFile).toHaveBeenCalledWith("D:\\Garden\\src\\a.md", "c1");
  });

  it("Add to chat mengirim isi berkas; dimatikan bila lebih dari 1 MB", async () => {
    const view = render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    await screen.findByRole("heading", { name: "Raised bed plan" });
    fireEvent.click(screen.getByRole("button", { name: "Add to chat" }));
    expect(addFileToChat).toHaveBeenCalledWith(expect.any(Blob), "README.md");
    view.unmount();
    files.read.mockResolvedValue({ ...content("x", "D:\\Garden\\big.txt"), size: 2 * 1024 * 1024 });
    render(<FileTab tab={tab("D:\\Garden\\big.txt")} />);
    await screen.findByLabelText("big.txt");
    expect((screen.getByRole("button", { name: "Add to chat" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("di luar folder: dipilih lewat dialog lalu terbaca", async () => {
    files.read.mockResolvedValueOnce(refused("denied"));
    files.pick.mockResolvedValue({ ok: true, path: "D:\\Garden\\README.md" });
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    expect(await screen.findByText("This file is outside your folders")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Choose file…" }));
    expect(await screen.findByRole("heading", { name: "Raised bed plan" })).toBeTruthy();
  });

  it("memilih berkas lain memberi tahu pemilik", async () => {
    files.read.mockResolvedValue(refused("denied"));
    files.pick.mockResolvedValue({ ok: true, path: "D:\\Other\\b.md" });
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    fireEvent.click(await screen.findByRole("button", { name: "Choose file…" }));
    expect(await screen.findByText("You chose a different file. Choose README.md.")).toBeTruthy();
  });

  it("rahasia: tidak ditampilkan dan tidak bisa dipilih", async () => {
    files.read.mockResolvedValue(refused("forbidden"));
    render(<FileTab tab={tab("D:\\Garden\\.env")} />);
    expect(await screen.findByText("This file may contain secrets")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Choose file…" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to chat" })).toBeNull();
  });

  it("biner: Open with default app untuk jenis yang boleh dibuka, selain itu lokasinya", async () => {
    files.read.mockResolvedValue({ ok: true, path: "D:\\Garden\\a.pdf", size: 9, mtimeMs: 1, binary: true, content: null });
    const view = render(<FileTab tab={tab("D:\\Garden\\a.pdf")} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open with default app" }));
    expect(openFile).toHaveBeenCalledWith("D:\\Garden\\a.pdf", null);
    view.unmount();
    files.read.mockResolvedValue({ ok: true, path: "D:\\Garden\\pump.bin", size: 9, mtimeMs: 1, binary: true, content: null });
    render(<FileTab tab={tab("D:\\Garden\\pump.bin")} />);
    expect(await screen.findByText("This file can’t be shown here")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open with default app" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show in File Explorer" })).toBeTruthy();
  });

  it.each([
    ["too_large", "This file is too large to show"],
    ["not_found", "File not found"],
    ["unreadable", "Unable to load file"],
    ["invalid_path", "Unable to load file"],
  ] as const)("kode %s: teks singkat dan Retry", async (code, title) => {
    files.read.mockResolvedValueOnce(refused(code));
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    expect(await screen.findByText(title)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Raised bed plan" })).toBeTruthy();
  });

  it("pemantau: muat ulang saat berubah, isi terakhir tetap saat dihapus, dilepas saat ditutup", async () => {
    const view = render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    await waitFor(() => expect(files.watch).toHaveBeenCalledWith("D:\\Garden\\README.md", null));
    await screen.findByRole("heading", { name: "Raised bed plan" });
    files.read.mockResolvedValue(content("# Second"));
    await act(async () => emitChange(99));
    expect(files.read).toHaveBeenCalledTimes(1);
    await act(async () => emitChange(7));
    expect(await screen.findByRole("heading", { name: "Second" })).toBeTruthy();
    files.read.mockResolvedValue(refused("not_found"));
    await act(async () => emitChange(7));
    expect(await screen.findByText(/deleted from disk/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Second" })).toBeTruthy();
    view.unmount();
    expect(files.unwatch).toHaveBeenCalledWith(7);
    expect(offChanged).toHaveBeenCalled();
    // Dibuka lagi sesudah berkas hilang: isi terakhir masih ada.
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    expect(await screen.findByText(/deleted from disk/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Second" })).toBeTruthy();
  });

  it("izin dicabut saat muat ulang: isi lama dibuang", async () => {
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    await screen.findByRole("heading", { name: "Raised bed plan" });
    await waitFor(() => expect(files.watch).toHaveBeenCalled());
    files.read.mockResolvedValue(refused("forbidden"));
    await act(async () => emitChange(7));
    expect(await screen.findByText("This file may contain secrets")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Raised bed plan" })).toBeNull();
  });

  it("pemantau gagal: tombol muat ulang memberi tahu", async () => {
    files.watch.mockResolvedValue(refused("limit"));
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    expect(await screen.findByRole("button", { name: "Reload from disk · auto-reload paused" })).toBeTruthy();
  });

  it("pemantau yang selesai dibuat sesudah tab ditutup langsung dilepas", async () => {
    let finish: (value: unknown) => void = () => undefined;
    files.watch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const view = render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    await waitFor(() => expect(files.watch).toHaveBeenCalled());
    view.unmount();
    await act(async () => finish({ ok: true, id: 7 }));
    expect(files.unwatch).toHaveBeenCalledWith(7);
  });

  it("berkas besar dipotong dengan Show more", async () => {
    files.read.mockResolvedValue(content(`${"a".repeat(PAGE_CHARS)}TAIL`, "D:\\Garden\\log.txt"));
    render(<FileTab tab={tab("D:\\Garden\\log.txt")} />);
    const code = await screen.findByLabelText("log.txt");
    expect((code).textContent).not.toContain("TAIL");
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect((screen.getByLabelText("log.txt")).textContent).toContain("TAIL");
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("tautan relatif di Markdown tidak memindahkan jendela", async () => {
    files.read.mockResolvedValue(content("[log](data/harvest.csv)"));
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    const link = await screen.findByRole("link", { name: "log" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("tanpa jembatan desktop: keterangan, tanpa galat", () => {
    delete window.works;
    render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    expect(screen.getByText("Open Works on this computer to see this file.")).toBeTruthy();
  });
});

describe("FileTab: berkas terhapus (34.18c)", () => {
  it("nama tab dicoret selama berkasnya hilang, lalu pulih saat ada lagi", async () => {
    const file = tab("D:\\Garden\\gone.md");
    files.read.mockResolvedValue(refused("not_found"));
    render(
      <>
        <WorkspaceTabPill tab={file} active onActivate={() => {}} />
        <FileTab tab={file} />
      </>,
    );
    const name = () => screen.getByRole("tab").querySelector("span.truncate")!;
    await waitFor(() => expect(name().className).toContain("line-through"));
    expect(screen.getByRole("tab").textContent).toContain("(deleted)");
    files.read.mockResolvedValue(content("# Back"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(name().className).not.toContain("line-through"));
  });
});

describe("FileTab: loncat ke baris (34.18c)", () => {
  const scrolled: (string | null)[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    resetWorkspaceStore(createDefaultWorkspaceLayout());
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.getAttribute("data-line"));
    };
  });
  const open = (line?: number) => {
    openFileInTab("D:\\Garden\\README.md", { line, preview: true });
    return getActiveTab(getWorkspaceLayout())!;
  };
  const highlighted = () => [...document.querySelectorAll('[data-line-highlight="true"]')].map((el) => el.getAttribute("data-line"));

  it("Markdown dengan nomor baris membuka Source, menggulir sekali, dan menyorot; permintaan baru menggulir lagi", async () => {
    files.read.mockResolvedValue(content("# Judul\n\ndua\ntiga\nempat"));
    render(<FileTab tab={open(3)} />);
    await waitFor(() => expect(highlighted()).toEqual(["3"]));
    expect(screen.getByRole("combobox", { name: "View" }).textContent).toContain("Source");
    expect(scrolled).toEqual(["3"]);
    fireEvent.click(screen.getByRole("button", { name: "Reload from disk" }));
    expect(await screen.findByText("Reloaded")).toBeTruthy();
    expect(scrolled).toEqual(["3"]);
    act(() => void open(5));
    await waitFor(() => expect(highlighted()).toEqual(["5"]));
    expect(scrolled).toEqual(["3", "5"]);
  });

  it("baris di luar potongan 'Show more' tetap tercapai", async () => {
    const long = `${"x".repeat(PAGE_CHARS)}\ny\nsasaran`;
    files.read.mockResolvedValue(content(long, "D:\\Garden\\README.md"));
    render(<FileTab tab={open(3)} />);
    await waitFor(() => expect(highlighted()).toEqual(["3"]));
    expect(scrolled).toEqual(["3"]);
  });
});

describe("FileTab: tampilan Changes (34.18c)", () => {
  const PATH = "D:\\Garden\\plan.ts";
  // Diff backend berarah "sekarang -> lama": baris `-` adalah tambahan agen.
  const DIFF = "--- a/plan.ts\n+++ b/plan.ts\n@@ -1 +1 @@\n-const beds = 4;\n+const beds = 2;\n";
  const turns = (status = "changed") => [{ id: "turn-1", created_at: "2026-12-24T01:00:00Z", tools: ["edit_file"], files: [{ id: 9, path: "d:/garden/plan.ts", existed: true, tool: "edit_file", size: 20, status }] }];
  const serve = (list: unknown[]) =>
    apiJson.mockImplementation(async (url: string) =>
      url.startsWith("/api/checkpoints?") ? { turns: list } : url === "/api/checkpoints/9/diff" ? { diff: DIFF, binary: false, truncated: false } : { work_folder: "D:\\Garden" },
    );
  const view = () => screen.queryByRole("combobox", { name: "View" });
  const changesTab = () => {
    resetWorkspaceStore();
    openFileInTab(PATH, { preview: true, changes: true, conversationId: "c1" });
    return getActiveTab(getWorkspaceLayout())!;
  };

  it("pilihan Changes muncul hanya bila agen mengubah berkas itu", async () => {
    files.read.mockResolvedValue(content("const beds = 4;", PATH));
    serve(turns());
    render(<FileTab tab={tab(PATH, { conversationId: "c1" })} />);
    await waitFor(() => expect(view()?.textContent).toContain("Source"));
    fireEvent.click(view()!);
    fireEvent.click(await screen.findByRole("option", { name: "Changes by the agent" }));
    expect(await screen.findByText("const beds = 2;", { exact: false })).toBeTruthy();
    expect(apiJson).toHaveBeenCalledWith("/api/checkpoints/9/diff");
  });

  it.each([["tanpa checkpoint", []], ["isi sudah sama dengan sebelumnya", turns("unchanged")]])("%s: tidak ada pilihan Changes", async (_, list) => {
    files.read.mockResolvedValue(content("const beds = 4;", PATH));
    serve(list);
    render(<FileTab tab={changesTab()} />);
    expect((await screen.findByLabelText("plan.ts")).textContent).toContain("const beds = 4;");
    expect(view()).toBeNull();
  });

  it("dibuka dengan changes: langsung menampilkan diff, arah tambah dan hapus dari sudut agen", async () => {
    files.read.mockResolvedValue(content("const beds = 4;", PATH));
    serve(turns());
    render(<FileTab tab={changesTab()} />);
    await waitFor(() => expect(view()?.textContent).toContain("Changes by the agent"));
    const diffView = await screen.findByRole("group", { name: "Changes by the agent" });
    expect(diffView.textContent).toMatch(/\+\s*const beds = 4;/);
    expect(diffView.textContent).toMatch(/\u2212\s*const beds = 2;/);
  });

  it("berkas terhapus tetap memperlihatkan perubahan; berkas yang ditolak tidak", async () => {
    serve(turns());
    files.read.mockResolvedValue(refused("not_found"));
    const first = render(<FileTab tab={changesTab()} />);
    expect(await screen.findByText(/const beds = 2;/)).toBeTruthy();
    first.unmount();
    for (const code of ["denied", "forbidden"] as const) {
      remembered.clear();
      files.read.mockResolvedValue(refused(code));
      const shown = render(<FileTab tab={changesTab()} />);
      await waitFor(() => expect(screen.queryByText("Loading file…")).toBeNull());
      expect(screen.queryByText(/const beds/)).toBeNull();
      expect(view()).toBeNull();
      shown.unmount();
    }
  });
});
