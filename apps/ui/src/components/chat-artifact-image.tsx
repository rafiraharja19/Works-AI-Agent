import { useState } from "react";
import { Download } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { ChatImageLightbox } from "@/components/chat-image-lightbox";
import { useAiImageUrl } from "@/lib/ai-images";
import { UnstyledButton } from "@/components/ui/unstyled";

type ImageArtifactData = { title?: string; url: string; alt?: string; storage_path?: string };

function isImageArtifact(artifact: Record<string, unknown>): artifact is ImageArtifactData {
  return typeof artifact.url === "string" && artifact.url.length > 0;
}

export function ChatArtifactImage({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // URL bertanda tangan dibuat ulang dari storage_path (artifact baru); artifact lama memakai url apa adanya.
  const src = useAiImageUrl(artifact);

  if (!isImageArtifact(artifact) || !src) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const title =
    typeof artifact.title === "string" && artifact.title
      ? artifact.title
      : t("bot.artifactTypeImage");
  const alt = typeof artifact.alt === "string" && artifact.alt ? artifact.alt : title;

  return (
    <div className="space-y-2">
      <UnstyledButton
        type="button"
        onClick={() => setLightboxOpen(true)}
        className="block w-fit max-w-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          data-image-block
          className="max-h-80 max-w-full rounded-xl border border-border object-contain"
        />
      </UnstyledButton>
      <a
        href={src}
        download
        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border px-2 py-1 text-footnote text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
      >
        <Download className="icon-sm" aria-hidden="true" />
        {t("bot.artifactDownload")}
      </a>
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
