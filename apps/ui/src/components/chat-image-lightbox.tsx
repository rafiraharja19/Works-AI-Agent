import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { useI18n } from "@/lib/i18n";
import { domainInitial, faviconUrl, faviconsAvailable } from "@/lib/favicon-cache";
import type { ImageResult } from "@/lib/chat-sse";
import { UnstyledButton } from "@/components/ui/unstyled";

export type LightboxImage = Pick<ImageResult, "image_url"> &
  Partial<Pick<ImageResult, "title" | "source_domain" | "source_url">>;

export function ChatImageLightbox({
  images,
  index,
  onIndexChange,
  onClose,
}: {
  images: LightboxImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const image = images[index];

  useModalPanelFocus({
    active: true,
    modal: true,
    containerRef: dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onIndexChange((index - 1 + images.length) % images.length);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        onIndexChange((index + 1) % images.length);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [index, images.length, onIndexChange]);

  if (!image) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={image.title || t("bot.imageGalleryView")}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <UnstyledButton
        ref={closeButtonRef}
        type="button"
        aria-label={t("bot.imageLightboxClose")}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <X className="size-5" aria-hidden="true" />
      </UnstyledButton>

      {images.length > 1 && (
        <UnstyledButton
          type="button"
          aria-label={t("bot.imageLightboxPrev")}
          onClick={(event) => {
            event.stopPropagation();
            onIndexChange((index - 1 + images.length) % images.length);
          }}
          className="absolute left-4 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </UnstyledButton>
      )}

      <div
        className="flex max-h-full max-w-full flex-col items-center gap-3 px-12"
        onClick={(event) => event.stopPropagation()}
      >
        <img
          src={image.image_url}
          alt={image.title}
          className="max-h-[75vh] max-w-full rounded-lg object-contain"
        />
        <div className="flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-3 py-2 text-footnote text-foreground">
          <span>
            {index + 1} / {images.length}
          </span>
          {image.source_url && image.source_domain && (
            <>
              {faviconsAvailable() ? (
                <img src={faviconUrl(image.source_domain)} alt="" className="size-3.5 rounded-sm" />
              ) : (
                <span aria-hidden="true" className="inline-flex size-3.5 items-center justify-center rounded-sm bg-surface-2 text-caption font-semibold text-muted-foreground">
                  {domainInitial(image.source_domain)}
                </span>
              )}
              <span className="break-all text-muted-foreground">{image.source_domain}</span>
              <a
                href={image.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center gap-1 text-accent-link underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                {t("bot.imageGalleryOpenSource")}
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </>
          )}
        </div>
      </div>

      {images.length > 1 && (
        <UnstyledButton
          type="button"
          aria-label={t("bot.imageLightboxNext")}
          onClick={(event) => {
            event.stopPropagation();
            onIndexChange((index + 1) % images.length);
          }}
          className="absolute right-4 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </UnstyledButton>
      )}
    </div>
  );
}
