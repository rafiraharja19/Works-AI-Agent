// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChapterDivider, ChapterToc, ChaptersProvider, useChaptersState } from "@/components/chat-chapters";
import { ChatActionBar } from "@/components/chat-actions";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(cleanup);

const bar = { createdAt: 0, text: "Halo", canRetry: false, onRetry: async () => true };

function Harness({ wide = true }: { wide?: boolean }) {
  const api = useChaptersState("c1", ["u1", "b1", "u2", "b2"], (id) => `Judul ${id}`);
  return (
    <ChaptersProvider value={api}>
      <ChatActionBar messageId="b1" {...bar} />
      <ChatActionBar messageId="b2" {...bar} />
      {api.chapters.map((c) => <ChapterDivider key={c.message_id} chapter={c} />)}
      <ChapterToc wide={wide} onNavigate={() => {}} />
    </ChaptersProvider>
  );
}

describe("Chapters 7.7", () => {
  it("pin memasang divider + daftar, klik lagi melepas", async () => {
    const calls = stubBackend({
      "GET /api/conversations/c1/chapters": { chapters: [] },
      "PUT /api/messages/b1/chapter": { chapter: {} },
      "DELETE /api/messages/b1/chapter": { chapter: {} },
    });
    renderWithApp(<Harness />);
    const [pin] = await screen.findAllByRole("button", { name: "Pin as chapter" });
    fireEvent.click(pin!);
    expect((await screen.findAllByText("Judul b1")).length).toBe(2); // divider + daftar
    expect(calls.find((c) => c.key === "PUT /api/messages/b1/chapter")?.body).toEqual({ title: "Judul b1" });
    fireEvent.click(screen.getByRole("button", { name: "Unpin chapter" }));
    await waitFor(() => expect(screen.queryByText("Judul b1")).toBeNull());
    expect(calls.some((c) => c.key === "DELETE /api/messages/b1/chapter")).toBe(true);
  });

  it("rename: Enter menyimpan lewat PATCH, Esc membatalkan", async () => {
    const calls = stubBackend({
      "GET /api/conversations/c1/chapters": { chapters: [{ message_id: "b1", title: "Lama" }] },
      "PATCH /api/conversations/c1/chapters/b1": { chapter: {} },
    });
    renderWithApp(<Harness />);
    fireEvent.doubleClick((await screen.findAllByText("Lama"))[0]!);
    let input = screen.getByLabelText("Rename chapter") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Dibatalkan" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByLabelText("Rename chapter")).toBeNull();
    expect(screen.getAllByText("Lama").length).toBe(2);
    fireEvent.doubleClick(screen.getAllByText("Lama")[0]!);
    input = screen.getByLabelText("Rename chapter") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Baru" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getAllByText("Baru").length).toBe(2));
    expect(calls.find((c) => c.key.startsWith("PATCH"))?.body).toEqual({ title: "Baru" });
  });

  it("rollback + toast saat API galat", async () => {
    stubBackend({ "GET /api/conversations/c1/chapters": { chapters: [] } }); // PUT → 404
    renderWithApp(<Harness />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Pin as chapter" }))[0]!);
    await waitFor(() => expect(screen.queryByText("Judul b1")).toBeNull());
    expect(screen.getAllByRole("button", { name: "Pin as chapter" }).length).toBe(2);
  });

  it("kolom sempit: tombol 'Chapters · N' membuka daftar", async () => {
    stubBackend({ "GET /api/conversations/c1/chapters": { chapters: [{ message_id: "b1", title: "Satu" }, { message_id: "b2", title: "Dua" }] } });
    renderWithApp(<Harness wide={false} />);
    const toggle = await screen.findByRole("button", { name: /Chapters · 2/ });
    expect(screen.queryByRole("navigation", { name: "Chapters" })).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole("navigation", { name: "Chapters" })).toBeTruthy();
  });
});
