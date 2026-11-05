// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ArtifactEntry } from "@/components/chat-artifact-panel";
import { FilesCard } from "@/components/inspector/files-card";
import { OutputCard } from "@/components/inspector/output-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const image: ArtifactEntry = { id: "m1:0", messageId: "m1", artifact: { type: "image", title: "A cat", storage_path: "ai-generated/c1/cat.png" } };
const doc: ArtifactEntry = { id: "m1:1", messageId: "m1", artifact: { type: "document", title: "Notes" } };

describe("OutputCard (N14b-60)", () => {
  it("tampil dengan data", async () => {
    renderWithApp(<OutputCard entries={[image, doc]} />);
    expect(await screen.findByText("cat.png")).toBeTruthy();
    expect(screen.queryByText("Notes")).toBeNull();
  });

  it("tersembunyi tanpa data", () => {
    const { container } = renderWithApp(<OutputCard entries={[doc]} />);
    expect(container.querySelector("section")).toBeNull();
  });

  it("tanpa duplikat dengan FilesCard", async () => {
    renderWithApp(
      <>
        <OutputCard entries={[image, doc]} />
        <FilesCard messages={[]} entries={[image, doc]} onOpenArtifact={() => {}} />
      </>,
    );
    await screen.findByText("cat.png");
    expect(screen.getAllByText("cat.png")).toHaveLength(1);
    expect(screen.queryByText("A cat")).toBeNull();
    expect(screen.getByText("Notes")).toBeTruthy();
  });

  const file = (id: number, path: string, existed: boolean) => ({ id, path, existed, tool: "write_file", size: 1, status: "changed" });
  const turns = (files: ReturnType<typeof file>[]) => ({ turns: [{ id: "t1", created_at: "2026-11-05T00:00:00Z", tools: ["write_file"], files }] });

  it("berkas baru dari checkpoint tampil, tanpa duplikat, dengan jalur di tooltip", async () => {
    stubBackend({ "GET /api/checkpoints": turns([file(1, "C:\\work\\laporan.docx", false), file(2, "C:\\work\\laporan.docx", false)]) });
    renderWithApp(<OutputCard entries={[]} conversationId="c1" />);
    const name = await screen.findByText("laporan.docx");
    expect(screen.getAllByText("laporan.docx")).toHaveLength(1);
    expect(name.parentElement?.getAttribute("title")).toBe("C:\\work\\laporan.docx");
    expect(screen.queryByRole("button", { name: /open/i })).toBeNull();
  });

  it("berkas yang hanya diedit tidak tampil", async () => {
    const calls = stubBackend({ "GET /api/checkpoints": turns([file(1, "/w/lama.txt", true), file(2, "/w/baru.docx", false)]) });
    renderWithApp(<OutputCard entries={[]} conversationId="c1" />);
    await screen.findByText("baru.docx");
    expect(screen.queryByText("lama.txt")).toBeNull();
    expect(calls.filter((c) => c.key === "GET /api/checkpoints")).toHaveLength(1);
  });

  it("tersembunyi bila checkpoint hanya berisi edit", async () => {
    const calls = stubBackend({ "GET /api/checkpoints": turns([file(1, "/w/lama.txt", true)]) });
    const { container } = renderWithApp(<OutputCard entries={[]} conversationId="c1" />);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(container.querySelector("section")).toBeNull();
  });

  it("gambar dan berkas baru tampil bersama", async () => {
    stubBackend({ "GET /api/checkpoints": turns([file(1, "/w/baru.docx", false)]) });
    renderWithApp(<OutputCard entries={[image]} conversationId="c1" />);
    expect(await screen.findByText("baru.docx")).toBeTruthy();
    expect(await screen.findByText("cat.png")).toBeTruthy();
  });
});
