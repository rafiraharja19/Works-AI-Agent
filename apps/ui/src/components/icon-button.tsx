import * as React from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type IconButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  label: string;
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "outline" | "solid";
  pressed?: boolean;
  destructive?: boolean;
  showTooltip?: boolean;
  tooltip?: string;
};

const sizes = { sm: "size-8", md: "size-9", lg: "size-10" } as const;

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      label,
      size = "md",
      variant = "ghost",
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
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:cursor-not-allowed aria-disabled:opacity-50 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4",
          sizes[size],
          variant === "ghost" && "text-muted-foreground hover:bg-accent/10 hover:text-foreground",
          variant === "outline" &&
            "border border-border bg-card text-muted-foreground hover:border-accent hover:text-foreground",
          variant === "solid" && "bg-accent text-accent-foreground hover:bg-accent/90",
          pressed && "bg-accent/15 text-accent-link",
          destructive &&
            "border-destructive/40 bg-destructive/10 text-destructive-text hover:bg-destructive/20 hover:text-destructive-text",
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
