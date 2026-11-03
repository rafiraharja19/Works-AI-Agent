// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ComposerAttachmentTile } from "@/components/chat-attachment-tile";

beforeAll(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const tile = (file: File, extra: Record<string, unknown> = {}, onRemove = () => {}) =>
  render(<ComposerAttachmentTile attachment={{ file, name: file.name, ...extra } as never} onRemove={onRemove} removeLabel="Remove attachment" />);

describe("ComposerAttachmentTile per jenis file (14b.10a-R)", () => {
  it("gambar tampil sebagai thumbnail dengan X sendiri", () => {
    const onRemove = vi.fn();
    const { container } = tile(new File(["x"], "foto.png", { type: "image/png" }), {}, onRemove);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:preview");
    expect(container.querySelector("[data-attachment-kind]")?.getAttribute("data-attachment-kind")).toBe("image");
    fireEvent.click(screen.getByRole("button", { name: "Remove attachment: foto.png" }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("file lain tampil sebagai chip berisi nama, tanpa gambar", () => {
    const { container } = tile(new File(["x"], "laporan.pdf", { type: "application/pdf" }));
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-attachment-kind]")?.getAttribute("data-attachment-kind")).toBe("chip");
    expect(screen.getByText("laporan.pdf")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove attachment: laporan.pdf" })).toBeTruthy();
  });

  it("galat dan kompresi tetap terlihat di kedua bentuk", () => {
    tile(new File(["x"], "besar.png", { type: "image/png" }), {}, () => {});
    cleanup();
    render(<ComposerAttachmentTile attachment={{ file: new File(["x"], "besar.png", { type: "image/png" }), name: "besar.png", compressing: true } as never} onRemove={() => {}} removeLabel="Remove attachment" busyLabel="Compressing…" />);
    expect(screen.getByText("Compressing…")).toBeTruthy();
    cleanup();
    render(<ComposerAttachmentTile attachment={{ file: new File(["x"], "a.pdf", { type: "application/pdf" }), name: "a.pdf" } as never} onRemove={() => {}} removeLabel="Remove attachment" errorLabel="Too large" />);
    expect(screen.getByText("Too large")).toBeTruthy();
  });
});
