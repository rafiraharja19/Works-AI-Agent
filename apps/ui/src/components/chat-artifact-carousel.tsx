import { useEffect, useState, type ReactNode } from "react";
import { CodeView } from "@/components/code-view";
import { useShowLineNumbers } from "@/lib/use-code-theme";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { notify } from "@/lib/notify";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "@/components/ui/carousel";
import { ChatMarkdown } from "@/components/chat-markdown";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { quickCreateReminder } from "@/lib/chat-sse";

/** Bagian kartu menempel tepi (mockup `.ab .sec`): membatalkan padding isi ChatBlock; tiap bagian memberi padding sendiri. */
export const CAROUSEL_ROOT = "-mx-(--card-pad-x) -my-(--card-pad-y)";
export const CAROUSEL_SECTION = "px-(--card-pad-x) py-(--card-pad-y)";

/** State posisi slide dari api embla. */
export function useCarouselPosition() {
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!api) return;
    setCount(api.scrollSnapList().length);
    setCurrent(api.selectedScrollSnap());
    api.on("select", () => setCurrent(api.selectedScrollSnap()));
  }, [api]);
  return { api, setApi, current, count };
}

/** Kaki kartu: ← "N of M" →, aksi opsional di kanan (mockup `.ab .foot`). Harus di dalam `<Carousel>` agar tombol panah papan ketik bekerja. */
export function CarouselFooter({ api, count, current, children }: { api: CarouselApi; count: number; current: number; children?: ReactNode }) {
  const nav = count > 1 && api;
  if (!nav && !children) return null;
  return (
    <div data-carousel-foot="" className={`flex items-center gap-2 border-t-[0.5px] border-border ${CAROUSEL_SECTION}`}>
      {nav && (
        <>
          <IconButton label="Back" size="sm" variant="secondary" onClick={() => api.scrollPrev()} disabled={current === 0}>
            <ArrowLeft aria-hidden="true" />
          </IconButton>
          <span data-carousel-count="" className="text-footnote tabular-nums text-muted-foreground">
            {`${String(current + 1)} of ${String(count)}`}
          </span>
          <IconButton label="Next" size="sm" variant="secondary" onClick={() => api.scrollNext()} disabled={current === count - 1}>
            <ArrowRight aria-hidden="true" />
          </IconButton>
        </>
      )}
      {children && <div className="ml-auto">{children}</div>}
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

function slideMeta(slide: CarouselSlideData, index: number): string {
  const step = `Step ${String(slide.stepNumber ?? index + 1)}`;
  const time = slide.estimatedTime?.trim();
  if (!time) return step;
  return `${step} · ${/^\d/.test(time) ? "~" : ""}${time}`;
}

export function ChatArtifactCarousel({ artifact }: { artifact: Record<string, unknown> }) {
  const showLineNumbers = useShowLineNumbers();
  const { api, setApi, current, count } = useCarouselPosition();
  const [savingTask, setSavingTask] = useState(false);
  // Centang hanya keadaan tampilan: kosong saat kartu dibuat, tidak disimpan dan tidak dikirim ke model.
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  if (!isCarouselArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  const handleSaveAsTask = async () => {
    setSavingTask(true);
    try {
      const outcome = await quickCreateReminder({
        title: artifact.title || "Plan from Works",
        detail: artifact.description ?? null,
      });
      if (outcome.status !== "applied") notify.error(outcome.detail || "Could not save as a task.");
    } catch {
      notify.error("Could not save as a task.");
    } finally {
      setSavingTask(false);
    }
  };

  return (
    <div className={CAROUSEL_ROOT}>
      {artifact.description && (
        <p data-carousel-desc="" className={`border-b-[0.5px] border-border text-footnote text-muted-foreground ${CAROUSEL_SECTION}`}>
          {artifact.description}
        </p>
      )}
      <Carousel setApi={setApi} opts={{ align: "start" }}>
        <CarouselContent className="ml-0">
          {artifact.slides.map((slide, index) => (
            <CarouselItem key={index} className="pl-0" inert={index !== current}>
              <div data-carousel-slide="" className={CAROUSEL_SECTION}>
                <p data-carousel-meta="" className="text-footnote text-muted-foreground">
                  {slideMeta(slide, index)}
                </p>
                <h3 className="mt-0.5 text-headline font-semibold text-foreground">{slide.title}</h3>
                <div className="mt-1 text-foreground [--chat-body-leading:1.5] [--chat-body-size:var(--text-body)] [--font-response:var(--font-sans)]">
                  <ChatMarkdown text={slide.content} />
                </div>
                {slide.checklist && slide.checklist.length > 0 && (
                  <ul className="mt-1">
                    {slide.checklist.map((item, itemIndex) => {
                      const key = `${String(index)}-${String(itemIndex)}`;
                      const done = checked[key] ?? false;
                      return (
                        <li key={itemIndex} className="mt-1">
                          <Checkbox
                            checked={done}
                            onChange={(value) => setChecked((prev) => ({ ...prev, [key]: value }))}
                            label={<span className={done ? "text-muted-foreground line-through" : "text-foreground"}>{item}</span>}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
                {slide.warning && (
                  <div data-carousel-warning="" className="mt-2 rounded-control bg-status-warning-bg px-2.5 py-2 text-footnote text-status-warning-text">
                    {slide.warning}
                  </div>
                )}
                {slide.codeBlock && (
                  <CodeView code={slide.codeBlock} variant="compact" lineNumbers={showLineNumbers} label={slide.title} className="mt-2! rounded-control" />
                )}
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselFooter api={api} count={count} current={current}>
          <Button variant="secondary" size="sm" disabled={savingTask} onClick={() => void handleSaveAsTask()}>
            Save as task
          </Button>
        </CarouselFooter>
      </Carousel>
    </div>
  );
}
