// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityGroup } from "@/components/activity/activity-group";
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
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "running" }), item("b", { kind: "read", name: "read_file", summary: "Read b", target: "b.txt", status: "running" })]} streaming />);
    await screen.findByRole("button", { name: /Reading files/ });
    const rows = container.querySelectorAll("[data-activity-row]");
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.querySelectorAll("button[aria-expanded]").length).toBe(1);
    const first = rows[0]!.querySelector("button[aria-expanded]")!;
    expect(first.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(rows[0]!.querySelector("[data-activity-card]")).toBeNull();
    expect(rows[1]!.querySelector("[data-activity-card]")).toBeTruthy();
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
    expect(row.querySelector("[data-activity-card]")?.textContent).toMatch(/E_BOOM/);
    expect(row.querySelector("[data-activity-card]")?.textContent).toMatch(/exit 2/);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(row.querySelector("[data-activity-card]")).toBeNull();
    fireEvent.click(toggle);
    expect(row.querySelector("[data-activity-card]")).toBeTruthy();
  });
});
