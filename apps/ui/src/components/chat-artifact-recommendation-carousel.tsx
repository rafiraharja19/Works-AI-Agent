import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@/components/ui/carousel";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

type RecommendationItemData = {
  name: string;
  subtitle?: string;
  url?: string;
  blurb: string;
};

type RecommendationCarouselArtifactData = {
  items: RecommendationItemData[];
};

function isRecommendationCarouselArtifact(
  artifact: Record<string, unknown>,
): artifact is RecommendationCarouselArtifactData {
  return (
    Array.isArray(artifact.items) &&
    artifact.items.length > 0 &&
    artifact.items.every((item) => {
      if (typeof item !== "object" || item === null) return false;
      const i = item as Record<string, unknown>;
      return typeof i.name === "string" && typeof i.blurb === "string";
    })
  );
}

function RecommendationCarouselControls({
  api,
  count,
  current,
}: {
  api: CarouselApi;
  count: number;
  current: number;
}) {
  const { t } = useI18n();
  if (count <= 1 || !api) return null;
  const controlBtn =
    "flex items-center gap-1 rounded-full border border-border bg-surface/90 px-2.5 py-1 text-footnote font-semibold text-foreground transition-colors hover:border-accent disabled:opacity-40";
  return (
    <div className="mt-3 flex items-center justify-between gap-2">
      <UnstyledButton
        type="button"
        onClick={() => api.scrollPrev()}
        disabled={!api.canScrollPrev()}
        className={controlBtn}
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {t("bot.carouselPrevLabel")}
      </UnstyledButton>
      <div className="flex items-center gap-1.5">
        {Array.from({ length: count }).map((_, index) => (
          <span
            key={index}
            className={`size-1.5 rounded-full transition-colors ${index === current ? "bg-accent" : "bg-border"}`}
          />
        ))}
      </div>
      <UnstyledButton
        type="button"
        onClick={() => api.scrollNext()}
        disabled={!api.canScrollNext()}
        className={controlBtn}
      >
        {t("bot.carouselNextLabel")}
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </UnstyledButton>
    </div>
  );
}

export function ChatArtifactRecommendationCarousel({
  artifact,
}: {
  artifact: Record<string, unknown>;
}) {
  const { t } = useI18n();
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const [count, setCount] = useState(0);
  const valid = isRecommendationCarouselArtifact(artifact);
  const items = valid ? artifact.items : [];

  useEffect(() => {
    if (!api) return;
    setCount(api.scrollSnapList().length);
    setCurrent(api.selectedScrollSnap());
    api.on("select", () => setCurrent(api.selectedScrollSnap()));
  }, [api]);

  if (!valid) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  return (
    <div className="space-y-3">
      <Carousel setApi={setApi} opts={{ align: "start" }}>
        <CarouselContent>
          {items.map((item, index) => (
            <CarouselItem key={index}>
              <div className="space-y-2 rounded-lg bg-surface-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-body font-semibold text-foreground">{item.name}</h3>
                    {item.subtitle && (
                      <p className="text-footnote text-muted-foreground">{item.subtitle}</p>
                    )}
                  </div>
                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-border px-2 py-1 text-footnote text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      {t("bot.artifactFeaturedCardVisit")}
                    </a>
                  )}
                </div>
                <p className="text-body leading-relaxed text-foreground">{item.blurb}</p>
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <RecommendationCarouselControls api={api} count={count} current={current} />
      </Carousel>
      {count > 0 && (
        <p className="text-center text-footnote text-muted-foreground">
          {t("bot.artifactRecommendationStep", { current: String(current + 1), total: String(count) })}
        </p>
      )}
    </div>
  );
}
