// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  type MenuDensity,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger, type PopoverTone } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** 29.3: kepadatan menu, ContextMenu, empat nada popover, tooltip terbalik. Ukuran piksel dibuktikan sapuan Electron. */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

const DENSITY_CLASS: Record<MenuDensity, string> = { default: "py-[5px]", compact: "py-1", comfortable: "h-[30px]" };

describe("DropdownMenu density", () => {
  for (const density of ["default", "compact", "comfortable"] as const) {
    it(`density=${density} memengaruhi baris`, async () => {
      render(
        <DropdownMenu>
          <DropdownMenuTrigger>More</DropdownMenuTrigger>
          <DropdownMenuContent density={density}>
            <DropdownMenuItem>One</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      );
      fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Enter" });
      expect((await screen.findByRole("menuitem")).className).toContain(DENSITY_CLASS[density]);
    });
  }

  it("density baris sendiri menang atas menu", async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>More</DropdownMenuTrigger>
        <DropdownMenuContent density="compact">
          <DropdownMenuItem density="comfortable">One</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Enter" });
    expect((await screen.findByRole("menuitem")).className).toContain("h-[30px]");
  });
});

describe("ContextMenu", () => {
  function Demo({ density }: { density?: MenuDensity }) {
    return (
      <ContextMenu>
        <ContextMenuTrigger>Area</ContextMenuTrigger>
        <ContextMenuContent density={density}>
          <ContextMenuItem>Copy</ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem>Delete</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  }

  it("klik kanan membuka menu; panah memindah fokus; Esc menutup", async () => {
    render(<Demo density="compact" />);
    fireEvent.contextMenu(screen.getByText("Area"));
    const menu = await screen.findByRole("menu");
    expect(menu.className).toContain("bg-pop");
    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(2);
    expect(items[0]!.className).toContain("py-1");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(items[0]!, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(items[1]));
    fireEvent.keyDown(items[1]!, { key: "Home" });
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(items[0]!, { key: "End" });
    await waitFor(() => expect(document.activeElement).toBe(items[1]));
    fireEvent.keyDown(items[1]!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });
});

describe("Popover tone", () => {
  const EXPECT: Record<PopoverTone, string> = {
    default: "bg-popover",
    inverted: "bg-foreground",
    menu: "bg-pop",
    panel: "p-0",
  };
  for (const tone of ["default", "inverted", "menu", "panel"] as const) {
    it(`tone=${tone}`, async () => {
      render(
        <Popover defaultOpen>
          <PopoverTrigger>Open</PopoverTrigger>
          <PopoverContent tone={tone}>Isi</PopoverContent>
        </Popover>,
      );
      const content = (await screen.findByText("Isi")).closest("[data-tone]")!;
      expect(content.getAttribute("data-tone")).toBe(tone);
      expect(content.className).toContain(EXPECT[tone]);
    });
  }

  it("Esc menutup popover dan fokus kembali ke pemicu", async () => {
    render(
      <Popover>
        <PopoverTrigger>Open</PopoverTrigger>
        <PopoverContent>Isi</PopoverContent>
      </Popover>,
    );
    const trigger = screen.getByRole("button", { name: "Open" });
    fireEvent.click(trigger);
    const content = await screen.findByText("Isi");
    fireEvent.keyDown(content, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Isi")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});

describe("Tooltip terbalik", () => {
  it("latar foreground, teks background, role tooltip", async () => {
    render(
      <TooltipProvider>
        <Tooltip defaultOpen>
          <TooltipTrigger>Tip</TooltipTrigger>
          <TooltipContent>Bantuan</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    const tip = await screen.findByRole("tooltip");
    const box = tip.parentElement!;
    const cls = `${box.className} ${tip.className}`;
    expect(cls).toContain("bg-foreground");
    expect(cls).toContain("text-background");
  });
});
