// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityGroup } from "@/components/activity/activity-group";
import { ChatMessageItem } from "@/components/chat-message-item";
import type { ChatMessage } from "@/lib/chat/types";
import type { ReasoningState } from "@/lib/activity/reasoning";
import { ChatSegmentList, type SegmentInsert } from "@/components/chat-segment-list";
import { splitByTextOffset, type ToolActivityItem } from "@/lib/activity/model";
import { renderWithApp, stubBackend } from "@/test/render";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Gerbang R4b (N14b-80, 83): narasi memutus grup, satu accordion per aksi, ukuran teks dari token jawaban, galat bisa dibuka. */
const item = (id: string, over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: `Run command ${id}`, target: `cmd-${id}`, status: "ok", ...over });
const styles = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
const NARRATION = "Pertama saya cek tes.\n\nLalu saya perbaiki parser.";

beforeEach(() => stubBackend({}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderAnswer(items: ToolActivityItem[]) {
  const inserts: SegmentInsert[] = splitByTextOffset(items)
    .filter((block) => block.offset > 0)
    .map((block) => ({ key: `g-${block.items[0]!.id}`, offset: block.offset, node: <ActivityGroup items={block.items} streaming={false} /> }));
  return renderWithApp(
    <ChatSegmentList message={{ text: NARRATION }} pending={false} onSend={() => undefined} onOpenPanel={() => undefined} onRespondToAction={async () => ({ ok: true })} inserts={inserts} />,
  );
}

describe("activity gate R4b", () => {
  it("narasi memutus grup: narasi, grup, narasi, grup", async () => {
    const { container } = renderAnswer([item("a", { text_offset: 22 }), item("b", { kind: "read", name: "read_file", summary: "Read x", text_offset: NARRATION.length })]);
    await screen.findByText(/Pertama saya cek tes/);
    const order = [...container.querySelectorAll("[data-activity-group], .chat-prose")].map((node) => (node.hasAttribute("data-activity-group") ? "group" : "text"));
    expect(order.join(",")).toBe("text,group,text,group");
  });

  it("riwayat tanpa posisi tetap satu grup di atas teks", () => {
    const blocks = splitByTextOffset([item("a"), item("b"), item("c")]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.offset).toBe(0);
    expect(blocks[0]!.items).toHaveLength(3);
  });

  it("item berurutan dengan posisi sama satu grup; posisi berbeda memutus", () => {
    const blocks = splitByTextOffset([item("a", { text_offset: 0 }), item("b", { text_offset: 0 }), item("c", { text_offset: 40 }), item("d")]);
    expect(blocks.map((block) => [block.offset, block.items.length])).toEqual([[0, 2], [40, 2]]);
  });

  it("satu item ber-aria-expanded per aksi (selain header grup)", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "running", result_preview: "x" }), item("b", { kind: "search", name: "web_search", summary: "Search b", target: "b", status: "running", result_preview: "1. b" })]} streaming />);
    await screen.findByRole("button", { name: /Searching/ });
    const rows = container.querySelectorAll("[data-activity-row]");
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.querySelectorAll("button[aria-expanded]").length).toBe(1);
    const first = rows[0]!.querySelector("button[aria-expanded]")!;
    expect(first.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(rows[0]!.querySelector(`#${CSS.escape(first.getAttribute("aria-controls")!)}`)).toBeNull();
    expect(rows[1]!.querySelector("[data-activity-card] [id]")).toBeTruthy();
  });

  it("ukuran teks baris dan header memakai token jawaban, bukan text-caption/text-footnote", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "running", duration_ms: 3000 })]} streaming />);
    await screen.findByRole("button", { name: /Running/ });
    const section = container.querySelector("[data-activity-group]")!;
    const rowTextClasses = [...section.querySelectorAll("button")].map((button) => button.className).join(" ");
    expect(rowTextClasses).toContain("activity-text");
    expect(section.innerHTML).not.toMatch(/text-(caption|footnote)/);
    expect(styles).toMatch(/\.activity-text\s*\{[^}]*font-size:\s*var\(--chat-body-size\)/);
    expect(styles).toMatch(/\.activity-detail-text\s*\{[^}]*var\(--chat-body-size\)/);
  });

  it("baris galat bisa dibuka dan dilipat; kartunya memuat kode galat dan exit code", async () => {
    vi.useFakeTimers();
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "error", error_code: "E_BOOM", exit_code: 2, result_preview: "boom" })]} streaming={false} />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    const row = container.querySelector('[data-activity-row][data-status="error"]')!;
    const toggle = row.querySelector("button[aria-expanded]")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(row.querySelector("[data-activity-card]")?.textContent).toMatch(/exit 2/);
    expect(row.querySelector("[data-activity-card]")?.textContent).toMatch(/boom/);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(row.querySelector("pre")).toBeNull();
    fireEvent.click(toggle);
    expect(row.querySelector("pre")).toBeTruthy();
  });
});

/** Gerbang R4c (N14b-44, 81): "Thinking…" hanya sebelum konten pertama, baris "Thought for Ns" di posisinya dan bisa dilipat, kursor hanya saat streaming. */
const reasoning = (over: Partial<ReasoningState> = {}): ReasoningState => ({ text: "Cek tes parser dulu.", durationMs: 4000, offset: 22, done: true, ...over });
const bot = (over: Partial<ChatMessage> = {}): ChatMessage => ({ id: "m1", role: "bot", text: "", createdAt: Date.now(), ...over }) as ChatMessage;
function renderItem(message: ChatMessage) {
  return renderWithApp(
    <ChatMessageItem message={message} pending={false} onRetry={async () => true} onSend={() => undefined} onOpenPanel={() => undefined} onRespondToAction={async () => ({ ok: true })} />,
  );
}

describe("activity gate R4c", () => {
  it("G3: pembatas goal di akhir giliran, sesudah ringkasan giliran", async () => {
    const { container } = renderItem(bot({ text: "Selesai.", toolActivity: [item("a")], durationMs: 5000, goal: { phase: "continue", step: 3, maxSteps: 30, reason: "PR open" } }));
    await screen.findByText(/Worked for 5.0s/);
    const summary = container.querySelector("[data-turn-summary]")!;
    const divider = container.querySelector("[data-goal-divider]")!;
    expect(divider.textContent).toBe("Goal · step 3/30 · continue: PR open");
    expect(summary.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.firstElementChild!.lastElementChild).toBe(divider);
  });

  it("'Thinking…' tampil sebelum konten pertama dan hilang begitu token datang", async () => {
    const view = renderItem(bot({ streaming: true }));
    expect(await screen.findByText("Thinking…")).toBeTruthy();
    expect(view.container.querySelector("[data-thinking]")).toBeTruthy();
    view.unmount();
    const after = renderItem(bot({ streaming: true, text: NARRATION }));
    await screen.findByText(/Pertama saya cek tes/);
    expect(after.container.querySelector("[data-thinking]")).toBeNull();
    expect(screen.queryByText("Thinking…")).toBeNull();
  });

  it("'Thinking…' tidak tampil bila aktivitas pertama sudah ada, atau giliran tidak streaming", async () => {
    const withTool = renderItem(bot({ streaming: true, toolActivity: [item("a", { status: "running" })] }));
    await screen.findByRole("button", { name: /Running/ });
    expect(withTool.container.querySelector("[data-thinking]")).toBeNull();
    withTool.unmount();
    const idle = renderItem(bot({ streaming: false, text: NARRATION }));
    await screen.findByText(/Pertama saya cek tes/);
    expect(idle.container.querySelector("[data-thinking]")).toBeNull();
  });

  it("reasoning live menggantikan 'Thinking…' polos: satu baris 'Thinking…' yang terbuka", async () => {
    const { container } = renderItem(bot({ streaming: true, reasoning: reasoning({ done: false, durationMs: 0, offset: 0 }) }));
    const row = await waitRow(container);
    expect(container.querySelector("[data-thinking]")).toBeNull();
    expect(row.querySelector("[data-reasoning-label]")?.textContent).toBe("Thinking…");
    expect(row.querySelector("button[aria-expanded]")!.getAttribute("aria-expanded")).toBe("true");
    expect(row.querySelector("[data-reasoning-text]")?.textContent).toContain("Cek tes parser");
  });

  it("'Thought for Ns' ada di posisinya (offset teks), bukan di atas atau bawah", async () => {
    const { container } = renderItem(bot({ text: NARRATION, reasoning: reasoning({ offset: 22 }) }));
    await screen.findByText(/Pertama saya cek tes/);
    const order = [...container.querySelectorAll("[data-reasoning-row], .chat-prose")].map((node) => (node.hasAttribute("data-reasoning-row") ? "reasoning" : "text"));
    expect(order.join(",")).toBe("text,reasoning,text");
    expect(container.querySelector("[data-reasoning-label]")?.textContent).toBe("Thought for 4s");
  });

  it("offset 0 atau riwayat tanpa posisi: baris di atas teks", async () => {
    const { container } = renderItem(bot({ text: NARRATION, reasoning: reasoning({ offset: null }) }));
    await screen.findByText(/Pertama saya cek tes/);
    const order = [...container.querySelectorAll("[data-reasoning-row], .chat-prose")].map((node) => (node.hasAttribute("data-reasoning-row") ? "reasoning" : "text"));
    expect(order[0]).toBe("reasoning");
  });

  it("baris reasoning bisa dibuka dan dilipat, memuat teks reasoning, ikon Sparkles, dan teks sebesar baris aksi", async () => {
    vi.useFakeTimers();
    const { container } = renderItem(bot({ text: NARRATION, reasoning: reasoning({ offset: 0 }) }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    const row = container.querySelector("[data-reasoning-row]")!;
    const toggle = row.querySelector("button[aria-expanded]")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.className).toContain("activity-text");
    expect(toggle.querySelector("svg.lucide-sparkles")).toBeTruthy();
    expect(row.querySelector("[data-reasoning-text]")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(row.querySelector("[data-reasoning-text]")?.textContent).toBe("Cek tes parser dulu.");
    fireEvent.click(toggle);
    expect(row.querySelector("[data-reasoning-text]")).toBeNull();
  });

  it("kursor: penanda streaming hanya selama streaming; CSS-nya 2 px, berkedip, mati di reduced motion", async () => {
    const live = renderItem(bot({ streaming: true, text: NARRATION }));
    await screen.findByText(/Pertama saya cek tes/);
    expect(live.container.querySelector("[data-chat-md][data-streaming]")).toBeTruthy();
    live.unmount();
    const done = renderItem(bot({ streaming: false, text: NARRATION }));
    await screen.findByText(/Pertama saya cek tes/);
    expect(done.container.querySelector("[data-streaming]")).toBeNull();
    expect(styles).toMatch(/\.chat-prose\[data-streaming\][^{]*::after\s*\{[^}]*width:\s*2px[^}]*animation:\s*stream-cursor-blink/);
    expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.chat-prose\[data-streaming\][^{]*::after[^{]*\{\s*animation:\s*none/);
  });
});

async function waitRow(container: HTMLElement): Promise<Element> {
  await screen.findByText("Thinking…");
  return container.querySelector("[data-reasoning-row]")!;
}

/** Gerbang R4d (N14b-86): "Reconnecting…" adalah baris aktivitas di kolom chat sesudah konten jawaban, bukan header. */
describe("activity gate R4d", () => {
  it("Reconnecting ada di kolom chat setelah teks jawaban; header lama tidak ada", async () => {
    const { container } = renderItem(bot({ streaming: true, reconnecting: true, text: NARRATION }));
    await screen.findByText("Reconnecting…");
    const row = container.querySelector("[data-reconnecting]")!;
    expect(row.getAttribute("role")).toBe("status");
    expect(container.querySelector("[data-activity-header]")).toBeNull();
    const prose = container.querySelector(".chat-prose")!;
    expect(prose.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Waiting for you")).toBeNull();
    expect(row.querySelector("span")?.parentElement?.className).toContain("activity-text");
  });

  it("tanpa reconnecting: tidak ada baris; menunggu pengguna tidak memakai header", async () => {
    const { container } = renderItem(bot({ streaming: true, text: NARRATION, streamStatus: "awaiting_input" }));
    await screen.findByText(/Pertama saya cek tes/);
    expect(container.querySelector("[data-reconnecting]")).toBeNull();
    expect(container.querySelector("[data-activity-header]")).toBeNull();
    expect(screen.queryByText("Waiting for you")).toBeNull();
  });
});
