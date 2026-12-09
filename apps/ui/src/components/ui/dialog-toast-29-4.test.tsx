// @vitest-environment jsdom
import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { AppToaster } from "@/components/ui/app-toaster";

const userEvent = {
  click: async (el: Element) => {
    fireEvent.pointerDown(el);
    fireEvent.click(el);
  },
  keyboard: async (_keys: string) => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  },
};

/** Fase 29.4: Dialog tunggal (ukuran, aria, Esc, fokus), AlertDialog sebagai varian, toast kanan bawah. */
beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});
afterEach(cleanup);

function Sample({ size, onOpenChange }: { size?: "sm" | "md" | "lg" | "xl"; onOpenChange?: (open: boolean) => void }) {
  return (
    <Dialog onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button>Open</Button>
      </DialogTrigger>
      <DialogContent size={size}>
        <DialogHeader>
          <DialogTitle>Rename chat</DialogTitle>
          <DialogDescription>Pick a new name.</DialogDescription>
        </DialogHeader>
        <input aria-label="Name" />
        <DialogFooter>
          <Button>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

describe("Dialog", () => {
  it("links aria-labelledby/describedby and sets aria-modal", async () => {
    render(<Sample />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe(screen.getByText("Rename chat").id);
    expect(dialog.getAttribute("aria-describedby")).toBe(screen.getByText("Pick a new name.").id);
  });

  it.each([
    ["sm", "max-w-[400px]"],
    ["md", "max-w-[480px]"],
    ["lg", "max-w-2xl"],
    ["xl", "max-w-5xl"],
  ] as const)("size %s applies %s (md default)", async (size, cls) => {
    render(<Sample size={size} />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect((await screen.findByRole("dialog")).className).toContain(cls);
  });

  it("closes with Esc and returns focus to the trigger", async () => {
    const onOpenChange = vi.fn();
    render(<Sample onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("closes with the Close button", async () => {
    render(<Sample />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("traps focus: Tab cycles inside the dialog", async () => {
    render(<Sample />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const dialog = await screen.findByRole("dialog");
    const focusables = Array.from(dialog.querySelectorAll<HTMLElement>("button, input"));
    const last = focusables[focusables.length - 1]!;
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" }); // Radix FocusScope memutar ke elemen pertama
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(focusables[0]);
  });
});

describe("AlertDialog", () => {
  function Alert({ onConfirm }: { onConfirm: () => void }) {
    return (
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button>Delete</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Delete chat?</AlertDialogTitle>
          <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onConfirm}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  it("is an alertdialog, sm width, destructive action, Esc cancels, no outside-click close", async () => {
    const onConfirm = vi.fn();
    render(<Alert onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.className).toContain("max-w-[400px]");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe(screen.getByText("Delete chat?").id);
    expect(screen.getAllByRole("button", { name: "Delete" }).at(-1)?.getAttribute("class")).toContain("bg-destructive");
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("alertdialog")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("AppToaster", () => {
  it("renders bottom-right with an aria-live region, close button, and action", async () => {
    const onClick = vi.fn();
    const { container } = render(<AppToaster />);
    expect(document.querySelector("section[aria-live='polite']")).not.toBeNull();
    act(() => {
      toast("Saved to Drive", { action: { label: "Open", onClick }, duration: 60_000 });
    });
    const item = await screen.findByText("Saved to Drive");
    const toaster = document.querySelector("[data-sonner-toaster]");
    expect(toaster?.getAttribute("data-y-position")).toBe("bottom");
    expect(toaster?.getAttribute("data-x-position")).toBe("right");
    expect(item.closest("li")?.className).toContain("rounded-xl");
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(container).toBeTruthy();
  });

  it("dismisses with the close button", async () => {
    render(<AppToaster />);
    act(() => {
      toast("Could not save", { duration: 60_000 });
    });
    await screen.findByText("Could not save");
    await userEvent.click(document.querySelector("[data-close-button]") as HTMLElement);
    await waitFor(() => expect(screen.queryByText("Could not save")).toBeNull());
  });
});
