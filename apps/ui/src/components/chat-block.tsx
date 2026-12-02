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

/** Garis rambut 0,5 px di atas bagian isi/kaki kartu (mockup `.ab .sec`). */
const SECTION_LINE = "border-t-[0.5px] border-border";
/** Padding kepala dan isi kartu: 10/14 bawaan, ikut Settings › Appearance › Card size (styles.css `--card-pad-*`). */
const CARD_PAD = "px-(--card-pad-x) py-(--card-pad-y)";

/**
 * Bingkai tunggal kartu artefak (K-1, Fase 25b.0, mockup komponen chat tab "0 Bingkai"): kepala `10px 14px` dengan ikon 16,
 * judul 15/600, jenis 12 abu (sentence case, sekali); aksi kepala (slot per artefak) dan Expand 28 px tampil saat hover/fokus;
 * isi di bawah garis rambut dengan padding bawaan. `flush` mematikan padding isi untuk artefak yang menempel tepi (tabel, grafik).
 */
export function ChatBlock({
  type,
  title,
  typeLabel,
  actions,
  onExpand,
  footer,
  flush = false,
  className,
  children,
}: Common & { actions?: ReactNode; onExpand?: () => void; footer?: ReactNode; flush?: boolean; children: ReactNode }) {
  const Icon = artifactIcon(type);
  return (
    // Latar --bg seperti halaman (mockup komponen chat .ab dan 25c T11 .blk); hanya kartu aksi (T10) yang memakai bg-card.
    <Card as="section" aria-label={title} className={cn("group/block w-full max-w-3xl overflow-hidden bg-background p-0 sm:p-0", className)} data-chat-block={type}>
      <header className={cn("flex items-center gap-2", CARD_PAD)}>
        <Icon className="icon-md shrink-0 text-muted-foreground" aria-hidden="true" />
        <h3 className="min-w-0 truncate text-headline font-semibold text-foreground">{title}</h3>
        <span className="shrink-0 text-footnote text-muted-foreground">{typeLabel}</span>
        {(actions || onExpand) && (
          <div className="ml-auto flex shrink-0 items-center gap-1 transition-opacity duration-(--duration-fast) focus-within:opacity-100 group-hover/block:opacity-100 [@media(hover:hover)]:opacity-0">
            {actions}
            {onExpand && (
              <IconButton label="Expand to panel" onClick={onExpand} size="sm" variant="secondary" showTooltip>
                <Maximize2 aria-hidden="true" />
              </IconButton>
            )}
          </div>
        )}
      </header>
      <div data-chat-block-body="" className={cn(SECTION_LINE, !flush && CARD_PAD)}>
        {children}
      </div>
      {footer ? <footer className={cn(SECTION_LINE, CARD_PAD, "text-footnote text-muted-foreground")}>{footer}</footer> : null}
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
  const Icon = artifactIcon(type);
  const openLabel = `Open ${title} in panel`;
  return (
    <UnstyledButton
      type="button"
      data-chat-block={type}
      data-hit
      onClick={onOpen}
      aria-label={openLabel}
      className={cn(
        "group/block flex w-full max-w-sm flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:border-border-strong hover:bg-surface-2 ",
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
          Open
          <PanelRightOpen className="icon-sm" aria-hidden="true" />
        </span>
      </span>
    </UnstyledButton>
  );
}
