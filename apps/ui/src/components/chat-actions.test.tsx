// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatActionBar } from "@/components/chat-actions";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

const base = { messageId: "m1", createdAt: 0, text: "Halo", canRetry: true, onRetry: async () => true };

describe("ChatActionBar (14b.10a-4)", () => {
  it("tidak punya tombol suka/tidak suka dan memuat Copy, Read aloud, Retry", async () => {
    renderWithApp(<ChatActionBar {...base} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const labels = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(labels.some((label) => /helpful|like/i.test(label ?? ""))).toBe(false);
    expect(labels).toEqual(expect.arrayContaining(["Copy answer", "Read answer aloud", "Regenerate answer"]));
  });

  it("jawaban lama tersembunyi sampai hover/fokus; jawaban terakhir selalu tampil", async () => {
    const first = renderWithApp(<ChatActionBar {...base} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const hidden = first.container.querySelector("[data-message-actions]") as HTMLElement;
    expect(hidden.className).toContain("group-hover/message:opacity-100");
    expect(hidden.className).toContain("focus-within:opacity-100");
    expect(hidden.className).toContain("opacity-0");
    cleanup();
    const last = renderWithApp(<ChatActionBar {...base} alwaysVisible />);
    await screen.findByRole("button", { name: "Copy answer" });
    expect((last.container.querySelector("[data-message-actions]") as HTMLElement).className).not.toContain("opacity-0");
  });
});

describe("ChatActionBar 7.5 (mockup .acts)", () => {
  it("urutan Copy, Retry, Pin as chapter (nonaktif), Read aloud, More", async () => {
    renderWithApp(<ChatActionBar {...base} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Copy answer",
      "Regenerate answer",
      "Pin as chapter",
      "Read answer aloud",
      "More actions",
    ]);
    expect((screen.getByRole("button", { name: "Pin as chapter" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("waktu relatif selalu tampil di dalam baris (tidak punya opacity sendiri)", async () => {
    const { container } = renderWithApp(<ChatActionBar {...base} createdAt={Date.now()} alwaysVisible />);
    await screen.findByRole("button", { name: "Copy answer" });
    const wrapper = container.querySelector("time")!.closest("[data-message-time]") as HTMLElement;
    expect(wrapper.className).not.toContain("opacity-0");
  });

  it("Fork ada di menu More dan memanggil onFork", async () => {
    const onFork = vi.fn();
    renderWithApp(<ChatActionBar {...base} onFork={onFork} />);
    const more = await screen.findByRole("button", { name: "More actions" });
    fireEvent.keyDown(more, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Continue in a new conversation" }));
    expect(onFork).toHaveBeenCalledTimes(1);
  });
});
