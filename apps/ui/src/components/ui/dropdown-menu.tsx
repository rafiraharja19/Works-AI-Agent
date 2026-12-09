"use client";

import * as React from "react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight, Circle } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  MENU_ANIMATION,
  MENU_INDICATOR,
  MENU_INDICATOR_ITEM,
  MENU_ITEM,
  MENU_LABEL,
  MENU_SEPARATOR,
  MENU_SHORTCUT,
  MENU_SUB_TRIGGER,
  MENU_SURFACE,
  MenuDensityProvider,
  ROW_DENSITY,
  useMenuDensity,
  type MenuDensity,
} from "./menu-styles";

const DropdownMenu = DropdownMenuPrimitive.Root;

const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

const DropdownMenuGroup = DropdownMenuPrimitive.Group;

const DropdownMenuPortal = DropdownMenuPrimitive.Portal;

const DropdownMenuSub = DropdownMenuPrimitive.Sub;

const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;

const ORIGIN = "origin-(--radix-dropdown-menu-content-transform-origin)";

const DropdownMenuSubTrigger = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger> & {
    inset?: boolean;
    density?: MenuDensity;
  }
>(({ className, inset, density, children, ...props }, ref) => (
  <DropdownMenuPrimitive.SubTrigger
    ref={ref}
    className={cn(MENU_SUB_TRIGGER, ROW_DENSITY[useMenuDensity(density)], inset && "pl-7", className)}
    {...props}
  >
    {children}
    <ChevronRight className="ml-auto" />
  </DropdownMenuPrimitive.SubTrigger>
));
DropdownMenuSubTrigger.displayName = DropdownMenuPrimitive.SubTrigger.displayName;

const DropdownMenuSubContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent> & { density?: MenuDensity }
>(({ className, density = "default", ...props }, ref) => (
  <MenuDensityProvider value={density}>
    <DropdownMenuPrimitive.SubContent
      ref={ref}
      className={cn(MENU_SURFACE, "min-w-[8rem] overflow-hidden", MENU_ANIMATION, ORIGIN, className)}
      {...props}
    />
  </MenuDensityProvider>
));
DropdownMenuSubContent.displayName = DropdownMenuPrimitive.SubContent.displayName;

const DropdownMenuContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content> & {
    /** Lebar 210px sesuai mockup menu ⋯ (D7); bawaan tetap min-w 8rem. */
    wide?: boolean;
    /** Kepadatan baris: `default` (bawaan), `compact`, `comfortable` (29.3). */
    density?: MenuDensity;
  }
>(({ className, sideOffset = 4, wide, density = "default", ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <MenuDensityProvider value={density}>
      <DropdownMenuPrimitive.Content
        ref={ref}
        sideOffset={sideOffset}
        className={cn(
          MENU_SURFACE,
          "max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[8rem] overflow-y-auto overflow-x-hidden",
          wide && "w-[210px]",
          MENU_ANIMATION,
          ORIGIN,
          className,
        )}
        {...props}
      />
    </MenuDensityProvider>
  </DropdownMenuPrimitive.Portal>
));
DropdownMenuContent.displayName = DropdownMenuPrimitive.Content.displayName;

const DropdownMenuItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
    inset?: boolean;
    density?: MenuDensity;
  }
>(({ className, inset, density, ...props }, ref) => (
  <DropdownMenuPrimitive.Item
    ref={ref}
    className={cn(MENU_ITEM, ROW_DENSITY[useMenuDensity(density)], inset && "pl-7", className)}
    {...props}
  />
));
DropdownMenuItem.displayName = DropdownMenuPrimitive.Item.displayName;

const DropdownMenuCheckboxItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem> & { density?: MenuDensity }
>(({ className, children, checked, density, ...props }, ref) => (
  <DropdownMenuPrimitive.CheckboxItem
    ref={ref}
    className={cn(MENU_INDICATOR_ITEM, ROW_DENSITY[useMenuDensity(density)], className)}
    checked={checked}
    {...props}
  >
    <span className={MENU_INDICATOR}>
      <DropdownMenuPrimitive.ItemIndicator>
        <Check className="icon-sm text-accent-link" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </DropdownMenuPrimitive.CheckboxItem>
));
DropdownMenuCheckboxItem.displayName = DropdownMenuPrimitive.CheckboxItem.displayName;

const DropdownMenuRadioItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem> & { density?: MenuDensity }
>(({ className, children, density, ...props }, ref) => (
  <DropdownMenuPrimitive.RadioItem
    ref={ref}
    className={cn(MENU_INDICATOR_ITEM, ROW_DENSITY[useMenuDensity(density)], className)}
    {...props}
  >
    <span className={MENU_INDICATOR}>
      <DropdownMenuPrimitive.ItemIndicator>
        <Circle className="h-2 w-2 fill-current" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </DropdownMenuPrimitive.RadioItem>
));
DropdownMenuRadioItem.displayName = DropdownMenuPrimitive.RadioItem.displayName;

const DropdownMenuLabel = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label> & {
    inset?: boolean;
  }
>(({ className, inset, ...props }, ref) => (
  <DropdownMenuPrimitive.Label ref={ref} className={cn(MENU_LABEL, inset && "pl-7", className)} {...props} />
));
DropdownMenuLabel.displayName = DropdownMenuPrimitive.Label.displayName;

const DropdownMenuSeparator = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Separator ref={ref} className={cn(MENU_SEPARATOR, className)} {...props} />
));
DropdownMenuSeparator.displayName = DropdownMenuPrimitive.Separator.displayName;

const DropdownMenuShortcut = ({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) => {
  return <span className={cn(MENU_SHORTCUT, className)} {...props} />;
};
DropdownMenuShortcut.displayName = "DropdownMenuShortcut";

/** Teks item dengan subjudul opsional (mockup `.tx` + `small`). */
const DropdownMenuItemText = ({
  description,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { description?: React.ReactNode }) => (
  <span className={cn("min-w-0 flex-1", className)} {...props}>
    {children}
    {description ? (
      <small className="block truncate text-caption leading-[1.35] text-muted-foreground">{description}</small>
    ) : null}
  </span>
);
DropdownMenuItemText.displayName = "DropdownMenuItemText";

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuItemText,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
};
export type { MenuDensity };
