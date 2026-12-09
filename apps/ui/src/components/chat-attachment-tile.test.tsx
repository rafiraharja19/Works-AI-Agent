// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatAttachmentTile, ComposerAttachmentTile } from "@/components/chat-attachment-tile";

beforeAll(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const tile = (file: File, extra: Record<string, unknown> = {}, onRemove = () => {}) =>
  render(<ComposerAttachmentTile attachment={{ file, name: file.name, ...extra } as never} onRemove={onRemove} removeLabel="Remove attachment" />);

const kindOf = (container: HTMLElement) => container.querySelector("[data-attachment-kind]") as HTMLElement;

describe("ComposerAttachmentTile persegi seragam (14b.10e-4)", () => {
  it("gambar = foto, dengan X sendiri", () => {
    const onRemove = vi.fn();
    const { container } = tile(new File(["x"], "foto.png", { type: "image/png" }), {}, onRemove);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:preview");
    expect(kindOf(container).getAttribute("data-attachment-kind")).toBe("image");
    fireEvent.click(screen.getByRole("button", { name: "Remove attachment: foto.png" }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("teks = baris awal isi file", async () => {
    const { container } = tile(new File([["baris satu", "baris dua"].join(String.fromCharCode(10))], "catatan.txt", { type: "text/plain" }));
    await waitFor(() => expect(kindOf(container).getAttribute("data-attachment-kind")).toBe("text"));
    expect(container.querySelector("pre")?.textContent).toContain("baris satu");
  });

  it("jenis lain (PDF) = ikon ekstensi, tanpa gambar atau teks", () => {
    const { container } = tile(new File(["x"], "laporan.pdf", { type: "application/pdf" }));
    expect(container.querySelector("img")).toBeNull();
    expect(kindOf(container).getAttribute("data-attachment-kind")).toBe("icon");
  });

  it("semua jenis memakai ukuran persegi panjang yang sama, dengan nama berkas", async () => {
    const sizes = new Set<string>();
    for (const file of [new File(["x"], "a.png", { type: "image/png" }), new File(["a"], "b.txt", { type: "text/plain" }), new File(["x"], "c.pdf", { type: "application/pdf" })]) {
      const { container } = tile(file);
      sizes.add(kindOf(container).className.match(/h-14 w-52/)?.[0] ?? "?");
      expect(screen.getByText(file.name).tagName).toBe("SPAN");
      cleanup();
    }
    expect([...sizes]).toEqual(["h-14 w-52"]);
  });

  it("klik tile membuka pratinjau bila onOpen ada", () => {
    const onOpen = vi.fn();
    render(<ChatAttachmentTile name="a.pdf" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: /a\.pdf/ }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("galat dan kompresi tetap terlihat", () => {
    render(<ComposerAttachmentTile attachment={{ file: new File(["x"], "besar.png", { type: "image/png" }), name: "besar.png", compressing: true } as never} onRemove={() => {}} removeLabel="Remove attachment" busyLabel="Compressing…" />);
    expect(screen.getByText("Compressing…")).toBeTruthy();
    cleanup();
    render(<ComposerAttachmentTile attachment={{ file: new File(["x"], "a.pdf", { type: "application/pdf" }), name: "a.pdf" } as never} onRemove={() => {}} removeLabel="Remove attachment" errorLabel="Too large" />);
    expect(screen.getByText("Too large")).toBeTruthy();
  });
});
