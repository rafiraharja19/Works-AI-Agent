// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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

describe("ChatActionBar timestamp (revisi pemilik)", () => {
  it("timestamp hanya tampil saat hover walau aksi jawaban terakhir selalu terlihat", async () => {
    const { container } = renderWithApp(<ChatActionBar {...base} createdAt={Date.now()} alwaysVisible />);
    await screen.findByRole("button", { name: "Copy answer" });
    const wrapper = container.querySelector("time")!.closest("[data-message-time]") as HTMLElement;
    expect(wrapper.className).toContain("opacity-0");
    expect(wrapper.className).toContain("group-hover/message:opacity-100");
    expect(wrapper.className).toContain("focus-within:opacity-100");
  });
});
