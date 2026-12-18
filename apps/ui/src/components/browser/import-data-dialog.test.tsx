// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportDataDialog } from "./import-data-dialog";

const bookmarks = { list: vi.fn(), pick: vi.fn(), commit: vi.fn(), cancel: vi.fn(), remove: vi.fn() };
const cookies = { pick: vi.fn(), commit: vi.fn(), cancel: vi.fn(), status: vi.fn(), remove: vi.fn() };
const historyImport = { status: vi.fn(), profiles: vi.fn(), pickProfile: vi.fn(), commit: vi.fn(), cancel: vi.fn(), remove: vi.fn() };

beforeEach(() => {
  bookmarks.list.mockResolvedValue({ folders: [{ id: "f", name: "TasKU", parent: null }], items: [{ folder: "f", title: "A", url: "https://a.test/" }] });
  cookies.status.mockResolvedValue({ count: 0 });
  historyImport.status.mockResolvedValue({ imported: true });
  (window as unknown as { works: unknown }).works = { desktop: { bookmarks, cookies, historyImport } };
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

describe("ImportDataDialog", () => {
  it("menampilkan tiga kategori; Delete imported hanya untuk yang punya data; Close menutup", async () => {
    const onOpenChange = vi.fn();
    render(<QueryClientProvider client={new QueryClient()}><ImportDataDialog onOpenChange={onOpenChange} /></QueryClientProvider>);
    expect(screen.getByRole("dialog", { name: "Import browser data" })).toBeTruthy();
    for (const title of ["Bookmarks", "History", "Cookies"]) expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Import…" })).toHaveLength(3);
    await screen.findByText(/1 imported/);
    const deletes = screen.getAllByRole("button", { name: "Delete imported" });
    expect(deletes.map((b) => b.getAttribute("data-import-delete")).sort()).toEqual(["bookmark", "history"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1) as HTMLElement); // footer; the corner × has the same name
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
