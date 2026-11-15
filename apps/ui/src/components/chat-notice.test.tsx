// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatNotice } from "@/components/chat-notice";
import { pickNotice } from "@/lib/chat-notice";

afterEach(cleanup);

describe("N14b-33: strip pemberitahuan dock", () => {
  it("prioritas: offline > menyambung ulang > konteks penuh; kosong bila tak ada", () => {
    expect(pickNotice({ offline: true, reconnecting: false, contextRatio: 0.9 })).toBe("offline");
    expect(pickNotice({ offline: false, reconnecting: true, contextRatio: 0.9 })).toBe("reconnecting");
    expect(pickNotice({ offline: false, reconnecting: false, contextRatio: 0.85 })).toBe("context");
    expect(pickNotice({ offline: false, reconnecting: false, contextRatio: 0.84 })).toBeNull();
    expect(pickNotice({ offline: false, reconnecting: false, contextRatio: null })).toBeNull();
  });

  it("role=status; offline tidak bisa ditutup; menyambung ulang = satu baris tengah tanpa kotak dan tombol (mockup G4b)", () => {
    const { rerender } = render(<ChatNotice kind="offline" />);
    expect(screen.getByRole("status").textContent).toContain("can't reach");
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
    rerender(<ChatNotice kind="reconnecting" />);
    expect(screen.getByRole("status").textContent).toBe("Reconnecting…");
    expect(screen.getByRole("status").hasAttribute("data-reconnecting")).toBe(true);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("konteks penuh: persen dan tombol Compact", () => {
    const onCompact = vi.fn();
    render(<ChatNotice kind="context" contextPercent={91} onCompact={onCompact} />);
    expect(screen.getByRole("status").textContent).toContain("91%");
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    expect(onCompact).toHaveBeenCalled();
  });

  it("ditutup lalu pulih lalu muncul lagi: tampil lagi", () => {
    const { rerender } = render(<ChatNotice kind="context" />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    rerender(<ChatNotice kind={null} />);
    rerender(<ChatNotice kind="context" />);
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
