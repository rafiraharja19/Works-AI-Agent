import { useEffect, useState } from "react";
import { CodeView } from "@/components/code-view";
import { useShowLineNumbers } from "@/lib/use-code-theme";
import { AlertTriangle, ArrowLeft, ArrowRight, Clock, ListPlus } from "lucide-react";
import { notify } from "@/lib/notify";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "@/components/ui/carousel";
import { ChatMarkdown } from "@/components/chat-markdown";
import { useI18n } from "@/lib/i18n";
import { quickCreateReminder } from "@/lib/chat-sse";
import { UnstyledButton } from "@/components/ui/unstyled";

/**
 * Kontrol prev/next + dot indicator. Tombol dibuat manual (bukan
 * CarouselPrevious/CarouselNext bawaan, yang meng-hardcode children-nya
 * sendiri jadi tidak bisa disisipi teks) supaya bisa memuat ikon + teks
 * "Kembali"/"Lanjut" sekaligus. Pakai `api` embla langsung (sudah tersedia
 * di ChatArtifactCarousel via useState) -- tidak perlu useCarousel() dari
 * context <Carousel>, jadi komponen ini TIDAK harus jadi descendant-nya.
 */
function CarouselStepControls({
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
    "flex min-h-10 items-center gap-1 rounded-full border border-border bg-surface/90 px-3.5 py-1.5 text-body font-semibold text-foreground transition-colors hover:border-foreground/40 disabled:opacity-40";
  return (
    <div className="mt-3 flex items-center justify-between gap-2">
      <UnstyledButton
        type="button"
        onClick={() => api.scrollPrev()}
        disabled={!api.canScrollPrev()}
        className={controlBtn}
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("bot.carouselPrevLabel")}
      </UnstyledButton>
      <div className="flex items-center gap-1.5">
        {Array.from({ length: count }).map((_, index) => (
          <span
            key={index}
            className={`size-2 rounded-full transition-colors ${index === current ? "bg-accent" : "bg-border"}`}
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
        <ArrowRight className="size-4" aria-hidden="true" />
      </UnstyledButton>
    </div>
  );
}

type CarouselSlideData = {
  title: string;
  content: string;
  stepNumber?: number;
  estimatedTime?: string;
  checklist?: string[];
  warning?: string;
  codeBlock?: string;
};

type CarouselArtifactData = {
  title?: string;
  description?: string;
  slides: CarouselSlideData[];
};

function isCarouselArtifact(artifact: Record<string, unknown>): artifact is CarouselArtifactData {
  return (
    Array.isArray(artifact.slides) &&
    artifact.slides.length > 0 &&
    artifact.slides.every((slide) => {
      if (typeof slide !== "object" || slide === null) return false;
      const s = slide as Record<string, unknown>;
      return typeof s.title === "string" && typeof s.content === "string";
    })
  );
}

export function ChatArtifactCarousel({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  const showLineNumbers = useShowLineNumbers();
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const [count, setCount] = useState(0);
  const [savingTask, setSavingTask] = useState(false);
  const valid = isCarouselArtifact(artifact);
  const slides = valid ? artifact.slides : [];

  useEffect(() => {
    if (!api) return;
    setCount(api.scrollSnapList().length);
    setCurrent(api.selectedScrollSnap());
    api.on("select", () => setCurrent(api.selectedScrollSnap()));
  }, [api]);

  if (!valid) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const handleSaveAsTask = async () => {
    setSavingTask(true);
    try {
      const outcome = await quickCreateReminder({
        title: artifact.title || t("bot.artifactSaveTaskFallbackTitle"),
        detail: artifact.description ?? null,
      });
      if (outcome.status !== "applied") notify.error(outcome.detail || t("bot.artifactSaveTaskFailed"));
    } catch {
      notify.error(t("bot.artifactSaveTaskFailed"));
    } finally {
      setSavingTask(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        {artifact.description ? (
          <p className="min-w-0 flex-1 text-body text-muted-foreground">{artifact.description}</p>
        ) : (
          <span className="flex-1" />
        )}
        <UnstyledButton
          type="button"
          disabled={savingTask}
          onClick={() => void handleSaveAsTask()}
          className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-body text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground disabled:opacity-50"
        >
          <ListPlus className="size-4" aria-hidden="true" />
          {t("bot.artifactSaveTask")}
        </UnstyledButton>
      </div>
      <Carousel setApi={setApi} opts={{ align: "start" }}>
        <CarouselContent>
          {slides.map((slide, index) => (
            <CarouselItem key={index}>
              <div className="space-y-4 rounded-2xl border border-border bg-surface p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-title font-semibold leading-snug text-foreground">{slide.title}</h3>
                  {slide.estimatedTime && (
                    <span className="flex shrink-0 items-center gap-1 text-body text-muted-foreground">
                      <Clock className="size-4" />
                      {slide.estimatedTime}
                    </span>
                  )}
                </div>
                <div className="text-foreground">
                  <ChatMarkdown text={slide.content} />
                </div>
                {slide.checklist && slide.checklist.length > 0 && (
                  <ul className="space-y-2">
                    {slide.checklist.map((item, itemIndex) => (
                      <li key={itemIndex} className="flex items-start gap-2 text-headline">
                        <span
                          className="mt-1 size-4 shrink-0 rounded border border-border"
                          aria-hidden="true"
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
                {slide.warning && (
                  <div className="flex items-start gap-2 rounded-lg border border-status-danger bg-status-danger-bg p-3 text-body text-destructive-text">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    {slide.warning}
                  </div>
                )}
                {slide.codeBlock && (
                  <CodeView code={slide.codeBlock} lineNumbers={showLineNumbers} label={slide.title} className="rounded-lg" />
                )}
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        {/* Prev/next TIDAK lagi absolute di tengah kartu (dulu menimpa teks
            slide yang tinggi/multi-baris) -- dipindah ke baris kontrol di
            bawah, sejajar dengan dot indicator, plus keterangan teks. */}
        <CarouselStepControls api={api} count={count} current={current} />
      </Carousel>
      {count > 0 && (
        <p className="text-center text-footnote text-muted-foreground">
          {t("bot.artifactCarouselStep", { current: String(current + 1), total: String(count) })}
        </p>
      )}
    </div>
  );
}
