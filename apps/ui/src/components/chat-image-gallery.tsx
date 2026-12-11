import { useState } from "react";
import type { ImageResult } from "@/lib/chat-sse";
import { ChatImageLightbox } from "@/components/chat-image-lightbox";
import { UnstyledButton } from "@/components/ui/unstyled";

const MAX_VISIBLE = 3;

const GRID_COLS_CLASS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
};

export function ChatImageGallery({ images }: { images: ImageResult[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(() => new Set());

  if (images.length === 0) return null;

  const availableImages = images.filter((image) => !failedImageUrls.has(image.image_url));
  if (availableImages.length === 0) {
    // Semua gagal dimuat: paling sering CSP memblokir gambar web (Settings > Desktop, default mati).
    return (
      <p data-image-blocked className="text-footnote text-muted-foreground">
        Images blocked: enable “Show images from the web in answers” in Settings &gt; Desktop.
      </p>
    );
  }

  const visible = availableImages.slice(0, MAX_VISIBLE);
  const remaining = availableImages.length - visible.length;

  const markImageAsFailed = (imageUrl: string) => {
    setFailedImageUrls((current) => {
      if (current.has(imageUrl)) return current;
      const next = new Set(current);
      next.add(imageUrl);
      return next;
    });
  };

  return (
    <>
      <div className={`grid gap-2 ${GRID_COLS_CLASS[visible.length]}`}>
        {visible.map((image, index) => {
          const isLastWithMore = index === visible.length - 1 && remaining > 0;
          return (
            <UnstyledButton
              key={image.image_url}
              type="button"
              onClick={() => setActiveIndex(index)}
              aria-label={`${"View image"}: ${image.title}`}
              className="relative aspect-square overflow-hidden rounded-xl transition-shadow duration-(--duration-fast) ease-(--ease-standard) hover:z-(--z-raised) hover:shadow-popover"
            >
              <img
                src={image.thumbnail_url}
                alt={image.title}
                className="size-full object-cover"
                referrerPolicy="no-referrer"
                decoding="async"
                onError={() => markImageAsFailed(image.image_url)}
              />
              {isLastWithMore && (
                <span className="absolute inset-0 flex items-center justify-center bg-[var(--overlay)] text-title font-semibold text-white">
                  {`+${String(remaining)}`}
                </span>
              )}
            </UnstyledButton>
          );
        })}
      </div>
      {activeIndex !== null && (
        <ChatImageLightbox
          images={availableImages}
          index={activeIndex}
          onIndexChange={setActiveIndex}
          onClose={() => setActiveIndex(null)}
        />
      )}
    </>
  );
}
