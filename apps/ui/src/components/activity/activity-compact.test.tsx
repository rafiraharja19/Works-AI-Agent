// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CompactActivity } from "@/components/activity/activity-compact";
import type { ToolActivityItem } from "@/lib/activity/model";
import { renderWithApp, stubBackend } from "@/test/render";

const item = (id: string, over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: `Run ${id}`, target: `cmd-${id}`, status: "ok", ...over });

beforeEach(() => stubBackend({}));
afterEach(cleanup);

describe("CompactActivity (25b.12)", () => {
  it("target mono berwarna teks (bukan warna tautan) dan baris 13 px", async () => {
    const { container } = renderWithApp(<CompactActivity items={[item("a", { kind: "read", name: "read_file", target: "docs/PLAN.md" })]} />);
    const target = await screen.findByText("docs/PLAN.md");
    expect(target.className).toContain("text-foreground");
    expect(target.className).not.toContain("accent-link");
    expect(container.querySelector("[data-compact-row] > div")?.className).toContain("activity-text");
  });

  it("chevron berganti ▸ ke ▾ saat dibuka, tanpa rotasi", async () => {
    const { container } = renderWithApp(<CompactActivity items={[item("a", { result_preview: "ok" })]} />);
    await screen.findByText(/cmd-a/);
    const button = container.querySelector("button[aria-expanded]");
    expect(button).not.toBeNull();
    if (!button) return;
    expect(button.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    fireEvent.click(button);
    expect(button.querySelector("svg.lucide-chevron-down")).not.toBeNull();
    expect(button.querySelector("svg.rotate-90")).toBeNull();
  });
});
