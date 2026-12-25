/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopFiles } from "@/lib/api";
import type { WorkspaceTab } from "@/lib/workspace";
import { FileTab } from "./file-tab";
import { PAGE_CHARS, remembered } from "./remembered";

const apiJson = vi.hoisted(() => vi.fn());
const openFileInTab = vi.hoisted(() => vi.fn());
// Penampil asli tidak jalan di jsdom: dibuat gagal supaya tabel cadangan yang diuji.
vi.mock("@silurus/ooxml/xlsx", () => ({ XlsxSheetViewer: class { constructor() { throw new Error("no canvas"); } } }));
vi.mock("@/lib/file-preview", async (original) => ({ ...(await original<typeof import("@/lib/file-preview")>()), openFileInTab }));
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), apiJson }));

let files: { [K in keyof DesktopFiles]: ReturnType<typeof vi.fn> };
const highlights = new Map<string, Set<Range>>();

const content = (text: string, path = "D:\\Garden\\README.md") => ({ ok: true as const, path, size: text.length, mtimeMs: 1, binary: false, content: text });
const tab = (filePath: string): WorkspaceTab => ({ id: `t-${filePath}`, kind: "file-preview", title: filePath, isPinned: false, color: null, status: "idle", filePath });

beforeEach(() => {
  remembered.clear();
  localStorage.clear();
  highlights.clear();
  vi.stubGlobal("Highlight", Set);
  // Blok kode di Preview memakainya; jsdom tidak punya.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("CSS", { highlights });
  files = {
    read: vi.fn(),
    watch: vi.fn().mockResolvedValue({ ok: true, id: 7 }),
    unwatch: vi.fn().mockResolvedValue(undefined),
    pick: vi.fn(),
    revoke: vi.fn(),
    onChanged: vi.fn(() => () => undefined),
  };
  window.works = { desktop: { files, openFile: vi.fn(), openFolder: vi.fn() } as never };
  apiJson.mockResolvedValue({ work_folder: "D:\\Garden" });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  delete window.works;
});

async function open(text: string, path = "D:\\Garden\\README.md") {
  files.read.mockResolvedValue(content(text, path));
  const view = render(<FileTab tab={tab(path)} />);
  await waitFor(() => expect(screen.queryByText("Loading file…")).toBeNull());
  return view;
}

const ctrlF = (target: Element) => fireEvent.keyDown(target, { key: "f", ctrlKey: true });
const input = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Find in file" });
const search = (query: string) => fireEvent.change(input(), { target: { value: query } });
const count = () => screen.getByRole("search").querySelector("[aria-live]")!.textContent;
const marked = (name: string) => [...(highlights.get(name) ?? [])].map((range) => range.toString());

describe("Cari di berkas (34.18d)", () => {
  it("Ctrl+F di tab membuka, Enter dan Shift+Enter berpindah, Esc menutup", async () => {
    await open("# Plan\n\nFour beds. Two Beds more.");
    ctrlF(screen.getByRole("heading", { name: "Plan" }));
    search("beds");
    await waitFor(() => expect(count()).toBe("1 of 2"));
    expect(marked("file-find")).toEqual(["beds", "Beds"]);
    expect(marked("file-find-active")).toEqual(["beds"]);
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(count()).toBe("2 of 2");
    expect(marked("file-find-active")).toEqual(["Beds"]);
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(count()).toBe("1 of 2");
    fireEvent.keyDown(input(), { key: "Enter", shiftKey: true });
    expect(count()).toBe("2 of 2");
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(screen.queryByRole("search")).toBeNull();
    expect(marked("file-find")).toEqual([]);
    expect(marked("file-find-active")).toEqual([]);
  });

  it("Source: nomor baris dan sambungan antarbaris tidak ikut dihitung", async () => {
    await open("alpha\nbeta 1\nalpha", "D:\\Garden\\notes.txt");
    ctrlF(screen.getByLabelText("notes.txt"));
    search("1");
    await waitFor(() => expect(count()).toBe("1 of 1"));
    search("alphabeta");
    expect(count()).toBe("No results");
    search("alpha");
    expect(count()).toBe("1 of 2");
  });

  it("Table: hanya isi tabel, bukan ringkasan di bawahnya", async () => {
    await open("crop,kg\nLettuce,2\nrows,3", "D:\\Garden\\harvest.csv");
    // Ctrl+F menampilkan tabel teks: isi kanvas tidak bisa dicari.
    ctrlF(screen.getByRole("button", { name: /^Copy path/ }));
    search("rows");
    await waitFor(() => expect(count()).toBe("1 of 1"));
  });

  it("menu titik tiga punya Find in file dan fokus pindah ke kotaknya", async () => {
    await open("# Plan");
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Find in file" }));
    await waitFor(() => expect(document.activeElement).toBe(input()));
  });

  it("Ctrl+F di luar tab tidak membuka apa pun; berkas biner tidak punya cari", async () => {
    await open("# Plan");
    ctrlF(document.body);
    expect(screen.queryByRole("search")).toBeNull();
    cleanup();
    remembered.clear();
    files.read.mockResolvedValue({ ok: true, path: "D:\\Garden\\a.bin", size: 4, mtimeMs: 1, binary: true, content: null });
    render(<FileTab tab={tab("D:\\Garden\\a.bin")} />);
    ctrlF(await screen.findByText("This file can’t be shown here"));
    expect(screen.queryByRole("search")).toBeNull();
  });

  it("berkas besar: hasil dibatasi 1000 dan Show more ikut terhitung", async () => {
    await open(`${`${"x".repeat(999)}\n`.repeat(PAGE_CHARS / 1000)}needle`, "D:\\Garden\\big.log");
    ctrlF(screen.getByLabelText("big.log"));
    search("needle");
    expect(count()).toBe("No results");
    fireEvent.click(screen.getByText("Show more"));
    await waitFor(() => expect(count()).toBe("1 of 1"));
    search("x");
    expect(count()).toBe("1 of 1000+");
    expect(highlights.get("file-find")!.size).toBe(1000);
  }, 60_000);
});

describe("Outline (34.18d)", () => {
  const DOC = "# Plan\n\ntext\n\n## Beds\n\n```md\n# not a heading\n```\n\n### Soil";
  const outline = () => screen.queryByRole("navigation", { name: "Outline" });

  it("daftar judul; klik menuju judul; Close menutup", async () => {
    await open(DOC);
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    fireEvent.click(screen.getByRole("button", { name: "Outline" }));
    const items = [...outline()!.querySelectorAll("li button")];
    expect(items.map((item) => item.textContent)).toEqual(["Plan", "Beds", "Soil"]);
    fireEvent.click(items[1]);
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole("heading", { name: "Beds" }));
    fireEvent.click(screen.getByRole("button", { name: "Close outline" }));
    expect(outline()).toBeNull();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("hanya di Preview Markdown", async () => {
    await open(DOC);
    fireEvent.click(screen.getByRole("button", { name: "Outline" }));
    fireEvent.click(screen.getByRole("combobox", { name: "View" }));
    fireEvent.click(await screen.findByRole("option", { name: "Source" }));
    expect(outline()).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Outline is available in Preview" }).disabled).toBe(true);
    cleanup();
    remembered.clear();
    await open("x", "D:\\Garden\\notes.txt");
    expect(screen.queryByRole("button", { name: /Outline/ })).toBeNull();
  });
});

describe("Tautan dan gambar relatif (34.18d)", () => {
  const png = (path: string) => ({ ok: true as const, path, size: 3, mtimeMs: 1, binary: true, content: null, media: "png" as const, bytes: new Uint8Array([1, 2, 3]) });

  it("tautan relatif (termasuk `..`) membuka tab sementara; UNC dan skema lain jadi teks", async () => {
    await open("[soil](notes/soil.md) [line](a.ts:5) [up](../up.md) [unc](//srv/share/a.md) [drive](file:///C:/a.md) [js](javascript:alert(1)) [web](https://example.com/x)", "D:\\Garden\\README.md");
    fireEvent.click(screen.getByRole("button", { name: "soil" }));
    expect(openFileInTab).toHaveBeenCalledWith("D:\\Garden\\notes\\soil.md", { line: undefined, preview: true });
    fireEvent.click(screen.getByRole("button", { name: "line" }));
    expect(openFileInTab).toHaveBeenLastCalledWith("D:\\Garden\\a.ts", { line: 5, preview: true });
    fireEvent.click(screen.getByRole("button", { name: "up" }));
    expect(openFileInTab).toHaveBeenLastCalledWith("D:\\up.md", { line: undefined, preview: true });
    for (const name of ["unc", "drive", "js"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
      expect(screen.getByText(name).closest("a")).toBeNull();
    }
    expect(screen.getByRole("link", { name: /web/ }).getAttribute("href")).toBe("https://example.com/x");
  });

  it("gambar relatif dibaca lewat file:read; internet dan luar folder tidak pernah dimuat", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:bed");
    URL.revokeObjectURL = vi.fn();
    files.read.mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith("README.md")
          ? content("![Bed](img/bed.png) ![Up](../up.png) ![Net](https://example.com/a.png) ![Disk](file:///C:/a.png) ![Unc](//srv/a.png) ![Link](junction/out.png) ![Plan](plan.svg)")
          : path.endsWith("out.png")
            ? png("D:\\Other\\out.png")
            : path.endsWith(".svg")
              ? { ...png(path), binary: false, media: undefined, bytes: undefined, content: "<svg xmlns='http://www.w3.org/2000/svg'/>" }
              : png(path),
      ),
    );
    const view = render(<FileTab tab={tab("D:\\Garden\\README.md")} />);
    expect((await screen.findByRole("img", { name: "Bed" })).getAttribute("src")).toBe("blob:bed");
    await waitFor(() => expect(screen.getByText("[Image not shown: Link]")).toBeTruthy());
    expect([...view.container.querySelectorAll("img[src]")].map((image) => image.getAttribute("src")).filter((src) => !src!.startsWith("blob:"))).not.toContain("https://example.com/a.png");
    expect(view.container.querySelectorAll('img[src^="blob:"]')).toHaveLength(2);
    expect(view.container.querySelector('img[src^="http"][alt], img[src^="file:"]')).toBeNull();
    expect(files.read.mock.calls.map(([path]) => path).filter((path) => !path.endsWith("README.md")).sort()).toEqual(["D:\\Garden\\img\\bed.png", "D:\\Garden\\junction\\out.png", "D:\\Garden\\plan.svg"]);
    for (const alt of ["Up", "Net", "Disk", "Unc"]) expect(screen.getByText(`[Image not shown: ${alt}]`)).toBeTruthy();
  });
});

describe("Front matter, Word wrap, dan Ctrl+Shift+V (34.18d)", () => {
  const menuToggle = async (name: string) => {
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name }));
  };
  const lineSpace = (view: HTMLElement) => view.querySelector<HTMLElement>("[data-line] > span:last-child")!.style.whiteSpace;
  const toggleView = (target: Element) => fireEvent.keyDown(target, { key: "V", ctrlKey: true, shiftKey: true });

  it("Word wrap mati secara bawaan, menyala dari menu, dan diingat", async () => {
    const first = await open("const a = 1;", "D:\\Garden\\a.ts");
    expect(lineSpace(first.container)).toBe("pre");
    expect(screen.queryByRole("menuitemcheckbox", { name: "Front matter" })).toBeNull();
    await menuToggle("Word wrap");
    expect(lineSpace(first.container)).toBe("pre-wrap");
    cleanup();
    remembered.clear();
    const again = await open("const a = 1;", "D:\\Garden\\b.ts");
    expect(lineSpace(again.container)).toBe("pre-wrap");
  });

  it("front matter disembunyikan di Preview sampai dinyalakan dari menu", async () => {
    const view = await open("---\ntitle: Plan\ntags: a\n---\n\n# Body");
    expect(screen.getByRole("heading", { name: "Body" })).toBeTruthy();
    expect(view.container.textContent).not.toContain("title: Plan");
    await menuToggle("Front matter");
    expect(view.container.querySelector("[data-front-matter]")!.textContent).toBe("title: Plan\ntags: a");
  });

  it("garis pemisah di awal dokumen bukan front matter", async () => {
    await open("---\n\nKeep me\n\n---\n\nAfter");
    expect(screen.getByText("Keep me")).toBeTruthy();
  });

  it("Ctrl+Shift+V mengganti Preview dan Source untuk Markdown", async () => {
    const view = await open("# Body");
    const source = () => view.container.querySelector("[data-code-view]");
    toggleView(screen.getByRole("heading", { name: "Body" }));
    expect(source()).not.toBeNull();
    toggleView(source()!);
    expect(source()).toBeNull();
    ctrlF(screen.getByRole("heading", { name: "Body" }));
    toggleView(input());
    expect(source()).toBeNull();
  });
});
