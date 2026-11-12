import { useState } from "react";
import { ImageOff } from "lucide-react";
import { ChatImageLightbox } from "@/components/chat-image-lightbox";
import { ChatBlockPreview } from "@/components/chat-block";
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
  file: "bot.artifactTypeFile",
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

  return <ChatBlockPreview type={type} title={title} typeLabel={typeLabel} onOpen={onOpen} />;
}

function ImageThumbnailCard({
  artifact,
  title,
  typeLabel,
  openLabel,
}: {
  artifact: Record<string, unknown>;
  title: string;
  typeLabel: string;
  openLabel: string;
  onOpen: () => void;
}) {
  const src = useAiImageUrl(artifact);
  const alt = typeof artifact.alt === "string" && artifact.alt ? artifact.alt : title;
  const [lightboxOpen, setLightboxOpen] = useState(false);
  if (!src) {
    return (
      <span className="flex h-24 w-full max-w-sm items-center justify-center rounded-xl border border-border bg-surface-2 text-muted-foreground">
        <ImageOff className="size-6" aria-hidden="true" />
      </span>
    );
  }
  // Ukuran asli, tanpa potong: w-auto + max-w-full tidak pernah memperbesar gambar.
  return (
    <div className="min-w-0 space-y-1">
      <UnstyledButton
        type="button"
        onClick={() => setLightboxOpen(true)}
        aria-label={openLabel}
        className="block w-fit max-w-full rounded-xl"
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          data-image-block
          className="block h-auto w-auto max-w-full rounded-xl border border-border"
        />
      </UnstyledButton>
      <p className="text-caption text-muted-foreground">
        <span className="font-semibold text-foreground">{title}</span> · {typeLabel}
      </p>
      {lightboxOpen && (
        <ChatImageLightbox
          images={[{ image_url: src, title }]}
          index={0}
          onIndexChange={() => undefined}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
