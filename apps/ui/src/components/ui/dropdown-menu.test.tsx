// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** 4.4: gaya menu mockup + keyboard (navigasi Radix tidak boleh berubah). Ukuran piksel dibuktikan sapuan, bukan jsdom. */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

function Demo({ wide }: { wide?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>More</DropdownMenuTrigger>
      <DropdownMenuContent wide={wide}>
        <DropdownMenuLabel>Actions</DropdownMenuLabel>
        <DropdownMenuItem>
          <DropdownMenuItemText description="Hidden from history">New incognito chat</DropdownMenuItemText>
          <DropdownMenuShortcut>Ctrl+N</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem>Export</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

describe("DropdownMenu", () => {
  for (const key of ["Enter", " "]) {
    it(`opens with ${JSON.stringify(key)}, arrows move highlight, Esc closes and returns focus`, async () => {
      render(<Demo />);
      const trigger = screen.getByRole("button", { name: "More" });
      trigger.focus();
      fireEvent.keyDown(trigger, { key });
      const items = await screen.findAllByRole("menuitem");
      expect(items).toHaveLength(2);
      const menu = screen.getByRole("menu");
      fireEvent.keyDown(menu, { key: "ArrowDown" });
      await waitFor(() => expect(document.activeElement).toBe(items[0]));
      fireEvent.keyDown(items[0], { key: "ArrowDown" });
      await waitFor(() => expect(document.activeElement).toBe(items[1]));
      fireEvent.keyDown(items[1], { key: "ArrowUp" });
      await waitFor(() => expect(document.activeElement).toBe(items[0]));
      fireEvent.keyDown(items[0], { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
      expect(document.activeElement).toBe(trigger);
    });
  }

  it("renders D7 default dropdown card style: bg-pop, compact row, wide 210px, label, separator, shortcut and subtitle slots", async () => {
    render(<Demo wide />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(menu.className).toContain("border-hairline-strong");
    expect(menu.className).toContain("rounded-lg");
    expect(menu.className).toContain("bg-pop");
    expect(menu.className).toContain("p-[3px]");
    expect(menu.className).toContain("w-[210px]");
    expect(menu.className).toContain("z-(--z-menu)");

    const items = screen.getAllByRole("menuitem");
    expect(items[0]!.className).toContain("py-[5px]");
    expect(items[0]!.className).toContain("px-2");
    expect(items[0]!.className).toContain("text-footnote");
    expect(items[0]!.className).toContain("gap-2");
    expect(items[0]!.className).toContain("rounded-item");
    expect(items[0]!.className).toContain("focus:bg-pop-hl");
    expect(items[0]!.className).toContain("[&>svg]:icon-sm");

    const label = screen.getByText("Actions");
    expect(label.className).toContain("text-micro");
    expect(label.className).toContain("uppercase");
    expect(label.className).toContain("text-muted-foreground");

    const sep = screen.getByRole("separator");
    expect(sep.className).toContain("mx-1");
    expect(sep.className).toContain("my-[3px]");

    expect(screen.getByText("Ctrl+N").className).toContain("text-caption");
    expect(screen.getByText("Ctrl+N").className).toContain("text-muted-foreground");
    const desc = screen.getByText("Hidden from history");
    expect(desc.tagName).toBe("SMALL");
    expect(desc.className).toContain("text-caption");
  });

  it("keeps default width without wide", async () => {
    render(<Demo />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Enter" });
    expect((await screen.findByRole("menu")).className).not.toContain("w-[210px]");
  });
});
