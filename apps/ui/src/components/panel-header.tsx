import type { ReactNode } from "react";
import { PanelLeftClose, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";

type PanelHeaderProps = {
  title: string;
  subtitle?: string;
  headingId: string;
  actions?: ReactNode;
  onClose: () => void;
  closeLabel: string;
  closeVariant: "toggle" | "close";
};

export function PanelHeader({
  title,
  subtitle,
  headingId,
  actions,
  onClose,
  closeLabel,
  closeVariant,
}: PanelHeaderProps) {
  const isToggle = closeVariant === "toggle";
  return (
    <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
      <div className="min-w-0">
        <h2 id={headingId} className="truncate text-sm font-semibold text-foreground">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {actions}
        <IconButton
          label={closeLabel}
          onClick={onClose}
          variant={isToggle ? "primary" : "secondary"}
          className={
            isToggle
              ? "border border-accent/40 bg-accent/15 text-accent-link duration-300 hover:bg-accent/25 active:scale-90 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)]"
              : undefined
          }
          showTooltip
        >
          {isToggle ? <PanelLeftClose aria-hidden="true" /> : <X aria-hidden="true" />}
        </IconButton>
      </div>
    </header>
  );
}
