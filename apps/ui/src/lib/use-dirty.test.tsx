// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LeaveGuardDialog } from "@/components/leave-guard-dialog";
import { useDirty, useLeaveGuard } from "@/lib/use-dirty";

afterEach(cleanup);

describe("useDirty", () => {
  it("is clean when draft equals saved (deep) and gives a reason", () => {
    const { result } = renderHook(() => useDirty({ a: [1] }, { a: [1] }));
    expect(result.current).toEqual({ dirty: false, saveBlockedReason: "No changes to save." });
  });
  it("is dirty when draft differs and has no blocking reason", () => {
    const { result } = renderHook(() => useDirty("a", "b"));
    expect(result.current).toEqual({ dirty: true, saveBlockedReason: null });
  });
});

function Harness({ dirty, onLeave }: { dirty: boolean; onLeave: () => void }) {
  const guard = useLeaveGuard(dirty);
  return (
    <>
      <button onClick={() => guard.leave(onLeave)}>Go</button>
      <LeaveGuardDialog subject="Personal" {...guard.dialogProps} />
    </>
  );
}

describe("useLeaveGuard + LeaveGuardDialog", () => {
  it("proceeds at once when clean", () => {
    const onLeave = vi.fn();
    render(<Harness dirty={false} onLeave={onLeave} />);
    fireEvent.click(screen.getByText("Go"));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("Keep editing stays; Discard changes proceeds", () => {
    const onLeave = vi.fn();
    render(<Harness dirty onLeave={onLeave} />);
    fireEvent.click(screen.getByText("Go"));
    expect(screen.getByRole("alertdialog").textContent).toContain("You changed Personal.");
    expect(onLeave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Keep editing"));
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByText("Go"));
    act(() => void fireEvent.click(screen.getByText("Discard changes")));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("Esc keeps editing", () => {
    const onLeave = vi.fn();
    render(<Harness dirty onLeave={onLeave} />);
    fireEvent.click(screen.getByText("Go"));
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("orders buttons Keep editing then Discard changes (destructive)", () => {
    render(<Harness dirty onLeave={() => {}} />);
    fireEvent.click(screen.getByText("Go"));
    const names = screen.getAllByRole("button").filter((b) => b.closest("[role=alertdialog]")).map((b) => b.textContent);
    expect(names).toEqual(["Keep editing", "Discard changes"]);
    expect(screen.getByText("Discard changes").className).toContain("destructive");
  });
});
