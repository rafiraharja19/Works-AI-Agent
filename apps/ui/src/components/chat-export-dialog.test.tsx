// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderWithApp } from "@/test/render";

vi.mock("@/lib/conversations", () => ({
  listMessages: vi.fn().mockResolvedValue([
    { id: "u1", role: "user", content: "satu", created_at: "2026-11-16T10:00:00Z" },
    { id: "b1", role: "bot", content: "dua", created_at: "2026-11-16T10:00:05Z" },
  ]),
}));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiJson: vi.fn().mockResolvedValue({ chapters: [] }) }));
const downloadExport = vi.hoisted(() => vi.fn());
vi.mock("@/lib/chat-export", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/chat-export")>()), downloadExport }));

import { ChatExportDialog } from "./chat-export-dialog";

const setup = () => renderWithApp(<ChatExportDialog open onOpenChange={onOpenChange} conversationId="c1" title="Rencana" />);
const onOpenChange = vi.fn();
const download = () => screen.findByRole("button", { name: "Download" });

beforeEach(() => Element.prototype.scrollIntoView ??= () => {});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
  vi.clearAllMocks();
});

test("di browser biasa (tanpa jembatan desktop) opsi PDF tidak ada", async () => {
  setup();
  await download();
  expect(screen.getByRole("radio", { name: "Markdown" })).toBeTruthy();
  expect(screen.queryByRole("radio", { name: "PDF" })).toBeNull();
});

test("di desktop: PDF di antara Markdown dan HTML; Download mengirim HTML + nama ke IPC dan menutup dialog", async () => {
  const exportPdf = vi.fn().mockResolvedValue({ saved: true });
  (window as unknown as { works: unknown }).works = { desktop: { exportPdf } };
  setup();
  await download();
  expect(screen.getAllByRole("radio").slice(0, 3).map((r) => r.getAttribute("aria-label"))).toEqual(["Markdown", "PDF", "HTML"]);
  fireEvent.click(screen.getByRole("radio", { name: "PDF" }));
  fireEvent.click(await download());
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalledTimes(1));
  const request = exportPdf.mock.calls[0]![0] as { html: string; filename: string };
  expect(request.html).toContain("<!doctype html>");
  expect(request.html).toContain("satu");
  expect(request.filename).toMatch(/^works-.*\.html$/); // main mengganti ekstensi menjadi .pdf
  await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(downloadExport).not.toHaveBeenCalled();
});

test("dialog simpan dibatalkan: dialog tetap terbuka tanpa galat; IPC gagal: tampil galat", async () => {
  const exportPdf = vi.fn().mockResolvedValueOnce({ saved: false }).mockRejectedValueOnce(new Error("x"));
  (window as unknown as { works: unknown }).works = { desktop: { exportPdf } };
  setup();
  await download();
  fireEvent.click(screen.getByRole("radio", { name: "PDF" }));
  fireEvent.click(await download());
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalledTimes(1));
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(await download());
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(onOpenChange).not.toHaveBeenCalled();
});

test("rentang terlipat: bawaan seluruh chat; 'Choose a range…' membuka dua kolom dan mengirim rentang (E-01)", async () => {
  setup();
  await download();
  expect(screen.getByText("Whole chat (2 messages)")).toBeTruthy();
  expect(document.querySelectorAll("input[type=number]")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Choose a range…" }));
  expect(document.querySelectorAll("input[type=number]")).toHaveLength(2);
  fireEvent.change(screen.getByLabelText("From message"), { target: { value: "2" } });
  fireEvent.click(await download());
  await vi.waitFor(() => expect(downloadExport).toHaveBeenCalledTimes(1));
  const content = downloadExport.mock.calls[0]![0].content as string;
  expect(content).toContain("dua");
  expect(content).not.toContain("satu");
  fireEvent.click(screen.getByRole("button", { name: "Use the whole chat" }));
  expect(document.querySelectorAll("input[type=number]")).toHaveLength(0);
});
