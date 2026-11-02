import type { ReactNode } from "react";
import { Maximize2 } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Card } from "@/components/kit";
import { useI18n } from "@/lib/i18n";

type ChatArtifactFrameProps = {
  title: string;
  typeLabel: string;
  children: ReactNode;
  actions?: ReactNode;
  onExpand?: () => void;
};

/** Kerangka bersama untuk artifact inline agar judul, tipe, dan aksi konsisten. */
export function ChatArtifactFrame({
  title,
  typeLabel,
  children,
  actions,
  onExpand,
}: ChatArtifactFrameProps) {
  const { t } = useI18n();

  return (
    <Card as="section" className="w-full max-w-3xl p-4 sm:p-4">
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-body font-semibold text-foreground">{title}</h3>
          <p className="mt-0.5 font-mono text-footnote uppercase tracking-wide text-muted-foreground">
            {typeLabel}
          </p>
        </div>
        {(actions || onExpand) && (
          <div className="flex shrink-0 items-center gap-1">
            {actions}
            {onExpand && (
              <IconButton
                label={t("bot.artifactExpandPanel")}
                onClick={onExpand}
                size="sm"
                variant="secondary"
                showTooltip
              >
                <Maximize2 aria-hidden="true" />
              </IconButton>
            )}
          </div>
        )}
      </header>
      {children}
    </Card>
  );
}
