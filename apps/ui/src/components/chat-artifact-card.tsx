import { AppWindow, ImageOff, PanelRightOpen } from "lucide-react";
import { useAiImageUrl } from "@/lib/ai-images";
import { useI18n, type Translate, type TranslationKey } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

const ARTIFACT_TYPE_KEYS: Record<string, TranslationKey> = {
  carousel: "bot.artifactTypeCarousel",
  table: "bot.artifactTypeTable",
  diagram: "bot.artifactTypeDiagram",
  document: "bot.artifactTypeDocument",
  "web-app": "bot.artifactTypeWebApp",
  image: "bot.artifactTypeImage",
  action: "bot.artifactTypeAction",
  "featured-card": "bot.artifactTypeFeaturedCard",
  "comparison-card": "bot.artifactTypeComparisonCard",
  "options-card": "bot.artifactTypeOptionsCard",
  recipe: "bot.artifactTypeRecipe",
  chart: "bot.artifactTypeChart",
  "recommendation-carousel": "bot.artifactTypeRecommendationCarousel",
  quiz: "bot.artifactTypeQuiz",
  "kpi-card": "bot.artifactTypeKpiCard",
  progress: "bot.artifactTypeProgress",
  status: "bot.artifactTypeStatus",
  audio: "bot.artifactTypeAudio",
  "parametric-chart": "bot.artifactTypeParametricChart",
};

export function artifactTypeLabel(type: string, t: Translate): string {
  const key = ARTIFACT_TYPE_KEYS[type] ?? "bot.artifactTypeDefault";
  return t(key);
}

/**
 * Kartu jalan pintas ke panel untuk artifact yang tidak dirender penuh di kolom chat (Phase 307). Gambar tampil sebagai
 * thumbnail (pratinjau isi, klik membuka lightbox di panel); tipe lain tetap kartu ringkas dengan ikon yang sesuai.
 */
export function ChatArtifactCard({
  artifact,
  onOpen,
}: {
  artifact: Record<string, unknown>;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const type = typeof artifact.type === "string" ? artifact.type : "";
  const title =
    typeof artifact.title === "string" && artifact.title
      ? artifact.title
      : artifactTypeLabel(type, t);
  const typeLabel = artifactTypeLabel(type, t);
  const openLabel = t("bot.artifactOpenNamed", { title });

  if (type === "image") {
    return <ImageThumbnailCard artifact={artifact} title={title} typeLabel={typeLabel} openLabel={openLabel} onOpen={onOpen} />;
  }

  const Icon = type === "web-app" ? AppWindow : PanelRightOpen;
  return (
    <UnstyledButton
      type="button"
      onClick={onOpen}
      aria-label={openLabel}
      className="group flex w-full max-w-sm items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left transition-[border-color,background-color] duration-(--duration-fast) ease-(--ease-standard) hover:border-accent hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent-link">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold text-foreground">{title}</span>
        <span className="block font-mono text-footnote uppercase tracking-wide text-muted-foreground">{typeLabel}</span>
      </span>
      <PanelRightOpen
        className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      />
    </UnstyledButton>
  );
}

function ImageThumbnailCard({
  artifact,
  title,
  typeLabel,
  openLabel,
  onOpen,
}: {
  artifact: Record<string, unknown>;
  title: string;
  typeLabel: string;
  openLabel: string;
  onOpen: () => void;
}) {
  const src = useAiImageUrl(artifact);
  const alt = typeof artifact.alt === "string" && artifact.alt ? artifact.alt : title;
  return (
    <UnstyledButton
      type="button"
      onClick={onOpen}
      aria-label={openLabel}
      className="group relative block w-full max-w-sm overflow-hidden rounded-xl border border-border bg-surface text-left transition-[border-color] duration-(--duration-fast) ease-(--ease-standard) hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className="relative block aspect-[16/10] w-full bg-surface-2">
        {src ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-6" aria-hidden="true" />
          </span>
        )}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-8">
          <span className="min-w-0">
            <span className="block truncate text-body font-semibold text-white">{title}</span>
            <span className="block font-mono text-caption uppercase tracking-wide text-white/80">{typeLabel}</span>
          </span>
          <PanelRightOpen
            className="size-4 shrink-0 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          />
        </span>
      </span>
    </UnstyledButton>
  );
}
