/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatOfficePreview } from "@/components/chat-office-preview";
import { PreviewThemeContext } from "@/lib/use-code-theme";

vi.mock("@/lib/office-preview", async (original) => ({
  ...(await original<typeof import("@/lib/office-preview")>()),
  parseOfficePreview: vi.fn().mockResolvedValue({
    kind: "docx",
    html: '<p>Bed plan <a id="top" href="https://example.com/a?b=1&amp;c=2">web</a> <a href="http://example.com">http</a> <a href="app://works/x">app</a> <a href="#top">anchor</a></p><p>Type href="guide.html" here</p>',
  }),
}));

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
});

// Penampil asli tidak jalan di jsdom: dibuat gagal supaya tampilan sederhana (cadangan) yang diuji.
vi.mock("@silurus/ooxml/docx", () => ({ DocxScrollViewer: class { constructor() { throw new Error("no canvas"); } } }));

describe("ChatOfficePreview: tema dokumen Word", () => {
  it("color-scheme iframe mengikuti tema aplikasi, supaya bilah gulirnya tidak putih di tema gelap", async () => {
    document.documentElement.dataset.theme = "dark";
    render(<ChatOfficePreview blob={new Blob()} kind="docx" name="plan.docx" downloadAction={null} />);
    const frame = await screen.findByTitle("plan.docx");
    expect(frame.getAttribute("srcdoc")).toContain("color-scheme:dark");
    // color-scheme saja tidak menggelapkan bilah gulir iframe di Electron; jalurnya harus digaya.
    expect(frame.getAttribute("srcdoc")).toContain("::-webkit-scrollbar-track{background:transparent}");
    document.documentElement.dataset.theme = "tasku-light";
    await waitFor(() => expect(frame.getAttribute("srcdoc")).toContain("color-scheme:light"));
  });

  it("tema wadah tab berkas menang atas tema aplikasi (34.18e)", async () => {
    document.documentElement.dataset.theme = "dark";
    const preview = <ChatOfficePreview blob={new Blob()} kind="docx" name="plan.docx" downloadAction={null} />;
    render(<PreviewThemeContext.Provider value="light">{preview}</PreviewThemeContext.Provider>);
    expect((await screen.findByTitle("plan.docx")).getAttribute("srcdoc")).toContain("color-scheme:light");
    expect(document.body.querySelector(":scope > [data-theme]")).toBeNull();
  });
});

describe("ChatOfficePreview: tautan Word", () => {
  it("href semua tautan dibuang (klik tidak mengosongkan pratinjau), teks dokumen utuh", async () => {
    render(<ChatOfficePreview blob={new Blob()} kind="docx" name="plan.docx" downloadAction={null} />);
    const frame = await screen.findByTitle("plan.docx");
    const doc = new DOMParser().parseFromString(frame.getAttribute("srcdoc") ?? "", "text/html");
    expect(doc.querySelectorAll("a")).toHaveLength(4);
    expect(doc.querySelectorAll("a[href]")).toHaveLength(0);
    expect(doc.body.textContent).toContain('Type href="guide.html" here');
    expect(doc.body.textContent).toContain("web http app anchor");
  });
});
