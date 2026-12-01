// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderWithApp } from "@/test/render";
import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { resetGoogleStatusForTests, setGoogleStatus } from "@/lib/files/google/status";
import { driveSink } from "@/lib/files/sinks/drive";
import { localSink } from "@/lib/files/sinks/local";

vi.mock("@/lib/conversations", () => ({
  listMessages: vi.fn().mockResolvedValue([
    { id: "u1", role: "user", content: "satu", created_at: "2026-11-16T10:00:00Z" },
    { id: "b1", role: "bot", content: "dua", created_at: "2026-11-16T10:00:05Z" },
  ]),
}));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiJson: vi.fn().mockResolvedValue({ chapters: [] }) }));

import { ChatExportDialog } from "./chat-export-dialog";

const setup = () => renderWithApp(<ChatExportDialog open onOpenChange={onOpenChange} conversationId="c1" title="Rencana" />);
const onOpenChange = vi.fn();
const download = () => screen.findByRole("button", { name: "Download" });
const driveStatus = (drive: Record<string, unknown>) => ({ drive }) as unknown as GoogleSettingsStatus;

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {};
  resetGoogleStatusForTests();
  vi.spyOn(driveSink, "preload").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

test("di browser biasa (tanpa jembatan desktop) opsi PDF tidak ada", async () => {
  setup();
  await download();
  expect(screen.getByRole("radio", { name: "Markdown" })).toBeTruthy();
  expect(screen.queryByRole("radio", { name: "PDF" })).toBeNull();
});

test("di desktop: PDF di antara Markdown dan HTML; Download mengirim HTML + nama ke IPC dan menutup dialog", async () => {
  const localSave = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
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
  expect(localSave).not.toHaveBeenCalled();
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
  const localSave = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
  setup();
  await download();
  expect(screen.getByText("Whole chat (2 messages)")).toBeTruthy();
  expect(document.querySelectorAll("input[type=number]")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Choose a range…" }));
  expect(document.querySelectorAll("input[type=number]")).toHaveLength(2);
  fireEvent.change(screen.getByLabelText("From message"), { target: { value: "2" } });
  fireEvent.click(await download());
  await vi.waitFor(() => expect(localSave).toHaveBeenCalledTimes(1));
  const blob = localSave.mock.calls[0]![0] as Blob;
  const content = await blob.text();
  expect(content).toContain("dua");
  expect(content).not.toContain("satu");
  fireEvent.click(screen.getByRole("button", { name: "Use the whole chat" }));
  expect(document.querySelectorAll("input[type=number]")).toHaveLength(0);
});

test("dengan Drive terkonfigurasi: tombol Download membuka SaveMenu dan Save to Google Drive menutup dialog", async () => {
  setGoogleStatus(driveStatus({ configured: true, connected: true, save_folder: { id: "f1", name: "Exports" } }));
  const driveSave = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: true, url: "https://example.test/exp", folderName: "Exports" });
  vi.spyOn(driveSink, "available").mockReturnValue(true);
  setup();
  fireEvent.keyDown(await download(), { key: "Enter" });
  expect(await screen.findByText("Exports")).toBeTruthy();
  fireEvent.click(screen.getByText("Save to Google Drive"));
  await vi.waitFor(() => expect(driveSave).toHaveBeenCalledTimes(1));
  expect(driveSave.mock.calls[0]![1]).toMatch(/^works-rencana-.*\.md$/);
  await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});
