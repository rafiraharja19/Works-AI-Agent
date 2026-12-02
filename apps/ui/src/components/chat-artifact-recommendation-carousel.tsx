import { CAROUSEL_ROOT, CAROUSEL_SECTION, CarouselFooter, useCarouselPosition } from "@/components/chat-artifact-carousel";
import { Carousel, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { Button } from "@/components/ui/button";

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

export function ChatArtifactRecommendationCarousel({
  artifact,
}: {
  artifact: Record<string, unknown>;
}) {
  const { api, setApi, current, count } = useCarouselPosition();

  if (!isRecommendationCarouselArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  return (
    <div className={CAROUSEL_ROOT}>
      <Carousel setApi={setApi} opts={{ align: "start" }}>
        <CarouselContent className="ml-0">
          {artifact.items.map((item, index) => (
            <CarouselItem key={index} className="pl-0" inert={index !== current}>
              <div data-carousel-slide="" className={CAROUSEL_SECTION}>
                <h3 className="text-headline font-semibold text-foreground">{item.name}</h3>
                {item.subtitle && <p data-carousel-meta="" className="text-footnote text-muted-foreground">{item.subtitle}</p>}
                <p data-carousel-blurb="" className="mt-1 text-body leading-normal text-foreground">{item.blurb}</p>
                {item.url && (
                  <Button asChild variant="secondary" size="sm" className="mt-2">
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      <span>
                        Visit <span aria-hidden="true">↗</span>
                      </span>
                    </a>
                  </Button>
                )}
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselFooter api={api} count={count} current={current} />
      </Carousel>
    </div>
  );
}
