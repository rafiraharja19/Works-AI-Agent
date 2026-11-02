import { useEffect, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import type { ConversationExportFormat } from "@/lib/chat-export";
import { useI18n } from "@/lib/i18n";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";

type ChatExportDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownload: (format: ConversationExportFormat) => Promise<void> | void;
  onReturnFocus?: () => void;
};

export function ChatExportDialog({
  open,
  onOpenChange,
  onDownload,
  onReturnFocus,
}: ChatExportDialogProps) {
  const { t } = useI18n();
  const [format, setFormat] = useState<ConversationExportFormat>("markdown");
  const [downloading, setDownloading] = useState(false);
  const markdownRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) setFormat("markdown");
  }, [open]);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await onDownload(format);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          markdownRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!onReturnFocus) return;
          event.preventDefault();
          window.setTimeout(onReturnFocus, 0);
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("bot.exportConversationDialogTitle")}</DialogTitle>
          <DialogDescription>{t("bot.exportConversationDialogDescription")}</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-3">
          <legend className="text-body font-semibold text-foreground">{t("bot.exportFormat")}</legend>
          <RadioGroup
            value={format}
            onValueChange={(value) => setFormat(value as ConversationExportFormat)}
            aria-label={t("bot.exportFormat")}
            className="gap-2"
          >
            <label className="flex min-h-8 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-body hover:bg-surface-2">
              <RadioGroupItem
                ref={markdownRef}
                value="markdown"
                aria-label={t("bot.exportMarkdown")}
              />
              <span>{t("bot.exportMarkdown")}</span>
            </label>
            <label className="flex min-h-8 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-body hover:bg-surface-2">
              <RadioGroupItem value="text" aria-label={t("bot.exportPlainText")} />
              <span>{t("bot.exportPlainText")}</span>
            </label>
          </RadioGroup>
        </fieldset>
        <DialogFooter>
          <UnstyledButton
            type="button"
            disabled={downloading}
            onClick={() => onOpenChange(false)}
            className={buttonVariants({ variant: "secondary", size: "sm", className: "min-h-8" })}
          >
            {t("common.cancel")}
          </UnstyledButton>
          <UnstyledButton
            type="button"
            disabled={downloading}
            onClick={() => void handleDownload()}
            className={buttonVariants({ variant: "primary", size: "sm", className: "min-h-8" })}
          >
            {downloading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            {downloading ? t("bot.exportingConversation") : t("bot.exportDownload")}
          </UnstyledButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
