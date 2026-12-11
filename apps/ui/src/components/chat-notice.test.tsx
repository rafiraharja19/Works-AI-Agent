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

  it("22.6-d: batas belanja tercapai = satu strip; di bawah offline dan menyambung ulang, di atas konteks penuh", () => {
    expect(pickNotice({ offline: false, reconnecting: false, budgetOver: true, contextRatio: 0.9 })).toBe("budget");
    expect(pickNotice({ offline: true, reconnecting: false, budgetOver: true, contextRatio: null })).toBe("offline");
    expect(pickNotice({ offline: false, reconnecting: true, budgetOver: true, contextRatio: null })).toBe("reconnecting");
    expect(pickNotice({ offline: false, reconnecting: false, budgetOver: false, contextRatio: null })).toBeNull();
  });

  it("banner batas belanja: teks mockup, tombol Raise limit… membuka Usage, bisa ditutup", () => {
    const onRaiseLimit = vi.fn();
    render(<ChatNotice kind="budget" onRaiseLimit={onRaiseLimit} />);
    expect(screen.getByRole("status").textContent).toContain("Monthly budget reached. Automatic tasks are waiting; chat still works.");
    fireEvent.click(screen.getByRole("button", { name: "Raise limit…" }));
    expect(onRaiseLimit).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("status")).toBeNull();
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

  it("konteks penuh: persen dan tombol Shorten history", () => {
    const onCompact = vi.fn();
    render(<ChatNotice kind="context" contextPercent={91} onCompact={onCompact} />);
    expect(screen.getByRole("status").textContent).toContain("91%");
    fireEvent.click(screen.getByRole("button", { name: "Shorten history" }));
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
