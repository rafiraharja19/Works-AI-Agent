// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SteerNote, steerLabel } from "@/components/activity/steer-note";
import { parseToolActivityList, splitByTextOffset, type ToolActivityItem } from "@/lib/activity/model";

afterEach(cleanup);

const tool = (id: string, offset = 0): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: "Run command", status: "ok", text_offset: offset });
const steer = (id: string, offset = 0): ToolActivityItem => ({ id, name: "steer", kind: "steer", summary: "Use 2026", text: "Use the 2026 tax rate", status: "ok", text_offset: offset });

describe("SteerNote (14c-6, mockup 14c-0)", () => {
  it("label tiap keadaan sesuai mockup", () => {
    expect(steerLabel("added")).toBe("Steer");
    expect(steerLabel("waiting")).toBe("Steer · added after the current step");
    expect(steerLabel("queued", "Claude Code")).toBe("Steer · sent when Claude Code finishes this turn");
    expect(steerLabel("stopped")).toBe("Steer · not sent, the task was stopped");
  });

  it("menampilkan label kecil dan teks catatan", () => {
    const { container } = render(<SteerNote text="Use the 2026 tax rate" state="added" />);
    expect(container.querySelector("[data-steer-label]")?.textContent).toBe("Steer");
    expect(container.querySelector("[data-user-bubble]")?.textContent).toBe("Use the 2026 tax rate");
  });
});

describe("transkrip: catatan steer di tengah aktivitas", () => {
  it("steer memutus grup walau posisi teks sama: tool, catatan, tool", () => {
    const blocks = splitByTextOffset([tool("a"), tool("b"), steer("s1"), tool("c")]);
    expect(blocks.map((block) => block.items.map((item) => item.id))).toEqual([["a", "b"], ["s1"], ["c"]]);
  });

  it("dua steer berurutan tetap dua blok", () => {
    expect(splitByTextOffset([tool("a"), steer("s1"), steer("s2")]).map((block) => block.items.length)).toEqual([1, 1, 1]);
  });

  it("item steer tersimpan dipulihkan apa adanya saat muat ulang", () => {
    const stored = [{ id: "s1", name: "steer", kind: "steer", summary: "Use 2026", text: "Use the 2026 tax rate", status: "ok", message_id: "m1", text_offset: 4 }];
    expect(parseToolActivityList(stored)?.[0]).toMatchObject({ kind: "steer", text: "Use the 2026 tax rate", message_id: "m1" });
  });
});
