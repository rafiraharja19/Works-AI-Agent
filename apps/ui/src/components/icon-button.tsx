import * as React from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Tombol berikon (docs/design/apple-design.md §4 dan §7). Varian selaras dengan Button: `plain` (bawaan), `secondary`, `primary`.
 * Ikon di dalamnya memakai token 16 px (`icon-md`); butuh label karena tidak punya teks.
 */
type IconButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  label: string;
  size?: "sm" | "md";
  variant?: "plain" | "secondary" | "primary";
  pressed?: boolean;
  destructive?: boolean;
  showTooltip?: boolean;
  tooltip?: string;
};

const sizes = { sm: "size-7", md: "size-8" } as const; // 32 px (bawaan) dan 28 px; target klik tidak pernah di bawah 24 px

const variants = {
  plain: "text-muted-foreground hover:bg-surface-2 hover:text-foreground active:bg-border",
  secondary: "border border-border-strong bg-surface-2 text-muted-foreground hover:bg-border hover:text-foreground active:bg-border-strong",
  primary: "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
} as const;

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      label,
      size = "md",
      variant = "plain",
      pressed,
      destructive = false,
      showTooltip = false,
      tooltip,
      className,
      type = "button",
      children,
      ...props
    },
    ref,
  ) => {
    const button = (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={pressed}
        data-variant={variant}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md transition-[color,background-color,transform,box-shadow] duration-(--duration-fast) ease-(--ease-standard) hover:-translate-y-px hover:scale-[1.03] hover:shadow-popover active:translate-y-0 active:scale-100 motion-reduce:hover:transform-none aria-disabled:hover:transform-none aria-disabled:hover:shadow-none aria-disabled:cursor-not-allowed aria-disabled:opacity-40 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:icon-md",
          sizes[size],
          variants[variant],
          pressed && "bg-accent/15 text-accent-link",
          destructive && "border-destructive/40 bg-destructive/10 text-destructive-text hover:bg-destructive/20 hover:text-destructive-text",
          className,
        )}
        {...props}
      >
        {children}
      </button>
    );

    if (!showTooltip && tooltip === undefined) return button;
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent>{tooltip ?? label}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  },
);
IconButton.displayName = "IconButton";
