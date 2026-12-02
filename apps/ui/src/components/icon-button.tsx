import * as React from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Tombol berikon (docs/design/works-design.md §6, §8, dan Lampiran A A4). Varian selaras dengan Button: `plain` (bawaan), `secondary`, `primary`.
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
  tooltipSide?: React.ComponentPropsWithoutRef<typeof TooltipContent>["side"];
};

// Mockup `.ib` (14b.4.2): md = toolbar 30 px (bawaan, ikon 16), sm = row 28 px (ikon 15); target klik tidak pernah di bawah 24 px
const sizes = { sm: "size-7 [&_svg]:size-[15px]", md: "size-[30px] [&_svg]:icon-md" } as const;

const variants = {
  plain: "text-muted-foreground hover:bg-surface hover:text-foreground",
  secondary: "border-[0.5px] border-border-strong bg-background text-muted-foreground hover:bg-surface hover:text-foreground active:bg-surface-2",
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
      tooltipSide,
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
          "inline-flex shrink-0 items-center justify-center rounded-md transition-[color,background-color] duration-(--duration-fast) ease-(--ease-standard) aria-disabled:cursor-not-allowed aria-disabled:opacity-40 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:pointer-events-none",
          sizes[size],
          variants[variant],
          pressed && "bg-surface text-foreground",
          destructive && "border-destructive/40 bg-status-danger-bg text-destructive-text hover:bg-destructive/20 hover:text-destructive-text",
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
          <TooltipContent side={tooltipSide}>{tooltip ?? label}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  },
);
IconButton.displayName = "IconButton";
