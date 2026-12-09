import * as React from "react";

/**
 * Gaya baris bersama DropdownMenu dan ContextMenu (29.3).
 * Tiga kepadatan: `default` = baris Works sebelum 29.3 (tidak berubah); `compact` dan `comfortable`
 * diambil dari Orca `menu-item.ts` (sumber kedua; mockup/PLAN tidak mendefinisikan kepadatan):
 * compact py-1, comfortable tinggi 30px. Hanya padding/tinggi yang berbeda; warna dan huruf tetap token.
 */
export type MenuDensity = "default" | "compact" | "comfortable";

const MenuDensityContext = React.createContext<MenuDensity>("default");
export const MenuDensityProvider = MenuDensityContext.Provider;

/** Kepadatan baris sendiri menang; selain itu ikut konten menu terdekat. */
export function useMenuDensity(density: MenuDensity | undefined): MenuDensity {
  const inherited = React.useContext(MenuDensityContext);
  return density ?? inherited;
}

export const ROW_DENSITY: Record<MenuDensity, string> = {
  default: "py-[5px]",
  compact: "py-1",
  comfortable: "h-[30px] py-0",
};

export const MENU_SURFACE =
  "z-(--z-menu) rounded-lg border-hairline-strong bg-pop p-[3px] text-foreground shadow-popover";

export const MENU_ANIMATION =
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2";

const ROW_BASE =
  "relative flex cursor-default select-none items-center gap-2 rounded-item text-footnote outline-none focus:bg-pop-hl data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&>svg]:icon-sm [&>svg]:shrink-0";

export const MENU_ITEM = `${ROW_BASE} px-2 transition-colors [&>svg:not(.text-accent-link)]:text-muted-foreground`;
export const MENU_INDICATOR_ITEM = `${ROW_BASE} pl-7 pr-2 transition-colors [&>svg:not(.text-accent-link)]:text-muted-foreground`;
export const MENU_SUB_TRIGGER =
  "flex cursor-default select-none items-center gap-2 rounded-item px-2 text-footnote outline-none focus:bg-pop-hl data-[state=open]:bg-pop-hl [&_svg]:pointer-events-none [&_svg]:icon-sm [&_svg]:shrink-0 [&>svg:not(:last-child)]:text-muted-foreground";
export const MENU_INDICATOR = "absolute left-2 flex h-3.5 w-3.5 items-center justify-center";
export const MENU_LABEL = "px-2 pb-0.5 pt-1.5 text-micro font-normal uppercase tracking-[0.04em] text-muted-foreground";
export const MENU_SEPARATOR = "mx-1 my-[3px] h-[0.5px] bg-border";
export const MENU_SHORTCUT = "ml-auto font-sans text-caption text-muted-foreground";
