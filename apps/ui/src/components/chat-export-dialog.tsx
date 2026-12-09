import { useEffect, useRef, useState } from "react";
import { Download, FileCode2, FileText, FileType, Loader2 } from "lucide-react";
import { apiJson } from "@/lib/api";
import { buildConversationExport, exportConversationFilename, type ConversationExportFormat } from "@/lib/chat-export";
import { listMessages } from "@/lib/conversations";
import { SaveMenu } from "@/components/files/save-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";

type Chapter = { message_id: string; title: string };
type Rows = Awaited<ReturnType<typeof listMessages>>;

type ChatExportDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string | null;
  title: string | null;
  onReturnFocus?: () => void;
};

type DialogFormat = ConversationExportFormat | "pdf";
const FORMATS = [
  { value: "markdown", icon: FileText, ext: ".md", name: "Markdown", hint: "Plain text with headings, easy to edit" },
  { value: "pdf", icon: FileType, ext: ".pdf", name: "PDF", hint: "Fixed layout, good for sharing and printing" },
  { value: "html", icon: FileCode2, ext: ".html", name: "HTML", hint: "One page you can open in any browser" },
] as const;
const optionClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-control border-hairline px-3 py-1.5 text-callout hover:bg-surface";
const numberClass =
  "w-14 min-h-8 rounded-control border-hairline-strong bg-background px-2 text-center text-callout text-foreground";

/** Dialog Export (L0.7/L3.15): memuat pesan + chapter sendiri, membangun berkas di klien, tanpa mengirim ke backend. */
export function ChatExportDialog({ open, onOpenChange, conversationId, title, onReturnFocus }: ChatExportDialogProps) {
  const [format, setFormat] = useState<DialogFormat>("markdown");
  const [useChapters, setUseChapters] = useState(true);
  const [scope, setScope] = useState<"all" | "range">("all");
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);
  const [rows, setRows] = useState<Rows>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || !conversationId) return;
    setFormat("markdown");
    setUseChapters(true);
    setScope("all");
    setFailed(false);
    setRows([]);
    setChapters([]);
    let live = true;
    void listMessages(conversationId)
      .then((list) => {
        if (!live) return;
        setRows(list);
        setFrom(1);
        setTo(list.length || 1);
      })
      .catch(() => live && setFailed(true));
    apiJson<{ chapters: Chapter[] }>(`/api/conversations/${encodeURIComponent(conversationId)}/chapters`)
      .then((data) => live && setChapters(data.chapters))
      .catch(() => {}); // tanpa chapter pun ekspor tetap jalan
    return () => {
      live = false;
    };
  }, [open, conversationId]);

  // PDF hanya di aplikasi desktop (proses utama yang mencetak).
  const formats = FORMATS.filter((f) => f.value !== "pdf" || !!window.works?.desktop?.exportPdf);
  const total = rows.length;
  const hasChapters = chapters.some((c) => rows.some((r) => r.id === c.message_id));
  const rangeValid = scope === "all" || (from >= 1 && to >= from && to <= total);
  const clamp = (value: string) => Math.min(Math.max(Number(value) || 1, 1), Math.max(total, 1));

  const buildExport = () =>
    buildConversationExport(title || "New chat", rows, format === "pdf" ? "html" : format, {
      chapters: useChapters && hasChapters ? chapters : undefined,
      range: scope === "range" ? { from, to } : undefined,
    });

  const exportBlob = async () => {
    const exported = buildExport();
    return new Blob([exported.content], { type: exported.mime });
  };

  const handlePdfDownload = async () => {
    if (busy || total === 0 || !rangeValid) return;
    setBusy(true);
    setFailed(false);
    try {
      const exported = buildExport();
      // PDF dibuat proses utama Electron: dialog simpan sistem, lalu printToPDF. Dibatalkan = dialog tetap terbuka, tanpa galat.
      const result = await window.works?.desktop?.exportPdf?.({ html: exported.content, filename: exported.filename });
      if (!result?.saved) return;
      onOpenChange(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[480px] gap-0 p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          firstRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!onReturnFocus) return;
          event.preventDefault();
          window.setTimeout(onReturnFocus, 0);
        }}
      >
        <DialogHeader className="px-4 pt-4 pb-3">
          <DialogTitle className="text-headline">Export chat</DialogTitle>
          <DialogDescription className="text-footnote">
            {`Download “${title || "New chat"}” as a file. Nothing leaves your computer.`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 px-4 pb-3">
          {failed ? (
            <div role="alert" className="flex items-center gap-2 rounded-control border border-status-danger bg-status-danger-bg px-3 py-2 text-footnote text-foreground">
              {"Couldn't create the file. Try again, or pick another format."}
            </div>
          ) : null}
          <fieldset>
            <legend className="mb-1.5 text-footnote font-semibold text-muted-foreground">Format</legend>
            <RadioGroup value={format} onValueChange={(v) => setFormat(v as DialogFormat)} aria-label="Format" className="gap-1.5">
              {formats.map(({ value, icon: Icon, ext, name, hint }, index) => (
                <label key={value} className={optionClass}>
                  <RadioGroupItem ref={index === 0 ? firstRef : undefined} value={value} aria-label={name} />
                  <Icon className="icon-md text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">
                    {name}
                    <small className="block text-footnote text-muted-foreground">{hint}</small>
                  </span>
                  <span className="rounded-full border-hairline px-2 text-caption text-muted-foreground">{ext}</span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>
          <Checkbox
            checked={useChapters && hasChapters}
            disabled={!hasChapters}
            onChange={setUseChapters}
            label={
              <span>
                Use chapters as headings
                <small className="block text-footnote text-muted-foreground">
                  {hasChapters ? "Pinned chapters become headings in the file." : "This chat has no pinned chapters yet."}
                </small>
              </span>
            }
          />
          <div>
            <div className="flex items-center justify-between gap-2 text-callout">
              <span className="text-muted-foreground">{scope === "all" ? `Whole chat (${total} ${total === 1 ? "message" : "messages"})` : "Part of the chat"}</span>
              <Button variant="plain" size={24} aria-expanded={scope === "range"} onClick={() => setScope(scope === "all" ? "range" : "all")}>
                {scope === "all" ? "Choose a range…" : "Use the whole chat"}
              </Button>
            </div>
            {scope === "range" ? (
              <div className="mt-2 flex items-center gap-2 text-callout text-muted-foreground">
                From message
                <input type="number" min={1} max={total} value={from} aria-label="From message" onChange={(e) => setFrom(clamp(e.target.value))} className={numberClass} />
                to
                <input type="number" min={1} max={total} value={to} aria-label="to" onChange={(e) => setTo(clamp(e.target.value))} className={numberClass} />
                {`of ${total}`}
              </div>
            ) : null}
          </div>
        </div>
        <DialogFooter className="border-t-[0.5px] border-border px-4 py-3">
          <Button variant="secondary" size={24} disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {format === "pdf" ? (
            <Button variant="primary" size={24} disabled={busy || total === 0 || !rangeValid} onClick={() => void handlePdfDownload()}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
              {busy ? "Exporting…" : "Download"}
            </Button>
          ) : (
            <SaveMenu
              getBlob={exportBlob}
              name={exportConversationFilename(title || "New chat", format)}
              disabled={busy || total === 0 || !rangeValid}
              onSaved={() => onOpenChange(false)}
            >
              {({ busy: saving }) => (
                <Button variant="primary" size={24} disabled={busy || saving || total === 0 || !rangeValid}>
                  {busy || saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
                  {busy || saving ? "Exporting…" : "Download"}
                </Button>
              )}
            </SaveMenu>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
