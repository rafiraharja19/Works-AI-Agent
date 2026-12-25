/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as officePreview from "@/lib/office-preview";
import { ChatOfficePreview } from "./chat-office-preview";

const pptx = vi.hoisted(() => ({
  load: vi.fn(),
  renderSlide: vi.fn().mockResolvedValue(undefined),
  destroyDeck: vi.fn(),
  destroy: vi.fn(),
  scrollToSlide: vi.fn(),
  options: {} as Record<string, unknown> & { onVisibleSlideChange?: (top: number) => void },
}));
vi.mock("@silurus/ooxml/pptx", () => ({
  PptxPresentation: { load: pptx.load },
  PptxScrollViewer: {
    fromPresentation: (_host: HTMLElement, _deck: unknown, options: Record<string, unknown>) => {
      pptx.options = options;
      return { scrollToSlide: pptx.scrollToSlide, destroy: pptx.destroy, partFailures: [], getScale: () => 1, zoomIn() {}, zoomOut() {} };
    },
  },
}));
const xlsx = vi.hoisted(() => ({
  options: {} as Record<string, unknown>,
  load: vi.fn(),
  goToSheet: vi.fn(),
  zoomIn: vi.fn(),
  destroy: vi.fn(),
  partFailures: [] as unknown[],
  scale: 1,
}));
vi.mock("@silurus/ooxml/xlsx", () => ({
  XlsxSheetViewer: class {
    constructor(_canvas: HTMLCanvasElement, options: Record<string, unknown>) {
      xlsx.options = options;
    }
    load = xlsx.load;
    goToSheet = xlsx.goToSheet;
    destroy = xlsx.destroy;
    sheetNames = ["Sales", "Notes"];
    get partFailures() { return xlsx.partFailures; }
    getScale() { return xlsx.scale; }
    zoomIn() { xlsx.zoomIn(); xlsx.scale = 1.1; }
    zoomOut() {}
  },
}));
vi.mock("@silurus/ooxml/chart-ex", () => ({ chartEx: {} }));

const docx = vi.hoisted(() => ({
  options: {} as Record<string, unknown> & { onVisiblePageChange?: (top: number, total: number) => void },
  load: vi.fn(),
  destroy: vi.fn(),
  pages: 3,
  complete: true,
}));
vi.mock("@silurus/ooxml/docx", () => ({
  DocxScrollViewer: class {
    constructor(_host: HTMLElement, options: Record<string, unknown>) {
      docx.options = options;
    }
    load = docx.load;
    destroy = docx.destroy;
    get layoutComplete() { return docx.complete; }
    partFailures = [];
    get pageCount() { return docx.pages; }
    getScale() { return 1; }
    zoomIn() {}
    zoomOut() {}
  },
}));

beforeEach(() => {
  xlsx.load.mockReset().mockResolvedValue(undefined);
  xlsx.goToSheet.mockReset().mockResolvedValue(undefined);
  xlsx.partFailures = [];
  docx.complete = true;
  xlsx.scale = 1;
  docx.load.mockReset().mockResolvedValue(undefined);
  docx.destroy.mockReset();
  docx.pages = 3;
  pptx.load.mockReset().mockResolvedValue({ slideCount: 3, slideWidth: 960, slideHeight: 540, renderSlide: pptx.renderSlide, destroy: pptx.destroyDeck });
  // jsdom tanpa IntersectionObserver: semua gambar kecil dianggap terlihat.
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private seen: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { this.seen([{ isIntersecting: true }]); }
    disconnect() {}
  });
  vi.spyOn(officePreview, "parseOfficePreview").mockResolvedValue({ kind: "xlsx", sheets: [{ name: "Old", rows: [["A"], ["1"]] }] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const view = (blob = new Blob(["x"]), props: Partial<Parameters<typeof ChatOfficePreview>[0]> = {}) =>
  render(<ChatOfficePreview blob={blob} kind="xlsx" name="f.xlsx" downloadAction={null} {...props} />);
const ready = () => waitFor(() => expect(screen.queryByRole("status")).toBeNull());

describe("tampilan asli Excel dan CSV", () => {
  it("tab lembar dan zoom ada di bilah bawah", async () => {
    const onSheetChange = vi.fn();
    view(undefined, { onSheetChange });
    fireEvent.click(await screen.findByRole("tab", { name: "Notes" }));
    expect(xlsx.goToSheet).toHaveBeenCalledWith(1);
    expect(xlsx.options).toMatchObject({ comments: true, enableHyperlinks: false });
    expect(screen.getByText("100%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("110%")).toBeTruthy();
  });

  it("membuka lembar yang diingat dan melepas penampil saat ditutup", async () => {
    const { unmount } = view(undefined, { initialSheet: 1 });
    await ready();
    expect(xlsx.goToSheet).toHaveBeenCalledWith(1);
    unmount();
    expect(xlsx.destroy).toHaveBeenCalled();
  });

  it("CSV: pemisah dideteksi aplikasi dan disebut di bilah bawah", async () => {
    view(new Blob(["a;b\n1,5;2"]), { kind: "csv", name: "f.csv" });
    expect(await screen.findByText("CSV · semicolon · UTF-8")).toBeTruthy();
    expect(xlsx.load).toHaveBeenCalledWith(expect.any(ArrayBuffer), { format: "delimited-text", delimiter: ";" });
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it.each([
    ["load gagal", () => xlsx.load.mockRejectedValue(new Error("rusak"))],
    ["bagian gagal", () => { xlsx.partFailures = [{ kind: "sheet" }]; }],
  ])("%s: tampilan lama dengan keterangan dan tombol buka", async (_name, arrange) => {
    arrange();
    const onOpenApp = vi.fn();
    view(undefined, { onOpenApp });
    expect(await screen.findByText("Works couldn't draw this document as it looks in Excel. This is a simple view.")).toBeTruthy();
    expect(await screen.findByRole("columnheader", { name: "A" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open in Excel" }));
    expect(onOpenApp).toHaveBeenCalled();
    expect(xlsx.destroy).toHaveBeenCalled();
  });

  it("tampilan lama tidak memparse berkas yang terlalu besar", async () => {
    xlsx.load.mockRejectedValue(new Error("batas"));
    const big = new Blob([zipSync({ "xl/sharedStrings.xml": new Uint8Array(6 * 1024 * 1024 + 1), a: strToU8("a") }) as Uint8Array<ArrayBuffer>]);
    view(big, { onOpenApp: vi.fn() });
    expect(await screen.findByText("This file is too big for the simple view. Open it in Excel to see it.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open in Excel" })).toBeTruthy();
    expect(officePreview.parseOfficePreview).not.toHaveBeenCalled();
  });

  it("berkas rusak di kedua tampilan: galat saja, tanpa keterangan tampilan sederhana", async () => {
    xlsx.load.mockRejectedValue(new Error("rusak"));
    vi.mocked(officePreview.parseOfficePreview).mockRejectedValue(new Error("rusak"));
    view(undefined, { errorText: "Broken." });
    expect(await screen.findByText("Broken.")).toBeTruthy();
    expect(screen.queryByText(/simple view/)).toBeNull();
  });

  it("CSV gagal digambar: tabel lama dari pemanggil", async () => {
    xlsx.load.mockRejectedValue(new Error("rusak"));
    view(new Blob(["a\n1"]), { kind: "csv", fallback: <p>old table</p> });
    expect(await screen.findByText("old table")).toBeTruthy();
    expect(screen.getByText(/as it looks in Excel/)).toBeTruthy();
  });
});

const word = (props: Partial<Parameters<typeof ChatOfficePreview>[0]> = {}) => view(undefined, { kind: "docx", name: "f.docx", ...props });

describe("tampilan asli Word", () => {
  it("jumlah halaman di bilah bawah, digambar di worker", async () => {
    word();
    expect(await screen.findByText("3 pages")).toBeTruthy();
    expect(docx.options).toMatchObject({ mode: "worker", progressiveLayout: true, showTrackedChanges: true, comments: true, enableHyperlinks: false });
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeTruthy();
  });

  it("lebih dari 200 halaman: penampil dilepas, hanya tombol buka", async () => {
    const onOpenApp = vi.fn();
    word({ onOpenApp });
    await screen.findByText("3 pages");
    act(() => docx.options.onVisiblePageChange!(0, 201));
    expect(await screen.findByText("This document has more than 200 pages. Open it in Word to read it.")).toBeTruthy();
    await waitFor(() => expect(docx.destroy).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Open in Word" }));
    expect(onOpenApp).toHaveBeenCalled();
    expect(officePreview.parseOfficePreview).not.toHaveBeenCalled();
  });

  it("tata letak belum lengkap: angka bertanda +, angka pasti sesudah selesai", async () => {
    docx.pages = 63;
    docx.complete = false;
    word();
    expect(await screen.findByText("63+ pages")).toBeTruthy();
    docx.pages = 70;
    act(() => (docx.options.onLayoutComplete as () => void)());
    expect(screen.getByText("70 pages")).toBeTruthy();
  });

  const docxZip = (pages: string, xmlBytes: number) =>
    new Blob([
      zipSync({
        "word/document.xml": new Uint8Array(xmlBytes),
        ...(pages ? { "docProps/app.xml": strToU8(`<Properties><Pages>${pages}</Pages></Properties>`) } : {}),
      }) as Uint8Array<ArrayBuffer>,
    ]);

  it.each([
    ["<Pages> lebih dari 200", "201", 10, "This document has more than 200 pages. Open it in Word to read it."],
    // Contoh 474 halaman menulis <Pages>1</Pages>: ukuran XML yang menahannya.
    ["XML terlalu besar", "1", 1.5 * 1024 * 1024 + 1, "This document is too long to show here. Open it in Word to read it."],
  ])("%s: pesan dan tombol buka tanpa memuat", async (_name, pages, size, message) => {
    view(docxZip(pages, size), { kind: "docx", name: "f.docx", onOpenApp: vi.fn() });
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open in Word" })).toBeTruthy();
    expect(docx.load).not.toHaveBeenCalled();
  });

  it.each([["tanpa <Pages>", ""], ["<Pages> rusak", "abc"]])("%s: berkas biasa tetap dibuka", async (_name, pages) => {
    view(docxZip(pages, 500_000), { kind: "docx", name: "f.docx" });
    expect(await screen.findByText("3 pages")).toBeTruthy();
  });

  it("gagal digambar: tampilan lama dengan keterangan Word", async () => {
    docx.load.mockRejectedValue(new Error("rusak"));
    vi.mocked(officePreview.parseOfficePreview).mockResolvedValue({ kind: "docx", html: "<p>Old</p>" });
    word();
    expect(await screen.findByTitle("f.docx")).toBeTruthy();
    expect(screen.getByText(/as it looks in Word/)).toBeTruthy();
  });
});

describe("tampilan asli PowerPoint", () => {
  const show = () => view(undefined, { kind: "pptx", name: "f.pptx" });

  it("maju, mundur, gambar kecil, dan Slide N of M", async () => {
    show();
    expect(await screen.findByText("Slide 1 of 3")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous slide" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next slide" }));
    expect(pptx.scrollToSlide).toHaveBeenCalledWith(1);
    expect(screen.getByText("Slide 2 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Slide 3" }));
    expect(pptx.scrollToSlide).toHaveBeenCalledWith(2);
    expect((screen.getByRole("button", { name: "Next slide" }) as HTMLButtonElement).disabled).toBe(true);
    // Slide terakhir tidak bisa digulir sampai atas: laporan "teratas" tidak menimpa pilihan.
    act(() => pptx.options.onVisibleSlideChange!(1));
    expect(screen.getByText("Slide 3 of 3")).toBeTruthy();
    // Sesudah pengguna menggulir sendiri, penunjuk mengikuti gulir lagi.
    fireEvent.wheel(screen.getByTestId("office-stage"));
    act(() => pptx.options.onVisibleSlideChange!(0));
    expect(screen.getByText("Slide 1 of 3")).toBeTruthy();
    expect(pptx.renderSlide).toHaveBeenCalledTimes(3);
  });

  it("melepas penampil dan presentasi saat ditutup", async () => {
    const { unmount } = show();
    await screen.findByText("Slide 1 of 3");
    unmount();
    expect(pptx.destroy).toHaveBeenCalled();
    expect(pptx.destroyDeck).toHaveBeenCalled();
  });

  it("gagal digambar: tampilan lama dengan keterangan PowerPoint", async () => {
    pptx.load.mockRejectedValue(new Error("rusak"));
    vi.mocked(officePreview.parseOfficePreview).mockResolvedValue({ kind: "pptx", slides: [["Old slide"]], truncated: false });
    show();
    expect(await screen.findByText("Old slide")).toBeTruthy();
    expect(screen.getByText(/as it looks in PowerPoint/)).toBeTruthy();
  });
});
