// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatActionBar } from "@/components/chat-actions";
import { renderWithApp, stubBackend } from "@/test/render";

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

  it("semua jawaban (termasuk yang terakhir) tersembunyi sampai hover/fokus (14c-9)", async () => {
    const first = renderWithApp(<ChatActionBar {...base} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const hidden = first.container.querySelector("[data-message-actions]") as HTMLElement;
    expect(hidden.className).toContain("group-hover/message:opacity-100");
    expect(hidden.className).toContain("focus-within:opacity-100");
    expect(hidden.className).toContain("opacity-0");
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
      "Answer actions",
    ]);
    expect((screen.getByRole("button", { name: "Pin as chapter" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("waktu relatif selalu tampil di dalam baris (tidak punya opacity sendiri)", async () => {
    const { container } = renderWithApp(<ChatActionBar {...base} createdAt={Date.now()} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const wrapper = container.querySelector("time")!.closest("[data-message-time]") as HTMLElement;
    expect(wrapper.className).not.toContain("opacity-0");
  });

  it("L5.1: .usage menampilkan model, token, biaya, dan rincian di tooltip", async () => {
    const { container } = renderWithApp(<ChatActionBar {...base} model="gemini-3.5-flash" inputTokens={10_900} outputTokens={1500} costUsd={0.018} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const usage = container.querySelector("[data-usage]")!;
    expect(usage.textContent).toContain("gemini-3.5-flash · 12.4k tokens · $0.018");
    expect(usage.querySelector("[data-usage-tip]")!.textContent).toBe("Input 10.9kOutput 1.5k");
  });

  it("L5.1: cost_usd kosong = '$0' + 'Price not set for this model'; tanpa token = tanpa .usage", async () => {
    const { container } = renderWithApp(<ChatActionBar {...base} model="m" inputTokens={5} outputTokens={1} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const usage = container.querySelector("[data-usage]")!;
    expect(usage.textContent).toContain("m · 6 tokens · $0");
    expect(usage.querySelector("[data-usage-tip]")!.textContent).toContain("Price not set for this model");
    cleanup();
    const none = renderWithApp(<ChatActionBar {...base} />);
    await screen.findByRole("button", { name: "Copy answer" });
    expect(none.container.querySelector("[data-usage]")).toBeNull();
  });

  it("Fork ada di menu More dan memanggil onFork", async () => {
    const onFork = vi.fn();
    renderWithApp(<ChatActionBar {...base} onFork={onFork} />);
    const more = await screen.findByRole("button", { name: "Answer actions" });
    fireEvent.keyDown(more, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Continue in a new conversation" }));
    expect(onFork).toHaveBeenCalledTimes(1);
  });
});

describe("ChatActionBar 14c-3 (rincian panggilan di tooltip .usage)", () => {
  it("memuat daftar saat hover: nama ramah, '(answer)', maksimal 5 baris lalu '+N more'", async () => {
    const calls = Array.from({ length: 7 }, (_, i) => ({
      call_no: i + 1, tool: i === 4 ? null : i === 0 ? "web_search" : "read_file", model_id: "m", input_tokens: 1000, output_tokens: 100, cached_tokens: 0, cost_usd: i === 1 ? null : 0.002, engine: "works", turns: 1,
    }));
    stubBackend({ "GET /api/usage/calls": { calls } });
    const { container } = renderWithApp(<ChatActionBar {...base} model="m" inputTokens={7000} outputTokens={700} costUsd={0.01} conversationId="c1" turnNo={2} />);
    await screen.findByRole("button", { name: "Copy answer" });
    const usage = container.querySelector("[data-usage]")!;
    expect(usage.querySelector("[data-usage-calls]")).toBeNull();
    fireEvent.mouseEnter(usage);
    const list = await vi.waitFor(() => {
      const found = usage.querySelector("[data-usage-calls]");
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(list.textContent).toContain("1. Search the web");
    expect(list.textContent).toContain("2. Read a file1.1k · no price");
    expect(list.textContent).toContain("+2 more");
    expect(list.textContent).toContain("5. (answer)");
  });
});
