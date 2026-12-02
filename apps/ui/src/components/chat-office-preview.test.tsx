// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as officePreview from "@/lib/office-preview";
import { ChatOfficePreview } from "./chat-office-preview";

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
    const orders = await screen.findByRole("radio", { name: "Orders" });
    expect(screen.getByRole("columnheader", { name: "Orders" }).className).toContain("text-right");
    expect(screen.getByRole("columnheader", { name: "City" }).className).not.toContain("text-right");
    orders.focus();
    fireEvent.keyDown(orders, { key: "ArrowRight" });
    await waitFor(() => expect((screen.getByRole("radio", { name: "Returns" }) as HTMLInputElement).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("columnheader", { name: "Returns" })).toBeTruthy();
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
