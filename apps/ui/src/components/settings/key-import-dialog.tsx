import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { textareaClass } from "@/components/kit";
import { describeError } from "@/lib/describe-error";
import { KeyLimitError, providersApi, type KeyImportCounts, type Provider, type ProviderKind } from "@/lib/settings-api";
import { ProviderLogo } from "@/components/provider-logo";

export const MAX_PROVIDER_KEYS = 50;
export const MAX_IMPORT_CHARS = 128 * 1024;

/** Pola validasi kunci per kind, sama persis dengan `provider_admin.KEY_VALUE_PATTERNS` (25.6, 25c.1). */
const KEY_VALUE_PATTERNS: Record<ProviderKind, RegExp> = {
  gemini: /^(?:AIza[0-9A-Za-z_-]{35}|AQ\.[A-Za-z0-9_-]{20,})$/,
  anthropic: /^sk-ant-[A-Za-z0-9_-]{20,4089}$/,
  openai_compat: /^[\x21-\x7e]{8,4096}$/,
};

export type KeyImportPreview = KeyImportCounts & {
  tooLarge: boolean;
  nonEmptyLines: number;
};

/** Hitung pratinjau langsung tanpa menyimpan atau mengembalikan nilai kunci mentah. */
export function previewKeyImport(text: string, kind: ProviderKind, savedCount: number): KeyImportPreview {
  const tooLarge = text.length > MAX_IMPORT_CHARS;
  const pattern = KEY_VALUE_PATTERNS[kind];
  const seen = new Set<string>();
  let found = 0;
  let duplicates = 0;
  let invalid = 0;
  let nonEmptyLines = 0;

  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/);
  for (const raw of lines) {
    const value = raw.trim();
    if (!value) continue;
    nonEmptyLines += 1;
    if (!pattern.test(value)) {
      invalid += 1;
    } else if (seen.has(value)) {
      duplicates += 1;
    } else {
      seen.add(value);
      found += 1;
    }
  }

  return {
    found,
    duplicates,
    invalid,
    total: savedCount + found,
    tooLarge,
    nonEmptyLines,
  };
}

function limitMessage(counts: KeyImportCounts): string {
  const saved = Math.max(0, counts.total - counts.found);
  const excess = counts.total - MAX_PROVIDER_KEYS;
  return `${saved} saved + ${counts.found} new = ${counts.total}. The limit is ${MAX_PROVIDER_KEYS} keys per provider. Remove ${excess} ${excess === 1 ? "key" : "keys"} to import.`;
}

function summaryLine(counts: Pick<KeyImportCounts, "found" | "duplicates" | "invalid">): string {
  const parts = [`${counts.found} ${counts.found === 1 ? "key" : "keys"} found`];
  if (counts.duplicates > 0) {
    parts.push(`${counts.duplicates} ${counts.duplicates === 1 ? "duplicate" : "duplicates"} skipped`);
  }
  if (counts.invalid > 0) {
    parts.push(`${counts.invalid} ${counts.invalid === 1 ? "line is not a key" : "lines are not keys"}`);
  }
  return parts.join(" · ");
}

/**
 * Sheet Import keys (25.9, mockup-fase-25-34.html tab D1).
 * Nilai kunci hanya hidup di state lokal selama sheet terbuka dan langsung dikosongkan saat ditutup atau selesai impor.
 */
export function KeyImportDialog({
  provider,
  onClose,
  onImported,
}: {
  provider: Provider | null;
  onClose: () => void;
  onImported?: (providerId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const isOpen = Boolean(provider);

  // Kosongkan teks segera saat target berubah atau dialog ditutup agar nilai kunci tidak tertinggal di state.
  useEffect(() => {
    setText("");
    setServerError(null);
    setBusy(false);
  }, [provider?.id, isOpen]);

  const savedCount = provider?.keys.length ?? 0;
  const preview = useMemo(
    () => (provider ? previewKeyImport(text, provider.kind, savedCount) : null),
    [provider, text, savedCount],
  );
  const overLimit = Boolean(preview && preview.total > MAX_PROVIDER_KEYS);
  const canSubmit = Boolean(provider && preview && !busy && preview.found > 0 && !overLimit && !preview.tooLarge);

  function closeAndClear() {
    setText("");
    setServerError(null);
    onClose();
  }

  async function handleSubmit() {
    if (!provider || !canSubmit) return;
    setBusy(true);
    setServerError(null);
    try {
      const result = await providersApi.importKeys(provider.id, text);
      setText("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["providers"] }),
        queryClient.invalidateQueries({ queryKey: ["secrets"] }),
        queryClient.invalidateQueries({ queryKey: ["setup-status"] }),
      ]);
      if (result.found > 0) {
        const extra: string[] = [];
        if (result.duplicates > 0) extra.push(`${result.duplicates} ${result.duplicates === 1 ? "duplicate" : "duplicates"} skipped`);
        if (result.invalid > 0) extra.push(`${result.invalid} invalid`);
        toast.success(
          extra.length > 0
            ? `Imported ${result.found} ${result.found === 1 ? "key" : "keys"} (${extra.join(", ")})`
            : `Imported ${result.found} ${result.found === 1 ? "key" : "keys"}`,
        );
      } else if (result.duplicates > 0) {
        toast.success(`All ${result.duplicates} ${result.duplicates === 1 ? "key was" : "keys were"} already saved`);
      }
      onImported?.(provider.id);
      onClose();
    } catch (error) {
      if (error instanceof KeyLimitError) {
        setServerError(limitMessage(error.counts));
      } else {
        setServerError(describeError(error).title);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={Boolean(provider)}
      onOpenChange={(open) => {
        if (!open && !busy) closeAndClear();
      }}
    >
      {provider && preview ? (
        <DialogContent className="flex max-h-[88vh] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl border-hairline-strong p-0">
          <div className="px-4 pb-2 pt-3.5 pr-10">
            <DialogTitle className="inline-flex items-center gap-2 text-headline font-semibold">
              <ProviderLogo providerId={provider.id} />
              Import {provider.name} keys
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-footnote text-muted-foreground">
              Paste one key per line. Works checks the format; it does not call {provider.name} yet.
            </DialogDescription>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-3 pt-1">
            <textarea
              aria-label="Keys, one per line"
              className={`${textareaClass} min-h-32 font-mono`}
              rows={6}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              placeholder={provider.kind === "gemini" ? "AIza… or AQ.…" : provider.kind === "anthropic" ? "sk-ant-…" : "Paste one API key per line"}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (serverError) setServerError(null);
              }}
            />
            {provider.kind === "gemini" ? (
              <p className="mt-1.5 text-footnote text-muted-foreground">
                Works accepts both Gemini key forms: <code className="font-mono">AIza…</code> and <code className="font-mono">AQ.…</code>.
              </p>
            ) : null}
            {preview.nonEmptyLines > 0 ? (
              <p className="mt-2 text-footnote text-muted-foreground">{summaryLine(preview)}</p>
            ) : null}
            {preview.tooLarge ? (
              <p role="alert" className="mt-1.5 rounded-control bg-status-danger-bg px-2.5 py-2 text-footnote text-destructive-text">
                The pasted text is too large (maximum 128 KB). Split it into smaller batches.
              </p>
            ) : overLimit ? (
              <p role="alert" className="mt-1.5 rounded-control bg-status-danger-bg px-2.5 py-2 text-footnote text-destructive-text">
                {limitMessage(preview)}
              </p>
            ) : preview.nonEmptyLines > 0 || savedCount > 0 ? (
              <p className="mt-1.5 text-footnote text-muted-foreground">
                {savedCount} saved + {preview.found} new = {preview.total} of {MAX_PROVIDER_KEYS}
              </p>
            ) : null}
            {serverError ? (
              <p role="alert" className="mt-2 rounded-control bg-status-danger-bg px-2.5 py-2 text-footnote text-destructive-text">
                {serverError}
              </p>
            ) : null}
          </div>
          <div className="flex items-center justify-end gap-2 border-t-[0.5px] border-border px-4 py-2.5">
            <Button size={24} variant="secondary" disabled={busy} onClick={closeAndClear}>
              Cancel
            </Button>
            <Button size={24} variant="primary" disabled={!canSubmit} onClick={() => void handleSubmit()}>
              {busy ? "Importing…" : preview.found > 0 ? `Import ${preview.found} ${preview.found === 1 ? "key" : "keys"}` : "Import keys"}
            </Button>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
