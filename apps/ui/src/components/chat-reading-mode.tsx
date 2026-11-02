import { useId, useRef, useState, type CSSProperties } from "react";
import { BookOpen, Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/icon-button";
import { useI18n } from "@/lib/i18n";
import { buildConversationExport, downloadExport } from "@/lib/chat-export";
import type { ChatMessage } from "@/lib/chat/types";
import { SectionActionsContext } from "@/lib/chat/section-context";
import { ChatSegmentList } from "@/components/chat-segment-list";
import { ChatResponseToc } from "@/components/chat-response-toc";
import { ChatExportDialog } from "@/components/chat-export-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UnstyledButton } from "@/components/ui/unstyled";

export type ReadingMessage = Pick<
  ChatMessage,
  "id" | "text" | "artifacts" | "protocolVersion" | "webSources" | "images"
> & { createdAt?: number; segments?: unknown };
const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border px-3 text-body text-foreground hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const READING_STYLES = `@media (prefers-reduced-motion: reduce) {
  [data-chat-reading] { animation: none !important; transition: none !important; }
}
@media print {
  body > *:not([data-chat-reading]) { display: none !important; }
  [data-chat-reading] { position: static !important; transform: none !important; width: 100% !important; max-width: none !important; height: auto !important; max-height: none !important; overflow: visible !important; display: block !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; }
  [data-chat-reading] [data-reading-controls], [data-chat-reading] [data-chat-toc], [data-chat-reading] > button { display: none !important; }
  [data-chat-reading] [data-reading-scroll] { overflow: visible !important; height: auto !important; }
}`;

export function ChatReadingMode({ message, open: controlledOpen, onOpenChange, hideTrigger = false }: { message: ReadingMessage; /** Dikendalikan dari luar (menu ⋯ percakapan, 14b.5g). */ open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean }) {
  const { t, lang } = useI18n();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (next: boolean) => {
    setInnerOpen(next);
    onOpenChange?.(next);
  };
  const [snapshot, setSnapshot] = useState(message);
  const [fontSize, setFontSize] = useState(18);
  const [exportOpen, setExportOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const exportRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const readingId = useId();
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) setSnapshot(message);
          else setExportOpen(false);
          setOpen(next);
        }}
      >
        {hideTrigger ? null : (
          <DialogTrigger asChild>
            {/* Ikon di baris aksi jawaban (sejajar salin/dengarkan/suka), bukan tombol teks di atas jawaban. */}
            <IconButton
              ref={triggerRef}
              label={t("bot.reading.open")}
              showTooltip
              className="hover:bg-surface-2 hover:text-foreground"
            >
              <BookOpen aria-hidden="true" />
            </IconButton>
          </DialogTrigger>
        )}
        <DialogContent
          data-chat-reading=""
          className="inset-0 left-0 top-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-3 rounded-none p-4 motion-reduce:animate-none sm:rounded-none sm:p-6"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus({ preventScroll: true });
          }}
        >
          <style>{READING_STYLES}</style>
          <DialogTitle className="pr-10">{t("bot.reading.title")}</DialogTitle>
          <DialogDescription className="sr-only">{t("bot.reading.description")}</DialogDescription>
          <div data-reading-controls="" className="flex flex-wrap items-center gap-2">
            <fieldset className="flex min-w-0 flex-wrap items-center gap-1">
              <legend className="sr-only">{t("bot.reading.fontSize")}</legend>
              {[16, 18, 20].map((size) => (
                <UnstyledButton
                  key={size}
                  type="button"
                  aria-label={t("bot.reading.fontOption", { size })}
                  aria-pressed={fontSize === size}
                  className={`${button} ${fontSize === size ? "bg-surface-2" : ""}`}
                  onClick={() => setFontSize(size)}
                >
                  {size}
                </UnstyledButton>
              ))}
            </fieldset>
            <UnstyledButton
              ref={exportRef}
              type="button"
              className={button}
              onClick={() => setExportOpen(true)}
            >
              <Download className="size-4" aria-hidden="true" />
              {t("bot.reading.export")}
            </UnstyledButton>
            <UnstyledButton type="button" className={button} onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden="true" />
              {t("bot.reading.print")}
            </UnstyledButton>
          </div>
          <div
            data-reading-scroll=""
            className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
          >
            <div className="mx-auto max-w-4xl space-y-4">
              <ChatResponseToc
                containerRef={contentRef}
                messageId={`${snapshot.id}-reading-${readingId}`}
                active
                contentKey={`${lang}:${snapshot.text}`}
                segmentsKey={snapshot.segments}
                reduceMotion
              />
              <div
                ref={contentRef}
                style={{ "--reading-font-size": `${fontSize}px` } as CSSProperties}
                className="[&_[data-chat-md]]:text-[length:var(--reading-font-size)]"
              >
                <SectionActionsContext.Provider value={null}>
                  <ChatSegmentList
                    message={snapshot}
                    pending
                    readOnly
                    reduceMotion
                    onSend={() => {}}
                    onOpenPanel={() => {}}
                    onRespondToAction={async () => ({ ok: false })}
                  />
                </SectionActionsContext.Provider>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ChatExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        onReturnFocus={() => exportRef.current?.focus({ preventScroll: true })}
        onDownload={(format) => {
          try {
            downloadExport(
              buildConversationExport(
                t("bot.reading.exportTitle"),
                [
                  {
                    role: "assistant",
                    content: snapshot.text,
                    created_at: new Date(snapshot.createdAt ?? Date.now()).toISOString(),
                    segments: snapshot.segments,
                    response_protocol_version: snapshot.protocolVersion,
                    artifacts: snapshot.artifacts,
                    web_sources: snapshot.webSources,
                  },
                ],
                lang,
                format,
              ),
            );
          } catch {
            toast.error(t("bot.exportConversationFailed"));
          }
        }}
      />
    </>
  );
}
