// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodePreviewPanel } from "@/components/code-preview-panel";

afterEach(cleanup);

describe("CodePreviewPanel (25b.12)", () => {
  it("bar 36 px dengan tombol Reload dan Close berupa Button plain kecil", () => {
    const onClose = vi.fn();
    const { container } = render(<CodePreviewPanel kind="html" code="<p>hi</p>" onClose={onClose} />);
    expect(container.querySelector(".h-9")).not.toBeNull();
    const reload = screen.getByRole("button", { name: "Reload" });
    expect(reload.getAttribute("data-variant")).toBe("plain");
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keterangan 11 px tanpa opacity-70, SVG tanpa tombol Reload", () => {
    const { container } = render(<CodePreviewPanel kind="svg" code="<svg/>" onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: "Reload" })).toBeNull();
    const caption = screen.getByText(/Runs isolated without internet access/);
    expect(caption.className).toContain("text-caption");
    expect(caption.className).not.toContain("opacity-70");
    expect(container.querySelector("[data-code-preview='svg']")).not.toBeNull();
  });
});
