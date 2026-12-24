/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatOfficePreview } from "@/components/chat-office-preview";

vi.mock("@/lib/office-preview", async (original) => ({
  ...(await original<typeof import("@/lib/office-preview")>()),
  parseOfficePreview: vi.fn().mockResolvedValue({ kind: "docx", html: "<p>Bed plan</p>" }),
}));

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
});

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
});
