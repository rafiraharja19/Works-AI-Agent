import type { ReactNode } from "react";
import {
  Activity,
  AppWindow,
  FileText,
  Gauge,
  GalleryHorizontal,
  Image as ImageIcon,
  ListChecks,
  CircleHelp,
  Maximize2,
  PanelRightOpen,
  Scale,
  Shapes,
  Sparkles,
  Table2,
  Utensils,
  Volume2,
  Workflow,
  ChartColumn,
  type LucideIcon,
} from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Card } from "@/components/kit";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Ikon garis per jenis artifact (K5: ikon jenis + judul di header bingkai). */
const TYPE_ICONS: Record<string, LucideIcon> = {
  table: Table2,
  carousel: GalleryHorizontal,
  document: FileText,
  diagram: Workflow,
  "web-app": AppWindow,
  image: ImageIcon,
  action: ListChecks,
  "featured-card": Sparkles,
  "comparison-card": Scale,
  "options-card": ListChecks,
  recipe: Utensils,
  chart: ChartColumn,
  "parametric-chart": ChartColumn,
  "recommendation-carousel": GalleryHorizontal,
  quiz: CircleHelp,
  "kpi-card": Gauge,
  progress: Activity,
  status: Activity,
  audio: Volume2,
};

export function artifactIcon(type: string): LucideIcon {
  return TYPE_ICONS[type] ?? Shapes;
}

type Common = { type: string; title: string; typeLabel: string; className?: string };

/**
 * Bingkai tunggal blok konten (14b.10b-1, K5): ikon jenis + judul, jenis sebagai teks sekunder sentence case SEKALI
 * (tanpa label kapital/monospace), aksi muncul di kanan saat hover atau fokus, lalu isi dan footer opsional.
 */
export function ChatBlock({
  type,
  title,
  typeLabel,
  actions,
  onExpand,
  footer,
  className,
  children,
}: Common & { actions?: ReactNode; onExpand?: () => void; footer?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  const Icon = artifactIcon(type);
  return (
    <Card as="section" aria-label={title} className={cn("group/block w-full max-w-3xl p-4 sm:p-4", className)} data-chat-block={type}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="icon-md shrink-0 text-muted-foreground" aria-hidden="true" />
          <h3 className="min-w-0 truncate text-body font-semibold text-foreground">{title}</h3>
          <span className="shrink-0 text-footnote text-muted-foreground">{typeLabel}</span>
        </div>
        {(actions || onExpand) && (
          <div className="flex shrink-0 items-center gap-1 transition-opacity duration-(--duration-fast) focus-within:opacity-100 group-hover/block:opacity-100 [@media(hover:hover)]:opacity-0">
            {actions}
            {onExpand && (
              <IconButton label={t("bot.artifactExpandPanel")} onClick={onExpand} size="sm" variant="secondary" showTooltip>
                <Maximize2 aria-hidden="true" />
              </IconButton>
            )}
          </div>
        )}
      </header>
      {children}
      {footer ? <footer className="mt-3 text-footnote text-muted-foreground">{footer}</footer> : null}
    </Card>
  );
}

/** Pratinjau ringkas + "Open" ke panel untuk blok besar atau interaktif (K5). */
export function ChatBlockPreview({
  type,
  title,
  typeLabel,
  onOpen,
  preview,
  className,
}: Common & { onOpen: () => void; preview?: ReactNode }) {
  const { t } = useI18n();
  const Icon = artifactIcon(type);
  const openLabel = t("bot.artifactOpenNamed", { title });
  return (
    <UnstyledButton
      type="button"
      data-chat-block={type}
      data-hit
      onClick={onOpen}
      aria-label={openLabel}
      className={cn(
        "group/block flex w-full max-w-sm flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:border-border-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {preview}
      <span className="flex items-center gap-3 px-4 py-3">
        <Icon className="icon-md shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-semibold text-foreground">{title}</span>
          <span className="block text-footnote text-muted-foreground">{typeLabel}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-footnote text-muted-foreground group-hover/block:text-foreground">
          {t("bot.artifactOpen")}
          <PanelRightOpen className="icon-sm" aria-hidden="true" />
        </span>
      </span>
    </UnstyledButton>
  );
}
