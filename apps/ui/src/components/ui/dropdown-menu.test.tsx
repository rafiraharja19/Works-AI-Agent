// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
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

  it("renders mockup style: hairline-strong, 12px container, shortcut and subtitle slots", async () => {
    render(<Demo wide />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(menu.className).toContain("border-hairline-strong");
    expect(menu.className).toContain("rounded-lg");
    expect(menu.className).toContain("w-[250px]");
    expect(menu.className).toContain("z-(--z-menu)");
    expect(screen.getByText("Ctrl+N").className).toContain("text-muted-foreground");
    expect(screen.getByText("Hidden from history").tagName).toBe("SMALL");
  });

  it("keeps default width without wide", async () => {
    render(<Demo />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Enter" });
    expect((await screen.findByRole("menu")).className).not.toContain("w-[250px]");
  });
});
