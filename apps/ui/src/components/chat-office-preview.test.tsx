// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as officePreview from "@/lib/office-preview";
import { ChatOfficePreview } from "./chat-office-preview";

// Penampil asli tidak jalan di jsdom: dibuat gagal supaya tampilan sederhana (cadangan) yang diuji.
vi.mock("@silurus/ooxml/docx", () => ({ DocxScrollViewer: class { constructor() { throw new Error("no canvas"); } } }));
vi.mock("@silurus/ooxml/pptx", () => ({ PptxPresentation: { load: () => Promise.reject(new Error("no canvas")) } }));
vi.mock("@silurus/ooxml/xlsx", () => ({ XlsxSheetViewer: class { constructor() { throw new Error("no canvas"); } } }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sheets = [
  { name: "Orders", rows: [["City", "Orders"], ["Jakarta", "1,200"], ["Bandung", "340"]] },
  { name: "Returns", rows: [["City", "Returns"], ["Jakarta", "12"]] },
];

function show(preview: officePreview.OfficePreview, kind: "xlsx" | "csv" | "docx" | "pptx" = "xlsx") {
  vi.spyOn(officePreview, "parseOfficePreview").mockResolvedValue(preview);
  return render(
    <ChatOfficePreview blob={new Blob(["x"])} kind={kind} name="f" downloadAction={null} />,
  );
}

describe("ChatOfficePreview", () => {
  it("switches sheets with the keyboard and right-aligns numeric columns", async () => {
    show({ kind: "xlsx", sheets });
    const orders = await screen.findByRole("tab", { name: "Orders" });
    expect(screen.getByRole("columnheader", { name: "Orders" }).className).toContain("text-right");
    expect(screen.getByRole("columnheader", { name: "City" }).className).not.toContain("text-right");
    orders.focus();
    fireEvent.keyDown(orders, { key: "ArrowRight" });
    await waitFor(() => expect((screen.getByRole("tab", { name: "Returns" }) as HTMLElement).getAttribute("aria-selected")).toBe("true"));
    expect(screen.getByRole("columnheader", { name: "Returns" })).toBeTruthy();
  });

  it("keeps a sheet switch made as soon as the tabs appear", async () => {
    // Menekan tombol dari MutationObserver = sebelum efek pasif mount sempat jalan.
    const pressed = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        const tab = screen.queryByRole("tab", { name: "Orders" });
        if (!tab) return;
        observer.disconnect();
        fireEvent.keyDown(tab, { key: "ArrowRight" });
        resolve();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    show({ kind: "xlsx", sheets });
    await pressed;
    await new Promise((resolve) => setTimeout(resolve, 0));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Returns" }).getAttribute("aria-selected")).toBe("true"), { timeout: 1000 });
  });

  it("shows the truncation footer", async () => {
    const rows = [["A"], ...Array.from({ length: 600 }, (_, i) => [String(i)])];
    show({ kind: "csv", sheets: [{ name: "s", rows }] }, "csv");
    expect(await screen.findByText("Showing 500 of 601 rows")).toBeTruthy();
  });

  it("still renders docx and pptx", async () => {
    show({ kind: "docx", html: "<p>Hello</p>" }, "docx");
    expect(await screen.findByTitle("f")).toBeTruthy();
    cleanup();
    show({ kind: "pptx", slides: [["Intro"]], truncated: false }, "pptx");
    expect(await screen.findByText("Intro")).toBeTruthy();
  });
});
