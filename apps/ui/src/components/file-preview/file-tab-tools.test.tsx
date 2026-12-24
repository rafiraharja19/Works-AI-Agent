/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopFiles } from "@/lib/api";
import type { WorkspaceTab } from "@/lib/workspace";
import { FileTab } from "./file-tab";
import { PAGE_CHARS, remembered } from "./remembered";

const apiJson = vi.hoisted(() => vi.fn());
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
    ctrlF(screen.getByRole("columnheader", { name: "crop" }));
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
